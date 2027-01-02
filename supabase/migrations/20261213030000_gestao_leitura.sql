-- Leitura da STRONIX Gestão na língua do Firestore: etapa 4, passo 3, parte 3 do
-- plano da divisão.
--
-- O app (src/data/supabase/) lê por aqui, com as mesmas consultas que manda ao
-- Firestore, e recebe os documentos como lê hoje (privado.doc_da_linha). As duas
-- funções rodam como quem chama (security invoker): quem decide o que cada um vê
-- são as regras de leitura (RLS) da migration gestao_regras.
--
--   acoes.ler({"caminho": "<coleção ou documento>", "filtros": [...], "ordem": [...],
--              "limite": n, "depois": {"valores": [...], "id": "..."}})
--     -> {"docs": [{"id": ..., "versao": "<iso9>", "dados": {...}}]}
--   acoes.agregar({"caminho": ..., "filtros": [...], "campos": {"qtd": {"op": "count"},
--                  "total": {"op": "sum", "campo": "valorCentavos"}}})
--     -> {"qtd": 3, "total": 12000}
--
-- Filtro: {"campo": "status" | "a.b" | "__name__", "op": "==" | "<" | "<=" | ">" | ">=" |
-- "in" | "array-contains" | "array-contains-any", "valor": ...}. Ordem: {"campo": ...,
-- "dir": "asc" | "desc"}; como no Firestore, a ordem por um campo deixa de fora quem
-- não tem o campo, e o desempate é o id. "depois" é o startAfter: os valores da
-- ordem e o id do último documento lido (uma ordem só, ou nenhuma).
-- Erros (message): caminho-desconhecido, consulta-invalida.

-- A tabela de uma coleção ou de um documento (um = true).
--   tenants | tenants/<academia>
--   artifacts/<academia>/public/data/<coleção>[/<id>]
--   artifacts/<academia>/public/data/<pai>/<id do pai>/<coleção>[/<id>]
create function privado.alvo_da_consulta(p_caminho text,
  out tabela text, out academia text, out pai_id text, out id text, out global boolean, out chave_pai text, out um boolean)
language plpgsql stable security definer set search_path = '' as $f$
declare m text[];
begin
  um := false;
  if p_caminho = 'tenants' then
    select t.tabela, t.global, t.chave_pai into tabela, global, chave_pai
      from espelho.gestao_tabelas t where t.global and t.colecao = 'tenants';
  else
    m := regexp_match(coalesce(p_caminho, ''), '^artifacts/([^/]+)/public/data/([^/]+)$');
    if m is not null then
      select t.tabela, t.global, t.chave_pai into tabela, global, chave_pai
        from espelho.gestao_tabelas t where not t.global and t.pai is null and t.colecao = m[2];
      academia := m[1];
    else
      m := regexp_match(coalesce(p_caminho, ''), '^artifacts/([^/]+)/public/data/([^/]+)/([^/]+)/([^/]+)$');
      if m is not null then
        select t.tabela, t.global, t.chave_pai into tabela, global, chave_pai
          from espelho.gestao_tabelas t where t.pai = m[2] and t.colecao = m[4];
        academia := m[1]; pai_id := m[3];
      else
        select a.tabela, a.academia, a.pai_id, a.id, a.global, a.chave_pai
          into tabela, academia, pai_id, id, global, chave_pai from privado.alvo(p_caminho) a;
        um := true;
      end if;
    end if;
  end if;
  if tabela is null then
    raise exception using errcode = 'P0001', message = 'caminho-desconhecido', detail = coalesce(p_caminho, '');
  end if;
end $f$;

-- Onde mora um campo: a coluna da tabela (com o tipo) ou o caminho dentro de outros.
create function privado.campo_da_consulta(p_tabela text, p_campo text, out coluna text, out tipo text)
language sql stable security definer set search_path = '' as $f$
  select c.coluna, c.tipo from espelho.gestao_colunas c where c.tabela = p_tabela and c.campo = p_campo
$f$;

-- O valor de um campo convertido para a coluna (como a gravação faz): a linha
-- parcial que o jsonb_populate_record da tabela lê.
create function privado.linha_do_valor(p_tabela text, p_campo text, v jsonb) returns jsonb
language sql stable security definer set search_path = '' as $f$
  select privado.linha_do_doc(p_tabela, null, null, '', jsonb_build_object(p_campo, v)) - 'outros' - 'id'
$f$;

-- O pedaço de SQL de um filtro, da ordem ou do cursor. Os valores vão em $1 (uma
-- lista jsonb); p_params recebe o valor e devolve a posição dele.
create function privado.where_da_consulta(p_tabela text, f jsonb, inout p_params jsonb, out sql text)
language plpgsql stable set search_path = '' as $f$
declare
  v_campo text := f->>'campo';
  v_op text := f->>'op';
  v jsonb := f->'valor';
  c record;
  n integer;
  e text;      -- a expressão do campo
  pv text;     -- o valor, já no tipo da coluna
  pop text;
begin
  if v_campo is null or v_op is null or not f ? 'valor' then
    raise exception using errcode = 'P0001', message = 'consulta-invalida', detail = 'filtro';
  end if;
  pop := case v_op when '==' then '=' when '<' then '<' when '<=' then '<=' when '>' then '>' when '>=' then '>=' end;
  n := jsonb_array_length(p_params);

  if v_campo = '__name__' then
    if v_op = 'in' then
      if jsonb_typeof(v) <> 'array' then raise exception using errcode = 'P0001', message = 'consulta-invalida', detail = 'in'; end if;
      p_params := p_params || jsonb_build_array(v);
      sql := format('x.id = any(array(select jsonb_array_elements_text($1->%s)))', n);
    elsif pop is not null then
      p_params := p_params || jsonb_build_array(v);
      sql := format('x.id %s ($1->>%s)', pop, n);
    else
      raise exception using errcode = 'P0001', message = 'consulta-invalida', detail = v_op;
    end if;
    return;
  end if;

  select * into c from privado.campo_da_consulta(p_tabela, v_campo);
  if c.coluna is not null then
    e := format('x.%I', c.coluna);
    if v_op = 'in' then
      if jsonb_typeof(v) <> 'array' then raise exception using errcode = 'P0001', message = 'consulta-invalida', detail = 'in'; end if;
      p_params := p_params || jsonb_build_array(
        (select coalesce(jsonb_agg(privado.linha_do_valor(p_tabela, v_campo, x.value)), '[]') from jsonb_array_elements(v) x));
      sql := format('%s = any(array(select (jsonb_populate_record(null::gestao.%I, r.value)).%I from jsonb_array_elements($1->%s) r))',
        e, p_tabela, c.coluna, n);
    elsif v_op = 'array-contains' then
      p_params := p_params || jsonb_build_array(v);
      sql := format('($1->>%s) = any(%s)', n, e);
    elsif v_op = 'array-contains-any' then
      p_params := p_params || jsonb_build_array(v);
      sql := format('%s && array(select jsonb_array_elements_text($1->%s))', e, n);
    elsif v_op = '==' and jsonb_typeof(v) = 'null' then
      sql := format('%s is null', e);
    elsif pop is not null then
      p_params := p_params || jsonb_build_array(privado.linha_do_valor(p_tabela, v_campo, v));
      pv := format('(jsonb_populate_record(null::gestao.%I, $1->%s)).%I', p_tabela, n, c.coluna);
      sql := format('%s %s %s', e, pop, pv);
    else
      raise exception using errcode = 'P0001', message = 'consulta-invalida', detail = v_op;
    end if;
    return;
  end if;

  -- Campo dentro de outros (e "a.b", dentro de um mapa).
  e := format('(x.outros #> %L)', string_to_array(v_campo, '.'));
  p_params := p_params || jsonb_build_array(v);
  if v_op = '==' then
    sql := format('%s = ($1->%s)', e, n);
  elsif pop is not null then
    sql := format('(jsonb_typeof(%1$s) = jsonb_typeof($1->%2$s) and %1$s %3$s ($1->%2$s))', e, n, pop);
  elsif v_op = 'in' then
    sql := format('exists (select 1 from jsonb_array_elements($1->%s) r where r.value = %s)', n, e);
  elsif v_op = 'array-contains' then
    sql := format('exists (select 1 from jsonb_array_elements(case when jsonb_typeof(%1$s) = ''array'' then %1$s else ''[]'' end) r'
                  ' where r.value = ($1->%2$s))', e, n);
  elsif v_op = 'array-contains-any' then
    sql := format('exists (select 1 from jsonb_array_elements(case when jsonb_typeof(%1$s) = ''array'' then %1$s else ''[]'' end) r'
                  ' join jsonb_array_elements($1->%2$s) q on q.value = r.value)', e, n);
  else
    raise exception using errcode = 'P0001', message = 'consulta-invalida', detail = v_op;
  end if;
end $f$;

-- A expressão de um campo para ordenar (e o valor do cursor, no mesmo tipo).
create function privado.ordem_da_consulta(p_tabela text, p_campo text) returns text
language plpgsql stable set search_path = '' as $f$
declare c record;
begin
  if p_campo = '__name__' then return 'x.id'; end if;
  select * into c from privado.campo_da_consulta(p_tabela, p_campo);
  if c.coluna is not null then return format('x.%I', c.coluna); end if;
  return format('(x.outros #> %L)', string_to_array(p_campo, '.'));
end $f$;

-- As condições de uma consulta: a academia, o pai, o documento e os filtros.
create function privado.condicoes(p jsonb, p_tabela text, p_academia text, p_pai_id text, p_id text,
  p_global boolean, p_chave_pai text, p_um boolean, inout p_params jsonb, out conds text[])
language plpgsql stable set search_path = '' as $f$
declare
  f jsonb;
  w text;
begin
  conds := '{}';
  if not p_global then
    p_params := p_params || jsonb_build_array(p_academia);
    conds := conds || format('x.academia_id = ($1->>%s)', jsonb_array_length(p_params) - 1);
  end if;
  if p_chave_pai is not null then
    p_params := p_params || jsonb_build_array(p_pai_id);
    conds := conds || format('x.%I = ($1->>%s)', p_chave_pai, jsonb_array_length(p_params) - 1);
  end if;
  if p_um then
    p_params := p_params || jsonb_build_array(p_id);
    conds := conds || format('x.id = ($1->>%s)', jsonb_array_length(p_params) - 1);
  end if;
  if jsonb_typeof(coalesce(p->'filtros', '[]')) <> 'array' then
    raise exception using errcode = 'P0001', message = 'consulta-invalida', detail = 'filtros';
  end if;
  for f in select value from jsonb_array_elements(coalesce(p->'filtros', '[]')) loop
    select * into p_params, w from privado.where_da_consulta(p_tabela, f, p_params);
    conds := conds || w;
  end loop;
end $f$;

-- O where das condições.
create function privado.onde(conds text[]) returns text language sql immutable set search_path = '' as $f$
  select case when cardinality(conds) > 0 then ' where ' || array_to_string(conds, ' and ') else '' end
$f$;

create function acoes.ler(p jsonb) returns jsonb
language plpgsql stable security invoker set search_path = '' as $f$
declare
  a record;
  v_params jsonb := '[]'::jsonb;
  v_conds text[];
  o jsonb;
  v_ordem text[] := '{}';
  v_tem text[] := '{}';
  v_exprs text[] := '{}';
  v_dir text := 'asc';
  v_cursor text := '';
  v_limite text := '';
  r jsonb;
  ex text;
begin
  select * into a from privado.alvo_da_consulta(p->>'caminho');
  select * into v_params, v_conds from privado.condicoes(p, a.tabela, a.academia, a.pai_id, a.id, a.global, a.chave_pai, a.um, v_params);

  if jsonb_typeof(coalesce(p->'ordem', '[]')) <> 'array' then
    raise exception using errcode = 'P0001', message = 'consulta-invalida', detail = 'ordem';
  end if;
  for o in select value from jsonb_array_elements(coalesce(p->'ordem', '[]')) loop
    if coalesce(o->>'dir', 'asc') not in ('asc', 'desc') or o->>'campo' is null then
      raise exception using errcode = 'P0001', message = 'consulta-invalida', detail = 'ordem';
    end if;
    ex := privado.ordem_da_consulta(a.tabela, o->>'campo');
    v_dir := coalesce(o->>'dir', 'asc');
    v_exprs := v_exprs || ex;
    v_ordem := v_ordem || (ex || ' ' || v_dir || ' nulls ' || case when v_dir = 'asc' then 'first' else 'last' end);
    v_tem := v_tem || (ex || ' is not null');
  end loop;
  -- O desempate é o id, na direção da última ordem (como o __name__ do Firestore).
  v_ordem := v_ordem || ('x.id ' || v_dir);

  if p ? 'depois' then
    if cardinality(v_exprs) > 1 or jsonb_typeof(p->'depois'->'valores') is distinct from 'array'
       or jsonb_array_length(p->'depois'->'valores') <> cardinality(v_exprs) or p->'depois'->>'id' is null then
      raise exception using errcode = 'P0001', message = 'consulta-invalida', detail = 'depois';
    end if;
    v_params := v_params || jsonb_build_array(p->'depois'->>'id');
    if cardinality(v_exprs) = 0 then
      v_cursor := format('x.id %s ($1->>%s)', case when v_dir = 'asc' then '>' else '<' end, jsonb_array_length(v_params) - 1);
    else
      -- O valor do cursor no mesmo tipo da expressão da ordem.
      declare c record; n integer;
      begin
        select * into c from privado.campo_da_consulta(a.tabela, p->'ordem'->0->>'campo');
        if c.coluna is not null then
          v_params := v_params || jsonb_build_array(privado.linha_do_valor(a.tabela, p->'ordem'->0->>'campo', p->'depois'->'valores'->0));
          n := jsonb_array_length(v_params) - 1;
          v_cursor := format('(%s, x.id) %s ((jsonb_populate_record(null::gestao.%I, $1->%s)).%I, ($1->>%s))',
            v_exprs[1], case when v_dir = 'asc' then '>' else '<' end, a.tabela, n, c.coluna, n - 1);
        else
          v_params := v_params || jsonb_build_array(p->'depois'->'valores'->0);
          n := jsonb_array_length(v_params) - 1;
          v_cursor := format('(%s, x.id) %s (($1->%s), ($1->>%s))',
            v_exprs[1], case when v_dir = 'asc' then '>' else '<' end, n, n - 1);
        end if;
      end;
    end if;
  end if;

  if p ? 'limite' then
    if jsonb_typeof(p->'limite') <> 'number' or (p->>'limite')::numeric < 0 then
      raise exception using errcode = 'P0001', message = 'consulta-invalida', detail = 'limite';
    end if;
    v_limite := ' limit ' || ((p->>'limite')::numeric)::bigint;
  end if;

  v_conds := v_conds || v_tem || case when v_cursor <> '' then array[v_cursor] else '{}'::text[] end;
  execute format('select coalesce(jsonb_agg(jsonb_build_object(''id'', s.id, ''versao'', s.versao, ''dados'', s.dados) order by s.n), ''[]'')'
      || ' from (select x.id, privado.iso9(x.doc_atualizado_em) as versao,'
      || ' privado.doc_da_linha(%L, to_jsonb(x)) as dados, row_number() over (order by %s) as n'
      || ' from gestao.%I x%s order by %s%s) s',
      a.tabela, array_to_string(v_ordem, ', '), a.tabela, privado.onde(v_conds), array_to_string(v_ordem, ', '), v_limite)
    using v_params into r;
  return jsonb_build_object('docs', r);
end $f$;

create function acoes.agregar(p jsonb) returns jsonb
language plpgsql stable security invoker set search_path = '' as $f$
declare
  a record;
  v_params jsonb := '[]'::jsonb;
  v_conds text[];
  k record;
  c record;
  v_sel text[] := '{}';
  r jsonb;
begin
  select * into a from privado.alvo_da_consulta(p->>'caminho');
  if a.um or jsonb_typeof(p->'campos') is distinct from 'object' then
    raise exception using errcode = 'P0001', message = 'consulta-invalida', detail = 'campos';
  end if;
  select * into v_params, v_conds from privado.condicoes(p, a.tabela, a.academia, a.pai_id, a.id, a.global, a.chave_pai, a.um, v_params);
  for k in select key, value from jsonb_each(p->'campos') loop
    if k.value->>'op' = 'count' then
      v_sel := v_sel || format('%L, count(*)', k.key);
    elsif k.value->>'op' = 'sum' and k.value->>'campo' is not null then
      select * into c from privado.campo_da_consulta(a.tabela, k.value->>'campo');
      if c.coluna is not null then
        v_sel := v_sel || format('%L, coalesce(sum(x.%I::numeric)%s, 0)', k.key, c.coluna, case when c.tipo = 'reais' then ' / 100' else '' end);
      else
        v_sel := v_sel || format('%L, coalesce(sum(case when jsonb_typeof(x.outros #> %2$L) = ''number'' then (x.outros #>> %2$L)::numeric end), 0)',
          k.key, string_to_array(k.value->>'campo', '.'));
      end if;
    else
      raise exception using errcode = 'P0001', message = 'consulta-invalida', detail = k.key;
    end if;
  end loop;
  if cardinality(v_sel) = 0 then
    raise exception using errcode = 'P0001', message = 'consulta-invalida', detail = 'campos';
  end if;
  execute format('select jsonb_build_object(%s) from gestao.%I x%s', array_to_string(v_sel, ', '), a.tabela, privado.onde(v_conds))
    using v_params into r;
  return r;
end $f$;

-- Quem chama as duas é o navegador (authenticated). As de dentro rodam como ele:
-- só traduzem caminho, campo e valor (o que cada um vê é a RLS que decide).
revoke all on function privado.alvo_da_consulta(text), privado.campo_da_consulta(text, text),
  privado.linha_do_valor(text, text, jsonb), privado.where_da_consulta(text, jsonb, jsonb),
  privado.ordem_da_consulta(text, text),
  privado.condicoes(jsonb, text, text, text, text, boolean, text, boolean, jsonb), privado.onde(text[]),
  acoes.ler(jsonb), acoes.agregar(jsonb)
  from public, anon;
grant execute on function privado.alvo_da_consulta(text), privado.campo_da_consulta(text, text),
  privado.linha_do_valor(text, text, jsonb), privado.where_da_consulta(text, jsonb, jsonb),
  privado.ordem_da_consulta(text, text),
  privado.condicoes(jsonb, text, text, text, text, boolean, text, boolean, jsonb), privado.onde(text[]),
  privado.doc_da_linha(text, jsonb), privado.iso9(timestamptz),
  acoes.ler(jsonb), acoes.agregar(jsonb)
  to authenticated, service_role;

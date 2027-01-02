-- Gravação em lote da STRONIX Gestão: etapa 4, passo 3, parte 1 do plano da divisão.
--
-- O app fala a língua do Firestore (documentos, caminhos, set/update/delete,
-- serverTimestamp, increment, arrayUnion...). Esta migration traduz essa língua
-- para as tabelas do schema gestao:
--   privado.alvo(caminho)            o caminho do Firestore vira tabela e chave;
--   privado.doc_da_linha(tabela, l)  a linha vira o documento do Firestore;
--   privado.linha_do_doc(...)        o documento vira a linha (a mesma conta do espelho);
--   acoes.lote(ops)                  grava uma lista de operações de uma vez: tudo
--                                    ou nada, com as condições das transações.
--
-- Datas: o documento guarda o instante do Firestore como texto ISO com 9 casas
-- ("2026-12-03T22:55:44.123456000Z"), como o espelho já grava. É essa a marca
-- de um Timestamp: o texto que o app grava à mão sai do toISOString, com 3 casas.
--
-- Quem grava: o servidor (service_role ou conexão direta) passa. O navegador
-- passa pelas regras de gravação, privado.pode_gravar, que por enquanto nega
-- tudo: as regras chegam na parte 2.
--
-- Antes da noite da virada nada chama acoes.lote nas academias que o espelho
-- copia (a cópia sobrescreveria). Diferenças conhecidas para o Firestore: campo
-- de coluna gravado como null volta ausente; '' em coluna que não é texto
-- também (o espelho faz igual).

create schema if not exists acoes;
comment on schema acoes is 'As ações que o app chama (RPC). Cada uma confere quem pode antes de gravar.';
revoke all on schema acoes from public;
grant usage on schema acoes to authenticated, service_role;

-- Quem fala com o banco sem passar pelas regras: a chave service_role da API ou
-- uma conexão direta (o servidor, a cópia do espelho). O navegador chega pela
-- API (sessão do authenticator) com o papel authenticated ou anon.
create function privado.servidor() returns boolean language sql stable set search_path = '' as $f$
  select current_setting('role') = 'service_role'
    or (session_user <> 'authenticator' and current_setting('role') not in ('authenticated', 'anon'))
$f$;

-- O instante no formato do documento (ISO, UTC, 9 casas).
create function privado.iso9(t timestamptz) returns text language sql immutable set search_path = '' as $f$
  select to_char(t at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US') || '000Z'
$f$;

-- Colunas cujo valor no documento não é o formato padrão do tipo.
-- leads.birthDate é um Timestamp da meia-noite de São Paulo (fromDateInputValue),
-- e a coluna guarda só o dia: na volta, a meia-noite de São Paulo daquele dia
-- (02:00Z nos anos de horário de verão, 03:00Z nos outros), como o app gravou.
create table privado.formatos (
  tabela text not null,
  campo text not null,
  formato text not null check (formato in ('meia-noite-sp')),
  primary key (tabela, campo)
);
revoke all on privado.formatos from public, anon, authenticated;
insert into privado.formatos values ('leads', 'birthDate', 'meia-noite-sp');

-- O valor da coluna (como to_jsonb o escreve) para o valor do campo no documento.
create function privado.valor_do_campo(p_tipo text, p_formato text, v jsonb) returns jsonb
language sql immutable set search_path = '' as $f$
  select case
    when v is null or jsonb_typeof(v) = 'null' then null
    when p_tipo = 'ts' then to_jsonb(privado.iso9((v #>> '{}')::timestamptz))
    when p_tipo = 'dia' and p_formato = 'meia-noite-sp'
      then to_jsonb(privado.iso9(((v #>> '{}')::date)::timestamp at time zone 'America/Sao_Paulo'))
    when p_tipo = 'reais' then to_jsonb((v #>> '{}')::numeric / 100)
    else v
  end
$f$;

-- O caminho do Firestore para a tabela e a chave.
--   tenants/<academia>                                          (academias)
--   artifacts/<academia>/public/data/<coleção>/<id>
--   artifacts/<academia>/public/data/<pai>/<id do pai>/<coleção>/<id>
create function privado.alvo(p_caminho text,
  out tabela text, out academia text, out pai_id text, out id text, out global boolean, out chave_pai text)
language plpgsql stable security definer set search_path = '' as $f$
declare m text[];
begin
  m := regexp_match(coalesce(p_caminho, ''), '^tenants/([^/]+)$');
  if m is not null then
    select t.tabela, t.global, t.chave_pai into tabela, global, chave_pai
      from espelho.gestao_tabelas t where t.global and t.colecao = 'tenants';
    academia := m[1]; id := m[1];
  else
    m := regexp_match(coalesce(p_caminho, ''), '^artifacts/([^/]+)/public/data/([^/]+)/([^/]+)$');
    if m is not null then
      select t.tabela, t.global, t.chave_pai into tabela, global, chave_pai
        from espelho.gestao_tabelas t where not t.global and t.pai is null and t.colecao = m[2];
      academia := m[1]; id := m[3];
    else
      m := regexp_match(coalesce(p_caminho, ''), '^artifacts/([^/]+)/public/data/([^/]+)/([^/]+)/([^/]+)/([^/]+)$');
      if m is not null then
        select t.tabela, t.global, t.chave_pai into tabela, global, chave_pai
          from espelho.gestao_tabelas t where t.pai = m[2] and t.colecao = m[4];
        academia := m[1]; pai_id := m[3]; id := m[5];
      end if;
    end if;
  end if;
  if tabela is null then
    raise exception using errcode = 'P0001', message = 'caminho-desconhecido', detail = coalesce(p_caminho, '');
  end if;
end $f$;

-- A linha (to_jsonb da linha da tabela) para o documento do Firestore.
create function privado.doc_da_linha(p_tabela text, p_linha jsonb) returns jsonb
language sql stable security definer set search_path = '' as $f$
  select case when p_linha is null then null else
    coalesce(p_linha->'outros', '{}'::jsonb) || coalesce((
      select jsonb_object_agg(c.campo, privado.valor_do_campo(c.tipo, f.formato, p_linha->c.coluna))
        from espelho.gestao_colunas c
        left join privado.formatos f on f.tabela = c.tabela and f.campo = c.campo
       where c.tabela = p_tabela and jsonb_typeof(p_linha->c.coluna) is distinct from 'null'
         and p_linha ? c.coluna
    ), '{}'::jsonb)
  end
$f$;

-- O documento para a linha, com a mesma conta que o espelho usa (espelho.gestao_expr).
-- Campo com valor que a coluna não aceita é recusado (o espelho só conta a falha;
-- aqui ninguém grava dado que se perderia).
create function privado.linha_do_doc(p_tabela text, p_academia text, p_pai_id text, p_id text, p_doc jsonb)
returns jsonb language plpgsql stable security definer set search_path = '' as $f$
declare
  t espelho.gestao_tabelas;
  v_sel text;
  v_falhas text;
  v_campos text[];
  v_linha jsonb;
  v_falhou text[];
begin
  select * into t from espelho.gestao_tabelas where tabela = p_tabela;
  select string_agg(format('%s as %I', espelho.gestao_expr(c.tipo, c.campo), c.coluna), ', ' order by c.ordem),
         string_agg(format('case when %s then %L end', espelho.gestao_falha(c.tipo, c.campo), c.campo), ', ' order by c.ordem)
           filter (where espelho.gestao_falha(c.tipo, c.campo) is not null),
         coalesce(array_agg(c.campo), '{}')
    into v_sel, v_falhas, v_campos
    from espelho.gestao_colunas c where c.tabela = p_tabela;
  execute format('select %s, %s from (select $1 as dados) d',
      case when v_sel is null then '''{}''::jsonb' else format('(select to_jsonb(x) from (select %s) x)', v_sel) end,
      case when v_falhas is null then '''{}''::text[]' else format('array_remove(array[%s], null)', v_falhas) end)
    using p_doc into v_linha, v_falhou;
  if cardinality(v_falhou) > 0 then
    raise exception using errcode = 'P0001', message = 'valor-invalido', detail = array_to_string(v_falhou, ', ');
  end if;
  v_linha := v_linha || jsonb_build_object('id', p_id, 'outros', p_doc - v_campos);
  if not t.global then v_linha := v_linha || jsonb_build_object('academia_id', p_academia); end if;
  if t.chave_pai is not null then v_linha := v_linha || jsonb_build_object(t.chave_pai, p_pai_id); end if;
  return v_linha;
end $f$;

-- Os valores especiais do Firestore, como o app os manda:
--   {"__op": "agora"}                  serverTimestamp()
--   {"__op": "somar", "n": 1}          increment(1)
--   {"__op": "incluir", "itens": [..]} arrayUnion(..)
--   {"__op": "tirar", "itens": [..]}   arrayRemove(..)
--   {"__op": "apagar"}                 deleteField()
create function privado.especial(v jsonb) returns boolean language sql immutable set search_path = '' as $f$
  select jsonb_typeof(v) = 'object' and v ? '__op'
$f$;

-- O valor especial aplicado sobre o valor de antes. 'apagar' devolve null (quem
-- chama tira a chave).
create function privado.resolver(p_atual jsonb, v jsonb, p_agora timestamptz) returns jsonb
language plpgsql immutable set search_path = '' as $f$
declare r jsonb;
begin
  if not privado.especial(v) then
    if jsonb_typeof(v) = 'object' then
      -- Mapa novo inteiro: os especiais de dentro valem sobre nada.
      select coalesce(jsonb_object_agg(e.key, privado.resolver(null, e.value, p_agora))
               filter (where not (privado.especial(e.value) and e.value->>'__op' = 'apagar')), '{}'::jsonb)
        into r from jsonb_each(v) e;
      return r;
    end if;
    return v;
  end if;
  case v->>'__op'
    when 'agora' then return to_jsonb(privado.iso9(p_agora));
    when 'somar' then
      if jsonb_typeof(v->'n') <> 'number' then
        raise exception using errcode = 'P0001', message = 'valor-invalido', detail = 'somar';
      end if;
      return to_jsonb(case when jsonb_typeof(p_atual) = 'number' then (p_atual #>> '{}')::numeric else 0 end
                      + (v->>'n')::numeric);
    when 'incluir' then
      -- Como o arrayUnion: o que já está fica como está (repetidos inclusive) e
      -- entra no fim cada item novo que ainda não está, uma vez.
      select coalesce(case when jsonb_typeof(p_atual) = 'array' then p_atual end, '[]'::jsonb)
             || coalesce(jsonb_agg(n.x order by n.o), '[]'::jsonb) into r
        from (select distinct on (b.x) b.x, b.o
                from jsonb_array_elements(coalesce(v->'itens', '[]')) with ordinality b(x, o)
               order by b.x, b.o) n
       where not exists (select 1 from jsonb_array_elements(case when jsonb_typeof(p_atual) = 'array' then p_atual else '[]' end) a(x)
                          where a.x = n.x);
      return r;
    when 'tirar' then
      -- Como o arrayRemove: sai todo item igual (igualdade exata, não "contém").
      select coalesce(jsonb_agg(a.x order by a.o), '[]'::jsonb) into r
        from jsonb_array_elements(case when jsonb_typeof(p_atual) = 'array' then p_atual else '[]' end) with ordinality a(x, o)
       where not exists (select 1 from jsonb_array_elements(coalesce(v->'itens', '[]')) i(x) where i.x = a.x);
      return r;
    when 'apagar' then return null;
    else raise exception using errcode = 'P0001', message = 'valor-invalido', detail = v->>'__op';
  end case;
end $f$;

-- set com merge: mapa dentro de mapa se junta; o resto troca. Mapa vazio troca
-- (o SDK põe o próprio campo na máscara do merge).
create function privado.mesclar(p_atual jsonb, p_novo jsonb, p_agora timestamptz) returns jsonb
language plpgsql immutable set search_path = '' as $f$
declare
  e record;
  r jsonb := case when jsonb_typeof(p_atual) = 'object' then p_atual else '{}'::jsonb end;
  v jsonb;
begin
  for e in select * from jsonb_each(p_novo) loop
    if privado.especial(e.value) then
      v := privado.resolver(r->e.key, e.value, p_agora);
      r := case when v is null then r - e.key else r || jsonb_build_object(e.key, v) end;
    elsif jsonb_typeof(e.value) = 'object' and e.value <> '{}'::jsonb then
      r := r || jsonb_build_object(e.key, privado.mesclar(r->e.key, e.value, p_agora));
    else
      r := r || jsonb_build_object(e.key, e.value);
    end if;
  end loop;
  return r;
end $f$;

-- update: cada campo é um caminho (lista de chaves), e o valor troca o que está lá.
create function privado.por_no_caminho(p_doc jsonb, p_caminho text[], v jsonb, p_agora timestamptz) returns jsonb
language plpgsql immutable set search_path = '' as $f$
declare
  r jsonb := case when jsonb_typeof(p_doc) = 'object' then p_doc else '{}'::jsonb end;
  k text := p_caminho[1];
  x jsonb;
begin
  if cardinality(p_caminho) = 1 then
    x := privado.resolver(r->k, v, p_agora);
    return case when x is null then r - k else r || jsonb_build_object(k, x) end;
  end if;
  return r || jsonb_build_object(k, privado.por_no_caminho(r->k, p_caminho[2:], v, p_agora));
end $f$;

-- As regras de gravação do navegador. Parte 2: uma regra por tabela, copiada do
-- firestore.rules. Até lá, ninguém do navegador grava. Roda depois de o lote
-- inteiro estar aplicado: p_antes é o documento antes do lote (o resource das
-- regras), p_depois o documento depois do lote (o request.resource), e a regra
-- que olha outra tabela já vê o estado final (o getAfter das regras).
create function privado.pode_gravar(p_tabela text, p_academia text, p_pai_id text, p_id text,
  p_antes jsonb, p_depois jsonb)
returns boolean language sql stable set search_path = '' as $f$
  select false
$f$;

-- Os dias de presença saem do documento do mês (como em espelho.preencher_tabelas).
create function privado.refazer_presenca_dias(p_academia text, p_mes_id text) returns void
language sql security definer set search_path = '' as $f$
  delete from gestao.presenca_dias where academia_id = p_academia and mes_id = p_mes_id;
  insert into gestao.presenca_dias (academia_id, lead_id, dia, hora, origens, modalidades, mes_id)
  select distinct on (espelho.dia(e.key)) p.academia_id, p.lead_id, espelho.dia(e.key), e.value->>'hora',
         espelho.textos(e.value->'origens'), espelho.textos(e.value->'modalidades'), p.id
    from gestao.presencas_mes p
   cross join lateral jsonb_each(case when jsonb_typeof(p.dias) = 'object' then p.dias else '{}'::jsonb end) e
   where p.academia_id = p_academia and p.id = p_mes_id
     and p.mes is not null and p.lead_id is not null and espelho.dia(e.key) is not null
     and jsonb_typeof(e.value) = 'object'
   order by espelho.dia(e.key)
  on conflict (academia_id, lead_id, dia) do update set
    hora = excluded.hora, origens = excluded.origens, modalidades = excluded.modalidades, mes_id = excluded.mes_id;
$f$;

-- Grava uma lista de operações numa transação só. Cada operação:
--   {"tipo": "set", "caminho": "...", "dados": {...}, "merge": false}
--   {"tipo": "create", "caminho": "...", "dados": {...}}          recusa se existe
--   {"tipo": "update", "caminho": "...", "campos": [{"c": ["a", "b"], "v": ...}]}  recusa se não existe
--   {"tipo": "delete", "caminho": "..."}
--   {"tipo": "conferir", "caminho": "..."}                       só a condição
-- e, em qualquer uma, "quando": {"existe": true|false, "versao": "<iso9>"}: a
-- condição da transação (o documento lido não mudou). A versão de um documento é
-- o instante da última gravação (doc_atualizado_em).
-- Devolve {"versao": "<iso9>", "docs": [{"caminho": ..., "versao": ...}]}, uma entrada por
-- operação, na ordem (no conferir, a versão que estava; no delete, null).
-- Erros (message): lote-invalido, caminho-desconhecido, outra-academia, mudou,
-- ja-existe, nao-existe, valor-invalido, sem-permissao.
create function acoes.lote(p_ops jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $f$
declare
  op jsonb;
  a record;
  v_tipo text;
  v_onde text;
  v_linha jsonb;
  v_existe boolean;
  v_versao text;
  v_antes jsonb;
  v_depois jsonb;
  v_campo jsonb;
  v_nova jsonb;
  v_cols text;
  v_agora timestamptz := now();
  v_servidor boolean := privado.servidor();
  v_saida jsonb := '[]'::jsonb;
  -- tabela/pai/id -> documento antes do lote (null: não existia). É o get das
  -- regras (privado.antes_de lê daqui) e o resource de cada documento gravado.
  v_antes_do_lote jsonb := '{}'::jsonb;
  v_conferir jsonb := '[]'::jsonb;       -- os documentos gravados, uma vez cada, conferidos no fim
  v_chave text;
  c jsonb;
begin
  if jsonb_typeof(p_ops) is distinct from 'array' or jsonb_array_length(p_ops) not between 1 and 500 then
    raise exception using errcode = 'P0001', message = 'lote-invalido';
  end if;
  for op in select value from jsonb_array_elements(p_ops) loop
    v_tipo := op->>'tipo';
    if v_tipo is null or v_tipo not in ('set', 'create', 'update', 'delete', 'conferir') then
      raise exception using errcode = 'P0001', message = 'lote-invalido', detail = coalesce(v_tipo, '');
    end if;
    select * into a from privado.alvo(op->>'caminho');
    if not v_servidor and a.academia is distinct from privado.academia_atual() then
      raise exception using errcode = 'P0001', message = 'outra-academia';
    end if;

    v_onde := case when a.global then 'x.id = $3'
      else 'x.academia_id = $1 and x.id = $3' || case when a.chave_pai is not null then format(' and x.%I = $2', a.chave_pai) else '' end end;
    execute format('select to_jsonb(x) from gestao.%I x where %s for update', a.tabela, v_onde)
      using a.academia, a.pai_id, a.id into v_linha;
    v_existe := v_linha is not null;
    v_versao := case when v_existe and v_linha->>'doc_atualizado_em' is not null
      then privado.iso9((v_linha->>'doc_atualizado_em')::timestamptz) end;

    if op->'quando' ? 'existe' and (op->'quando'->>'existe')::boolean is distinct from v_existe then
      raise exception using errcode = 'P0001', message = 'mudou', detail = op->>'caminho';
    end if;
    if op->'quando' ? 'versao' and (op->'quando'->>'versao') is distinct from v_versao then
      raise exception using errcode = 'P0001', message = 'mudou', detail = op->>'caminho';
    end if;
    if v_tipo = 'conferir' then
      v_saida := v_saida || jsonb_build_array(jsonb_build_object('caminho', op->>'caminho', 'versao', v_versao));
      continue;
    end if;
    if v_tipo = 'create' and v_existe then
      raise exception using errcode = 'P0001', message = 'ja-existe', detail = op->>'caminho';
    end if;
    if v_tipo = 'update' and not v_existe then
      raise exception using errcode = 'P0001', message = 'nao-existe', detail = op->>'caminho';
    end if;

    v_antes := case when v_existe then privado.doc_da_linha(a.tabela, v_linha) end;
    v_chave := a.tabela || '/' || coalesce(a.pai_id, '') || '/' || a.id;
    if not v_antes_do_lote ? v_chave then
      -- Primeira vez que o lote mexe neste documento: guarda como estava e o põe na
      -- lista do fim. Gravado duas vezes, ele é conferido uma vez, pelo estado final.
      v_antes_do_lote := v_antes_do_lote || jsonb_build_object(v_chave, v_antes);
      v_conferir := v_conferir || jsonb_build_array(jsonb_build_object('chave', v_chave,
        'caminho', op->>'caminho', 'tabela', a.tabela, 'academia', a.academia, 'pai_id', a.pai_id,
        'id', a.id, 'global', a.global, 'chave_pai', a.chave_pai));
    end if;
    if v_tipo = 'delete' then
      v_depois := null;
    elsif v_tipo = 'update' then
      v_depois := v_antes;
      for v_campo in select value from jsonb_array_elements(coalesce(op->'campos', '[]')) loop
        if jsonb_typeof(v_campo->'c') is distinct from 'array' or jsonb_array_length(v_campo->'c') = 0 then
          raise exception using errcode = 'P0001', message = 'lote-invalido', detail = 'campos';
        end if;
        v_depois := privado.por_no_caminho(v_depois,
          array(select jsonb_array_elements_text(v_campo->'c')), v_campo->'v', v_agora);
      end loop;
    elsif coalesce((op->>'merge')::boolean, false) then
      v_depois := privado.mesclar(v_antes, coalesce(op->'dados', '{}'), v_agora);
    else
      v_depois := privado.resolver(null, coalesce(op->'dados', '{}'), v_agora);
    end if;
    if v_depois is not null and jsonb_typeof(v_depois) <> 'object' then
      raise exception using errcode = 'P0001', message = 'lote-invalido', detail = 'dados';
    end if;

    if v_tipo = 'delete' then
      if v_existe then execute format('delete from gestao.%I x where %s', a.tabela, v_onde) using a.academia, a.pai_id, a.id; end if;
    else
      v_nova := privado.linha_do_doc(a.tabela, a.academia, a.pai_id, a.id, v_depois)
        || jsonb_build_object('doc_criado_em', coalesce(v_linha->>'doc_criado_em', v_agora::text), 'doc_atualizado_em', v_agora);
      select string_agg(format('%I = excluded.%I', x.attname, x.attname), ', ') into v_cols
        from pg_attribute x
       where x.attrelid = format('gestao.%I', a.tabela)::regclass and x.attnum > 0 and not x.attisdropped;
      execute format('insert into gestao.%1$I select * from jsonb_populate_record(null::gestao.%1$I, $1)'
                     ' on conflict (%2$s) do update set %3$s',
          a.tabela,
          case when a.global then 'id'
            else 'academia_id, ' || coalesce(quote_ident(a.chave_pai) || ', ', '') || 'id' end,
          v_cols)
        using v_nova;
    end if;
    if a.tabela = 'presencas_mes' then perform privado.refazer_presenca_dias(a.academia, a.id); end if;

    v_saida := v_saida || jsonb_build_array(jsonb_build_object('caminho', op->>'caminho',
      'versao', case when v_tipo = 'delete' then null else privado.iso9(v_agora) end));
  end loop;

  -- As regras, com o lote inteiro aplicado (como o getAfter do Firestore). Uma
  -- recusa desfaz tudo, porque a função inteira é uma transação só.
  if not v_servidor then
    perform set_config('privado.antes_do_lote', v_antes_do_lote::text, true);
    for c in select value from jsonb_array_elements(v_conferir) loop
      v_onde := case when (c->>'global')::boolean then 'x.id = $3'
        else 'x.academia_id = $1 and x.id = $3' || case when c->>'chave_pai' is not null
          then format(' and x.%I = $2', c->>'chave_pai') else '' end end;
      execute format('select to_jsonb(x) from gestao.%I x where %s', c->>'tabela', v_onde)
        using c->>'academia', c->>'pai_id', c->>'id' into v_linha;
      -- Sem resposta (null) também recusa.
      if privado.pode_gravar(c->>'tabela', c->>'academia', c->>'pai_id', c->>'id',
          nullif(v_antes_do_lote->(c->>'chave'), 'null'::jsonb),
          case when v_linha is not null then privado.doc_da_linha(c->>'tabela', v_linha) end) is not true then
        raise exception using errcode = 'P0001', message = 'sem-permissao', detail = c->>'caminho';
      end if;
    end loop;
    perform set_config('privado.antes_do_lote', '', true);
  end if;
  return jsonb_build_object('versao', privado.iso9(v_agora), 'docs', v_saida);
end $f$;

-- Só o lote é chamado de fora. As funções novas de privado rodam dentro dele (que
-- roda como dono): o navegador não as chama direto. As das regras de leitura
-- continuam como a migration delas deixou.
revoke all on function privado.servidor(), privado.iso9(timestamptz),
  privado.valor_do_campo(text, text, jsonb), privado.alvo(text),
  privado.doc_da_linha(text, jsonb), privado.linha_do_doc(text, text, text, text, jsonb),
  privado.especial(jsonb), privado.resolver(jsonb, jsonb, timestamptz),
  privado.mesclar(jsonb, jsonb, timestamptz), privado.por_no_caminho(jsonb, text[], jsonb, timestamptz),
  privado.pode_gravar(text, text, text, text, jsonb, jsonb), privado.refazer_presenca_dias(text, text)
  from public, anon, authenticated;
revoke all on function acoes.lote(jsonb) from public, anon;
grant execute on function acoes.lote(jsonb) to authenticated, service_role;

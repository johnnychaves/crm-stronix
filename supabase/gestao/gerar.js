// Monta a migration das tabelas da Gestão a partir de `tabelas.js`.
// A lista vai para o banco (espelho.gestao_tabelas e espelho.gestao_colunas), e
// as tabelas, o preenchimento e a conferência saem dela lá dentro, com SQL
// montado por espelho.gestao_expr e companhia. Assim a migration fica pequena.
// Puro: recebe a lista e devolve texto. Quem grava o arquivo é
// scripts/gerar-tabelas-gestao.js; o teste confere que a migration no
// repositório é a que este gerador produz.

const SCHEMA = 'gestao';

const lit = (s) => `'${String(s).replace(/'/g, "''")}'`;
const campo = (c) => `d.dados->${lit(c)}`;
const campoTexto = (c) => `d.dados->>${lit(c)}`;

// Cada tipo: o tipo da coluna, a expressão que lê o campo e quando a leitura
// conta como "não converteu" (o campo tem valor e a coluna ficou vazia).
// Texto vazio conta como sem valor (o app grava '' em campo limpo).
const temValor = (c) => `(coalesce(jsonb_typeof(${campo(c)}), 'null') <> 'null' and ${campo(c)} <> '""'::jsonb)`;
export const TIPOS = {
  t: { sql: 'text', expr: campoTexto, falha: (c) => `coalesce(jsonb_typeof(${campo(c)}) in ('object', 'array'), false)` },
  ts: { sql: 'timestamptz', expr: (c) => `espelho.data(${campoTexto(c)})` },
  dia: { sql: 'date', expr: (c) => `espelho.dia(${campoTexto(c)})` },
  num: { sql: 'numeric', expr: (c) => `espelho.numero(${campoTexto(c)})` },
  int: { sql: 'integer', expr: (c) => `espelho.inteiro4(${campoTexto(c)})` },
  cent: { sql: 'bigint', expr: (c) => `espelho.inteiro(${campoTexto(c)})` },
  // Dinheiro gravado em reais no Firestore (contratos e planos): vira centavos.
  reais: { sql: 'bigint', expr: (c) => `round(espelho.numero(${campoTexto(c)}) * 100)::bigint` },
  bool: { sql: 'boolean', expr: (c) => `espelho.booleano(${campo(c)})` },
  'txt[]': { sql: 'text[]', expr: (c) => `espelho.textos(${campo(c)})` },
  json: { sql: 'jsonb', expr: (c) => `nullif(${campo(c)}, 'null'::jsonb)`, falha: () => null },
};

const falhaDe = (tipo, c) => {
  const t = TIPOS[tipo];
  if (t.falha) return t.falha(c);
  return `(${temValor(c)} and ${t.expr(c)} is null)`;
};

// As somas que a conferência compara além das linhas: [coluna, campo, tipo].
const SOMAS = {
  contratos: [['valor_centavos', 'value', 'reais']],
  titulos: [['valor_centavos', 'valorCentavos', 'cent']],
  comprovantes: [['total_centavos', 'totalCentavos', 'cent']],
};

// Os documentos do espelho que viram linha desta tabela. `a` é a expressão da
// academia: a lista inteira (`= any(v_academias)`) ou uma só (`= a`).
function filtro(t, academia) {
  const vivo = `d.apagado_em is null`;
  if (t.global) return `d.colecao = ${lit(t.colecao)} and d.pai is null and ${vivo} and d.doc_id ${academia}`;
  if (t.pai) {
    return `d.colecao = ${lit(t.colecao)} and ${vivo} and d.tenant_id ${academia}` +
      ` and d.pai ~ ${lit(`^artifacts/[^/]+/public/data/${t.pai}/[^/]+$`)}`;
  }
  return `d.colecao = ${lit(t.colecao)} and ${vivo} and d.tenant_id ${academia}` +
    ` and d.caminho = 'artifacts/' || d.tenant_id || ${lit(`/public/data/${t.colecao}/`)} || d.doc_id`;
}

// A lista no banco: uma linha por tabela e uma por coluna.
function lista(tabelas) {
  const t = tabelas.map((x, i) => `  (${[
    i + 1, lit(x.tabela), lit(x.colecao), x.global ? 'true' : 'false',
    x.pai ? lit(x.pai) : 'null', x.chavePai ? lit(x.chavePai) : 'null',
    x.comentario ? lit(x.comentario) : 'null',
    lit(JSON.stringify(x.indices || [])), lit(JSON.stringify(SOMAS[x.tabela] || [])),
  ].join(', ')})`);
  const c = tabelas.flatMap((x) => x.colunas.map(([nome, cmp, tipo], i) =>
    `  (${lit(x.tabela)}, ${i + 1}, ${lit(nome)}, ${lit(cmp)}, ${lit(tipo)})`));
  return `
insert into espelho.gestao_tabelas (ordem, tabela, colecao, global, pai, chave_pai, comentario, indices, somas) values
${t.join(',\n')};

insert into espelho.gestao_colunas (tabela, ordem, coluna, campo, tipo) values
${c.join(',\n')};`;
}

const CASE_SQL = Object.entries(TIPOS).map(([k, v]) => `when ${lit(k)} then ${lit(v.sql)}`).join(' ');

// O preenchimento de hora em hora (espelho -> tabelas).
const PREENCHER = `
-- Preenche as tabelas pelo espelho. Grava só o documento que mudou (pela hora
-- de atualização do Firestore); com p_tudo, regrava tudo. Apaga a linha cujo
-- documento sumiu ou cuja academia saiu da Gestão. Uma execução por vez.
create or replace function espelho.preencher_tabelas(p_tudo boolean default false) returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_academias text[];
  t espelho.gestao_tabelas;
  v_chaves text[];
  v_cols text[];
  v_exprs text[];
  v_campos text[];
  v_g integer;
  v_a integer;
  v_gravados integer := 0;
  v_apagados integer := 0;
  v_por jsonb := '{}'::jsonb;
  v_copia bigint;
begin
  if not pg_try_advisory_xact_lock(hashtext('espelho.preencher_tabelas')) then
    return jsonb_build_object('pulada', true);
  end if;
  v_academias := espelho.academias_da_gestao();
  insert into espelho.copias (tipo, cursor) values ('tabelas', jsonb_build_object('tudo', p_tudo))
  returning id into v_copia;

  for t in select * from espelho.gestao_tabelas order by ordem loop
    v_chaves := case when t.global then array['id']
      else array['academia_id'] || coalesce(array[t.chave_pai], '{}') || array['id'] end;
    select coalesce(array_agg(g.coluna order by g.ordem), '{}'),
           coalesce(array_agg(espelho.gestao_expr(g.tipo, g.campo) order by g.ordem), '{}'),
           coalesce(array_agg(g.campo order by g.ordem), '{}')
      into v_cols, v_exprs, v_campos
      from espelho.gestao_colunas g where g.tabela = t.tabela;
    execute format('insert into ${SCHEMA}.%I as x (%s) select %s from espelho.documentos d where %s'
      ' on conflict (%s) do update set %s'
      ' where $1 or x.doc_atualizado_em is distinct from excluded.doc_atualizado_em',
      t.tabela,
      array_to_string(v_chaves || v_cols || array['outros', 'doc_criado_em', 'doc_atualizado_em'], ', '),
      array_to_string(
        case when t.global then '{}'::text[]
          else array['d.tenant_id'] || case when t.chave_pai is null then '{}'::text[] else array['substring(d.pai from ''[^/]+$'')'] end end
        || array['d.doc_id'] || v_exprs
        || array[case when cardinality(v_campos) = 0 then 'd.dados' else format('d.dados - %L::text[]', v_campos) end,
                 'd.criado_em', 'd.atualizado_em'], ', '),
      espelho.gestao_filtro(t, '= any($2)'),
      array_to_string(v_chaves, ', '),
      (select string_agg(format('%I = excluded.%I', c, c), ', ')
         from unnest(v_cols || array['outros', 'doc_criado_em', 'doc_atualizado_em']) c))
      using p_tudo, v_academias;
    get diagnostics v_g = row_count;
    execute format('delete from ${SCHEMA}.%I x where not exists (select 1 from espelho.documentos d where %s and %s)',
      t.tabela, espelho.gestao_liga(t), espelho.gestao_filtro(t, '= any($1)'))
      using v_academias;
    get diagnostics v_a = row_count;
    v_gravados := v_gravados + v_g; v_apagados := v_apagados + v_a;
    if v_g + v_a > 0 then v_por := v_por || jsonb_build_object(t.tabela, jsonb_build_array(v_g, v_a)); end if;
  end loop;

  -- presenca_dias (depois de presencas_mes)
  insert into ${SCHEMA}.presenca_dias as x (academia_id, lead_id, dia, hora, origens, modalidades, mes_id)
  select distinct on (p.academia_id, p.lead_id, espelho.dia(e.key))
         p.academia_id, p.lead_id, espelho.dia(e.key), e.value->>'hora',
         espelho.textos(e.value->'origens'), espelho.textos(e.value->'modalidades'), p.id
    from ${SCHEMA}.presencas_mes p
   cross join lateral jsonb_each(case when jsonb_typeof(p.dias) = 'object' then p.dias else '{}'::jsonb end) e
   where p.mes is not null and p.lead_id is not null and espelho.dia(e.key) is not null
     and jsonb_typeof(e.value) = 'object'
   order by p.academia_id, p.lead_id, espelho.dia(e.key), p.id
  on conflict (academia_id, lead_id, dia) do update set
      hora = excluded.hora, origens = excluded.origens, modalidades = excluded.modalidades, mes_id = excluded.mes_id
    where (x.hora, x.origens, x.modalidades, x.mes_id)
          is distinct from (excluded.hora, excluded.origens, excluded.modalidades, excluded.mes_id);
  get diagnostics v_g = row_count;
  delete from ${SCHEMA}.presenca_dias x
   where not exists (select 1 from ${SCHEMA}.presencas_mes p
                      where p.academia_id = x.academia_id and p.id = x.mes_id and p.lead_id = x.lead_id
                        and p.mes is not null and jsonb_typeof(p.dias) = 'object'
                        and jsonb_typeof(p.dias->to_char(x.dia, 'YYYY-MM-DD')) = 'object');
  get diagnostics v_a = row_count;
  v_gravados := v_gravados + v_g; v_apagados := v_apagados + v_a;
  if v_g + v_a > 0 then v_por := v_por || jsonb_build_object('presenca_dias', jsonb_build_array(v_g, v_a)); end if;

  update espelho.copias
     set fim = now(), gravados = v_gravados, apagados = v_apagados,
         cursor = jsonb_build_object('tudo', p_tudo, 'academias', to_jsonb(v_academias), 'tabelas', v_por)
   where id = v_copia;
  return jsonb_build_object('gravados', v_gravados, 'apagados', v_apagados, 'tabelas', v_por);
end;
$$;

revoke all on function espelho.preencher_tabelas(boolean) from public, anon, authenticated;`;


// A conferência do dia.
const CONFERIR = `
-- A conferência do dia: preenche (o que mudou) e compara cada tabela com o
-- espelho. Grava em espelho.conferencias_tabelas, substituindo as linhas do dia,
-- e devolve as medidas. Não devolve dado de aluno: só contagens e somas.
create or replace function espelho.conferir_tabelas(p_dia date)
returns table (academia_id text, tabela text, medida text, no_espelho numeric, na_tabela numeric, bate boolean)
language plpgsql
set search_path = ''
as $$
declare
  v_academias text[];
  t espelho.gestao_tabelas;
  v_docs text;
  v_daqui text;
  v_falhas text;
  s jsonb;
  v_ins constant text := 'insert into espelho.conferencias_tabelas (dia, academia_id, tabela, medida, no_espelho, na_tabela)'
    ' select $1, a, %L, %L, %s, %s from unnest($2) as u(a)';
begin
  -- Espera um preenchimento que esteja rodando; o de baixo pega a mesma trava.
  perform pg_advisory_xact_lock(hashtext('espelho.preencher_tabelas'));
  perform espelho.preencher_tabelas(false);
  v_academias := espelho.academias_da_gestao();
  delete from espelho.conferencias_tabelas c where c.dia = p_dia;

  for t in select * from espelho.gestao_tabelas order by ordem loop
    v_docs := 'from espelho.documentos d where ' || espelho.gestao_filtro(t, '= a');
    v_daqui := format('from ${SCHEMA}.%I x where %s', t.tabela, case when t.global then 'x.id = a' else 'x.academia_id = a' end);
    execute format(v_ins, t.tabela, 'linhas', format('(select count(*) %s)', v_docs), format('(select count(*) %s)', v_daqui))
      using p_dia, v_academias;
    execute format(v_ins, t.tabela, 'desatualizadas', '0',
      format('(select count(*) %s and not exists (select 1 from ${SCHEMA}.%I x where %s and x.doc_atualizado_em is not distinct from d.atualizado_em))',
        v_docs, t.tabela, espelho.gestao_liga(t)))
      using p_dia, v_academias;
    select string_agg(f || '::int', ' + ' order by g.ordem) into v_falhas
      from espelho.gestao_colunas g, lateral espelho.gestao_falha(g.tipo, g.campo) f
     where g.tabela = t.tabela and f is not null;
    if v_falhas is not null then
      execute format(v_ins, t.tabela, 'valores_que_nao_converteram', '0',
        format('(select coalesce(sum(%s), 0) %s)', v_falhas, v_docs))
        using p_dia, v_academias;
    end if;
    for s in select * from jsonb_array_elements(t.somas) loop
      execute format(v_ins, t.tabela, 'soma_' || (s->>0),
        format('(select coalesce(sum(%s), 0) %s)', espelho.gestao_expr(s->>2, s->>1), v_docs),
        format('(select coalesce(sum(x.%I), 0) %s)', s->>0, v_daqui))
        using p_dia, v_academias;
    end loop;
  end loop;

  -- presenca_dias: os dias de cada mês no espelho contra as linhas
  insert into espelho.conferencias_tabelas (dia, academia_id, tabela, medida, no_espelho, na_tabela)
  select p_dia, a, 'presenca_dias', 'linhas',
         (select count(*) from espelho.documentos d
           cross join lateral jsonb_each(case when jsonb_typeof(d.dados->'dias') = 'object' then d.dados->'dias' else '{}'::jsonb end) e
           where d.colecao = 'stronix_presencas' and d.apagado_em is null and d.tenant_id = a
             and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_presencas/' || d.doc_id
             and d.dados ? 'mes' and coalesce(d.dados->>'leadId', '') <> ''
             and espelho.dia(e.key) is not null and jsonb_typeof(e.value) = 'object'),
         (select count(*) from ${SCHEMA}.presenca_dias x where x.academia_id = a)
    from unnest(v_academias) as u(a);

  -- Documento de academia da Gestão que nenhuma tabela recebe (coleção nova).
  insert into espelho.conferencias_tabelas (dia, academia_id, tabela, medida, no_espelho, na_tabela)
  select p_dia, a, '*', 'documentos_sem_tabela',
         (select count(*) from espelho.documentos d
           where d.tenant_id = a and d.apagado_em is null and d.colecao <> 'tenants'
             and not exists (select 1 from espelho.gestao_tabelas g
                              where not g.global and d.colecao = g.colecao
                                and case when g.pai is null
                                      then d.caminho = 'artifacts/' || d.tenant_id || '/public/data/' || d.colecao || '/' || d.doc_id
                                      else d.pai ~ ('^artifacts/[^/]+/public/data/' || g.pai || '/[^/]+$') end)),
         0
    from unnest(v_academias) as u(a);

  return query
    select c.academia_id, c.tabela, c.medida, c.no_espelho, c.na_tabela, c.bate
      from espelho.conferencias_tabelas c
     where c.dia = p_dia
     order by c.bate, c.tabela, c.medida, c.academia_id;
end;
$$;

revoke all on function espelho.conferir_tabelas(date) from public, anon, authenticated;`;


export function gerarMigration(tabelas) {
  const cabecalho = `-- GERADO por scripts/gerar-tabelas-gestao.js a partir de supabase/gestao/tabelas.js.
-- Não edite à mão: mude tabelas.js e gere de novo.
--
-- Etapa 4 da divisão (https://claude.ai/artifact/1LgyLPWsJGMCXkFoqRwRih), passo 1:
-- as tabelas de verdade da STRONIX Gestão, no schema \`${SCHEMA}\`.
--
-- Por enquanto elas são preenchidas pelo espelho do Firestore (espelho.documentos)
-- e ninguém grava nelas além da função espelho.preencher_tabelas. Na noite da
-- virada o app passa a gravar aqui e o espelho para.
--
-- Só entram as academias da Gestão (com o módulo faltosos); o Stronilead fica
-- no Firebase. Cada linha guarda em \`outros\` o que o documento tem e não virou
-- coluna, e a conferência diária (espelho.conferir_tabelas) compara as tabelas
-- com o espelho: linhas, linhas desatualizadas, valores que não converteram,
-- somas de dinheiro e documentos sem tabela.
--
-- A lista de tabelas e colunas fica em espelho.gestao_tabelas e
-- espelho.gestao_colunas; as tabelas são criadas dela, e o preenchimento e a
-- conferência montam o SQL de cada tabela a partir dela (espelho.gestao_expr).
--
-- Ninguém de fora lê: o schema não é exposto pela API, anon e authenticated não
-- têm acesso, e as tabelas têm RLS ligado sem política (as políticas são o passo 2).
-- As chaves estrangeiras também ficam para depois da virada: o Firestore tem
-- referências soltas (interação de lead apagado, por exemplo).`;

  const helpers = `
create schema if not exists ${SCHEMA};
revoke all on schema ${SCHEMA} from public, anon, authenticated;
alter default privileges in schema ${SCHEMA} revoke all on tables from public, anon, authenticated;
alter default privileges in schema ${SCHEMA} revoke all on functions from public, anon, authenticated;

-- Conversões que nunca quebram o preenchimento: valor ruim vira null, e a
-- conferência conta. Marcadas immutable pelo mesmo motivo de espelho.data.

-- Dia: 'AAAA-MM-DD' como está; ISO completo pelo dia em UTC (assim o app lê o nascimento).
create or replace function espelho.dia(t text) returns date
language plpgsql immutable parallel safe
set search_path = ''
as $$
begin
  if t is null or t = '' then return null; end if;
  if t ~ '^\\d{4}-\\d{2}-\\d{2}$' then return t::date; end if;
  return (t::timestamptz at time zone 'UTC')::date;
exception when others then
  return null;
end;
$$;

-- Inteiro: número sem fração (1.5 não converte).
create or replace function espelho.inteiro(t text) returns bigint
language plpgsql immutable parallel safe
set search_path = ''
as $$
declare n numeric;
begin
  if t is null or t = '' then return null; end if;
  n := t::numeric;
  if n <> trunc(n) then return null; end if;
  return n::bigint;
exception when others then
  return null;
end;
$$;

create or replace function espelho.inteiro4(t text) returns integer
language plpgsql immutable parallel safe
set search_path = ''
as $$
begin
  return espelho.inteiro(t)::integer;
exception when others then
  return null;
end;
$$;

create or replace function espelho.booleano(j jsonb) returns boolean
language sql immutable parallel safe
set search_path = ''
as $$ select case when jsonb_typeof(j) = 'boolean' then j::text::boolean end $$;

create or replace function espelho.textos(j jsonb) returns text[]
language sql immutable parallel safe
set search_path = ''
as $$
  select case when jsonb_typeof(j) = 'array'
              then array(select jsonb_array_elements_text(j)) end
$$;

-- O campo tem valor (texto vazio conta como sem valor: o app grava '' em campo limpo).
create or replace function espelho.tem_valor(j jsonb) returns boolean
language sql immutable parallel safe
set search_path = ''
as $$ select coalesce(jsonb_typeof(j), 'null') <> 'null' and j <> '""'::jsonb $$;

-- As academias da Gestão: as que têm o módulo faltosos (a conta de src/lib/produto.js).
create or replace function espelho.academias_da_gestao() returns text[]
language sql stable
set search_path = ''
as $$
  select coalesce(array_agg(d.doc_id order by d.doc_id), '{}')
    from espelho.documentos d
   where d.colecao = 'tenants' and d.pai is null and d.apagado_em is null
     and jsonb_typeof(d.dados->'modules') = 'array' and d.dados->'modules' ? 'faltosos'
$$;

-- O preenchimento entra no histórico de cópias com o tipo 'tabelas'.
alter table espelho.copias drop constraint if exists copias_tipo_check;
alter table espelho.copias add constraint copias_tipo_check
  check (tipo in ('carga_inicial', 'continua', 'manual', 'noite', 'hora', 'tabelas'));

-- O resultado da conferência das tabelas, uma linha por medida, academia e dia.
create table if not exists espelho.conferencias_tabelas (
  id          bigint generated always as identity primary key,
  dia         date not null,                 -- dia de Brasília
  academia_id text,
  tabela      text not null,                 -- nome em ${SCHEMA}, ou '*'
  medida      text not null,                 -- linhas, desatualizadas, valores_que_nao_converteram, soma_*, documentos_sem_tabela
  no_espelho  numeric,
  na_tabela   numeric,
  bate        boolean generated always as (no_espelho is not distinct from na_tabela) stored,
  feito_em    timestamptz not null default now()
);
create index if not exists conferencias_tabelas_dia on espelho.conferencias_tabelas (dia desc, bate);
alter table espelho.conferencias_tabelas enable row level security;
revoke all on espelho.conferencias_tabelas from public, anon, authenticated;

-- A lista das tabelas da Gestão e de cada coluna (de supabase/gestao/tabelas.js).
create table espelho.gestao_tabelas (
  tabela     text primary key,      -- nome em ${SCHEMA}
  ordem      integer not null unique,
  colecao    text not null,         -- coleção do Firestore
  global     boolean not null,      -- fora de artifacts/<academia> (tenants)
  pai        text,                  -- subcoleção: a coleção do documento pai
  chave_pai  text,                  -- subcoleção: a coluna com o id do pai
  comentario text,
  indices    jsonb not null,        -- [[coluna, ...], ...]; academia_id vem na frente
  somas      jsonb not null         -- [[coluna, campo, tipo], ...] que a conferência soma
);
create table espelho.gestao_colunas (
  tabela text not null references espelho.gestao_tabelas,
  ordem  integer not null,
  coluna text not null,
  campo  text not null,             -- campo do documento no Firestore
  tipo   text not null check (tipo in (${Object.keys(TIPOS).map(lit).join(', ')})),
  primary key (tabela, ordem),
  unique (tabela, coluna),
  unique (tabela, campo)
);
alter table espelho.gestao_tabelas enable row level security;
alter table espelho.gestao_colunas enable row level security;
revoke all on espelho.gestao_tabelas, espelho.gestao_colunas from public, anon, authenticated;

-- O SQL que lê um campo do documento d com o tipo da coluna.
create or replace function espelho.gestao_expr(p_tipo text, p_campo text) returns text
language sql immutable parallel safe
set search_path = ''
as $$
  select case p_tipo
    when 't' then format('d.dados->>%L', p_campo)
    when 'ts' then format('espelho.data(d.dados->>%L)', p_campo)
    when 'dia' then format('espelho.dia(d.dados->>%L)', p_campo)
    when 'num' then format('espelho.numero(d.dados->>%L)', p_campo)
    when 'int' then format('espelho.inteiro4(d.dados->>%L)', p_campo)
    when 'cent' then format('espelho.inteiro(d.dados->>%L)', p_campo)
    when 'reais' then format('round(espelho.numero(d.dados->>%L) * 100)::bigint', p_campo)
    when 'bool' then format('espelho.booleano(d.dados->%L)', p_campo)
    when 'txt[]' then format('espelho.textos(d.dados->%L)', p_campo)
    when 'json' then format('nullif(d.dados->%L, ''null''::jsonb)', p_campo)
  end
$$;

-- Quando a leitura do campo conta como "não converteu" (null: nunca).
create or replace function espelho.gestao_falha(p_tipo text, p_campo text) returns text
language sql immutable parallel safe
set search_path = ''
as $$
  select case p_tipo
    when 'json' then null
    when 't' then format('coalesce(jsonb_typeof(d.dados->%L) in (''object'', ''array''), false)', p_campo)
    else format('(espelho.tem_valor(d.dados->%L) and %s is null)', p_campo, espelho.gestao_expr(p_tipo, p_campo))
  end
$$;

-- Os documentos do espelho que viram linha da tabela. p_academia completa
-- "d.tenant_id ..." (ou "d.doc_id ..." na global): '= any($2)', '= a'.
create or replace function espelho.gestao_filtro(t espelho.gestao_tabelas, p_academia text) returns text
language sql immutable parallel safe
set search_path = ''
as $$
  select case
    when t.global then format('d.colecao = %L and d.pai is null and d.apagado_em is null and d.doc_id %s', t.colecao, p_academia)
    when t.pai is not null then format('d.colecao = %L and d.apagado_em is null and d.tenant_id %s and d.pai ~ %L',
      t.colecao, p_academia, '^artifacts/[^/]+/public/data/' || t.pai || '/[^/]+$')
    else format('d.colecao = %L and d.apagado_em is null and d.tenant_id %s and d.caminho = ''artifacts/'' || d.tenant_id || %L || d.doc_id',
      t.colecao, p_academia, '/public/data/' || t.colecao || '/')
  end
$$;

-- Liga a linha x da tabela ao documento d.
create or replace function espelho.gestao_liga(t espelho.gestao_tabelas) returns text
language sql immutable parallel safe
set search_path = ''
as $$
  select case when t.global then 'x.id = d.doc_id'
    else 'x.academia_id = d.tenant_id'
      || case when t.chave_pai is null then '' else format(' and x.%I = substring(d.pai from ''[^/]+$'')', t.chave_pai) end
      || ' and x.id = d.doc_id'
  end
$$;

revoke all on function espelho.dia(text), espelho.inteiro(text), espelho.inteiro4(text),
  espelho.booleano(jsonb), espelho.textos(jsonb), espelho.tem_valor(jsonb), espelho.academias_da_gestao(),
  espelho.gestao_expr(text, text), espelho.gestao_falha(text, text),
  espelho.gestao_filtro(espelho.gestao_tabelas, text), espelho.gestao_liga(espelho.gestao_tabelas)
  from public, anon, authenticated;`;

  const criar = `
-- As tabelas, criadas da lista.
do $$
declare
  t espelho.gestao_tabelas;
  c record;
  v_cols text;
  v_chave text;
  i jsonb;
begin
  for t in select * from espelho.gestao_tabelas order by ordem loop
    v_chave := case when t.global then 'id'
      else 'academia_id, ' || coalesce(quote_ident(t.chave_pai) || ', ', '') || 'id' end;
    select string_agg(format('%I %s', g.coluna, case g.tipo ${CASE_SQL} end), ', ' order by g.ordem)
      into v_cols from espelho.gestao_colunas g where g.tabela = t.tabela;
    execute format('create table ${SCHEMA}.%I (%s id text not null, %s outros jsonb not null default ''{}''::jsonb,'
      ' doc_criado_em timestamptz, doc_atualizado_em timestamptz, primary key (%s))',
      t.tabela,
      case when t.global then '' else 'academia_id text not null, ' || coalesce(quote_ident(t.chave_pai) || ' text not null, ', '') end,
      coalesce(v_cols || ',', ''), v_chave);
    execute format('comment on table ${SCHEMA}.%I is %L', t.tabela, coalesce(t.comentario || ' ', '') || 'Firestore: '
      || case when t.pai is not null then t.pai || '/{mês}/' || t.colecao else t.colecao end || '.');
    for c in select * from espelho.gestao_colunas g where g.tabela = t.tabela order by g.ordem loop
      execute format('comment on column ${SCHEMA}.%I.%I is %L', t.tabela, c.coluna, 'Firestore: ' || c.campo);
    end loop;
    execute format('alter table ${SCHEMA}.%I enable row level security', t.tabela);
    for i in select * from jsonb_array_elements(t.indices) loop
      execute format('create index %I on ${SCHEMA}.%I (%s)',
        t.tabela || '_' || (select string_agg(e, '_') from jsonb_array_elements_text(i) e),
        t.tabela,
        (select string_agg(quote_ident(e), ', ') from (
          select 'academia_id' as e where not t.global
          union all select e from jsonb_array_elements_text(i) e) z));
    end loop;
  end loop;
end;
$$;

-- Uma linha por aluno e dia com presença, tirada de ${SCHEMA}.presencas_mes.
-- É a tabela que as contas de frequência, aderência e risco vão ler.
create table ${SCHEMA}.presenca_dias (
  academia_id text not null,
  lead_id     text not null,
  dia         date not null,
  hora        text,            -- HH:MM da primeira passagem ou aula do dia
  origens     text[],          -- catraca, agenda, importação
  modalidades text[],
  mes_id      text not null,   -- id da linha de ${SCHEMA}.presencas_mes ({leadId}_{AAAA-MM})
  primary key (academia_id, lead_id, dia)
);
comment on table ${SCHEMA}.presenca_dias is 'Um dia com presença de um aluno. Sai de ${SCHEMA}.presencas_mes (Firestore: stronix_presencas, campo dias).';
alter table ${SCHEMA}.presenca_dias enable row level security;
create index presenca_dias_dia on ${SCHEMA}.presenca_dias (academia_id, dia);`;

  return [cabecalho, helpers, lista(tabelas), criar, PREENCHER, CONFERIR].join('\n') + '\n';
}

// Consulta só de leitura para medir, antes de aplicar, quantos valores de cada
// coluna não converteriam. Devolve só contagens.
export function sqlDasFalhas(tabelas) {
  const partes = [];
  for (const t of tabelas) {
    for (const [nome, c, tipo] of t.colunas) {
      const f = falhaDe(tipo, c);
      if (!f) continue;
      partes.push(`select ${lit(t.tabela)} as tabela, ${lit(nome)} as coluna, count(*) filter (where ${f}) as falhas, count(*) filter (where ${temValor(c)}) as com_valor
  from espelho.documentos d where ${filtro(t, '= any(espelho_academias)')}`);
    }
  }
  return `with g as (select coalesce(array_agg(doc_id), '{}') as espelho_academias from espelho.documentos
  where colecao = 'tenants' and pai is null and apagado_em is null and dados->'modules' ? 'faltosos')
select * from (
${partes.map((p) => p.replace('from espelho.documentos d', 'from espelho.documentos d, g')).join('\nunion all\n')}
) r where falhas > 0 order by tabela, coluna;`;
}

// ---------------------------------------------------------------------------
// As tabelas só do servidor (TABELAS_SERVIDOR): uma migration à parte, porque a
// das tabelas de cima já foi aplicada e não se edita. Entram na mesma lista do
// banco (o acoes.lote e o acoes.ler as acham por ela) com espelho = false, e o
// preenchimento e a conferência passam a pular essas linhas.

const LACO = '  for t in select * from espelho.gestao_tabelas order by ordem loop';
const LACO_DO_ESPELHO = '  for t in select * from espelho.gestao_tabelas where espelho order by ordem loop';

const soDoEspelho = (sql) => {
  if (sql.split(LACO).length !== 2) throw new Error('o laço das tabelas mudou no gerador');
  return sql.replace(LACO, LACO_DO_ESPELHO);
};

// O caminho no Firestore, para o comentário da tabela.
function caminhoDe(t) {
  if (t.raiz) return `${t.colecao}/{id}`;
  if (t.pai === 'tenants') return `tenants/{academia}/${t.colecao}/{id}`;
  return `artifacts/{academia}/public/data/${t.colecao}/{id}`;
}

function ddlDaTabela(t, { soServidor = true } = {}) {
  const chaves = t.raiz ? ['id'] : ['academia_id', 'id'];
  const linhas = [
    ...(t.raiz ? [] : ['  academia_id text not null']),
    '  id text not null',
    ...t.colunas.map(([nome, , tipo]) => `  ${nome} ${TIPOS[tipo].sql}`),
    "  outros jsonb not null default '{}'::jsonb",
    '  doc_criado_em timestamptz',
    '  doc_atualizado_em timestamptz',
    `  primary key (${chaves.join(', ')})`,
  ];
  const nome = `${SCHEMA}.${t.tabela}`;
  return [
    `create table ${nome} (\n${linhas.join(',\n')}\n);`,
    `comment on table ${nome} is ${lit(`${t.comentario ? t.comentario + ' ' : ''}${soServidor ? 'Só o servidor. ' : ''}Firestore: ${caminhoDe(t)}.`)};`,
    ...t.colunas.map(([nome2, campo]) => `comment on column ${nome}.${nome2} is ${lit(`Firestore: ${campo}`)};`),
    `alter table ${nome} enable row level security;`,
    ...(t.indices || []).map((cols) => {
      const todas = [...(t.raiz ? [] : ['academia_id']), ...cols];
      return `create index ${t.tabela}_${cols.join('_')} on ${nome} (${todas.join(', ')});`;
    }),
  ].join('\n');
}

export function gerarMigrationServidor(tabelas, { primeiraOrdem = 101 } = {}) {
  const cabecalho = `-- GERADO por scripts/gerar-tabelas-gestao.js a partir de TABELAS_SERVIDOR em
-- supabase/gestao/tabelas.js. Não edite à mão: mude a lista e gere de novo.
--
-- Etapa 4 da divisão (https://claude.ai/artifact/1LgyLPWsJGMCXkFoqRwRih), passo 3,
-- parte 4: as tabelas das coleções que só a api/ usa (perfil privado da academia,
-- convites, NPS, transferências, limites de pedidos e o código do Esqueci a senha).
--
-- Entram em espelho.gestao_tabelas com espelho = false: o acoes.lote e o acoes.ler
-- as acham pela lista, e o preenchimento de hora em hora e a conferência do dia
-- pulam essas linhas (o espelho não copia essas coleções, e o preenchimento
-- apagaria o que a api/ gravou). Ninguém de fora lê: RLS ligado sem política, e a
-- regra de gravação (privado.pode_gravar) recusa o navegador.`;

  const coluna = `
alter table espelho.gestao_tabelas add column if not exists espelho boolean not null default true;
comment on column espelho.gestao_tabelas.espelho is 'false: tabela só do servidor, que o espelho não preenche nem confere.';`;

  const linhasT = tabelas.map((x, i) => `  (${[
    primeiraOrdem + i, lit(x.tabela), lit(x.colecao), x.raiz ? 'true' : 'false',
    x.pai ? lit(x.pai) : 'null', 'null', x.comentario ? lit(x.comentario) : 'null',
    lit(JSON.stringify(x.indices || [])), lit('[]'), 'false',
  ].join(', ')})`);
  const linhasC = tabelas.flatMap((x) => x.colunas.map(([nome, cmp, tipo], i) =>
    `  (${lit(x.tabela)}, ${i + 1}, ${lit(nome)}, ${lit(cmp)}, ${lit(tipo)})`));
  const lista2 = `
insert into espelho.gestao_tabelas (ordem, tabela, colecao, global, pai, chave_pai, comentario, indices, somas, espelho) values
${linhasT.join(',\n')};

insert into espelho.gestao_colunas (tabela, ordem, coluna, campo, tipo) values
${linhasC.join(',\n')};`;

  const ddl = '\n' + tabelas.map(ddlDaTabela).join('\n\n');

  return [cabecalho, coluna, lista2, ddl, soDoEspelho(PREENCHER), soDoEspelho(CONFERIR)].join('\n') + '\n';
}

// ---------------------------------------------------------------------------
// Academias de ensaio: academias que só existem no Supabase, para ensaiar a
// Gestão no banco novo antes da virada, com dados inventados. O preenchimento de
// hora em hora apaga toda linha cujo documento não está no espelho; sem esta
// troca, ele apagaria a academia de ensaio inteira. Uma academia da lista que
// também esteja no espelho com a Gestão continua sendo preenchida e limpa como
// sempre (a lista não protege academia de verdade).

// As coleções que nasceram depois de 14/12/2026 (TABELAS_NOVAS). Cada linha
// leva o próprio `espelho`: as do app o espelho preenche e confere; a do topo
// (mensagens_emails) é só do servidor. O preenchimento refeito não apaga a
// academia de ensaio, como o da 20261213080000.
export function gerarMigrationNovas(tabelas, { primeiraOrdem = 201 } = {}) {
  const cabecalho = `-- GERADO por scripts/gerar-tabelas-gestao.js a partir de TABELAS_NOVAS em
-- supabase/gestao/tabelas.js. Não edite à mão: mude a lista e gere de novo.
--
-- Etapa 4 da divisão (https://claude.ai/artifact/1LgyLPWsJGMCXkFoqRwRih): as
-- tabelas das coleções que nasceram depois de 14/12/2026 (contrato para assinar,
-- nota fiscal, mensagens e réguas, Feed, Contas a pagar, STRONIX Pay, programa
-- da catraca, Comunidade e Clube). As do app o espelho preenche e confere; a
-- mensagens_emails (do topo) é só do servidor. Quem lê cada uma está na
-- 20270102010000_gestao_regras_novas; quem grava, na 20270102020000.`;

  const linhasT = tabelas.map((x, i) => `  (${[
    primeiraOrdem + i, lit(x.tabela), lit(x.colecao), x.raiz ? 'true' : 'false',
    x.pai ? lit(x.pai) : 'null', 'null', x.comentario ? lit(x.comentario) : 'null',
    lit(JSON.stringify(x.indices || [])), lit('[]'), x.espelho === false ? 'false' : 'true',
  ].join(', ')})`);
  const linhasC = tabelas.flatMap((x) => x.colunas.map(([nome, cmp, tipo], i) =>
    `  (${lit(x.tabela)}, ${i + 1}, ${lit(nome)}, ${lit(cmp)}, ${lit(tipo)})`));
  const lista2 = `
insert into espelho.gestao_tabelas (ordem, tabela, colecao, global, pai, chave_pai, comentario, indices, somas, espelho) values
${linhasT.join(',\n')};

insert into espelho.gestao_colunas (tabela, ordem, coluna, campo, tipo) values
${linhasC.join(',\n')};`;

  const ddl = '\n' + tabelas.map((x) => ddlDaTabela(x, { soServidor: x.espelho === false || x.soServidor === true })).join('\n\n');

  return [cabecalho, lista2, ddl, semApagarEnsaio(soDoEspelho(PREENCHER)), soDoEspelho(CONFERIR)].join('\n') + '\n';
}

const APAGA = `execute format('delete from ${SCHEMA}.%I x where not exists (select 1 from espelho.documentos d where %s and %s)',
      t.tabela, espelho.gestao_liga(t), espelho.gestao_filtro(t, '= any($1)'))
      using v_academias;`;
const APAGA_SEM_ENSAIO = `execute format('delete from ${SCHEMA}.%I x where %s and not exists (select 1 from espelho.documentos d where %s and %s)',
      t.tabela, case when t.global then 'x.id <> all($2)' else 'x.academia_id <> all($2)' end,
      espelho.gestao_liga(t), espelho.gestao_filtro(t, '= any($1)'))
      using v_academias, v_ensaio;`;
const DECLARA = '  v_academias text[];\n';
const LE_ACADEMIAS = '  v_academias := espelho.academias_da_gestao();\n';

const umaVez = (sql, de, para) => {
  if (sql.split(de).length !== 2) throw new Error('o preenchimento mudou no gerador');
  return sql.replace(de, para);
};

export const semApagarEnsaio = (sql) => [
  [APAGA, APAGA_SEM_ENSAIO],
  [DECLARA, `${DECLARA}  v_ensaio text[];\n`],
  [LE_ACADEMIAS, `${LE_ACADEMIAS}  v_ensaio := array(select e.id from espelho.academias_de_ensaio e where e.id <> all(v_academias));\n`],
].reduce((s, [de, para]) => umaVez(s, de, para), sql);

export function gerarMigrationEnsaio() {
  const cabecalho = `-- GERADO por scripts/gerar-tabelas-gestao.js (gerarMigrationEnsaio em
-- supabase/gestao/gerar.js). Não edite à mão.
--
-- Ensaio da Gestão no Supabase antes da virada (etapa 4 da divisão,
-- https://claude.ai/artifact/1LgyLPWsJGMCXkFoqRwRih): academias que só existem
-- aqui, com dados inventados. O preenchimento de hora em hora apaga a linha cujo
-- documento não está no espelho; com esta troca, ele deixa em paz as academias
-- de espelho.academias_de_ensaio. Academia de verdade (no espelho, com a Gestão)
-- não fica protegida mesmo que entre na lista.`;

  const tabela = `
create table if not exists espelho.academias_de_ensaio (
  id text primary key,
  criada_em timestamptz not null default now()
);
comment on table espelho.academias_de_ensaio is 'Academias só do Supabase, para ensaiar a Gestão; o preenchimento pelo espelho não apaga as linhas delas.';
alter table espelho.academias_de_ensaio enable row level security;
revoke all on espelho.academias_de_ensaio from public, anon, authenticated;`;

  return [cabecalho, tabela, semApagarEnsaio(soDoEspelho(PREENCHER))].join('\n') + '\n';
}

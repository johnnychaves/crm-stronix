// Monta a migration das tabelas da Gestão a partir de `tabelas.js`.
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

// As colunas da chave (além do id) e as expressões que as leem do espelho.
function chaves(t) {
  if (t.global) return [];
  const k = [{ col: 'academia_id', expr: 'd.tenant_id' }];
  if (t.chavePai) k.push({ col: t.chavePai, expr: `substring(d.pai from '[^/]+$')` });
  return k;
}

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

// Liga a linha da tabela ao documento do espelho.
function liga(t) {
  return [...chaves(t).map((k) => `x.${k.col} = ${k.expr}`), 'x.id = d.doc_id'].join(' and ');
}

const daAcademia = (t, a) => (t.global ? `x.id = ${a}` : `x.academia_id = ${a}`);

function criarTabela(t) {
  const linhas = [
    ...chaves(t).map((k) => `  ${k.col} text not null,`),
    '  id text not null,',
    ...t.colunas.map(([nome, , tipo]) => `  ${nome} ${TIPOS[tipo].sql},`),
    `  outros jsonb not null default '{}'::jsonb,`,
    '  doc_criado_em timestamptz,',
    '  doc_atualizado_em timestamptz,',
    `  primary key (${[...chaves(t).map((k) => k.col), 'id'].join(', ')})`,
  ];
  const out = [`create table ${SCHEMA}.${t.tabela} (`, ...linhas, ');'];
  const origem = t.pai ? `${t.pai}/{mês}/${t.colecao}` : t.colecao;
  out.push(`comment on table ${SCHEMA}.${t.tabela} is ${lit(`${t.comentario ? `${t.comentario} ` : ''}Firestore: ${origem}.`)};`);
  for (const [nome, c] of t.colunas) out.push(`comment on column ${SCHEMA}.${t.tabela}.${nome} is ${lit(`Firestore: ${c}`)};`);
  out.push(`alter table ${SCHEMA}.${t.tabela} enable row level security;`);
  for (const cols of t.indices || []) {
    const todas = t.global ? cols : ['academia_id', ...cols];
    out.push(`create index ${t.tabela}_${cols.join('_')} on ${SCHEMA}.${t.tabela} (${todas.join(', ')});`);
  }
  return out.join('\n');
}

function preencherTabela(t) {
  const ks = chaves(t);
  const mapeados = t.colunas.map(([, c]) => c);
  const cols = [...ks.map((k) => k.col), 'id', ...t.colunas.map(([n]) => n), 'outros', 'doc_criado_em', 'doc_atualizado_em'];
  const exprs = [
    ...ks.map((k) => k.expr),
    'd.doc_id',
    ...t.colunas.map(([, c, tipo]) => TIPOS[tipo].expr(c)),
    mapeados.length ? `d.dados - array[${mapeados.map(lit).join(', ')}]::text[]` : 'd.dados',
    'd.criado_em',
    'd.atualizado_em',
  ];
  const conflito = [...ks.map((k) => k.col), 'id'];
  const sets = cols.filter((c) => !conflito.includes(c)).map((c) => `      ${c} = excluded.${c}`);
  return `
  -- ${t.tabela}
  insert into ${SCHEMA}.${t.tabela} as x (${cols.join(', ')})
  select ${exprs.join(',\n         ')}
    from espelho.documentos d
   where ${filtro(t, '= any(v_academias)')}
  on conflict (${conflito.join(', ')}) do update set
${sets.join(',\n')}
    where p_tudo or x.doc_atualizado_em is distinct from excluded.doc_atualizado_em;
  get diagnostics v_g = row_count;
  delete from ${SCHEMA}.${t.tabela} x
   where not exists (select 1 from espelho.documentos d where ${liga(t)} and ${filtro(t, '= any(v_academias)')});
  get diagnostics v_a = row_count;
  v_gravados := v_gravados + v_g; v_apagados := v_apagados + v_a;
  if v_g + v_a > 0 then v_por := v_por || jsonb_build_object(${lit(t.tabela)}, jsonb_build_array(v_g, v_a)); end if;`;
}

const PRESENCA_DIAS_TABELA = `
-- Uma linha por aluno e dia com presença, tirada de gestao.presencas_mes.
-- É a tabela que as contas de frequência, aderência e risco vão ler.
create table ${SCHEMA}.presenca_dias (
  academia_id text not null,
  lead_id     text not null,
  dia         date not null,
  hora        text,            -- HH:MM da primeira passagem ou aula do dia
  origens     text[],          -- catraca, agenda, importação
  modalidades text[],
  mes_id      text not null,   -- id da linha de gestao.presencas_mes ({leadId}_{AAAA-MM})
  primary key (academia_id, lead_id, dia)
);
comment on table ${SCHEMA}.presenca_dias is 'Um dia com presença de um aluno. Sai de gestao.presencas_mes (Firestore: stronix_presencas, campo dias).';
alter table ${SCHEMA}.presenca_dias enable row level security;
create index presenca_dias_dia on ${SCHEMA}.presenca_dias (academia_id, dia);`;

const PRESENCA_DIAS_PREENCHER = `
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
  if v_g + v_a > 0 then v_por := v_por || jsonb_build_object('presenca_dias', jsonb_build_array(v_g, v_a)); end if;`;

function conferirTabela(t) {
  const conta = (medida, espelho, tabela) => `
  insert into espelho.conferencias_tabelas (dia, academia_id, tabela, medida, no_espelho, na_tabela)
  select p_dia, a, ${lit(t.tabela)}, ${lit(medida)},
         ${espelho},
         ${tabela}
    from unnest(v_academias) as u(a);`;
  const docs = `from espelho.documentos d where ${filtro(t, '= a')}`;
  const falhas = t.colunas.map(([, c, tipo]) => falhaDe(tipo, c)).filter(Boolean);
  const partes = [
    conta('linhas', `(select count(*) ${docs})`,
      `(select count(*) from ${SCHEMA}.${t.tabela} x where ${daAcademia(t, 'a')})`),
    conta('desatualizadas', '0',
      `(select count(*) ${docs} and not exists (select 1 from ${SCHEMA}.${t.tabela} x where ${liga(t)}` +
      ` and x.doc_atualizado_em is not distinct from d.atualizado_em))`),
  ];
  if (falhas.length) {
    partes.push(conta('valores_que_nao_converteram', '0',
      `(select coalesce(sum(${falhas.map((f) => `${f}::int`).join(' + ')}), 0) ${docs})`));
  }
  for (const [col, c, tipo] of SOMAS[t.tabela] || []) {
    partes.push(conta(`soma_${col}`, `(select coalesce(sum(${TIPOS[tipo].expr(c)}), 0) ${docs})`,
      `(select coalesce(sum(x.${col}), 0) from ${SCHEMA}.${t.tabela} x where ${daAcademia(t, 'a')})`));
  }
  return `\n  -- ${t.tabela}${partes.join('')}`;
}

const PRESENCA_DIAS_CONFERIR = `
  -- presenca_dias: os dias de cada mês no espelho contra as linhas
  insert into espelho.conferencias_tabelas (dia, academia_id, tabela, medida, no_espelho, na_tabela)
  select p_dia, a, 'presenca_dias', 'linhas',
         (select count(*) from espelho.documentos d
           cross join lateral jsonb_each(case when jsonb_typeof(d.dados->'dias') = 'object' then d.dados->'dias' else '{}'::jsonb end) e
           where ${filtro({ colecao: 'stronix_presencas' }, '= a')}
             and d.dados ? 'mes' and coalesce(d.dados->>'leadId', '') <> ''
             and espelho.dia(e.key) is not null and jsonb_typeof(e.value) = 'object'),
         (select count(*) from ${SCHEMA}.presenca_dias x where x.academia_id = a)
    from unnest(v_academias) as u(a);`;

function semTabela(tabelas) {
  const diretas = tabelas.filter((t) => !t.global && !t.pai).map((t) => t.colecao);
  const filhas = tabelas.filter((t) => t.pai);
  const cobertas = [
    `d.caminho = 'artifacts/' || d.tenant_id || '/public/data/' || d.colecao || '/' || d.doc_id and d.colecao in (${diretas.map(lit).join(', ')})`,
    ...filhas.map((t) => `d.colecao = ${lit(t.colecao)} and d.pai ~ ${lit(`^artifacts/[^/]+/public/data/${t.pai}/[^/]+$`)}`),
  ];
  return `
  -- Documento de academia da Gestão que nenhuma tabela recebe (coleção nova).
  insert into espelho.conferencias_tabelas (dia, academia_id, tabela, medida, no_espelho, na_tabela)
  select p_dia, a, '*', 'documentos_sem_tabela',
         (select count(*) from espelho.documentos d
           where d.tenant_id = a and d.apagado_em is null and d.colecao <> 'tenants'
             and not ((${cobertas.join(') or (')}))),
         0
    from unnest(v_academias) as u(a);`;
}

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

revoke all on function espelho.dia(text), espelho.inteiro(text), espelho.inteiro4(text),
  espelho.booleano(jsonb), espelho.textos(jsonb), espelho.academias_da_gestao()
  from public, anon, authenticated;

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
revoke all on espelho.conferencias_tabelas from public, anon, authenticated;`;

  const tabelasSql = tabelas.map(criarTabela).join('\n\n') + '\n' + PRESENCA_DIAS_TABELA;

  const preencher = `
-- Preenche as tabelas pelo espelho. Grava só o documento que mudou (pela hora
-- de atualização do Firestore); com p_tudo, regrava tudo. Apaga a linha cujo
-- documento sumiu ou cuja academia saiu da Gestão. Uma execução por vez.
create or replace function espelho.preencher_tabelas(p_tudo boolean default false) returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_academias text[];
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
${tabelas.map(preencherTabela).join('\n')}
${PRESENCA_DIAS_PREENCHER}

  update espelho.copias
     set fim = now(), gravados = v_gravados, apagados = v_apagados,
         cursor = jsonb_build_object('tudo', p_tudo, 'academias', to_jsonb(v_academias), 'tabelas', v_por)
   where id = v_copia;
  return jsonb_build_object('gravados', v_gravados, 'apagados', v_apagados, 'tabelas', v_por);
end;
$$;

revoke all on function espelho.preencher_tabelas(boolean) from public, anon, authenticated;`;

  const conferir = `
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
begin
  -- Espera um preenchimento que esteja rodando; o de baixo pega a mesma trava.
  perform pg_advisory_xact_lock(hashtext('espelho.preencher_tabelas'));
  perform espelho.preencher_tabelas(false);
  v_academias := espelho.academias_da_gestao();
  delete from espelho.conferencias_tabelas c where c.dia = p_dia;
${tabelas.map(conferirTabela).join('\n')}
${PRESENCA_DIAS_CONFERIR}
${semTabela(tabelas)}

  return query
    select c.academia_id, c.tabela, c.medida, c.no_espelho, c.na_tabela, c.bate
      from espelho.conferencias_tabelas c
     where c.dia = p_dia
     order by c.bate, c.tabela, c.medida, c.academia_id;
end;
$$;

revoke all on function espelho.conferir_tabelas(date) from public, anon, authenticated;`;

  const agenda = `
-- Agendamentos (pg_cron). Ficam como comentário: entram só com o OK do Johnny,
-- depois de aplicar esta migration e conferir a primeira carga à mão.
--
-- De hora em hora, aos 40 minutos (a cópia de hora termina antes):
-- select cron.schedule('gestao-preencher', '40 * * * *', $$ select espelho.preencher_tabelas(false) $$);
--
-- Todo dia às 4h05 de Brasília (7h05 UTC), depois da cópia da noite, regravando tudo:
-- select cron.schedule('gestao-preencher-tudo', '5 7 * * *', $$ select espelho.preencher_tabelas(true) $$);
--
-- A conferência roda dentro da conferência do espelho (função espelho, ?modo=conferir,
-- 4h30 de Brasília), que manda o aviso por e-mail quando a mesma medida não bate dois dias seguidos.
--
-- Para desligar: select cron.unschedule('gestao-preencher'); select cron.unschedule('gestao-preencher-tudo');`;

  return [cabecalho, helpers, '\n-- As tabelas.\n', tabelasSql, preencher, conferir, agenda].join('\n') + '\n';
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

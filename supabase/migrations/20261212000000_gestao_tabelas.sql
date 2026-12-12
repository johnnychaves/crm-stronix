-- GERADO por scripts/gerar-tabelas-gestao.js a partir de supabase/gestao/tabelas.js.
-- Não edite à mão: mude tabelas.js e gere de novo.
--
-- Etapa 4 da divisão (https://claude.ai/artifact/1LgyLPWsJGMCXkFoqRwRih), passo 1:
-- as tabelas de verdade da STRONIX Gestão, no schema `gestao`.
--
-- Por enquanto elas são preenchidas pelo espelho do Firestore (espelho.documentos)
-- e ninguém grava nelas além da função espelho.preencher_tabelas. Na noite da
-- virada o app passa a gravar aqui e o espelho para.
--
-- Só entram as academias da Gestão (com o módulo faltosos); o Stronilead fica
-- no Firebase. Cada linha guarda em `outros` o que o documento tem e não virou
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
-- referências soltas (interação de lead apagado, por exemplo).

create schema if not exists gestao;
revoke all on schema gestao from public, anon, authenticated;
alter default privileges in schema gestao revoke all on tables from public, anon, authenticated;
alter default privileges in schema gestao revoke all on functions from public, anon, authenticated;

-- Conversões que nunca quebram o preenchimento: valor ruim vira null, e a
-- conferência conta. Marcadas immutable pelo mesmo motivo de espelho.data.

-- Dia: 'AAAA-MM-DD' como está; ISO completo pelo dia em UTC (assim o app lê o nascimento).
create or replace function espelho.dia(t text) returns date
language plpgsql immutable parallel safe
set search_path = ''
as $$
begin
  if t is null or t = '' then return null; end if;
  if t ~ '^\d{4}-\d{2}-\d{2}$' then return t::date; end if;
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
  tabela      text not null,                 -- nome em gestao, ou '*'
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
  tabela     text primary key,      -- nome em gestao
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
  tipo   text not null check (tipo in ('t', 'ts', 'dia', 'num', 'int', 'cent', 'reais', 'bool', 'txt[]', 'json')),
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
  from public, anon, authenticated;

insert into espelho.gestao_tabelas (ordem, tabela, colecao, global, pai, chave_pai, comentario, indices, somas) values
  (1, 'academias', 'tenants', true, null, null, 'Uma linha por academia da Gestão.', '[]', '[]'),
  (2, 'usuarios', 'stronix_users', false, null, null, 'Quem entra no sistema (cadastro da equipe com login).', '[["auth_uid"]]', '[]'),
  (3, 'equipe', 'stronix_equipe', false, null, null, 'A ficha de cada pessoa da equipe (Equipe & acessos).', '[]', '[]'),
  (4, 'professores', 'stronix_professores', false, null, null, null, '[]', '[]'),
  (5, 'funis', 'stronix_funnels', false, null, null, null, '[]', '[]'),
  (6, 'etapas', 'stronix_statuses', false, null, null, null, '[["funil_id"]]', '[]'),
  (7, 'origens', 'stronix_sources', false, null, null, null, '[]', '[]'),
  (8, 'motivos_perda', 'stronix_loss_reasons', false, null, null, null, '[]', '[]'),
  (9, 'modalidades', 'stronix_modalities', false, null, null, null, '[]', '[]'),
  (10, 'unidades', 'stronix_units', false, null, null, null, '[]', '[]'),
  (11, 'dores', 'stronix_dores', false, null, null, null, '[]', '[]'),
  (12, 'etiquetas', 'stronix_tags', false, null, null, null, '[]', '[]'),
  (13, 'planos', 'stronix_planos', false, null, null, 'Os contratos à venda (catálogo).', '[]', '[]'),
  (14, 'leads', 'stronix_leads', false, null, null, 'Leads e clientes.', '[["consultor_id"],["balde"],["funil_id","etapa"],["zap_chave"],["professor_id"]]', '[]'),
  (15, 'interacoes', 'stronix_interactions', false, null, null, 'A linha do tempo de cada lead.', '[["lead_id","criado_em"],["criado_em"],["tipo","criado_em"]]', '[]'),
  (16, 'contratos', 'stronix_contratos', false, null, null, 'Contratos vendidos. Valores em centavos, do contrato inteiro (no Firestore, em reais).', '[["lead_id"],["vendido_em"],["fim"]]', '[["valor_centavos","value","reais"]]'),
  (17, 'titulos', 'stronix_titulos', false, null, null, 'Parcelas e cobranças do cliente. Valores em centavos.', '[["lead_id"],["contrato_id"],["status","vencimento"]]', '[["valor_centavos","valorCentavos","cent"]]'),
  (18, 'comprovantes', 'stronix_comprovantes', false, null, null, null, '[["lead_id"]]', '[["total_centavos","totalCentavos","cent"]]'),
  (19, 'agendamentos', 'stronix_aulas', false, null, null, 'Visitas e aulas experimentais marcadas (no Firestore, stronix_aulas).', '[["lead_id"],["marcado_para"]]', '[]'),
  (20, 'presencas_mes', 'stronix_presencas', false, null, null, 'Presenças de um aluno num mês, como no Firestore. A conta usa gestao.presenca_dias.', '[["lead_id"]]', '[]'),
  (21, 'faltosos', 'stronix_faltosos', false, null, null, null, '[["professor_id"]]', '[]'),
  (22, 'catraca_vinculos', 'stronix_catraca_vinculos', false, null, null, null, '[["lead_id"]]', '[]'),
  (23, 'agenda_grades', 'stronix_grades', false, null, null, null, '[]', '[]'),
  (24, 'agenda_fixos', 'stronix_agenda_fixos', false, null, null, null, '[]', '[]'),
  (25, 'agenda_aulas', 'stronix_agenda_aulas', false, null, null, null, '[["dia"]]', '[]'),
  (26, 'exp_vagas', 'stronix_exp_vagas', false, null, null, 'Vaga ocupada num horário de aula experimental ou de visita.', '[]', '[]'),
  (27, 'freepass', 'stronix_freepass', false, null, null, null, '[["lead_id"]]', '[]'),
  (28, 'metas', 'stronix_metas', false, null, null, 'As metas de cada mês (id é o mês, AAAA-MM).', '[]', '[]'),
  (29, 'configuracoes', 'stronix_config', false, null, null, 'Os documentos de configuração (general, faltosos, financeiro, metas, carreira, comissoes). Tudo em outros.', '[]', '[]'),
  (30, 'registro', 'stronix_registro', false, null, null, 'O Registro geral da ficha. Ninguém edita nem apaga.', '[["lead_id"]]', '[]'),
  (31, 'rotina_modelos', 'stronix_rotina_modelos', false, null, null, null, '[]', '[]'),
  (32, 'rotina_versoes', 'stronix_rotina_versoes', false, null, null, null, '[]', '[]'),
  (33, 'rotina_marcas', 'stronix_rotina_marcas', false, null, null, null, '[["dia"]]', '[]'),
  (34, 'meta_dias_batidos', 'stronix_daily_goal_history', false, null, null, 'Os dias em que cada pessoa bateu a Meta diária.', '[["consultor_id","dia"]]', '[]'),
  (35, 'comissao_regras', 'stronix_comissao_regras', false, null, null, null, '[]', '[]'),
  (36, 'comissao_fechamentos', 'stronix_comissao_fechamentos', false, null, null, 'O mês de comissão fechado (id é o mês).', '[]', '[]'),
  (37, 'comissao_fechamento_pessoas', 'pessoas', false, 'stronix_comissao_fechamentos', 'fechamento_mes', 'A comissão congelada de cada pessoa no mês fechado (id é o usuário).', '[]', '[]'),
  (38, 'nps_pesquisas', 'stronix_nps_pesquisas', false, null, null, null, '[]', '[]'),
  (39, 'perfis', 'stronix_perfis', false, null, null, 'Perfis de acesso.', '[]', '[]'),
  (40, 'nextfit_alunos', 'stronix_nextfit_alunos', false, null, null, null, '[]', '[]'),
  (41, 'importacoes_nextfit', 'stronix_importacoes_nextfit', false, null, null, null, '[]', '[]');

insert into espelho.gestao_colunas (tabela, ordem, coluna, campo, tipo) values
  ('academias', 1, 'nome', 'displayName', 't'),
  ('academias', 2, 'status', 'status', 't'),
  ('academias', 3, 'plano', 'plan', 't'),
  ('academias', 4, 'modulos', 'modules', 'txt[]'),
  ('academias', 5, 'configuracoes', 'settings', 'json'),
  ('academias', 6, 'integracoes', 'integrations', 'json'),
  ('academias', 7, 'teste_ate', 'trialEndsAt', 'ts'),
  ('academias', 8, 'criado_em', 'createdAt', 'ts'),
  ('academias', 9, 'atualizado_em', 'updatedAt', 'ts'),
  ('usuarios', 1, 'nome', 'name', 't'),
  ('usuarios', 2, 'email', 'email', 't'),
  ('usuarios', 3, 'papel', 'role', 't'),
  ('usuarios', 4, 'auth_uid', 'authUid', 't'),
  ('usuarios', 5, 'professor_id', 'professorId', 't'),
  ('usuarios', 6, 'acesso', 'acesso', 'json'),
  ('usuarios', 7, 'trilha_id', 'trilhaId', 't'),
  ('usuarios', 8, 'nivel', 'nivel', 't'),
  ('usuarios', 9, 'nivel_desde', 'nivelDesde', 't'),
  ('usuarios', 10, 'meta_prospeccao', 'dailyVolumeTarget', 'int'),
  ('usuarios', 11, 'criado_em', 'createdAt', 'ts'),
  ('equipe', 1, 'nome', 'nome', 't'),
  ('equipe', 2, 'funcao', 'funcao', 't'),
  ('equipe', 3, 'status', 'status', 't'),
  ('equipe', 4, 'usuario_id', 'userId', 't'),
  ('equipe', 5, 'professor_id', 'professorId', 't'),
  ('equipe', 6, 'vinculo', 'vinculo', 't'),
  ('equipe', 7, 'cpf', 'cpf', 't'),
  ('equipe', 8, 'rg', 'rg', 't'),
  ('equipe', 9, 'nascimento', 'nascimento', 'dia'),
  ('equipe', 10, 'celular', 'celular', 't'),
  ('equipe', 11, 'email_pessoal', 'emailPessoal', 't'),
  ('equipe', 12, 'cref', 'cref', 't'),
  ('equipe', 13, 'endereco', 'endereco', 'json'),
  ('equipe', 14, 'movimentacoes', 'movimentacoes', 'json'),
  ('equipe', 15, 'criado_em', 'createdAt', 'ts'),
  ('equipe', 16, 'atualizado_em', 'updatedAt', 'ts'),
  ('professores', 1, 'nome', 'nome', 't'),
  ('professores', 2, 'ativo', 'ativo', 'bool'),
  ('professores', 3, 'modalidade_ids', 'modalidadeIds', 'txt[]'),
  ('professores', 4, 'ordem', 'order', 'int'),
  ('professores', 5, 'nivel', 'nivel', 't'),
  ('professores', 6, 'nivel_desde', 'nivelDesde', 't'),
  ('professores', 7, 'trilha_id', 'trilhaId', 't'),
  ('professores', 8, 'nps_codigo', 'npsCode', 't'),
  ('professores', 9, 'criado_em', 'createdAt', 'ts'),
  ('funis', 1, 'nome', 'name', 't'),
  ('funis', 2, 'ordem', 'order', 'int'),
  ('funis', 3, 'padrao', 'isDefault', 'bool'),
  ('funis', 4, 'tipo_sistema', 'systemKind', 't'),
  ('funis', 5, 'criado_em', 'createdAt', 'ts'),
  ('etapas', 1, 'funil_id', 'funnelId', 't'),
  ('etapas', 2, 'nome', 'name', 't'),
  ('etapas', 3, 'ordem', 'order', 'int'),
  ('etapas', 4, 'cor', 'color', 't'),
  ('etapas', 5, 'do_sistema', 'isSystem', 'bool'),
  ('etapas', 6, 'de_entrada', 'isEntry', 'bool'),
  ('origens', 1, 'nome', 'name', 't'),
  ('origens', 2, 'canal', 'channel', 't'),
  ('origens', 3, 'criado_em', 'createdAt', 'ts'),
  ('motivos_perda', 1, 'nome', 'name', 't'),
  ('motivos_perda', 2, 'nota', 'note', 't'),
  ('motivos_perda', 3, 'criado_em', 'createdAt', 'ts'),
  ('modalidades', 1, 'nome', 'name', 't'),
  ('modalidades', 2, 'cor', 'color', 't'),
  ('modalidades', 3, 'ordem', 'order', 'int'),
  ('modalidades', 4, 'criado_em', 'createdAt', 'ts'),
  ('unidades', 1, 'nome', 'name', 't'),
  ('unidades', 2, 'endereco', 'address', 't'),
  ('unidades', 3, 'ordem', 'order', 'int'),
  ('unidades', 4, 'criado_em', 'createdAt', 'ts'),
  ('dores', 1, 'nome', 'name', 't'),
  ('dores', 2, 'descricao', 'description', 't'),
  ('dores', 3, 'ordem', 'order', 'int'),
  ('dores', 4, 'criado_em', 'createdAt', 'ts'),
  ('etiquetas', 1, 'nome', 'name', 't'),
  ('etiquetas', 2, 'cor', 'color', 't'),
  ('etiquetas', 3, 'descricao', 'description', 't'),
  ('etiquetas', 4, 'criado_em', 'createdAt', 'ts'),
  ('planos', 1, 'nome', 'name', 't'),
  ('planos', 2, 'ativo', 'active', 'bool'),
  ('planos', 3, 'meses', 'durationMonths', 'num'),
  ('planos', 4, 'valor_centavos', 'value', 'reais'),
  ('planos', 5, 'ordem', 'order', 'int'),
  ('planos', 6, 'tipo', 'tipo', 't'),
  ('planos', 7, 'modalidade_id', 'modalityId', 't'),
  ('planos', 8, 'modalidade_ids', 'modalityIds', 'txt[]'),
  ('planos', 9, 'parcelas_cartao', 'parcelasCartao', 'int'),
  ('planos', 10, 'gera_comissao', 'geraComissao', 'bool'),
  ('planos', 11, 'percentual_meta', 'percentualMeta', 'num'),
  ('planos', 12, 'adicionais_aceitos', 'adicionaisAceitos', 'txt[]'),
  ('planos', 13, 'trancamento', 'trancamento', 'json'),
  ('planos', 14, 'agenda', 'agenda', 'json'),
  ('planos', 15, 'criado_em', 'createdAt', 'ts'),
  ('leads', 1, 'nome', 'name', 't'),
  ('leads', 2, 'whatsapp', 'whatsapp', 't'),
  ('leads', 3, 'email', 'email', 't'),
  ('leads', 4, 'cpf', 'cpf', 't'),
  ('leads', 5, 'rg', 'rg', 't'),
  ('leads', 6, 'sexo', 'sexo', 't'),
  ('leads', 7, 'nascimento', 'birthDate', 'dia'),
  ('leads', 8, 'aniversario', 'birthMonthDay', 't'),
  ('leads', 9, 'funil_id', 'funnelId', 't'),
  ('leads', 10, 'etapa', 'status', 't'),
  ('leads', 11, 'etapa_desde', 'statusEnteredAt', 'ts'),
  ('leads', 12, 'origem', 'source', 't'),
  ('leads', 13, 'dor', 'dor', 't'),
  ('leads', 14, 'modalidade', 'modalidade', 't'),
  ('leads', 15, 'etiquetas', 'tags', 'txt[]'),
  ('leads', 16, 'observacao', 'observation', 't'),
  ('leads', 17, 'balde', 'lifecycleBucket', 't'),
  ('leads', 18, 'ciclo', 'lifecycleStage', 't'),
  ('leads', 19, 'consultor_id', 'consultantId', 't'),
  ('leads', 20, 'consultor_nome', 'consultantName', 't'),
  ('leads', 21, 'consultor_auth_uid', 'consultantAuthUid', 't'),
  ('leads', 22, 'professor_id', 'professorId', 't'),
  ('leads', 23, 'professor_nome', 'professorName', 't'),
  ('leads', 24, 'convertido', 'isConverted', 'bool'),
  ('leads', 25, 'convertido_em', 'convertedAt', 'ts'),
  ('leads', 26, 'cliente_desde', 'clienteSince', 'ts'),
  ('leads', 27, 'perdido_em', 'lostAt', 'ts'),
  ('leads', 28, 'motivo_perda', 'lossReason', 't'),
  ('leads', 29, 'criado_em', 'createdAt', 'ts'),
  ('leads', 30, 'ultima_interacao_em', 'lastInteractionAt', 'ts'),
  ('leads', 31, 'interacoes', 'interactionsCount', 'int'),
  ('leads', 32, 'proximo_contato', 'nextFollowUp', 'ts'),
  ('leads', 33, 'proximo_contato_tipo', 'nextFollowUpType', 't'),
  ('leads', 34, 'agendamento_tipo', 'appointmentType', 't'),
  ('leads', 35, 'agendamento_em', 'appointmentScheduledFor', 'ts'),
  ('leads', 36, 'agendamento_desfecho', 'appointmentOutcome', 't'),
  ('leads', 37, 'contrato_atual_id', 'currentContractId', 't'),
  ('leads', 38, 'contrato_atual_status', 'currentContractStatus', 't'),
  ('leads', 39, 'contrato_atual_inicio', 'currentContractStartsAt', 'ts'),
  ('leads', 40, 'contrato_atual_fim', 'currentContractEndsAt', 'ts'),
  ('leads', 41, 'contrato_atual_valor_centavos', 'currentContractValue', 'reais'),
  ('leads', 42, 'plano_atual_nome', 'currentPlanName', 't'),
  ('leads', 43, 'menor', 'isMinor', 'bool'),
  ('leads', 44, 'responsavel', 'guardian', 'json'),
  ('leads', 45, 'endereco', 'address', 'json'),
  ('leads', 46, 'presenca', 'presenca', 'json'),
  ('leads', 47, 'risco', 'risco', 'json'),
  ('leads', 48, 'indicado_por_id', 'referredById', 't'),
  ('leads', 49, 'indicado_por_nome', 'referredByName', 't'),
  ('leads', 50, 'indicado_em', 'referredAt', 'ts'),
  ('leads', 51, 'foto_url', 'photoUrl', 't'),
  ('leads', 52, 'zap_chave', 'zapMatchKey', 't'),
  ('leads', 53, 'cpf_digitos', 'cpfDigits', 't'),
  ('leads', 54, 'whatsapp_digitos', 'whatsappDigits', 't'),
  ('leads', 55, 'teste', 'teste', 'bool'),
  ('leads', 56, 'lote_importacao', 'importBatchId', 't'),
  ('interacoes', 1, 'lead_id', 'leadId', 't'),
  ('interacoes', 2, 'tipo', 'type', 't'),
  ('interacoes', 3, 'texto', 'text', 't'),
  ('interacoes', 4, 'criado_em', 'createdAt', 'ts'),
  ('interacoes', 5, 'autor_id', 'actorId', 't'),
  ('interacoes', 6, 'autor_auth_uid', 'actorAuthUid', 't'),
  ('interacoes', 7, 'autor_nome', 'consultantName', 't'),
  ('interacoes', 8, 'dono_lead_id', 'leadConsultantId', 't'),
  ('interacoes', 9, 'dono_lead_auth_uid', 'leadConsultantAuthUid', 't'),
  ('interacoes', 10, 'volume', 'volumeKind', 't'),
  ('interacoes', 11, 'categoria_meta', 'dailyGoalCategory', 't'),
  ('interacoes', 12, 'dono_meta_id', 'goalOwnerId', 't'),
  ('interacoes', 13, 'de_etapa', 'fromStatus', 't'),
  ('interacoes', 14, 'para_etapa', 'toStatus', 't'),
  ('interacoes', 15, 'funil_id', 'funnelId', 't'),
  ('interacoes', 16, 'de_funil_id', 'fromFunnelId', 't'),
  ('interacoes', 17, 'desfecho', 'appointmentOutcome', 't'),
  ('interacoes', 18, 'via', 'via', 't'),
  ('interacoes', 19, 'reagendado_para', 'rescheduledFor', 'ts'),
  ('interacoes', 20, 'ordem_no_lote', 'batchSeq', 'int'),
  ('interacoes', 21, 'lote_importacao', 'importBatchId', 't'),
  ('contratos', 1, 'lead_id', 'leadId', 't'),
  ('contratos', 2, 'lead_nome', 'leadName', 't'),
  ('contratos', 3, 'plano_id', 'planId', 't'),
  ('contratos', 4, 'plano_nome', 'planName', 't'),
  ('contratos', 5, 'valor_centavos', 'value', 'reais'),
  ('contratos', 6, 'valor_tabela_centavos', 'listValue', 'reais'),
  ('contratos', 7, 'meses', 'durationMonths', 'num'),
  ('contratos', 8, 'status', 'status', 't'),
  ('contratos', 9, 'vendido_em', 'createdAt', 'ts'),
  ('contratos', 10, 'inicio', 'startsAt', 'ts'),
  ('contratos', 11, 'fim', 'endsAt', 'ts'),
  ('contratos', 12, 'fim_original', 'originalEndsAt', 'ts'),
  ('contratos', 13, 'cancelado_em', 'cancelledAt', 'ts'),
  ('contratos', 14, 'motivo_cancelamento', 'cancelReason', 't'),
  ('contratos', 15, 'nota_cancelamento', 'cancelNote', 't'),
  ('contratos', 16, 'trancado_em', 'pausedAt', 'ts'),
  ('contratos', 17, 'motivo_trancamento', 'pauseReason', 't'),
  ('contratos', 18, 'dias_trancado', 'pausedDaysTotal', 'int'),
  ('contratos', 19, 'reativado_em', 'resumedAt', 'ts'),
  ('contratos', 20, 'renova_id', 'renewedFromId', 't'),
  ('contratos', 21, 'encurtado_por_id', 'shortenedById', 't'),
  ('contratos', 22, 'emendado', 'seamless', 'bool'),
  ('contratos', 23, 'fechado_no_upgrade', 'closedFromUpgrade', 'bool'),
  ('contratos', 24, 'desconto_modo', 'discountMode', 't'),
  ('contratos', 25, 'desconto_centavos', 'discountValue', 'reais'),
  ('contratos', 26, 'desconto_motivo', 'discountReason', 't'),
  ('contratos', 27, 'consultor_id', 'consultantId', 't'),
  ('contratos', 28, 'consultor_nome', 'consultantName', 't'),
  ('contratos', 29, 'consultor_auth_uid', 'consultantAuthUid', 't'),
  ('contratos', 30, 'comissao_regra', 'comissaoRegra', 'json'),
  ('contratos', 31, 'trancamento_regra', 'trancamentoRegra', 'json'),
  ('contratos', 32, 'parcelas_regra', 'parcelasRegra', 'int'),
  ('contratos', 33, 'agenda_regra', 'agendaRegra', 'json'),
  ('contratos', 34, 'adicionais', 'adicionais', 'json'),
  ('contratos', 35, 'responsavel_trocado', 'responsavelTrocado', 'json'),
  ('contratos', 36, 'teste', 'teste', 'bool'),
  ('contratos', 37, 'lote_importacao', 'importBatchId', 't'),
  ('contratos', 38, 'atualizado_em', 'updatedAt', 'ts'),
  ('titulos', 1, 'lead_id', 'leadId', 't'),
  ('titulos', 2, 'contrato_id', 'contratoId', 't'),
  ('titulos', 3, 'rotulo', 'rotulo', 't'),
  ('titulos', 4, 'ordem', 'ordem', 'int'),
  ('titulos', 5, 'valor_centavos', 'valorCentavos', 'cent'),
  ('titulos', 6, 'vencimento', 'vencimento', 'dia'),
  ('titulos', 7, 'status', 'status', 't'),
  ('titulos', 8, 'origem', 'origem', 't'),
  ('titulos', 9, 'descricao', 'descricao', 't'),
  ('titulos', 10, 'restante_de', 'restanteDe', 't'),
  ('titulos', 11, 'restante_id', 'restanteId', 't'),
  ('titulos', 12, 'dono_auth_uid', 'donoAuthUid', 't'),
  ('titulos', 13, 'criado_por_id', 'criadoPorId', 't'),
  ('titulos', 14, 'criado_por_nome', 'criadoPorNome', 't'),
  ('titulos', 15, 'criado_em', 'criadoEm', 'ts'),
  ('titulos', 16, 'recebimento', 'recebimento', 'json'),
  ('titulos', 17, 'cancelamento', 'cancelamento', 'json'),
  ('titulos', 18, 'estornos', 'estornos', 'json'),
  ('titulos', 19, 'estornado_meses', 'estornadoMeses', 'txt[]'),
  ('titulos', 20, 'trocas_vencimento', 'trocasVencimento', 'json'),
  ('titulos', 21, 'renegociacao_id', 'renegociacaoId', 't'),
  ('titulos', 22, 'renegociado_de', 'renegociadoDe', 'txt[]'),
  ('titulos', 23, 'renegociado_para', 'renegociadoPara', 't'),
  ('comprovantes', 1, 'codigo', 'codigo', 't'),
  ('comprovantes', 2, 'status', 'status', 't'),
  ('comprovantes', 3, 'lead_id', 'leadId', 't'),
  ('comprovantes', 4, 'contrato_id', 'contratoId', 't'),
  ('comprovantes', 5, 'aluno', 'aluno', 't'),
  ('comprovantes', 6, 'plano', 'plano', 't'),
  ('comprovantes', 7, 'data', 'data', 'dia'),
  ('comprovantes', 8, 'forma', 'forma', 't'),
  ('comprovantes', 9, 'total_centavos', 'totalCentavos', 'cent'),
  ('comprovantes', 10, 'vezes_cartao', 'vezesCartao', 'int'),
  ('comprovantes', 11, 'bandeira', 'bandeira', 't'),
  ('comprovantes', 12, 'autorizacao', 'autorizacao', 't'),
  ('comprovantes', 13, 'nsu', 'nsu', 't'),
  ('comprovantes', 14, 'itens', 'itens', 'json'),
  ('comprovantes', 15, 'titulo_ids', 'tituloIds', 'txt[]'),
  ('comprovantes', 16, 'dono_auth_uid', 'donoAuthUid', 't'),
  ('comprovantes', 17, 'recebido_por_id', 'recebidoPorId', 't'),
  ('comprovantes', 18, 'recebido_por_nome', 'recebidoPorNome', 't'),
  ('comprovantes', 19, 'cancelamento', 'cancelamento', 'json'),
  ('comprovantes', 20, 'acrescimo_dispensado', 'acrescimoDispensado', 'json'),
  ('comprovantes', 21, 'criado_em', 'criadoEm', 'ts'),
  ('agendamentos', 1, 'lead_id', 'leadId', 't'),
  ('agendamentos', 2, 'lead_nome', 'leadName', 't'),
  ('agendamentos', 3, 'tipo', 'type', 't'),
  ('agendamentos', 4, 'status', 'status', 't'),
  ('agendamentos', 5, 'marcado_para', 'scheduledFor', 'ts'),
  ('agendamentos', 6, 'desfecho_em', 'outcomeAt', 'ts'),
  ('agendamentos', 7, 'professor_id', 'professorId', 't'),
  ('agendamentos', 8, 'professor_nome', 'professorName', 't'),
  ('agendamentos', 9, 'professor_ids', 'professorIds', 'txt[]'),
  ('agendamentos', 10, 'professor_nomes', 'professorNames', 'txt[]'),
  ('agendamentos', 11, 'modalidade', 'modality', 't'),
  ('agendamentos', 12, 'unidade', 'unit', 't'),
  ('agendamentos', 13, 'treina_sozinho', 'soloTraining', 'bool'),
  ('agendamentos', 14, 'converteu', 'converted', 'bool'),
  ('agendamentos', 15, 'convertido_em', 'convertedAt', 'ts'),
  ('agendamentos', 16, 'freepass_id', 'freepassId', 't'),
  ('agendamentos', 17, 'consultor_id', 'consultantId', 't'),
  ('agendamentos', 18, 'consultor_nome', 'consultantName', 't'),
  ('agendamentos', 19, 'consultor_auth_uid', 'consultantAuthUid', 't'),
  ('agendamentos', 20, 'criado_em', 'createdAt', 'ts'),
  ('presencas_mes', 1, 'lead_id', 'leadId', 't'),
  ('presencas_mes', 2, 'mes', 'mes', 't'),
  ('presencas_mes', 3, 'dias', 'dias', 'json'),
  ('presencas_mes', 4, 'semana', 'semana', 't'),
  ('presencas_mes', 5, 'presencas', 'presencas', 'int'),
  ('presencas_mes', 6, 'fonte', 'fonte', 't'),
  ('presencas_mes', 7, 'arquivo', 'arquivo', 't'),
  ('presencas_mes', 8, 'importado_em', 'importadoEm', 'ts'),
  ('faltosos', 1, 'lead_id', 'leadId', 't'),
  ('faltosos', 2, 'status', 'status', 't'),
  ('faltosos', 3, 'urgente', 'urgente', 'bool'),
  ('faltosos', 4, 'inicio_falta', 'inicioFalta', 'dia'),
  ('faltosos', 5, 'ultima_presenca', 'ultimaPresenca', 'dia'),
  ('faltosos', 6, 'contrato_termina_em', 'contratoTerminaEm', 'dia'),
  ('faltosos', 7, 'professor_id', 'professorId', 't'),
  ('faltosos', 8, 'tarefa', 'tarefa', 'json'),
  ('faltosos', 9, 'ultima_feita', 'ultimaFeita', 'json'),
  ('faltosos', 10, 'voltou_em', 'voltouEm', 'dia'),
  ('faltosos', 11, 'ultimo_risco_em', 'ultimoRiscoEm', 'dia'),
  ('faltosos', 12, 'fonte', 'fonte', 't'),
  ('catraca_vinculos', 1, 'id_cliente', 'idCliente', 'cent'),
  ('catraca_vinculos', 2, 'lead_id', 'leadId', 't'),
  ('catraca_vinculos', 3, 'ativo', 'ativo', 'bool'),
  ('catraca_vinculos', 4, 'conflito', 'conflito', 'bool'),
  ('catraca_vinculos', 5, 'sem_vinculo', 'semVinculo', 'bool'),
  ('catraca_vinculos', 6, 'por', 'por', 't'),
  ('catraca_vinculos', 7, 'nome', 'nome', 't'),
  ('catraca_vinculos', 8, 'atualizado_em', 'atualizadoEm', 'ts'),
  ('agenda_grades', 1, 'nome', 'name', 't'),
  ('agenda_grades', 2, 'tipo', 'tipo', 't'),
  ('agenda_grades', 3, 'ativo', 'ativo', 'bool'),
  ('agenda_grades', 4, 'modalidade_id', 'modalidadeId', 't'),
  ('agenda_grades', 5, 'unidade_id', 'unitId', 't'),
  ('agenda_grades', 6, 'professor_id', 'professorId', 't'),
  ('agenda_grades', 7, 'professor_nome', 'professorName', 't'),
  ('agenda_grades', 8, 'ordem', 'order', 'int'),
  ('agenda_grades', 9, 'horarios', 'horarios', 'json'),
  ('agenda_grades', 10, 'prazos', 'prazos', 'json'),
  ('agenda_grades', 11, 'atualizado_em', 'atualizadoEm', 'ts'),
  ('agenda_fixos', 1, 'grade_id', 'gradeId', 't'),
  ('agenda_fixos', 2, 'horario_id', 'horarioId', 't'),
  ('agenda_fixos', 3, 'modalidade_id', 'modalidadeId', 't'),
  ('agenda_fixos', 4, 'alunos', 'alunos', 'json'),
  ('agenda_fixos', 5, 'aluno_ids', 'alunoIds', 'txt[]'),
  ('agenda_fixos', 6, 'atualizado_em', 'atualizadoEm', 'ts'),
  ('agenda_aulas', 1, 'grade_id', 'gradeId', 't'),
  ('agenda_aulas', 2, 'horario_id', 'horarioId', 't'),
  ('agenda_aulas', 3, 'dia', 'dia', 'dia'),
  ('agenda_aulas', 4, 'hora_inicio', 'inicio', 't'),
  ('agenda_aulas', 5, 'duracao_min', 'duracaoMin', 'int'),
  ('agenda_aulas', 6, 'modalidade_id', 'modalidadeId', 't'),
  ('agenda_aulas', 7, 'unidade_id', 'unitId', 't'),
  ('agenda_aulas', 8, 'professor_id', 'professorId', 't'),
  ('agenda_aulas', 9, 'professor_nome', 'professorName', 't'),
  ('agenda_aulas', 10, 'vagas', 'vagas', 'int'),
  ('agenda_aulas', 11, 'ocupadas', 'ocupadas', 'int'),
  ('agenda_aulas', 12, 'status', 'status', 't'),
  ('agenda_aulas', 13, 'reservas', 'reservas', 'json'),
  ('agenda_aulas', 14, 'fila', 'fila', 'json'),
  ('agenda_aulas', 15, 'aluno_ids', 'alunoIds', 'txt[]'),
  ('agenda_aulas', 16, 'excecoes', 'excecoes', 'txt[]'),
  ('agenda_aulas', 17, 'cancelada_motivo', 'canceladaMotivo', 't'),
  ('agenda_aulas', 18, 'cancelada_por', 'canceladaPor', 'json'),
  ('agenda_aulas', 19, 'atualizado_em', 'atualizadoEm', 'ts'),
  ('exp_vagas', 1, 'horario_id', 'horarioId', 't'),
  ('exp_vagas', 2, 'aula_id', 'aulaId', 't'),
  ('exp_vagas', 3, 'dia', 'dia', 'dia'),
  ('exp_vagas', 4, 'inicio', 'inicio', 'ts'),
  ('exp_vagas', 5, 'n', 'n', 'int'),
  ('exp_vagas', 6, 'por_uid', 'porUid', 't'),
  ('exp_vagas', 7, 'em', 'em', 'ts'),
  ('freepass', 1, 'lead_id', 'leadId', 't'),
  ('freepass', 2, 'tipo_id', 'typeId', 't'),
  ('freepass', 3, 'tipo_nome', 'typeName', 't'),
  ('freepass', 4, 'jeito', 'kind', 't'),
  ('freepass', 5, 'modalidade_id', 'modalidadeId', 't'),
  ('freepass', 6, 'modalidade_nome', 'modalidadeName', 't'),
  ('freepass', 7, 'status', 'status', 't'),
  ('freepass', 8, 'inicio', 'startsAt', 'ts'),
  ('freepass', 9, 'fim', 'endsAt', 'ts'),
  ('freepass', 10, 'aulas', 'aulas', 'int'),
  ('freepass', 11, 'total', 'total', 'int'),
  ('freepass', 12, 'contrato_no_inicio', 'contractAtStart', 't'),
  ('freepass', 13, 'consultor_id', 'consultantId', 't'),
  ('freepass', 14, 'consultor_nome', 'consultantName', 't'),
  ('freepass', 15, 'via', 'via', 't'),
  ('freepass', 16, 'criado_por_id', 'createdById', 't'),
  ('freepass', 17, 'criado_por_nome', 'createdByName', 't'),
  ('freepass', 18, 'criado_por_auth_uid', 'createdByAuthUid', 't'),
  ('freepass', 19, 'criado_em', 'createdAt', 'ts'),
  ('metas', 1, 'mes', 'mes', 't'),
  ('metas', 2, 'metas', 'metas', 'json'),
  ('metas', 3, 'atualizado_em', 'atualizadoEm', 'ts'),
  ('registro', 1, 'lead_id', 'leadId', 't'),
  ('registro', 2, 'lead_nome', 'leadNome', 't'),
  ('registro', 3, 'contrato_id', 'contratoId', 't'),
  ('registro', 4, 'tipo', 'tipo', 't'),
  ('registro', 5, 'categoria', 'categoria', 't'),
  ('registro', 6, 'titulo', 'titulo', 't'),
  ('registro', 7, 'alvo', 'alvo', 't'),
  ('registro', 8, 'motivo', 'motivo', 't'),
  ('registro', 9, 'dias', 'dias', 'int'),
  ('registro', 10, 'origem', 'origem', 't'),
  ('registro', 11, 'mudancas', 'mudancas', 'json'),
  ('registro', 12, 'linhas', 'linhas', 'json'),
  ('registro', 13, 'titulo_ids', 'tituloIds', 'txt[]'),
  ('registro', 14, 'por_id', 'porId', 't'),
  ('registro', 15, 'por_nome', 'porNome', 't'),
  ('registro', 16, 'por_auth_uid', 'porAuthUid', 't'),
  ('registro', 17, 'em', 'em', 'ts'),
  ('rotina_modelos', 1, 'nome', 'name', 't'),
  ('rotina_modelos', 2, 'tarefas', 'tasks', 'json'),
  ('rotina_modelos', 3, 'seguidores', 'followerIds', 'txt[]'),
  ('rotina_modelos', 4, 'criado_em', 'createdAt', 'ts'),
  ('rotina_modelos', 5, 'criado_por', 'createdBy', 't'),
  ('rotina_modelos', 6, 'atualizado_em', 'updatedAt', 'ts'),
  ('rotina_modelos', 7, 'atualizado_por', 'updatedBy', 't'),
  ('rotina_versoes', 1, 'modelo_id', 'modelId', 't'),
  ('rotina_versoes', 2, 'dia', 'date', 'dia'),
  ('rotina_versoes', 3, 'nome', 'name', 't'),
  ('rotina_versoes', 4, 'tarefas', 'tasks', 'json'),
  ('rotina_versoes', 5, 'seguidores', 'followerIds', 'txt[]'),
  ('rotina_versoes', 6, 'apagado', 'deleted', 'bool'),
  ('rotina_versoes', 7, 'salvo_em', 'savedAt', 'ts'),
  ('rotina_versoes', 8, 'salvo_por', 'savedBy', 't'),
  ('rotina_marcas', 1, 'consultor_id', 'consultantId', 't'),
  ('rotina_marcas', 2, 'consultor_auth_uid', 'consultantAuthUid', 't'),
  ('rotina_marcas', 3, 'dia', 'date', 'dia'),
  ('rotina_marcas', 4, 'modelo_id', 'modelId', 't'),
  ('rotina_marcas', 5, 'tarefa_id', 'taskId', 't'),
  ('rotina_marcas', 6, 'tarefa_titulo', 'taskTitle', 't'),
  ('rotina_marcas', 7, 'tarefa_hora', 'taskTime', 't'),
  ('rotina_marcas', 8, 'feita_em', 'doneAt', 'ts'),
  ('rotina_marcas', 9, 'nota', 'note', 't'),
  ('meta_dias_batidos', 1, 'consultor_id', 'consultantId', 't'),
  ('meta_dias_batidos', 2, 'consultor_auth_uid', 'consultantAuthUid', 't'),
  ('meta_dias_batidos', 3, 'consultor_nome', 'consultantName', 't'),
  ('meta_dias_batidos', 4, 'dia', 'date', 'dia'),
  ('meta_dias_batidos', 5, 'batida_em', 'hitAt', 'ts'),
  ('meta_dias_batidos', 6, 'volume', 'volumeCount', 'int'),
  ('meta_dias_batidos', 7, 'volume_alvo', 'volumeTarget', 'int'),
  ('comissao_regras', 1, 'nome', 'nome', 't'),
  ('comissao_regras', 2, 'tipo', 'tipo', 't'),
  ('comissao_regras', 3, 'fixo_centavos', 'fixoCentavos', 'cent'),
  ('comissao_regras', 4, 'percentual', 'percentual', 'num'),
  ('comissao_regras', 5, 'tipos_venda', 'tiposVenda', 'txt[]'),
  ('comissao_regras', 6, 'contratos', 'contratos', 'txt[]'),
  ('comissao_regras', 7, 'pessoas', 'pessoas', 'txt[]'),
  ('comissao_regras', 8, 'meta_tipo', 'metaTipo', 't'),
  ('comissao_regras', 9, 'meta_plano_id', 'metaPlanoId', 't'),
  ('comissao_regras', 10, 'meta_nivel_id', 'metaNivelId', 't'),
  ('comissao_regras', 11, 'rateio', 'rateio', 't'),
  ('comissao_regras', 12, 'percentual_base', 'percentualBase', 't'),
  ('comissao_regras', 13, 'origem_plano_id', 'origemPlanoId', 't'),
  ('comissao_regras', 14, 'atualizado_por_id', 'atualizadoPorId', 't'),
  ('comissao_regras', 15, 'atualizado_em', 'atualizadoEm', 'ts'),
  ('comissao_fechamentos', 1, 'mes', 'mes', 't'),
  ('comissao_fechamentos', 2, 'status', 'status', 't'),
  ('comissao_fechamentos', 3, 'regras', 'regras', 'json'),
  ('comissao_fechamentos', 4, 'config', 'config', 'json'),
  ('comissao_fechamentos', 5, 'reaberturas', 'reaberturas', 'json'),
  ('comissao_fechamentos', 6, 'fechado_em', 'fechadoEm', 'ts'),
  ('comissao_fechamentos', 7, 'fechado_por_id', 'fechadoPorId', 't'),
  ('comissao_fechamentos', 8, 'fechado_por_nome', 'fechadoPorNome', 't'),
  ('comissao_fechamento_pessoas', 1, 'usuario_id', 'userId', 't'),
  ('comissao_fechamento_pessoas', 2, 'auth_uid', 'authUid', 't'),
  ('comissao_fechamento_pessoas', 3, 'nome', 'nome', 't'),
  ('comissao_fechamento_pessoas', 4, 'mes', 'mes', 't'),
  ('comissao_fechamento_pessoas', 5, 'status', 'status', 't'),
  ('comissao_fechamento_pessoas', 6, 'total_centavos', 'total', 'cent'),
  ('comissao_fechamento_pessoas', 7, 'por_venda_centavos', 'porVenda', 'cent'),
  ('comissao_fechamento_pessoas', 8, 'por_meta_centavos', 'porMeta', 'cent'),
  ('comissao_fechamento_pessoas', 9, 'por_premio_centavos', 'porPremio', 'cent'),
  ('comissao_fechamento_pessoas', 10, 'desconto_total_centavos', 'descontoTotal', 'cent'),
  ('comissao_fechamento_pessoas', 11, 'vendas', 'vendas', 'json'),
  ('comissao_fechamento_pessoas', 12, 'metas', 'metas', 'json'),
  ('comissao_fechamento_pessoas', 13, 'premios', 'premios', 'json'),
  ('comissao_fechamento_pessoas', 14, 'descontos', 'descontos', 'json'),
  ('comissao_fechamento_pessoas', 15, 'fechado_em', 'fechadoEm', 'ts'),
  ('nps_pesquisas', 1, 'nome', 'nome', 't'),
  ('nps_pesquisas', 2, 'situacao', 'situacao', 't'),
  ('nps_pesquisas', 3, 'ciclo', 'ciclo', 'int'),
  ('nps_pesquisas', 4, 'inicio', 'inicio', 'dia'),
  ('nps_pesquisas', 5, 'fim', 'fim', 'dia'),
  ('nps_pesquisas', 6, 'perguntas', 'perguntas', 'json'),
  ('nps_pesquisas', 7, 'turmas', 'turmas', 'json'),
  ('nps_pesquisas', 8, 'criada_em', 'criadaEm', 'ts'),
  ('nps_pesquisas', 9, 'aberta_em', 'abertaEm', 'ts'),
  ('nps_pesquisas', 10, 'encerrada_em', 'encerradaEm', 'ts'),
  ('nps_pesquisas', 11, 'atualizada_em', 'atualizadaEm', 'ts'),
  ('nps_pesquisas', 12, 'atualizada_por', 'atualizadaPor', 't'),
  ('perfis', 1, 'nome', 'nome', 't'),
  ('perfis', 2, 'tipo', 'tipo', 't'),
  ('perfis', 3, 'fabrica', 'fabrica', 'bool'),
  ('perfis', 4, 'permissoes', 'permissoes', 'txt[]'),
  ('perfis', 5, 'alcance', 'alcance', 'json'),
  ('perfis', 6, 'versao', 'versao', 'int'),
  ('perfis', 7, 'atualizado_por_id', 'atualizadoPorId', 't'),
  ('perfis', 8, 'atualizado_em', 'atualizadoEm', 'ts'),
  ('nextfit_alunos', 1, 'nome_nextfit', 'nomeNextFit', 't'),
  ('nextfit_alunos', 2, 'lead_ids', 'leadIds', 'txt[]'),
  ('nextfit_alunos', 3, 'origem', 'origem', 't'),
  ('nextfit_alunos', 4, 'atualizado_em', 'atualizadoEm', 'ts'),
  ('importacoes_nextfit', 1, 'importado_em', 'importadoEm', 'ts'),
  ('importacoes_nextfit', 2, 'importado_por', 'importadoPor', 't'),
  ('importacoes_nextfit', 3, 'importado_por_nome', 'importadoPorNome', 't'),
  ('importacoes_nextfit', 4, 'data_faltantes', 'dataFaltantes', 'dia'),
  ('importacoes_nextfit', 5, 'data_faltantes_anterior', 'dataFaltantesAnterior', 'dia'),
  ('importacoes_nextfit', 6, 'numeros', 'numeros', 'json'),
  ('importacoes_nextfit', 7, 'periodo_presencas', 'periodoPresencas', 'json'),
  ('importacoes_nextfit', 8, 'nao_ligados', 'naoLigados', 'json'),
  ('importacoes_nextfit', 9, 'avisos', 'avisos', 'json');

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
    select string_agg(format('%I %s', g.coluna, case g.tipo when 't' then 'text' when 'ts' then 'timestamptz' when 'dia' then 'date' when 'num' then 'numeric' when 'int' then 'integer' when 'cent' then 'bigint' when 'reais' then 'bigint' when 'bool' then 'boolean' when 'txt[]' then 'text[]' when 'json' then 'jsonb' end), ', ' order by g.ordem)
      into v_cols from espelho.gestao_colunas g where g.tabela = t.tabela;
    execute format('create table gestao.%I (%s id text not null, %s outros jsonb not null default ''{}''::jsonb,'
      ' doc_criado_em timestamptz, doc_atualizado_em timestamptz, primary key (%s))',
      t.tabela,
      case when t.global then '' else 'academia_id text not null, ' || coalesce(quote_ident(t.chave_pai) || ' text not null, ', '') end,
      coalesce(v_cols || ',', ''), v_chave);
    execute format('comment on table gestao.%I is %L', t.tabela, coalesce(t.comentario || ' ', '') || 'Firestore: '
      || case when t.pai is not null then t.pai || '/{mês}/' || t.colecao else t.colecao end || '.');
    for c in select * from espelho.gestao_colunas g where g.tabela = t.tabela order by g.ordem loop
      execute format('comment on column gestao.%I.%I is %L', t.tabela, c.coluna, 'Firestore: ' || c.campo);
    end loop;
    execute format('alter table gestao.%I enable row level security', t.tabela);
    for i in select * from jsonb_array_elements(t.indices) loop
      execute format('create index %I on gestao.%I (%s)',
        t.tabela || '_' || (select string_agg(e, '_') from jsonb_array_elements_text(i) e),
        t.tabela,
        (select string_agg(quote_ident(e), ', ') from (
          select 'academia_id' as e where not t.global
          union all select e from jsonb_array_elements_text(i) e) z));
    end loop;
  end loop;
end;
$$;

-- Uma linha por aluno e dia com presença, tirada de gestao.presencas_mes.
-- É a tabela que as contas de frequência, aderência e risco vão ler.
create table gestao.presenca_dias (
  academia_id text not null,
  lead_id     text not null,
  dia         date not null,
  hora        text,            -- HH:MM da primeira passagem ou aula do dia
  origens     text[],          -- catraca, agenda, importação
  modalidades text[],
  mes_id      text not null,   -- id da linha de gestao.presencas_mes ({leadId}_{AAAA-MM})
  primary key (academia_id, lead_id, dia)
);
comment on table gestao.presenca_dias is 'Um dia com presença de um aluno. Sai de gestao.presencas_mes (Firestore: stronix_presencas, campo dias).';
alter table gestao.presenca_dias enable row level security;
create index presenca_dias_dia on gestao.presenca_dias (academia_id, dia);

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
    execute format('insert into gestao.%I as x (%s) select %s from espelho.documentos d where %s'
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
    execute format('delete from gestao.%I x where not exists (select 1 from espelho.documentos d where %s and %s)',
      t.tabela, espelho.gestao_liga(t), espelho.gestao_filtro(t, '= any($1)'))
      using v_academias;
    get diagnostics v_a = row_count;
    v_gravados := v_gravados + v_g; v_apagados := v_apagados + v_a;
    if v_g + v_a > 0 then v_por := v_por || jsonb_build_object(t.tabela, jsonb_build_array(v_g, v_a)); end if;
  end loop;

  -- presenca_dias (depois de presencas_mes)
  insert into gestao.presenca_dias as x (academia_id, lead_id, dia, hora, origens, modalidades, mes_id)
  select distinct on (p.academia_id, p.lead_id, espelho.dia(e.key))
         p.academia_id, p.lead_id, espelho.dia(e.key), e.value->>'hora',
         espelho.textos(e.value->'origens'), espelho.textos(e.value->'modalidades'), p.id
    from gestao.presencas_mes p
   cross join lateral jsonb_each(case when jsonb_typeof(p.dias) = 'object' then p.dias else '{}'::jsonb end) e
   where p.mes is not null and p.lead_id is not null and espelho.dia(e.key) is not null
     and jsonb_typeof(e.value) = 'object'
   order by p.academia_id, p.lead_id, espelho.dia(e.key), p.id
  on conflict (academia_id, lead_id, dia) do update set
      hora = excluded.hora, origens = excluded.origens, modalidades = excluded.modalidades, mes_id = excluded.mes_id
    where (x.hora, x.origens, x.modalidades, x.mes_id)
          is distinct from (excluded.hora, excluded.origens, excluded.modalidades, excluded.mes_id);
  get diagnostics v_g = row_count;
  delete from gestao.presenca_dias x
   where not exists (select 1 from gestao.presencas_mes p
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

revoke all on function espelho.preencher_tabelas(boolean) from public, anon, authenticated;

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
    v_daqui := format('from gestao.%I x where %s', t.tabela, case when t.global then 'x.id = a' else 'x.academia_id = a' end);
    execute format(v_ins, t.tabela, 'linhas', format('(select count(*) %s)', v_docs), format('(select count(*) %s)', v_daqui))
      using p_dia, v_academias;
    execute format(v_ins, t.tabela, 'desatualizadas', '0',
      format('(select count(*) %s and not exists (select 1 from gestao.%I x where %s and x.doc_atualizado_em is not distinct from d.atualizado_em))',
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
         (select count(*) from gestao.presenca_dias x where x.academia_id = a)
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

revoke all on function espelho.conferir_tabelas(date) from public, anon, authenticated;

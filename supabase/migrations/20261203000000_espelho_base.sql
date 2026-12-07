-- Etapa 1 da migração Firebase → Supabase: o espelho do Firestore.
-- Spec: https://claude.ai/artifact/RQS1f3WzxG2akbRXcFLSEa (seção 4).
--
-- O schema `espelho` guarda uma cópia só de leitura do Firestore. Ninguém
-- de fora lê: o schema não é exposto pela API, anon e authenticated não têm
-- acesso, e as tabelas têm RLS ligado sem nenhuma política. Quem grava é a
-- Edge Function `espelho` (service role) e quem lê são as contas no banco.
-- As contas leem só as views tipadas, nunca o jsonb direto.

create schema if not exists espelho;
revoke all on schema espelho from public, anon, authenticated;

-- Um documento do Firestore por linha.
create table espelho.documentos (
  caminho       text primary key,          -- caminho inteiro: artifacts/<academia>/public/data/stronix_leads/<id>
  colecao       text not null,             -- stronix_leads, tenants, plans...
  tenant_id     text,                      -- tirado do caminho; null nas coleções globais
  doc_id        text not null,
  pai           text,                      -- caminho do documento pai, nas subcoleções
  dados         jsonb not null,            -- datas em ISO com fuso; referências como texto do caminho
  criado_em     timestamptz,               -- createTime do Firestore
  atualizado_em timestamptz,               -- updateTime do Firestore
  copiado_em    timestamptz not null default now(),
  apagado_em    timestamptz                -- o documento sumiu do Firestore; a linha fica
);

create index documentos_colecao_tenant on espelho.documentos (colecao, tenant_id);
create index documentos_atualizado on espelho.documentos (colecao, atualizado_em);

-- Uma linha por passada da cópia (carga inicial, cópia contínua).
create table espelho.copias (
  id          bigint generated always as identity primary key,
  tipo        text not null check (tipo in ('carga_inicial', 'continua', 'manual')),
  colecao     text,                        -- null quando a passada cobre todas
  inicio      timestamptz not null default now(),
  fim         timestamptz,
  lidos       integer not null default 0,
  gravados    integer not null default 0,
  apagados    integer not null default 0,
  cursor      jsonb,                       -- onde a passada parou, para a próxima continuar
  erro        text
);

create index copias_inicio on espelho.copias (inicio desc);

-- O resultado de cada conferência diária (totais do Firestore contra o espelho).
create table espelho.conferencias (
  id          bigint generated always as identity primary key,
  dia         date not null,
  tenant_id   text,
  colecao     text not null,
  medida      text not null,               -- 'documentos', 'soma_valor_contratos'...
  firestore   numeric,
  espelho     numeric,
  bate        boolean generated always as (firestore is not distinct from espelho) stored,
  feito_em    timestamptz not null default now()
);

create index conferencias_dia on espelho.conferencias (dia desc, bate);

alter table espelho.documentos   enable row level security;
alter table espelho.copias       enable row level security;
alter table espelho.conferencias enable row level security;

revoke all on all tables in schema espelho from public, anon, authenticated;
alter default privileges in schema espelho revoke all on tables from public, anon, authenticated;
alter default privileges in schema espelho revoke all on functions from public, anon, authenticated;

-- Conversões que não quebram a view quando um documento tem lixo no campo.
-- `data` é marcada immutable para servir em índice. Isso só vale porque a
-- cópia grava toda data em ISO com fuso (…Z); texto sem fuso dependeria do
-- TimeZone da sessão.
create function espelho.data(t text) returns timestamptz
language plpgsql immutable parallel safe
set search_path = ''
as $$
begin
  if t is null or t = '' then return null; end if;
  return t::timestamptz;
exception when others then
  return null;
end;
$$;

create function espelho.numero(t text) returns numeric
language plpgsql immutable parallel safe
set search_path = ''
as $$
begin
  if t is null or t = '' then return null; end if;
  return t::numeric;
exception when others then
  return null;
end;
$$;

revoke all on function espelho.data(text), espelho.numero(text) from public, anon, authenticated;

-- Índices nas datas que as contas filtram.
create index documentos_contrato_criado on espelho.documentos (tenant_id, espelho.data(dados->>'createdAt'))
  where colecao = 'stronix_contratos';
create index documentos_titulo_vencimento on espelho.documentos (tenant_id, (dados->>'vencimento'))
  where colecao = 'stronix_titulos';
create index documentos_titulo_recebimento on espelho.documentos (tenant_id, (dados->'recebimento'->>'data'))
  where colecao = 'stronix_titulos';
create index documentos_aula_data on espelho.documentos (tenant_id, espelho.data(dados->>'scheduledFor'))
  where colecao = 'stronix_aulas';
create index documentos_interacao_data on espelho.documentos (tenant_id, espelho.data(dados->>'createdAt'))
  where colecao = 'stronix_interactions';

-- Views tipadas. security_invoker: quem lê precisa ter acesso à tabela.
-- Só entram os documentos que existem hoje no Firestore (apagado_em null).

create view espelho.leads with (security_invoker = true) as
select
  d.tenant_id,
  d.doc_id                                         as id,
  d.dados->>'name'                                 as nome,
  d.dados->>'status'                               as etapa,
  d.dados->>'funnelId'                             as funil_id,
  d.dados->>'source'                               as origem,
  d.dados->>'lifecycleBucket'                      as balde,
  d.dados->>'lifecycleStage'                       as ciclo,
  d.dados->>'consultantId'                         as consultor_id,
  d.dados->>'consultantName'                       as consultor_nome,
  d.dados->>'professorId'                          as professor_id,
  d.dados->>'currentContractId'                    as contrato_atual_id,
  d.dados->>'currentContractStatus'                as contrato_atual_status,
  espelho.data(d.dados->>'createdAt')              as criado_em,
  espelho.data(d.dados->>'convertedAt')            as convertido_em,
  espelho.data(d.dados->>'clienteSince')           as cliente_desde,
  espelho.data(d.dados->>'lostAt')                 as perdido_em,
  d.dados->>'lossReason'                           as motivo_perda,
  espelho.data(d.dados->>'lastInteractionAt')      as ultima_interacao_em,
  d.dados->>'importBatchId'                        as lote_importacao
from espelho.documentos d
where d.colecao = 'stronix_leads' and d.apagado_em is null;

create view espelho.contratos with (security_invoker = true) as
select
  d.tenant_id,
  d.doc_id                                         as id,
  d.dados->>'leadId'                               as lead_id,
  d.dados->>'planId'                               as plano_id,
  d.dados->>'planName'                             as plano_nome,
  espelho.numero(d.dados->>'value')                as valor,          -- reais, contrato inteiro
  espelho.numero(d.dados->>'listValue')            as valor_tabela,
  espelho.numero(d.dados->>'durationMonths')       as meses,
  d.dados->>'status'                               as status,
  espelho.data(d.dados->>'createdAt')              as vendido_em,
  espelho.data(d.dados->>'startsAt')               as inicio,
  espelho.data(d.dados->>'endsAt')                 as fim,
  espelho.data(d.dados->>'originalEndsAt')         as fim_original,
  espelho.data(d.dados->>'cancelledAt')            as cancelado_em,
  espelho.data(d.dados->>'pausedAt')               as trancado_em,
  espelho.numero(d.dados->>'pausedDaysTotal')      as dias_trancado,
  d.dados->>'renewedFromId'                        as renova_id,
  coalesce((d.dados->>'seamless')::boolean, false) as emendado,
  coalesce((d.dados->>'closedFromUpgrade')::boolean, false) as fechado_no_upgrade,
  d.dados->>'consultantId'                         as consultor_id,
  d.dados->>'consultantName'                       as consultor_nome,
  (d.dados ? 'importBatchId' or d.dados ? 'importSource' or d.dados ? 'importedBy') as importado,
  coalesce(espelho.numero(d.dados->'comissaoRegra'->>'percentualMeta'), 100) as percentual_meta
from espelho.documentos d
where d.colecao = 'stronix_contratos' and d.apagado_em is null;

create view espelho.titulos with (security_invoker = true) as
select
  d.tenant_id,
  d.doc_id                                         as id,
  d.dados->>'leadId'                               as lead_id,
  d.dados->>'contratoId'                           as contrato_id,
  d.dados->>'rotulo'                               as rotulo,
  espelho.numero(d.dados->>'ordem')                as ordem,
  espelho.numero(d.dados->>'valorCentavos')        as valor_centavos,
  (d.dados->>'vencimento')::text                   as vencimento,     -- AAAA-MM-DD, dia de Brasília
  d.dados->>'status'                               as status,
  d.dados->>'origem'                               as origem,
  d.dados->>'restanteDe'                           as restante_de,
  d.dados->>'donoAuthUid'                          as dono_auth_uid,
  espelho.data(d.dados->>'criadoEm')               as criado_em,
  d.dados->'recebimento'->>'data'                  as recebido_dia,   -- AAAA-MM-DD
  d.dados->'recebimento'->>'forma'                 as forma,
  espelho.numero(d.dados->'recebimento'->>'valorCentavos') as recebido_centavos,
  espelho.numero(d.dados->'recebimento'->>'multaCentavos') as multa_centavos,
  espelho.numero(d.dados->'recebimento'->>'jurosCentavos') as juros_centavos,
  espelho.numero(d.dados->'recebimento'->>'taxaCentavos')  as taxa_centavos
from espelho.documentos d
where d.colecao = 'stronix_titulos' and d.apagado_em is null;

create view espelho.interacoes with (security_invoker = true) as
select
  d.tenant_id,
  d.doc_id                                         as id,
  d.dados->>'leadId'                               as lead_id,
  d.dados->>'type'                                 as tipo,
  d.dados->>'volumeKind'                           as volume,
  d.dados->>'actorId'                              as autor_id,
  d.dados->>'consultantName'                       as autor_nome,
  d.dados->>'leadConsultantId'                     as dono_lead_id,
  espelho.data(d.dados->>'createdAt')              as criado_em
from espelho.documentos d
where d.colecao = 'stronix_interactions' and d.apagado_em is null;

create view espelho.aulas with (security_invoker = true) as
select
  d.tenant_id,
  d.doc_id                                         as id,
  d.dados->>'leadId'                               as lead_id,
  d.dados->>'type'                                 as tipo,
  d.dados->>'status'                               as status,
  espelho.data(d.dados->>'scheduledFor')           as marcada_para,
  d.dados->>'professorId'                          as professor_id,
  d.dados->>'modality'                             as modalidade,
  d.dados->>'unit'                                 as unidade,
  coalesce((d.dados->>'soloTraining')::boolean, false) as treina_sozinho,
  coalesce((d.dados->>'converted')::boolean, false)    as converteu,
  d.dados->>'freepassId'                           as freepass_id,
  d.dados->>'consultantId'                         as consultor_id
from espelho.documentos d
where d.colecao = 'stronix_aulas' and d.apagado_em is null;

-- Uma linha por meta do mês (o documento do mês guarda a lista).
create view espelho.metas with (security_invoker = true) as
select
  d.tenant_id,
  d.doc_id                                         as mes,            -- AAAA-MM
  m->>'id'                                         as meta_id,
  m->>'tipo'                                       as tipo,
  m->>'planoId'                                    as plano_id,
  espelho.numero(m->>'alvo')                       as alvo,           -- centavos no dinheiro, unidades no resto
  m->'divisao'                                     as divisao,
  m->'niveis'                                      as niveis
from espelho.documentos d
cross join lateral jsonb_array_elements(coalesce(d.dados->'metas', '[]'::jsonb)) m
where d.colecao = 'stronix_metas' and d.apagado_em is null;

revoke all on all tables in schema espelho from public, anon, authenticated;

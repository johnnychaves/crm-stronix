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

-- As tabelas.

create table gestao.academias (
  id text not null,
  nome text,
  status text,
  plano text,
  modulos text[],
  configuracoes jsonb,
  integracoes jsonb,
  teste_ate timestamptz,
  criado_em timestamptz,
  atualizado_em timestamptz,
  outros jsonb not null default '{}'::jsonb,
  doc_criado_em timestamptz,
  doc_atualizado_em timestamptz,
  primary key (id)
);
comment on table gestao.academias is 'Uma linha por academia da Gestão. Firestore: tenants.';
comment on column gestao.academias.nome is 'Firestore: displayName';
comment on column gestao.academias.status is 'Firestore: status';
comment on column gestao.academias.plano is 'Firestore: plan';
comment on column gestao.academias.modulos is 'Firestore: modules';
comment on column gestao.academias.configuracoes is 'Firestore: settings';
comment on column gestao.academias.integracoes is 'Firestore: integrations';
comment on column gestao.academias.teste_ate is 'Firestore: trialEndsAt';
comment on column gestao.academias.criado_em is 'Firestore: createdAt';
comment on column gestao.academias.atualizado_em is 'Firestore: updatedAt';
alter table gestao.academias enable row level security;

create table gestao.usuarios (
  academia_id text not null,
  id text not null,
  nome text,
  email text,
  papel text,
  auth_uid text,
  professor_id text,
  acesso jsonb,
  trilha_id text,
  nivel text,
  nivel_desde text,
  meta_prospeccao integer,
  criado_em timestamptz,
  outros jsonb not null default '{}'::jsonb,
  doc_criado_em timestamptz,
  doc_atualizado_em timestamptz,
  primary key (academia_id, id)
);
comment on table gestao.usuarios is 'Quem entra no sistema (cadastro da equipe com login). Firestore: stronix_users.';
comment on column gestao.usuarios.nome is 'Firestore: name';
comment on column gestao.usuarios.email is 'Firestore: email';
comment on column gestao.usuarios.papel is 'Firestore: role';
comment on column gestao.usuarios.auth_uid is 'Firestore: authUid';
comment on column gestao.usuarios.professor_id is 'Firestore: professorId';
comment on column gestao.usuarios.acesso is 'Firestore: acesso';
comment on column gestao.usuarios.trilha_id is 'Firestore: trilhaId';
comment on column gestao.usuarios.nivel is 'Firestore: nivel';
comment on column gestao.usuarios.nivel_desde is 'Firestore: nivelDesde';
comment on column gestao.usuarios.meta_prospeccao is 'Firestore: dailyVolumeTarget';
comment on column gestao.usuarios.criado_em is 'Firestore: createdAt';
alter table gestao.usuarios enable row level security;
create index usuarios_auth_uid on gestao.usuarios (academia_id, auth_uid);

create table gestao.equipe (
  academia_id text not null,
  id text not null,
  nome text,
  funcao text,
  status text,
  usuario_id text,
  professor_id text,
  vinculo text,
  cpf text,
  rg text,
  nascimento date,
  celular text,
  email_pessoal text,
  cref text,
  endereco jsonb,
  movimentacoes jsonb,
  criado_em timestamptz,
  atualizado_em timestamptz,
  outros jsonb not null default '{}'::jsonb,
  doc_criado_em timestamptz,
  doc_atualizado_em timestamptz,
  primary key (academia_id, id)
);
comment on table gestao.equipe is 'A ficha de cada pessoa da equipe (Equipe & acessos). Firestore: stronix_equipe.';
comment on column gestao.equipe.nome is 'Firestore: nome';
comment on column gestao.equipe.funcao is 'Firestore: funcao';
comment on column gestao.equipe.status is 'Firestore: status';
comment on column gestao.equipe.usuario_id is 'Firestore: userId';
comment on column gestao.equipe.professor_id is 'Firestore: professorId';
comment on column gestao.equipe.vinculo is 'Firestore: vinculo';
comment on column gestao.equipe.cpf is 'Firestore: cpf';
comment on column gestao.equipe.rg is 'Firestore: rg';
comment on column gestao.equipe.nascimento is 'Firestore: nascimento';
comment on column gestao.equipe.celular is 'Firestore: celular';
comment on column gestao.equipe.email_pessoal is 'Firestore: emailPessoal';
comment on column gestao.equipe.cref is 'Firestore: cref';
comment on column gestao.equipe.endereco is 'Firestore: endereco';
comment on column gestao.equipe.movimentacoes is 'Firestore: movimentacoes';
comment on column gestao.equipe.criado_em is 'Firestore: createdAt';
comment on column gestao.equipe.atualizado_em is 'Firestore: updatedAt';
alter table gestao.equipe enable row level security;

create table gestao.professores (
  academia_id text not null,
  id text not null,
  nome text,
  ativo boolean,
  modalidade_ids text[],
  ordem integer,
  nivel text,
  nivel_desde text,
  trilha_id text,
  nps_codigo text,
  criado_em timestamptz,
  outros jsonb not null default '{}'::jsonb,
  doc_criado_em timestamptz,
  doc_atualizado_em timestamptz,
  primary key (academia_id, id)
);
comment on table gestao.professores is 'Firestore: stronix_professores.';
comment on column gestao.professores.nome is 'Firestore: nome';
comment on column gestao.professores.ativo is 'Firestore: ativo';
comment on column gestao.professores.modalidade_ids is 'Firestore: modalidadeIds';
comment on column gestao.professores.ordem is 'Firestore: order';
comment on column gestao.professores.nivel is 'Firestore: nivel';
comment on column gestao.professores.nivel_desde is 'Firestore: nivelDesde';
comment on column gestao.professores.trilha_id is 'Firestore: trilhaId';
comment on column gestao.professores.nps_codigo is 'Firestore: npsCode';
comment on column gestao.professores.criado_em is 'Firestore: createdAt';
alter table gestao.professores enable row level security;

create table gestao.funis (
  academia_id text not null,
  id text not null,
  nome text,
  ordem integer,
  padrao boolean,
  tipo_sistema text,
  criado_em timestamptz,
  outros jsonb not null default '{}'::jsonb,
  doc_criado_em timestamptz,
  doc_atualizado_em timestamptz,
  primary key (academia_id, id)
);
comment on table gestao.funis is 'Firestore: stronix_funnels.';
comment on column gestao.funis.nome is 'Firestore: name';
comment on column gestao.funis.ordem is 'Firestore: order';
comment on column gestao.funis.padrao is 'Firestore: isDefault';
comment on column gestao.funis.tipo_sistema is 'Firestore: systemKind';
comment on column gestao.funis.criado_em is 'Firestore: createdAt';
alter table gestao.funis enable row level security;

create table gestao.etapas (
  academia_id text not null,
  id text not null,
  funil_id text,
  nome text,
  ordem integer,
  cor text,
  do_sistema boolean,
  de_entrada boolean,
  outros jsonb not null default '{}'::jsonb,
  doc_criado_em timestamptz,
  doc_atualizado_em timestamptz,
  primary key (academia_id, id)
);
comment on table gestao.etapas is 'Firestore: stronix_statuses.';
comment on column gestao.etapas.funil_id is 'Firestore: funnelId';
comment on column gestao.etapas.nome is 'Firestore: name';
comment on column gestao.etapas.ordem is 'Firestore: order';
comment on column gestao.etapas.cor is 'Firestore: color';
comment on column gestao.etapas.do_sistema is 'Firestore: isSystem';
comment on column gestao.etapas.de_entrada is 'Firestore: isEntry';
alter table gestao.etapas enable row level security;
create index etapas_funil_id on gestao.etapas (academia_id, funil_id);

create table gestao.origens (
  academia_id text not null,
  id text not null,
  nome text,
  canal text,
  criado_em timestamptz,
  outros jsonb not null default '{}'::jsonb,
  doc_criado_em timestamptz,
  doc_atualizado_em timestamptz,
  primary key (academia_id, id)
);
comment on table gestao.origens is 'Firestore: stronix_sources.';
comment on column gestao.origens.nome is 'Firestore: name';
comment on column gestao.origens.canal is 'Firestore: channel';
comment on column gestao.origens.criado_em is 'Firestore: createdAt';
alter table gestao.origens enable row level security;

create table gestao.motivos_perda (
  academia_id text not null,
  id text not null,
  nome text,
  nota text,
  criado_em timestamptz,
  outros jsonb not null default '{}'::jsonb,
  doc_criado_em timestamptz,
  doc_atualizado_em timestamptz,
  primary key (academia_id, id)
);
comment on table gestao.motivos_perda is 'Firestore: stronix_loss_reasons.';
comment on column gestao.motivos_perda.nome is 'Firestore: name';
comment on column gestao.motivos_perda.nota is 'Firestore: note';
comment on column gestao.motivos_perda.criado_em is 'Firestore: createdAt';
alter table gestao.motivos_perda enable row level security;

create table gestao.modalidades (
  academia_id text not null,
  id text not null,
  nome text,
  cor text,
  ordem integer,
  criado_em timestamptz,
  outros jsonb not null default '{}'::jsonb,
  doc_criado_em timestamptz,
  doc_atualizado_em timestamptz,
  primary key (academia_id, id)
);
comment on table gestao.modalidades is 'Firestore: stronix_modalities.';
comment on column gestao.modalidades.nome is 'Firestore: name';
comment on column gestao.modalidades.cor is 'Firestore: color';
comment on column gestao.modalidades.ordem is 'Firestore: order';
comment on column gestao.modalidades.criado_em is 'Firestore: createdAt';
alter table gestao.modalidades enable row level security;

create table gestao.unidades (
  academia_id text not null,
  id text not null,
  nome text,
  endereco text,
  ordem integer,
  criado_em timestamptz,
  outros jsonb not null default '{}'::jsonb,
  doc_criado_em timestamptz,
  doc_atualizado_em timestamptz,
  primary key (academia_id, id)
);
comment on table gestao.unidades is 'Firestore: stronix_units.';
comment on column gestao.unidades.nome is 'Firestore: name';
comment on column gestao.unidades.endereco is 'Firestore: address';
comment on column gestao.unidades.ordem is 'Firestore: order';
comment on column gestao.unidades.criado_em is 'Firestore: createdAt';
alter table gestao.unidades enable row level security;

create table gestao.dores (
  academia_id text not null,
  id text not null,
  nome text,
  descricao text,
  ordem integer,
  criado_em timestamptz,
  outros jsonb not null default '{}'::jsonb,
  doc_criado_em timestamptz,
  doc_atualizado_em timestamptz,
  primary key (academia_id, id)
);
comment on table gestao.dores is 'Firestore: stronix_dores.';
comment on column gestao.dores.nome is 'Firestore: name';
comment on column gestao.dores.descricao is 'Firestore: description';
comment on column gestao.dores.ordem is 'Firestore: order';
comment on column gestao.dores.criado_em is 'Firestore: createdAt';
alter table gestao.dores enable row level security;

create table gestao.etiquetas (
  academia_id text not null,
  id text not null,
  nome text,
  cor text,
  descricao text,
  criado_em timestamptz,
  outros jsonb not null default '{}'::jsonb,
  doc_criado_em timestamptz,
  doc_atualizado_em timestamptz,
  primary key (academia_id, id)
);
comment on table gestao.etiquetas is 'Firestore: stronix_tags.';
comment on column gestao.etiquetas.nome is 'Firestore: name';
comment on column gestao.etiquetas.cor is 'Firestore: color';
comment on column gestao.etiquetas.descricao is 'Firestore: description';
comment on column gestao.etiquetas.criado_em is 'Firestore: createdAt';
alter table gestao.etiquetas enable row level security;

create table gestao.planos (
  academia_id text not null,
  id text not null,
  nome text,
  ativo boolean,
  meses numeric,
  valor_centavos bigint,
  ordem integer,
  tipo text,
  modalidade_id text,
  modalidade_ids text[],
  parcelas_cartao integer,
  gera_comissao boolean,
  percentual_meta numeric,
  adicionais_aceitos text[],
  trancamento jsonb,
  agenda jsonb,
  criado_em timestamptz,
  outros jsonb not null default '{}'::jsonb,
  doc_criado_em timestamptz,
  doc_atualizado_em timestamptz,
  primary key (academia_id, id)
);
comment on table gestao.planos is 'Os contratos à venda (catálogo). Firestore: stronix_planos.';
comment on column gestao.planos.nome is 'Firestore: name';
comment on column gestao.planos.ativo is 'Firestore: active';
comment on column gestao.planos.meses is 'Firestore: durationMonths';
comment on column gestao.planos.valor_centavos is 'Firestore: value';
comment on column gestao.planos.ordem is 'Firestore: order';
comment on column gestao.planos.tipo is 'Firestore: tipo';
comment on column gestao.planos.modalidade_id is 'Firestore: modalityId';
comment on column gestao.planos.modalidade_ids is 'Firestore: modalityIds';
comment on column gestao.planos.parcelas_cartao is 'Firestore: parcelasCartao';
comment on column gestao.planos.gera_comissao is 'Firestore: geraComissao';
comment on column gestao.planos.percentual_meta is 'Firestore: percentualMeta';
comment on column gestao.planos.adicionais_aceitos is 'Firestore: adicionaisAceitos';
comment on column gestao.planos.trancamento is 'Firestore: trancamento';
comment on column gestao.planos.agenda is 'Firestore: agenda';
comment on column gestao.planos.criado_em is 'Firestore: createdAt';
alter table gestao.planos enable row level security;

create table gestao.leads (
  academia_id text not null,
  id text not null,
  nome text,
  whatsapp text,
  email text,
  cpf text,
  rg text,
  sexo text,
  nascimento date,
  aniversario text,
  funil_id text,
  etapa text,
  etapa_desde timestamptz,
  origem text,
  dor text,
  modalidade text,
  etiquetas text[],
  observacao text,
  balde text,
  ciclo text,
  consultor_id text,
  consultor_nome text,
  consultor_auth_uid text,
  professor_id text,
  professor_nome text,
  convertido boolean,
  convertido_em timestamptz,
  cliente_desde timestamptz,
  perdido_em timestamptz,
  motivo_perda text,
  criado_em timestamptz,
  ultima_interacao_em timestamptz,
  interacoes integer,
  proximo_contato timestamptz,
  proximo_contato_tipo text,
  agendamento_tipo text,
  agendamento_em timestamptz,
  agendamento_desfecho text,
  contrato_atual_id text,
  contrato_atual_status text,
  contrato_atual_inicio timestamptz,
  contrato_atual_fim timestamptz,
  contrato_atual_valor_centavos bigint,
  plano_atual_nome text,
  menor boolean,
  responsavel jsonb,
  endereco jsonb,
  presenca jsonb,
  risco jsonb,
  indicado_por_id text,
  indicado_por_nome text,
  indicado_em timestamptz,
  foto_url text,
  zap_chave text,
  cpf_digitos text,
  whatsapp_digitos text,
  teste boolean,
  lote_importacao text,
  outros jsonb not null default '{}'::jsonb,
  doc_criado_em timestamptz,
  doc_atualizado_em timestamptz,
  primary key (academia_id, id)
);
comment on table gestao.leads is 'Leads e clientes. Firestore: stronix_leads.';
comment on column gestao.leads.nome is 'Firestore: name';
comment on column gestao.leads.whatsapp is 'Firestore: whatsapp';
comment on column gestao.leads.email is 'Firestore: email';
comment on column gestao.leads.cpf is 'Firestore: cpf';
comment on column gestao.leads.rg is 'Firestore: rg';
comment on column gestao.leads.sexo is 'Firestore: sexo';
comment on column gestao.leads.nascimento is 'Firestore: birthDate';
comment on column gestao.leads.aniversario is 'Firestore: birthMonthDay';
comment on column gestao.leads.funil_id is 'Firestore: funnelId';
comment on column gestao.leads.etapa is 'Firestore: status';
comment on column gestao.leads.etapa_desde is 'Firestore: statusEnteredAt';
comment on column gestao.leads.origem is 'Firestore: source';
comment on column gestao.leads.dor is 'Firestore: dor';
comment on column gestao.leads.modalidade is 'Firestore: modalidade';
comment on column gestao.leads.etiquetas is 'Firestore: tags';
comment on column gestao.leads.observacao is 'Firestore: observation';
comment on column gestao.leads.balde is 'Firestore: lifecycleBucket';
comment on column gestao.leads.ciclo is 'Firestore: lifecycleStage';
comment on column gestao.leads.consultor_id is 'Firestore: consultantId';
comment on column gestao.leads.consultor_nome is 'Firestore: consultantName';
comment on column gestao.leads.consultor_auth_uid is 'Firestore: consultantAuthUid';
comment on column gestao.leads.professor_id is 'Firestore: professorId';
comment on column gestao.leads.professor_nome is 'Firestore: professorName';
comment on column gestao.leads.convertido is 'Firestore: isConverted';
comment on column gestao.leads.convertido_em is 'Firestore: convertedAt';
comment on column gestao.leads.cliente_desde is 'Firestore: clienteSince';
comment on column gestao.leads.perdido_em is 'Firestore: lostAt';
comment on column gestao.leads.motivo_perda is 'Firestore: lossReason';
comment on column gestao.leads.criado_em is 'Firestore: createdAt';
comment on column gestao.leads.ultima_interacao_em is 'Firestore: lastInteractionAt';
comment on column gestao.leads.interacoes is 'Firestore: interactionsCount';
comment on column gestao.leads.proximo_contato is 'Firestore: nextFollowUp';
comment on column gestao.leads.proximo_contato_tipo is 'Firestore: nextFollowUpType';
comment on column gestao.leads.agendamento_tipo is 'Firestore: appointmentType';
comment on column gestao.leads.agendamento_em is 'Firestore: appointmentScheduledFor';
comment on column gestao.leads.agendamento_desfecho is 'Firestore: appointmentOutcome';
comment on column gestao.leads.contrato_atual_id is 'Firestore: currentContractId';
comment on column gestao.leads.contrato_atual_status is 'Firestore: currentContractStatus';
comment on column gestao.leads.contrato_atual_inicio is 'Firestore: currentContractStartsAt';
comment on column gestao.leads.contrato_atual_fim is 'Firestore: currentContractEndsAt';
comment on column gestao.leads.contrato_atual_valor_centavos is 'Firestore: currentContractValue';
comment on column gestao.leads.plano_atual_nome is 'Firestore: currentPlanName';
comment on column gestao.leads.menor is 'Firestore: isMinor';
comment on column gestao.leads.responsavel is 'Firestore: guardian';
comment on column gestao.leads.endereco is 'Firestore: address';
comment on column gestao.leads.presenca is 'Firestore: presenca';
comment on column gestao.leads.risco is 'Firestore: risco';
comment on column gestao.leads.indicado_por_id is 'Firestore: referredById';
comment on column gestao.leads.indicado_por_nome is 'Firestore: referredByName';
comment on column gestao.leads.indicado_em is 'Firestore: referredAt';
comment on column gestao.leads.foto_url is 'Firestore: photoUrl';
comment on column gestao.leads.zap_chave is 'Firestore: zapMatchKey';
comment on column gestao.leads.cpf_digitos is 'Firestore: cpfDigits';
comment on column gestao.leads.whatsapp_digitos is 'Firestore: whatsappDigits';
comment on column gestao.leads.teste is 'Firestore: teste';
comment on column gestao.leads.lote_importacao is 'Firestore: importBatchId';
alter table gestao.leads enable row level security;
create index leads_consultor_id on gestao.leads (academia_id, consultor_id);
create index leads_balde on gestao.leads (academia_id, balde);
create index leads_funil_id_etapa on gestao.leads (academia_id, funil_id, etapa);
create index leads_zap_chave on gestao.leads (academia_id, zap_chave);
create index leads_professor_id on gestao.leads (academia_id, professor_id);

create table gestao.interacoes (
  academia_id text not null,
  id text not null,
  lead_id text,
  tipo text,
  texto text,
  criado_em timestamptz,
  autor_id text,
  autor_auth_uid text,
  autor_nome text,
  dono_lead_id text,
  dono_lead_auth_uid text,
  volume text,
  categoria_meta text,
  dono_meta_id text,
  de_etapa text,
  para_etapa text,
  funil_id text,
  de_funil_id text,
  desfecho text,
  via text,
  reagendado_para timestamptz,
  ordem_no_lote integer,
  lote_importacao text,
  outros jsonb not null default '{}'::jsonb,
  doc_criado_em timestamptz,
  doc_atualizado_em timestamptz,
  primary key (academia_id, id)
);
comment on table gestao.interacoes is 'A linha do tempo de cada lead. Firestore: stronix_interactions.';
comment on column gestao.interacoes.lead_id is 'Firestore: leadId';
comment on column gestao.interacoes.tipo is 'Firestore: type';
comment on column gestao.interacoes.texto is 'Firestore: text';
comment on column gestao.interacoes.criado_em is 'Firestore: createdAt';
comment on column gestao.interacoes.autor_id is 'Firestore: actorId';
comment on column gestao.interacoes.autor_auth_uid is 'Firestore: actorAuthUid';
comment on column gestao.interacoes.autor_nome is 'Firestore: consultantName';
comment on column gestao.interacoes.dono_lead_id is 'Firestore: leadConsultantId';
comment on column gestao.interacoes.dono_lead_auth_uid is 'Firestore: leadConsultantAuthUid';
comment on column gestao.interacoes.volume is 'Firestore: volumeKind';
comment on column gestao.interacoes.categoria_meta is 'Firestore: dailyGoalCategory';
comment on column gestao.interacoes.dono_meta_id is 'Firestore: goalOwnerId';
comment on column gestao.interacoes.de_etapa is 'Firestore: fromStatus';
comment on column gestao.interacoes.para_etapa is 'Firestore: toStatus';
comment on column gestao.interacoes.funil_id is 'Firestore: funnelId';
comment on column gestao.interacoes.de_funil_id is 'Firestore: fromFunnelId';
comment on column gestao.interacoes.desfecho is 'Firestore: appointmentOutcome';
comment on column gestao.interacoes.via is 'Firestore: via';
comment on column gestao.interacoes.reagendado_para is 'Firestore: rescheduledFor';
comment on column gestao.interacoes.ordem_no_lote is 'Firestore: batchSeq';
comment on column gestao.interacoes.lote_importacao is 'Firestore: importBatchId';
alter table gestao.interacoes enable row level security;
create index interacoes_lead_id_criado_em on gestao.interacoes (academia_id, lead_id, criado_em);
create index interacoes_criado_em on gestao.interacoes (academia_id, criado_em);
create index interacoes_tipo_criado_em on gestao.interacoes (academia_id, tipo, criado_em);

create table gestao.contratos (
  academia_id text not null,
  id text not null,
  lead_id text,
  lead_nome text,
  plano_id text,
  plano_nome text,
  valor_centavos bigint,
  valor_tabela_centavos bigint,
  meses numeric,
  status text,
  vendido_em timestamptz,
  inicio timestamptz,
  fim timestamptz,
  fim_original timestamptz,
  cancelado_em timestamptz,
  motivo_cancelamento text,
  nota_cancelamento text,
  trancado_em timestamptz,
  motivo_trancamento text,
  dias_trancado integer,
  reativado_em timestamptz,
  renova_id text,
  encurtado_por_id text,
  emendado boolean,
  fechado_no_upgrade boolean,
  desconto_modo text,
  desconto_centavos bigint,
  desconto_motivo text,
  consultor_id text,
  consultor_nome text,
  consultor_auth_uid text,
  comissao_regra jsonb,
  trancamento_regra jsonb,
  parcelas_regra integer,
  agenda_regra jsonb,
  adicionais jsonb,
  responsavel_trocado jsonb,
  teste boolean,
  lote_importacao text,
  atualizado_em timestamptz,
  outros jsonb not null default '{}'::jsonb,
  doc_criado_em timestamptz,
  doc_atualizado_em timestamptz,
  primary key (academia_id, id)
);
comment on table gestao.contratos is 'Contratos vendidos. Valores em centavos, do contrato inteiro (no Firestore, em reais). Firestore: stronix_contratos.';
comment on column gestao.contratos.lead_id is 'Firestore: leadId';
comment on column gestao.contratos.lead_nome is 'Firestore: leadName';
comment on column gestao.contratos.plano_id is 'Firestore: planId';
comment on column gestao.contratos.plano_nome is 'Firestore: planName';
comment on column gestao.contratos.valor_centavos is 'Firestore: value';
comment on column gestao.contratos.valor_tabela_centavos is 'Firestore: listValue';
comment on column gestao.contratos.meses is 'Firestore: durationMonths';
comment on column gestao.contratos.status is 'Firestore: status';
comment on column gestao.contratos.vendido_em is 'Firestore: createdAt';
comment on column gestao.contratos.inicio is 'Firestore: startsAt';
comment on column gestao.contratos.fim is 'Firestore: endsAt';
comment on column gestao.contratos.fim_original is 'Firestore: originalEndsAt';
comment on column gestao.contratos.cancelado_em is 'Firestore: cancelledAt';
comment on column gestao.contratos.motivo_cancelamento is 'Firestore: cancelReason';
comment on column gestao.contratos.nota_cancelamento is 'Firestore: cancelNote';
comment on column gestao.contratos.trancado_em is 'Firestore: pausedAt';
comment on column gestao.contratos.motivo_trancamento is 'Firestore: pauseReason';
comment on column gestao.contratos.dias_trancado is 'Firestore: pausedDaysTotal';
comment on column gestao.contratos.reativado_em is 'Firestore: resumedAt';
comment on column gestao.contratos.renova_id is 'Firestore: renewedFromId';
comment on column gestao.contratos.encurtado_por_id is 'Firestore: shortenedById';
comment on column gestao.contratos.emendado is 'Firestore: seamless';
comment on column gestao.contratos.fechado_no_upgrade is 'Firestore: closedFromUpgrade';
comment on column gestao.contratos.desconto_modo is 'Firestore: discountMode';
comment on column gestao.contratos.desconto_centavos is 'Firestore: discountValue';
comment on column gestao.contratos.desconto_motivo is 'Firestore: discountReason';
comment on column gestao.contratos.consultor_id is 'Firestore: consultantId';
comment on column gestao.contratos.consultor_nome is 'Firestore: consultantName';
comment on column gestao.contratos.consultor_auth_uid is 'Firestore: consultantAuthUid';
comment on column gestao.contratos.comissao_regra is 'Firestore: comissaoRegra';
comment on column gestao.contratos.trancamento_regra is 'Firestore: trancamentoRegra';
comment on column gestao.contratos.parcelas_regra is 'Firestore: parcelasRegra';
comment on column gestao.contratos.agenda_regra is 'Firestore: agendaRegra';
comment on column gestao.contratos.adicionais is 'Firestore: adicionais';
comment on column gestao.contratos.responsavel_trocado is 'Firestore: responsavelTrocado';
comment on column gestao.contratos.teste is 'Firestore: teste';
comment on column gestao.contratos.lote_importacao is 'Firestore: importBatchId';
comment on column gestao.contratos.atualizado_em is 'Firestore: updatedAt';
alter table gestao.contratos enable row level security;
create index contratos_lead_id on gestao.contratos (academia_id, lead_id);
create index contratos_vendido_em on gestao.contratos (academia_id, vendido_em);
create index contratos_fim on gestao.contratos (academia_id, fim);

create table gestao.titulos (
  academia_id text not null,
  id text not null,
  lead_id text,
  contrato_id text,
  rotulo text,
  ordem integer,
  valor_centavos bigint,
  vencimento date,
  status text,
  origem text,
  descricao text,
  restante_de text,
  restante_id text,
  dono_auth_uid text,
  criado_por_id text,
  criado_por_nome text,
  criado_em timestamptz,
  recebimento jsonb,
  cancelamento jsonb,
  estornos jsonb,
  estornado_meses text[],
  trocas_vencimento jsonb,
  renegociacao_id text,
  renegociado_de text[],
  renegociado_para text,
  outros jsonb not null default '{}'::jsonb,
  doc_criado_em timestamptz,
  doc_atualizado_em timestamptz,
  primary key (academia_id, id)
);
comment on table gestao.titulos is 'Parcelas e cobranças do cliente. Valores em centavos. Firestore: stronix_titulos.';
comment on column gestao.titulos.lead_id is 'Firestore: leadId';
comment on column gestao.titulos.contrato_id is 'Firestore: contratoId';
comment on column gestao.titulos.rotulo is 'Firestore: rotulo';
comment on column gestao.titulos.ordem is 'Firestore: ordem';
comment on column gestao.titulos.valor_centavos is 'Firestore: valorCentavos';
comment on column gestao.titulos.vencimento is 'Firestore: vencimento';
comment on column gestao.titulos.status is 'Firestore: status';
comment on column gestao.titulos.origem is 'Firestore: origem';
comment on column gestao.titulos.descricao is 'Firestore: descricao';
comment on column gestao.titulos.restante_de is 'Firestore: restanteDe';
comment on column gestao.titulos.restante_id is 'Firestore: restanteId';
comment on column gestao.titulos.dono_auth_uid is 'Firestore: donoAuthUid';
comment on column gestao.titulos.criado_por_id is 'Firestore: criadoPorId';
comment on column gestao.titulos.criado_por_nome is 'Firestore: criadoPorNome';
comment on column gestao.titulos.criado_em is 'Firestore: criadoEm';
comment on column gestao.titulos.recebimento is 'Firestore: recebimento';
comment on column gestao.titulos.cancelamento is 'Firestore: cancelamento';
comment on column gestao.titulos.estornos is 'Firestore: estornos';
comment on column gestao.titulos.estornado_meses is 'Firestore: estornadoMeses';
comment on column gestao.titulos.trocas_vencimento is 'Firestore: trocasVencimento';
comment on column gestao.titulos.renegociacao_id is 'Firestore: renegociacaoId';
comment on column gestao.titulos.renegociado_de is 'Firestore: renegociadoDe';
comment on column gestao.titulos.renegociado_para is 'Firestore: renegociadoPara';
alter table gestao.titulos enable row level security;
create index titulos_lead_id on gestao.titulos (academia_id, lead_id);
create index titulos_contrato_id on gestao.titulos (academia_id, contrato_id);
create index titulos_status_vencimento on gestao.titulos (academia_id, status, vencimento);

create table gestao.comprovantes (
  academia_id text not null,
  id text not null,
  codigo text,
  status text,
  lead_id text,
  contrato_id text,
  aluno text,
  plano text,
  data date,
  forma text,
  total_centavos bigint,
  vezes_cartao integer,
  bandeira text,
  autorizacao text,
  nsu text,
  itens jsonb,
  titulo_ids text[],
  dono_auth_uid text,
  recebido_por_id text,
  recebido_por_nome text,
  cancelamento jsonb,
  acrescimo_dispensado jsonb,
  criado_em timestamptz,
  outros jsonb not null default '{}'::jsonb,
  doc_criado_em timestamptz,
  doc_atualizado_em timestamptz,
  primary key (academia_id, id)
);
comment on table gestao.comprovantes is 'Firestore: stronix_comprovantes.';
comment on column gestao.comprovantes.codigo is 'Firestore: codigo';
comment on column gestao.comprovantes.status is 'Firestore: status';
comment on column gestao.comprovantes.lead_id is 'Firestore: leadId';
comment on column gestao.comprovantes.contrato_id is 'Firestore: contratoId';
comment on column gestao.comprovantes.aluno is 'Firestore: aluno';
comment on column gestao.comprovantes.plano is 'Firestore: plano';
comment on column gestao.comprovantes.data is 'Firestore: data';
comment on column gestao.comprovantes.forma is 'Firestore: forma';
comment on column gestao.comprovantes.total_centavos is 'Firestore: totalCentavos';
comment on column gestao.comprovantes.vezes_cartao is 'Firestore: vezesCartao';
comment on column gestao.comprovantes.bandeira is 'Firestore: bandeira';
comment on column gestao.comprovantes.autorizacao is 'Firestore: autorizacao';
comment on column gestao.comprovantes.nsu is 'Firestore: nsu';
comment on column gestao.comprovantes.itens is 'Firestore: itens';
comment on column gestao.comprovantes.titulo_ids is 'Firestore: tituloIds';
comment on column gestao.comprovantes.dono_auth_uid is 'Firestore: donoAuthUid';
comment on column gestao.comprovantes.recebido_por_id is 'Firestore: recebidoPorId';
comment on column gestao.comprovantes.recebido_por_nome is 'Firestore: recebidoPorNome';
comment on column gestao.comprovantes.cancelamento is 'Firestore: cancelamento';
comment on column gestao.comprovantes.acrescimo_dispensado is 'Firestore: acrescimoDispensado';
comment on column gestao.comprovantes.criado_em is 'Firestore: criadoEm';
alter table gestao.comprovantes enable row level security;
create index comprovantes_lead_id on gestao.comprovantes (academia_id, lead_id);

create table gestao.agendamentos (
  academia_id text not null,
  id text not null,
  lead_id text,
  lead_nome text,
  tipo text,
  status text,
  marcado_para timestamptz,
  desfecho_em timestamptz,
  professor_id text,
  professor_nome text,
  professor_ids text[],
  professor_nomes text[],
  modalidade text,
  unidade text,
  treina_sozinho boolean,
  converteu boolean,
  convertido_em timestamptz,
  freepass_id text,
  consultor_id text,
  consultor_nome text,
  consultor_auth_uid text,
  criado_em timestamptz,
  outros jsonb not null default '{}'::jsonb,
  doc_criado_em timestamptz,
  doc_atualizado_em timestamptz,
  primary key (academia_id, id)
);
comment on table gestao.agendamentos is 'Visitas e aulas experimentais marcadas (no Firestore, stronix_aulas). Firestore: stronix_aulas.';
comment on column gestao.agendamentos.lead_id is 'Firestore: leadId';
comment on column gestao.agendamentos.lead_nome is 'Firestore: leadName';
comment on column gestao.agendamentos.tipo is 'Firestore: type';
comment on column gestao.agendamentos.status is 'Firestore: status';
comment on column gestao.agendamentos.marcado_para is 'Firestore: scheduledFor';
comment on column gestao.agendamentos.desfecho_em is 'Firestore: outcomeAt';
comment on column gestao.agendamentos.professor_id is 'Firestore: professorId';
comment on column gestao.agendamentos.professor_nome is 'Firestore: professorName';
comment on column gestao.agendamentos.professor_ids is 'Firestore: professorIds';
comment on column gestao.agendamentos.professor_nomes is 'Firestore: professorNames';
comment on column gestao.agendamentos.modalidade is 'Firestore: modality';
comment on column gestao.agendamentos.unidade is 'Firestore: unit';
comment on column gestao.agendamentos.treina_sozinho is 'Firestore: soloTraining';
comment on column gestao.agendamentos.converteu is 'Firestore: converted';
comment on column gestao.agendamentos.convertido_em is 'Firestore: convertedAt';
comment on column gestao.agendamentos.freepass_id is 'Firestore: freepassId';
comment on column gestao.agendamentos.consultor_id is 'Firestore: consultantId';
comment on column gestao.agendamentos.consultor_nome is 'Firestore: consultantName';
comment on column gestao.agendamentos.consultor_auth_uid is 'Firestore: consultantAuthUid';
comment on column gestao.agendamentos.criado_em is 'Firestore: createdAt';
alter table gestao.agendamentos enable row level security;
create index agendamentos_lead_id on gestao.agendamentos (academia_id, lead_id);
create index agendamentos_marcado_para on gestao.agendamentos (academia_id, marcado_para);

create table gestao.presencas_mes (
  academia_id text not null,
  id text not null,
  lead_id text,
  mes text,
  dias jsonb,
  semana text,
  presencas integer,
  fonte text,
  arquivo text,
  importado_em timestamptz,
  outros jsonb not null default '{}'::jsonb,
  doc_criado_em timestamptz,
  doc_atualizado_em timestamptz,
  primary key (academia_id, id)
);
comment on table gestao.presencas_mes is 'Presenças de um aluno num mês, como no Firestore. A conta usa gestao.presenca_dias. Firestore: stronix_presencas.';
comment on column gestao.presencas_mes.lead_id is 'Firestore: leadId';
comment on column gestao.presencas_mes.mes is 'Firestore: mes';
comment on column gestao.presencas_mes.dias is 'Firestore: dias';
comment on column gestao.presencas_mes.semana is 'Firestore: semana';
comment on column gestao.presencas_mes.presencas is 'Firestore: presencas';
comment on column gestao.presencas_mes.fonte is 'Firestore: fonte';
comment on column gestao.presencas_mes.arquivo is 'Firestore: arquivo';
comment on column gestao.presencas_mes.importado_em is 'Firestore: importadoEm';
alter table gestao.presencas_mes enable row level security;
create index presencas_mes_lead_id on gestao.presencas_mes (academia_id, lead_id);

create table gestao.faltosos (
  academia_id text not null,
  id text not null,
  lead_id text,
  status text,
  urgente boolean,
  inicio_falta date,
  ultima_presenca date,
  contrato_termina_em date,
  professor_id text,
  tarefa jsonb,
  ultima_feita jsonb,
  voltou_em date,
  ultimo_risco_em date,
  fonte text,
  outros jsonb not null default '{}'::jsonb,
  doc_criado_em timestamptz,
  doc_atualizado_em timestamptz,
  primary key (academia_id, id)
);
comment on table gestao.faltosos is 'Firestore: stronix_faltosos.';
comment on column gestao.faltosos.lead_id is 'Firestore: leadId';
comment on column gestao.faltosos.status is 'Firestore: status';
comment on column gestao.faltosos.urgente is 'Firestore: urgente';
comment on column gestao.faltosos.inicio_falta is 'Firestore: inicioFalta';
comment on column gestao.faltosos.ultima_presenca is 'Firestore: ultimaPresenca';
comment on column gestao.faltosos.contrato_termina_em is 'Firestore: contratoTerminaEm';
comment on column gestao.faltosos.professor_id is 'Firestore: professorId';
comment on column gestao.faltosos.tarefa is 'Firestore: tarefa';
comment on column gestao.faltosos.ultima_feita is 'Firestore: ultimaFeita';
comment on column gestao.faltosos.voltou_em is 'Firestore: voltouEm';
comment on column gestao.faltosos.ultimo_risco_em is 'Firestore: ultimoRiscoEm';
comment on column gestao.faltosos.fonte is 'Firestore: fonte';
alter table gestao.faltosos enable row level security;
create index faltosos_professor_id on gestao.faltosos (academia_id, professor_id);

create table gestao.catraca_vinculos (
  academia_id text not null,
  id text not null,
  id_cliente bigint,
  lead_id text,
  ativo boolean,
  conflito boolean,
  sem_vinculo boolean,
  por text,
  nome text,
  atualizado_em timestamptz,
  outros jsonb not null default '{}'::jsonb,
  doc_criado_em timestamptz,
  doc_atualizado_em timestamptz,
  primary key (academia_id, id)
);
comment on table gestao.catraca_vinculos is 'Firestore: stronix_catraca_vinculos.';
comment on column gestao.catraca_vinculos.id_cliente is 'Firestore: idCliente';
comment on column gestao.catraca_vinculos.lead_id is 'Firestore: leadId';
comment on column gestao.catraca_vinculos.ativo is 'Firestore: ativo';
comment on column gestao.catraca_vinculos.conflito is 'Firestore: conflito';
comment on column gestao.catraca_vinculos.sem_vinculo is 'Firestore: semVinculo';
comment on column gestao.catraca_vinculos.por is 'Firestore: por';
comment on column gestao.catraca_vinculos.nome is 'Firestore: nome';
comment on column gestao.catraca_vinculos.atualizado_em is 'Firestore: atualizadoEm';
alter table gestao.catraca_vinculos enable row level security;
create index catraca_vinculos_lead_id on gestao.catraca_vinculos (academia_id, lead_id);

create table gestao.agenda_grades (
  academia_id text not null,
  id text not null,
  nome text,
  tipo text,
  ativo boolean,
  modalidade_id text,
  unidade_id text,
  professor_id text,
  professor_nome text,
  ordem integer,
  horarios jsonb,
  prazos jsonb,
  atualizado_em timestamptz,
  outros jsonb not null default '{}'::jsonb,
  doc_criado_em timestamptz,
  doc_atualizado_em timestamptz,
  primary key (academia_id, id)
);
comment on table gestao.agenda_grades is 'Firestore: stronix_grades.';
comment on column gestao.agenda_grades.nome is 'Firestore: name';
comment on column gestao.agenda_grades.tipo is 'Firestore: tipo';
comment on column gestao.agenda_grades.ativo is 'Firestore: ativo';
comment on column gestao.agenda_grades.modalidade_id is 'Firestore: modalidadeId';
comment on column gestao.agenda_grades.unidade_id is 'Firestore: unitId';
comment on column gestao.agenda_grades.professor_id is 'Firestore: professorId';
comment on column gestao.agenda_grades.professor_nome is 'Firestore: professorName';
comment on column gestao.agenda_grades.ordem is 'Firestore: order';
comment on column gestao.agenda_grades.horarios is 'Firestore: horarios';
comment on column gestao.agenda_grades.prazos is 'Firestore: prazos';
comment on column gestao.agenda_grades.atualizado_em is 'Firestore: atualizadoEm';
alter table gestao.agenda_grades enable row level security;

create table gestao.agenda_fixos (
  academia_id text not null,
  id text not null,
  grade_id text,
  horario_id text,
  modalidade_id text,
  alunos jsonb,
  aluno_ids text[],
  atualizado_em timestamptz,
  outros jsonb not null default '{}'::jsonb,
  doc_criado_em timestamptz,
  doc_atualizado_em timestamptz,
  primary key (academia_id, id)
);
comment on table gestao.agenda_fixos is 'Firestore: stronix_agenda_fixos.';
comment on column gestao.agenda_fixos.grade_id is 'Firestore: gradeId';
comment on column gestao.agenda_fixos.horario_id is 'Firestore: horarioId';
comment on column gestao.agenda_fixos.modalidade_id is 'Firestore: modalidadeId';
comment on column gestao.agenda_fixos.alunos is 'Firestore: alunos';
comment on column gestao.agenda_fixos.aluno_ids is 'Firestore: alunoIds';
comment on column gestao.agenda_fixos.atualizado_em is 'Firestore: atualizadoEm';
alter table gestao.agenda_fixos enable row level security;

create table gestao.agenda_aulas (
  academia_id text not null,
  id text not null,
  grade_id text,
  horario_id text,
  dia date,
  hora_inicio text,
  duracao_min integer,
  modalidade_id text,
  unidade_id text,
  professor_id text,
  professor_nome text,
  vagas integer,
  ocupadas integer,
  status text,
  reservas jsonb,
  fila jsonb,
  aluno_ids text[],
  excecoes text[],
  cancelada_motivo text,
  cancelada_por jsonb,
  atualizado_em timestamptz,
  outros jsonb not null default '{}'::jsonb,
  doc_criado_em timestamptz,
  doc_atualizado_em timestamptz,
  primary key (academia_id, id)
);
comment on table gestao.agenda_aulas is 'Firestore: stronix_agenda_aulas.';
comment on column gestao.agenda_aulas.grade_id is 'Firestore: gradeId';
comment on column gestao.agenda_aulas.horario_id is 'Firestore: horarioId';
comment on column gestao.agenda_aulas.dia is 'Firestore: dia';
comment on column gestao.agenda_aulas.hora_inicio is 'Firestore: inicio';
comment on column gestao.agenda_aulas.duracao_min is 'Firestore: duracaoMin';
comment on column gestao.agenda_aulas.modalidade_id is 'Firestore: modalidadeId';
comment on column gestao.agenda_aulas.unidade_id is 'Firestore: unitId';
comment on column gestao.agenda_aulas.professor_id is 'Firestore: professorId';
comment on column gestao.agenda_aulas.professor_nome is 'Firestore: professorName';
comment on column gestao.agenda_aulas.vagas is 'Firestore: vagas';
comment on column gestao.agenda_aulas.ocupadas is 'Firestore: ocupadas';
comment on column gestao.agenda_aulas.status is 'Firestore: status';
comment on column gestao.agenda_aulas.reservas is 'Firestore: reservas';
comment on column gestao.agenda_aulas.fila is 'Firestore: fila';
comment on column gestao.agenda_aulas.aluno_ids is 'Firestore: alunoIds';
comment on column gestao.agenda_aulas.excecoes is 'Firestore: excecoes';
comment on column gestao.agenda_aulas.cancelada_motivo is 'Firestore: canceladaMotivo';
comment on column gestao.agenda_aulas.cancelada_por is 'Firestore: canceladaPor';
comment on column gestao.agenda_aulas.atualizado_em is 'Firestore: atualizadoEm';
alter table gestao.agenda_aulas enable row level security;
create index agenda_aulas_dia on gestao.agenda_aulas (academia_id, dia);

create table gestao.exp_vagas (
  academia_id text not null,
  id text not null,
  horario_id text,
  aula_id text,
  dia date,
  inicio timestamptz,
  n integer,
  por_uid text,
  em timestamptz,
  outros jsonb not null default '{}'::jsonb,
  doc_criado_em timestamptz,
  doc_atualizado_em timestamptz,
  primary key (academia_id, id)
);
comment on table gestao.exp_vagas is 'Vaga ocupada num horário de aula experimental ou de visita. Firestore: stronix_exp_vagas.';
comment on column gestao.exp_vagas.horario_id is 'Firestore: horarioId';
comment on column gestao.exp_vagas.aula_id is 'Firestore: aulaId';
comment on column gestao.exp_vagas.dia is 'Firestore: dia';
comment on column gestao.exp_vagas.inicio is 'Firestore: inicio';
comment on column gestao.exp_vagas.n is 'Firestore: n';
comment on column gestao.exp_vagas.por_uid is 'Firestore: porUid';
comment on column gestao.exp_vagas.em is 'Firestore: em';
alter table gestao.exp_vagas enable row level security;

create table gestao.freepass (
  academia_id text not null,
  id text not null,
  lead_id text,
  tipo_id text,
  tipo_nome text,
  jeito text,
  modalidade_id text,
  modalidade_nome text,
  status text,
  inicio timestamptz,
  fim timestamptz,
  aulas integer,
  total integer,
  contrato_no_inicio text,
  consultor_id text,
  consultor_nome text,
  via text,
  criado_por_id text,
  criado_por_nome text,
  criado_por_auth_uid text,
  criado_em timestamptz,
  outros jsonb not null default '{}'::jsonb,
  doc_criado_em timestamptz,
  doc_atualizado_em timestamptz,
  primary key (academia_id, id)
);
comment on table gestao.freepass is 'Firestore: stronix_freepass.';
comment on column gestao.freepass.lead_id is 'Firestore: leadId';
comment on column gestao.freepass.tipo_id is 'Firestore: typeId';
comment on column gestao.freepass.tipo_nome is 'Firestore: typeName';
comment on column gestao.freepass.jeito is 'Firestore: kind';
comment on column gestao.freepass.modalidade_id is 'Firestore: modalidadeId';
comment on column gestao.freepass.modalidade_nome is 'Firestore: modalidadeName';
comment on column gestao.freepass.status is 'Firestore: status';
comment on column gestao.freepass.inicio is 'Firestore: startsAt';
comment on column gestao.freepass.fim is 'Firestore: endsAt';
comment on column gestao.freepass.aulas is 'Firestore: aulas';
comment on column gestao.freepass.total is 'Firestore: total';
comment on column gestao.freepass.contrato_no_inicio is 'Firestore: contractAtStart';
comment on column gestao.freepass.consultor_id is 'Firestore: consultantId';
comment on column gestao.freepass.consultor_nome is 'Firestore: consultantName';
comment on column gestao.freepass.via is 'Firestore: via';
comment on column gestao.freepass.criado_por_id is 'Firestore: createdById';
comment on column gestao.freepass.criado_por_nome is 'Firestore: createdByName';
comment on column gestao.freepass.criado_por_auth_uid is 'Firestore: createdByAuthUid';
comment on column gestao.freepass.criado_em is 'Firestore: createdAt';
alter table gestao.freepass enable row level security;
create index freepass_lead_id on gestao.freepass (academia_id, lead_id);

create table gestao.metas (
  academia_id text not null,
  id text not null,
  mes text,
  metas jsonb,
  atualizado_em timestamptz,
  outros jsonb not null default '{}'::jsonb,
  doc_criado_em timestamptz,
  doc_atualizado_em timestamptz,
  primary key (academia_id, id)
);
comment on table gestao.metas is 'As metas de cada mês (id é o mês, AAAA-MM). Firestore: stronix_metas.';
comment on column gestao.metas.mes is 'Firestore: mes';
comment on column gestao.metas.metas is 'Firestore: metas';
comment on column gestao.metas.atualizado_em is 'Firestore: atualizadoEm';
alter table gestao.metas enable row level security;

create table gestao.configuracoes (
  academia_id text not null,
  id text not null,
  outros jsonb not null default '{}'::jsonb,
  doc_criado_em timestamptz,
  doc_atualizado_em timestamptz,
  primary key (academia_id, id)
);
comment on table gestao.configuracoes is 'Os documentos de configuração (general, faltosos, financeiro, metas, carreira, comissoes). Tudo em outros. Firestore: stronix_config.';
alter table gestao.configuracoes enable row level security;

create table gestao.registro (
  academia_id text not null,
  id text not null,
  lead_id text,
  lead_nome text,
  contrato_id text,
  tipo text,
  categoria text,
  titulo text,
  alvo text,
  motivo text,
  dias integer,
  origem text,
  mudancas jsonb,
  linhas jsonb,
  titulo_ids text[],
  por_id text,
  por_nome text,
  por_auth_uid text,
  em timestamptz,
  outros jsonb not null default '{}'::jsonb,
  doc_criado_em timestamptz,
  doc_atualizado_em timestamptz,
  primary key (academia_id, id)
);
comment on table gestao.registro is 'O Registro geral da ficha. Ninguém edita nem apaga. Firestore: stronix_registro.';
comment on column gestao.registro.lead_id is 'Firestore: leadId';
comment on column gestao.registro.lead_nome is 'Firestore: leadNome';
comment on column gestao.registro.contrato_id is 'Firestore: contratoId';
comment on column gestao.registro.tipo is 'Firestore: tipo';
comment on column gestao.registro.categoria is 'Firestore: categoria';
comment on column gestao.registro.titulo is 'Firestore: titulo';
comment on column gestao.registro.alvo is 'Firestore: alvo';
comment on column gestao.registro.motivo is 'Firestore: motivo';
comment on column gestao.registro.dias is 'Firestore: dias';
comment on column gestao.registro.origem is 'Firestore: origem';
comment on column gestao.registro.mudancas is 'Firestore: mudancas';
comment on column gestao.registro.linhas is 'Firestore: linhas';
comment on column gestao.registro.titulo_ids is 'Firestore: tituloIds';
comment on column gestao.registro.por_id is 'Firestore: porId';
comment on column gestao.registro.por_nome is 'Firestore: porNome';
comment on column gestao.registro.por_auth_uid is 'Firestore: porAuthUid';
comment on column gestao.registro.em is 'Firestore: em';
alter table gestao.registro enable row level security;
create index registro_lead_id on gestao.registro (academia_id, lead_id);

create table gestao.rotina_modelos (
  academia_id text not null,
  id text not null,
  nome text,
  tarefas jsonb,
  seguidores text[],
  criado_em timestamptz,
  criado_por text,
  atualizado_em timestamptz,
  atualizado_por text,
  outros jsonb not null default '{}'::jsonb,
  doc_criado_em timestamptz,
  doc_atualizado_em timestamptz,
  primary key (academia_id, id)
);
comment on table gestao.rotina_modelos is 'Firestore: stronix_rotina_modelos.';
comment on column gestao.rotina_modelos.nome is 'Firestore: name';
comment on column gestao.rotina_modelos.tarefas is 'Firestore: tasks';
comment on column gestao.rotina_modelos.seguidores is 'Firestore: followerIds';
comment on column gestao.rotina_modelos.criado_em is 'Firestore: createdAt';
comment on column gestao.rotina_modelos.criado_por is 'Firestore: createdBy';
comment on column gestao.rotina_modelos.atualizado_em is 'Firestore: updatedAt';
comment on column gestao.rotina_modelos.atualizado_por is 'Firestore: updatedBy';
alter table gestao.rotina_modelos enable row level security;

create table gestao.rotina_versoes (
  academia_id text not null,
  id text not null,
  modelo_id text,
  dia date,
  nome text,
  tarefas jsonb,
  seguidores text[],
  apagado boolean,
  salvo_em timestamptz,
  salvo_por text,
  outros jsonb not null default '{}'::jsonb,
  doc_criado_em timestamptz,
  doc_atualizado_em timestamptz,
  primary key (academia_id, id)
);
comment on table gestao.rotina_versoes is 'Firestore: stronix_rotina_versoes.';
comment on column gestao.rotina_versoes.modelo_id is 'Firestore: modelId';
comment on column gestao.rotina_versoes.dia is 'Firestore: date';
comment on column gestao.rotina_versoes.nome is 'Firestore: name';
comment on column gestao.rotina_versoes.tarefas is 'Firestore: tasks';
comment on column gestao.rotina_versoes.seguidores is 'Firestore: followerIds';
comment on column gestao.rotina_versoes.apagado is 'Firestore: deleted';
comment on column gestao.rotina_versoes.salvo_em is 'Firestore: savedAt';
comment on column gestao.rotina_versoes.salvo_por is 'Firestore: savedBy';
alter table gestao.rotina_versoes enable row level security;

create table gestao.rotina_marcas (
  academia_id text not null,
  id text not null,
  consultor_id text,
  consultor_auth_uid text,
  dia date,
  modelo_id text,
  tarefa_id text,
  tarefa_titulo text,
  tarefa_hora text,
  feita_em timestamptz,
  nota text,
  outros jsonb not null default '{}'::jsonb,
  doc_criado_em timestamptz,
  doc_atualizado_em timestamptz,
  primary key (academia_id, id)
);
comment on table gestao.rotina_marcas is 'Firestore: stronix_rotina_marcas.';
comment on column gestao.rotina_marcas.consultor_id is 'Firestore: consultantId';
comment on column gestao.rotina_marcas.consultor_auth_uid is 'Firestore: consultantAuthUid';
comment on column gestao.rotina_marcas.dia is 'Firestore: date';
comment on column gestao.rotina_marcas.modelo_id is 'Firestore: modelId';
comment on column gestao.rotina_marcas.tarefa_id is 'Firestore: taskId';
comment on column gestao.rotina_marcas.tarefa_titulo is 'Firestore: taskTitle';
comment on column gestao.rotina_marcas.tarefa_hora is 'Firestore: taskTime';
comment on column gestao.rotina_marcas.feita_em is 'Firestore: doneAt';
comment on column gestao.rotina_marcas.nota is 'Firestore: note';
alter table gestao.rotina_marcas enable row level security;
create index rotina_marcas_dia on gestao.rotina_marcas (academia_id, dia);

create table gestao.meta_dias_batidos (
  academia_id text not null,
  id text not null,
  consultor_id text,
  consultor_auth_uid text,
  consultor_nome text,
  dia date,
  batida_em timestamptz,
  volume integer,
  volume_alvo integer,
  outros jsonb not null default '{}'::jsonb,
  doc_criado_em timestamptz,
  doc_atualizado_em timestamptz,
  primary key (academia_id, id)
);
comment on table gestao.meta_dias_batidos is 'Os dias em que cada pessoa bateu a Meta diária. Firestore: stronix_daily_goal_history.';
comment on column gestao.meta_dias_batidos.consultor_id is 'Firestore: consultantId';
comment on column gestao.meta_dias_batidos.consultor_auth_uid is 'Firestore: consultantAuthUid';
comment on column gestao.meta_dias_batidos.consultor_nome is 'Firestore: consultantName';
comment on column gestao.meta_dias_batidos.dia is 'Firestore: date';
comment on column gestao.meta_dias_batidos.batida_em is 'Firestore: hitAt';
comment on column gestao.meta_dias_batidos.volume is 'Firestore: volumeCount';
comment on column gestao.meta_dias_batidos.volume_alvo is 'Firestore: volumeTarget';
alter table gestao.meta_dias_batidos enable row level security;
create index meta_dias_batidos_consultor_id_dia on gestao.meta_dias_batidos (academia_id, consultor_id, dia);

create table gestao.comissao_regras (
  academia_id text not null,
  id text not null,
  nome text,
  tipo text,
  fixo_centavos bigint,
  percentual numeric,
  tipos_venda text[],
  contratos text[],
  pessoas text[],
  meta_tipo text,
  meta_plano_id text,
  meta_nivel_id text,
  rateio text,
  percentual_base text,
  origem_plano_id text,
  atualizado_por_id text,
  atualizado_em timestamptz,
  outros jsonb not null default '{}'::jsonb,
  doc_criado_em timestamptz,
  doc_atualizado_em timestamptz,
  primary key (academia_id, id)
);
comment on table gestao.comissao_regras is 'Firestore: stronix_comissao_regras.';
comment on column gestao.comissao_regras.nome is 'Firestore: nome';
comment on column gestao.comissao_regras.tipo is 'Firestore: tipo';
comment on column gestao.comissao_regras.fixo_centavos is 'Firestore: fixoCentavos';
comment on column gestao.comissao_regras.percentual is 'Firestore: percentual';
comment on column gestao.comissao_regras.tipos_venda is 'Firestore: tiposVenda';
comment on column gestao.comissao_regras.contratos is 'Firestore: contratos';
comment on column gestao.comissao_regras.pessoas is 'Firestore: pessoas';
comment on column gestao.comissao_regras.meta_tipo is 'Firestore: metaTipo';
comment on column gestao.comissao_regras.meta_plano_id is 'Firestore: metaPlanoId';
comment on column gestao.comissao_regras.meta_nivel_id is 'Firestore: metaNivelId';
comment on column gestao.comissao_regras.rateio is 'Firestore: rateio';
comment on column gestao.comissao_regras.percentual_base is 'Firestore: percentualBase';
comment on column gestao.comissao_regras.origem_plano_id is 'Firestore: origemPlanoId';
comment on column gestao.comissao_regras.atualizado_por_id is 'Firestore: atualizadoPorId';
comment on column gestao.comissao_regras.atualizado_em is 'Firestore: atualizadoEm';
alter table gestao.comissao_regras enable row level security;

create table gestao.comissao_fechamentos (
  academia_id text not null,
  id text not null,
  mes text,
  status text,
  regras jsonb,
  config jsonb,
  reaberturas jsonb,
  fechado_em timestamptz,
  fechado_por_id text,
  fechado_por_nome text,
  outros jsonb not null default '{}'::jsonb,
  doc_criado_em timestamptz,
  doc_atualizado_em timestamptz,
  primary key (academia_id, id)
);
comment on table gestao.comissao_fechamentos is 'O mês de comissão fechado (id é o mês). Firestore: stronix_comissao_fechamentos.';
comment on column gestao.comissao_fechamentos.mes is 'Firestore: mes';
comment on column gestao.comissao_fechamentos.status is 'Firestore: status';
comment on column gestao.comissao_fechamentos.regras is 'Firestore: regras';
comment on column gestao.comissao_fechamentos.config is 'Firestore: config';
comment on column gestao.comissao_fechamentos.reaberturas is 'Firestore: reaberturas';
comment on column gestao.comissao_fechamentos.fechado_em is 'Firestore: fechadoEm';
comment on column gestao.comissao_fechamentos.fechado_por_id is 'Firestore: fechadoPorId';
comment on column gestao.comissao_fechamentos.fechado_por_nome is 'Firestore: fechadoPorNome';
alter table gestao.comissao_fechamentos enable row level security;

create table gestao.comissao_fechamento_pessoas (
  academia_id text not null,
  fechamento_mes text not null,
  id text not null,
  usuario_id text,
  auth_uid text,
  nome text,
  mes text,
  status text,
  total_centavos bigint,
  por_venda_centavos bigint,
  por_meta_centavos bigint,
  por_premio_centavos bigint,
  desconto_total_centavos bigint,
  vendas jsonb,
  metas jsonb,
  premios jsonb,
  descontos jsonb,
  fechado_em timestamptz,
  outros jsonb not null default '{}'::jsonb,
  doc_criado_em timestamptz,
  doc_atualizado_em timestamptz,
  primary key (academia_id, fechamento_mes, id)
);
comment on table gestao.comissao_fechamento_pessoas is 'A comissão congelada de cada pessoa no mês fechado (id é o usuário). Firestore: stronix_comissao_fechamentos/{mês}/pessoas.';
comment on column gestao.comissao_fechamento_pessoas.usuario_id is 'Firestore: userId';
comment on column gestao.comissao_fechamento_pessoas.auth_uid is 'Firestore: authUid';
comment on column gestao.comissao_fechamento_pessoas.nome is 'Firestore: nome';
comment on column gestao.comissao_fechamento_pessoas.mes is 'Firestore: mes';
comment on column gestao.comissao_fechamento_pessoas.status is 'Firestore: status';
comment on column gestao.comissao_fechamento_pessoas.total_centavos is 'Firestore: total';
comment on column gestao.comissao_fechamento_pessoas.por_venda_centavos is 'Firestore: porVenda';
comment on column gestao.comissao_fechamento_pessoas.por_meta_centavos is 'Firestore: porMeta';
comment on column gestao.comissao_fechamento_pessoas.por_premio_centavos is 'Firestore: porPremio';
comment on column gestao.comissao_fechamento_pessoas.desconto_total_centavos is 'Firestore: descontoTotal';
comment on column gestao.comissao_fechamento_pessoas.vendas is 'Firestore: vendas';
comment on column gestao.comissao_fechamento_pessoas.metas is 'Firestore: metas';
comment on column gestao.comissao_fechamento_pessoas.premios is 'Firestore: premios';
comment on column gestao.comissao_fechamento_pessoas.descontos is 'Firestore: descontos';
comment on column gestao.comissao_fechamento_pessoas.fechado_em is 'Firestore: fechadoEm';
alter table gestao.comissao_fechamento_pessoas enable row level security;

create table gestao.nps_pesquisas (
  academia_id text not null,
  id text not null,
  nome text,
  situacao text,
  ciclo integer,
  inicio date,
  fim date,
  perguntas jsonb,
  turmas jsonb,
  criada_em timestamptz,
  aberta_em timestamptz,
  encerrada_em timestamptz,
  atualizada_em timestamptz,
  atualizada_por text,
  outros jsonb not null default '{}'::jsonb,
  doc_criado_em timestamptz,
  doc_atualizado_em timestamptz,
  primary key (academia_id, id)
);
comment on table gestao.nps_pesquisas is 'Firestore: stronix_nps_pesquisas.';
comment on column gestao.nps_pesquisas.nome is 'Firestore: nome';
comment on column gestao.nps_pesquisas.situacao is 'Firestore: situacao';
comment on column gestao.nps_pesquisas.ciclo is 'Firestore: ciclo';
comment on column gestao.nps_pesquisas.inicio is 'Firestore: inicio';
comment on column gestao.nps_pesquisas.fim is 'Firestore: fim';
comment on column gestao.nps_pesquisas.perguntas is 'Firestore: perguntas';
comment on column gestao.nps_pesquisas.turmas is 'Firestore: turmas';
comment on column gestao.nps_pesquisas.criada_em is 'Firestore: criadaEm';
comment on column gestao.nps_pesquisas.aberta_em is 'Firestore: abertaEm';
comment on column gestao.nps_pesquisas.encerrada_em is 'Firestore: encerradaEm';
comment on column gestao.nps_pesquisas.atualizada_em is 'Firestore: atualizadaEm';
comment on column gestao.nps_pesquisas.atualizada_por is 'Firestore: atualizadaPor';
alter table gestao.nps_pesquisas enable row level security;

create table gestao.perfis (
  academia_id text not null,
  id text not null,
  nome text,
  tipo text,
  fabrica boolean,
  permissoes text[],
  alcance jsonb,
  versao integer,
  atualizado_por_id text,
  atualizado_em timestamptz,
  outros jsonb not null default '{}'::jsonb,
  doc_criado_em timestamptz,
  doc_atualizado_em timestamptz,
  primary key (academia_id, id)
);
comment on table gestao.perfis is 'Perfis de acesso. Firestore: stronix_perfis.';
comment on column gestao.perfis.nome is 'Firestore: nome';
comment on column gestao.perfis.tipo is 'Firestore: tipo';
comment on column gestao.perfis.fabrica is 'Firestore: fabrica';
comment on column gestao.perfis.permissoes is 'Firestore: permissoes';
comment on column gestao.perfis.alcance is 'Firestore: alcance';
comment on column gestao.perfis.versao is 'Firestore: versao';
comment on column gestao.perfis.atualizado_por_id is 'Firestore: atualizadoPorId';
comment on column gestao.perfis.atualizado_em is 'Firestore: atualizadoEm';
alter table gestao.perfis enable row level security;

create table gestao.nextfit_alunos (
  academia_id text not null,
  id text not null,
  nome_nextfit text,
  lead_ids text[],
  origem text,
  atualizado_em timestamptz,
  outros jsonb not null default '{}'::jsonb,
  doc_criado_em timestamptz,
  doc_atualizado_em timestamptz,
  primary key (academia_id, id)
);
comment on table gestao.nextfit_alunos is 'Firestore: stronix_nextfit_alunos.';
comment on column gestao.nextfit_alunos.nome_nextfit is 'Firestore: nomeNextFit';
comment on column gestao.nextfit_alunos.lead_ids is 'Firestore: leadIds';
comment on column gestao.nextfit_alunos.origem is 'Firestore: origem';
comment on column gestao.nextfit_alunos.atualizado_em is 'Firestore: atualizadoEm';
alter table gestao.nextfit_alunos enable row level security;

create table gestao.importacoes_nextfit (
  academia_id text not null,
  id text not null,
  importado_em timestamptz,
  importado_por text,
  importado_por_nome text,
  data_faltantes date,
  data_faltantes_anterior date,
  numeros jsonb,
  periodo_presencas jsonb,
  nao_ligados jsonb,
  avisos jsonb,
  outros jsonb not null default '{}'::jsonb,
  doc_criado_em timestamptz,
  doc_atualizado_em timestamptz,
  primary key (academia_id, id)
);
comment on table gestao.importacoes_nextfit is 'Firestore: stronix_importacoes_nextfit.';
comment on column gestao.importacoes_nextfit.importado_em is 'Firestore: importadoEm';
comment on column gestao.importacoes_nextfit.importado_por is 'Firestore: importadoPor';
comment on column gestao.importacoes_nextfit.importado_por_nome is 'Firestore: importadoPorNome';
comment on column gestao.importacoes_nextfit.data_faltantes is 'Firestore: dataFaltantes';
comment on column gestao.importacoes_nextfit.data_faltantes_anterior is 'Firestore: dataFaltantesAnterior';
comment on column gestao.importacoes_nextfit.numeros is 'Firestore: numeros';
comment on column gestao.importacoes_nextfit.periodo_presencas is 'Firestore: periodoPresencas';
comment on column gestao.importacoes_nextfit.nao_ligados is 'Firestore: naoLigados';
comment on column gestao.importacoes_nextfit.avisos is 'Firestore: avisos';
alter table gestao.importacoes_nextfit enable row level security;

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

  -- academias
  insert into gestao.academias as x (id, nome, status, plano, modulos, configuracoes, integracoes, teste_ate, criado_em, atualizado_em, outros, doc_criado_em, doc_atualizado_em)
  select d.doc_id,
         d.dados->>'displayName',
         d.dados->>'status',
         d.dados->>'plan',
         espelho.textos(d.dados->'modules'),
         nullif(d.dados->'settings', 'null'::jsonb),
         nullif(d.dados->'integrations', 'null'::jsonb),
         espelho.data(d.dados->>'trialEndsAt'),
         espelho.data(d.dados->>'createdAt'),
         espelho.data(d.dados->>'updatedAt'),
         d.dados - array['displayName', 'status', 'plan', 'modules', 'settings', 'integrations', 'trialEndsAt', 'createdAt', 'updatedAt']::text[],
         d.criado_em,
         d.atualizado_em
    from espelho.documentos d
   where d.colecao = 'tenants' and d.pai is null and d.apagado_em is null and d.doc_id = any(v_academias)
  on conflict (id) do update set
      nome = excluded.nome,
      status = excluded.status,
      plano = excluded.plano,
      modulos = excluded.modulos,
      configuracoes = excluded.configuracoes,
      integracoes = excluded.integracoes,
      teste_ate = excluded.teste_ate,
      criado_em = excluded.criado_em,
      atualizado_em = excluded.atualizado_em,
      outros = excluded.outros,
      doc_criado_em = excluded.doc_criado_em,
      doc_atualizado_em = excluded.doc_atualizado_em
    where p_tudo or x.doc_atualizado_em is distinct from excluded.doc_atualizado_em;
  get diagnostics v_g = row_count;
  delete from gestao.academias x
   where not exists (select 1 from espelho.documentos d where x.id = d.doc_id and d.colecao = 'tenants' and d.pai is null and d.apagado_em is null and d.doc_id = any(v_academias));
  get diagnostics v_a = row_count;
  v_gravados := v_gravados + v_g; v_apagados := v_apagados + v_a;
  if v_g + v_a > 0 then v_por := v_por || jsonb_build_object('academias', jsonb_build_array(v_g, v_a)); end if;

  -- usuarios
  insert into gestao.usuarios as x (academia_id, id, nome, email, papel, auth_uid, professor_id, acesso, trilha_id, nivel, nivel_desde, meta_prospeccao, criado_em, outros, doc_criado_em, doc_atualizado_em)
  select d.tenant_id,
         d.doc_id,
         d.dados->>'name',
         d.dados->>'email',
         d.dados->>'role',
         d.dados->>'authUid',
         d.dados->>'professorId',
         nullif(d.dados->'acesso', 'null'::jsonb),
         d.dados->>'trilhaId',
         d.dados->>'nivel',
         d.dados->>'nivelDesde',
         espelho.inteiro4(d.dados->>'dailyVolumeTarget'),
         espelho.data(d.dados->>'createdAt'),
         d.dados - array['name', 'email', 'role', 'authUid', 'professorId', 'acesso', 'trilhaId', 'nivel', 'nivelDesde', 'dailyVolumeTarget', 'createdAt']::text[],
         d.criado_em,
         d.atualizado_em
    from espelho.documentos d
   where d.colecao = 'stronix_users' and d.apagado_em is null and d.tenant_id = any(v_academias) and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_users/' || d.doc_id
  on conflict (academia_id, id) do update set
      nome = excluded.nome,
      email = excluded.email,
      papel = excluded.papel,
      auth_uid = excluded.auth_uid,
      professor_id = excluded.professor_id,
      acesso = excluded.acesso,
      trilha_id = excluded.trilha_id,
      nivel = excluded.nivel,
      nivel_desde = excluded.nivel_desde,
      meta_prospeccao = excluded.meta_prospeccao,
      criado_em = excluded.criado_em,
      outros = excluded.outros,
      doc_criado_em = excluded.doc_criado_em,
      doc_atualizado_em = excluded.doc_atualizado_em
    where p_tudo or x.doc_atualizado_em is distinct from excluded.doc_atualizado_em;
  get diagnostics v_g = row_count;
  delete from gestao.usuarios x
   where not exists (select 1 from espelho.documentos d where x.academia_id = d.tenant_id and x.id = d.doc_id and d.colecao = 'stronix_users' and d.apagado_em is null and d.tenant_id = any(v_academias) and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_users/' || d.doc_id);
  get diagnostics v_a = row_count;
  v_gravados := v_gravados + v_g; v_apagados := v_apagados + v_a;
  if v_g + v_a > 0 then v_por := v_por || jsonb_build_object('usuarios', jsonb_build_array(v_g, v_a)); end if;

  -- equipe
  insert into gestao.equipe as x (academia_id, id, nome, funcao, status, usuario_id, professor_id, vinculo, cpf, rg, nascimento, celular, email_pessoal, cref, endereco, movimentacoes, criado_em, atualizado_em, outros, doc_criado_em, doc_atualizado_em)
  select d.tenant_id,
         d.doc_id,
         d.dados->>'nome',
         d.dados->>'funcao',
         d.dados->>'status',
         d.dados->>'userId',
         d.dados->>'professorId',
         d.dados->>'vinculo',
         d.dados->>'cpf',
         d.dados->>'rg',
         espelho.dia(d.dados->>'nascimento'),
         d.dados->>'celular',
         d.dados->>'emailPessoal',
         d.dados->>'cref',
         nullif(d.dados->'endereco', 'null'::jsonb),
         nullif(d.dados->'movimentacoes', 'null'::jsonb),
         espelho.data(d.dados->>'createdAt'),
         espelho.data(d.dados->>'updatedAt'),
         d.dados - array['nome', 'funcao', 'status', 'userId', 'professorId', 'vinculo', 'cpf', 'rg', 'nascimento', 'celular', 'emailPessoal', 'cref', 'endereco', 'movimentacoes', 'createdAt', 'updatedAt']::text[],
         d.criado_em,
         d.atualizado_em
    from espelho.documentos d
   where d.colecao = 'stronix_equipe' and d.apagado_em is null and d.tenant_id = any(v_academias) and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_equipe/' || d.doc_id
  on conflict (academia_id, id) do update set
      nome = excluded.nome,
      funcao = excluded.funcao,
      status = excluded.status,
      usuario_id = excluded.usuario_id,
      professor_id = excluded.professor_id,
      vinculo = excluded.vinculo,
      cpf = excluded.cpf,
      rg = excluded.rg,
      nascimento = excluded.nascimento,
      celular = excluded.celular,
      email_pessoal = excluded.email_pessoal,
      cref = excluded.cref,
      endereco = excluded.endereco,
      movimentacoes = excluded.movimentacoes,
      criado_em = excluded.criado_em,
      atualizado_em = excluded.atualizado_em,
      outros = excluded.outros,
      doc_criado_em = excluded.doc_criado_em,
      doc_atualizado_em = excluded.doc_atualizado_em
    where p_tudo or x.doc_atualizado_em is distinct from excluded.doc_atualizado_em;
  get diagnostics v_g = row_count;
  delete from gestao.equipe x
   where not exists (select 1 from espelho.documentos d where x.academia_id = d.tenant_id and x.id = d.doc_id and d.colecao = 'stronix_equipe' and d.apagado_em is null and d.tenant_id = any(v_academias) and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_equipe/' || d.doc_id);
  get diagnostics v_a = row_count;
  v_gravados := v_gravados + v_g; v_apagados := v_apagados + v_a;
  if v_g + v_a > 0 then v_por := v_por || jsonb_build_object('equipe', jsonb_build_array(v_g, v_a)); end if;

  -- professores
  insert into gestao.professores as x (academia_id, id, nome, ativo, modalidade_ids, ordem, nivel, nivel_desde, trilha_id, nps_codigo, criado_em, outros, doc_criado_em, doc_atualizado_em)
  select d.tenant_id,
         d.doc_id,
         d.dados->>'nome',
         espelho.booleano(d.dados->'ativo'),
         espelho.textos(d.dados->'modalidadeIds'),
         espelho.inteiro4(d.dados->>'order'),
         d.dados->>'nivel',
         d.dados->>'nivelDesde',
         d.dados->>'trilhaId',
         d.dados->>'npsCode',
         espelho.data(d.dados->>'createdAt'),
         d.dados - array['nome', 'ativo', 'modalidadeIds', 'order', 'nivel', 'nivelDesde', 'trilhaId', 'npsCode', 'createdAt']::text[],
         d.criado_em,
         d.atualizado_em
    from espelho.documentos d
   where d.colecao = 'stronix_professores' and d.apagado_em is null and d.tenant_id = any(v_academias) and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_professores/' || d.doc_id
  on conflict (academia_id, id) do update set
      nome = excluded.nome,
      ativo = excluded.ativo,
      modalidade_ids = excluded.modalidade_ids,
      ordem = excluded.ordem,
      nivel = excluded.nivel,
      nivel_desde = excluded.nivel_desde,
      trilha_id = excluded.trilha_id,
      nps_codigo = excluded.nps_codigo,
      criado_em = excluded.criado_em,
      outros = excluded.outros,
      doc_criado_em = excluded.doc_criado_em,
      doc_atualizado_em = excluded.doc_atualizado_em
    where p_tudo or x.doc_atualizado_em is distinct from excluded.doc_atualizado_em;
  get diagnostics v_g = row_count;
  delete from gestao.professores x
   where not exists (select 1 from espelho.documentos d where x.academia_id = d.tenant_id and x.id = d.doc_id and d.colecao = 'stronix_professores' and d.apagado_em is null and d.tenant_id = any(v_academias) and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_professores/' || d.doc_id);
  get diagnostics v_a = row_count;
  v_gravados := v_gravados + v_g; v_apagados := v_apagados + v_a;
  if v_g + v_a > 0 then v_por := v_por || jsonb_build_object('professores', jsonb_build_array(v_g, v_a)); end if;

  -- funis
  insert into gestao.funis as x (academia_id, id, nome, ordem, padrao, tipo_sistema, criado_em, outros, doc_criado_em, doc_atualizado_em)
  select d.tenant_id,
         d.doc_id,
         d.dados->>'name',
         espelho.inteiro4(d.dados->>'order'),
         espelho.booleano(d.dados->'isDefault'),
         d.dados->>'systemKind',
         espelho.data(d.dados->>'createdAt'),
         d.dados - array['name', 'order', 'isDefault', 'systemKind', 'createdAt']::text[],
         d.criado_em,
         d.atualizado_em
    from espelho.documentos d
   where d.colecao = 'stronix_funnels' and d.apagado_em is null and d.tenant_id = any(v_academias) and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_funnels/' || d.doc_id
  on conflict (academia_id, id) do update set
      nome = excluded.nome,
      ordem = excluded.ordem,
      padrao = excluded.padrao,
      tipo_sistema = excluded.tipo_sistema,
      criado_em = excluded.criado_em,
      outros = excluded.outros,
      doc_criado_em = excluded.doc_criado_em,
      doc_atualizado_em = excluded.doc_atualizado_em
    where p_tudo or x.doc_atualizado_em is distinct from excluded.doc_atualizado_em;
  get diagnostics v_g = row_count;
  delete from gestao.funis x
   where not exists (select 1 from espelho.documentos d where x.academia_id = d.tenant_id and x.id = d.doc_id and d.colecao = 'stronix_funnels' and d.apagado_em is null and d.tenant_id = any(v_academias) and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_funnels/' || d.doc_id);
  get diagnostics v_a = row_count;
  v_gravados := v_gravados + v_g; v_apagados := v_apagados + v_a;
  if v_g + v_a > 0 then v_por := v_por || jsonb_build_object('funis', jsonb_build_array(v_g, v_a)); end if;

  -- etapas
  insert into gestao.etapas as x (academia_id, id, funil_id, nome, ordem, cor, do_sistema, de_entrada, outros, doc_criado_em, doc_atualizado_em)
  select d.tenant_id,
         d.doc_id,
         d.dados->>'funnelId',
         d.dados->>'name',
         espelho.inteiro4(d.dados->>'order'),
         d.dados->>'color',
         espelho.booleano(d.dados->'isSystem'),
         espelho.booleano(d.dados->'isEntry'),
         d.dados - array['funnelId', 'name', 'order', 'color', 'isSystem', 'isEntry']::text[],
         d.criado_em,
         d.atualizado_em
    from espelho.documentos d
   where d.colecao = 'stronix_statuses' and d.apagado_em is null and d.tenant_id = any(v_academias) and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_statuses/' || d.doc_id
  on conflict (academia_id, id) do update set
      funil_id = excluded.funil_id,
      nome = excluded.nome,
      ordem = excluded.ordem,
      cor = excluded.cor,
      do_sistema = excluded.do_sistema,
      de_entrada = excluded.de_entrada,
      outros = excluded.outros,
      doc_criado_em = excluded.doc_criado_em,
      doc_atualizado_em = excluded.doc_atualizado_em
    where p_tudo or x.doc_atualizado_em is distinct from excluded.doc_atualizado_em;
  get diagnostics v_g = row_count;
  delete from gestao.etapas x
   where not exists (select 1 from espelho.documentos d where x.academia_id = d.tenant_id and x.id = d.doc_id and d.colecao = 'stronix_statuses' and d.apagado_em is null and d.tenant_id = any(v_academias) and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_statuses/' || d.doc_id);
  get diagnostics v_a = row_count;
  v_gravados := v_gravados + v_g; v_apagados := v_apagados + v_a;
  if v_g + v_a > 0 then v_por := v_por || jsonb_build_object('etapas', jsonb_build_array(v_g, v_a)); end if;

  -- origens
  insert into gestao.origens as x (academia_id, id, nome, canal, criado_em, outros, doc_criado_em, doc_atualizado_em)
  select d.tenant_id,
         d.doc_id,
         d.dados->>'name',
         d.dados->>'channel',
         espelho.data(d.dados->>'createdAt'),
         d.dados - array['name', 'channel', 'createdAt']::text[],
         d.criado_em,
         d.atualizado_em
    from espelho.documentos d
   where d.colecao = 'stronix_sources' and d.apagado_em is null and d.tenant_id = any(v_academias) and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_sources/' || d.doc_id
  on conflict (academia_id, id) do update set
      nome = excluded.nome,
      canal = excluded.canal,
      criado_em = excluded.criado_em,
      outros = excluded.outros,
      doc_criado_em = excluded.doc_criado_em,
      doc_atualizado_em = excluded.doc_atualizado_em
    where p_tudo or x.doc_atualizado_em is distinct from excluded.doc_atualizado_em;
  get diagnostics v_g = row_count;
  delete from gestao.origens x
   where not exists (select 1 from espelho.documentos d where x.academia_id = d.tenant_id and x.id = d.doc_id and d.colecao = 'stronix_sources' and d.apagado_em is null and d.tenant_id = any(v_academias) and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_sources/' || d.doc_id);
  get diagnostics v_a = row_count;
  v_gravados := v_gravados + v_g; v_apagados := v_apagados + v_a;
  if v_g + v_a > 0 then v_por := v_por || jsonb_build_object('origens', jsonb_build_array(v_g, v_a)); end if;

  -- motivos_perda
  insert into gestao.motivos_perda as x (academia_id, id, nome, nota, criado_em, outros, doc_criado_em, doc_atualizado_em)
  select d.tenant_id,
         d.doc_id,
         d.dados->>'name',
         d.dados->>'note',
         espelho.data(d.dados->>'createdAt'),
         d.dados - array['name', 'note', 'createdAt']::text[],
         d.criado_em,
         d.atualizado_em
    from espelho.documentos d
   where d.colecao = 'stronix_loss_reasons' and d.apagado_em is null and d.tenant_id = any(v_academias) and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_loss_reasons/' || d.doc_id
  on conflict (academia_id, id) do update set
      nome = excluded.nome,
      nota = excluded.nota,
      criado_em = excluded.criado_em,
      outros = excluded.outros,
      doc_criado_em = excluded.doc_criado_em,
      doc_atualizado_em = excluded.doc_atualizado_em
    where p_tudo or x.doc_atualizado_em is distinct from excluded.doc_atualizado_em;
  get diagnostics v_g = row_count;
  delete from gestao.motivos_perda x
   where not exists (select 1 from espelho.documentos d where x.academia_id = d.tenant_id and x.id = d.doc_id and d.colecao = 'stronix_loss_reasons' and d.apagado_em is null and d.tenant_id = any(v_academias) and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_loss_reasons/' || d.doc_id);
  get diagnostics v_a = row_count;
  v_gravados := v_gravados + v_g; v_apagados := v_apagados + v_a;
  if v_g + v_a > 0 then v_por := v_por || jsonb_build_object('motivos_perda', jsonb_build_array(v_g, v_a)); end if;

  -- modalidades
  insert into gestao.modalidades as x (academia_id, id, nome, cor, ordem, criado_em, outros, doc_criado_em, doc_atualizado_em)
  select d.tenant_id,
         d.doc_id,
         d.dados->>'name',
         d.dados->>'color',
         espelho.inteiro4(d.dados->>'order'),
         espelho.data(d.dados->>'createdAt'),
         d.dados - array['name', 'color', 'order', 'createdAt']::text[],
         d.criado_em,
         d.atualizado_em
    from espelho.documentos d
   where d.colecao = 'stronix_modalities' and d.apagado_em is null and d.tenant_id = any(v_academias) and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_modalities/' || d.doc_id
  on conflict (academia_id, id) do update set
      nome = excluded.nome,
      cor = excluded.cor,
      ordem = excluded.ordem,
      criado_em = excluded.criado_em,
      outros = excluded.outros,
      doc_criado_em = excluded.doc_criado_em,
      doc_atualizado_em = excluded.doc_atualizado_em
    where p_tudo or x.doc_atualizado_em is distinct from excluded.doc_atualizado_em;
  get diagnostics v_g = row_count;
  delete from gestao.modalidades x
   where not exists (select 1 from espelho.documentos d where x.academia_id = d.tenant_id and x.id = d.doc_id and d.colecao = 'stronix_modalities' and d.apagado_em is null and d.tenant_id = any(v_academias) and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_modalities/' || d.doc_id);
  get diagnostics v_a = row_count;
  v_gravados := v_gravados + v_g; v_apagados := v_apagados + v_a;
  if v_g + v_a > 0 then v_por := v_por || jsonb_build_object('modalidades', jsonb_build_array(v_g, v_a)); end if;

  -- unidades
  insert into gestao.unidades as x (academia_id, id, nome, endereco, ordem, criado_em, outros, doc_criado_em, doc_atualizado_em)
  select d.tenant_id,
         d.doc_id,
         d.dados->>'name',
         d.dados->>'address',
         espelho.inteiro4(d.dados->>'order'),
         espelho.data(d.dados->>'createdAt'),
         d.dados - array['name', 'address', 'order', 'createdAt']::text[],
         d.criado_em,
         d.atualizado_em
    from espelho.documentos d
   where d.colecao = 'stronix_units' and d.apagado_em is null and d.tenant_id = any(v_academias) and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_units/' || d.doc_id
  on conflict (academia_id, id) do update set
      nome = excluded.nome,
      endereco = excluded.endereco,
      ordem = excluded.ordem,
      criado_em = excluded.criado_em,
      outros = excluded.outros,
      doc_criado_em = excluded.doc_criado_em,
      doc_atualizado_em = excluded.doc_atualizado_em
    where p_tudo or x.doc_atualizado_em is distinct from excluded.doc_atualizado_em;
  get diagnostics v_g = row_count;
  delete from gestao.unidades x
   where not exists (select 1 from espelho.documentos d where x.academia_id = d.tenant_id and x.id = d.doc_id and d.colecao = 'stronix_units' and d.apagado_em is null and d.tenant_id = any(v_academias) and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_units/' || d.doc_id);
  get diagnostics v_a = row_count;
  v_gravados := v_gravados + v_g; v_apagados := v_apagados + v_a;
  if v_g + v_a > 0 then v_por := v_por || jsonb_build_object('unidades', jsonb_build_array(v_g, v_a)); end if;

  -- dores
  insert into gestao.dores as x (academia_id, id, nome, descricao, ordem, criado_em, outros, doc_criado_em, doc_atualizado_em)
  select d.tenant_id,
         d.doc_id,
         d.dados->>'name',
         d.dados->>'description',
         espelho.inteiro4(d.dados->>'order'),
         espelho.data(d.dados->>'createdAt'),
         d.dados - array['name', 'description', 'order', 'createdAt']::text[],
         d.criado_em,
         d.atualizado_em
    from espelho.documentos d
   where d.colecao = 'stronix_dores' and d.apagado_em is null and d.tenant_id = any(v_academias) and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_dores/' || d.doc_id
  on conflict (academia_id, id) do update set
      nome = excluded.nome,
      descricao = excluded.descricao,
      ordem = excluded.ordem,
      criado_em = excluded.criado_em,
      outros = excluded.outros,
      doc_criado_em = excluded.doc_criado_em,
      doc_atualizado_em = excluded.doc_atualizado_em
    where p_tudo or x.doc_atualizado_em is distinct from excluded.doc_atualizado_em;
  get diagnostics v_g = row_count;
  delete from gestao.dores x
   where not exists (select 1 from espelho.documentos d where x.academia_id = d.tenant_id and x.id = d.doc_id and d.colecao = 'stronix_dores' and d.apagado_em is null and d.tenant_id = any(v_academias) and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_dores/' || d.doc_id);
  get diagnostics v_a = row_count;
  v_gravados := v_gravados + v_g; v_apagados := v_apagados + v_a;
  if v_g + v_a > 0 then v_por := v_por || jsonb_build_object('dores', jsonb_build_array(v_g, v_a)); end if;

  -- etiquetas
  insert into gestao.etiquetas as x (academia_id, id, nome, cor, descricao, criado_em, outros, doc_criado_em, doc_atualizado_em)
  select d.tenant_id,
         d.doc_id,
         d.dados->>'name',
         d.dados->>'color',
         d.dados->>'description',
         espelho.data(d.dados->>'createdAt'),
         d.dados - array['name', 'color', 'description', 'createdAt']::text[],
         d.criado_em,
         d.atualizado_em
    from espelho.documentos d
   where d.colecao = 'stronix_tags' and d.apagado_em is null and d.tenant_id = any(v_academias) and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_tags/' || d.doc_id
  on conflict (academia_id, id) do update set
      nome = excluded.nome,
      cor = excluded.cor,
      descricao = excluded.descricao,
      criado_em = excluded.criado_em,
      outros = excluded.outros,
      doc_criado_em = excluded.doc_criado_em,
      doc_atualizado_em = excluded.doc_atualizado_em
    where p_tudo or x.doc_atualizado_em is distinct from excluded.doc_atualizado_em;
  get diagnostics v_g = row_count;
  delete from gestao.etiquetas x
   where not exists (select 1 from espelho.documentos d where x.academia_id = d.tenant_id and x.id = d.doc_id and d.colecao = 'stronix_tags' and d.apagado_em is null and d.tenant_id = any(v_academias) and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_tags/' || d.doc_id);
  get diagnostics v_a = row_count;
  v_gravados := v_gravados + v_g; v_apagados := v_apagados + v_a;
  if v_g + v_a > 0 then v_por := v_por || jsonb_build_object('etiquetas', jsonb_build_array(v_g, v_a)); end if;

  -- planos
  insert into gestao.planos as x (academia_id, id, nome, ativo, meses, valor_centavos, ordem, tipo, modalidade_id, modalidade_ids, parcelas_cartao, gera_comissao, percentual_meta, adicionais_aceitos, trancamento, agenda, criado_em, outros, doc_criado_em, doc_atualizado_em)
  select d.tenant_id,
         d.doc_id,
         d.dados->>'name',
         espelho.booleano(d.dados->'active'),
         espelho.numero(d.dados->>'durationMonths'),
         round(espelho.numero(d.dados->>'value') * 100)::bigint,
         espelho.inteiro4(d.dados->>'order'),
         d.dados->>'tipo',
         d.dados->>'modalityId',
         espelho.textos(d.dados->'modalityIds'),
         espelho.inteiro4(d.dados->>'parcelasCartao'),
         espelho.booleano(d.dados->'geraComissao'),
         espelho.numero(d.dados->>'percentualMeta'),
         espelho.textos(d.dados->'adicionaisAceitos'),
         nullif(d.dados->'trancamento', 'null'::jsonb),
         nullif(d.dados->'agenda', 'null'::jsonb),
         espelho.data(d.dados->>'createdAt'),
         d.dados - array['name', 'active', 'durationMonths', 'value', 'order', 'tipo', 'modalityId', 'modalityIds', 'parcelasCartao', 'geraComissao', 'percentualMeta', 'adicionaisAceitos', 'trancamento', 'agenda', 'createdAt']::text[],
         d.criado_em,
         d.atualizado_em
    from espelho.documentos d
   where d.colecao = 'stronix_planos' and d.apagado_em is null and d.tenant_id = any(v_academias) and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_planos/' || d.doc_id
  on conflict (academia_id, id) do update set
      nome = excluded.nome,
      ativo = excluded.ativo,
      meses = excluded.meses,
      valor_centavos = excluded.valor_centavos,
      ordem = excluded.ordem,
      tipo = excluded.tipo,
      modalidade_id = excluded.modalidade_id,
      modalidade_ids = excluded.modalidade_ids,
      parcelas_cartao = excluded.parcelas_cartao,
      gera_comissao = excluded.gera_comissao,
      percentual_meta = excluded.percentual_meta,
      adicionais_aceitos = excluded.adicionais_aceitos,
      trancamento = excluded.trancamento,
      agenda = excluded.agenda,
      criado_em = excluded.criado_em,
      outros = excluded.outros,
      doc_criado_em = excluded.doc_criado_em,
      doc_atualizado_em = excluded.doc_atualizado_em
    where p_tudo or x.doc_atualizado_em is distinct from excluded.doc_atualizado_em;
  get diagnostics v_g = row_count;
  delete from gestao.planos x
   where not exists (select 1 from espelho.documentos d where x.academia_id = d.tenant_id and x.id = d.doc_id and d.colecao = 'stronix_planos' and d.apagado_em is null and d.tenant_id = any(v_academias) and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_planos/' || d.doc_id);
  get diagnostics v_a = row_count;
  v_gravados := v_gravados + v_g; v_apagados := v_apagados + v_a;
  if v_g + v_a > 0 then v_por := v_por || jsonb_build_object('planos', jsonb_build_array(v_g, v_a)); end if;

  -- leads
  insert into gestao.leads as x (academia_id, id, nome, whatsapp, email, cpf, rg, sexo, nascimento, aniversario, funil_id, etapa, etapa_desde, origem, dor, modalidade, etiquetas, observacao, balde, ciclo, consultor_id, consultor_nome, consultor_auth_uid, professor_id, professor_nome, convertido, convertido_em, cliente_desde, perdido_em, motivo_perda, criado_em, ultima_interacao_em, interacoes, proximo_contato, proximo_contato_tipo, agendamento_tipo, agendamento_em, agendamento_desfecho, contrato_atual_id, contrato_atual_status, contrato_atual_inicio, contrato_atual_fim, contrato_atual_valor_centavos, plano_atual_nome, menor, responsavel, endereco, presenca, risco, indicado_por_id, indicado_por_nome, indicado_em, foto_url, zap_chave, cpf_digitos, whatsapp_digitos, teste, lote_importacao, outros, doc_criado_em, doc_atualizado_em)
  select d.tenant_id,
         d.doc_id,
         d.dados->>'name',
         d.dados->>'whatsapp',
         d.dados->>'email',
         d.dados->>'cpf',
         d.dados->>'rg',
         d.dados->>'sexo',
         espelho.dia(d.dados->>'birthDate'),
         d.dados->>'birthMonthDay',
         d.dados->>'funnelId',
         d.dados->>'status',
         espelho.data(d.dados->>'statusEnteredAt'),
         d.dados->>'source',
         d.dados->>'dor',
         d.dados->>'modalidade',
         espelho.textos(d.dados->'tags'),
         d.dados->>'observation',
         d.dados->>'lifecycleBucket',
         d.dados->>'lifecycleStage',
         d.dados->>'consultantId',
         d.dados->>'consultantName',
         d.dados->>'consultantAuthUid',
         d.dados->>'professorId',
         d.dados->>'professorName',
         espelho.booleano(d.dados->'isConverted'),
         espelho.data(d.dados->>'convertedAt'),
         espelho.data(d.dados->>'clienteSince'),
         espelho.data(d.dados->>'lostAt'),
         d.dados->>'lossReason',
         espelho.data(d.dados->>'createdAt'),
         espelho.data(d.dados->>'lastInteractionAt'),
         espelho.inteiro4(d.dados->>'interactionsCount'),
         espelho.data(d.dados->>'nextFollowUp'),
         d.dados->>'nextFollowUpType',
         d.dados->>'appointmentType',
         espelho.data(d.dados->>'appointmentScheduledFor'),
         d.dados->>'appointmentOutcome',
         d.dados->>'currentContractId',
         d.dados->>'currentContractStatus',
         espelho.data(d.dados->>'currentContractStartsAt'),
         espelho.data(d.dados->>'currentContractEndsAt'),
         round(espelho.numero(d.dados->>'currentContractValue') * 100)::bigint,
         d.dados->>'currentPlanName',
         espelho.booleano(d.dados->'isMinor'),
         nullif(d.dados->'guardian', 'null'::jsonb),
         nullif(d.dados->'address', 'null'::jsonb),
         nullif(d.dados->'presenca', 'null'::jsonb),
         nullif(d.dados->'risco', 'null'::jsonb),
         d.dados->>'referredById',
         d.dados->>'referredByName',
         espelho.data(d.dados->>'referredAt'),
         d.dados->>'photoUrl',
         d.dados->>'zapMatchKey',
         d.dados->>'cpfDigits',
         d.dados->>'whatsappDigits',
         espelho.booleano(d.dados->'teste'),
         d.dados->>'importBatchId',
         d.dados - array['name', 'whatsapp', 'email', 'cpf', 'rg', 'sexo', 'birthDate', 'birthMonthDay', 'funnelId', 'status', 'statusEnteredAt', 'source', 'dor', 'modalidade', 'tags', 'observation', 'lifecycleBucket', 'lifecycleStage', 'consultantId', 'consultantName', 'consultantAuthUid', 'professorId', 'professorName', 'isConverted', 'convertedAt', 'clienteSince', 'lostAt', 'lossReason', 'createdAt', 'lastInteractionAt', 'interactionsCount', 'nextFollowUp', 'nextFollowUpType', 'appointmentType', 'appointmentScheduledFor', 'appointmentOutcome', 'currentContractId', 'currentContractStatus', 'currentContractStartsAt', 'currentContractEndsAt', 'currentContractValue', 'currentPlanName', 'isMinor', 'guardian', 'address', 'presenca', 'risco', 'referredById', 'referredByName', 'referredAt', 'photoUrl', 'zapMatchKey', 'cpfDigits', 'whatsappDigits', 'teste', 'importBatchId']::text[],
         d.criado_em,
         d.atualizado_em
    from espelho.documentos d
   where d.colecao = 'stronix_leads' and d.apagado_em is null and d.tenant_id = any(v_academias) and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_leads/' || d.doc_id
  on conflict (academia_id, id) do update set
      nome = excluded.nome,
      whatsapp = excluded.whatsapp,
      email = excluded.email,
      cpf = excluded.cpf,
      rg = excluded.rg,
      sexo = excluded.sexo,
      nascimento = excluded.nascimento,
      aniversario = excluded.aniversario,
      funil_id = excluded.funil_id,
      etapa = excluded.etapa,
      etapa_desde = excluded.etapa_desde,
      origem = excluded.origem,
      dor = excluded.dor,
      modalidade = excluded.modalidade,
      etiquetas = excluded.etiquetas,
      observacao = excluded.observacao,
      balde = excluded.balde,
      ciclo = excluded.ciclo,
      consultor_id = excluded.consultor_id,
      consultor_nome = excluded.consultor_nome,
      consultor_auth_uid = excluded.consultor_auth_uid,
      professor_id = excluded.professor_id,
      professor_nome = excluded.professor_nome,
      convertido = excluded.convertido,
      convertido_em = excluded.convertido_em,
      cliente_desde = excluded.cliente_desde,
      perdido_em = excluded.perdido_em,
      motivo_perda = excluded.motivo_perda,
      criado_em = excluded.criado_em,
      ultima_interacao_em = excluded.ultima_interacao_em,
      interacoes = excluded.interacoes,
      proximo_contato = excluded.proximo_contato,
      proximo_contato_tipo = excluded.proximo_contato_tipo,
      agendamento_tipo = excluded.agendamento_tipo,
      agendamento_em = excluded.agendamento_em,
      agendamento_desfecho = excluded.agendamento_desfecho,
      contrato_atual_id = excluded.contrato_atual_id,
      contrato_atual_status = excluded.contrato_atual_status,
      contrato_atual_inicio = excluded.contrato_atual_inicio,
      contrato_atual_fim = excluded.contrato_atual_fim,
      contrato_atual_valor_centavos = excluded.contrato_atual_valor_centavos,
      plano_atual_nome = excluded.plano_atual_nome,
      menor = excluded.menor,
      responsavel = excluded.responsavel,
      endereco = excluded.endereco,
      presenca = excluded.presenca,
      risco = excluded.risco,
      indicado_por_id = excluded.indicado_por_id,
      indicado_por_nome = excluded.indicado_por_nome,
      indicado_em = excluded.indicado_em,
      foto_url = excluded.foto_url,
      zap_chave = excluded.zap_chave,
      cpf_digitos = excluded.cpf_digitos,
      whatsapp_digitos = excluded.whatsapp_digitos,
      teste = excluded.teste,
      lote_importacao = excluded.lote_importacao,
      outros = excluded.outros,
      doc_criado_em = excluded.doc_criado_em,
      doc_atualizado_em = excluded.doc_atualizado_em
    where p_tudo or x.doc_atualizado_em is distinct from excluded.doc_atualizado_em;
  get diagnostics v_g = row_count;
  delete from gestao.leads x
   where not exists (select 1 from espelho.documentos d where x.academia_id = d.tenant_id and x.id = d.doc_id and d.colecao = 'stronix_leads' and d.apagado_em is null and d.tenant_id = any(v_academias) and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_leads/' || d.doc_id);
  get diagnostics v_a = row_count;
  v_gravados := v_gravados + v_g; v_apagados := v_apagados + v_a;
  if v_g + v_a > 0 then v_por := v_por || jsonb_build_object('leads', jsonb_build_array(v_g, v_a)); end if;

  -- interacoes
  insert into gestao.interacoes as x (academia_id, id, lead_id, tipo, texto, criado_em, autor_id, autor_auth_uid, autor_nome, dono_lead_id, dono_lead_auth_uid, volume, categoria_meta, dono_meta_id, de_etapa, para_etapa, funil_id, de_funil_id, desfecho, via, reagendado_para, ordem_no_lote, lote_importacao, outros, doc_criado_em, doc_atualizado_em)
  select d.tenant_id,
         d.doc_id,
         d.dados->>'leadId',
         d.dados->>'type',
         d.dados->>'text',
         espelho.data(d.dados->>'createdAt'),
         d.dados->>'actorId',
         d.dados->>'actorAuthUid',
         d.dados->>'consultantName',
         d.dados->>'leadConsultantId',
         d.dados->>'leadConsultantAuthUid',
         d.dados->>'volumeKind',
         d.dados->>'dailyGoalCategory',
         d.dados->>'goalOwnerId',
         d.dados->>'fromStatus',
         d.dados->>'toStatus',
         d.dados->>'funnelId',
         d.dados->>'fromFunnelId',
         d.dados->>'appointmentOutcome',
         d.dados->>'via',
         espelho.data(d.dados->>'rescheduledFor'),
         espelho.inteiro4(d.dados->>'batchSeq'),
         d.dados->>'importBatchId',
         d.dados - array['leadId', 'type', 'text', 'createdAt', 'actorId', 'actorAuthUid', 'consultantName', 'leadConsultantId', 'leadConsultantAuthUid', 'volumeKind', 'dailyGoalCategory', 'goalOwnerId', 'fromStatus', 'toStatus', 'funnelId', 'fromFunnelId', 'appointmentOutcome', 'via', 'rescheduledFor', 'batchSeq', 'importBatchId']::text[],
         d.criado_em,
         d.atualizado_em
    from espelho.documentos d
   where d.colecao = 'stronix_interactions' and d.apagado_em is null and d.tenant_id = any(v_academias) and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_interactions/' || d.doc_id
  on conflict (academia_id, id) do update set
      lead_id = excluded.lead_id,
      tipo = excluded.tipo,
      texto = excluded.texto,
      criado_em = excluded.criado_em,
      autor_id = excluded.autor_id,
      autor_auth_uid = excluded.autor_auth_uid,
      autor_nome = excluded.autor_nome,
      dono_lead_id = excluded.dono_lead_id,
      dono_lead_auth_uid = excluded.dono_lead_auth_uid,
      volume = excluded.volume,
      categoria_meta = excluded.categoria_meta,
      dono_meta_id = excluded.dono_meta_id,
      de_etapa = excluded.de_etapa,
      para_etapa = excluded.para_etapa,
      funil_id = excluded.funil_id,
      de_funil_id = excluded.de_funil_id,
      desfecho = excluded.desfecho,
      via = excluded.via,
      reagendado_para = excluded.reagendado_para,
      ordem_no_lote = excluded.ordem_no_lote,
      lote_importacao = excluded.lote_importacao,
      outros = excluded.outros,
      doc_criado_em = excluded.doc_criado_em,
      doc_atualizado_em = excluded.doc_atualizado_em
    where p_tudo or x.doc_atualizado_em is distinct from excluded.doc_atualizado_em;
  get diagnostics v_g = row_count;
  delete from gestao.interacoes x
   where not exists (select 1 from espelho.documentos d where x.academia_id = d.tenant_id and x.id = d.doc_id and d.colecao = 'stronix_interactions' and d.apagado_em is null and d.tenant_id = any(v_academias) and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_interactions/' || d.doc_id);
  get diagnostics v_a = row_count;
  v_gravados := v_gravados + v_g; v_apagados := v_apagados + v_a;
  if v_g + v_a > 0 then v_por := v_por || jsonb_build_object('interacoes', jsonb_build_array(v_g, v_a)); end if;

  -- contratos
  insert into gestao.contratos as x (academia_id, id, lead_id, lead_nome, plano_id, plano_nome, valor_centavos, valor_tabela_centavos, meses, status, vendido_em, inicio, fim, fim_original, cancelado_em, motivo_cancelamento, nota_cancelamento, trancado_em, motivo_trancamento, dias_trancado, reativado_em, renova_id, encurtado_por_id, emendado, fechado_no_upgrade, desconto_modo, desconto_centavos, desconto_motivo, consultor_id, consultor_nome, consultor_auth_uid, comissao_regra, trancamento_regra, parcelas_regra, agenda_regra, adicionais, responsavel_trocado, teste, lote_importacao, atualizado_em, outros, doc_criado_em, doc_atualizado_em)
  select d.tenant_id,
         d.doc_id,
         d.dados->>'leadId',
         d.dados->>'leadName',
         d.dados->>'planId',
         d.dados->>'planName',
         round(espelho.numero(d.dados->>'value') * 100)::bigint,
         round(espelho.numero(d.dados->>'listValue') * 100)::bigint,
         espelho.numero(d.dados->>'durationMonths'),
         d.dados->>'status',
         espelho.data(d.dados->>'createdAt'),
         espelho.data(d.dados->>'startsAt'),
         espelho.data(d.dados->>'endsAt'),
         espelho.data(d.dados->>'originalEndsAt'),
         espelho.data(d.dados->>'cancelledAt'),
         d.dados->>'cancelReason',
         d.dados->>'cancelNote',
         espelho.data(d.dados->>'pausedAt'),
         d.dados->>'pauseReason',
         espelho.inteiro4(d.dados->>'pausedDaysTotal'),
         espelho.data(d.dados->>'resumedAt'),
         d.dados->>'renewedFromId',
         d.dados->>'shortenedById',
         espelho.booleano(d.dados->'seamless'),
         espelho.booleano(d.dados->'closedFromUpgrade'),
         d.dados->>'discountMode',
         round(espelho.numero(d.dados->>'discountValue') * 100)::bigint,
         d.dados->>'discountReason',
         d.dados->>'consultantId',
         d.dados->>'consultantName',
         d.dados->>'consultantAuthUid',
         nullif(d.dados->'comissaoRegra', 'null'::jsonb),
         nullif(d.dados->'trancamentoRegra', 'null'::jsonb),
         espelho.inteiro4(d.dados->>'parcelasRegra'),
         nullif(d.dados->'agendaRegra', 'null'::jsonb),
         nullif(d.dados->'adicionais', 'null'::jsonb),
         nullif(d.dados->'responsavelTrocado', 'null'::jsonb),
         espelho.booleano(d.dados->'teste'),
         d.dados->>'importBatchId',
         espelho.data(d.dados->>'updatedAt'),
         d.dados - array['leadId', 'leadName', 'planId', 'planName', 'value', 'listValue', 'durationMonths', 'status', 'createdAt', 'startsAt', 'endsAt', 'originalEndsAt', 'cancelledAt', 'cancelReason', 'cancelNote', 'pausedAt', 'pauseReason', 'pausedDaysTotal', 'resumedAt', 'renewedFromId', 'shortenedById', 'seamless', 'closedFromUpgrade', 'discountMode', 'discountValue', 'discountReason', 'consultantId', 'consultantName', 'consultantAuthUid', 'comissaoRegra', 'trancamentoRegra', 'parcelasRegra', 'agendaRegra', 'adicionais', 'responsavelTrocado', 'teste', 'importBatchId', 'updatedAt']::text[],
         d.criado_em,
         d.atualizado_em
    from espelho.documentos d
   where d.colecao = 'stronix_contratos' and d.apagado_em is null and d.tenant_id = any(v_academias) and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_contratos/' || d.doc_id
  on conflict (academia_id, id) do update set
      lead_id = excluded.lead_id,
      lead_nome = excluded.lead_nome,
      plano_id = excluded.plano_id,
      plano_nome = excluded.plano_nome,
      valor_centavos = excluded.valor_centavos,
      valor_tabela_centavos = excluded.valor_tabela_centavos,
      meses = excluded.meses,
      status = excluded.status,
      vendido_em = excluded.vendido_em,
      inicio = excluded.inicio,
      fim = excluded.fim,
      fim_original = excluded.fim_original,
      cancelado_em = excluded.cancelado_em,
      motivo_cancelamento = excluded.motivo_cancelamento,
      nota_cancelamento = excluded.nota_cancelamento,
      trancado_em = excluded.trancado_em,
      motivo_trancamento = excluded.motivo_trancamento,
      dias_trancado = excluded.dias_trancado,
      reativado_em = excluded.reativado_em,
      renova_id = excluded.renova_id,
      encurtado_por_id = excluded.encurtado_por_id,
      emendado = excluded.emendado,
      fechado_no_upgrade = excluded.fechado_no_upgrade,
      desconto_modo = excluded.desconto_modo,
      desconto_centavos = excluded.desconto_centavos,
      desconto_motivo = excluded.desconto_motivo,
      consultor_id = excluded.consultor_id,
      consultor_nome = excluded.consultor_nome,
      consultor_auth_uid = excluded.consultor_auth_uid,
      comissao_regra = excluded.comissao_regra,
      trancamento_regra = excluded.trancamento_regra,
      parcelas_regra = excluded.parcelas_regra,
      agenda_regra = excluded.agenda_regra,
      adicionais = excluded.adicionais,
      responsavel_trocado = excluded.responsavel_trocado,
      teste = excluded.teste,
      lote_importacao = excluded.lote_importacao,
      atualizado_em = excluded.atualizado_em,
      outros = excluded.outros,
      doc_criado_em = excluded.doc_criado_em,
      doc_atualizado_em = excluded.doc_atualizado_em
    where p_tudo or x.doc_atualizado_em is distinct from excluded.doc_atualizado_em;
  get diagnostics v_g = row_count;
  delete from gestao.contratos x
   where not exists (select 1 from espelho.documentos d where x.academia_id = d.tenant_id and x.id = d.doc_id and d.colecao = 'stronix_contratos' and d.apagado_em is null and d.tenant_id = any(v_academias) and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_contratos/' || d.doc_id);
  get diagnostics v_a = row_count;
  v_gravados := v_gravados + v_g; v_apagados := v_apagados + v_a;
  if v_g + v_a > 0 then v_por := v_por || jsonb_build_object('contratos', jsonb_build_array(v_g, v_a)); end if;

  -- titulos
  insert into gestao.titulos as x (academia_id, id, lead_id, contrato_id, rotulo, ordem, valor_centavos, vencimento, status, origem, descricao, restante_de, restante_id, dono_auth_uid, criado_por_id, criado_por_nome, criado_em, recebimento, cancelamento, estornos, estornado_meses, trocas_vencimento, renegociacao_id, renegociado_de, renegociado_para, outros, doc_criado_em, doc_atualizado_em)
  select d.tenant_id,
         d.doc_id,
         d.dados->>'leadId',
         d.dados->>'contratoId',
         d.dados->>'rotulo',
         espelho.inteiro4(d.dados->>'ordem'),
         espelho.inteiro(d.dados->>'valorCentavos'),
         espelho.dia(d.dados->>'vencimento'),
         d.dados->>'status',
         d.dados->>'origem',
         d.dados->>'descricao',
         d.dados->>'restanteDe',
         d.dados->>'restanteId',
         d.dados->>'donoAuthUid',
         d.dados->>'criadoPorId',
         d.dados->>'criadoPorNome',
         espelho.data(d.dados->>'criadoEm'),
         nullif(d.dados->'recebimento', 'null'::jsonb),
         nullif(d.dados->'cancelamento', 'null'::jsonb),
         nullif(d.dados->'estornos', 'null'::jsonb),
         espelho.textos(d.dados->'estornadoMeses'),
         nullif(d.dados->'trocasVencimento', 'null'::jsonb),
         d.dados->>'renegociacaoId',
         espelho.textos(d.dados->'renegociadoDe'),
         d.dados->>'renegociadoPara',
         d.dados - array['leadId', 'contratoId', 'rotulo', 'ordem', 'valorCentavos', 'vencimento', 'status', 'origem', 'descricao', 'restanteDe', 'restanteId', 'donoAuthUid', 'criadoPorId', 'criadoPorNome', 'criadoEm', 'recebimento', 'cancelamento', 'estornos', 'estornadoMeses', 'trocasVencimento', 'renegociacaoId', 'renegociadoDe', 'renegociadoPara']::text[],
         d.criado_em,
         d.atualizado_em
    from espelho.documentos d
   where d.colecao = 'stronix_titulos' and d.apagado_em is null and d.tenant_id = any(v_academias) and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_titulos/' || d.doc_id
  on conflict (academia_id, id) do update set
      lead_id = excluded.lead_id,
      contrato_id = excluded.contrato_id,
      rotulo = excluded.rotulo,
      ordem = excluded.ordem,
      valor_centavos = excluded.valor_centavos,
      vencimento = excluded.vencimento,
      status = excluded.status,
      origem = excluded.origem,
      descricao = excluded.descricao,
      restante_de = excluded.restante_de,
      restante_id = excluded.restante_id,
      dono_auth_uid = excluded.dono_auth_uid,
      criado_por_id = excluded.criado_por_id,
      criado_por_nome = excluded.criado_por_nome,
      criado_em = excluded.criado_em,
      recebimento = excluded.recebimento,
      cancelamento = excluded.cancelamento,
      estornos = excluded.estornos,
      estornado_meses = excluded.estornado_meses,
      trocas_vencimento = excluded.trocas_vencimento,
      renegociacao_id = excluded.renegociacao_id,
      renegociado_de = excluded.renegociado_de,
      renegociado_para = excluded.renegociado_para,
      outros = excluded.outros,
      doc_criado_em = excluded.doc_criado_em,
      doc_atualizado_em = excluded.doc_atualizado_em
    where p_tudo or x.doc_atualizado_em is distinct from excluded.doc_atualizado_em;
  get diagnostics v_g = row_count;
  delete from gestao.titulos x
   where not exists (select 1 from espelho.documentos d where x.academia_id = d.tenant_id and x.id = d.doc_id and d.colecao = 'stronix_titulos' and d.apagado_em is null and d.tenant_id = any(v_academias) and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_titulos/' || d.doc_id);
  get diagnostics v_a = row_count;
  v_gravados := v_gravados + v_g; v_apagados := v_apagados + v_a;
  if v_g + v_a > 0 then v_por := v_por || jsonb_build_object('titulos', jsonb_build_array(v_g, v_a)); end if;

  -- comprovantes
  insert into gestao.comprovantes as x (academia_id, id, codigo, status, lead_id, contrato_id, aluno, plano, data, forma, total_centavos, vezes_cartao, bandeira, autorizacao, nsu, itens, titulo_ids, dono_auth_uid, recebido_por_id, recebido_por_nome, cancelamento, acrescimo_dispensado, criado_em, outros, doc_criado_em, doc_atualizado_em)
  select d.tenant_id,
         d.doc_id,
         d.dados->>'codigo',
         d.dados->>'status',
         d.dados->>'leadId',
         d.dados->>'contratoId',
         d.dados->>'aluno',
         d.dados->>'plano',
         espelho.dia(d.dados->>'data'),
         d.dados->>'forma',
         espelho.inteiro(d.dados->>'totalCentavos'),
         espelho.inteiro4(d.dados->>'vezesCartao'),
         d.dados->>'bandeira',
         d.dados->>'autorizacao',
         d.dados->>'nsu',
         nullif(d.dados->'itens', 'null'::jsonb),
         espelho.textos(d.dados->'tituloIds'),
         d.dados->>'donoAuthUid',
         d.dados->>'recebidoPorId',
         d.dados->>'recebidoPorNome',
         nullif(d.dados->'cancelamento', 'null'::jsonb),
         nullif(d.dados->'acrescimoDispensado', 'null'::jsonb),
         espelho.data(d.dados->>'criadoEm'),
         d.dados - array['codigo', 'status', 'leadId', 'contratoId', 'aluno', 'plano', 'data', 'forma', 'totalCentavos', 'vezesCartao', 'bandeira', 'autorizacao', 'nsu', 'itens', 'tituloIds', 'donoAuthUid', 'recebidoPorId', 'recebidoPorNome', 'cancelamento', 'acrescimoDispensado', 'criadoEm']::text[],
         d.criado_em,
         d.atualizado_em
    from espelho.documentos d
   where d.colecao = 'stronix_comprovantes' and d.apagado_em is null and d.tenant_id = any(v_academias) and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_comprovantes/' || d.doc_id
  on conflict (academia_id, id) do update set
      codigo = excluded.codigo,
      status = excluded.status,
      lead_id = excluded.lead_id,
      contrato_id = excluded.contrato_id,
      aluno = excluded.aluno,
      plano = excluded.plano,
      data = excluded.data,
      forma = excluded.forma,
      total_centavos = excluded.total_centavos,
      vezes_cartao = excluded.vezes_cartao,
      bandeira = excluded.bandeira,
      autorizacao = excluded.autorizacao,
      nsu = excluded.nsu,
      itens = excluded.itens,
      titulo_ids = excluded.titulo_ids,
      dono_auth_uid = excluded.dono_auth_uid,
      recebido_por_id = excluded.recebido_por_id,
      recebido_por_nome = excluded.recebido_por_nome,
      cancelamento = excluded.cancelamento,
      acrescimo_dispensado = excluded.acrescimo_dispensado,
      criado_em = excluded.criado_em,
      outros = excluded.outros,
      doc_criado_em = excluded.doc_criado_em,
      doc_atualizado_em = excluded.doc_atualizado_em
    where p_tudo or x.doc_atualizado_em is distinct from excluded.doc_atualizado_em;
  get diagnostics v_g = row_count;
  delete from gestao.comprovantes x
   where not exists (select 1 from espelho.documentos d where x.academia_id = d.tenant_id and x.id = d.doc_id and d.colecao = 'stronix_comprovantes' and d.apagado_em is null and d.tenant_id = any(v_academias) and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_comprovantes/' || d.doc_id);
  get diagnostics v_a = row_count;
  v_gravados := v_gravados + v_g; v_apagados := v_apagados + v_a;
  if v_g + v_a > 0 then v_por := v_por || jsonb_build_object('comprovantes', jsonb_build_array(v_g, v_a)); end if;

  -- agendamentos
  insert into gestao.agendamentos as x (academia_id, id, lead_id, lead_nome, tipo, status, marcado_para, desfecho_em, professor_id, professor_nome, professor_ids, professor_nomes, modalidade, unidade, treina_sozinho, converteu, convertido_em, freepass_id, consultor_id, consultor_nome, consultor_auth_uid, criado_em, outros, doc_criado_em, doc_atualizado_em)
  select d.tenant_id,
         d.doc_id,
         d.dados->>'leadId',
         d.dados->>'leadName',
         d.dados->>'type',
         d.dados->>'status',
         espelho.data(d.dados->>'scheduledFor'),
         espelho.data(d.dados->>'outcomeAt'),
         d.dados->>'professorId',
         d.dados->>'professorName',
         espelho.textos(d.dados->'professorIds'),
         espelho.textos(d.dados->'professorNames'),
         d.dados->>'modality',
         d.dados->>'unit',
         espelho.booleano(d.dados->'soloTraining'),
         espelho.booleano(d.dados->'converted'),
         espelho.data(d.dados->>'convertedAt'),
         d.dados->>'freepassId',
         d.dados->>'consultantId',
         d.dados->>'consultantName',
         d.dados->>'consultantAuthUid',
         espelho.data(d.dados->>'createdAt'),
         d.dados - array['leadId', 'leadName', 'type', 'status', 'scheduledFor', 'outcomeAt', 'professorId', 'professorName', 'professorIds', 'professorNames', 'modality', 'unit', 'soloTraining', 'converted', 'convertedAt', 'freepassId', 'consultantId', 'consultantName', 'consultantAuthUid', 'createdAt']::text[],
         d.criado_em,
         d.atualizado_em
    from espelho.documentos d
   where d.colecao = 'stronix_aulas' and d.apagado_em is null and d.tenant_id = any(v_academias) and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_aulas/' || d.doc_id
  on conflict (academia_id, id) do update set
      lead_id = excluded.lead_id,
      lead_nome = excluded.lead_nome,
      tipo = excluded.tipo,
      status = excluded.status,
      marcado_para = excluded.marcado_para,
      desfecho_em = excluded.desfecho_em,
      professor_id = excluded.professor_id,
      professor_nome = excluded.professor_nome,
      professor_ids = excluded.professor_ids,
      professor_nomes = excluded.professor_nomes,
      modalidade = excluded.modalidade,
      unidade = excluded.unidade,
      treina_sozinho = excluded.treina_sozinho,
      converteu = excluded.converteu,
      convertido_em = excluded.convertido_em,
      freepass_id = excluded.freepass_id,
      consultor_id = excluded.consultor_id,
      consultor_nome = excluded.consultor_nome,
      consultor_auth_uid = excluded.consultor_auth_uid,
      criado_em = excluded.criado_em,
      outros = excluded.outros,
      doc_criado_em = excluded.doc_criado_em,
      doc_atualizado_em = excluded.doc_atualizado_em
    where p_tudo or x.doc_atualizado_em is distinct from excluded.doc_atualizado_em;
  get diagnostics v_g = row_count;
  delete from gestao.agendamentos x
   where not exists (select 1 from espelho.documentos d where x.academia_id = d.tenant_id and x.id = d.doc_id and d.colecao = 'stronix_aulas' and d.apagado_em is null and d.tenant_id = any(v_academias) and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_aulas/' || d.doc_id);
  get diagnostics v_a = row_count;
  v_gravados := v_gravados + v_g; v_apagados := v_apagados + v_a;
  if v_g + v_a > 0 then v_por := v_por || jsonb_build_object('agendamentos', jsonb_build_array(v_g, v_a)); end if;

  -- presencas_mes
  insert into gestao.presencas_mes as x (academia_id, id, lead_id, mes, dias, semana, presencas, fonte, arquivo, importado_em, outros, doc_criado_em, doc_atualizado_em)
  select d.tenant_id,
         d.doc_id,
         d.dados->>'leadId',
         d.dados->>'mes',
         nullif(d.dados->'dias', 'null'::jsonb),
         d.dados->>'semana',
         espelho.inteiro4(d.dados->>'presencas'),
         d.dados->>'fonte',
         d.dados->>'arquivo',
         espelho.data(d.dados->>'importadoEm'),
         d.dados - array['leadId', 'mes', 'dias', 'semana', 'presencas', 'fonte', 'arquivo', 'importadoEm']::text[],
         d.criado_em,
         d.atualizado_em
    from espelho.documentos d
   where d.colecao = 'stronix_presencas' and d.apagado_em is null and d.tenant_id = any(v_academias) and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_presencas/' || d.doc_id
  on conflict (academia_id, id) do update set
      lead_id = excluded.lead_id,
      mes = excluded.mes,
      dias = excluded.dias,
      semana = excluded.semana,
      presencas = excluded.presencas,
      fonte = excluded.fonte,
      arquivo = excluded.arquivo,
      importado_em = excluded.importado_em,
      outros = excluded.outros,
      doc_criado_em = excluded.doc_criado_em,
      doc_atualizado_em = excluded.doc_atualizado_em
    where p_tudo or x.doc_atualizado_em is distinct from excluded.doc_atualizado_em;
  get diagnostics v_g = row_count;
  delete from gestao.presencas_mes x
   where not exists (select 1 from espelho.documentos d where x.academia_id = d.tenant_id and x.id = d.doc_id and d.colecao = 'stronix_presencas' and d.apagado_em is null and d.tenant_id = any(v_academias) and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_presencas/' || d.doc_id);
  get diagnostics v_a = row_count;
  v_gravados := v_gravados + v_g; v_apagados := v_apagados + v_a;
  if v_g + v_a > 0 then v_por := v_por || jsonb_build_object('presencas_mes', jsonb_build_array(v_g, v_a)); end if;

  -- faltosos
  insert into gestao.faltosos as x (academia_id, id, lead_id, status, urgente, inicio_falta, ultima_presenca, contrato_termina_em, professor_id, tarefa, ultima_feita, voltou_em, ultimo_risco_em, fonte, outros, doc_criado_em, doc_atualizado_em)
  select d.tenant_id,
         d.doc_id,
         d.dados->>'leadId',
         d.dados->>'status',
         espelho.booleano(d.dados->'urgente'),
         espelho.dia(d.dados->>'inicioFalta'),
         espelho.dia(d.dados->>'ultimaPresenca'),
         espelho.dia(d.dados->>'contratoTerminaEm'),
         d.dados->>'professorId',
         nullif(d.dados->'tarefa', 'null'::jsonb),
         nullif(d.dados->'ultimaFeita', 'null'::jsonb),
         espelho.dia(d.dados->>'voltouEm'),
         espelho.dia(d.dados->>'ultimoRiscoEm'),
         d.dados->>'fonte',
         d.dados - array['leadId', 'status', 'urgente', 'inicioFalta', 'ultimaPresenca', 'contratoTerminaEm', 'professorId', 'tarefa', 'ultimaFeita', 'voltouEm', 'ultimoRiscoEm', 'fonte']::text[],
         d.criado_em,
         d.atualizado_em
    from espelho.documentos d
   where d.colecao = 'stronix_faltosos' and d.apagado_em is null and d.tenant_id = any(v_academias) and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_faltosos/' || d.doc_id
  on conflict (academia_id, id) do update set
      lead_id = excluded.lead_id,
      status = excluded.status,
      urgente = excluded.urgente,
      inicio_falta = excluded.inicio_falta,
      ultima_presenca = excluded.ultima_presenca,
      contrato_termina_em = excluded.contrato_termina_em,
      professor_id = excluded.professor_id,
      tarefa = excluded.tarefa,
      ultima_feita = excluded.ultima_feita,
      voltou_em = excluded.voltou_em,
      ultimo_risco_em = excluded.ultimo_risco_em,
      fonte = excluded.fonte,
      outros = excluded.outros,
      doc_criado_em = excluded.doc_criado_em,
      doc_atualizado_em = excluded.doc_atualizado_em
    where p_tudo or x.doc_atualizado_em is distinct from excluded.doc_atualizado_em;
  get diagnostics v_g = row_count;
  delete from gestao.faltosos x
   where not exists (select 1 from espelho.documentos d where x.academia_id = d.tenant_id and x.id = d.doc_id and d.colecao = 'stronix_faltosos' and d.apagado_em is null and d.tenant_id = any(v_academias) and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_faltosos/' || d.doc_id);
  get diagnostics v_a = row_count;
  v_gravados := v_gravados + v_g; v_apagados := v_apagados + v_a;
  if v_g + v_a > 0 then v_por := v_por || jsonb_build_object('faltosos', jsonb_build_array(v_g, v_a)); end if;

  -- catraca_vinculos
  insert into gestao.catraca_vinculos as x (academia_id, id, id_cliente, lead_id, ativo, conflito, sem_vinculo, por, nome, atualizado_em, outros, doc_criado_em, doc_atualizado_em)
  select d.tenant_id,
         d.doc_id,
         espelho.inteiro(d.dados->>'idCliente'),
         d.dados->>'leadId',
         espelho.booleano(d.dados->'ativo'),
         espelho.booleano(d.dados->'conflito'),
         espelho.booleano(d.dados->'semVinculo'),
         d.dados->>'por',
         d.dados->>'nome',
         espelho.data(d.dados->>'atualizadoEm'),
         d.dados - array['idCliente', 'leadId', 'ativo', 'conflito', 'semVinculo', 'por', 'nome', 'atualizadoEm']::text[],
         d.criado_em,
         d.atualizado_em
    from espelho.documentos d
   where d.colecao = 'stronix_catraca_vinculos' and d.apagado_em is null and d.tenant_id = any(v_academias) and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_catraca_vinculos/' || d.doc_id
  on conflict (academia_id, id) do update set
      id_cliente = excluded.id_cliente,
      lead_id = excluded.lead_id,
      ativo = excluded.ativo,
      conflito = excluded.conflito,
      sem_vinculo = excluded.sem_vinculo,
      por = excluded.por,
      nome = excluded.nome,
      atualizado_em = excluded.atualizado_em,
      outros = excluded.outros,
      doc_criado_em = excluded.doc_criado_em,
      doc_atualizado_em = excluded.doc_atualizado_em
    where p_tudo or x.doc_atualizado_em is distinct from excluded.doc_atualizado_em;
  get diagnostics v_g = row_count;
  delete from gestao.catraca_vinculos x
   where not exists (select 1 from espelho.documentos d where x.academia_id = d.tenant_id and x.id = d.doc_id and d.colecao = 'stronix_catraca_vinculos' and d.apagado_em is null and d.tenant_id = any(v_academias) and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_catraca_vinculos/' || d.doc_id);
  get diagnostics v_a = row_count;
  v_gravados := v_gravados + v_g; v_apagados := v_apagados + v_a;
  if v_g + v_a > 0 then v_por := v_por || jsonb_build_object('catraca_vinculos', jsonb_build_array(v_g, v_a)); end if;

  -- agenda_grades
  insert into gestao.agenda_grades as x (academia_id, id, nome, tipo, ativo, modalidade_id, unidade_id, professor_id, professor_nome, ordem, horarios, prazos, atualizado_em, outros, doc_criado_em, doc_atualizado_em)
  select d.tenant_id,
         d.doc_id,
         d.dados->>'name',
         d.dados->>'tipo',
         espelho.booleano(d.dados->'ativo'),
         d.dados->>'modalidadeId',
         d.dados->>'unitId',
         d.dados->>'professorId',
         d.dados->>'professorName',
         espelho.inteiro4(d.dados->>'order'),
         nullif(d.dados->'horarios', 'null'::jsonb),
         nullif(d.dados->'prazos', 'null'::jsonb),
         espelho.data(d.dados->>'atualizadoEm'),
         d.dados - array['name', 'tipo', 'ativo', 'modalidadeId', 'unitId', 'professorId', 'professorName', 'order', 'horarios', 'prazos', 'atualizadoEm']::text[],
         d.criado_em,
         d.atualizado_em
    from espelho.documentos d
   where d.colecao = 'stronix_grades' and d.apagado_em is null and d.tenant_id = any(v_academias) and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_grades/' || d.doc_id
  on conflict (academia_id, id) do update set
      nome = excluded.nome,
      tipo = excluded.tipo,
      ativo = excluded.ativo,
      modalidade_id = excluded.modalidade_id,
      unidade_id = excluded.unidade_id,
      professor_id = excluded.professor_id,
      professor_nome = excluded.professor_nome,
      ordem = excluded.ordem,
      horarios = excluded.horarios,
      prazos = excluded.prazos,
      atualizado_em = excluded.atualizado_em,
      outros = excluded.outros,
      doc_criado_em = excluded.doc_criado_em,
      doc_atualizado_em = excluded.doc_atualizado_em
    where p_tudo or x.doc_atualizado_em is distinct from excluded.doc_atualizado_em;
  get diagnostics v_g = row_count;
  delete from gestao.agenda_grades x
   where not exists (select 1 from espelho.documentos d where x.academia_id = d.tenant_id and x.id = d.doc_id and d.colecao = 'stronix_grades' and d.apagado_em is null and d.tenant_id = any(v_academias) and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_grades/' || d.doc_id);
  get diagnostics v_a = row_count;
  v_gravados := v_gravados + v_g; v_apagados := v_apagados + v_a;
  if v_g + v_a > 0 then v_por := v_por || jsonb_build_object('agenda_grades', jsonb_build_array(v_g, v_a)); end if;

  -- agenda_fixos
  insert into gestao.agenda_fixos as x (academia_id, id, grade_id, horario_id, modalidade_id, alunos, aluno_ids, atualizado_em, outros, doc_criado_em, doc_atualizado_em)
  select d.tenant_id,
         d.doc_id,
         d.dados->>'gradeId',
         d.dados->>'horarioId',
         d.dados->>'modalidadeId',
         nullif(d.dados->'alunos', 'null'::jsonb),
         espelho.textos(d.dados->'alunoIds'),
         espelho.data(d.dados->>'atualizadoEm'),
         d.dados - array['gradeId', 'horarioId', 'modalidadeId', 'alunos', 'alunoIds', 'atualizadoEm']::text[],
         d.criado_em,
         d.atualizado_em
    from espelho.documentos d
   where d.colecao = 'stronix_agenda_fixos' and d.apagado_em is null and d.tenant_id = any(v_academias) and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_agenda_fixos/' || d.doc_id
  on conflict (academia_id, id) do update set
      grade_id = excluded.grade_id,
      horario_id = excluded.horario_id,
      modalidade_id = excluded.modalidade_id,
      alunos = excluded.alunos,
      aluno_ids = excluded.aluno_ids,
      atualizado_em = excluded.atualizado_em,
      outros = excluded.outros,
      doc_criado_em = excluded.doc_criado_em,
      doc_atualizado_em = excluded.doc_atualizado_em
    where p_tudo or x.doc_atualizado_em is distinct from excluded.doc_atualizado_em;
  get diagnostics v_g = row_count;
  delete from gestao.agenda_fixos x
   where not exists (select 1 from espelho.documentos d where x.academia_id = d.tenant_id and x.id = d.doc_id and d.colecao = 'stronix_agenda_fixos' and d.apagado_em is null and d.tenant_id = any(v_academias) and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_agenda_fixos/' || d.doc_id);
  get diagnostics v_a = row_count;
  v_gravados := v_gravados + v_g; v_apagados := v_apagados + v_a;
  if v_g + v_a > 0 then v_por := v_por || jsonb_build_object('agenda_fixos', jsonb_build_array(v_g, v_a)); end if;

  -- agenda_aulas
  insert into gestao.agenda_aulas as x (academia_id, id, grade_id, horario_id, dia, hora_inicio, duracao_min, modalidade_id, unidade_id, professor_id, professor_nome, vagas, ocupadas, status, reservas, fila, aluno_ids, excecoes, cancelada_motivo, cancelada_por, atualizado_em, outros, doc_criado_em, doc_atualizado_em)
  select d.tenant_id,
         d.doc_id,
         d.dados->>'gradeId',
         d.dados->>'horarioId',
         espelho.dia(d.dados->>'dia'),
         d.dados->>'inicio',
         espelho.inteiro4(d.dados->>'duracaoMin'),
         d.dados->>'modalidadeId',
         d.dados->>'unitId',
         d.dados->>'professorId',
         d.dados->>'professorName',
         espelho.inteiro4(d.dados->>'vagas'),
         espelho.inteiro4(d.dados->>'ocupadas'),
         d.dados->>'status',
         nullif(d.dados->'reservas', 'null'::jsonb),
         nullif(d.dados->'fila', 'null'::jsonb),
         espelho.textos(d.dados->'alunoIds'),
         espelho.textos(d.dados->'excecoes'),
         d.dados->>'canceladaMotivo',
         nullif(d.dados->'canceladaPor', 'null'::jsonb),
         espelho.data(d.dados->>'atualizadoEm'),
         d.dados - array['gradeId', 'horarioId', 'dia', 'inicio', 'duracaoMin', 'modalidadeId', 'unitId', 'professorId', 'professorName', 'vagas', 'ocupadas', 'status', 'reservas', 'fila', 'alunoIds', 'excecoes', 'canceladaMotivo', 'canceladaPor', 'atualizadoEm']::text[],
         d.criado_em,
         d.atualizado_em
    from espelho.documentos d
   where d.colecao = 'stronix_agenda_aulas' and d.apagado_em is null and d.tenant_id = any(v_academias) and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_agenda_aulas/' || d.doc_id
  on conflict (academia_id, id) do update set
      grade_id = excluded.grade_id,
      horario_id = excluded.horario_id,
      dia = excluded.dia,
      hora_inicio = excluded.hora_inicio,
      duracao_min = excluded.duracao_min,
      modalidade_id = excluded.modalidade_id,
      unidade_id = excluded.unidade_id,
      professor_id = excluded.professor_id,
      professor_nome = excluded.professor_nome,
      vagas = excluded.vagas,
      ocupadas = excluded.ocupadas,
      status = excluded.status,
      reservas = excluded.reservas,
      fila = excluded.fila,
      aluno_ids = excluded.aluno_ids,
      excecoes = excluded.excecoes,
      cancelada_motivo = excluded.cancelada_motivo,
      cancelada_por = excluded.cancelada_por,
      atualizado_em = excluded.atualizado_em,
      outros = excluded.outros,
      doc_criado_em = excluded.doc_criado_em,
      doc_atualizado_em = excluded.doc_atualizado_em
    where p_tudo or x.doc_atualizado_em is distinct from excluded.doc_atualizado_em;
  get diagnostics v_g = row_count;
  delete from gestao.agenda_aulas x
   where not exists (select 1 from espelho.documentos d where x.academia_id = d.tenant_id and x.id = d.doc_id and d.colecao = 'stronix_agenda_aulas' and d.apagado_em is null and d.tenant_id = any(v_academias) and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_agenda_aulas/' || d.doc_id);
  get diagnostics v_a = row_count;
  v_gravados := v_gravados + v_g; v_apagados := v_apagados + v_a;
  if v_g + v_a > 0 then v_por := v_por || jsonb_build_object('agenda_aulas', jsonb_build_array(v_g, v_a)); end if;

  -- exp_vagas
  insert into gestao.exp_vagas as x (academia_id, id, horario_id, aula_id, dia, inicio, n, por_uid, em, outros, doc_criado_em, doc_atualizado_em)
  select d.tenant_id,
         d.doc_id,
         d.dados->>'horarioId',
         d.dados->>'aulaId',
         espelho.dia(d.dados->>'dia'),
         espelho.data(d.dados->>'inicio'),
         espelho.inteiro4(d.dados->>'n'),
         d.dados->>'porUid',
         espelho.data(d.dados->>'em'),
         d.dados - array['horarioId', 'aulaId', 'dia', 'inicio', 'n', 'porUid', 'em']::text[],
         d.criado_em,
         d.atualizado_em
    from espelho.documentos d
   where d.colecao = 'stronix_exp_vagas' and d.apagado_em is null and d.tenant_id = any(v_academias) and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_exp_vagas/' || d.doc_id
  on conflict (academia_id, id) do update set
      horario_id = excluded.horario_id,
      aula_id = excluded.aula_id,
      dia = excluded.dia,
      inicio = excluded.inicio,
      n = excluded.n,
      por_uid = excluded.por_uid,
      em = excluded.em,
      outros = excluded.outros,
      doc_criado_em = excluded.doc_criado_em,
      doc_atualizado_em = excluded.doc_atualizado_em
    where p_tudo or x.doc_atualizado_em is distinct from excluded.doc_atualizado_em;
  get diagnostics v_g = row_count;
  delete from gestao.exp_vagas x
   where not exists (select 1 from espelho.documentos d where x.academia_id = d.tenant_id and x.id = d.doc_id and d.colecao = 'stronix_exp_vagas' and d.apagado_em is null and d.tenant_id = any(v_academias) and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_exp_vagas/' || d.doc_id);
  get diagnostics v_a = row_count;
  v_gravados := v_gravados + v_g; v_apagados := v_apagados + v_a;
  if v_g + v_a > 0 then v_por := v_por || jsonb_build_object('exp_vagas', jsonb_build_array(v_g, v_a)); end if;

  -- freepass
  insert into gestao.freepass as x (academia_id, id, lead_id, tipo_id, tipo_nome, jeito, modalidade_id, modalidade_nome, status, inicio, fim, aulas, total, contrato_no_inicio, consultor_id, consultor_nome, via, criado_por_id, criado_por_nome, criado_por_auth_uid, criado_em, outros, doc_criado_em, doc_atualizado_em)
  select d.tenant_id,
         d.doc_id,
         d.dados->>'leadId',
         d.dados->>'typeId',
         d.dados->>'typeName',
         d.dados->>'kind',
         d.dados->>'modalidadeId',
         d.dados->>'modalidadeName',
         d.dados->>'status',
         espelho.data(d.dados->>'startsAt'),
         espelho.data(d.dados->>'endsAt'),
         espelho.inteiro4(d.dados->>'aulas'),
         espelho.inteiro4(d.dados->>'total'),
         d.dados->>'contractAtStart',
         d.dados->>'consultantId',
         d.dados->>'consultantName',
         d.dados->>'via',
         d.dados->>'createdById',
         d.dados->>'createdByName',
         d.dados->>'createdByAuthUid',
         espelho.data(d.dados->>'createdAt'),
         d.dados - array['leadId', 'typeId', 'typeName', 'kind', 'modalidadeId', 'modalidadeName', 'status', 'startsAt', 'endsAt', 'aulas', 'total', 'contractAtStart', 'consultantId', 'consultantName', 'via', 'createdById', 'createdByName', 'createdByAuthUid', 'createdAt']::text[],
         d.criado_em,
         d.atualizado_em
    from espelho.documentos d
   where d.colecao = 'stronix_freepass' and d.apagado_em is null and d.tenant_id = any(v_academias) and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_freepass/' || d.doc_id
  on conflict (academia_id, id) do update set
      lead_id = excluded.lead_id,
      tipo_id = excluded.tipo_id,
      tipo_nome = excluded.tipo_nome,
      jeito = excluded.jeito,
      modalidade_id = excluded.modalidade_id,
      modalidade_nome = excluded.modalidade_nome,
      status = excluded.status,
      inicio = excluded.inicio,
      fim = excluded.fim,
      aulas = excluded.aulas,
      total = excluded.total,
      contrato_no_inicio = excluded.contrato_no_inicio,
      consultor_id = excluded.consultor_id,
      consultor_nome = excluded.consultor_nome,
      via = excluded.via,
      criado_por_id = excluded.criado_por_id,
      criado_por_nome = excluded.criado_por_nome,
      criado_por_auth_uid = excluded.criado_por_auth_uid,
      criado_em = excluded.criado_em,
      outros = excluded.outros,
      doc_criado_em = excluded.doc_criado_em,
      doc_atualizado_em = excluded.doc_atualizado_em
    where p_tudo or x.doc_atualizado_em is distinct from excluded.doc_atualizado_em;
  get diagnostics v_g = row_count;
  delete from gestao.freepass x
   where not exists (select 1 from espelho.documentos d where x.academia_id = d.tenant_id and x.id = d.doc_id and d.colecao = 'stronix_freepass' and d.apagado_em is null and d.tenant_id = any(v_academias) and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_freepass/' || d.doc_id);
  get diagnostics v_a = row_count;
  v_gravados := v_gravados + v_g; v_apagados := v_apagados + v_a;
  if v_g + v_a > 0 then v_por := v_por || jsonb_build_object('freepass', jsonb_build_array(v_g, v_a)); end if;

  -- metas
  insert into gestao.metas as x (academia_id, id, mes, metas, atualizado_em, outros, doc_criado_em, doc_atualizado_em)
  select d.tenant_id,
         d.doc_id,
         d.dados->>'mes',
         nullif(d.dados->'metas', 'null'::jsonb),
         espelho.data(d.dados->>'atualizadoEm'),
         d.dados - array['mes', 'metas', 'atualizadoEm']::text[],
         d.criado_em,
         d.atualizado_em
    from espelho.documentos d
   where d.colecao = 'stronix_metas' and d.apagado_em is null and d.tenant_id = any(v_academias) and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_metas/' || d.doc_id
  on conflict (academia_id, id) do update set
      mes = excluded.mes,
      metas = excluded.metas,
      atualizado_em = excluded.atualizado_em,
      outros = excluded.outros,
      doc_criado_em = excluded.doc_criado_em,
      doc_atualizado_em = excluded.doc_atualizado_em
    where p_tudo or x.doc_atualizado_em is distinct from excluded.doc_atualizado_em;
  get diagnostics v_g = row_count;
  delete from gestao.metas x
   where not exists (select 1 from espelho.documentos d where x.academia_id = d.tenant_id and x.id = d.doc_id and d.colecao = 'stronix_metas' and d.apagado_em is null and d.tenant_id = any(v_academias) and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_metas/' || d.doc_id);
  get diagnostics v_a = row_count;
  v_gravados := v_gravados + v_g; v_apagados := v_apagados + v_a;
  if v_g + v_a > 0 then v_por := v_por || jsonb_build_object('metas', jsonb_build_array(v_g, v_a)); end if;

  -- configuracoes
  insert into gestao.configuracoes as x (academia_id, id, outros, doc_criado_em, doc_atualizado_em)
  select d.tenant_id,
         d.doc_id,
         d.dados,
         d.criado_em,
         d.atualizado_em
    from espelho.documentos d
   where d.colecao = 'stronix_config' and d.apagado_em is null and d.tenant_id = any(v_academias) and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_config/' || d.doc_id
  on conflict (academia_id, id) do update set
      outros = excluded.outros,
      doc_criado_em = excluded.doc_criado_em,
      doc_atualizado_em = excluded.doc_atualizado_em
    where p_tudo or x.doc_atualizado_em is distinct from excluded.doc_atualizado_em;
  get diagnostics v_g = row_count;
  delete from gestao.configuracoes x
   where not exists (select 1 from espelho.documentos d where x.academia_id = d.tenant_id and x.id = d.doc_id and d.colecao = 'stronix_config' and d.apagado_em is null and d.tenant_id = any(v_academias) and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_config/' || d.doc_id);
  get diagnostics v_a = row_count;
  v_gravados := v_gravados + v_g; v_apagados := v_apagados + v_a;
  if v_g + v_a > 0 then v_por := v_por || jsonb_build_object('configuracoes', jsonb_build_array(v_g, v_a)); end if;

  -- registro
  insert into gestao.registro as x (academia_id, id, lead_id, lead_nome, contrato_id, tipo, categoria, titulo, alvo, motivo, dias, origem, mudancas, linhas, titulo_ids, por_id, por_nome, por_auth_uid, em, outros, doc_criado_em, doc_atualizado_em)
  select d.tenant_id,
         d.doc_id,
         d.dados->>'leadId',
         d.dados->>'leadNome',
         d.dados->>'contratoId',
         d.dados->>'tipo',
         d.dados->>'categoria',
         d.dados->>'titulo',
         d.dados->>'alvo',
         d.dados->>'motivo',
         espelho.inteiro4(d.dados->>'dias'),
         d.dados->>'origem',
         nullif(d.dados->'mudancas', 'null'::jsonb),
         nullif(d.dados->'linhas', 'null'::jsonb),
         espelho.textos(d.dados->'tituloIds'),
         d.dados->>'porId',
         d.dados->>'porNome',
         d.dados->>'porAuthUid',
         espelho.data(d.dados->>'em'),
         d.dados - array['leadId', 'leadNome', 'contratoId', 'tipo', 'categoria', 'titulo', 'alvo', 'motivo', 'dias', 'origem', 'mudancas', 'linhas', 'tituloIds', 'porId', 'porNome', 'porAuthUid', 'em']::text[],
         d.criado_em,
         d.atualizado_em
    from espelho.documentos d
   where d.colecao = 'stronix_registro' and d.apagado_em is null and d.tenant_id = any(v_academias) and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_registro/' || d.doc_id
  on conflict (academia_id, id) do update set
      lead_id = excluded.lead_id,
      lead_nome = excluded.lead_nome,
      contrato_id = excluded.contrato_id,
      tipo = excluded.tipo,
      categoria = excluded.categoria,
      titulo = excluded.titulo,
      alvo = excluded.alvo,
      motivo = excluded.motivo,
      dias = excluded.dias,
      origem = excluded.origem,
      mudancas = excluded.mudancas,
      linhas = excluded.linhas,
      titulo_ids = excluded.titulo_ids,
      por_id = excluded.por_id,
      por_nome = excluded.por_nome,
      por_auth_uid = excluded.por_auth_uid,
      em = excluded.em,
      outros = excluded.outros,
      doc_criado_em = excluded.doc_criado_em,
      doc_atualizado_em = excluded.doc_atualizado_em
    where p_tudo or x.doc_atualizado_em is distinct from excluded.doc_atualizado_em;
  get diagnostics v_g = row_count;
  delete from gestao.registro x
   where not exists (select 1 from espelho.documentos d where x.academia_id = d.tenant_id and x.id = d.doc_id and d.colecao = 'stronix_registro' and d.apagado_em is null and d.tenant_id = any(v_academias) and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_registro/' || d.doc_id);
  get diagnostics v_a = row_count;
  v_gravados := v_gravados + v_g; v_apagados := v_apagados + v_a;
  if v_g + v_a > 0 then v_por := v_por || jsonb_build_object('registro', jsonb_build_array(v_g, v_a)); end if;

  -- rotina_modelos
  insert into gestao.rotina_modelos as x (academia_id, id, nome, tarefas, seguidores, criado_em, criado_por, atualizado_em, atualizado_por, outros, doc_criado_em, doc_atualizado_em)
  select d.tenant_id,
         d.doc_id,
         d.dados->>'name',
         nullif(d.dados->'tasks', 'null'::jsonb),
         espelho.textos(d.dados->'followerIds'),
         espelho.data(d.dados->>'createdAt'),
         d.dados->>'createdBy',
         espelho.data(d.dados->>'updatedAt'),
         d.dados->>'updatedBy',
         d.dados - array['name', 'tasks', 'followerIds', 'createdAt', 'createdBy', 'updatedAt', 'updatedBy']::text[],
         d.criado_em,
         d.atualizado_em
    from espelho.documentos d
   where d.colecao = 'stronix_rotina_modelos' and d.apagado_em is null and d.tenant_id = any(v_academias) and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_rotina_modelos/' || d.doc_id
  on conflict (academia_id, id) do update set
      nome = excluded.nome,
      tarefas = excluded.tarefas,
      seguidores = excluded.seguidores,
      criado_em = excluded.criado_em,
      criado_por = excluded.criado_por,
      atualizado_em = excluded.atualizado_em,
      atualizado_por = excluded.atualizado_por,
      outros = excluded.outros,
      doc_criado_em = excluded.doc_criado_em,
      doc_atualizado_em = excluded.doc_atualizado_em
    where p_tudo or x.doc_atualizado_em is distinct from excluded.doc_atualizado_em;
  get diagnostics v_g = row_count;
  delete from gestao.rotina_modelos x
   where not exists (select 1 from espelho.documentos d where x.academia_id = d.tenant_id and x.id = d.doc_id and d.colecao = 'stronix_rotina_modelos' and d.apagado_em is null and d.tenant_id = any(v_academias) and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_rotina_modelos/' || d.doc_id);
  get diagnostics v_a = row_count;
  v_gravados := v_gravados + v_g; v_apagados := v_apagados + v_a;
  if v_g + v_a > 0 then v_por := v_por || jsonb_build_object('rotina_modelos', jsonb_build_array(v_g, v_a)); end if;

  -- rotina_versoes
  insert into gestao.rotina_versoes as x (academia_id, id, modelo_id, dia, nome, tarefas, seguidores, apagado, salvo_em, salvo_por, outros, doc_criado_em, doc_atualizado_em)
  select d.tenant_id,
         d.doc_id,
         d.dados->>'modelId',
         espelho.dia(d.dados->>'date'),
         d.dados->>'name',
         nullif(d.dados->'tasks', 'null'::jsonb),
         espelho.textos(d.dados->'followerIds'),
         espelho.booleano(d.dados->'deleted'),
         espelho.data(d.dados->>'savedAt'),
         d.dados->>'savedBy',
         d.dados - array['modelId', 'date', 'name', 'tasks', 'followerIds', 'deleted', 'savedAt', 'savedBy']::text[],
         d.criado_em,
         d.atualizado_em
    from espelho.documentos d
   where d.colecao = 'stronix_rotina_versoes' and d.apagado_em is null and d.tenant_id = any(v_academias) and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_rotina_versoes/' || d.doc_id
  on conflict (academia_id, id) do update set
      modelo_id = excluded.modelo_id,
      dia = excluded.dia,
      nome = excluded.nome,
      tarefas = excluded.tarefas,
      seguidores = excluded.seguidores,
      apagado = excluded.apagado,
      salvo_em = excluded.salvo_em,
      salvo_por = excluded.salvo_por,
      outros = excluded.outros,
      doc_criado_em = excluded.doc_criado_em,
      doc_atualizado_em = excluded.doc_atualizado_em
    where p_tudo or x.doc_atualizado_em is distinct from excluded.doc_atualizado_em;
  get diagnostics v_g = row_count;
  delete from gestao.rotina_versoes x
   where not exists (select 1 from espelho.documentos d where x.academia_id = d.tenant_id and x.id = d.doc_id and d.colecao = 'stronix_rotina_versoes' and d.apagado_em is null and d.tenant_id = any(v_academias) and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_rotina_versoes/' || d.doc_id);
  get diagnostics v_a = row_count;
  v_gravados := v_gravados + v_g; v_apagados := v_apagados + v_a;
  if v_g + v_a > 0 then v_por := v_por || jsonb_build_object('rotina_versoes', jsonb_build_array(v_g, v_a)); end if;

  -- rotina_marcas
  insert into gestao.rotina_marcas as x (academia_id, id, consultor_id, consultor_auth_uid, dia, modelo_id, tarefa_id, tarefa_titulo, tarefa_hora, feita_em, nota, outros, doc_criado_em, doc_atualizado_em)
  select d.tenant_id,
         d.doc_id,
         d.dados->>'consultantId',
         d.dados->>'consultantAuthUid',
         espelho.dia(d.dados->>'date'),
         d.dados->>'modelId',
         d.dados->>'taskId',
         d.dados->>'taskTitle',
         d.dados->>'taskTime',
         espelho.data(d.dados->>'doneAt'),
         d.dados->>'note',
         d.dados - array['consultantId', 'consultantAuthUid', 'date', 'modelId', 'taskId', 'taskTitle', 'taskTime', 'doneAt', 'note']::text[],
         d.criado_em,
         d.atualizado_em
    from espelho.documentos d
   where d.colecao = 'stronix_rotina_marcas' and d.apagado_em is null and d.tenant_id = any(v_academias) and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_rotina_marcas/' || d.doc_id
  on conflict (academia_id, id) do update set
      consultor_id = excluded.consultor_id,
      consultor_auth_uid = excluded.consultor_auth_uid,
      dia = excluded.dia,
      modelo_id = excluded.modelo_id,
      tarefa_id = excluded.tarefa_id,
      tarefa_titulo = excluded.tarefa_titulo,
      tarefa_hora = excluded.tarefa_hora,
      feita_em = excluded.feita_em,
      nota = excluded.nota,
      outros = excluded.outros,
      doc_criado_em = excluded.doc_criado_em,
      doc_atualizado_em = excluded.doc_atualizado_em
    where p_tudo or x.doc_atualizado_em is distinct from excluded.doc_atualizado_em;
  get diagnostics v_g = row_count;
  delete from gestao.rotina_marcas x
   where not exists (select 1 from espelho.documentos d where x.academia_id = d.tenant_id and x.id = d.doc_id and d.colecao = 'stronix_rotina_marcas' and d.apagado_em is null and d.tenant_id = any(v_academias) and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_rotina_marcas/' || d.doc_id);
  get diagnostics v_a = row_count;
  v_gravados := v_gravados + v_g; v_apagados := v_apagados + v_a;
  if v_g + v_a > 0 then v_por := v_por || jsonb_build_object('rotina_marcas', jsonb_build_array(v_g, v_a)); end if;

  -- meta_dias_batidos
  insert into gestao.meta_dias_batidos as x (academia_id, id, consultor_id, consultor_auth_uid, consultor_nome, dia, batida_em, volume, volume_alvo, outros, doc_criado_em, doc_atualizado_em)
  select d.tenant_id,
         d.doc_id,
         d.dados->>'consultantId',
         d.dados->>'consultantAuthUid',
         d.dados->>'consultantName',
         espelho.dia(d.dados->>'date'),
         espelho.data(d.dados->>'hitAt'),
         espelho.inteiro4(d.dados->>'volumeCount'),
         espelho.inteiro4(d.dados->>'volumeTarget'),
         d.dados - array['consultantId', 'consultantAuthUid', 'consultantName', 'date', 'hitAt', 'volumeCount', 'volumeTarget']::text[],
         d.criado_em,
         d.atualizado_em
    from espelho.documentos d
   where d.colecao = 'stronix_daily_goal_history' and d.apagado_em is null and d.tenant_id = any(v_academias) and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_daily_goal_history/' || d.doc_id
  on conflict (academia_id, id) do update set
      consultor_id = excluded.consultor_id,
      consultor_auth_uid = excluded.consultor_auth_uid,
      consultor_nome = excluded.consultor_nome,
      dia = excluded.dia,
      batida_em = excluded.batida_em,
      volume = excluded.volume,
      volume_alvo = excluded.volume_alvo,
      outros = excluded.outros,
      doc_criado_em = excluded.doc_criado_em,
      doc_atualizado_em = excluded.doc_atualizado_em
    where p_tudo or x.doc_atualizado_em is distinct from excluded.doc_atualizado_em;
  get diagnostics v_g = row_count;
  delete from gestao.meta_dias_batidos x
   where not exists (select 1 from espelho.documentos d where x.academia_id = d.tenant_id and x.id = d.doc_id and d.colecao = 'stronix_daily_goal_history' and d.apagado_em is null and d.tenant_id = any(v_academias) and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_daily_goal_history/' || d.doc_id);
  get diagnostics v_a = row_count;
  v_gravados := v_gravados + v_g; v_apagados := v_apagados + v_a;
  if v_g + v_a > 0 then v_por := v_por || jsonb_build_object('meta_dias_batidos', jsonb_build_array(v_g, v_a)); end if;

  -- comissao_regras
  insert into gestao.comissao_regras as x (academia_id, id, nome, tipo, fixo_centavos, percentual, tipos_venda, contratos, pessoas, meta_tipo, meta_plano_id, meta_nivel_id, rateio, percentual_base, origem_plano_id, atualizado_por_id, atualizado_em, outros, doc_criado_em, doc_atualizado_em)
  select d.tenant_id,
         d.doc_id,
         d.dados->>'nome',
         d.dados->>'tipo',
         espelho.inteiro(d.dados->>'fixoCentavos'),
         espelho.numero(d.dados->>'percentual'),
         espelho.textos(d.dados->'tiposVenda'),
         espelho.textos(d.dados->'contratos'),
         espelho.textos(d.dados->'pessoas'),
         d.dados->>'metaTipo',
         d.dados->>'metaPlanoId',
         d.dados->>'metaNivelId',
         d.dados->>'rateio',
         d.dados->>'percentualBase',
         d.dados->>'origemPlanoId',
         d.dados->>'atualizadoPorId',
         espelho.data(d.dados->>'atualizadoEm'),
         d.dados - array['nome', 'tipo', 'fixoCentavos', 'percentual', 'tiposVenda', 'contratos', 'pessoas', 'metaTipo', 'metaPlanoId', 'metaNivelId', 'rateio', 'percentualBase', 'origemPlanoId', 'atualizadoPorId', 'atualizadoEm']::text[],
         d.criado_em,
         d.atualizado_em
    from espelho.documentos d
   where d.colecao = 'stronix_comissao_regras' and d.apagado_em is null and d.tenant_id = any(v_academias) and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_comissao_regras/' || d.doc_id
  on conflict (academia_id, id) do update set
      nome = excluded.nome,
      tipo = excluded.tipo,
      fixo_centavos = excluded.fixo_centavos,
      percentual = excluded.percentual,
      tipos_venda = excluded.tipos_venda,
      contratos = excluded.contratos,
      pessoas = excluded.pessoas,
      meta_tipo = excluded.meta_tipo,
      meta_plano_id = excluded.meta_plano_id,
      meta_nivel_id = excluded.meta_nivel_id,
      rateio = excluded.rateio,
      percentual_base = excluded.percentual_base,
      origem_plano_id = excluded.origem_plano_id,
      atualizado_por_id = excluded.atualizado_por_id,
      atualizado_em = excluded.atualizado_em,
      outros = excluded.outros,
      doc_criado_em = excluded.doc_criado_em,
      doc_atualizado_em = excluded.doc_atualizado_em
    where p_tudo or x.doc_atualizado_em is distinct from excluded.doc_atualizado_em;
  get diagnostics v_g = row_count;
  delete from gestao.comissao_regras x
   where not exists (select 1 from espelho.documentos d where x.academia_id = d.tenant_id and x.id = d.doc_id and d.colecao = 'stronix_comissao_regras' and d.apagado_em is null and d.tenant_id = any(v_academias) and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_comissao_regras/' || d.doc_id);
  get diagnostics v_a = row_count;
  v_gravados := v_gravados + v_g; v_apagados := v_apagados + v_a;
  if v_g + v_a > 0 then v_por := v_por || jsonb_build_object('comissao_regras', jsonb_build_array(v_g, v_a)); end if;

  -- comissao_fechamentos
  insert into gestao.comissao_fechamentos as x (academia_id, id, mes, status, regras, config, reaberturas, fechado_em, fechado_por_id, fechado_por_nome, outros, doc_criado_em, doc_atualizado_em)
  select d.tenant_id,
         d.doc_id,
         d.dados->>'mes',
         d.dados->>'status',
         nullif(d.dados->'regras', 'null'::jsonb),
         nullif(d.dados->'config', 'null'::jsonb),
         nullif(d.dados->'reaberturas', 'null'::jsonb),
         espelho.data(d.dados->>'fechadoEm'),
         d.dados->>'fechadoPorId',
         d.dados->>'fechadoPorNome',
         d.dados - array['mes', 'status', 'regras', 'config', 'reaberturas', 'fechadoEm', 'fechadoPorId', 'fechadoPorNome']::text[],
         d.criado_em,
         d.atualizado_em
    from espelho.documentos d
   where d.colecao = 'stronix_comissao_fechamentos' and d.apagado_em is null and d.tenant_id = any(v_academias) and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_comissao_fechamentos/' || d.doc_id
  on conflict (academia_id, id) do update set
      mes = excluded.mes,
      status = excluded.status,
      regras = excluded.regras,
      config = excluded.config,
      reaberturas = excluded.reaberturas,
      fechado_em = excluded.fechado_em,
      fechado_por_id = excluded.fechado_por_id,
      fechado_por_nome = excluded.fechado_por_nome,
      outros = excluded.outros,
      doc_criado_em = excluded.doc_criado_em,
      doc_atualizado_em = excluded.doc_atualizado_em
    where p_tudo or x.doc_atualizado_em is distinct from excluded.doc_atualizado_em;
  get diagnostics v_g = row_count;
  delete from gestao.comissao_fechamentos x
   where not exists (select 1 from espelho.documentos d where x.academia_id = d.tenant_id and x.id = d.doc_id and d.colecao = 'stronix_comissao_fechamentos' and d.apagado_em is null and d.tenant_id = any(v_academias) and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_comissao_fechamentos/' || d.doc_id);
  get diagnostics v_a = row_count;
  v_gravados := v_gravados + v_g; v_apagados := v_apagados + v_a;
  if v_g + v_a > 0 then v_por := v_por || jsonb_build_object('comissao_fechamentos', jsonb_build_array(v_g, v_a)); end if;

  -- comissao_fechamento_pessoas
  insert into gestao.comissao_fechamento_pessoas as x (academia_id, fechamento_mes, id, usuario_id, auth_uid, nome, mes, status, total_centavos, por_venda_centavos, por_meta_centavos, por_premio_centavos, desconto_total_centavos, vendas, metas, premios, descontos, fechado_em, outros, doc_criado_em, doc_atualizado_em)
  select d.tenant_id,
         substring(d.pai from '[^/]+$'),
         d.doc_id,
         d.dados->>'userId',
         d.dados->>'authUid',
         d.dados->>'nome',
         d.dados->>'mes',
         d.dados->>'status',
         espelho.inteiro(d.dados->>'total'),
         espelho.inteiro(d.dados->>'porVenda'),
         espelho.inteiro(d.dados->>'porMeta'),
         espelho.inteiro(d.dados->>'porPremio'),
         espelho.inteiro(d.dados->>'descontoTotal'),
         nullif(d.dados->'vendas', 'null'::jsonb),
         nullif(d.dados->'metas', 'null'::jsonb),
         nullif(d.dados->'premios', 'null'::jsonb),
         nullif(d.dados->'descontos', 'null'::jsonb),
         espelho.data(d.dados->>'fechadoEm'),
         d.dados - array['userId', 'authUid', 'nome', 'mes', 'status', 'total', 'porVenda', 'porMeta', 'porPremio', 'descontoTotal', 'vendas', 'metas', 'premios', 'descontos', 'fechadoEm']::text[],
         d.criado_em,
         d.atualizado_em
    from espelho.documentos d
   where d.colecao = 'pessoas' and d.apagado_em is null and d.tenant_id = any(v_academias) and d.pai ~ '^artifacts/[^/]+/public/data/stronix_comissao_fechamentos/[^/]+$'
  on conflict (academia_id, fechamento_mes, id) do update set
      usuario_id = excluded.usuario_id,
      auth_uid = excluded.auth_uid,
      nome = excluded.nome,
      mes = excluded.mes,
      status = excluded.status,
      total_centavos = excluded.total_centavos,
      por_venda_centavos = excluded.por_venda_centavos,
      por_meta_centavos = excluded.por_meta_centavos,
      por_premio_centavos = excluded.por_premio_centavos,
      desconto_total_centavos = excluded.desconto_total_centavos,
      vendas = excluded.vendas,
      metas = excluded.metas,
      premios = excluded.premios,
      descontos = excluded.descontos,
      fechado_em = excluded.fechado_em,
      outros = excluded.outros,
      doc_criado_em = excluded.doc_criado_em,
      doc_atualizado_em = excluded.doc_atualizado_em
    where p_tudo or x.doc_atualizado_em is distinct from excluded.doc_atualizado_em;
  get diagnostics v_g = row_count;
  delete from gestao.comissao_fechamento_pessoas x
   where not exists (select 1 from espelho.documentos d where x.academia_id = d.tenant_id and x.fechamento_mes = substring(d.pai from '[^/]+$') and x.id = d.doc_id and d.colecao = 'pessoas' and d.apagado_em is null and d.tenant_id = any(v_academias) and d.pai ~ '^artifacts/[^/]+/public/data/stronix_comissao_fechamentos/[^/]+$');
  get diagnostics v_a = row_count;
  v_gravados := v_gravados + v_g; v_apagados := v_apagados + v_a;
  if v_g + v_a > 0 then v_por := v_por || jsonb_build_object('comissao_fechamento_pessoas', jsonb_build_array(v_g, v_a)); end if;

  -- nps_pesquisas
  insert into gestao.nps_pesquisas as x (academia_id, id, nome, situacao, ciclo, inicio, fim, perguntas, turmas, criada_em, aberta_em, encerrada_em, atualizada_em, atualizada_por, outros, doc_criado_em, doc_atualizado_em)
  select d.tenant_id,
         d.doc_id,
         d.dados->>'nome',
         d.dados->>'situacao',
         espelho.inteiro4(d.dados->>'ciclo'),
         espelho.dia(d.dados->>'inicio'),
         espelho.dia(d.dados->>'fim'),
         nullif(d.dados->'perguntas', 'null'::jsonb),
         nullif(d.dados->'turmas', 'null'::jsonb),
         espelho.data(d.dados->>'criadaEm'),
         espelho.data(d.dados->>'abertaEm'),
         espelho.data(d.dados->>'encerradaEm'),
         espelho.data(d.dados->>'atualizadaEm'),
         d.dados->>'atualizadaPor',
         d.dados - array['nome', 'situacao', 'ciclo', 'inicio', 'fim', 'perguntas', 'turmas', 'criadaEm', 'abertaEm', 'encerradaEm', 'atualizadaEm', 'atualizadaPor']::text[],
         d.criado_em,
         d.atualizado_em
    from espelho.documentos d
   where d.colecao = 'stronix_nps_pesquisas' and d.apagado_em is null and d.tenant_id = any(v_academias) and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_nps_pesquisas/' || d.doc_id
  on conflict (academia_id, id) do update set
      nome = excluded.nome,
      situacao = excluded.situacao,
      ciclo = excluded.ciclo,
      inicio = excluded.inicio,
      fim = excluded.fim,
      perguntas = excluded.perguntas,
      turmas = excluded.turmas,
      criada_em = excluded.criada_em,
      aberta_em = excluded.aberta_em,
      encerrada_em = excluded.encerrada_em,
      atualizada_em = excluded.atualizada_em,
      atualizada_por = excluded.atualizada_por,
      outros = excluded.outros,
      doc_criado_em = excluded.doc_criado_em,
      doc_atualizado_em = excluded.doc_atualizado_em
    where p_tudo or x.doc_atualizado_em is distinct from excluded.doc_atualizado_em;
  get diagnostics v_g = row_count;
  delete from gestao.nps_pesquisas x
   where not exists (select 1 from espelho.documentos d where x.academia_id = d.tenant_id and x.id = d.doc_id and d.colecao = 'stronix_nps_pesquisas' and d.apagado_em is null and d.tenant_id = any(v_academias) and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_nps_pesquisas/' || d.doc_id);
  get diagnostics v_a = row_count;
  v_gravados := v_gravados + v_g; v_apagados := v_apagados + v_a;
  if v_g + v_a > 0 then v_por := v_por || jsonb_build_object('nps_pesquisas', jsonb_build_array(v_g, v_a)); end if;

  -- perfis
  insert into gestao.perfis as x (academia_id, id, nome, tipo, fabrica, permissoes, alcance, versao, atualizado_por_id, atualizado_em, outros, doc_criado_em, doc_atualizado_em)
  select d.tenant_id,
         d.doc_id,
         d.dados->>'nome',
         d.dados->>'tipo',
         espelho.booleano(d.dados->'fabrica'),
         espelho.textos(d.dados->'permissoes'),
         nullif(d.dados->'alcance', 'null'::jsonb),
         espelho.inteiro4(d.dados->>'versao'),
         d.dados->>'atualizadoPorId',
         espelho.data(d.dados->>'atualizadoEm'),
         d.dados - array['nome', 'tipo', 'fabrica', 'permissoes', 'alcance', 'versao', 'atualizadoPorId', 'atualizadoEm']::text[],
         d.criado_em,
         d.atualizado_em
    from espelho.documentos d
   where d.colecao = 'stronix_perfis' and d.apagado_em is null and d.tenant_id = any(v_academias) and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_perfis/' || d.doc_id
  on conflict (academia_id, id) do update set
      nome = excluded.nome,
      tipo = excluded.tipo,
      fabrica = excluded.fabrica,
      permissoes = excluded.permissoes,
      alcance = excluded.alcance,
      versao = excluded.versao,
      atualizado_por_id = excluded.atualizado_por_id,
      atualizado_em = excluded.atualizado_em,
      outros = excluded.outros,
      doc_criado_em = excluded.doc_criado_em,
      doc_atualizado_em = excluded.doc_atualizado_em
    where p_tudo or x.doc_atualizado_em is distinct from excluded.doc_atualizado_em;
  get diagnostics v_g = row_count;
  delete from gestao.perfis x
   where not exists (select 1 from espelho.documentos d where x.academia_id = d.tenant_id and x.id = d.doc_id and d.colecao = 'stronix_perfis' and d.apagado_em is null and d.tenant_id = any(v_academias) and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_perfis/' || d.doc_id);
  get diagnostics v_a = row_count;
  v_gravados := v_gravados + v_g; v_apagados := v_apagados + v_a;
  if v_g + v_a > 0 then v_por := v_por || jsonb_build_object('perfis', jsonb_build_array(v_g, v_a)); end if;

  -- nextfit_alunos
  insert into gestao.nextfit_alunos as x (academia_id, id, nome_nextfit, lead_ids, origem, atualizado_em, outros, doc_criado_em, doc_atualizado_em)
  select d.tenant_id,
         d.doc_id,
         d.dados->>'nomeNextFit',
         espelho.textos(d.dados->'leadIds'),
         d.dados->>'origem',
         espelho.data(d.dados->>'atualizadoEm'),
         d.dados - array['nomeNextFit', 'leadIds', 'origem', 'atualizadoEm']::text[],
         d.criado_em,
         d.atualizado_em
    from espelho.documentos d
   where d.colecao = 'stronix_nextfit_alunos' and d.apagado_em is null and d.tenant_id = any(v_academias) and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_nextfit_alunos/' || d.doc_id
  on conflict (academia_id, id) do update set
      nome_nextfit = excluded.nome_nextfit,
      lead_ids = excluded.lead_ids,
      origem = excluded.origem,
      atualizado_em = excluded.atualizado_em,
      outros = excluded.outros,
      doc_criado_em = excluded.doc_criado_em,
      doc_atualizado_em = excluded.doc_atualizado_em
    where p_tudo or x.doc_atualizado_em is distinct from excluded.doc_atualizado_em;
  get diagnostics v_g = row_count;
  delete from gestao.nextfit_alunos x
   where not exists (select 1 from espelho.documentos d where x.academia_id = d.tenant_id and x.id = d.doc_id and d.colecao = 'stronix_nextfit_alunos' and d.apagado_em is null and d.tenant_id = any(v_academias) and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_nextfit_alunos/' || d.doc_id);
  get diagnostics v_a = row_count;
  v_gravados := v_gravados + v_g; v_apagados := v_apagados + v_a;
  if v_g + v_a > 0 then v_por := v_por || jsonb_build_object('nextfit_alunos', jsonb_build_array(v_g, v_a)); end if;

  -- importacoes_nextfit
  insert into gestao.importacoes_nextfit as x (academia_id, id, importado_em, importado_por, importado_por_nome, data_faltantes, data_faltantes_anterior, numeros, periodo_presencas, nao_ligados, avisos, outros, doc_criado_em, doc_atualizado_em)
  select d.tenant_id,
         d.doc_id,
         espelho.data(d.dados->>'importadoEm'),
         d.dados->>'importadoPor',
         d.dados->>'importadoPorNome',
         espelho.dia(d.dados->>'dataFaltantes'),
         espelho.dia(d.dados->>'dataFaltantesAnterior'),
         nullif(d.dados->'numeros', 'null'::jsonb),
         nullif(d.dados->'periodoPresencas', 'null'::jsonb),
         nullif(d.dados->'naoLigados', 'null'::jsonb),
         nullif(d.dados->'avisos', 'null'::jsonb),
         d.dados - array['importadoEm', 'importadoPor', 'importadoPorNome', 'dataFaltantes', 'dataFaltantesAnterior', 'numeros', 'periodoPresencas', 'naoLigados', 'avisos']::text[],
         d.criado_em,
         d.atualizado_em
    from espelho.documentos d
   where d.colecao = 'stronix_importacoes_nextfit' and d.apagado_em is null and d.tenant_id = any(v_academias) and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_importacoes_nextfit/' || d.doc_id
  on conflict (academia_id, id) do update set
      importado_em = excluded.importado_em,
      importado_por = excluded.importado_por,
      importado_por_nome = excluded.importado_por_nome,
      data_faltantes = excluded.data_faltantes,
      data_faltantes_anterior = excluded.data_faltantes_anterior,
      numeros = excluded.numeros,
      periodo_presencas = excluded.periodo_presencas,
      nao_ligados = excluded.nao_ligados,
      avisos = excluded.avisos,
      outros = excluded.outros,
      doc_criado_em = excluded.doc_criado_em,
      doc_atualizado_em = excluded.doc_atualizado_em
    where p_tudo or x.doc_atualizado_em is distinct from excluded.doc_atualizado_em;
  get diagnostics v_g = row_count;
  delete from gestao.importacoes_nextfit x
   where not exists (select 1 from espelho.documentos d where x.academia_id = d.tenant_id and x.id = d.doc_id and d.colecao = 'stronix_importacoes_nextfit' and d.apagado_em is null and d.tenant_id = any(v_academias) and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_importacoes_nextfit/' || d.doc_id);
  get diagnostics v_a = row_count;
  v_gravados := v_gravados + v_g; v_apagados := v_apagados + v_a;
  if v_g + v_a > 0 then v_por := v_por || jsonb_build_object('importacoes_nextfit', jsonb_build_array(v_g, v_a)); end if;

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
begin
  -- Espera um preenchimento que esteja rodando; o de baixo pega a mesma trava.
  perform pg_advisory_xact_lock(hashtext('espelho.preencher_tabelas'));
  perform espelho.preencher_tabelas(false);
  v_academias := espelho.academias_da_gestao();
  delete from espelho.conferencias_tabelas c where c.dia = p_dia;

  -- academias
  insert into espelho.conferencias_tabelas (dia, academia_id, tabela, medida, no_espelho, na_tabela)
  select p_dia, a, 'academias', 'linhas',
         (select count(*) from espelho.documentos d where d.colecao = 'tenants' and d.pai is null and d.apagado_em is null and d.doc_id = a),
         (select count(*) from gestao.academias x where x.id = a)
    from unnest(v_academias) as u(a);
  insert into espelho.conferencias_tabelas (dia, academia_id, tabela, medida, no_espelho, na_tabela)
  select p_dia, a, 'academias', 'desatualizadas',
         0,
         (select count(*) from espelho.documentos d where d.colecao = 'tenants' and d.pai is null and d.apagado_em is null and d.doc_id = a and not exists (select 1 from gestao.academias x where x.id = d.doc_id and x.doc_atualizado_em is not distinct from d.atualizado_em))
    from unnest(v_academias) as u(a);
  insert into espelho.conferencias_tabelas (dia, academia_id, tabela, medida, no_espelho, na_tabela)
  select p_dia, a, 'academias', 'valores_que_nao_converteram',
         0,
         (select coalesce(sum(coalesce(jsonb_typeof(d.dados->'displayName') in ('object', 'array'), false)::int + coalesce(jsonb_typeof(d.dados->'status') in ('object', 'array'), false)::int + coalesce(jsonb_typeof(d.dados->'plan') in ('object', 'array'), false)::int + ((coalesce(jsonb_typeof(d.dados->'modules'), 'null') <> 'null' and d.dados->'modules' <> '""'::jsonb) and espelho.textos(d.dados->'modules') is null)::int + ((coalesce(jsonb_typeof(d.dados->'trialEndsAt'), 'null') <> 'null' and d.dados->'trialEndsAt' <> '""'::jsonb) and espelho.data(d.dados->>'trialEndsAt') is null)::int + ((coalesce(jsonb_typeof(d.dados->'createdAt'), 'null') <> 'null' and d.dados->'createdAt' <> '""'::jsonb) and espelho.data(d.dados->>'createdAt') is null)::int + ((coalesce(jsonb_typeof(d.dados->'updatedAt'), 'null') <> 'null' and d.dados->'updatedAt' <> '""'::jsonb) and espelho.data(d.dados->>'updatedAt') is null)::int), 0) from espelho.documentos d where d.colecao = 'tenants' and d.pai is null and d.apagado_em is null and d.doc_id = a)
    from unnest(v_academias) as u(a);

  -- usuarios
  insert into espelho.conferencias_tabelas (dia, academia_id, tabela, medida, no_espelho, na_tabela)
  select p_dia, a, 'usuarios', 'linhas',
         (select count(*) from espelho.documentos d where d.colecao = 'stronix_users' and d.apagado_em is null and d.tenant_id = a and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_users/' || d.doc_id),
         (select count(*) from gestao.usuarios x where x.academia_id = a)
    from unnest(v_academias) as u(a);
  insert into espelho.conferencias_tabelas (dia, academia_id, tabela, medida, no_espelho, na_tabela)
  select p_dia, a, 'usuarios', 'desatualizadas',
         0,
         (select count(*) from espelho.documentos d where d.colecao = 'stronix_users' and d.apagado_em is null and d.tenant_id = a and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_users/' || d.doc_id and not exists (select 1 from gestao.usuarios x where x.academia_id = d.tenant_id and x.id = d.doc_id and x.doc_atualizado_em is not distinct from d.atualizado_em))
    from unnest(v_academias) as u(a);
  insert into espelho.conferencias_tabelas (dia, academia_id, tabela, medida, no_espelho, na_tabela)
  select p_dia, a, 'usuarios', 'valores_que_nao_converteram',
         0,
         (select coalesce(sum(coalesce(jsonb_typeof(d.dados->'name') in ('object', 'array'), false)::int + coalesce(jsonb_typeof(d.dados->'email') in ('object', 'array'), false)::int + coalesce(jsonb_typeof(d.dados->'role') in ('object', 'array'), false)::int + coalesce(jsonb_typeof(d.dados->'authUid') in ('object', 'array'), false)::int + coalesce(jsonb_typeof(d.dados->'professorId') in ('object', 'array'), false)::int + coalesce(jsonb_typeof(d.dados->'trilhaId') in ('object', 'array'), false)::int + coalesce(jsonb_typeof(d.dados->'nivel') in ('object', 'array'), false)::int + coalesce(jsonb_typeof(d.dados->'nivelDesde') in ('object', 'array'), false)::int + ((coalesce(jsonb_typeof(d.dados->'dailyVolumeTarget'), 'null') <> 'null' and d.dados->'dailyVolumeTarget' <> '""'::jsonb) and espelho.inteiro4(d.dados->>'dailyVolumeTarget') is null)::int + ((coalesce(jsonb_typeof(d.dados->'createdAt'), 'null') <> 'null' and d.dados->'createdAt' <> '""'::jsonb) and espelho.data(d.dados->>'createdAt') is null)::int), 0) from espelho.documentos d where d.colecao = 'stronix_users' and d.apagado_em is null and d.tenant_id = a and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_users/' || d.doc_id)
    from unnest(v_academias) as u(a);

  -- equipe
  insert into espelho.conferencias_tabelas (dia, academia_id, tabela, medida, no_espelho, na_tabela)
  select p_dia, a, 'equipe', 'linhas',
         (select count(*) from espelho.documentos d where d.colecao = 'stronix_equipe' and d.apagado_em is null and d.tenant_id = a and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_equipe/' || d.doc_id),
         (select count(*) from gestao.equipe x where x.academia_id = a)
    from unnest(v_academias) as u(a);
  insert into espelho.conferencias_tabelas (dia, academia_id, tabela, medida, no_espelho, na_tabela)
  select p_dia, a, 'equipe', 'desatualizadas',
         0,
         (select count(*) from espelho.documentos d where d.colecao = 'stronix_equipe' and d.apagado_em is null and d.tenant_id = a and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_equipe/' || d.doc_id and not exists (select 1 from gestao.equipe x where x.academia_id = d.tenant_id and x.id = d.doc_id and x.doc_atualizado_em is not distinct from d.atualizado_em))
    from unnest(v_academias) as u(a);
  insert into espelho.conferencias_tabelas (dia, academia_id, tabela, medida, no_espelho, na_tabela)
  select p_dia, a, 'equipe', 'valores_que_nao_converteram',
         0,
         (select coalesce(sum(coalesce(jsonb_typeof(d.dados->'nome') in ('object', 'array'), false)::int + coalesce(jsonb_typeof(d.dados->'funcao') in ('object', 'array'), false)::int + coalesce(jsonb_typeof(d.dados->'status') in ('object', 'array'), false)::int + coalesce(jsonb_typeof(d.dados->'userId') in ('object', 'array'), false)::int + coalesce(jsonb_typeof(d.dados->'professorId') in ('object', 'array'), false)::int + coalesce(jsonb_typeof(d.dados->'vinculo') in ('object', 'array'), false)::int + coalesce(jsonb_typeof(d.dados->'cpf') in ('object', 'array'), false)::int + coalesce(jsonb_typeof(d.dados->'rg') in ('object', 'array'), false)::int + ((coalesce(jsonb_typeof(d.dados->'nascimento'), 'null') <> 'null' and d.dados->'nascimento' <> '""'::jsonb) and espelho.dia(d.dados->>'nascimento') is null)::int + coalesce(jsonb_typeof(d.dados->'celular') in ('object', 'array'), false)::int + coalesce(jsonb_typeof(d.dados->'emailPessoal') in ('object', 'array'), false)::int + coalesce(jsonb_typeof(d.dados->'cref') in ('object', 'array'), false)::int + ((coalesce(jsonb_typeof(d.dados->'createdAt'), 'null') <> 'null' and d.dados->'createdAt' <> '""'::jsonb) and espelho.data(d.dados->>'createdAt') is null)::int + ((coalesce(jsonb_typeof(d.dados->'updatedAt'), 'null') <> 'null' and d.dados->'updatedAt' <> '""'::jsonb) and espelho.data(d.dados->>'updatedAt') is null)::int), 0) from espelho.documentos d where d.colecao = 'stronix_equipe' and d.apagado_em is null and d.tenant_id = a and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_equipe/' || d.doc_id)
    from unnest(v_academias) as u(a);

  -- professores
  insert into espelho.conferencias_tabelas (dia, academia_id, tabela, medida, no_espelho, na_tabela)
  select p_dia, a, 'professores', 'linhas',
         (select count(*) from espelho.documentos d where d.colecao = 'stronix_professores' and d.apagado_em is null and d.tenant_id = a and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_professores/' || d.doc_id),
         (select count(*) from gestao.professores x where x.academia_id = a)
    from unnest(v_academias) as u(a);
  insert into espelho.conferencias_tabelas (dia, academia_id, tabela, medida, no_espelho, na_tabela)
  select p_dia, a, 'professores', 'desatualizadas',
         0,
         (select count(*) from espelho.documentos d where d.colecao = 'stronix_professores' and d.apagado_em is null and d.tenant_id = a and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_professores/' || d.doc_id and not exists (select 1 from gestao.professores x where x.academia_id = d.tenant_id and x.id = d.doc_id and x.doc_atualizado_em is not distinct from d.atualizado_em))
    from unnest(v_academias) as u(a);
  insert into espelho.conferencias_tabelas (dia, academia_id, tabela, medida, no_espelho, na_tabela)
  select p_dia, a, 'professores', 'valores_que_nao_converteram',
         0,
         (select coalesce(sum(coalesce(jsonb_typeof(d.dados->'nome') in ('object', 'array'), false)::int + ((coalesce(jsonb_typeof(d.dados->'ativo'), 'null') <> 'null' and d.dados->'ativo' <> '""'::jsonb) and espelho.booleano(d.dados->'ativo') is null)::int + ((coalesce(jsonb_typeof(d.dados->'modalidadeIds'), 'null') <> 'null' and d.dados->'modalidadeIds' <> '""'::jsonb) and espelho.textos(d.dados->'modalidadeIds') is null)::int + ((coalesce(jsonb_typeof(d.dados->'order'), 'null') <> 'null' and d.dados->'order' <> '""'::jsonb) and espelho.inteiro4(d.dados->>'order') is null)::int + coalesce(jsonb_typeof(d.dados->'nivel') in ('object', 'array'), false)::int + coalesce(jsonb_typeof(d.dados->'nivelDesde') in ('object', 'array'), false)::int + coalesce(jsonb_typeof(d.dados->'trilhaId') in ('object', 'array'), false)::int + coalesce(jsonb_typeof(d.dados->'npsCode') in ('object', 'array'), false)::int + ((coalesce(jsonb_typeof(d.dados->'createdAt'), 'null') <> 'null' and d.dados->'createdAt' <> '""'::jsonb) and espelho.data(d.dados->>'createdAt') is null)::int), 0) from espelho.documentos d where d.colecao = 'stronix_professores' and d.apagado_em is null and d.tenant_id = a and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_professores/' || d.doc_id)
    from unnest(v_academias) as u(a);

  -- funis
  insert into espelho.conferencias_tabelas (dia, academia_id, tabela, medida, no_espelho, na_tabela)
  select p_dia, a, 'funis', 'linhas',
         (select count(*) from espelho.documentos d where d.colecao = 'stronix_funnels' and d.apagado_em is null and d.tenant_id = a and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_funnels/' || d.doc_id),
         (select count(*) from gestao.funis x where x.academia_id = a)
    from unnest(v_academias) as u(a);
  insert into espelho.conferencias_tabelas (dia, academia_id, tabela, medida, no_espelho, na_tabela)
  select p_dia, a, 'funis', 'desatualizadas',
         0,
         (select count(*) from espelho.documentos d where d.colecao = 'stronix_funnels' and d.apagado_em is null and d.tenant_id = a and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_funnels/' || d.doc_id and not exists (select 1 from gestao.funis x where x.academia_id = d.tenant_id and x.id = d.doc_id and x.doc_atualizado_em is not distinct from d.atualizado_em))
    from unnest(v_academias) as u(a);
  insert into espelho.conferencias_tabelas (dia, academia_id, tabela, medida, no_espelho, na_tabela)
  select p_dia, a, 'funis', 'valores_que_nao_converteram',
         0,
         (select coalesce(sum(coalesce(jsonb_typeof(d.dados->'name') in ('object', 'array'), false)::int + ((coalesce(jsonb_typeof(d.dados->'order'), 'null') <> 'null' and d.dados->'order' <> '""'::jsonb) and espelho.inteiro4(d.dados->>'order') is null)::int + ((coalesce(jsonb_typeof(d.dados->'isDefault'), 'null') <> 'null' and d.dados->'isDefault' <> '""'::jsonb) and espelho.booleano(d.dados->'isDefault') is null)::int + coalesce(jsonb_typeof(d.dados->'systemKind') in ('object', 'array'), false)::int + ((coalesce(jsonb_typeof(d.dados->'createdAt'), 'null') <> 'null' and d.dados->'createdAt' <> '""'::jsonb) and espelho.data(d.dados->>'createdAt') is null)::int), 0) from espelho.documentos d where d.colecao = 'stronix_funnels' and d.apagado_em is null and d.tenant_id = a and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_funnels/' || d.doc_id)
    from unnest(v_academias) as u(a);

  -- etapas
  insert into espelho.conferencias_tabelas (dia, academia_id, tabela, medida, no_espelho, na_tabela)
  select p_dia, a, 'etapas', 'linhas',
         (select count(*) from espelho.documentos d where d.colecao = 'stronix_statuses' and d.apagado_em is null and d.tenant_id = a and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_statuses/' || d.doc_id),
         (select count(*) from gestao.etapas x where x.academia_id = a)
    from unnest(v_academias) as u(a);
  insert into espelho.conferencias_tabelas (dia, academia_id, tabela, medida, no_espelho, na_tabela)
  select p_dia, a, 'etapas', 'desatualizadas',
         0,
         (select count(*) from espelho.documentos d where d.colecao = 'stronix_statuses' and d.apagado_em is null and d.tenant_id = a and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_statuses/' || d.doc_id and not exists (select 1 from gestao.etapas x where x.academia_id = d.tenant_id and x.id = d.doc_id and x.doc_atualizado_em is not distinct from d.atualizado_em))
    from unnest(v_academias) as u(a);
  insert into espelho.conferencias_tabelas (dia, academia_id, tabela, medida, no_espelho, na_tabela)
  select p_dia, a, 'etapas', 'valores_que_nao_converteram',
         0,
         (select coalesce(sum(coalesce(jsonb_typeof(d.dados->'funnelId') in ('object', 'array'), false)::int + coalesce(jsonb_typeof(d.dados->'name') in ('object', 'array'), false)::int + ((coalesce(jsonb_typeof(d.dados->'order'), 'null') <> 'null' and d.dados->'order' <> '""'::jsonb) and espelho.inteiro4(d.dados->>'order') is null)::int + coalesce(jsonb_typeof(d.dados->'color') in ('object', 'array'), false)::int + ((coalesce(jsonb_typeof(d.dados->'isSystem'), 'null') <> 'null' and d.dados->'isSystem' <> '""'::jsonb) and espelho.booleano(d.dados->'isSystem') is null)::int + ((coalesce(jsonb_typeof(d.dados->'isEntry'), 'null') <> 'null' and d.dados->'isEntry' <> '""'::jsonb) and espelho.booleano(d.dados->'isEntry') is null)::int), 0) from espelho.documentos d where d.colecao = 'stronix_statuses' and d.apagado_em is null and d.tenant_id = a and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_statuses/' || d.doc_id)
    from unnest(v_academias) as u(a);

  -- origens
  insert into espelho.conferencias_tabelas (dia, academia_id, tabela, medida, no_espelho, na_tabela)
  select p_dia, a, 'origens', 'linhas',
         (select count(*) from espelho.documentos d where d.colecao = 'stronix_sources' and d.apagado_em is null and d.tenant_id = a and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_sources/' || d.doc_id),
         (select count(*) from gestao.origens x where x.academia_id = a)
    from unnest(v_academias) as u(a);
  insert into espelho.conferencias_tabelas (dia, academia_id, tabela, medida, no_espelho, na_tabela)
  select p_dia, a, 'origens', 'desatualizadas',
         0,
         (select count(*) from espelho.documentos d where d.colecao = 'stronix_sources' and d.apagado_em is null and d.tenant_id = a and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_sources/' || d.doc_id and not exists (select 1 from gestao.origens x where x.academia_id = d.tenant_id and x.id = d.doc_id and x.doc_atualizado_em is not distinct from d.atualizado_em))
    from unnest(v_academias) as u(a);
  insert into espelho.conferencias_tabelas (dia, academia_id, tabela, medida, no_espelho, na_tabela)
  select p_dia, a, 'origens', 'valores_que_nao_converteram',
         0,
         (select coalesce(sum(coalesce(jsonb_typeof(d.dados->'name') in ('object', 'array'), false)::int + coalesce(jsonb_typeof(d.dados->'channel') in ('object', 'array'), false)::int + ((coalesce(jsonb_typeof(d.dados->'createdAt'), 'null') <> 'null' and d.dados->'createdAt' <> '""'::jsonb) and espelho.data(d.dados->>'createdAt') is null)::int), 0) from espelho.documentos d where d.colecao = 'stronix_sources' and d.apagado_em is null and d.tenant_id = a and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_sources/' || d.doc_id)
    from unnest(v_academias) as u(a);

  -- motivos_perda
  insert into espelho.conferencias_tabelas (dia, academia_id, tabela, medida, no_espelho, na_tabela)
  select p_dia, a, 'motivos_perda', 'linhas',
         (select count(*) from espelho.documentos d where d.colecao = 'stronix_loss_reasons' and d.apagado_em is null and d.tenant_id = a and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_loss_reasons/' || d.doc_id),
         (select count(*) from gestao.motivos_perda x where x.academia_id = a)
    from unnest(v_academias) as u(a);
  insert into espelho.conferencias_tabelas (dia, academia_id, tabela, medida, no_espelho, na_tabela)
  select p_dia, a, 'motivos_perda', 'desatualizadas',
         0,
         (select count(*) from espelho.documentos d where d.colecao = 'stronix_loss_reasons' and d.apagado_em is null and d.tenant_id = a and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_loss_reasons/' || d.doc_id and not exists (select 1 from gestao.motivos_perda x where x.academia_id = d.tenant_id and x.id = d.doc_id and x.doc_atualizado_em is not distinct from d.atualizado_em))
    from unnest(v_academias) as u(a);
  insert into espelho.conferencias_tabelas (dia, academia_id, tabela, medida, no_espelho, na_tabela)
  select p_dia, a, 'motivos_perda', 'valores_que_nao_converteram',
         0,
         (select coalesce(sum(coalesce(jsonb_typeof(d.dados->'name') in ('object', 'array'), false)::int + coalesce(jsonb_typeof(d.dados->'note') in ('object', 'array'), false)::int + ((coalesce(jsonb_typeof(d.dados->'createdAt'), 'null') <> 'null' and d.dados->'createdAt' <> '""'::jsonb) and espelho.data(d.dados->>'createdAt') is null)::int), 0) from espelho.documentos d where d.colecao = 'stronix_loss_reasons' and d.apagado_em is null and d.tenant_id = a and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_loss_reasons/' || d.doc_id)
    from unnest(v_academias) as u(a);

  -- modalidades
  insert into espelho.conferencias_tabelas (dia, academia_id, tabela, medida, no_espelho, na_tabela)
  select p_dia, a, 'modalidades', 'linhas',
         (select count(*) from espelho.documentos d where d.colecao = 'stronix_modalities' and d.apagado_em is null and d.tenant_id = a and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_modalities/' || d.doc_id),
         (select count(*) from gestao.modalidades x where x.academia_id = a)
    from unnest(v_academias) as u(a);
  insert into espelho.conferencias_tabelas (dia, academia_id, tabela, medida, no_espelho, na_tabela)
  select p_dia, a, 'modalidades', 'desatualizadas',
         0,
         (select count(*) from espelho.documentos d where d.colecao = 'stronix_modalities' and d.apagado_em is null and d.tenant_id = a and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_modalities/' || d.doc_id and not exists (select 1 from gestao.modalidades x where x.academia_id = d.tenant_id and x.id = d.doc_id and x.doc_atualizado_em is not distinct from d.atualizado_em))
    from unnest(v_academias) as u(a);
  insert into espelho.conferencias_tabelas (dia, academia_id, tabela, medida, no_espelho, na_tabela)
  select p_dia, a, 'modalidades', 'valores_que_nao_converteram',
         0,
         (select coalesce(sum(coalesce(jsonb_typeof(d.dados->'name') in ('object', 'array'), false)::int + coalesce(jsonb_typeof(d.dados->'color') in ('object', 'array'), false)::int + ((coalesce(jsonb_typeof(d.dados->'order'), 'null') <> 'null' and d.dados->'order' <> '""'::jsonb) and espelho.inteiro4(d.dados->>'order') is null)::int + ((coalesce(jsonb_typeof(d.dados->'createdAt'), 'null') <> 'null' and d.dados->'createdAt' <> '""'::jsonb) and espelho.data(d.dados->>'createdAt') is null)::int), 0) from espelho.documentos d where d.colecao = 'stronix_modalities' and d.apagado_em is null and d.tenant_id = a and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_modalities/' || d.doc_id)
    from unnest(v_academias) as u(a);

  -- unidades
  insert into espelho.conferencias_tabelas (dia, academia_id, tabela, medida, no_espelho, na_tabela)
  select p_dia, a, 'unidades', 'linhas',
         (select count(*) from espelho.documentos d where d.colecao = 'stronix_units' and d.apagado_em is null and d.tenant_id = a and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_units/' || d.doc_id),
         (select count(*) from gestao.unidades x where x.academia_id = a)
    from unnest(v_academias) as u(a);
  insert into espelho.conferencias_tabelas (dia, academia_id, tabela, medida, no_espelho, na_tabela)
  select p_dia, a, 'unidades', 'desatualizadas',
         0,
         (select count(*) from espelho.documentos d where d.colecao = 'stronix_units' and d.apagado_em is null and d.tenant_id = a and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_units/' || d.doc_id and not exists (select 1 from gestao.unidades x where x.academia_id = d.tenant_id and x.id = d.doc_id and x.doc_atualizado_em is not distinct from d.atualizado_em))
    from unnest(v_academias) as u(a);
  insert into espelho.conferencias_tabelas (dia, academia_id, tabela, medida, no_espelho, na_tabela)
  select p_dia, a, 'unidades', 'valores_que_nao_converteram',
         0,
         (select coalesce(sum(coalesce(jsonb_typeof(d.dados->'name') in ('object', 'array'), false)::int + coalesce(jsonb_typeof(d.dados->'address') in ('object', 'array'), false)::int + ((coalesce(jsonb_typeof(d.dados->'order'), 'null') <> 'null' and d.dados->'order' <> '""'::jsonb) and espelho.inteiro4(d.dados->>'order') is null)::int + ((coalesce(jsonb_typeof(d.dados->'createdAt'), 'null') <> 'null' and d.dados->'createdAt' <> '""'::jsonb) and espelho.data(d.dados->>'createdAt') is null)::int), 0) from espelho.documentos d where d.colecao = 'stronix_units' and d.apagado_em is null and d.tenant_id = a and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_units/' || d.doc_id)
    from unnest(v_academias) as u(a);

  -- dores
  insert into espelho.conferencias_tabelas (dia, academia_id, tabela, medida, no_espelho, na_tabela)
  select p_dia, a, 'dores', 'linhas',
         (select count(*) from espelho.documentos d where d.colecao = 'stronix_dores' and d.apagado_em is null and d.tenant_id = a and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_dores/' || d.doc_id),
         (select count(*) from gestao.dores x where x.academia_id = a)
    from unnest(v_academias) as u(a);
  insert into espelho.conferencias_tabelas (dia, academia_id, tabela, medida, no_espelho, na_tabela)
  select p_dia, a, 'dores', 'desatualizadas',
         0,
         (select count(*) from espelho.documentos d where d.colecao = 'stronix_dores' and d.apagado_em is null and d.tenant_id = a and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_dores/' || d.doc_id and not exists (select 1 from gestao.dores x where x.academia_id = d.tenant_id and x.id = d.doc_id and x.doc_atualizado_em is not distinct from d.atualizado_em))
    from unnest(v_academias) as u(a);
  insert into espelho.conferencias_tabelas (dia, academia_id, tabela, medida, no_espelho, na_tabela)
  select p_dia, a, 'dores', 'valores_que_nao_converteram',
         0,
         (select coalesce(sum(coalesce(jsonb_typeof(d.dados->'name') in ('object', 'array'), false)::int + coalesce(jsonb_typeof(d.dados->'description') in ('object', 'array'), false)::int + ((coalesce(jsonb_typeof(d.dados->'order'), 'null') <> 'null' and d.dados->'order' <> '""'::jsonb) and espelho.inteiro4(d.dados->>'order') is null)::int + ((coalesce(jsonb_typeof(d.dados->'createdAt'), 'null') <> 'null' and d.dados->'createdAt' <> '""'::jsonb) and espelho.data(d.dados->>'createdAt') is null)::int), 0) from espelho.documentos d where d.colecao = 'stronix_dores' and d.apagado_em is null and d.tenant_id = a and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_dores/' || d.doc_id)
    from unnest(v_academias) as u(a);

  -- etiquetas
  insert into espelho.conferencias_tabelas (dia, academia_id, tabela, medida, no_espelho, na_tabela)
  select p_dia, a, 'etiquetas', 'linhas',
         (select count(*) from espelho.documentos d where d.colecao = 'stronix_tags' and d.apagado_em is null and d.tenant_id = a and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_tags/' || d.doc_id),
         (select count(*) from gestao.etiquetas x where x.academia_id = a)
    from unnest(v_academias) as u(a);
  insert into espelho.conferencias_tabelas (dia, academia_id, tabela, medida, no_espelho, na_tabela)
  select p_dia, a, 'etiquetas', 'desatualizadas',
         0,
         (select count(*) from espelho.documentos d where d.colecao = 'stronix_tags' and d.apagado_em is null and d.tenant_id = a and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_tags/' || d.doc_id and not exists (select 1 from gestao.etiquetas x where x.academia_id = d.tenant_id and x.id = d.doc_id and x.doc_atualizado_em is not distinct from d.atualizado_em))
    from unnest(v_academias) as u(a);
  insert into espelho.conferencias_tabelas (dia, academia_id, tabela, medida, no_espelho, na_tabela)
  select p_dia, a, 'etiquetas', 'valores_que_nao_converteram',
         0,
         (select coalesce(sum(coalesce(jsonb_typeof(d.dados->'name') in ('object', 'array'), false)::int + coalesce(jsonb_typeof(d.dados->'color') in ('object', 'array'), false)::int + coalesce(jsonb_typeof(d.dados->'description') in ('object', 'array'), false)::int + ((coalesce(jsonb_typeof(d.dados->'createdAt'), 'null') <> 'null' and d.dados->'createdAt' <> '""'::jsonb) and espelho.data(d.dados->>'createdAt') is null)::int), 0) from espelho.documentos d where d.colecao = 'stronix_tags' and d.apagado_em is null and d.tenant_id = a and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_tags/' || d.doc_id)
    from unnest(v_academias) as u(a);

  -- planos
  insert into espelho.conferencias_tabelas (dia, academia_id, tabela, medida, no_espelho, na_tabela)
  select p_dia, a, 'planos', 'linhas',
         (select count(*) from espelho.documentos d where d.colecao = 'stronix_planos' and d.apagado_em is null and d.tenant_id = a and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_planos/' || d.doc_id),
         (select count(*) from gestao.planos x where x.academia_id = a)
    from unnest(v_academias) as u(a);
  insert into espelho.conferencias_tabelas (dia, academia_id, tabela, medida, no_espelho, na_tabela)
  select p_dia, a, 'planos', 'desatualizadas',
         0,
         (select count(*) from espelho.documentos d where d.colecao = 'stronix_planos' and d.apagado_em is null and d.tenant_id = a and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_planos/' || d.doc_id and not exists (select 1 from gestao.planos x where x.academia_id = d.tenant_id and x.id = d.doc_id and x.doc_atualizado_em is not distinct from d.atualizado_em))
    from unnest(v_academias) as u(a);
  insert into espelho.conferencias_tabelas (dia, academia_id, tabela, medida, no_espelho, na_tabela)
  select p_dia, a, 'planos', 'valores_que_nao_converteram',
         0,
         (select coalesce(sum(coalesce(jsonb_typeof(d.dados->'name') in ('object', 'array'), false)::int + ((coalesce(jsonb_typeof(d.dados->'active'), 'null') <> 'null' and d.dados->'active' <> '""'::jsonb) and espelho.booleano(d.dados->'active') is null)::int + ((coalesce(jsonb_typeof(d.dados->'durationMonths'), 'null') <> 'null' and d.dados->'durationMonths' <> '""'::jsonb) and espelho.numero(d.dados->>'durationMonths') is null)::int + ((coalesce(jsonb_typeof(d.dados->'value'), 'null') <> 'null' and d.dados->'value' <> '""'::jsonb) and round(espelho.numero(d.dados->>'value') * 100)::bigint is null)::int + ((coalesce(jsonb_typeof(d.dados->'order'), 'null') <> 'null' and d.dados->'order' <> '""'::jsonb) and espelho.inteiro4(d.dados->>'order') is null)::int + coalesce(jsonb_typeof(d.dados->'tipo') in ('object', 'array'), false)::int + coalesce(jsonb_typeof(d.dados->'modalityId') in ('object', 'array'), false)::int + ((coalesce(jsonb_typeof(d.dados->'modalityIds'), 'null') <> 'null' and d.dados->'modalityIds' <> '""'::jsonb) and espelho.textos(d.dados->'modalityIds') is null)::int + ((coalesce(jsonb_typeof(d.dados->'parcelasCartao'), 'null') <> 'null' and d.dados->'parcelasCartao' <> '""'::jsonb) and espelho.inteiro4(d.dados->>'parcelasCartao') is null)::int + ((coalesce(jsonb_typeof(d.dados->'geraComissao'), 'null') <> 'null' and d.dados->'geraComissao' <> '""'::jsonb) and espelho.booleano(d.dados->'geraComissao') is null)::int + ((coalesce(jsonb_typeof(d.dados->'percentualMeta'), 'null') <> 'null' and d.dados->'percentualMeta' <> '""'::jsonb) and espelho.numero(d.dados->>'percentualMeta') is null)::int + ((coalesce(jsonb_typeof(d.dados->'adicionaisAceitos'), 'null') <> 'null' and d.dados->'adicionaisAceitos' <> '""'::jsonb) and espelho.textos(d.dados->'adicionaisAceitos') is null)::int + ((coalesce(jsonb_typeof(d.dados->'createdAt'), 'null') <> 'null' and d.dados->'createdAt' <> '""'::jsonb) and espelho.data(d.dados->>'createdAt') is null)::int), 0) from espelho.documentos d where d.colecao = 'stronix_planos' and d.apagado_em is null and d.tenant_id = a and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_planos/' || d.doc_id)
    from unnest(v_academias) as u(a);

  -- leads
  insert into espelho.conferencias_tabelas (dia, academia_id, tabela, medida, no_espelho, na_tabela)
  select p_dia, a, 'leads', 'linhas',
         (select count(*) from espelho.documentos d where d.colecao = 'stronix_leads' and d.apagado_em is null and d.tenant_id = a and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_leads/' || d.doc_id),
         (select count(*) from gestao.leads x where x.academia_id = a)
    from unnest(v_academias) as u(a);
  insert into espelho.conferencias_tabelas (dia, academia_id, tabela, medida, no_espelho, na_tabela)
  select p_dia, a, 'leads', 'desatualizadas',
         0,
         (select count(*) from espelho.documentos d where d.colecao = 'stronix_leads' and d.apagado_em is null and d.tenant_id = a and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_leads/' || d.doc_id and not exists (select 1 from gestao.leads x where x.academia_id = d.tenant_id and x.id = d.doc_id and x.doc_atualizado_em is not distinct from d.atualizado_em))
    from unnest(v_academias) as u(a);
  insert into espelho.conferencias_tabelas (dia, academia_id, tabela, medida, no_espelho, na_tabela)
  select p_dia, a, 'leads', 'valores_que_nao_converteram',
         0,
         (select coalesce(sum(coalesce(jsonb_typeof(d.dados->'name') in ('object', 'array'), false)::int + coalesce(jsonb_typeof(d.dados->'whatsapp') in ('object', 'array'), false)::int + coalesce(jsonb_typeof(d.dados->'email') in ('object', 'array'), false)::int + coalesce(jsonb_typeof(d.dados->'cpf') in ('object', 'array'), false)::int + coalesce(jsonb_typeof(d.dados->'rg') in ('object', 'array'), false)::int + coalesce(jsonb_typeof(d.dados->'sexo') in ('object', 'array'), false)::int + ((coalesce(jsonb_typeof(d.dados->'birthDate'), 'null') <> 'null' and d.dados->'birthDate' <> '""'::jsonb) and espelho.dia(d.dados->>'birthDate') is null)::int + coalesce(jsonb_typeof(d.dados->'birthMonthDay') in ('object', 'array'), false)::int + coalesce(jsonb_typeof(d.dados->'funnelId') in ('object', 'array'), false)::int + coalesce(jsonb_typeof(d.dados->'status') in ('object', 'array'), false)::int + ((coalesce(jsonb_typeof(d.dados->'statusEnteredAt'), 'null') <> 'null' and d.dados->'statusEnteredAt' <> '""'::jsonb) and espelho.data(d.dados->>'statusEnteredAt') is null)::int + coalesce(jsonb_typeof(d.dados->'source') in ('object', 'array'), false)::int + coalesce(jsonb_typeof(d.dados->'dor') in ('object', 'array'), false)::int + coalesce(jsonb_typeof(d.dados->'modalidade') in ('object', 'array'), false)::int + ((coalesce(jsonb_typeof(d.dados->'tags'), 'null') <> 'null' and d.dados->'tags' <> '""'::jsonb) and espelho.textos(d.dados->'tags') is null)::int + coalesce(jsonb_typeof(d.dados->'observation') in ('object', 'array'), false)::int + coalesce(jsonb_typeof(d.dados->'lifecycleBucket') in ('object', 'array'), false)::int + coalesce(jsonb_typeof(d.dados->'lifecycleStage') in ('object', 'array'), false)::int + coalesce(jsonb_typeof(d.dados->'consultantId') in ('object', 'array'), false)::int + coalesce(jsonb_typeof(d.dados->'consultantName') in ('object', 'array'), false)::int + coalesce(jsonb_typeof(d.dados->'consultantAuthUid') in ('object', 'array'), false)::int + coalesce(jsonb_typeof(d.dados->'professorId') in ('object', 'array'), false)::int + coalesce(jsonb_typeof(d.dados->'professorName') in ('object', 'array'), false)::int + ((coalesce(jsonb_typeof(d.dados->'isConverted'), 'null') <> 'null' and d.dados->'isConverted' <> '""'::jsonb) and espelho.booleano(d.dados->'isConverted') is null)::int + ((coalesce(jsonb_typeof(d.dados->'convertedAt'), 'null') <> 'null' and d.dados->'convertedAt' <> '""'::jsonb) and espelho.data(d.dados->>'convertedAt') is null)::int + ((coalesce(jsonb_typeof(d.dados->'clienteSince'), 'null') <> 'null' and d.dados->'clienteSince' <> '""'::jsonb) and espelho.data(d.dados->>'clienteSince') is null)::int + ((coalesce(jsonb_typeof(d.dados->'lostAt'), 'null') <> 'null' and d.dados->'lostAt' <> '""'::jsonb) and espelho.data(d.dados->>'lostAt') is null)::int + coalesce(jsonb_typeof(d.dados->'lossReason') in ('object', 'array'), false)::int + ((coalesce(jsonb_typeof(d.dados->'createdAt'), 'null') <> 'null' and d.dados->'createdAt' <> '""'::jsonb) and espelho.data(d.dados->>'createdAt') is null)::int + ((coalesce(jsonb_typeof(d.dados->'lastInteractionAt'), 'null') <> 'null' and d.dados->'lastInteractionAt' <> '""'::jsonb) and espelho.data(d.dados->>'lastInteractionAt') is null)::int + ((coalesce(jsonb_typeof(d.dados->'interactionsCount'), 'null') <> 'null' and d.dados->'interactionsCount' <> '""'::jsonb) and espelho.inteiro4(d.dados->>'interactionsCount') is null)::int + ((coalesce(jsonb_typeof(d.dados->'nextFollowUp'), 'null') <> 'null' and d.dados->'nextFollowUp' <> '""'::jsonb) and espelho.data(d.dados->>'nextFollowUp') is null)::int + coalesce(jsonb_typeof(d.dados->'nextFollowUpType') in ('object', 'array'), false)::int + coalesce(jsonb_typeof(d.dados->'appointmentType') in ('object', 'array'), false)::int + ((coalesce(jsonb_typeof(d.dados->'appointmentScheduledFor'), 'null') <> 'null' and d.dados->'appointmentScheduledFor' <> '""'::jsonb) and espelho.data(d.dados->>'appointmentScheduledFor') is null)::int + coalesce(jsonb_typeof(d.dados->'appointmentOutcome') in ('object', 'array'), false)::int + coalesce(jsonb_typeof(d.dados->'currentContractId') in ('object', 'array'), false)::int + coalesce(jsonb_typeof(d.dados->'currentContractStatus') in ('object', 'array'), false)::int + ((coalesce(jsonb_typeof(d.dados->'currentContractStartsAt'), 'null') <> 'null' and d.dados->'currentContractStartsAt' <> '""'::jsonb) and espelho.data(d.dados->>'currentContractStartsAt') is null)::int + ((coalesce(jsonb_typeof(d.dados->'currentContractEndsAt'), 'null') <> 'null' and d.dados->'currentContractEndsAt' <> '""'::jsonb) and espelho.data(d.dados->>'currentContractEndsAt') is null)::int + ((coalesce(jsonb_typeof(d.dados->'currentContractValue'), 'null') <> 'null' and d.dados->'currentContractValue' <> '""'::jsonb) and round(espelho.numero(d.dados->>'currentContractValue') * 100)::bigint is null)::int + coalesce(jsonb_typeof(d.dados->'currentPlanName') in ('object', 'array'), false)::int + ((coalesce(jsonb_typeof(d.dados->'isMinor'), 'null') <> 'null' and d.dados->'isMinor' <> '""'::jsonb) and espelho.booleano(d.dados->'isMinor') is null)::int + coalesce(jsonb_typeof(d.dados->'referredById') in ('object', 'array'), false)::int + coalesce(jsonb_typeof(d.dados->'referredByName') in ('object', 'array'), false)::int + ((coalesce(jsonb_typeof(d.dados->'referredAt'), 'null') <> 'null' and d.dados->'referredAt' <> '""'::jsonb) and espelho.data(d.dados->>'referredAt') is null)::int + coalesce(jsonb_typeof(d.dados->'photoUrl') in ('object', 'array'), false)::int + coalesce(jsonb_typeof(d.dados->'zapMatchKey') in ('object', 'array'), false)::int + coalesce(jsonb_typeof(d.dados->'cpfDigits') in ('object', 'array'), false)::int + coalesce(jsonb_typeof(d.dados->'whatsappDigits') in ('object', 'array'), false)::int + ((coalesce(jsonb_typeof(d.dados->'teste'), 'null') <> 'null' and d.dados->'teste' <> '""'::jsonb) and espelho.booleano(d.dados->'teste') is null)::int + coalesce(jsonb_typeof(d.dados->'importBatchId') in ('object', 'array'), false)::int), 0) from espelho.documentos d where d.colecao = 'stronix_leads' and d.apagado_em is null and d.tenant_id = a and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_leads/' || d.doc_id)
    from unnest(v_academias) as u(a);

  -- interacoes
  insert into espelho.conferencias_tabelas (dia, academia_id, tabela, medida, no_espelho, na_tabela)
  select p_dia, a, 'interacoes', 'linhas',
         (select count(*) from espelho.documentos d where d.colecao = 'stronix_interactions' and d.apagado_em is null and d.tenant_id = a and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_interactions/' || d.doc_id),
         (select count(*) from gestao.interacoes x where x.academia_id = a)
    from unnest(v_academias) as u(a);
  insert into espelho.conferencias_tabelas (dia, academia_id, tabela, medida, no_espelho, na_tabela)
  select p_dia, a, 'interacoes', 'desatualizadas',
         0,
         (select count(*) from espelho.documentos d where d.colecao = 'stronix_interactions' and d.apagado_em is null and d.tenant_id = a and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_interactions/' || d.doc_id and not exists (select 1 from gestao.interacoes x where x.academia_id = d.tenant_id and x.id = d.doc_id and x.doc_atualizado_em is not distinct from d.atualizado_em))
    from unnest(v_academias) as u(a);
  insert into espelho.conferencias_tabelas (dia, academia_id, tabela, medida, no_espelho, na_tabela)
  select p_dia, a, 'interacoes', 'valores_que_nao_converteram',
         0,
         (select coalesce(sum(coalesce(jsonb_typeof(d.dados->'leadId') in ('object', 'array'), false)::int + coalesce(jsonb_typeof(d.dados->'type') in ('object', 'array'), false)::int + coalesce(jsonb_typeof(d.dados->'text') in ('object', 'array'), false)::int + ((coalesce(jsonb_typeof(d.dados->'createdAt'), 'null') <> 'null' and d.dados->'createdAt' <> '""'::jsonb) and espelho.data(d.dados->>'createdAt') is null)::int + coalesce(jsonb_typeof(d.dados->'actorId') in ('object', 'array'), false)::int + coalesce(jsonb_typeof(d.dados->'actorAuthUid') in ('object', 'array'), false)::int + coalesce(jsonb_typeof(d.dados->'consultantName') in ('object', 'array'), false)::int + coalesce(jsonb_typeof(d.dados->'leadConsultantId') in ('object', 'array'), false)::int + coalesce(jsonb_typeof(d.dados->'leadConsultantAuthUid') in ('object', 'array'), false)::int + coalesce(jsonb_typeof(d.dados->'volumeKind') in ('object', 'array'), false)::int + coalesce(jsonb_typeof(d.dados->'dailyGoalCategory') in ('object', 'array'), false)::int + coalesce(jsonb_typeof(d.dados->'goalOwnerId') in ('object', 'array'), false)::int + coalesce(jsonb_typeof(d.dados->'fromStatus') in ('object', 'array'), false)::int + coalesce(jsonb_typeof(d.dados->'toStatus') in ('object', 'array'), false)::int + coalesce(jsonb_typeof(d.dados->'funnelId') in ('object', 'array'), false)::int + coalesce(jsonb_typeof(d.dados->'fromFunnelId') in ('object', 'array'), false)::int + coalesce(jsonb_typeof(d.dados->'appointmentOutcome') in ('object', 'array'), false)::int + coalesce(jsonb_typeof(d.dados->'via') in ('object', 'array'), false)::int + ((coalesce(jsonb_typeof(d.dados->'rescheduledFor'), 'null') <> 'null' and d.dados->'rescheduledFor' <> '""'::jsonb) and espelho.data(d.dados->>'rescheduledFor') is null)::int + ((coalesce(jsonb_typeof(d.dados->'batchSeq'), 'null') <> 'null' and d.dados->'batchSeq' <> '""'::jsonb) and espelho.inteiro4(d.dados->>'batchSeq') is null)::int + coalesce(jsonb_typeof(d.dados->'importBatchId') in ('object', 'array'), false)::int), 0) from espelho.documentos d where d.colecao = 'stronix_interactions' and d.apagado_em is null and d.tenant_id = a and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_interactions/' || d.doc_id)
    from unnest(v_academias) as u(a);

  -- contratos
  insert into espelho.conferencias_tabelas (dia, academia_id, tabela, medida, no_espelho, na_tabela)
  select p_dia, a, 'contratos', 'linhas',
         (select count(*) from espelho.documentos d where d.colecao = 'stronix_contratos' and d.apagado_em is null and d.tenant_id = a and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_contratos/' || d.doc_id),
         (select count(*) from gestao.contratos x where x.academia_id = a)
    from unnest(v_academias) as u(a);
  insert into espelho.conferencias_tabelas (dia, academia_id, tabela, medida, no_espelho, na_tabela)
  select p_dia, a, 'contratos', 'desatualizadas',
         0,
         (select count(*) from espelho.documentos d where d.colecao = 'stronix_contratos' and d.apagado_em is null and d.tenant_id = a and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_contratos/' || d.doc_id and not exists (select 1 from gestao.contratos x where x.academia_id = d.tenant_id and x.id = d.doc_id and x.doc_atualizado_em is not distinct from d.atualizado_em))
    from unnest(v_academias) as u(a);
  insert into espelho.conferencias_tabelas (dia, academia_id, tabela, medida, no_espelho, na_tabela)
  select p_dia, a, 'contratos', 'valores_que_nao_converteram',
         0,
         (select coalesce(sum(coalesce(jsonb_typeof(d.dados->'leadId') in ('object', 'array'), false)::int + coalesce(jsonb_typeof(d.dados->'leadName') in ('object', 'array'), false)::int + coalesce(jsonb_typeof(d.dados->'planId') in ('object', 'array'), false)::int + coalesce(jsonb_typeof(d.dados->'planName') in ('object', 'array'), false)::int + ((coalesce(jsonb_typeof(d.dados->'value'), 'null') <> 'null' and d.dados->'value' <> '""'::jsonb) and round(espelho.numero(d.dados->>'value') * 100)::bigint is null)::int + ((coalesce(jsonb_typeof(d.dados->'listValue'), 'null') <> 'null' and d.dados->'listValue' <> '""'::jsonb) and round(espelho.numero(d.dados->>'listValue') * 100)::bigint is null)::int + ((coalesce(jsonb_typeof(d.dados->'durationMonths'), 'null') <> 'null' and d.dados->'durationMonths' <> '""'::jsonb) and espelho.numero(d.dados->>'durationMonths') is null)::int + coalesce(jsonb_typeof(d.dados->'status') in ('object', 'array'), false)::int + ((coalesce(jsonb_typeof(d.dados->'createdAt'), 'null') <> 'null' and d.dados->'createdAt' <> '""'::jsonb) and espelho.data(d.dados->>'createdAt') is null)::int + ((coalesce(jsonb_typeof(d.dados->'startsAt'), 'null') <> 'null' and d.dados->'startsAt' <> '""'::jsonb) and espelho.data(d.dados->>'startsAt') is null)::int + ((coalesce(jsonb_typeof(d.dados->'endsAt'), 'null') <> 'null' and d.dados->'endsAt' <> '""'::jsonb) and espelho.data(d.dados->>'endsAt') is null)::int + ((coalesce(jsonb_typeof(d.dados->'originalEndsAt'), 'null') <> 'null' and d.dados->'originalEndsAt' <> '""'::jsonb) and espelho.data(d.dados->>'originalEndsAt') is null)::int + ((coalesce(jsonb_typeof(d.dados->'cancelledAt'), 'null') <> 'null' and d.dados->'cancelledAt' <> '""'::jsonb) and espelho.data(d.dados->>'cancelledAt') is null)::int + coalesce(jsonb_typeof(d.dados->'cancelReason') in ('object', 'array'), false)::int + coalesce(jsonb_typeof(d.dados->'cancelNote') in ('object', 'array'), false)::int + ((coalesce(jsonb_typeof(d.dados->'pausedAt'), 'null') <> 'null' and d.dados->'pausedAt' <> '""'::jsonb) and espelho.data(d.dados->>'pausedAt') is null)::int + coalesce(jsonb_typeof(d.dados->'pauseReason') in ('object', 'array'), false)::int + ((coalesce(jsonb_typeof(d.dados->'pausedDaysTotal'), 'null') <> 'null' and d.dados->'pausedDaysTotal' <> '""'::jsonb) and espelho.inteiro4(d.dados->>'pausedDaysTotal') is null)::int + ((coalesce(jsonb_typeof(d.dados->'resumedAt'), 'null') <> 'null' and d.dados->'resumedAt' <> '""'::jsonb) and espelho.data(d.dados->>'resumedAt') is null)::int + coalesce(jsonb_typeof(d.dados->'renewedFromId') in ('object', 'array'), false)::int + coalesce(jsonb_typeof(d.dados->'shortenedById') in ('object', 'array'), false)::int + ((coalesce(jsonb_typeof(d.dados->'seamless'), 'null') <> 'null' and d.dados->'seamless' <> '""'::jsonb) and espelho.booleano(d.dados->'seamless') is null)::int + ((coalesce(jsonb_typeof(d.dados->'closedFromUpgrade'), 'null') <> 'null' and d.dados->'closedFromUpgrade' <> '""'::jsonb) and espelho.booleano(d.dados->'closedFromUpgrade') is null)::int + coalesce(jsonb_typeof(d.dados->'discountMode') in ('object', 'array'), false)::int + ((coalesce(jsonb_typeof(d.dados->'discountValue'), 'null') <> 'null' and d.dados->'discountValue' <> '""'::jsonb) and round(espelho.numero(d.dados->>'discountValue') * 100)::bigint is null)::int + coalesce(jsonb_typeof(d.dados->'discountReason') in ('object', 'array'), false)::int + coalesce(jsonb_typeof(d.dados->'consultantId') in ('object', 'array'), false)::int + coalesce(jsonb_typeof(d.dados->'consultantName') in ('object', 'array'), false)::int + coalesce(jsonb_typeof(d.dados->'consultantAuthUid') in ('object', 'array'), false)::int + ((coalesce(jsonb_typeof(d.dados->'parcelasRegra'), 'null') <> 'null' and d.dados->'parcelasRegra' <> '""'::jsonb) and espelho.inteiro4(d.dados->>'parcelasRegra') is null)::int + ((coalesce(jsonb_typeof(d.dados->'teste'), 'null') <> 'null' and d.dados->'teste' <> '""'::jsonb) and espelho.booleano(d.dados->'teste') is null)::int + coalesce(jsonb_typeof(d.dados->'importBatchId') in ('object', 'array'), false)::int + ((coalesce(jsonb_typeof(d.dados->'updatedAt'), 'null') <> 'null' and d.dados->'updatedAt' <> '""'::jsonb) and espelho.data(d.dados->>'updatedAt') is null)::int), 0) from espelho.documentos d where d.colecao = 'stronix_contratos' and d.apagado_em is null and d.tenant_id = a and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_contratos/' || d.doc_id)
    from unnest(v_academias) as u(a);
  insert into espelho.conferencias_tabelas (dia, academia_id, tabela, medida, no_espelho, na_tabela)
  select p_dia, a, 'contratos', 'soma_valor_centavos',
         (select coalesce(sum(round(espelho.numero(d.dados->>'value') * 100)::bigint), 0) from espelho.documentos d where d.colecao = 'stronix_contratos' and d.apagado_em is null and d.tenant_id = a and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_contratos/' || d.doc_id),
         (select coalesce(sum(x.valor_centavos), 0) from gestao.contratos x where x.academia_id = a)
    from unnest(v_academias) as u(a);

  -- titulos
  insert into espelho.conferencias_tabelas (dia, academia_id, tabela, medida, no_espelho, na_tabela)
  select p_dia, a, 'titulos', 'linhas',
         (select count(*) from espelho.documentos d where d.colecao = 'stronix_titulos' and d.apagado_em is null and d.tenant_id = a and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_titulos/' || d.doc_id),
         (select count(*) from gestao.titulos x where x.academia_id = a)
    from unnest(v_academias) as u(a);
  insert into espelho.conferencias_tabelas (dia, academia_id, tabela, medida, no_espelho, na_tabela)
  select p_dia, a, 'titulos', 'desatualizadas',
         0,
         (select count(*) from espelho.documentos d where d.colecao = 'stronix_titulos' and d.apagado_em is null and d.tenant_id = a and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_titulos/' || d.doc_id and not exists (select 1 from gestao.titulos x where x.academia_id = d.tenant_id and x.id = d.doc_id and x.doc_atualizado_em is not distinct from d.atualizado_em))
    from unnest(v_academias) as u(a);
  insert into espelho.conferencias_tabelas (dia, academia_id, tabela, medida, no_espelho, na_tabela)
  select p_dia, a, 'titulos', 'valores_que_nao_converteram',
         0,
         (select coalesce(sum(coalesce(jsonb_typeof(d.dados->'leadId') in ('object', 'array'), false)::int + coalesce(jsonb_typeof(d.dados->'contratoId') in ('object', 'array'), false)::int + coalesce(jsonb_typeof(d.dados->'rotulo') in ('object', 'array'), false)::int + ((coalesce(jsonb_typeof(d.dados->'ordem'), 'null') <> 'null' and d.dados->'ordem' <> '""'::jsonb) and espelho.inteiro4(d.dados->>'ordem') is null)::int + ((coalesce(jsonb_typeof(d.dados->'valorCentavos'), 'null') <> 'null' and d.dados->'valorCentavos' <> '""'::jsonb) and espelho.inteiro(d.dados->>'valorCentavos') is null)::int + ((coalesce(jsonb_typeof(d.dados->'vencimento'), 'null') <> 'null' and d.dados->'vencimento' <> '""'::jsonb) and espelho.dia(d.dados->>'vencimento') is null)::int + coalesce(jsonb_typeof(d.dados->'status') in ('object', 'array'), false)::int + coalesce(jsonb_typeof(d.dados->'origem') in ('object', 'array'), false)::int + coalesce(jsonb_typeof(d.dados->'descricao') in ('object', 'array'), false)::int + coalesce(jsonb_typeof(d.dados->'restanteDe') in ('object', 'array'), false)::int + coalesce(jsonb_typeof(d.dados->'restanteId') in ('object', 'array'), false)::int + coalesce(jsonb_typeof(d.dados->'donoAuthUid') in ('object', 'array'), false)::int + coalesce(jsonb_typeof(d.dados->'criadoPorId') in ('object', 'array'), false)::int + coalesce(jsonb_typeof(d.dados->'criadoPorNome') in ('object', 'array'), false)::int + ((coalesce(jsonb_typeof(d.dados->'criadoEm'), 'null') <> 'null' and d.dados->'criadoEm' <> '""'::jsonb) and espelho.data(d.dados->>'criadoEm') is null)::int + ((coalesce(jsonb_typeof(d.dados->'estornadoMeses'), 'null') <> 'null' and d.dados->'estornadoMeses' <> '""'::jsonb) and espelho.textos(d.dados->'estornadoMeses') is null)::int + coalesce(jsonb_typeof(d.dados->'renegociacaoId') in ('object', 'array'), false)::int + ((coalesce(jsonb_typeof(d.dados->'renegociadoDe'), 'null') <> 'null' and d.dados->'renegociadoDe' <> '""'::jsonb) and espelho.textos(d.dados->'renegociadoDe') is null)::int + coalesce(jsonb_typeof(d.dados->'renegociadoPara') in ('object', 'array'), false)::int), 0) from espelho.documentos d where d.colecao = 'stronix_titulos' and d.apagado_em is null and d.tenant_id = a and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_titulos/' || d.doc_id)
    from unnest(v_academias) as u(a);
  insert into espelho.conferencias_tabelas (dia, academia_id, tabela, medida, no_espelho, na_tabela)
  select p_dia, a, 'titulos', 'soma_valor_centavos',
         (select coalesce(sum(espelho.inteiro(d.dados->>'valorCentavos')), 0) from espelho.documentos d where d.colecao = 'stronix_titulos' and d.apagado_em is null and d.tenant_id = a and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_titulos/' || d.doc_id),
         (select coalesce(sum(x.valor_centavos), 0) from gestao.titulos x where x.academia_id = a)
    from unnest(v_academias) as u(a);

  -- comprovantes
  insert into espelho.conferencias_tabelas (dia, academia_id, tabela, medida, no_espelho, na_tabela)
  select p_dia, a, 'comprovantes', 'linhas',
         (select count(*) from espelho.documentos d where d.colecao = 'stronix_comprovantes' and d.apagado_em is null and d.tenant_id = a and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_comprovantes/' || d.doc_id),
         (select count(*) from gestao.comprovantes x where x.academia_id = a)
    from unnest(v_academias) as u(a);
  insert into espelho.conferencias_tabelas (dia, academia_id, tabela, medida, no_espelho, na_tabela)
  select p_dia, a, 'comprovantes', 'desatualizadas',
         0,
         (select count(*) from espelho.documentos d where d.colecao = 'stronix_comprovantes' and d.apagado_em is null and d.tenant_id = a and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_comprovantes/' || d.doc_id and not exists (select 1 from gestao.comprovantes x where x.academia_id = d.tenant_id and x.id = d.doc_id and x.doc_atualizado_em is not distinct from d.atualizado_em))
    from unnest(v_academias) as u(a);
  insert into espelho.conferencias_tabelas (dia, academia_id, tabela, medida, no_espelho, na_tabela)
  select p_dia, a, 'comprovantes', 'valores_que_nao_converteram',
         0,
         (select coalesce(sum(coalesce(jsonb_typeof(d.dados->'codigo') in ('object', 'array'), false)::int + coalesce(jsonb_typeof(d.dados->'status') in ('object', 'array'), false)::int + coalesce(jsonb_typeof(d.dados->'leadId') in ('object', 'array'), false)::int + coalesce(jsonb_typeof(d.dados->'contratoId') in ('object', 'array'), false)::int + coalesce(jsonb_typeof(d.dados->'aluno') in ('object', 'array'), false)::int + coalesce(jsonb_typeof(d.dados->'plano') in ('object', 'array'), false)::int + ((coalesce(jsonb_typeof(d.dados->'data'), 'null') <> 'null' and d.dados->'data' <> '""'::jsonb) and espelho.dia(d.dados->>'data') is null)::int + coalesce(jsonb_typeof(d.dados->'forma') in ('object', 'array'), false)::int + ((coalesce(jsonb_typeof(d.dados->'totalCentavos'), 'null') <> 'null' and d.dados->'totalCentavos' <> '""'::jsonb) and espelho.inteiro(d.dados->>'totalCentavos') is null)::int + ((coalesce(jsonb_typeof(d.dados->'vezesCartao'), 'null') <> 'null' and d.dados->'vezesCartao' <> '""'::jsonb) and espelho.inteiro4(d.dados->>'vezesCartao') is null)::int + coalesce(jsonb_typeof(d.dados->'bandeira') in ('object', 'array'), false)::int + coalesce(jsonb_typeof(d.dados->'autorizacao') in ('object', 'array'), false)::int + coalesce(jsonb_typeof(d.dados->'nsu') in ('object', 'array'), false)::int + ((coalesce(jsonb_typeof(d.dados->'tituloIds'), 'null') <> 'null' and d.dados->'tituloIds' <> '""'::jsonb) and espelho.textos(d.dados->'tituloIds') is null)::int + coalesce(jsonb_typeof(d.dados->'donoAuthUid') in ('object', 'array'), false)::int + coalesce(jsonb_typeof(d.dados->'recebidoPorId') in ('object', 'array'), false)::int + coalesce(jsonb_typeof(d.dados->'recebidoPorNome') in ('object', 'array'), false)::int + ((coalesce(jsonb_typeof(d.dados->'criadoEm'), 'null') <> 'null' and d.dados->'criadoEm' <> '""'::jsonb) and espelho.data(d.dados->>'criadoEm') is null)::int), 0) from espelho.documentos d where d.colecao = 'stronix_comprovantes' and d.apagado_em is null and d.tenant_id = a and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_comprovantes/' || d.doc_id)
    from unnest(v_academias) as u(a);
  insert into espelho.conferencias_tabelas (dia, academia_id, tabela, medida, no_espelho, na_tabela)
  select p_dia, a, 'comprovantes', 'soma_total_centavos',
         (select coalesce(sum(espelho.inteiro(d.dados->>'totalCentavos')), 0) from espelho.documentos d where d.colecao = 'stronix_comprovantes' and d.apagado_em is null and d.tenant_id = a and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_comprovantes/' || d.doc_id),
         (select coalesce(sum(x.total_centavos), 0) from gestao.comprovantes x where x.academia_id = a)
    from unnest(v_academias) as u(a);

  -- agendamentos
  insert into espelho.conferencias_tabelas (dia, academia_id, tabela, medida, no_espelho, na_tabela)
  select p_dia, a, 'agendamentos', 'linhas',
         (select count(*) from espelho.documentos d where d.colecao = 'stronix_aulas' and d.apagado_em is null and d.tenant_id = a and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_aulas/' || d.doc_id),
         (select count(*) from gestao.agendamentos x where x.academia_id = a)
    from unnest(v_academias) as u(a);
  insert into espelho.conferencias_tabelas (dia, academia_id, tabela, medida, no_espelho, na_tabela)
  select p_dia, a, 'agendamentos', 'desatualizadas',
         0,
         (select count(*) from espelho.documentos d where d.colecao = 'stronix_aulas' and d.apagado_em is null and d.tenant_id = a and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_aulas/' || d.doc_id and not exists (select 1 from gestao.agendamentos x where x.academia_id = d.tenant_id and x.id = d.doc_id and x.doc_atualizado_em is not distinct from d.atualizado_em))
    from unnest(v_academias) as u(a);
  insert into espelho.conferencias_tabelas (dia, academia_id, tabela, medida, no_espelho, na_tabela)
  select p_dia, a, 'agendamentos', 'valores_que_nao_converteram',
         0,
         (select coalesce(sum(coalesce(jsonb_typeof(d.dados->'leadId') in ('object', 'array'), false)::int + coalesce(jsonb_typeof(d.dados->'leadName') in ('object', 'array'), false)::int + coalesce(jsonb_typeof(d.dados->'type') in ('object', 'array'), false)::int + coalesce(jsonb_typeof(d.dados->'status') in ('object', 'array'), false)::int + ((coalesce(jsonb_typeof(d.dados->'scheduledFor'), 'null') <> 'null' and d.dados->'scheduledFor' <> '""'::jsonb) and espelho.data(d.dados->>'scheduledFor') is null)::int + ((coalesce(jsonb_typeof(d.dados->'outcomeAt'), 'null') <> 'null' and d.dados->'outcomeAt' <> '""'::jsonb) and espelho.data(d.dados->>'outcomeAt') is null)::int + coalesce(jsonb_typeof(d.dados->'professorId') in ('object', 'array'), false)::int + coalesce(jsonb_typeof(d.dados->'professorName') in ('object', 'array'), false)::int + ((coalesce(jsonb_typeof(d.dados->'professorIds'), 'null') <> 'null' and d.dados->'professorIds' <> '""'::jsonb) and espelho.textos(d.dados->'professorIds') is null)::int + ((coalesce(jsonb_typeof(d.dados->'professorNames'), 'null') <> 'null' and d.dados->'professorNames' <> '""'::jsonb) and espelho.textos(d.dados->'professorNames') is null)::int + coalesce(jsonb_typeof(d.dados->'modality') in ('object', 'array'), false)::int + coalesce(jsonb_typeof(d.dados->'unit') in ('object', 'array'), false)::int + ((coalesce(jsonb_typeof(d.dados->'soloTraining'), 'null') <> 'null' and d.dados->'soloTraining' <> '""'::jsonb) and espelho.booleano(d.dados->'soloTraining') is null)::int + ((coalesce(jsonb_typeof(d.dados->'converted'), 'null') <> 'null' and d.dados->'converted' <> '""'::jsonb) and espelho.booleano(d.dados->'converted') is null)::int + ((coalesce(jsonb_typeof(d.dados->'convertedAt'), 'null') <> 'null' and d.dados->'convertedAt' <> '""'::jsonb) and espelho.data(d.dados->>'convertedAt') is null)::int + coalesce(jsonb_typeof(d.dados->'freepassId') in ('object', 'array'), false)::int + coalesce(jsonb_typeof(d.dados->'consultantId') in ('object', 'array'), false)::int + coalesce(jsonb_typeof(d.dados->'consultantName') in ('object', 'array'), false)::int + coalesce(jsonb_typeof(d.dados->'consultantAuthUid') in ('object', 'array'), false)::int + ((coalesce(jsonb_typeof(d.dados->'createdAt'), 'null') <> 'null' and d.dados->'createdAt' <> '""'::jsonb) and espelho.data(d.dados->>'createdAt') is null)::int), 0) from espelho.documentos d where d.colecao = 'stronix_aulas' and d.apagado_em is null and d.tenant_id = a and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_aulas/' || d.doc_id)
    from unnest(v_academias) as u(a);

  -- presencas_mes
  insert into espelho.conferencias_tabelas (dia, academia_id, tabela, medida, no_espelho, na_tabela)
  select p_dia, a, 'presencas_mes', 'linhas',
         (select count(*) from espelho.documentos d where d.colecao = 'stronix_presencas' and d.apagado_em is null and d.tenant_id = a and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_presencas/' || d.doc_id),
         (select count(*) from gestao.presencas_mes x where x.academia_id = a)
    from unnest(v_academias) as u(a);
  insert into espelho.conferencias_tabelas (dia, academia_id, tabela, medida, no_espelho, na_tabela)
  select p_dia, a, 'presencas_mes', 'desatualizadas',
         0,
         (select count(*) from espelho.documentos d where d.colecao = 'stronix_presencas' and d.apagado_em is null and d.tenant_id = a and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_presencas/' || d.doc_id and not exists (select 1 from gestao.presencas_mes x where x.academia_id = d.tenant_id and x.id = d.doc_id and x.doc_atualizado_em is not distinct from d.atualizado_em))
    from unnest(v_academias) as u(a);
  insert into espelho.conferencias_tabelas (dia, academia_id, tabela, medida, no_espelho, na_tabela)
  select p_dia, a, 'presencas_mes', 'valores_que_nao_converteram',
         0,
         (select coalesce(sum(coalesce(jsonb_typeof(d.dados->'leadId') in ('object', 'array'), false)::int + coalesce(jsonb_typeof(d.dados->'mes') in ('object', 'array'), false)::int + coalesce(jsonb_typeof(d.dados->'semana') in ('object', 'array'), false)::int + ((coalesce(jsonb_typeof(d.dados->'presencas'), 'null') <> 'null' and d.dados->'presencas' <> '""'::jsonb) and espelho.inteiro4(d.dados->>'presencas') is null)::int + coalesce(jsonb_typeof(d.dados->'fonte') in ('object', 'array'), false)::int + coalesce(jsonb_typeof(d.dados->'arquivo') in ('object', 'array'), false)::int + ((coalesce(jsonb_typeof(d.dados->'importadoEm'), 'null') <> 'null' and d.dados->'importadoEm' <> '""'::jsonb) and espelho.data(d.dados->>'importadoEm') is null)::int), 0) from espelho.documentos d where d.colecao = 'stronix_presencas' and d.apagado_em is null and d.tenant_id = a and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_presencas/' || d.doc_id)
    from unnest(v_academias) as u(a);

  -- faltosos
  insert into espelho.conferencias_tabelas (dia, academia_id, tabela, medida, no_espelho, na_tabela)
  select p_dia, a, 'faltosos', 'linhas',
         (select count(*) from espelho.documentos d where d.colecao = 'stronix_faltosos' and d.apagado_em is null and d.tenant_id = a and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_faltosos/' || d.doc_id),
         (select count(*) from gestao.faltosos x where x.academia_id = a)
    from unnest(v_academias) as u(a);
  insert into espelho.conferencias_tabelas (dia, academia_id, tabela, medida, no_espelho, na_tabela)
  select p_dia, a, 'faltosos', 'desatualizadas',
         0,
         (select count(*) from espelho.documentos d where d.colecao = 'stronix_faltosos' and d.apagado_em is null and d.tenant_id = a and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_faltosos/' || d.doc_id and not exists (select 1 from gestao.faltosos x where x.academia_id = d.tenant_id and x.id = d.doc_id and x.doc_atualizado_em is not distinct from d.atualizado_em))
    from unnest(v_academias) as u(a);
  insert into espelho.conferencias_tabelas (dia, academia_id, tabela, medida, no_espelho, na_tabela)
  select p_dia, a, 'faltosos', 'valores_que_nao_converteram',
         0,
         (select coalesce(sum(coalesce(jsonb_typeof(d.dados->'leadId') in ('object', 'array'), false)::int + coalesce(jsonb_typeof(d.dados->'status') in ('object', 'array'), false)::int + ((coalesce(jsonb_typeof(d.dados->'urgente'), 'null') <> 'null' and d.dados->'urgente' <> '""'::jsonb) and espelho.booleano(d.dados->'urgente') is null)::int + ((coalesce(jsonb_typeof(d.dados->'inicioFalta'), 'null') <> 'null' and d.dados->'inicioFalta' <> '""'::jsonb) and espelho.dia(d.dados->>'inicioFalta') is null)::int + ((coalesce(jsonb_typeof(d.dados->'ultimaPresenca'), 'null') <> 'null' and d.dados->'ultimaPresenca' <> '""'::jsonb) and espelho.dia(d.dados->>'ultimaPresenca') is null)::int + ((coalesce(jsonb_typeof(d.dados->'contratoTerminaEm'), 'null') <> 'null' and d.dados->'contratoTerminaEm' <> '""'::jsonb) and espelho.dia(d.dados->>'contratoTerminaEm') is null)::int + coalesce(jsonb_typeof(d.dados->'professorId') in ('object', 'array'), false)::int + ((coalesce(jsonb_typeof(d.dados->'voltouEm'), 'null') <> 'null' and d.dados->'voltouEm' <> '""'::jsonb) and espelho.dia(d.dados->>'voltouEm') is null)::int + ((coalesce(jsonb_typeof(d.dados->'ultimoRiscoEm'), 'null') <> 'null' and d.dados->'ultimoRiscoEm' <> '""'::jsonb) and espelho.dia(d.dados->>'ultimoRiscoEm') is null)::int + coalesce(jsonb_typeof(d.dados->'fonte') in ('object', 'array'), false)::int), 0) from espelho.documentos d where d.colecao = 'stronix_faltosos' and d.apagado_em is null and d.tenant_id = a and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_faltosos/' || d.doc_id)
    from unnest(v_academias) as u(a);

  -- catraca_vinculos
  insert into espelho.conferencias_tabelas (dia, academia_id, tabela, medida, no_espelho, na_tabela)
  select p_dia, a, 'catraca_vinculos', 'linhas',
         (select count(*) from espelho.documentos d where d.colecao = 'stronix_catraca_vinculos' and d.apagado_em is null and d.tenant_id = a and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_catraca_vinculos/' || d.doc_id),
         (select count(*) from gestao.catraca_vinculos x where x.academia_id = a)
    from unnest(v_academias) as u(a);
  insert into espelho.conferencias_tabelas (dia, academia_id, tabela, medida, no_espelho, na_tabela)
  select p_dia, a, 'catraca_vinculos', 'desatualizadas',
         0,
         (select count(*) from espelho.documentos d where d.colecao = 'stronix_catraca_vinculos' and d.apagado_em is null and d.tenant_id = a and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_catraca_vinculos/' || d.doc_id and not exists (select 1 from gestao.catraca_vinculos x where x.academia_id = d.tenant_id and x.id = d.doc_id and x.doc_atualizado_em is not distinct from d.atualizado_em))
    from unnest(v_academias) as u(a);
  insert into espelho.conferencias_tabelas (dia, academia_id, tabela, medida, no_espelho, na_tabela)
  select p_dia, a, 'catraca_vinculos', 'valores_que_nao_converteram',
         0,
         (select coalesce(sum(((coalesce(jsonb_typeof(d.dados->'idCliente'), 'null') <> 'null' and d.dados->'idCliente' <> '""'::jsonb) and espelho.inteiro(d.dados->>'idCliente') is null)::int + coalesce(jsonb_typeof(d.dados->'leadId') in ('object', 'array'), false)::int + ((coalesce(jsonb_typeof(d.dados->'ativo'), 'null') <> 'null' and d.dados->'ativo' <> '""'::jsonb) and espelho.booleano(d.dados->'ativo') is null)::int + ((coalesce(jsonb_typeof(d.dados->'conflito'), 'null') <> 'null' and d.dados->'conflito' <> '""'::jsonb) and espelho.booleano(d.dados->'conflito') is null)::int + ((coalesce(jsonb_typeof(d.dados->'semVinculo'), 'null') <> 'null' and d.dados->'semVinculo' <> '""'::jsonb) and espelho.booleano(d.dados->'semVinculo') is null)::int + coalesce(jsonb_typeof(d.dados->'por') in ('object', 'array'), false)::int + coalesce(jsonb_typeof(d.dados->'nome') in ('object', 'array'), false)::int + ((coalesce(jsonb_typeof(d.dados->'atualizadoEm'), 'null') <> 'null' and d.dados->'atualizadoEm' <> '""'::jsonb) and espelho.data(d.dados->>'atualizadoEm') is null)::int), 0) from espelho.documentos d where d.colecao = 'stronix_catraca_vinculos' and d.apagado_em is null and d.tenant_id = a and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_catraca_vinculos/' || d.doc_id)
    from unnest(v_academias) as u(a);

  -- agenda_grades
  insert into espelho.conferencias_tabelas (dia, academia_id, tabela, medida, no_espelho, na_tabela)
  select p_dia, a, 'agenda_grades', 'linhas',
         (select count(*) from espelho.documentos d where d.colecao = 'stronix_grades' and d.apagado_em is null and d.tenant_id = a and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_grades/' || d.doc_id),
         (select count(*) from gestao.agenda_grades x where x.academia_id = a)
    from unnest(v_academias) as u(a);
  insert into espelho.conferencias_tabelas (dia, academia_id, tabela, medida, no_espelho, na_tabela)
  select p_dia, a, 'agenda_grades', 'desatualizadas',
         0,
         (select count(*) from espelho.documentos d where d.colecao = 'stronix_grades' and d.apagado_em is null and d.tenant_id = a and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_grades/' || d.doc_id and not exists (select 1 from gestao.agenda_grades x where x.academia_id = d.tenant_id and x.id = d.doc_id and x.doc_atualizado_em is not distinct from d.atualizado_em))
    from unnest(v_academias) as u(a);
  insert into espelho.conferencias_tabelas (dia, academia_id, tabela, medida, no_espelho, na_tabela)
  select p_dia, a, 'agenda_grades', 'valores_que_nao_converteram',
         0,
         (select coalesce(sum(coalesce(jsonb_typeof(d.dados->'name') in ('object', 'array'), false)::int + coalesce(jsonb_typeof(d.dados->'tipo') in ('object', 'array'), false)::int + ((coalesce(jsonb_typeof(d.dados->'ativo'), 'null') <> 'null' and d.dados->'ativo' <> '""'::jsonb) and espelho.booleano(d.dados->'ativo') is null)::int + coalesce(jsonb_typeof(d.dados->'modalidadeId') in ('object', 'array'), false)::int + coalesce(jsonb_typeof(d.dados->'unitId') in ('object', 'array'), false)::int + coalesce(jsonb_typeof(d.dados->'professorId') in ('object', 'array'), false)::int + coalesce(jsonb_typeof(d.dados->'professorName') in ('object', 'array'), false)::int + ((coalesce(jsonb_typeof(d.dados->'order'), 'null') <> 'null' and d.dados->'order' <> '""'::jsonb) and espelho.inteiro4(d.dados->>'order') is null)::int + ((coalesce(jsonb_typeof(d.dados->'atualizadoEm'), 'null') <> 'null' and d.dados->'atualizadoEm' <> '""'::jsonb) and espelho.data(d.dados->>'atualizadoEm') is null)::int), 0) from espelho.documentos d where d.colecao = 'stronix_grades' and d.apagado_em is null and d.tenant_id = a and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_grades/' || d.doc_id)
    from unnest(v_academias) as u(a);

  -- agenda_fixos
  insert into espelho.conferencias_tabelas (dia, academia_id, tabela, medida, no_espelho, na_tabela)
  select p_dia, a, 'agenda_fixos', 'linhas',
         (select count(*) from espelho.documentos d where d.colecao = 'stronix_agenda_fixos' and d.apagado_em is null and d.tenant_id = a and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_agenda_fixos/' || d.doc_id),
         (select count(*) from gestao.agenda_fixos x where x.academia_id = a)
    from unnest(v_academias) as u(a);
  insert into espelho.conferencias_tabelas (dia, academia_id, tabela, medida, no_espelho, na_tabela)
  select p_dia, a, 'agenda_fixos', 'desatualizadas',
         0,
         (select count(*) from espelho.documentos d where d.colecao = 'stronix_agenda_fixos' and d.apagado_em is null and d.tenant_id = a and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_agenda_fixos/' || d.doc_id and not exists (select 1 from gestao.agenda_fixos x where x.academia_id = d.tenant_id and x.id = d.doc_id and x.doc_atualizado_em is not distinct from d.atualizado_em))
    from unnest(v_academias) as u(a);
  insert into espelho.conferencias_tabelas (dia, academia_id, tabela, medida, no_espelho, na_tabela)
  select p_dia, a, 'agenda_fixos', 'valores_que_nao_converteram',
         0,
         (select coalesce(sum(coalesce(jsonb_typeof(d.dados->'gradeId') in ('object', 'array'), false)::int + coalesce(jsonb_typeof(d.dados->'horarioId') in ('object', 'array'), false)::int + coalesce(jsonb_typeof(d.dados->'modalidadeId') in ('object', 'array'), false)::int + ((coalesce(jsonb_typeof(d.dados->'alunoIds'), 'null') <> 'null' and d.dados->'alunoIds' <> '""'::jsonb) and espelho.textos(d.dados->'alunoIds') is null)::int + ((coalesce(jsonb_typeof(d.dados->'atualizadoEm'), 'null') <> 'null' and d.dados->'atualizadoEm' <> '""'::jsonb) and espelho.data(d.dados->>'atualizadoEm') is null)::int), 0) from espelho.documentos d where d.colecao = 'stronix_agenda_fixos' and d.apagado_em is null and d.tenant_id = a and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_agenda_fixos/' || d.doc_id)
    from unnest(v_academias) as u(a);

  -- agenda_aulas
  insert into espelho.conferencias_tabelas (dia, academia_id, tabela, medida, no_espelho, na_tabela)
  select p_dia, a, 'agenda_aulas', 'linhas',
         (select count(*) from espelho.documentos d where d.colecao = 'stronix_agenda_aulas' and d.apagado_em is null and d.tenant_id = a and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_agenda_aulas/' || d.doc_id),
         (select count(*) from gestao.agenda_aulas x where x.academia_id = a)
    from unnest(v_academias) as u(a);
  insert into espelho.conferencias_tabelas (dia, academia_id, tabela, medida, no_espelho, na_tabela)
  select p_dia, a, 'agenda_aulas', 'desatualizadas',
         0,
         (select count(*) from espelho.documentos d where d.colecao = 'stronix_agenda_aulas' and d.apagado_em is null and d.tenant_id = a and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_agenda_aulas/' || d.doc_id and not exists (select 1 from gestao.agenda_aulas x where x.academia_id = d.tenant_id and x.id = d.doc_id and x.doc_atualizado_em is not distinct from d.atualizado_em))
    from unnest(v_academias) as u(a);
  insert into espelho.conferencias_tabelas (dia, academia_id, tabela, medida, no_espelho, na_tabela)
  select p_dia, a, 'agenda_aulas', 'valores_que_nao_converteram',
         0,
         (select coalesce(sum(coalesce(jsonb_typeof(d.dados->'gradeId') in ('object', 'array'), false)::int + coalesce(jsonb_typeof(d.dados->'horarioId') in ('object', 'array'), false)::int + ((coalesce(jsonb_typeof(d.dados->'dia'), 'null') <> 'null' and d.dados->'dia' <> '""'::jsonb) and espelho.dia(d.dados->>'dia') is null)::int + coalesce(jsonb_typeof(d.dados->'inicio') in ('object', 'array'), false)::int + ((coalesce(jsonb_typeof(d.dados->'duracaoMin'), 'null') <> 'null' and d.dados->'duracaoMin' <> '""'::jsonb) and espelho.inteiro4(d.dados->>'duracaoMin') is null)::int + coalesce(jsonb_typeof(d.dados->'modalidadeId') in ('object', 'array'), false)::int + coalesce(jsonb_typeof(d.dados->'unitId') in ('object', 'array'), false)::int + coalesce(jsonb_typeof(d.dados->'professorId') in ('object', 'array'), false)::int + coalesce(jsonb_typeof(d.dados->'professorName') in ('object', 'array'), false)::int + ((coalesce(jsonb_typeof(d.dados->'vagas'), 'null') <> 'null' and d.dados->'vagas' <> '""'::jsonb) and espelho.inteiro4(d.dados->>'vagas') is null)::int + ((coalesce(jsonb_typeof(d.dados->'ocupadas'), 'null') <> 'null' and d.dados->'ocupadas' <> '""'::jsonb) and espelho.inteiro4(d.dados->>'ocupadas') is null)::int + coalesce(jsonb_typeof(d.dados->'status') in ('object', 'array'), false)::int + ((coalesce(jsonb_typeof(d.dados->'alunoIds'), 'null') <> 'null' and d.dados->'alunoIds' <> '""'::jsonb) and espelho.textos(d.dados->'alunoIds') is null)::int + ((coalesce(jsonb_typeof(d.dados->'excecoes'), 'null') <> 'null' and d.dados->'excecoes' <> '""'::jsonb) and espelho.textos(d.dados->'excecoes') is null)::int + coalesce(jsonb_typeof(d.dados->'canceladaMotivo') in ('object', 'array'), false)::int + ((coalesce(jsonb_typeof(d.dados->'atualizadoEm'), 'null') <> 'null' and d.dados->'atualizadoEm' <> '""'::jsonb) and espelho.data(d.dados->>'atualizadoEm') is null)::int), 0) from espelho.documentos d where d.colecao = 'stronix_agenda_aulas' and d.apagado_em is null and d.tenant_id = a and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_agenda_aulas/' || d.doc_id)
    from unnest(v_academias) as u(a);

  -- exp_vagas
  insert into espelho.conferencias_tabelas (dia, academia_id, tabela, medida, no_espelho, na_tabela)
  select p_dia, a, 'exp_vagas', 'linhas',
         (select count(*) from espelho.documentos d where d.colecao = 'stronix_exp_vagas' and d.apagado_em is null and d.tenant_id = a and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_exp_vagas/' || d.doc_id),
         (select count(*) from gestao.exp_vagas x where x.academia_id = a)
    from unnest(v_academias) as u(a);
  insert into espelho.conferencias_tabelas (dia, academia_id, tabela, medida, no_espelho, na_tabela)
  select p_dia, a, 'exp_vagas', 'desatualizadas',
         0,
         (select count(*) from espelho.documentos d where d.colecao = 'stronix_exp_vagas' and d.apagado_em is null and d.tenant_id = a and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_exp_vagas/' || d.doc_id and not exists (select 1 from gestao.exp_vagas x where x.academia_id = d.tenant_id and x.id = d.doc_id and x.doc_atualizado_em is not distinct from d.atualizado_em))
    from unnest(v_academias) as u(a);
  insert into espelho.conferencias_tabelas (dia, academia_id, tabela, medida, no_espelho, na_tabela)
  select p_dia, a, 'exp_vagas', 'valores_que_nao_converteram',
         0,
         (select coalesce(sum(coalesce(jsonb_typeof(d.dados->'horarioId') in ('object', 'array'), false)::int + coalesce(jsonb_typeof(d.dados->'aulaId') in ('object', 'array'), false)::int + ((coalesce(jsonb_typeof(d.dados->'dia'), 'null') <> 'null' and d.dados->'dia' <> '""'::jsonb) and espelho.dia(d.dados->>'dia') is null)::int + ((coalesce(jsonb_typeof(d.dados->'inicio'), 'null') <> 'null' and d.dados->'inicio' <> '""'::jsonb) and espelho.data(d.dados->>'inicio') is null)::int + ((coalesce(jsonb_typeof(d.dados->'n'), 'null') <> 'null' and d.dados->'n' <> '""'::jsonb) and espelho.inteiro4(d.dados->>'n') is null)::int + coalesce(jsonb_typeof(d.dados->'porUid') in ('object', 'array'), false)::int + ((coalesce(jsonb_typeof(d.dados->'em'), 'null') <> 'null' and d.dados->'em' <> '""'::jsonb) and espelho.data(d.dados->>'em') is null)::int), 0) from espelho.documentos d where d.colecao = 'stronix_exp_vagas' and d.apagado_em is null and d.tenant_id = a and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_exp_vagas/' || d.doc_id)
    from unnest(v_academias) as u(a);

  -- freepass
  insert into espelho.conferencias_tabelas (dia, academia_id, tabela, medida, no_espelho, na_tabela)
  select p_dia, a, 'freepass', 'linhas',
         (select count(*) from espelho.documentos d where d.colecao = 'stronix_freepass' and d.apagado_em is null and d.tenant_id = a and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_freepass/' || d.doc_id),
         (select count(*) from gestao.freepass x where x.academia_id = a)
    from unnest(v_academias) as u(a);
  insert into espelho.conferencias_tabelas (dia, academia_id, tabela, medida, no_espelho, na_tabela)
  select p_dia, a, 'freepass', 'desatualizadas',
         0,
         (select count(*) from espelho.documentos d where d.colecao = 'stronix_freepass' and d.apagado_em is null and d.tenant_id = a and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_freepass/' || d.doc_id and not exists (select 1 from gestao.freepass x where x.academia_id = d.tenant_id and x.id = d.doc_id and x.doc_atualizado_em is not distinct from d.atualizado_em))
    from unnest(v_academias) as u(a);
  insert into espelho.conferencias_tabelas (dia, academia_id, tabela, medida, no_espelho, na_tabela)
  select p_dia, a, 'freepass', 'valores_que_nao_converteram',
         0,
         (select coalesce(sum(coalesce(jsonb_typeof(d.dados->'leadId') in ('object', 'array'), false)::int + coalesce(jsonb_typeof(d.dados->'typeId') in ('object', 'array'), false)::int + coalesce(jsonb_typeof(d.dados->'typeName') in ('object', 'array'), false)::int + coalesce(jsonb_typeof(d.dados->'kind') in ('object', 'array'), false)::int + coalesce(jsonb_typeof(d.dados->'modalidadeId') in ('object', 'array'), false)::int + coalesce(jsonb_typeof(d.dados->'modalidadeName') in ('object', 'array'), false)::int + coalesce(jsonb_typeof(d.dados->'status') in ('object', 'array'), false)::int + ((coalesce(jsonb_typeof(d.dados->'startsAt'), 'null') <> 'null' and d.dados->'startsAt' <> '""'::jsonb) and espelho.data(d.dados->>'startsAt') is null)::int + ((coalesce(jsonb_typeof(d.dados->'endsAt'), 'null') <> 'null' and d.dados->'endsAt' <> '""'::jsonb) and espelho.data(d.dados->>'endsAt') is null)::int + ((coalesce(jsonb_typeof(d.dados->'aulas'), 'null') <> 'null' and d.dados->'aulas' <> '""'::jsonb) and espelho.inteiro4(d.dados->>'aulas') is null)::int + ((coalesce(jsonb_typeof(d.dados->'total'), 'null') <> 'null' and d.dados->'total' <> '""'::jsonb) and espelho.inteiro4(d.dados->>'total') is null)::int + coalesce(jsonb_typeof(d.dados->'contractAtStart') in ('object', 'array'), false)::int + coalesce(jsonb_typeof(d.dados->'consultantId') in ('object', 'array'), false)::int + coalesce(jsonb_typeof(d.dados->'consultantName') in ('object', 'array'), false)::int + coalesce(jsonb_typeof(d.dados->'via') in ('object', 'array'), false)::int + coalesce(jsonb_typeof(d.dados->'createdById') in ('object', 'array'), false)::int + coalesce(jsonb_typeof(d.dados->'createdByName') in ('object', 'array'), false)::int + coalesce(jsonb_typeof(d.dados->'createdByAuthUid') in ('object', 'array'), false)::int + ((coalesce(jsonb_typeof(d.dados->'createdAt'), 'null') <> 'null' and d.dados->'createdAt' <> '""'::jsonb) and espelho.data(d.dados->>'createdAt') is null)::int), 0) from espelho.documentos d where d.colecao = 'stronix_freepass' and d.apagado_em is null and d.tenant_id = a and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_freepass/' || d.doc_id)
    from unnest(v_academias) as u(a);

  -- metas
  insert into espelho.conferencias_tabelas (dia, academia_id, tabela, medida, no_espelho, na_tabela)
  select p_dia, a, 'metas', 'linhas',
         (select count(*) from espelho.documentos d where d.colecao = 'stronix_metas' and d.apagado_em is null and d.tenant_id = a and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_metas/' || d.doc_id),
         (select count(*) from gestao.metas x where x.academia_id = a)
    from unnest(v_academias) as u(a);
  insert into espelho.conferencias_tabelas (dia, academia_id, tabela, medida, no_espelho, na_tabela)
  select p_dia, a, 'metas', 'desatualizadas',
         0,
         (select count(*) from espelho.documentos d where d.colecao = 'stronix_metas' and d.apagado_em is null and d.tenant_id = a and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_metas/' || d.doc_id and not exists (select 1 from gestao.metas x where x.academia_id = d.tenant_id and x.id = d.doc_id and x.doc_atualizado_em is not distinct from d.atualizado_em))
    from unnest(v_academias) as u(a);
  insert into espelho.conferencias_tabelas (dia, academia_id, tabela, medida, no_espelho, na_tabela)
  select p_dia, a, 'metas', 'valores_que_nao_converteram',
         0,
         (select coalesce(sum(coalesce(jsonb_typeof(d.dados->'mes') in ('object', 'array'), false)::int + ((coalesce(jsonb_typeof(d.dados->'atualizadoEm'), 'null') <> 'null' and d.dados->'atualizadoEm' <> '""'::jsonb) and espelho.data(d.dados->>'atualizadoEm') is null)::int), 0) from espelho.documentos d where d.colecao = 'stronix_metas' and d.apagado_em is null and d.tenant_id = a and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_metas/' || d.doc_id)
    from unnest(v_academias) as u(a);

  -- configuracoes
  insert into espelho.conferencias_tabelas (dia, academia_id, tabela, medida, no_espelho, na_tabela)
  select p_dia, a, 'configuracoes', 'linhas',
         (select count(*) from espelho.documentos d where d.colecao = 'stronix_config' and d.apagado_em is null and d.tenant_id = a and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_config/' || d.doc_id),
         (select count(*) from gestao.configuracoes x where x.academia_id = a)
    from unnest(v_academias) as u(a);
  insert into espelho.conferencias_tabelas (dia, academia_id, tabela, medida, no_espelho, na_tabela)
  select p_dia, a, 'configuracoes', 'desatualizadas',
         0,
         (select count(*) from espelho.documentos d where d.colecao = 'stronix_config' and d.apagado_em is null and d.tenant_id = a and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_config/' || d.doc_id and not exists (select 1 from gestao.configuracoes x where x.academia_id = d.tenant_id and x.id = d.doc_id and x.doc_atualizado_em is not distinct from d.atualizado_em))
    from unnest(v_academias) as u(a);

  -- registro
  insert into espelho.conferencias_tabelas (dia, academia_id, tabela, medida, no_espelho, na_tabela)
  select p_dia, a, 'registro', 'linhas',
         (select count(*) from espelho.documentos d where d.colecao = 'stronix_registro' and d.apagado_em is null and d.tenant_id = a and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_registro/' || d.doc_id),
         (select count(*) from gestao.registro x where x.academia_id = a)
    from unnest(v_academias) as u(a);
  insert into espelho.conferencias_tabelas (dia, academia_id, tabela, medida, no_espelho, na_tabela)
  select p_dia, a, 'registro', 'desatualizadas',
         0,
         (select count(*) from espelho.documentos d where d.colecao = 'stronix_registro' and d.apagado_em is null and d.tenant_id = a and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_registro/' || d.doc_id and not exists (select 1 from gestao.registro x where x.academia_id = d.tenant_id and x.id = d.doc_id and x.doc_atualizado_em is not distinct from d.atualizado_em))
    from unnest(v_academias) as u(a);
  insert into espelho.conferencias_tabelas (dia, academia_id, tabela, medida, no_espelho, na_tabela)
  select p_dia, a, 'registro', 'valores_que_nao_converteram',
         0,
         (select coalesce(sum(coalesce(jsonb_typeof(d.dados->'leadId') in ('object', 'array'), false)::int + coalesce(jsonb_typeof(d.dados->'leadNome') in ('object', 'array'), false)::int + coalesce(jsonb_typeof(d.dados->'contratoId') in ('object', 'array'), false)::int + coalesce(jsonb_typeof(d.dados->'tipo') in ('object', 'array'), false)::int + coalesce(jsonb_typeof(d.dados->'categoria') in ('object', 'array'), false)::int + coalesce(jsonb_typeof(d.dados->'titulo') in ('object', 'array'), false)::int + coalesce(jsonb_typeof(d.dados->'alvo') in ('object', 'array'), false)::int + coalesce(jsonb_typeof(d.dados->'motivo') in ('object', 'array'), false)::int + ((coalesce(jsonb_typeof(d.dados->'dias'), 'null') <> 'null' and d.dados->'dias' <> '""'::jsonb) and espelho.inteiro4(d.dados->>'dias') is null)::int + coalesce(jsonb_typeof(d.dados->'origem') in ('object', 'array'), false)::int + ((coalesce(jsonb_typeof(d.dados->'tituloIds'), 'null') <> 'null' and d.dados->'tituloIds' <> '""'::jsonb) and espelho.textos(d.dados->'tituloIds') is null)::int + coalesce(jsonb_typeof(d.dados->'porId') in ('object', 'array'), false)::int + coalesce(jsonb_typeof(d.dados->'porNome') in ('object', 'array'), false)::int + coalesce(jsonb_typeof(d.dados->'porAuthUid') in ('object', 'array'), false)::int + ((coalesce(jsonb_typeof(d.dados->'em'), 'null') <> 'null' and d.dados->'em' <> '""'::jsonb) and espelho.data(d.dados->>'em') is null)::int), 0) from espelho.documentos d where d.colecao = 'stronix_registro' and d.apagado_em is null and d.tenant_id = a and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_registro/' || d.doc_id)
    from unnest(v_academias) as u(a);

  -- rotina_modelos
  insert into espelho.conferencias_tabelas (dia, academia_id, tabela, medida, no_espelho, na_tabela)
  select p_dia, a, 'rotina_modelos', 'linhas',
         (select count(*) from espelho.documentos d where d.colecao = 'stronix_rotina_modelos' and d.apagado_em is null and d.tenant_id = a and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_rotina_modelos/' || d.doc_id),
         (select count(*) from gestao.rotina_modelos x where x.academia_id = a)
    from unnest(v_academias) as u(a);
  insert into espelho.conferencias_tabelas (dia, academia_id, tabela, medida, no_espelho, na_tabela)
  select p_dia, a, 'rotina_modelos', 'desatualizadas',
         0,
         (select count(*) from espelho.documentos d where d.colecao = 'stronix_rotina_modelos' and d.apagado_em is null and d.tenant_id = a and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_rotina_modelos/' || d.doc_id and not exists (select 1 from gestao.rotina_modelos x where x.academia_id = d.tenant_id and x.id = d.doc_id and x.doc_atualizado_em is not distinct from d.atualizado_em))
    from unnest(v_academias) as u(a);
  insert into espelho.conferencias_tabelas (dia, academia_id, tabela, medida, no_espelho, na_tabela)
  select p_dia, a, 'rotina_modelos', 'valores_que_nao_converteram',
         0,
         (select coalesce(sum(coalesce(jsonb_typeof(d.dados->'name') in ('object', 'array'), false)::int + ((coalesce(jsonb_typeof(d.dados->'followerIds'), 'null') <> 'null' and d.dados->'followerIds' <> '""'::jsonb) and espelho.textos(d.dados->'followerIds') is null)::int + ((coalesce(jsonb_typeof(d.dados->'createdAt'), 'null') <> 'null' and d.dados->'createdAt' <> '""'::jsonb) and espelho.data(d.dados->>'createdAt') is null)::int + coalesce(jsonb_typeof(d.dados->'createdBy') in ('object', 'array'), false)::int + ((coalesce(jsonb_typeof(d.dados->'updatedAt'), 'null') <> 'null' and d.dados->'updatedAt' <> '""'::jsonb) and espelho.data(d.dados->>'updatedAt') is null)::int + coalesce(jsonb_typeof(d.dados->'updatedBy') in ('object', 'array'), false)::int), 0) from espelho.documentos d where d.colecao = 'stronix_rotina_modelos' and d.apagado_em is null and d.tenant_id = a and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_rotina_modelos/' || d.doc_id)
    from unnest(v_academias) as u(a);

  -- rotina_versoes
  insert into espelho.conferencias_tabelas (dia, academia_id, tabela, medida, no_espelho, na_tabela)
  select p_dia, a, 'rotina_versoes', 'linhas',
         (select count(*) from espelho.documentos d where d.colecao = 'stronix_rotina_versoes' and d.apagado_em is null and d.tenant_id = a and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_rotina_versoes/' || d.doc_id),
         (select count(*) from gestao.rotina_versoes x where x.academia_id = a)
    from unnest(v_academias) as u(a);
  insert into espelho.conferencias_tabelas (dia, academia_id, tabela, medida, no_espelho, na_tabela)
  select p_dia, a, 'rotina_versoes', 'desatualizadas',
         0,
         (select count(*) from espelho.documentos d where d.colecao = 'stronix_rotina_versoes' and d.apagado_em is null and d.tenant_id = a and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_rotina_versoes/' || d.doc_id and not exists (select 1 from gestao.rotina_versoes x where x.academia_id = d.tenant_id and x.id = d.doc_id and x.doc_atualizado_em is not distinct from d.atualizado_em))
    from unnest(v_academias) as u(a);
  insert into espelho.conferencias_tabelas (dia, academia_id, tabela, medida, no_espelho, na_tabela)
  select p_dia, a, 'rotina_versoes', 'valores_que_nao_converteram',
         0,
         (select coalesce(sum(coalesce(jsonb_typeof(d.dados->'modelId') in ('object', 'array'), false)::int + ((coalesce(jsonb_typeof(d.dados->'date'), 'null') <> 'null' and d.dados->'date' <> '""'::jsonb) and espelho.dia(d.dados->>'date') is null)::int + coalesce(jsonb_typeof(d.dados->'name') in ('object', 'array'), false)::int + ((coalesce(jsonb_typeof(d.dados->'followerIds'), 'null') <> 'null' and d.dados->'followerIds' <> '""'::jsonb) and espelho.textos(d.dados->'followerIds') is null)::int + ((coalesce(jsonb_typeof(d.dados->'deleted'), 'null') <> 'null' and d.dados->'deleted' <> '""'::jsonb) and espelho.booleano(d.dados->'deleted') is null)::int + ((coalesce(jsonb_typeof(d.dados->'savedAt'), 'null') <> 'null' and d.dados->'savedAt' <> '""'::jsonb) and espelho.data(d.dados->>'savedAt') is null)::int + coalesce(jsonb_typeof(d.dados->'savedBy') in ('object', 'array'), false)::int), 0) from espelho.documentos d where d.colecao = 'stronix_rotina_versoes' and d.apagado_em is null and d.tenant_id = a and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_rotina_versoes/' || d.doc_id)
    from unnest(v_academias) as u(a);

  -- rotina_marcas
  insert into espelho.conferencias_tabelas (dia, academia_id, tabela, medida, no_espelho, na_tabela)
  select p_dia, a, 'rotina_marcas', 'linhas',
         (select count(*) from espelho.documentos d where d.colecao = 'stronix_rotina_marcas' and d.apagado_em is null and d.tenant_id = a and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_rotina_marcas/' || d.doc_id),
         (select count(*) from gestao.rotina_marcas x where x.academia_id = a)
    from unnest(v_academias) as u(a);
  insert into espelho.conferencias_tabelas (dia, academia_id, tabela, medida, no_espelho, na_tabela)
  select p_dia, a, 'rotina_marcas', 'desatualizadas',
         0,
         (select count(*) from espelho.documentos d where d.colecao = 'stronix_rotina_marcas' and d.apagado_em is null and d.tenant_id = a and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_rotina_marcas/' || d.doc_id and not exists (select 1 from gestao.rotina_marcas x where x.academia_id = d.tenant_id and x.id = d.doc_id and x.doc_atualizado_em is not distinct from d.atualizado_em))
    from unnest(v_academias) as u(a);
  insert into espelho.conferencias_tabelas (dia, academia_id, tabela, medida, no_espelho, na_tabela)
  select p_dia, a, 'rotina_marcas', 'valores_que_nao_converteram',
         0,
         (select coalesce(sum(coalesce(jsonb_typeof(d.dados->'consultantId') in ('object', 'array'), false)::int + coalesce(jsonb_typeof(d.dados->'consultantAuthUid') in ('object', 'array'), false)::int + ((coalesce(jsonb_typeof(d.dados->'date'), 'null') <> 'null' and d.dados->'date' <> '""'::jsonb) and espelho.dia(d.dados->>'date') is null)::int + coalesce(jsonb_typeof(d.dados->'modelId') in ('object', 'array'), false)::int + coalesce(jsonb_typeof(d.dados->'taskId') in ('object', 'array'), false)::int + coalesce(jsonb_typeof(d.dados->'taskTitle') in ('object', 'array'), false)::int + coalesce(jsonb_typeof(d.dados->'taskTime') in ('object', 'array'), false)::int + ((coalesce(jsonb_typeof(d.dados->'doneAt'), 'null') <> 'null' and d.dados->'doneAt' <> '""'::jsonb) and espelho.data(d.dados->>'doneAt') is null)::int + coalesce(jsonb_typeof(d.dados->'note') in ('object', 'array'), false)::int), 0) from espelho.documentos d where d.colecao = 'stronix_rotina_marcas' and d.apagado_em is null and d.tenant_id = a and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_rotina_marcas/' || d.doc_id)
    from unnest(v_academias) as u(a);

  -- meta_dias_batidos
  insert into espelho.conferencias_tabelas (dia, academia_id, tabela, medida, no_espelho, na_tabela)
  select p_dia, a, 'meta_dias_batidos', 'linhas',
         (select count(*) from espelho.documentos d where d.colecao = 'stronix_daily_goal_history' and d.apagado_em is null and d.tenant_id = a and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_daily_goal_history/' || d.doc_id),
         (select count(*) from gestao.meta_dias_batidos x where x.academia_id = a)
    from unnest(v_academias) as u(a);
  insert into espelho.conferencias_tabelas (dia, academia_id, tabela, medida, no_espelho, na_tabela)
  select p_dia, a, 'meta_dias_batidos', 'desatualizadas',
         0,
         (select count(*) from espelho.documentos d where d.colecao = 'stronix_daily_goal_history' and d.apagado_em is null and d.tenant_id = a and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_daily_goal_history/' || d.doc_id and not exists (select 1 from gestao.meta_dias_batidos x where x.academia_id = d.tenant_id and x.id = d.doc_id and x.doc_atualizado_em is not distinct from d.atualizado_em))
    from unnest(v_academias) as u(a);
  insert into espelho.conferencias_tabelas (dia, academia_id, tabela, medida, no_espelho, na_tabela)
  select p_dia, a, 'meta_dias_batidos', 'valores_que_nao_converteram',
         0,
         (select coalesce(sum(coalesce(jsonb_typeof(d.dados->'consultantId') in ('object', 'array'), false)::int + coalesce(jsonb_typeof(d.dados->'consultantAuthUid') in ('object', 'array'), false)::int + coalesce(jsonb_typeof(d.dados->'consultantName') in ('object', 'array'), false)::int + ((coalesce(jsonb_typeof(d.dados->'date'), 'null') <> 'null' and d.dados->'date' <> '""'::jsonb) and espelho.dia(d.dados->>'date') is null)::int + ((coalesce(jsonb_typeof(d.dados->'hitAt'), 'null') <> 'null' and d.dados->'hitAt' <> '""'::jsonb) and espelho.data(d.dados->>'hitAt') is null)::int + ((coalesce(jsonb_typeof(d.dados->'volumeCount'), 'null') <> 'null' and d.dados->'volumeCount' <> '""'::jsonb) and espelho.inteiro4(d.dados->>'volumeCount') is null)::int + ((coalesce(jsonb_typeof(d.dados->'volumeTarget'), 'null') <> 'null' and d.dados->'volumeTarget' <> '""'::jsonb) and espelho.inteiro4(d.dados->>'volumeTarget') is null)::int), 0) from espelho.documentos d where d.colecao = 'stronix_daily_goal_history' and d.apagado_em is null and d.tenant_id = a and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_daily_goal_history/' || d.doc_id)
    from unnest(v_academias) as u(a);

  -- comissao_regras
  insert into espelho.conferencias_tabelas (dia, academia_id, tabela, medida, no_espelho, na_tabela)
  select p_dia, a, 'comissao_regras', 'linhas',
         (select count(*) from espelho.documentos d where d.colecao = 'stronix_comissao_regras' and d.apagado_em is null and d.tenant_id = a and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_comissao_regras/' || d.doc_id),
         (select count(*) from gestao.comissao_regras x where x.academia_id = a)
    from unnest(v_academias) as u(a);
  insert into espelho.conferencias_tabelas (dia, academia_id, tabela, medida, no_espelho, na_tabela)
  select p_dia, a, 'comissao_regras', 'desatualizadas',
         0,
         (select count(*) from espelho.documentos d where d.colecao = 'stronix_comissao_regras' and d.apagado_em is null and d.tenant_id = a and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_comissao_regras/' || d.doc_id and not exists (select 1 from gestao.comissao_regras x where x.academia_id = d.tenant_id and x.id = d.doc_id and x.doc_atualizado_em is not distinct from d.atualizado_em))
    from unnest(v_academias) as u(a);
  insert into espelho.conferencias_tabelas (dia, academia_id, tabela, medida, no_espelho, na_tabela)
  select p_dia, a, 'comissao_regras', 'valores_que_nao_converteram',
         0,
         (select coalesce(sum(coalesce(jsonb_typeof(d.dados->'nome') in ('object', 'array'), false)::int + coalesce(jsonb_typeof(d.dados->'tipo') in ('object', 'array'), false)::int + ((coalesce(jsonb_typeof(d.dados->'fixoCentavos'), 'null') <> 'null' and d.dados->'fixoCentavos' <> '""'::jsonb) and espelho.inteiro(d.dados->>'fixoCentavos') is null)::int + ((coalesce(jsonb_typeof(d.dados->'percentual'), 'null') <> 'null' and d.dados->'percentual' <> '""'::jsonb) and espelho.numero(d.dados->>'percentual') is null)::int + ((coalesce(jsonb_typeof(d.dados->'tiposVenda'), 'null') <> 'null' and d.dados->'tiposVenda' <> '""'::jsonb) and espelho.textos(d.dados->'tiposVenda') is null)::int + ((coalesce(jsonb_typeof(d.dados->'contratos'), 'null') <> 'null' and d.dados->'contratos' <> '""'::jsonb) and espelho.textos(d.dados->'contratos') is null)::int + ((coalesce(jsonb_typeof(d.dados->'pessoas'), 'null') <> 'null' and d.dados->'pessoas' <> '""'::jsonb) and espelho.textos(d.dados->'pessoas') is null)::int + coalesce(jsonb_typeof(d.dados->'metaTipo') in ('object', 'array'), false)::int + coalesce(jsonb_typeof(d.dados->'metaPlanoId') in ('object', 'array'), false)::int + coalesce(jsonb_typeof(d.dados->'metaNivelId') in ('object', 'array'), false)::int + coalesce(jsonb_typeof(d.dados->'rateio') in ('object', 'array'), false)::int + coalesce(jsonb_typeof(d.dados->'percentualBase') in ('object', 'array'), false)::int + coalesce(jsonb_typeof(d.dados->'origemPlanoId') in ('object', 'array'), false)::int + coalesce(jsonb_typeof(d.dados->'atualizadoPorId') in ('object', 'array'), false)::int + ((coalesce(jsonb_typeof(d.dados->'atualizadoEm'), 'null') <> 'null' and d.dados->'atualizadoEm' <> '""'::jsonb) and espelho.data(d.dados->>'atualizadoEm') is null)::int), 0) from espelho.documentos d where d.colecao = 'stronix_comissao_regras' and d.apagado_em is null and d.tenant_id = a and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_comissao_regras/' || d.doc_id)
    from unnest(v_academias) as u(a);

  -- comissao_fechamentos
  insert into espelho.conferencias_tabelas (dia, academia_id, tabela, medida, no_espelho, na_tabela)
  select p_dia, a, 'comissao_fechamentos', 'linhas',
         (select count(*) from espelho.documentos d where d.colecao = 'stronix_comissao_fechamentos' and d.apagado_em is null and d.tenant_id = a and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_comissao_fechamentos/' || d.doc_id),
         (select count(*) from gestao.comissao_fechamentos x where x.academia_id = a)
    from unnest(v_academias) as u(a);
  insert into espelho.conferencias_tabelas (dia, academia_id, tabela, medida, no_espelho, na_tabela)
  select p_dia, a, 'comissao_fechamentos', 'desatualizadas',
         0,
         (select count(*) from espelho.documentos d where d.colecao = 'stronix_comissao_fechamentos' and d.apagado_em is null and d.tenant_id = a and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_comissao_fechamentos/' || d.doc_id and not exists (select 1 from gestao.comissao_fechamentos x where x.academia_id = d.tenant_id and x.id = d.doc_id and x.doc_atualizado_em is not distinct from d.atualizado_em))
    from unnest(v_academias) as u(a);
  insert into espelho.conferencias_tabelas (dia, academia_id, tabela, medida, no_espelho, na_tabela)
  select p_dia, a, 'comissao_fechamentos', 'valores_que_nao_converteram',
         0,
         (select coalesce(sum(coalesce(jsonb_typeof(d.dados->'mes') in ('object', 'array'), false)::int + coalesce(jsonb_typeof(d.dados->'status') in ('object', 'array'), false)::int + ((coalesce(jsonb_typeof(d.dados->'fechadoEm'), 'null') <> 'null' and d.dados->'fechadoEm' <> '""'::jsonb) and espelho.data(d.dados->>'fechadoEm') is null)::int + coalesce(jsonb_typeof(d.dados->'fechadoPorId') in ('object', 'array'), false)::int + coalesce(jsonb_typeof(d.dados->'fechadoPorNome') in ('object', 'array'), false)::int), 0) from espelho.documentos d where d.colecao = 'stronix_comissao_fechamentos' and d.apagado_em is null and d.tenant_id = a and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_comissao_fechamentos/' || d.doc_id)
    from unnest(v_academias) as u(a);

  -- comissao_fechamento_pessoas
  insert into espelho.conferencias_tabelas (dia, academia_id, tabela, medida, no_espelho, na_tabela)
  select p_dia, a, 'comissao_fechamento_pessoas', 'linhas',
         (select count(*) from espelho.documentos d where d.colecao = 'pessoas' and d.apagado_em is null and d.tenant_id = a and d.pai ~ '^artifacts/[^/]+/public/data/stronix_comissao_fechamentos/[^/]+$'),
         (select count(*) from gestao.comissao_fechamento_pessoas x where x.academia_id = a)
    from unnest(v_academias) as u(a);
  insert into espelho.conferencias_tabelas (dia, academia_id, tabela, medida, no_espelho, na_tabela)
  select p_dia, a, 'comissao_fechamento_pessoas', 'desatualizadas',
         0,
         (select count(*) from espelho.documentos d where d.colecao = 'pessoas' and d.apagado_em is null and d.tenant_id = a and d.pai ~ '^artifacts/[^/]+/public/data/stronix_comissao_fechamentos/[^/]+$' and not exists (select 1 from gestao.comissao_fechamento_pessoas x where x.academia_id = d.tenant_id and x.fechamento_mes = substring(d.pai from '[^/]+$') and x.id = d.doc_id and x.doc_atualizado_em is not distinct from d.atualizado_em))
    from unnest(v_academias) as u(a);
  insert into espelho.conferencias_tabelas (dia, academia_id, tabela, medida, no_espelho, na_tabela)
  select p_dia, a, 'comissao_fechamento_pessoas', 'valores_que_nao_converteram',
         0,
         (select coalesce(sum(coalesce(jsonb_typeof(d.dados->'userId') in ('object', 'array'), false)::int + coalesce(jsonb_typeof(d.dados->'authUid') in ('object', 'array'), false)::int + coalesce(jsonb_typeof(d.dados->'nome') in ('object', 'array'), false)::int + coalesce(jsonb_typeof(d.dados->'mes') in ('object', 'array'), false)::int + coalesce(jsonb_typeof(d.dados->'status') in ('object', 'array'), false)::int + ((coalesce(jsonb_typeof(d.dados->'total'), 'null') <> 'null' and d.dados->'total' <> '""'::jsonb) and espelho.inteiro(d.dados->>'total') is null)::int + ((coalesce(jsonb_typeof(d.dados->'porVenda'), 'null') <> 'null' and d.dados->'porVenda' <> '""'::jsonb) and espelho.inteiro(d.dados->>'porVenda') is null)::int + ((coalesce(jsonb_typeof(d.dados->'porMeta'), 'null') <> 'null' and d.dados->'porMeta' <> '""'::jsonb) and espelho.inteiro(d.dados->>'porMeta') is null)::int + ((coalesce(jsonb_typeof(d.dados->'porPremio'), 'null') <> 'null' and d.dados->'porPremio' <> '""'::jsonb) and espelho.inteiro(d.dados->>'porPremio') is null)::int + ((coalesce(jsonb_typeof(d.dados->'descontoTotal'), 'null') <> 'null' and d.dados->'descontoTotal' <> '""'::jsonb) and espelho.inteiro(d.dados->>'descontoTotal') is null)::int + ((coalesce(jsonb_typeof(d.dados->'fechadoEm'), 'null') <> 'null' and d.dados->'fechadoEm' <> '""'::jsonb) and espelho.data(d.dados->>'fechadoEm') is null)::int), 0) from espelho.documentos d where d.colecao = 'pessoas' and d.apagado_em is null and d.tenant_id = a and d.pai ~ '^artifacts/[^/]+/public/data/stronix_comissao_fechamentos/[^/]+$')
    from unnest(v_academias) as u(a);

  -- nps_pesquisas
  insert into espelho.conferencias_tabelas (dia, academia_id, tabela, medida, no_espelho, na_tabela)
  select p_dia, a, 'nps_pesquisas', 'linhas',
         (select count(*) from espelho.documentos d where d.colecao = 'stronix_nps_pesquisas' and d.apagado_em is null and d.tenant_id = a and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_nps_pesquisas/' || d.doc_id),
         (select count(*) from gestao.nps_pesquisas x where x.academia_id = a)
    from unnest(v_academias) as u(a);
  insert into espelho.conferencias_tabelas (dia, academia_id, tabela, medida, no_espelho, na_tabela)
  select p_dia, a, 'nps_pesquisas', 'desatualizadas',
         0,
         (select count(*) from espelho.documentos d where d.colecao = 'stronix_nps_pesquisas' and d.apagado_em is null and d.tenant_id = a and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_nps_pesquisas/' || d.doc_id and not exists (select 1 from gestao.nps_pesquisas x where x.academia_id = d.tenant_id and x.id = d.doc_id and x.doc_atualizado_em is not distinct from d.atualizado_em))
    from unnest(v_academias) as u(a);
  insert into espelho.conferencias_tabelas (dia, academia_id, tabela, medida, no_espelho, na_tabela)
  select p_dia, a, 'nps_pesquisas', 'valores_que_nao_converteram',
         0,
         (select coalesce(sum(coalesce(jsonb_typeof(d.dados->'nome') in ('object', 'array'), false)::int + coalesce(jsonb_typeof(d.dados->'situacao') in ('object', 'array'), false)::int + ((coalesce(jsonb_typeof(d.dados->'ciclo'), 'null') <> 'null' and d.dados->'ciclo' <> '""'::jsonb) and espelho.inteiro4(d.dados->>'ciclo') is null)::int + ((coalesce(jsonb_typeof(d.dados->'inicio'), 'null') <> 'null' and d.dados->'inicio' <> '""'::jsonb) and espelho.dia(d.dados->>'inicio') is null)::int + ((coalesce(jsonb_typeof(d.dados->'fim'), 'null') <> 'null' and d.dados->'fim' <> '""'::jsonb) and espelho.dia(d.dados->>'fim') is null)::int + ((coalesce(jsonb_typeof(d.dados->'criadaEm'), 'null') <> 'null' and d.dados->'criadaEm' <> '""'::jsonb) and espelho.data(d.dados->>'criadaEm') is null)::int + ((coalesce(jsonb_typeof(d.dados->'abertaEm'), 'null') <> 'null' and d.dados->'abertaEm' <> '""'::jsonb) and espelho.data(d.dados->>'abertaEm') is null)::int + ((coalesce(jsonb_typeof(d.dados->'encerradaEm'), 'null') <> 'null' and d.dados->'encerradaEm' <> '""'::jsonb) and espelho.data(d.dados->>'encerradaEm') is null)::int + ((coalesce(jsonb_typeof(d.dados->'atualizadaEm'), 'null') <> 'null' and d.dados->'atualizadaEm' <> '""'::jsonb) and espelho.data(d.dados->>'atualizadaEm') is null)::int + coalesce(jsonb_typeof(d.dados->'atualizadaPor') in ('object', 'array'), false)::int), 0) from espelho.documentos d where d.colecao = 'stronix_nps_pesquisas' and d.apagado_em is null and d.tenant_id = a and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_nps_pesquisas/' || d.doc_id)
    from unnest(v_academias) as u(a);

  -- perfis
  insert into espelho.conferencias_tabelas (dia, academia_id, tabela, medida, no_espelho, na_tabela)
  select p_dia, a, 'perfis', 'linhas',
         (select count(*) from espelho.documentos d where d.colecao = 'stronix_perfis' and d.apagado_em is null and d.tenant_id = a and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_perfis/' || d.doc_id),
         (select count(*) from gestao.perfis x where x.academia_id = a)
    from unnest(v_academias) as u(a);
  insert into espelho.conferencias_tabelas (dia, academia_id, tabela, medida, no_espelho, na_tabela)
  select p_dia, a, 'perfis', 'desatualizadas',
         0,
         (select count(*) from espelho.documentos d where d.colecao = 'stronix_perfis' and d.apagado_em is null and d.tenant_id = a and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_perfis/' || d.doc_id and not exists (select 1 from gestao.perfis x where x.academia_id = d.tenant_id and x.id = d.doc_id and x.doc_atualizado_em is not distinct from d.atualizado_em))
    from unnest(v_academias) as u(a);
  insert into espelho.conferencias_tabelas (dia, academia_id, tabela, medida, no_espelho, na_tabela)
  select p_dia, a, 'perfis', 'valores_que_nao_converteram',
         0,
         (select coalesce(sum(coalesce(jsonb_typeof(d.dados->'nome') in ('object', 'array'), false)::int + coalesce(jsonb_typeof(d.dados->'tipo') in ('object', 'array'), false)::int + ((coalesce(jsonb_typeof(d.dados->'fabrica'), 'null') <> 'null' and d.dados->'fabrica' <> '""'::jsonb) and espelho.booleano(d.dados->'fabrica') is null)::int + ((coalesce(jsonb_typeof(d.dados->'permissoes'), 'null') <> 'null' and d.dados->'permissoes' <> '""'::jsonb) and espelho.textos(d.dados->'permissoes') is null)::int + ((coalesce(jsonb_typeof(d.dados->'versao'), 'null') <> 'null' and d.dados->'versao' <> '""'::jsonb) and espelho.inteiro4(d.dados->>'versao') is null)::int + coalesce(jsonb_typeof(d.dados->'atualizadoPorId') in ('object', 'array'), false)::int + ((coalesce(jsonb_typeof(d.dados->'atualizadoEm'), 'null') <> 'null' and d.dados->'atualizadoEm' <> '""'::jsonb) and espelho.data(d.dados->>'atualizadoEm') is null)::int), 0) from espelho.documentos d where d.colecao = 'stronix_perfis' and d.apagado_em is null and d.tenant_id = a and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_perfis/' || d.doc_id)
    from unnest(v_academias) as u(a);

  -- nextfit_alunos
  insert into espelho.conferencias_tabelas (dia, academia_id, tabela, medida, no_espelho, na_tabela)
  select p_dia, a, 'nextfit_alunos', 'linhas',
         (select count(*) from espelho.documentos d where d.colecao = 'stronix_nextfit_alunos' and d.apagado_em is null and d.tenant_id = a and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_nextfit_alunos/' || d.doc_id),
         (select count(*) from gestao.nextfit_alunos x where x.academia_id = a)
    from unnest(v_academias) as u(a);
  insert into espelho.conferencias_tabelas (dia, academia_id, tabela, medida, no_espelho, na_tabela)
  select p_dia, a, 'nextfit_alunos', 'desatualizadas',
         0,
         (select count(*) from espelho.documentos d where d.colecao = 'stronix_nextfit_alunos' and d.apagado_em is null and d.tenant_id = a and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_nextfit_alunos/' || d.doc_id and not exists (select 1 from gestao.nextfit_alunos x where x.academia_id = d.tenant_id and x.id = d.doc_id and x.doc_atualizado_em is not distinct from d.atualizado_em))
    from unnest(v_academias) as u(a);
  insert into espelho.conferencias_tabelas (dia, academia_id, tabela, medida, no_espelho, na_tabela)
  select p_dia, a, 'nextfit_alunos', 'valores_que_nao_converteram',
         0,
         (select coalesce(sum(coalesce(jsonb_typeof(d.dados->'nomeNextFit') in ('object', 'array'), false)::int + ((coalesce(jsonb_typeof(d.dados->'leadIds'), 'null') <> 'null' and d.dados->'leadIds' <> '""'::jsonb) and espelho.textos(d.dados->'leadIds') is null)::int + coalesce(jsonb_typeof(d.dados->'origem') in ('object', 'array'), false)::int + ((coalesce(jsonb_typeof(d.dados->'atualizadoEm'), 'null') <> 'null' and d.dados->'atualizadoEm' <> '""'::jsonb) and espelho.data(d.dados->>'atualizadoEm') is null)::int), 0) from espelho.documentos d where d.colecao = 'stronix_nextfit_alunos' and d.apagado_em is null and d.tenant_id = a and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_nextfit_alunos/' || d.doc_id)
    from unnest(v_academias) as u(a);

  -- importacoes_nextfit
  insert into espelho.conferencias_tabelas (dia, academia_id, tabela, medida, no_espelho, na_tabela)
  select p_dia, a, 'importacoes_nextfit', 'linhas',
         (select count(*) from espelho.documentos d where d.colecao = 'stronix_importacoes_nextfit' and d.apagado_em is null and d.tenant_id = a and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_importacoes_nextfit/' || d.doc_id),
         (select count(*) from gestao.importacoes_nextfit x where x.academia_id = a)
    from unnest(v_academias) as u(a);
  insert into espelho.conferencias_tabelas (dia, academia_id, tabela, medida, no_espelho, na_tabela)
  select p_dia, a, 'importacoes_nextfit', 'desatualizadas',
         0,
         (select count(*) from espelho.documentos d where d.colecao = 'stronix_importacoes_nextfit' and d.apagado_em is null and d.tenant_id = a and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_importacoes_nextfit/' || d.doc_id and not exists (select 1 from gestao.importacoes_nextfit x where x.academia_id = d.tenant_id and x.id = d.doc_id and x.doc_atualizado_em is not distinct from d.atualizado_em))
    from unnest(v_academias) as u(a);
  insert into espelho.conferencias_tabelas (dia, academia_id, tabela, medida, no_espelho, na_tabela)
  select p_dia, a, 'importacoes_nextfit', 'valores_que_nao_converteram',
         0,
         (select coalesce(sum(((coalesce(jsonb_typeof(d.dados->'importadoEm'), 'null') <> 'null' and d.dados->'importadoEm' <> '""'::jsonb) and espelho.data(d.dados->>'importadoEm') is null)::int + coalesce(jsonb_typeof(d.dados->'importadoPor') in ('object', 'array'), false)::int + coalesce(jsonb_typeof(d.dados->'importadoPorNome') in ('object', 'array'), false)::int + ((coalesce(jsonb_typeof(d.dados->'dataFaltantes'), 'null') <> 'null' and d.dados->'dataFaltantes' <> '""'::jsonb) and espelho.dia(d.dados->>'dataFaltantes') is null)::int + ((coalesce(jsonb_typeof(d.dados->'dataFaltantesAnterior'), 'null') <> 'null' and d.dados->'dataFaltantesAnterior' <> '""'::jsonb) and espelho.dia(d.dados->>'dataFaltantesAnterior') is null)::int), 0) from espelho.documentos d where d.colecao = 'stronix_importacoes_nextfit' and d.apagado_em is null and d.tenant_id = a and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_importacoes_nextfit/' || d.doc_id)
    from unnest(v_academias) as u(a);

  -- presenca_dias: os dias de cada mês no espelho contra as linhas
  insert into espelho.conferencias_tabelas (dia, academia_id, tabela, medida, no_espelho, na_tabela)
  select p_dia, a, 'presenca_dias', 'linhas',
         (select count(*) from espelho.documentos d
           cross join lateral jsonb_each(case when jsonb_typeof(d.dados->'dias') = 'object' then d.dados->'dias' else '{}'::jsonb end) e
           where d.colecao = 'stronix_presencas' and d.apagado_em is null and d.tenant_id = a and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_presencas/' || d.doc_id
             and d.dados ? 'mes' and coalesce(d.dados->>'leadId', '') <> ''
             and espelho.dia(e.key) is not null and jsonb_typeof(e.value) = 'object'),
         (select count(*) from gestao.presenca_dias x where x.academia_id = a)
    from unnest(v_academias) as u(a);

  -- Documento de academia da Gestão que nenhuma tabela recebe (coleção nova).
  insert into espelho.conferencias_tabelas (dia, academia_id, tabela, medida, no_espelho, na_tabela)
  select p_dia, a, '*', 'documentos_sem_tabela',
         (select count(*) from espelho.documentos d
           where d.tenant_id = a and d.apagado_em is null and d.colecao <> 'tenants'
             and not ((d.caminho = 'artifacts/' || d.tenant_id || '/public/data/' || d.colecao || '/' || d.doc_id and d.colecao in ('stronix_users', 'stronix_equipe', 'stronix_professores', 'stronix_funnels', 'stronix_statuses', 'stronix_sources', 'stronix_loss_reasons', 'stronix_modalities', 'stronix_units', 'stronix_dores', 'stronix_tags', 'stronix_planos', 'stronix_leads', 'stronix_interactions', 'stronix_contratos', 'stronix_titulos', 'stronix_comprovantes', 'stronix_aulas', 'stronix_presencas', 'stronix_faltosos', 'stronix_catraca_vinculos', 'stronix_grades', 'stronix_agenda_fixos', 'stronix_agenda_aulas', 'stronix_exp_vagas', 'stronix_freepass', 'stronix_metas', 'stronix_config', 'stronix_registro', 'stronix_rotina_modelos', 'stronix_rotina_versoes', 'stronix_rotina_marcas', 'stronix_daily_goal_history', 'stronix_comissao_regras', 'stronix_comissao_fechamentos', 'stronix_nps_pesquisas', 'stronix_perfis', 'stronix_nextfit_alunos', 'stronix_importacoes_nextfit')) or (d.colecao = 'pessoas' and d.pai ~ '^artifacts/[^/]+/public/data/stronix_comissao_fechamentos/[^/]+$'))),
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
-- Para desligar: select cron.unschedule('gestao-preencher'); select cron.unschedule('gestao-preencher-tudo');

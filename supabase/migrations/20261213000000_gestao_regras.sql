-- Regras de acesso (RLS) das tabelas da STRONIX Gestão: etapa 4, passo 2 do plano da divisão.
-- GERADO por scripts/gerar-regras-gestao.js a partir de supabase/gestao/regras.js. Não edite à mão.
--
-- Só leitura. Quem lê cada tabela segue o allow read da coleção no firestore.rules,
-- com as funções privado.* espelhando as de lá. Ninguém do navegador grava: as
-- gravações chegam no passo 3, em funções do banco. Até o schema gestao ser
-- exposto na API e a integração do Firebase ser ligada no Supabase, nenhum
-- navegador chega a essas tabelas.

create schema if not exists privado;
comment on schema privado is 'Funções das regras de acesso da Gestão (RLS). Espelham as do firestore.rules.';
revoke all on schema privado from public;
grant usage on schema privado to authenticated;

-- O token de quem pede (o ID token do Firebase pela integração de terceiros do
-- Supabase, ou o do próprio Supabase depois). Sem token, objeto vazio.
create function privado.claims() returns jsonb language sql stable set search_path = '' as $f$
  select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb
$f$;

-- request.auth.uid
create function privado.uid() returns text language sql stable set search_path = '' as $f$
  select nullif(privado.claims()->>'sub', '')
$f$;

-- request.auth.token.tenantId: a academia de quem pede, gravada no claim pelo servidor.
create function privado.academia_atual() returns text language sql stable set search_path = '' as $f$
  select case when privado.uid() is null then null else nullif(privado.claims()->>'tenantId', '') end
$f$;

-- isSuperAdmin
create function privado.super_admin() returns boolean language sql stable set search_path = '' as $f$
  select privado.uid() is not null and coalesce(privado.claims()->'superAdmin' = 'true'::jsonb, false)
$f$;

-- tenantActive: sem a academia na tabela, libera (como sem o documento no
-- Firestore); nega a suspensa, o teste vencido e a mensalidade atrasada há mais de 3 dias.
create function privado.academia_ativa() returns boolean language sql stable security definer set search_path = '' as $f$
  select coalesce((
    select a.status is distinct from 'suspended'
      and not (a.status = 'trial' and a.teste_ate is not null and a.teste_ate < now())
      and not (a.outros->>'paymentStatus' = 'overdue'
        and espelho.data(a.outros->>'paymentOverdueSince') is not null
        and now() - espelho.data(a.outros->>'paymentOverdueSince') > interval '3 days')
    from gestao.academias a where a.id = privado.academia_atual()
  ), true)
$f$;

-- hasModule: aqui a falta fecha (academia sem a linha ou sem a lista não tem módulo).
create function privado.tem_modulo(m text) returns boolean language sql stable security definer set search_path = '' as $f$
  select coalesce((select m = any(a.modulos) from gestao.academias a where a.id = privado.academia_atual()), false)
$f$;

-- O cadastro de quem pede: stronix_users/{uid}. O cadastro antigo, com id
-- diferente do uid, a regra não enxerga, como no Firestore.
-- Um tipo próprio, para a regra não prender as colunas de gestao.usuarios.
create type privado.cadastro as (id text, papel text, acesso jsonb, professor_id text);
create function privado.eu() returns privado.cadastro language sql stable security definer set search_path = '' as $f$
  select row(u.id, u.papel, u.acesso, u.professor_id)::privado.cadastro
  from gestao.usuarios u where u.academia_id = privado.academia_atual() and u.id = privado.uid()
$f$;

create function privado.tem_cadastro() returns boolean language sql stable set search_path = '' as $f$
  select (privado.eu()).id is not null
$f$;

-- isAdmin
create function privado.gestor() returns boolean language sql stable set search_path = '' as $f$
  select coalesce((privado.eu()).papel = 'admin', false)
$f$;

-- isProfessor
create function privado.professor() returns boolean language sql stable set search_path = '' as $f$
  select coalesce((privado.eu()).papel = 'professor', false)
$f$;

-- temCopia: a cópia do perfil no cadastro (acesso), que só o servidor grava.
create function privado.tem_copia() returns boolean language sql stable set search_path = '' as $f$
  select coalesce(jsonb_typeof((privado.eu()).acesso) = 'object', false)
$f$;

create function privado.permissoes() returns text[] language sql stable set search_path = '' as $f$
  select coalesce(array(select jsonb_array_elements_text(
    case when jsonb_typeof((privado.eu()).acesso->'permissoes') = 'array' then (privado.eu()).acesso->'permissoes' else '[]' end)), '{}')
$f$;

-- pode: o que era só do gestor. O gestor, ou a cópia com uma das permissões.
create function privado.pode(ps text[]) returns boolean language sql stable set search_path = '' as $f$
  select privado.gestor() or (privado.tem_copia() and privado.permissoes() && ps)
$f$;

-- podePadrao: o que já era de quem vende. Sem cadastro ou sem cópia passa.
create function privado.pode_padrao(ps text[]) returns boolean language sql stable set search_path = '' as $f$
  select not privado.tem_cadastro() or not privado.tem_copia() or privado.gestor() or privado.permissoes() && ps
$f$;

-- alcanceTudo: "Só os dele" é a cópia com alcance 'meu' na área.
create function privado.alcance_tudo(area text) returns boolean language sql stable set search_path = '' as $f$
  select privado.gestor() or not privado.tem_cadastro() or not privado.tem_copia()
    or coalesce((privado.eu()).acesso->'alcance'->>area, 'tudo') <> 'meu'
$f$;

create function privado.professor_de_fabrica() returns boolean language sql stable set search_path = '' as $f$
  select privado.professor() and not privado.tem_copia()
$f$;

-- atende: a conta do atendeLeads (src/lib/acesso.js).
create function privado.atende() returns boolean language sql stable set search_path = '' as $f$
  select not privado.tem_cadastro() or privado.gestor()
    or case when not privado.tem_copia() then not privado.professor()
      when jsonb_typeof((privado.eu()).acesso->'atende') = 'boolean' then ((privado.eu()).acesso->>'atende')::boolean
      else not privado.professor() end
$f$;

create function privado.escreve_no_lead() returns boolean language sql stable set search_path = '' as $f$
  select privado.atende() or privado.pode(array['ficha.mudarFase', 'lead.perda', 'lead.responsavel', 'cadastro.editar',
    'indicacao.cadastrar', 'contrato.editar', 'contrato.corrigir', 'contrato.trancar', 'contrato.cancelar',
    'contrato.transferir', 'contrato.darDias', 'freepass.lancar', 'cfg.manutencao'])
$f$;

create function privado.mexe_no_financeiro() returns boolean language sql stable set search_path = '' as $f$
  select privado.escreve_no_lead() or privado.pode(array['tela.financeiro', 'fin.receber', 'fin.vencimento',
    'fin.renegociar', 'fin.cobranca', 'fin.cancelar', 'fin.desfazer'])
$f$;

-- daAula: o cadastro ligado a um professor.
create function privado.da_aula() returns boolean language sql stable set search_path = '' as $f$
  select (privado.eu()).professor_id is not null
$f$;

-- inTenant e tenantActive juntos: a base de quase toda leitura.
create function privado.na_academia() returns boolean language sql stable set search_path = '' as $f$
  select privado.academia_atual() is not null
$f$;

create function privado.na_academia_ativa() returns boolean language sql stable set search_path = '' as $f$
  select privado.na_academia() and privado.academia_ativa()
$f$;

revoke all on all functions in schema privado from public, anon;
grant execute on all functions in schema privado to authenticated;

grant usage on schema gestao to authenticated;

create policy leitura on gestao.academias for select to authenticated
  using ((select privado.super_admin()) or id = (select privado.academia_atual()));

create policy leitura on gestao.usuarios for select to authenticated
  using (academia_id = (select privado.academia_atual())
    and (select privado.na_academia()));

create policy leitura on gestao.perfis for select to authenticated
  using (academia_id = (select privado.academia_atual())
    and (select privado.na_academia())
    and (select privado.tem_modulo('faltosos')));

create policy leitura on gestao.equipe for select to authenticated
  using (academia_id = (select privado.academia_atual())
    and (select privado.na_academia_ativa())
    and (select privado.pode(array['cfg.equipe'])));

create policy leitura on gestao.leads for select to authenticated
  using (academia_id = (select privado.academia_atual())
    and (select privado.na_academia_ativa()));

create policy leitura on gestao.interacoes for select to authenticated
  using (academia_id = (select privado.academia_atual())
    and (select privado.na_academia_ativa()));

create policy leitura on gestao.origens for select to authenticated
  using (academia_id = (select privado.academia_atual())
    and (select privado.na_academia_ativa()));

create policy leitura on gestao.etapas for select to authenticated
  using (academia_id = (select privado.academia_atual())
    and (select privado.na_academia_ativa()));

create policy leitura on gestao.etiquetas for select to authenticated
  using (academia_id = (select privado.academia_atual())
    and (select privado.na_academia_ativa()));

create policy leitura on gestao.motivos_perda for select to authenticated
  using (academia_id = (select privado.academia_atual())
    and (select privado.na_academia_ativa()));

create policy leitura on gestao.dores for select to authenticated
  using (academia_id = (select privado.academia_atual())
    and (select privado.na_academia_ativa()));

create policy leitura on gestao.funis for select to authenticated
  using (academia_id = (select privado.academia_atual())
    and (select privado.na_academia_ativa()));

create policy leitura on gestao.modalidades for select to authenticated
  using (academia_id = (select privado.academia_atual())
    and (select privado.na_academia_ativa()));

create policy leitura on gestao.unidades for select to authenticated
  using (academia_id = (select privado.academia_atual())
    and (select privado.na_academia_ativa()));

create policy leitura on gestao.professores for select to authenticated
  using (academia_id = (select privado.academia_atual())
    and (select privado.na_academia_ativa()));

create policy leitura on gestao.planos for select to authenticated
  using (academia_id = (select privado.academia_atual())
    and (select privado.na_academia_ativa()));

create policy leitura on gestao.contratos for select to authenticated
  using (academia_id = (select privado.academia_atual())
    and (select privado.na_academia_ativa()));

create policy leitura on gestao.agendamentos for select to authenticated
  using (academia_id = (select privado.academia_atual())
    and (select privado.na_academia_ativa()));

create policy leitura on gestao.exp_vagas for select to authenticated
  using (academia_id = (select privado.academia_atual())
    and (select privado.na_academia_ativa()));

create policy leitura on gestao.agenda_grades for select to authenticated
  using (academia_id = (select privado.academia_atual())
    and (select privado.na_academia_ativa()));

create policy leitura on gestao.meta_dias_batidos for select to authenticated
  using (academia_id = (select privado.academia_atual())
    and (select privado.na_academia_ativa()));

create policy leitura on gestao.rotina_modelos for select to authenticated
  using (academia_id = (select privado.academia_atual())
    and (select privado.na_academia_ativa()));

create policy leitura on gestao.rotina_versoes for select to authenticated
  using (academia_id = (select privado.academia_atual())
    and (select privado.na_academia_ativa()));

create policy leitura on gestao.rotina_marcas for select to authenticated
  using (academia_id = (select privado.academia_atual())
    and (select privado.na_academia_ativa()));

create policy leitura on gestao.agenda_fixos for select to authenticated
  using (academia_id = (select privado.academia_atual())
    and (select privado.na_academia_ativa())
    and (select privado.tem_modulo('faltosos')));

create policy leitura on gestao.agenda_aulas for select to authenticated
  using (academia_id = (select privado.academia_atual())
    and (select privado.na_academia_ativa())
    and (select privado.tem_modulo('faltosos')));

create policy leitura on gestao.faltosos for select to authenticated
  using (academia_id = (select privado.academia_atual())
    and (select privado.na_academia_ativa())
    and (select privado.tem_modulo('faltosos')));

create policy leitura on gestao.freepass for select to authenticated
  using (academia_id = (select privado.academia_atual())
    and (select privado.na_academia_ativa())
    and (select privado.tem_modulo('faltosos')));

create policy leitura on gestao.nps_pesquisas for select to authenticated
  using (academia_id = (select privado.academia_atual())
    and (select privado.na_academia_ativa())
    and (select privado.tem_modulo('faltosos')));

create policy leitura on gestao.presencas_mes for select to authenticated
  using (academia_id = (select privado.academia_atual())
    and (select privado.na_academia_ativa())
    and (select privado.tem_modulo('faltosos')));

create policy leitura on gestao.presenca_dias for select to authenticated
  using (academia_id = (select privado.academia_atual())
    and (select privado.na_academia_ativa())
    and (select privado.tem_modulo('faltosos')));

create policy leitura on gestao.registro for select to authenticated
  using (academia_id = (select privado.academia_atual())
    and (select privado.na_academia_ativa())
    and not (select privado.professor_de_fabrica()) and (select privado.pode_padrao(array['ficha.registro'])));

create policy leitura on gestao.metas for select to authenticated
  using (academia_id = (select privado.academia_atual())
    and (select privado.na_academia_ativa())
    and (select privado.tem_modulo('faltosos')) and ((select privado.atende()) or (select privado.pode(array['cfg.metas', 'tela.gerencial']))));

create policy leitura on gestao.comissao_regras for select to authenticated
  using (academia_id = (select privado.academia_atual())
    and (select privado.na_academia_ativa())
    and (select privado.tem_modulo('faltosos')) and ((select privado.atende()) or (select privado.pode(array['cfg.metas', 'tela.gerencial']))));

create policy leitura on gestao.comissao_fechamentos for select to authenticated
  using (academia_id = (select privado.academia_atual())
    and (select privado.na_academia_ativa())
    and (select privado.tem_modulo('faltosos')) and (select privado.pode(array['cfg.metas'])));

create policy leitura on gestao.comissao_fechamento_pessoas for select to authenticated
  using (academia_id = (select privado.academia_atual())
    and (select privado.na_academia_ativa())
    and (select privado.tem_modulo('faltosos')) and ((select privado.pode(array['cfg.metas'])) or ((select privado.atende()) and auth_uid = (select privado.uid()))));

create policy leitura on gestao.configuracoes for select to authenticated
  using (academia_id = (select privado.academia_atual())
    and (select privado.na_academia_ativa())
    and (id <> 'comissoes' or ((select privado.tem_modulo('faltosos')) and ((select privado.atende()) or (select privado.pode(array['cfg.metas', 'tela.gerencial']))))));

create policy leitura on gestao.titulos for select to authenticated
  using (academia_id = (select privado.academia_atual())
    and (select privado.na_academia_ativa())
    and (select privado.tem_modulo('faltosos')) and (select privado.mexe_no_financeiro()) and ((select privado.alcance_tudo('financeiro')) or dono_auth_uid = (select privado.uid())));

create policy leitura on gestao.comprovantes for select to authenticated
  using (academia_id = (select privado.academia_atual())
    and (select privado.na_academia_ativa())
    and (select privado.tem_modulo('faltosos')) and (select privado.mexe_no_financeiro()) and ((select privado.alcance_tudo('financeiro')) or dono_auth_uid = (select privado.uid())));

create policy leitura on gestao.importacoes_nextfit for select to authenticated
  using (academia_id = (select privado.academia_atual())
    and (select privado.na_academia_ativa())
    and (select privado.tem_modulo('faltosos')) and (select privado.pode(array['faltosos.importar'])));

create policy leitura on gestao.nextfit_alunos for select to authenticated
  using (academia_id = (select privado.academia_atual())
    and (select privado.na_academia_ativa())
    and (select privado.tem_modulo('faltosos')) and (select privado.pode(array['faltosos.importar'])));

create policy leitura on gestao.catraca_vinculos for select to authenticated
  using (academia_id = (select privado.academia_atual())
    and (select privado.na_academia_ativa())
    and (select privado.tem_modulo('faltosos')) and (select privado.pode(array['cfg.conexoes'])));

grant select on gestao.academias, gestao.usuarios, gestao.perfis, gestao.equipe, gestao.leads, gestao.interacoes, gestao.origens, gestao.etapas, gestao.etiquetas, gestao.motivos_perda, gestao.dores, gestao.funis, gestao.modalidades, gestao.unidades, gestao.professores, gestao.planos, gestao.contratos, gestao.agendamentos, gestao.exp_vagas, gestao.agenda_grades, gestao.meta_dias_batidos, gestao.rotina_modelos, gestao.rotina_versoes, gestao.rotina_marcas, gestao.agenda_fixos, gestao.agenda_aulas, gestao.faltosos, gestao.freepass, gestao.nps_pesquisas, gestao.presencas_mes, gestao.presenca_dias, gestao.registro, gestao.metas, gestao.comissao_regras, gestao.comissao_fechamentos, gestao.comissao_fechamento_pessoas, gestao.configuracoes, gestao.titulos, gestao.comprovantes, gestao.importacoes_nextfit, gestao.nextfit_alunos, gestao.catraca_vinculos to authenticated;

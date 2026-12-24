-- Teste das regras de gravação da Gestão (privado.pode_gravar, migration
-- gestao_gravacao) num Postgres local, com dados inventados. Roda pelo
-- supabase/gestao/testar.sh, antes do teste do lote (que troca a regra por uma de
-- teste no fim). Cada caso grava pelo acoes.lote como o navegador e desfaz:
-- o que importa é se passa ou se volta 'sem-permissao'.

create or replace function pg_temp.ok(cond boolean, msg text) returns void language plpgsql as $$
begin
  if cond is distinct from true then raise exception 'FALHOU: %', msg; end if;
end $$;

create or replace function pg_temp.hoje() returns text language sql as $$
  select to_char(now() at time zone 'America/Sao_Paulo', 'YYYY-MM-DD')
$$;

create or replace function pg_temp.caminho(colecao text, id text, academia text) returns text language sql as $$
  select case when colecao = 'tenants' then 'tenants/' || id
    else format('artifacts/%s/public/data/%s/%s', academia, colecao, id) end
$$;

-- As operações. upd recebe os campos num mapa; "a.b" é o campo b dentro de a.
create or replace function pg_temp.set(colecao text, id text, dados jsonb, academia text default 'g1') returns jsonb language sql as $$
  select jsonb_build_object('tipo', 'set', 'caminho', pg_temp.caminho(colecao, id, academia), 'dados', dados)
$$;
create or replace function pg_temp.upd(colecao text, id text, campos jsonb, academia text default 'g1') returns jsonb language sql as $$
  select jsonb_build_object('tipo', 'update', 'caminho', pg_temp.caminho(colecao, id, academia), 'campos',
    (select jsonb_agg(jsonb_build_object('c', to_jsonb(string_to_array(e.key, '.')), 'v', e.value)) from jsonb_each(campos) e))
$$;
create or replace function pg_temp.del(colecao text, id text, academia text default 'g1') returns jsonb language sql as $$
  select jsonb_build_object('tipo', 'delete', 'caminho', pg_temp.caminho(colecao, id, academia))
$$;

-- Grava como o servidor (sem token), para montar os dados.
create or replace function pg_temp.grava(variadic ops jsonb[]) returns void language plpgsql as $$
begin
  perform acoes.lote(to_jsonb(ops));
end $$;

-- Grava como o navegador de quem ('uid' ou 'uid@academia') e desfaz. Devolve
-- 'passou' ou a mensagem do erro.
create or replace function pg_temp.tenta(quem text, variadic ops jsonb[]) returns text language plpgsql as $$
declare
  m text;
  uid text := split_part(quem, '@', 1);
  academia text := coalesce(nullif(split_part(quem, '@', 2), ''), 'g1');
begin
  perform set_config('request.jwt.claims', jsonb_build_object('sub', uid, 'role', 'authenticated', 'tenantId', academia)::text, true);
  perform set_config('role', 'authenticated', true);
  begin
    perform acoes.lote(to_jsonb(ops));
    raise exception using errcode = 'P0001', message = 'passou';
  exception when others then m := sqlerrm;
  end;
  perform set_config('role', 'none', true);
  perform set_config('request.jwt.claims', '', true);
  return m;
end $$;

create or replace function pg_temp.pode(msg text, quem text, variadic ops jsonb[]) returns void language plpgsql as $$
declare r text := pg_temp.tenta(quem, variadic ops);
begin
  if r is distinct from 'passou' then raise exception 'FALHOU (devia passar, deu %): %', r, msg; end if;
end $$;
create or replace function pg_temp.nao(msg text, quem text, variadic ops jsonb[]) returns void language plpgsql as $$
declare r text := pg_temp.tenta(quem, variadic ops);
begin
  if r is distinct from 'sem-permissao' then raise exception 'FALHOU (devia recusar, deu %): %', r, msg; end if;
end $$;

-- g1: Gestão ativa. g2: suspensa. g3: sem o módulo.
insert into gestao.academias (id, nome, status, modulos) values
  ('g1', 'Academia G1', 'active', array['faltosos']),
  ('g2', 'Academia G2', 'suspended', array['faltosos']),
  ('g3', 'Academia G3', 'active', array[]::text[]);

insert into gestao.usuarios (academia_id, id, nome, papel, auth_uid, professor_id, acesso) values
  ('g1', 'g', 'Gestora', 'admin', 'g', null, null),
  ('g1', 'c', 'Consultor', 'consultor', 'c', null, null),
  ('g1', 'c2', 'Outro consultor', 'consultor', 'c2', null, null),
  ('g1', 'cp', 'Só recebe', 'consultor', 'cp', null, '{"permissoes":["tela.financeiro","fin.receber"],"atende":true}'),
  ('g1', 'cx', 'Recepção', 'consultor', 'cx', null, '{"permissoes":[],"atende":false}'),
  ('g1', 'cc', 'Cuida do CRM', 'consultor', 'cc', null, '{"permissoes":["cfg.crm","lead.criar"],"atende":true}'),
  ('g1', 'eq', 'Cuida da equipe', 'consultor', 'eq', null, '{"permissoes":["cfg.equipe"],"atende":false}'),
  ('g1', 'p', 'Professor', 'professor', 'p', 'P1', null),
  ('g2', 'g2', 'Gestor G2', 'admin', 'g2', null, null),
  ('g3', 'g3', 'Gestor G3', 'admin', 'g3', null, null);

select pg_temp.grava(
  pg_temp.set('stronix_leads', 'L1', '{"name":"Ana","consultantId":"c","consultantAuthUid":"c","interactionsCount":2}'),
  pg_temp.set('stronix_contratos', 'K1', '{"leadId":"L1","status":"ativo","value":100,"consultantAuthUid":"c","planName":"Mensal"}'),
  pg_temp.set('stronix_interactions', 'I1', '{"leadId":"L1","type":"note","consultantAuthUid":"c","actorAuthUid":"c"}'),
  pg_temp.set('stronix_titulos', 'T1', '{"tenantId":"g1","leadId":"L1","contratoId":"K1","rotulo":"Parcela 1","ordem":0,
    "valorCentavos":10000,"vencimento":"2026-12-20","status":"aberto","donoAuthUid":"c","criadoPorId":"c","criadoPorNome":"Consultor",
    "criadoEm":"2026-12-01T12:00:00.000000000Z"}'),
  pg_temp.set('stronix_titulos', 'TP', '{"tenantId":"g1","leadId":"L1","contratoId":"K1","rotulo":"Parcela 2","ordem":1,
    "valorCentavos":10000,"vencimento":"2026-11-20","status":"pago","donoAuthUid":"c","criadoPorId":"c","criadoPorNome":"Consultor",
    "criadoEm":"2026-11-01T12:00:00.000000000Z",
    "recebimento":{"valorCentavos":10000,"forma":"Cartão de crédito","vezesCartao":1,"data":"2026-11-20","porId":"c","porNome":"Consultor",
      "registradoEm":"2026-11-20T12:00:00.000000000Z","restanteId":null,"bandeira":"Visa","autorizacao":null,"nsu":"NSU1","detalhe":null,
      "obs":null,"titularNome":null,"titularCpf":null,"multaCentavos":0,"jurosCentavos":0,"acrescimoDispensado":null}}'),
  pg_temp.set('stronix_aulas', 'A1', '{"leadId":"L1","status":"agendada","scheduledFor":"2026-12-20T18:00:00.000000000Z","consultantAuthUid":"c"}'),
  pg_temp.set('stronix_aulas', 'A0', '{"leadId":"L1","status":"cancelled","scheduledFor":"2026-12-20T18:00:00.000000000Z","consultantAuthUid":"c"}'),
  pg_temp.set('stronix_exp_vagas', 'h1_2026-12-20_1', '{"tenantId":"g1","horarioId":"h1","dia":"2026-12-20","n":1,
    "inicio":"2026-12-20T18:00:00.000000000Z","aulaId":"A1","porUid":"c","em":"2026-12-01T12:00:00.000000000Z"}'),
  pg_temp.set('stronix_exp_vagas', 'h1_2026-12-20_2', '{"tenantId":"g1","horarioId":"h1","dia":"2026-12-20","n":2,
    "inicio":"2026-12-20T18:00:00.000000000Z","aulaId":"A0","porUid":"c","em":"2026-12-01T12:00:00.000000000Z"}'),
  pg_temp.set('stronix_faltosos', 'L1', '{"leadId":"L1","professorId":"P1","status":"faltando","tarefa":{"status":"pendente","tipo":"falta","inicioFalta":"2026-12-01"}}'),
  pg_temp.set('stronix_faltosos', 'L2', '{"leadId":"L2","professorId":"P2","status":"faltando","tarefa":{"status":"pendente","tipo":"falta","inicioFalta":"2026-12-01"}}'),
  pg_temp.set('stronix_faltosos', 'L3', '{"leadId":"L3","professorId":"P1","status":"risco","tarefa":{"status":"pendente","tipo":"risco","inicioFalta":"2026-12-01"}}'),
  pg_temp.set('stronix_comissao_fechamentos', '2026-10', '{"tenantId":"g1","mes":"2026-10","status":"fechado","regras":[],"config":{},
    "fechadoPorId":"g","fechadoPorNome":"Gestora","fechadoEm":"2026-11-02T12:00:00.000000000Z","reaberturas":[]}'),
  pg_temp.set('stronix_rotina_marcas', 'c_' || pg_temp.hoje() || '_t2', jsonb_build_object('consultantId', 'c', 'consultantAuthUid', 'c',
    'date', pg_temp.hoje(), 'modelId', 'M1', 'taskId', 't2', 'taskTitle', 'Ligar', 'taskTime', null, 'doneAt', '{"__op":"agora"}'::jsonb, 'note', ''))
);
select pg_temp.ok((select count(*) = 2 from gestao.titulos t where t.academia_id = 'g1'), 'dados montados');

-- Sem token de verdade e sem cadastro ------------------------------------------------
select pg_temp.nao('sem cadastro não cria lead dos outros', 'zz', pg_temp.set('stronix_leads', 'N', '{"name":"Zé","consultantAuthUid":"c"}'));
select pg_temp.nao('nada grava em academias pelo navegador', 'g', pg_temp.upd('tenants', 'g1', '{"nome":"Outra"}'));
select pg_temp.nao('perfis só pelo servidor', 'g', pg_temp.set('stronix_perfis', 'P', '{"nome":"Novo"}'));
select pg_temp.nao('vínculos da catraca só pelo servidor', 'g', pg_temp.set('stronix_catraca_vinculos', 'V', '{"leadId":"L1"}'));

-- Leads ---------------------------------------------------------------------------------
select pg_temp.pode('consultor cria lead no próprio nome', 'c',
  pg_temp.set('stronix_leads', 'N', '{"name":"Novo","consultantId":"c","consultantAuthUid":"c"}'));
select pg_temp.nao('consultor não cria lead no nome de outro', 'c',
  pg_temp.set('stronix_leads', 'N', '{"name":"Novo","consultantId":"g","consultantAuthUid":"g"}'));
select pg_temp.pode('gestora cria lead para outro', 'g',
  pg_temp.set('stronix_leads', 'N', '{"name":"Novo","consultantId":"c","consultantAuthUid":"c"}'));
select pg_temp.nao('professor não cria lead', 'p',
  pg_temp.set('stronix_leads', 'N', '{"name":"Novo","consultantId":"p","consultantAuthUid":"p"}'));
select pg_temp.nao('cópia sem lead.criar não cria lead', 'cp',
  pg_temp.set('stronix_leads', 'N', '{"name":"Novo","consultantId":"cp","consultantAuthUid":"cp"}'));
select pg_temp.pode('cópia com lead.criar cria lead', 'cc',
  pg_temp.set('stronix_leads', 'N', '{"name":"Novo","consultantId":"cc","consultantAuthUid":"cc"}'));
select pg_temp.nao('academia suspensa não grava lead', 'g2@g2',
  pg_temp.set('stronix_leads', 'N', '{"name":"Novo","consultantId":"g2","consultantAuthUid":"g2"}', 'g2'));
select pg_temp.pode('sem o módulo grava lead', 'g3@g3',
  pg_temp.set('stronix_leads', 'N', '{"name":"Novo","consultantId":"g3","consultantAuthUid":"g3"}', 'g3'));
select pg_temp.pode('professor registra contato no lead (+1 e agora)', 'p',
  pg_temp.upd('stronix_leads', 'L1', '{"interactionsCount":3,"lastInteractionAt":{"__op":"agora"}}'));
select pg_temp.pode('professor soma pelo somar do lote', 'p',
  pg_temp.upd('stronix_leads', 'L1', '{"interactionsCount":{"__op":"somar","n":1}}'));
select pg_temp.nao('professor não soma 2', 'p', pg_temp.upd('stronix_leads', 'L1', '{"interactionsCount":4}'));
select pg_temp.nao('professor não grava outro instante', 'p',
  pg_temp.upd('stronix_leads', 'L1', '{"lastInteractionAt":"2026-01-01T00:00:00.000000000Z"}'));
select pg_temp.nao('professor não muda o nome', 'p', pg_temp.upd('stronix_leads', 'L1', '{"name":"Outra"}'));
select pg_temp.pode('professor agenda', 'p',
  pg_temp.upd('stronix_leads', 'L1', '{"appointmentType":"aula","appointmentScheduledFor":"2026-12-20T18:00:00.000000000Z"}'));
select pg_temp.nao('professor não marca desfecho', 'p', pg_temp.upd('stronix_leads', 'L1', '{"appointmentOutcome":"compareceu"}'));
select pg_temp.pode('professor limpa desfecho', 'p', pg_temp.upd('stronix_leads', 'L1', '{"appointmentOutcome":null}'));
select pg_temp.nao('dono do lead muda junto: só o id não', 'c', pg_temp.upd('stronix_leads', 'L1', '{"consultantId":"c2"}'));
select pg_temp.pode('dono do lead muda junto', 'c', pg_temp.upd('stronix_leads', 'L1', '{"consultantId":"c2","consultantAuthUid":"c2"}'));
select pg_temp.nao('cópia sem lead.responsavel não troca o dono', 'cc',
  pg_temp.upd('stronix_leads', 'L1', '{"consultantId":"c2","consultantAuthUid":"c2"}'));
select pg_temp.nao('recepção sem permissão de lead não edita', 'cx', pg_temp.upd('stronix_leads', 'L1', '{"name":"Outra"}'));
select pg_temp.nao('consultor sem cópia não exclui lead', 'c', pg_temp.del('stronix_leads', 'L1'));
select pg_temp.pode('gestora exclui lead', 'g', pg_temp.del('stronix_leads', 'L1'));

-- Interações ------------------------------------------------------------------------------
select pg_temp.pode('consultor cria interação', 'c', pg_temp.set('stronix_interactions', 'I2', '{"leadId":"L1","type":"call","consultantAuthUid":"c"}'));
select pg_temp.pode('professor cria anotação no nome dele', 'p',
  pg_temp.set('stronix_interactions', 'I2', '{"leadId":"L1","type":"note","actorAuthUid":"p"}'));
select pg_temp.nao('professor não cria ligação', 'p',
  pg_temp.set('stronix_interactions', 'I2', '{"leadId":"L1","type":"call","actorAuthUid":"p"}'));
select pg_temp.nao('professor não cria no nome de outro', 'p',
  pg_temp.set('stronix_interactions', 'I2', '{"leadId":"L1","type":"note","actorAuthUid":"c"}'));
select pg_temp.pode('consultor edita a interação dele', 'c', pg_temp.upd('stronix_interactions', 'I1', '{"text":"Oi"}'));
select pg_temp.nao('outro consultor não edita', 'c2', pg_temp.upd('stronix_interactions', 'I1', '{"text":"Oi"}'));
select pg_temp.nao('professor não edita interação', 'p', pg_temp.upd('stronix_interactions', 'I1', '{"text":"Oi"}'));

-- Cadastro da equipe ------------------------------------------------------------------------
select pg_temp.pode('a pessoa muda o próprio nome', 'c', pg_temp.upd('stronix_users', 'c', '{"name":"Novo nome"}'));
select pg_temp.nao('ninguém muda o próprio papel', 'c', pg_temp.upd('stronix_users', 'c', '{"role":"admin"}'));
select pg_temp.nao('nem a gestora muda papel pelo navegador', 'g', pg_temp.upd('stronix_users', 'c', '{"role":"professor"}'));
select pg_temp.nao('ninguém muda o acesso pelo navegador', 'g', pg_temp.upd('stronix_users', 'c', '{"acesso":{"permissoes":["lead.excluir"]}}'));
select pg_temp.nao('ninguém muda o próprio nível', 'c', pg_temp.upd('stronix_users', 'c', '{"nivel":"senior"}'));
select pg_temp.nao('consultor não muda o cadastro de outro', 'c', pg_temp.upd('stronix_users', 'c2', '{"name":"X"}'));
select pg_temp.pode('gestora muda o nome de outro', 'g', pg_temp.upd('stronix_users', 'c', '{"name":"X"}'));
select pg_temp.pode('cfg.equipe muda o nome de um consultor', 'eq', pg_temp.upd('stronix_users', 'c', '{"name":"X"}'));
select pg_temp.nao('cfg.equipe não mexe no gestor', 'eq', pg_temp.upd('stronix_users', 'g', '{"name":"X"}'));
select pg_temp.nao('navegador não cria cadastro', 'g', pg_temp.set('stronix_users', 'novo', '{"name":"Novo"}'));
select pg_temp.nao('navegador não apaga cadastro', 'g', pg_temp.del('stronix_users', 'c'));

-- Catálogos e configurações ------------------------------------------------------------------
select pg_temp.pode('gestora cria origem', 'g', pg_temp.set('stronix_sources', 'S1', '{"name":"Insta"}'));
select pg_temp.nao('consultor sem cópia não cria origem', 'c', pg_temp.set('stronix_sources', 'S1', '{"name":"Insta"}'));
select pg_temp.pode('cópia com cfg.crm cria origem', 'cc', pg_temp.set('stronix_sources', 'S1', '{"name":"Insta"}'));
select pg_temp.pode('cfg.crm grava a configuração geral', 'cc', pg_temp.set('stronix_config', 'general', '{"metaWeekdays":[1,2,3]}'));
select pg_temp.nao('cfg.crm não grava a do financeiro', 'cc', pg_temp.set('stronix_config', 'financeiro', '{"multa":2}'));
select pg_temp.pode('gestora grava a configuração das comissões', 'g', pg_temp.set('stronix_config', 'comissoes',
  '{"tenantId":"g1","quando":"venda","canceladaDepois":"descontar","niveisMeta":"alto","migrado":true,"atualizadoPorId":"g","atualizadoEm":{"__op":"agora"}}'));
select pg_temp.nao('comissões: chave a mais recusa', 'g', pg_temp.set('stronix_config', 'comissoes',
  '{"tenantId":"g1","quando":"venda","extra":1,"atualizadoPorId":"g","atualizadoEm":{"__op":"agora"}}'));
select pg_temp.nao('comissões: instante que não é o de agora recusa', 'g', pg_temp.set('stronix_config', 'comissoes',
  '{"tenantId":"g1","quando":"venda","atualizadoPorId":"g","atualizadoEm":"2026-01-01T00:00:00.000000000Z"}'));

-- Títulos --------------------------------------------------------------------------------------
select pg_temp.pode('cria parcela com o dono do lead', 'c', pg_temp.set('stronix_titulos', 'T9',
  '{"tenantId":"g1","leadId":"L1","contratoId":"K1","rotulo":"Parcela 3","ordem":2,"valorCentavos":5000,"vencimento":"2027-01-20",
    "status":"aberto","donoAuthUid":"c","criadoPorId":"c","criadoPorNome":"Consultor","criadoEm":{"__op":"agora"}}'));
select pg_temp.nao('parcela com outro dono recusa', 'c', pg_temp.set('stronix_titulos', 'T9',
  '{"tenantId":"g1","leadId":"L1","contratoId":"K1","rotulo":"Parcela 3","ordem":2,"valorCentavos":5000,"vencimento":"2027-01-20",
    "status":"aberto","donoAuthUid":"c2","criadoPorId":"c","criadoPorNome":"Consultor","criadoEm":{"__op":"agora"}}'));
select pg_temp.nao('parcela já paga não se cria', 'c', pg_temp.set('stronix_titulos', 'T9',
  '{"tenantId":"g1","leadId":"L1","contratoId":"K1","rotulo":"Parcela 3","ordem":2,"valorCentavos":5000,"vencimento":"2027-01-20",
    "status":"pago","criadoPorId":"c","criadoPorNome":"Consultor","criadoEm":{"__op":"agora"}}'));
select pg_temp.nao('parcela sem o módulo recusa', 'g3@g3', pg_temp.set('stronix_titulos', 'T9',
  '{"tenantId":"g3","leadId":"L1","contratoId":"K1","rotulo":"Parcela 3","ordem":2,"valorCentavos":5000,"vencimento":"2027-01-20",
    "status":"aberto","criadoPorId":"g3","criadoPorNome":"Gestor","criadoEm":{"__op":"agora"}}', 'g3'));
select pg_temp.nao('recepção sem financeiro não cria parcela', 'cx', pg_temp.set('stronix_titulos', 'T9',
  '{"tenantId":"g1","leadId":"L1","contratoId":"K1","rotulo":"Parcela 3","ordem":2,"valorCentavos":5000,"vencimento":"2027-01-20",
    "status":"aberto","criadoPorId":"cx","criadoPorNome":"Recepção","criadoEm":{"__op":"agora"}}'));

-- O recebimento completo de uma parcela (mexe no restanteId e no valor conforme o caso).
create or replace function pg_temp.receb(valor integer, restante text default null, forma text default 'Pix') returns jsonb language sql as $$
  select jsonb_build_object('status', 'pago', 'recebimento', jsonb_build_object('valorCentavos', valor, 'forma', forma,
    'vezesCartao', 1, 'data', '2026-12-13', 'porId', 'c', 'porNome', 'Consultor', 'registradoEm', '{"__op":"agora"}'::jsonb,
    'restanteId', restante, 'bandeira', null, 'autorizacao', null, 'nsu', null, 'detalhe', null, 'obs', null,
    'titularNome', null, 'titularCpf', null, 'multaCentavos', 0, 'jurosCentavos', 0, 'acrescimoDispensado', null))
$$;
create or replace function pg_temp.restante(valor integer) returns jsonb language sql as $$
  select pg_temp.set('stronix_titulos', 'T1r', jsonb_build_object('tenantId', 'g1', 'leadId', 'L1', 'contratoId', 'K1',
    'rotulo', 'Restante', 'ordem', 0, 'valorCentavos', valor, 'vencimento', '2026-12-27', 'status', 'aberto', 'donoAuthUid', 'c',
    'criadoPorId', 'c', 'criadoPorNome', 'Consultor', 'criadoEm', '{"__op":"agora"}'::jsonb, 'restanteDe', 'T1'))
$$;

select pg_temp.pode('recebe a parcela inteira', 'c', pg_temp.upd('stronix_titulos', 'T1', pg_temp.receb(10000)));
select pg_temp.pode('cópia com fin.receber recebe', 'cp', pg_temp.upd('stronix_titulos', 'T1', pg_temp.receb(10000)));
select pg_temp.nao('recepção sem financeiro não recebe', 'cx', pg_temp.upd('stronix_titulos', 'T1', pg_temp.receb(10000)));
select pg_temp.nao('recebe mais que a parcela', 'c', pg_temp.upd('stronix_titulos', 'T1', pg_temp.receb(12000)));
select pg_temp.nao('forma de pagamento desconhecida', 'c', pg_temp.upd('stronix_titulos', 'T1', pg_temp.receb(10000, null, 'Cheque')));
select pg_temp.nao('recebimento sem uma chave', 'c', pg_temp.upd('stronix_titulos', 'T1',
  pg_temp.receb(10000) #- '{recebimento,obs}'));
select pg_temp.nao('parcial sem o restante', 'c', pg_temp.upd('stronix_titulos', 'T1', pg_temp.receb(6000, 'T1r')));
select pg_temp.pode('parcial com o restante no mesmo lote', 'c',
  pg_temp.upd('stronix_titulos', 'T1', pg_temp.receb(6000, 'T1r')), pg_temp.restante(4000));
select pg_temp.pode('parcial com o restante antes no lote', 'c',
  pg_temp.restante(4000), pg_temp.upd('stronix_titulos', 'T1', pg_temp.receb(6000, 'T1r')));
select pg_temp.nao('restante com o valor errado', 'c',
  pg_temp.upd('stronix_titulos', 'T1', pg_temp.receb(6000, 'T1r')), pg_temp.restante(5000));
select pg_temp.nao('restante sozinho não se cria', 'c', pg_temp.restante(4000));
select pg_temp.nao('consultor sem cópia não desfaz recebimento', 'c', pg_temp.upd('stronix_titulos', 'TP',
  jsonb_build_object('status', 'aberto', 'recebimento', null, 'estornos', jsonb_build_array(jsonb_build_object('motivo', 'Errado',
    'porId', 'c', 'porNome', 'C', 'em', '2026-12-13T12:00:00.000Z',
    'recebimento', (select doc->'recebimento' from (select privado.doc_da_linha('titulos', to_jsonb(t)) doc from gestao.titulos t where t.academia_id = 'g1' and t.id = 'TP') x))))));
select pg_temp.pode('gestora desfaz recebimento', 'g', pg_temp.upd('stronix_titulos', 'TP',
  jsonb_build_object('status', 'aberto', 'recebimento', null, 'estornos', jsonb_build_array(jsonb_build_object('motivo', 'Errado',
    'porId', 'g', 'porNome', 'G', 'em', '2026-12-13T12:00:00.000Z',
    'recebimento', (select doc->'recebimento' from (select privado.doc_da_linha('titulos', to_jsonb(t)) doc from gestao.titulos t where t.academia_id = 'g1' and t.id = 'TP') x))))));
select pg_temp.pode('gestora cancela parcela', 'g', pg_temp.upd('stronix_titulos', 'T1',
  '{"status":"cancelado","cancelamento":{"motivo":"Errada","porId":"g","porNome":"G","em":{"__op":"agora"}}}'));
select pg_temp.nao('consultor sem cópia não cancela parcela', 'c', pg_temp.upd('stronix_titulos', 'T1',
  '{"status":"cancelado","cancelamento":{"motivo":"Errada","porId":"c","porNome":"C","em":{"__op":"agora"}}}'));
select pg_temp.pode('consultor cancela parcela junto com o contrato', 'c',
  pg_temp.upd('stronix_contratos', 'K1', '{"status":"cancelado"}'),
  pg_temp.upd('stronix_titulos', 'T1', '{"status":"cancelado","cancelamento":{"motivo":"Contrato cancelado","porId":"c","porNome":"C","em":{"__op":"agora"}}}'));
select pg_temp.nao('"Contrato cancelado" sem cancelar o contrato', 'c',
  pg_temp.upd('stronix_titulos', 'T1', '{"status":"cancelado","cancelamento":{"motivo":"Contrato cancelado","porId":"c","porNome":"C","em":{"__op":"agora"}}}'));
select pg_temp.pode('corrige o valor junto com o contrato', 'c',
  pg_temp.upd('stronix_contratos', 'K1', '{"value":120,"updatedAt":{"__op":"agora"}}'),
  pg_temp.upd('stronix_titulos', 'T1', '{"valorCentavos":12000,"correcoesValor":[{"de":10000,"para":12000,"porId":"c","porNome":"C","em":"x"}]}'));
select pg_temp.nao('corrige o valor sem mexer no contrato', 'c',
  pg_temp.upd('stronix_titulos', 'T1', '{"valorCentavos":12000,"correcoesValor":[{"de":10000,"para":12000,"porId":"c","porNome":"C","em":"x"}]}'));
select pg_temp.pode('troca o vencimento', 'c', pg_temp.upd('stronix_titulos', 'T1',
  '{"vencimento":"2026-12-28","trocasVencimento":[{"de":"2026-12-20","para":"2026-12-28","motivo":"Pediu","porId":"c","porNome":"C","em":"x"}]}'));
select pg_temp.nao('troca o vencimento sem o motivo', 'c', pg_temp.upd('stronix_titulos', 'T1',
  '{"vencimento":"2026-12-28","trocasVencimento":[{"de":"2026-12-20","para":"2026-12-28","motivo":"","porId":"c","porNome":"C","em":"x"}]}'));
select pg_temp.pode('a parcela segue o dono novo do lead', 'c',
  pg_temp.upd('stronix_leads', 'L1', '{"consultantId":"c2","consultantAuthUid":"c2"}'),
  pg_temp.upd('stronix_titulos', 'T1', '{"donoAuthUid":"c2"}'));
select pg_temp.nao('a parcela não vai para quem não é o dono', 'c', pg_temp.upd('stronix_titulos', 'T1', '{"donoAuthUid":"c2"}'));
select pg_temp.pode('quem recebe completa a autorização vazia', 'cp',
  pg_temp.upd('stronix_titulos', 'TP', '{"recebimento.autorizacao":"ABC123"}'));
select pg_temp.nao('quem recebe não corrige o NSU preenchido', 'cp',
  pg_temp.upd('stronix_titulos', 'TP', '{"recebimento.nsu":"OUTRO"}'));
select pg_temp.pode('a gestora corrige o NSU', 'g', pg_temp.upd('stronix_titulos', 'TP', '{"recebimento.nsu":"OUTRO"}'));
select pg_temp.nao('autorização fora do formato', 'g', pg_temp.upd('stronix_titulos', 'TP', '{"recebimento.autorizacao":"abc 1"}'));
select pg_temp.nao('ninguém apaga parcela', 'g', pg_temp.del('stronix_titulos', 'T1'));

-- Comprovantes ----------------------------------------------------------------------------------
create or replace function pg_temp.comprovante() returns jsonb language sql as $$
  select pg_temp.set('stronix_comprovantes', 'C1', '{"tenantId":"g1","leadId":"L1","contratoId":"K1","codigo":"REC-20261213-AB12",
    "status":"valido","aluno":"Ana","plano":"Mensal","itens":[{"rotulo":"Parcela 1","valorCentavos":10000}],"acrescimoDispensado":null,
    "totalCentavos":10000,"forma":"Pix","vezesCartao":null,"bandeira":null,"data":"2026-12-13","recebidoPorId":"c",
    "recebidoPorNome":"Consultor","tituloIds":["T1"],"criadoEm":{"__op":"agora"},"cancelamento":null,"donoAuthUid":"c"}')
$$;
select pg_temp.pode('comprovante nasce com o recebimento', 'c',
  pg_temp.upd('stronix_titulos', 'T1', pg_temp.receb(10000)), pg_temp.comprovante());
select pg_temp.nao('comprovante sem a parcela paga', 'c', pg_temp.comprovante());

-- Agenda ------------------------------------------------------------------------------------------
create or replace function pg_temp.aula(status text default 'aberta', ocupadas integer default 1, quem text default 'c') returns jsonb language sql as $$
  select pg_temp.set('stronix_agenda_aulas', 'gr_2026-12-20_1800', jsonb_build_object('tenantId', 'g1', 'gradeId', 'gr',
    'horarioId', 'h', 'modalidadeId', 'm', 'unitId', '', 'professorId', 'P1', 'professorName', 'Prof', 'dia', '2026-12-20',
    'inicio', '18:00', 'duracaoMin', 60, 'vagas', 10, 'status', status, 'ocupadas', ocupadas, 'reservas', '[{"leadId":"L1"}]'::jsonb,
    'fila', '[]'::jsonb, 'alunoIds', '["L1"]'::jsonb, 'excecoes', '[]'::jsonb, 'atualizadoPorId', quem, 'atualizadoEm', '{"__op":"agora"}'::jsonb))
$$;
select pg_temp.pode('consultor marca aula', 'c', pg_temp.aula());
select pg_temp.pode('professor de fábrica marca aula', 'p', pg_temp.aula('aberta', 1, 'p'));
select pg_temp.nao('aula gravada no nome de outro', 'c', pg_temp.aula('aberta', 1, 'g'));
select pg_temp.nao('cópia sem agenda.marcar não marca', 'cp', pg_temp.aula('aberta', 1, 'cp'));
select pg_temp.nao('mais ocupadas que vagas', 'c', pg_temp.aula('aberta', 11));
select pg_temp.nao('consultor sem cópia não cancela a aula', 'c', pg_temp.aula('cancelada'));
select pg_temp.pode('gestora cancela a aula', 'g', pg_temp.aula('cancelada', 1, 'g'));

-- Vagas da aula experimental: a vaga nasce com o agendamento no mesmo lote.
create or replace function pg_temp.vaga(id text, aula text, n integer default 3) returns jsonb language sql as $$
  select pg_temp.set('stronix_exp_vagas', id, jsonb_build_object('tenantId', 'g1', 'horarioId', 'h1', 'dia', '2026-12-20', 'n', n,
    'inicio', '2026-12-20T18:00:00.000000000Z', 'aulaId', aula, 'porUid', 'c', 'em', '{"__op":"agora"}'::jsonb))
$$;
create or replace function pg_temp.agendamento(id text) returns jsonb language sql as $$
  select pg_temp.set('stronix_aulas', id, '{"leadId":"L1","status":"agendada","scheduledFor":"2026-12-20T18:00:00.000000000Z","consultantAuthUid":"c"}')
$$;
select pg_temp.pode('vaga com o agendamento no mesmo lote', 'c', pg_temp.agendamento('A2'), pg_temp.vaga('h1_2026-12-20_3', 'A2'));
select pg_temp.nao('vaga sem agendamento', 'c', pg_temp.vaga('h1_2026-12-20_3', 'A9'));
select pg_temp.nao('vaga com o id errado', 'c', pg_temp.agendamento('A2'), pg_temp.vaga('h1_2026-12-20_4', 'A2'));
select pg_temp.nao('vaga ocupada não se regrava', 'c', pg_temp.agendamento('A2'), pg_temp.vaga('h1_2026-12-20_1', 'A2', 1));
select pg_temp.pode('vaga vencida (registro cancelado) se regrava', 'c', pg_temp.agendamento('A2'), pg_temp.vaga('h1_2026-12-20_2', 'A2', 2));
select pg_temp.pode('a vaga se libera quando o registro sai do horário no mesmo lote', 'c',
  pg_temp.upd('stronix_aulas', 'A1', '{"status":"cancelled"}'), pg_temp.agendamento('A2'), pg_temp.vaga('h1_2026-12-20_1', 'A2', 1));
select pg_temp.nao('agendamento muda de dono sem ser pelo servidor', 'c', pg_temp.upd('stronix_aulas', 'A1', '{"consultantAuthUid":"c2"}'));

-- Faltosos ------------------------------------------------------------------------------------------
create or replace function pg_temp.contato(status text, feita_por text default 'p') returns jsonb language sql as $$
  select jsonb_build_object('tarefa.status', status, 'tarefa.feitaEm', '{"__op":"agora"}'::jsonb, 'tarefa.feitaPor', feita_por,
    'tarefa.feitaPorNome', 'Professor', 'tarefa.canal', 'whatsapp', 'tarefa.resultado', 'conversou')
$$;
select pg_temp.pode('professor fecha a tarefa do aluno dele', 'p', pg_temp.upd('stronix_faltosos', 'L1', pg_temp.contato('feita')));
select pg_temp.pode('professor marca que voltou', 'p', pg_temp.upd('stronix_faltosos', 'L1', pg_temp.contato('voltou')));
select pg_temp.nao('feitaPor de outro', 'p', pg_temp.upd('stronix_faltosos', 'L1', pg_temp.contato('feita', 'c')));
select pg_temp.nao('aluno de outro professor', 'p', pg_temp.upd('stronix_faltosos', 'L2', pg_temp.contato('feita')));
select pg_temp.nao('"Já voltou" não vale na de risco', 'p', pg_temp.upd('stronix_faltosos', 'L3', pg_temp.contato('voltou')));
select pg_temp.pode('a de risco fecha como feita', 'p', pg_temp.upd('stronix_faltosos', 'L3', pg_temp.contato('feita')));
select pg_temp.nao('professor não muda o status do aluno', 'p',
  pg_temp.upd('stronix_faltosos', 'L1', pg_temp.contato('feita') || '{"status":"ok"}'));
select pg_temp.nao('consultor sem cópia não importa faltosos', 'c', pg_temp.set('stronix_faltosos', 'L9', '{"leadId":"L9"}'));
select pg_temp.pode('gestora importa faltosos', 'g', pg_temp.set('stronix_faltosos', 'L9', '{"leadId":"L9"}'));
select pg_temp.nao('ninguém apaga faltoso', 'g', pg_temp.del('stronix_faltosos', 'L1'));

-- Fechamento das comissões ---------------------------------------------------------------------------
create or replace function pg_temp.pessoa(mes text) returns jsonb language sql as $$
  select pg_temp.set('stronix_comissao_fechamentos/' || mes || '/pessoas', 'c', jsonb_build_object('tenantId', 'g1', 'mes', mes,
    'userId', 'c', 'nome', 'Consultor', 'authUid', 'c', 'status', 'fechado', 'vendas', '[]'::jsonb, 'metas', '[]'::jsonb,
    'premios', '[]'::jsonb, 'descontos', '[]'::jsonb, 'porVenda', 0, 'porMeta', 0, 'porPremio', 0, 'descontoTotal', 0, 'total', 0,
    'fechadoEm', '{"__op":"agora"}'::jsonb))
$$;
create or replace function pg_temp.mes_fechado(mes text) returns jsonb language sql as $$
  select pg_temp.set('stronix_comissao_fechamentos', mes, jsonb_build_object('tenantId', 'g1', 'mes', mes, 'status', 'fechado',
    'regras', '[]'::jsonb, 'config', '{}'::jsonb, 'fechadoPorId', 'g', 'fechadoPorNome', 'Gestora', 'fechadoEm', '{"__op":"agora"}'::jsonb,
    'reaberturas', '[]'::jsonb))
$$;
select pg_temp.pode('gestora fecha o mês com as pessoas', 'g', pg_temp.mes_fechado('2026-11'), pg_temp.pessoa('2026-11'));
select pg_temp.pode('a pessoa antes do mês no mesmo lote', 'g', pg_temp.pessoa('2026-11'), pg_temp.mes_fechado('2026-11'));
select pg_temp.nao('pessoa sem fechar o mês junto', 'g', pg_temp.pessoa('2026-10'));
select pg_temp.nao('mês já fechado não fecha de novo', 'g', pg_temp.mes_fechado('2026-10'));
select pg_temp.nao('consultor não fecha o mês', 'c', pg_temp.mes_fechado('2026-11'), pg_temp.pessoa('2026-11'));

-- Rotinas ---------------------------------------------------------------------------------------------
create or replace function pg_temp.marca(consultor text, nota text default '') returns jsonb language sql as $$
  select pg_temp.set('stronix_rotina_marcas', consultor || '_' || pg_temp.hoje() || '_t1', jsonb_build_object('consultantId', consultor,
    'consultantAuthUid', 'c', 'date', pg_temp.hoje(), 'modelId', 'M1', 'taskId', 't1', 'taskTitle', 'Ligar', 'taskTime', null,
    'doneAt', '{"__op":"agora"}'::jsonb, 'note', nota))
$$;
select pg_temp.pode('consultor marca a tarefa da rotina', 'c', pg_temp.marca('c'));
select pg_temp.nao('marca no cadastro de outro', 'c', pg_temp.marca('c2'));
select pg_temp.nao('marca já com nota', 'c', pg_temp.marca('c', 'oi'));
select pg_temp.pode('consultor escreve a nota', 'c', pg_temp.upd('stronix_rotina_marcas', 'c_' || pg_temp.hoje() || '_t2', '{"note":"Feito"}'));
select pg_temp.nao('consultor não muda a hora do check', 'c',
  pg_temp.upd('stronix_rotina_marcas', 'c_' || pg_temp.hoje() || '_t2', '{"doneAt":"2026-01-01T00:00:00.000000000Z"}'));
select pg_temp.pode('consultor desfaz o check em 24 horas', 'c', pg_temp.del('stronix_rotina_marcas', 'c_' || pg_temp.hoje() || '_t2'));
select pg_temp.nao('outro não desfaz', 'c2', pg_temp.del('stronix_rotina_marcas', 'c_' || pg_temp.hoje() || '_t2'));

-- Registro geral ----------------------------------------------------------------------------------------
create or replace function pg_temp.registro(por text) returns jsonb language sql as $$
  select pg_temp.set('stronix_registro', 'R1', jsonb_build_object('tenantId', 'g1', 'leadId', 'L1', 'leadNome', 'Ana',
    'categoria', 'financeiro', 'tipo', 'recebimento', 'titulo', 'Recebeu', 'alvo', null, 'mudancas', '[]'::jsonb,
    'linhas', '[]'::jsonb, 'dias', null, 'motivo', null, 'contratoId', 'K1', 'tituloIds', '["T1"]'::jsonb, 'porId', 'c',
    'porNome', 'Consultor', 'porAuthUid', por, 'origem', 'tela', 'em', '{"__op":"agora"}'::jsonb))
$$;
select pg_temp.pode('registro no próprio nome', 'c', pg_temp.registro('c'));
select pg_temp.nao('registro no nome de outro', 'c', pg_temp.registro('g'));
select pg_temp.nao('recepção sem financeiro não grava registro', 'cx', pg_temp.registro('cx'));

-- Um documento gravado duas vezes no lote vale pelo estado final.
select pg_temp.nao('criar no nome certo e depois trocar o dono no mesmo lote', 'c',
  pg_temp.set('stronix_leads', 'N', '{"name":"Novo","consultantId":"c","consultantAuthUid":"c"}'),
  pg_temp.upd('stronix_leads', 'N', '{"consultantId":"g","consultantAuthUid":"g"}'));
select pg_temp.pode('criar e apagar no mesmo lote não muda nada', 'c',
  pg_temp.set('stronix_leads', 'N', '{"name":"Novo","consultantId":"g","consultantAuthUid":"g"}'),
  pg_temp.del('stronix_leads', 'N'));

-- O navegador não chama as regras direto.
select pg_temp.ok(not has_function_privilege('authenticated', 'privado.pode_gravar(text, text, text, text, jsonb, jsonb)', 'execute'),
  'navegador não chama pode_gravar');
select pg_temp.ok(not has_function_privilege('authenticated', 'privado.depois_de(text, text, text)', 'execute'),
  'navegador não lê documento pelo depois_de');
select pg_temp.ok(not exists (select 1 from gestao.leads where academia_id = 'g1' and id = 'N'), 'nada dos testes ficou gravado');

-- Limpa as academias deste teste, para o teste do lote começar do zero.
do $$
declare t record;
begin
  for t in select tabela from espelho.gestao_tabelas where not global loop
    execute format('delete from gestao.%I where academia_id in (''g1'', ''g2'', ''g3'')', t.tabela);
  end loop;
  delete from gestao.presenca_dias where academia_id in ('g1', 'g2', 'g3');
  delete from gestao.academias where id in ('g1', 'g2', 'g3');
end $$;

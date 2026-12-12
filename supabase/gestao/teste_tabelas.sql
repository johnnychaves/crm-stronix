-- Teste das tabelas da Gestão num Postgres local, com dados inventados.
-- Roda pelo supabase/gestao/testar.sh, depois das migrations do espelho e da gestao.
-- Para no primeiro erro (ON_ERROR_STOP) e cada assert explica o que esperava.

create or replace function pg_temp.ok(cond boolean, msg text) returns void language plpgsql as $$
begin
  if cond is distinct from true then raise exception 'FALHOU: %', msg; end if;
end $$;

-- t1 é da Gestão; t2 é do Stronilead e não pode entrar.
insert into espelho.documentos (caminho, colecao, tenant_id, doc_id, pai, dados, criado_em, atualizado_em) values
 ('tenants/t1', 'tenants', 't1', 't1', null, '{"displayName":"Academia 1","status":"active","modules":["faltosos"],"settings":{"a":1}}', now(), '2026-12-01T10:00:00Z'),
 ('tenants/t2', 'tenants', 't2', 't2', null, '{"displayName":"Academia 2","status":"active"}', now(), '2026-12-01T10:00:00Z'),
 ('artifacts/t1/public/data/stronix_leads/L1', 'stronix_leads', 't1', 'L1', null,
   '{"name":"Ana","status":"Agendado","funnelId":"f1","tags":["vip"],"isMinor":false,"createdAt":"2026-11-02T13:00:00.000Z","birthDate":"1990-05-10T03:00:00.000Z","interactionsCount":3,"campoNovo":"x"}',
   now(), '2026-12-01T10:00:00Z'),
 ('artifacts/t1/public/data/stronix_leads/L2', 'stronix_leads', 't1', 'L2', null,
   '{"name":"Bia","interactionsCount":2.5,"birthDate":""}', now(), '2026-12-01T10:00:00Z'),
 ('artifacts/t2/public/data/stronix_leads/X1', 'stronix_leads', 't2', 'X1', null, '{"name":"Fora"}', now(), '2026-12-01T10:00:00Z'),
 ('artifacts/t1/public/data/stronix_contratos/C1', 'stronix_contratos', 't1', 'C1', null,
   '{"leadId":"L1","value":1200.5,"durationMonths":12,"status":"ativo","createdAt":"2026-11-02T13:00:00.000Z","comissaoRegra":{"percentualMeta":100}}',
   now(), '2026-12-01T10:00:00Z'),
 ('artifacts/t1/public/data/stronix_contratos/C2', 'stronix_contratos', 't1', 'C2', null,
   '{"leadId":"L1","value":"lixo","status":"ativo"}', now(), '2026-12-01T10:00:00Z'),
 ('artifacts/t1/public/data/stronix_titulos/T1', 'stronix_titulos', 't1', 'T1', null,
   '{"leadId":"L1","valorCentavos":10050,"vencimento":"2026-12-10","status":"aberto"}', now(), '2026-12-01T10:00:00Z'),
 ('artifacts/t1/public/data/stronix_presencas/L1_2026-11', 'stronix_presencas', 't1', 'L1_2026-11', null,
   '{"leadId":"L1","mes":"2026-11","dias":{"2026-11-03":{"hora":"07:40","origens":["catraca"],"modalidades":["m1"]},"2026-11-05":{"hora":"18:10","origens":["agenda"],"modalidades":[]}}}',
   now(), '2026-12-01T10:00:00Z'),
 ('artifacts/t1/public/data/stronix_presencas/L1_2026-W44', 'stronix_presencas', 't1', 'L1_2026-W44', null,
   '{"leadId":"L1","semana":"2026-W44","presencas":2}', now(), '2026-12-01T10:00:00Z'),
 ('artifacts/t1/public/data/stronix_comissao_fechamentos/2026-11', 'stronix_comissao_fechamentos', 't1', '2026-11',
   'artifacts/t1/public/data/stronix_comissao_fechamentos', '{"mes":"2026-11","status":"fechado"}', now(), '2026-12-01T10:00:00Z'),
 ('artifacts/t1/public/data/stronix_comissao_fechamentos/2026-11/pessoas/u1', 'pessoas', 't1', 'u1',
   'artifacts/t1/public/data/stronix_comissao_fechamentos/2026-11', '{"userId":"u1","total":5000}', now(), '2026-12-01T10:00:00Z'),
 ('artifacts/t1/public/data/stronix_comissao_fechamentos/2026-10/pessoas/u1', 'pessoas', 't1', 'u1',
   'artifacts/t1/public/data/stronix_comissao_fechamentos/2026-10', '{"userId":"u1","total":4000}', now(), '2026-12-01T10:00:00Z'),
 ('artifacts/t1/public/data/stronix_config/general', 'stronix_config', 't1', 'general', null,
   '{"renewalGraceDays":5}', now(), '2026-12-01T10:00:00Z'),
 ('artifacts/t1/public/data/stronix_coisa_nova/N1', 'stronix_coisa_nova', 't1', 'N1', null, '{"a":1}', now(), '2026-12-01T10:00:00Z'),
 ('artifacts/t1/public/data/stronix_leads/APAGADO', 'stronix_leads', 't1', 'APAGADO', null, '{"name":"Sumiu"}', now(), '2026-12-01T10:00:00Z');
update espelho.documentos set apagado_em = now() where doc_id = 'APAGADO';

-- Primeira carga.
select espelho.preencher_tabelas(false);

select pg_temp.ok((select count(*) from gestao.academias) = 1, 'só a academia da Gestão entra');
select pg_temp.ok((select count(*) from gestao.leads) = 2, 'dois leads de t1, sem o de t2 e sem o apagado');
select pg_temp.ok((select nome from gestao.leads where id = 'L1') = 'Ana', 'nome');
select pg_temp.ok((select etiquetas from gestao.leads where id = 'L1') = array['vip'], 'lista de etiquetas');
select pg_temp.ok((select menor from gestao.leads where id = 'L1') = false, 'booleano');
select pg_temp.ok((select nascimento from gestao.leads where id = 'L1') = date '1990-05-10', 'nascimento pelo dia em UTC');
select pg_temp.ok((select criado_em from gestao.leads where id = 'L1') = timestamptz '2026-11-02 13:00Z', 'instante');
select pg_temp.ok((select outros from gestao.leads where id = 'L1') = '{"campoNovo":"x"}'::jsonb, 'o que não virou coluna fica em outros');
select pg_temp.ok((select interacoes from gestao.leads where id = 'L2') is null, 'fração não vira inteiro');
select pg_temp.ok((select valor_centavos from gestao.contratos where id = 'C1') = 120050, 'valor do contrato em centavos');
select pg_temp.ok((select comissao_regra->>'percentualMeta' from gestao.contratos where id = 'C1') = '100', 'json');
select pg_temp.ok((select valor_centavos from gestao.contratos where id = 'C2') is null, 'valor ruim vira null');
select pg_temp.ok((select vencimento from gestao.titulos where id = 'T1') = date '2026-12-10', 'vencimento é dia');
select pg_temp.ok((select valor_centavos from gestao.titulos where id = 'T1') = 10050, 'centavos');
select pg_temp.ok((select count(*) from gestao.presencas_mes) = 2, 'os dois documentos de presença');
select pg_temp.ok((select count(*) from gestao.presenca_dias) = 2, 'um dia por presença, só dos documentos do mês');
select pg_temp.ok((select hora from gestao.presenca_dias where dia = '2026-11-03') = '07:40', 'hora do dia');
select pg_temp.ok((select origens from gestao.presenca_dias where dia = '2026-11-03') = array['catraca'], 'origens do dia');
select pg_temp.ok((select count(*) from gestao.comissao_fechamento_pessoas) = 2, 'a mesma pessoa em dois meses fechados');
select pg_temp.ok((select total_centavos from gestao.comissao_fechamento_pessoas where fechamento_mes = '2026-10') = 4000, 'pessoa do mês certo');
select pg_temp.ok((select outros from gestao.configuracoes where id = 'general') = '{"renewalGraceDays":5}'::jsonb, 'configuração inteira em outros');

-- Sem mudança, a segunda passada não grava nada.
select pg_temp.ok((espelho.preencher_tabelas(false)->>'gravados')::int = 0, 'nada mudou, nada gravado');
select pg_temp.ok((espelho.preencher_tabelas(true)->>'gravados')::int > 0, 'com tudo, regrava');

-- O documento muda no espelho: só ele é regravado.
update espelho.documentos set dados = dados || '{"name":"Ana Souza"}', atualizado_em = '2026-12-02T10:00:00Z' where doc_id = 'L1';
select pg_temp.ok((espelho.preencher_tabelas(false)->>'gravados')::int = 1, 'só o lead que mudou');
select pg_temp.ok((select nome from gestao.leads where id = 'L1') = 'Ana Souza', 'nome novo');

-- Um dia de presença some do documento: some da tabela de dias.
update espelho.documentos set dados = jsonb_set(dados, '{dias}', (dados->'dias') - '2026-11-05'::text), atualizado_em = '2026-12-02T10:00:00Z'
 where doc_id = 'L1_2026-11';
select espelho.preencher_tabelas(false);
select pg_temp.ok((select count(*) from gestao.presenca_dias) = 1, 'o dia apagado sai');

-- O documento é apagado no Firestore: a linha sai.
update espelho.documentos set apagado_em = now() where doc_id = 'L2';
select pg_temp.ok((espelho.preencher_tabelas(false)->>'apagados')::int = 1, 'linha do documento apagado sai');
select pg_temp.ok(not exists (select 1 from gestao.leads where id = 'L2'), 'L2 saiu');

-- A conferência.
create temp table c as select * from espelho.conferir_tabelas(date '2026-12-12');
select pg_temp.ok((select bate from c where tabela = 'leads' and medida = 'linhas'), 'linhas dos leads batem');
select pg_temp.ok((select bate from c where tabela = 'presenca_dias' and medida = 'linhas'), 'dias de presença batem');
select pg_temp.ok((select na_tabela from c where tabela = 'contratos' and medida = 'valores_que_nao_converteram') = 1,
  'o valor "lixo" do contrato aparece como não convertido');
select pg_temp.ok((select no_espelho from c where tabela = 'contratos' and medida = 'soma_valor_centavos') = 120050, 'soma do espelho');
select pg_temp.ok((select bate from c where tabela = 'contratos' and medida = 'soma_valor_centavos'), 'soma dos contratos bate');
select pg_temp.ok((select no_espelho from c where tabela = '*' and medida = 'documentos_sem_tabela') = 1,
  'a coleção nova aparece como documento sem tabela');
select pg_temp.ok((select bate from c where tabela = 'equipe' and medida = 'linhas'), 'tabela vazia bate com zero');
select pg_temp.ok((select count(*) from c where not bate) = 2, 'só as duas diferenças plantadas');
select pg_temp.ok((select count(*) from espelho.conferencias_tabelas where dia = '2026-12-12') = (select count(*) from c),
  'a conferência fica gravada');

-- Rodar de novo no mesmo dia troca as linhas do dia, não duplica.
select count(*) from espelho.conferir_tabelas(date '2026-12-12');
select pg_temp.ok((select count(*) from espelho.conferencias_tabelas where dia = '2026-12-12') = (select count(*) from c),
  'conferência repetida no dia não duplica');

-- A academia sai da Gestão: as linhas dela saem.
update espelho.documentos set dados = dados - 'modules', atualizado_em = '2026-12-03T10:00:00Z' where caminho = 'tenants/t1';
select espelho.preencher_tabelas(false);
select pg_temp.ok((select count(*) from gestao.leads) = 0 and (select count(*) from gestao.academias) = 0
  and (select count(*) from gestao.presenca_dias) = 0, 'academia fora da Gestão some das tabelas');

-- O preenchimento fica no histórico de cópias.
select pg_temp.ok((select count(*) from espelho.copias where tipo = 'tabelas' and fim is not null) >= 5, 'histórico das passadas');

-- Ninguém de fora lê.
select pg_temp.ok(not has_schema_privilege('anon', 'gestao', 'usage'), 'anon sem acesso ao schema');
-- authenticated só lê, pelas regras (20261213000000_gestao_regras); gravar, nunca.
select pg_temp.ok(not exists (select 1 from information_schema.role_table_grants
  where table_schema = 'gestao' and grantee = 'authenticated' and privilege_type <> 'SELECT'), 'authenticated não grava');
select pg_temp.ok((select bool_and(c.relrowsecurity) from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'gestao' and c.relkind = 'r'), 'RLS ligado em todas as tabelas');

select 'Tabelas da Gestão: todos os testes passaram.' as resultado;

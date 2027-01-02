-- Teste das regras de acesso (RLS) da Gestão num Postgres local, com dados inventados.
-- Roda pelo supabase/gestao/testar.sh, depois de todas as migrations. Cada conta
-- roda como o papel authenticated, com o token montado à mão, como o PostgREST faz.

create or replace function pg_temp.ok(cond boolean, msg text) returns void language plpgsql as $$
begin
  if cond is distinct from true then raise exception 'FALHOU: %', msg; end if;
end $$;

-- Quantas linhas da tabela a pessoa do token enxerga.
create or replace function pg_temp.ve(claims jsonb, tabela text) returns bigint language plpgsql as $$
declare n bigint;
begin
  perform set_config('request.jwt.claims', coalesce(claims::text, ''), true);
  perform set_config('role', 'authenticated', true);
  execute format('select count(*) from gestao.%I', tabela) into n;
  perform set_config('role', 'none', true);
  perform set_config('request.jwt.claims', '', true);
  return n;
end $$;

create or replace function pg_temp.tk(uid text, academia text default 'r1') returns jsonb language sql as $$
  select jsonb_build_object('sub', uid, 'role', 'authenticated', 'tenantId', academia)
$$;

-- r1: Gestão ativa. r2: suspensa. r3: sem o módulo.
insert into gestao.academias (id, nome, status, modulos) values
  ('r1', 'Academia R1', 'active', array['faltosos']),
  ('r2', 'Academia R2', 'suspended', array['faltosos']),
  ('r3', 'Academia R3', 'active', array[]::text[]);

insert into gestao.usuarios (academia_id, id, nome, papel, auth_uid, professor_id, acesso) values
  ('r1', 'g', 'Gestora', 'admin', 'g', null, null),
  ('r1', 'c', 'Consultor', 'consultor', 'c', null, null),
  ('r1', 'cm', 'Só os dele', 'consultor', 'cm', null,
    '{"permissoes":["tela.financeiro","fin.receber"],"alcance":{"financeiro":"meu"},"atende":true}'),
  ('r1', 'eq', 'Cuida da equipe', 'consultor', 'eq', null,
    '{"permissoes":["cfg.equipe","ficha.registro"],"atende":false}'),
  ('r1', 'p', 'Professor', 'professor', 'p', 'P1', null),
  ('r2', 'g2', 'Gestor R2', 'admin', 'g2', null, null),
  ('r3', 'g3', 'Gestor R3', 'admin', 'g3', null, null);

insert into gestao.leads (academia_id, id, nome) values ('r1', 'L1', 'Ana'), ('r1', 'L2', 'Bia'), ('r2', 'L3', 'Caio'), ('r3', 'L4', 'Dani');
insert into gestao.titulos (academia_id, id, lead_id, dono_auth_uid, status) values
  ('r1', 'T1', 'L1', 'cm', 'aberto'), ('r1', 'T2', 'L2', 'c', 'aberto'), ('r3', 'T3', 'L4', 'g3', 'aberto');
insert into gestao.registro (academia_id, id, lead_id) values ('r1', 'R1', 'L1');
insert into gestao.equipe (academia_id, id, nome) values ('r1', 'E1', 'Gestora');
insert into gestao.catraca_vinculos (academia_id, id) values ('r1', 'V1');
insert into gestao.configuracoes (academia_id, id) values ('r1', 'general'), ('r1', 'comissoes');
insert into gestao.comissao_fechamento_pessoas (academia_id, fechamento_mes, id, auth_uid) values
  ('r1', '2026-11', 'c', 'c'), ('r1', '2026-11', 'cm', 'cm');
insert into gestao.presenca_dias (academia_id, lead_id, dia, mes_id) values ('r1', 'L1', '2026-11-03', 'L1_2026-11');

-- Sem token, ou com token sem academia, nada.
select pg_temp.ok(pg_temp.ve(null, 'leads') = 0, 'sem token não lê lead');
select pg_temp.ok(pg_temp.ve('{"sub":"g","role":"authenticated"}', 'leads') = 0, 'token sem academia não lê');
select pg_temp.ok(pg_temp.ve('{"role":"authenticated","tenantId":"r1"}', 'leads') = 0, 'token sem uid não lê');
select pg_temp.ok(pg_temp.ve(null, 'academias') = 0, 'sem token não lê academia');

-- Cada um só vê a própria academia.
select pg_temp.ok(pg_temp.ve(pg_temp.tk('g'), 'leads') = 2, 'gestora vê os leads da academia dela');
select pg_temp.ok(pg_temp.ve(pg_temp.tk('g'), 'academias') = 1, 'só a própria academia');
select pg_temp.ok(pg_temp.ve(pg_temp.tk('g', 'r9'), 'leads') = 0, 'academia que não existe não vê nada');

-- Academia suspensa: some tudo, menos o cadastro da equipe (inTenant sem tenantActive).
select pg_temp.ok(pg_temp.ve(pg_temp.tk('g2', 'r2'), 'leads') = 0, 'suspensa não lê lead');
select pg_temp.ok(pg_temp.ve(pg_temp.tk('g2', 'r2'), 'usuarios') = 1, 'suspensa ainda lê o cadastro');

-- Sem o módulo: os dados da Gestão fecham, o lead continua.
select pg_temp.ok(pg_temp.ve(pg_temp.tk('g3', 'r3'), 'leads') = 1, 'sem módulo lê lead');
select pg_temp.ok(pg_temp.ve(pg_temp.tk('g3', 'r3'), 'titulos') = 0, 'sem módulo não lê parcela');

-- Gestora vê tudo.
select pg_temp.ok(pg_temp.ve(pg_temp.tk('g'), 'titulos') = 2, 'gestora: parcelas');
select pg_temp.ok(pg_temp.ve(pg_temp.tk('g'), 'equipe') = 1, 'gestora: equipe');
select pg_temp.ok(pg_temp.ve(pg_temp.tk('g'), 'registro') = 1, 'gestora: registro');
select pg_temp.ok(pg_temp.ve(pg_temp.tk('g'), 'catraca_vinculos') = 1, 'gestora: vínculos da catraca');
select pg_temp.ok(pg_temp.ve(pg_temp.tk('g'), 'configuracoes') = 2, 'gestora: configurações');
select pg_temp.ok(pg_temp.ve(pg_temp.tk('g'), 'comissao_fechamento_pessoas') = 2, 'gestora: fechamento de todos');

-- Consultor sem cópia de perfil: o de sempre.
select pg_temp.ok(pg_temp.ve(pg_temp.tk('c'), 'titulos') = 2, 'consultor: parcelas de todos');
select pg_temp.ok(pg_temp.ve(pg_temp.tk('c'), 'equipe') = 0, 'consultor: não lê a ficha da equipe');
select pg_temp.ok(pg_temp.ve(pg_temp.tk('c'), 'registro') = 1, 'consultor: registro');
select pg_temp.ok(pg_temp.ve(pg_temp.tk('c'), 'catraca_vinculos') = 0, 'consultor: não lê vínculos');
select pg_temp.ok(pg_temp.ve(pg_temp.tk('c'), 'comissao_fechamento_pessoas') = 1, 'consultor: só o próprio fechamento');
select pg_temp.ok(pg_temp.ve(pg_temp.tk('c'), 'configuracoes') = 2, 'consultor: configurações com comissões');

-- "Só os dele" no Financeiro.
select pg_temp.ok(pg_temp.ve(pg_temp.tk('cm'), 'titulos') = 1, 'só os dele: só a parcela dele');
select pg_temp.ok(pg_temp.ve(pg_temp.tk('cm'), 'registro') = 0, 'cópia sem ficha.registro não lê o registro');

-- Cópia que não atende, com cfg.equipe e ficha.registro.
select pg_temp.ok(pg_temp.ve(pg_temp.tk('eq'), 'equipe') = 1, 'cfg.equipe lê a ficha da equipe');
select pg_temp.ok(pg_temp.ve(pg_temp.tk('eq'), 'registro') = 1, 'ficha.registro lê o registro');
select pg_temp.ok(pg_temp.ve(pg_temp.tk('eq'), 'titulos') = 0, 'sem atender nem financeiro, sem parcela');
select pg_temp.ok(pg_temp.ve(pg_temp.tk('eq'), 'configuracoes') = 1, 'sem atender, sem o documento de comissões');

-- Professor de fábrica.
select pg_temp.ok(pg_temp.ve(pg_temp.tk('p'), 'leads') = 2, 'professor: leads');
select pg_temp.ok(pg_temp.ve(pg_temp.tk('p'), 'titulos') = 0, 'professor: sem parcelas');
select pg_temp.ok(pg_temp.ve(pg_temp.tk('p'), 'registro') = 0, 'professor: sem registro');
select pg_temp.ok(pg_temp.ve(pg_temp.tk('p'), 'presenca_dias') = 1, 'professor: presenças');
select pg_temp.ok(pg_temp.ve(pg_temp.tk('p'), 'comissao_fechamento_pessoas') = 0, 'professor: sem fechamento');

-- Conta antiga (cadastro com outro id): a regra não enxerga o cadastro e trata como sempre.
select pg_temp.ok(pg_temp.ve(pg_temp.tk('antiga'), 'titulos') = 2, 'conta antiga: parcelas');
select pg_temp.ok(pg_temp.ve(pg_temp.tk('antiga'), 'equipe') = 0, 'conta antiga: sem a ficha da equipe');

-- Super-admin lê as academias.
select pg_temp.ok(pg_temp.ve('{"sub":"sa","role":"authenticated","superAdmin":true}', 'academias') = 3, 'super-admin lê as academias');
select pg_temp.ok(pg_temp.ve('{"sub":"sa","role":"authenticated","superAdmin":true}', 'leads') = 0, 'super-admin sem academia não lê lead');

-- Teste vencido e mensalidade atrasada também fecham.
update gestao.academias set status = 'trial', teste_ate = now() - interval '1 day' where id = 'r1';
select pg_temp.ok(pg_temp.ve(pg_temp.tk('g'), 'leads') = 0, 'teste vencido não lê');
update gestao.academias set status = 'active', teste_ate = null,
  outros = jsonb_build_object('paymentStatus', 'overdue', 'paymentOverdueSince', (now() - interval '4 days')::text) where id = 'r1';
select pg_temp.ok(pg_temp.ve(pg_temp.tk('g'), 'leads') = 0, 'mensalidade atrasada há 4 dias não lê');
update gestao.academias set outros = jsonb_build_object('paymentStatus', 'overdue', 'paymentOverdueSince', (now() - interval '1 day')::text) where id = 'r1';
select pg_temp.ok(pg_temp.ve(pg_temp.tk('g'), 'leads') = 2, 'atrasada há 1 dia ainda lê');

-- Ninguém do navegador grava.
do $$ begin
  perform set_config('request.jwt.claims', '{"sub":"g","role":"authenticated","tenantId":"r1"}', true);
  set local role authenticated;
  begin
    insert into gestao.leads (academia_id, id, nome) values ('r1', 'NOVO', 'x');
    raise exception 'FALHOU: authenticated gravou lead';
  exception when insufficient_privilege then null;
  end;
  reset role;
end $$;

-- Toda tabela de gestao tem RLS e, menos as só do servidor, a política de leitura.
select pg_temp.ok((select count(*) from pg_tables where schemaname = 'gestao' and not rowsecurity) = 0, 'RLS em toda tabela');
-- Só do servidor: a tabela que o navegador não lê, com "Só o servidor." no
-- comentário (as de espelho = false e as soServidor de tabelas.js). As do NPS
-- nasceram assim e ganharam leitura depois, com o comentário trocado.
create function pg_temp.so_do_servidor(t text) returns boolean language sql as $f$
  select coalesce(obj_description(('gestao.' || quote_ident(t))::regclass, 'pg_class') like '% Só o servidor. Firestore:%', false)
$f$;
select pg_temp.ok((select count(*) from pg_tables t where schemaname = 'gestao'
  and not pg_temp.so_do_servidor(t.tablename)
  and not exists (select 1 from pg_policies p where p.schemaname = 'gestao' and p.tablename = t.tablename)) = 0,
  'toda tabela tem política');
select pg_temp.ok((select count(*) from pg_policies p
  where p.schemaname = 'gestao' and pg_temp.so_do_servidor(p.tablename)) = 0, 'tabela só do servidor não tem política');
select pg_temp.ok(not has_function_privilege('anon', 'privado.academia_ativa()', 'execute'), 'anon não chama as funções');

delete from gestao.presenca_dias where academia_id like 'r_';
do $$ declare t text; begin
  for t in select tablename from pg_tables where schemaname = 'gestao' and tablename <> 'presenca_dias'
      and tablename not in (select tabela from espelho.gestao_tabelas where global) loop
    execute format('delete from gestao.%I where academia_id in (''r1'', ''r2'', ''r3'')', t);
  end loop;
end $$;
delete from gestao.academias where id in ('r1', 'r2', 'r3');

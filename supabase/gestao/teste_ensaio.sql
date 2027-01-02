-- Teste das academias de ensaio (migration 20261213080000_gestao_ensaio.sql):
-- o preenchimento de hora em hora não apaga as linhas de uma academia que só
-- existe no Supabase e está em espelho.academias_de_ensaio. Roda pelo testar.sh.

create or replace function pg_temp.ok(cond boolean, msg text) returns void language plpgsql as $$
begin
  if cond is distinct from true then raise exception 'FALHOU: %', msg; end if;
end $$;

-- e1 é de ensaio; e2 só existe no Supabase sem estar na lista; g1 é da Gestão no
-- espelho e entra na lista por engano.
insert into espelho.documentos (caminho, colecao, tenant_id, doc_id, pai, dados, criado_em, atualizado_em) values
  ('tenants/g1', 'tenants', 'g1', 'g1', null, '{"displayName":"Gestão de verdade","modules":["faltosos"]}', now(), now());
insert into espelho.academias_de_ensaio (id) values ('e1'), ('g1');
insert into gestao.academias (id, outros) values ('e1', '{}'), ('e2', '{}');
insert into gestao.leads (academia_id, id, nome) values
  ('e1', 'EL1', 'Lead de ensaio'), ('e2', 'EL2', 'Sem lista'), ('g1', 'SUMIU', 'Não está no espelho');

select espelho.preencher_tabelas(true);

select pg_temp.ok(exists (select 1 from gestao.academias where id = 'e1'), 'a academia de ensaio fica');
select pg_temp.ok(exists (select 1 from gestao.leads where academia_id = 'e1' and id = 'EL1'), 'o lead da academia de ensaio fica');
select pg_temp.ok(not exists (select 1 from gestao.academias where id = 'e2'), 'academia fora da lista e fora do espelho sai, como antes');
select pg_temp.ok(not exists (select 1 from gestao.leads where academia_id = 'e2'), 'os leads dela saem');
select pg_temp.ok(not exists (select 1 from gestao.leads where academia_id = 'g1' and id = 'SUMIU'),
  'academia de verdade na lista continua limpa pelo espelho');
select pg_temp.ok(exists (select 1 from gestao.academias where id = 'g1'), 'a academia de verdade continua');

-- Arruma.
delete from gestao.leads where academia_id = 'e1';
delete from gestao.academias where id = 'e1';
delete from espelho.academias_de_ensaio;
delete from gestao.academias where id = 'g1';
delete from espelho.documentos where caminho = 'tenants/g1';

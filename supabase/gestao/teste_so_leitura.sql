-- Teste da trava de leitura até a virada (migration 20261214000000_gestao_so_leitura.sql):
-- a academia que o espelho copia do Firestore não aceita gravação pelo acoes.lote;
-- a academia de ensaio e as coleções do topo continuam. Roda pelo testar.sh, por último.

create or replace function pg_temp.ok(cond boolean, msg text) returns void language plpgsql as $$
begin
  if cond is distinct from true then raise exception 'FALHOU: %', msg; end if;
end $$;

create or replace function pg_temp.erro(ops jsonb) returns text language plpgsql as $$
declare m text;
begin
  begin
    perform acoes.lote(ops);
  exception when others then m := sqlerrm;
  end;
  return m;
end $$;

-- v1 é da Gestão no espelho (copiada do Firestore); v2 só existe no Supabase (ensaio).
insert into espelho.documentos (caminho, colecao, tenant_id, doc_id, pai, dados, criado_em, atualizado_em) values
  ('tenants/v1', 'tenants', 'v1', 'v1', null, '{"displayName":"Copiada","modules":["faltosos"]}', now(), now());
insert into gestao.academias (id, outros) values ('v1', '{}'), ('v2', '{}');

select pg_temp.ok(pg_temp.erro('[{"tipo":"set","caminho":"artifacts/v1/public/data/stronix_leads/A","dados":{"name":"Ana"}}]') = 'so-leitura',
  'a academia copiada pelo espelho não grava');
select pg_temp.ok(pg_temp.erro('[{"tipo":"update","caminho":"tenants/v1","campos":[{"c":["displayName"],"v":"X"}]}]') = 'so-leitura',
  'nem o documento da academia');
select pg_temp.ok(pg_temp.erro('[{"tipo":"set","caminho":"artifacts/v2/public/data/stronix_leads/B","dados":{"name":"Bia"}},
                                 {"tipo":"set","caminho":"artifacts/v1/public/data/stronix_leads/C","dados":{"name":"Caio"}}]') = 'so-leitura',
  'um documento copiado derruba o lote inteiro');
select pg_temp.ok(not exists (select 1 from gestao.leads where id in ('A', 'B', 'C')), 'nada ficou gravado');
select pg_temp.ok(pg_temp.erro('[{"tipo":"set","caminho":"artifacts/v2/public/data/stronix_leads/B","dados":{"name":"Bia"}}]') is null,
  'a academia de ensaio grava');
select pg_temp.ok(exists (select 1 from gestao.leads where academia_id = 'v2' and id = 'B'), 'o lead de ensaio ficou');
select pg_temp.ok(pg_temp.erro('[{"tipo":"set","caminho":"x/y","dados":{}}]') = 'caminho-desconhecido',
  'caminho ruim dá o erro de sempre');
select pg_temp.ok(pg_temp.erro('{}') = 'lote-invalido', 'lote que não é lista dá o erro de sempre');
select pg_temp.ok(not has_function_privilege('authenticated', 'privado.lote_sem_trava(jsonb)', 'execute'),
  'o navegador não chama o lote sem a trava');
select pg_temp.ok(has_function_privilege('authenticated', 'acoes.lote(jsonb)', 'execute')
  and not has_function_privilege('anon', 'acoes.lote(jsonb)', 'execute'), 'acoes.lote continua só do navegador logado e do servidor');

-- Arruma.
delete from gestao.leads where academia_id = 'v2';
delete from gestao.academias where id in ('v1', 'v2');
delete from espelho.documentos where caminho = 'tenants/v1';

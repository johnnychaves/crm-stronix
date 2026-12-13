-- Teste do login do Firebase no banco da Gestão (etapa 4, passo 4): só academia
-- que tem a linha em gestao.academias conta. Roda pelo testar.sh, depois do
-- teste_gravacao e antes do teste_lote (que troca a regra de gravação no fim).

create or replace function pg_temp.ok(cond boolean, msg text) returns void language plpgsql as $$
begin
  if cond is distinct from true then raise exception 'FALHOU: %', msg; end if;
end $$;

create or replace function pg_temp.como(claims jsonb, papel text default 'authenticated') returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', claims::text, true);
  perform set_config('role', papel, true);
end $$;
create or replace function pg_temp.volta() returns void language plpgsql as $$
begin
  perform set_config('role', 'none', true);
  perform set_config('request.jwt.claims', '', true);
end $$;

create or replace function pg_temp.leads(claims jsonb) returns bigint language plpgsql as $$
declare n bigint;
begin
  perform pg_temp.como(claims);
  select count(*) into n from gestao.leads;
  perform pg_temp.volta();
  return n;
end $$;

create or replace function pg_temp.grava(claims jsonb, academia text, id text) returns text language plpgsql as $$
declare m text;
begin
  perform pg_temp.como(claims);
  begin
    perform acoes.lote(jsonb_build_array(jsonb_build_object('tipo', 'set',
      'caminho', format('artifacts/%s/public/data/stronix_leads/%s', academia, id),
      'dados', jsonb_build_object('name', 'Nova', 'consultantId', claims->>'sub', 'consultantAuthUid', claims->>'sub'))));
    m := 'passou';
  exception when others then m := sqlerrm;
  end;
  perform pg_temp.volta();
  return m;
end $$;

-- n1: academia da Gestão. n9: academia do Stronilead (sem linha aqui), com um
-- cadastro e um lead que chegaram por engano.
insert into gestao.academias (id, nome, status, modulos) values ('n1', 'Academia N1', 'active', array['faltosos']);
insert into gestao.usuarios (academia_id, id, nome, papel, auth_uid) values
  ('n1', 'gn', 'Gestora N1', 'admin', 'gn'),
  ('n9', 'gx', 'Gestor do Stronilead', 'admin', 'gx');
insert into gestao.leads (academia_id, id, nome) values ('n1', 'LN1', 'Ana'), ('n9', 'LX1', 'Bia');

select pg_temp.ok(privado.na_academia() is false, 'sem token não está em academia nenhuma');
select pg_temp.ok(pg_temp.leads('{"sub":"gn","role":"authenticated","tenantId":"n1"}') = 1, 'a Gestão lê os próprios leads');
select pg_temp.ok(pg_temp.leads('{"sub":"gx","role":"authenticated","tenantId":"n9"}') = 0, 'academia sem linha aqui não lê nada');
select pg_temp.ok(pg_temp.grava('{"sub":"gn","role":"authenticated","tenantId":"n1"}', 'n1', 'LN2') = 'passou', 'a Gestão grava lead');
select pg_temp.ok(pg_temp.grava('{"sub":"gx","role":"authenticated","tenantId":"n9"}', 'n9', 'LX2') = 'sem-permissao',
  'academia sem linha aqui não grava');
select pg_temp.ok(not exists (select 1 from gestao.leads where academia_id = 'n9' and id = 'LX2'), 'nada ficou da academia de fora');

-- Sem a marca, o Supabase usa o papel anon: nem o schema acoes ele enxerga.
do $$
declare m text;
begin
  perform pg_temp.como('{"sub":"gn","tenantId":"n1"}', 'anon');
  begin
    perform acoes.lote('[]'::jsonb);
    m := 'passou';
  exception when others then m := sqlerrm;
  end;
  perform pg_temp.volta();
  perform pg_temp.ok(m like 'permission denied%', 'anon não chama o lote (deu ' || m || ')');
end $$;
select pg_temp.ok(pg_temp.leads('{"sub":"gn","role":"authenticated","tenantId":"n1"}') = 2, 'o lead gravado aparece');

delete from gestao.leads where academia_id in ('n1', 'n9');
delete from gestao.usuarios where academia_id in ('n1', 'n9');
delete from gestao.academias where id = 'n1';

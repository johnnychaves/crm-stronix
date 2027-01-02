-- Teste das tabelas só do servidor (migrations gestao_tabelas_servidor e
-- gestao_servidor) num Postgres local, com dados inventados. Roda pelo
-- supabase/gestao/testar.sh. O servidor (service_role) grava pelo acoes.lote e lê
-- pelo acoes.ler; o navegador não lê nem grava; o preenchimento do espelho não
-- apaga o que o servidor gravou.

create or replace function pg_temp.ok(cond boolean, msg text) returns void language plpgsql as $$
begin
  if cond is distinct from true then raise exception 'FALHOU: %', msg; end if;
end $$;

-- Como o servidor: o papel service_role (com bypassrls, como no Supabase).
create or replace function pg_temp.lote_srv(ops jsonb) returns jsonb language plpgsql as $$
declare r jsonb;
begin
  perform set_config('role', 'service_role', true);
  r := acoes.lote(ops);
  perform set_config('role', 'none', true);
  return r;
end $$;
create or replace function pg_temp.ler_srv(p jsonb) returns jsonb language plpgsql as $$
declare r jsonb;
begin
  perform set_config('role', 'service_role', true);
  r := acoes.ler(p);
  perform set_config('role', 'none', true);
  return r;
end $$;
create or replace function pg_temp.ids_srv(p jsonb) returns text language sql as $$
  select coalesce(string_agg(d->>'id', ',' order by n), '')
    from jsonb_array_elements(pg_temp.ler_srv(p)->'docs') with ordinality as t(d, n)
$$;

-- Como o navegador do gestor g da academia s1: a mensagem do erro (ou 'passou').
create or replace function pg_temp.erro_nav(fn text, p jsonb) returns text language plpgsql as $$
begin
  perform set_config('request.jwt.claims', '{"sub":"g","role":"authenticated","tenantId":"s1"}', true);
  perform set_config('role', 'authenticated', true);
  if fn = 'lote' then perform acoes.lote(p); else perform acoes.ler(p); end if;
  perform set_config('role', 'none', true);
  perform set_config('request.jwt.claims', '', true);
  return 'passou';
exception when others then
  perform set_config('role', 'none', true);
  perform set_config('request.jwt.claims', '', true);
  return sqlerrm;
end $$;

insert into gestao.academias (id, nome, status, modulos) values
  ('s1', 'Academia S1', 'active', array['faltosos']),
  ('s2', 'Academia S2', 'active', array['faltosos']);
insert into gestao.usuarios (academia_id, id, nome, papel, auth_uid) values ('s1', 'g', 'Gestora', 'admin', 'g');

-- As tabelas entraram na lista, fora do espelho.
select pg_temp.ok((select count(*) = 7 from espelho.gestao_tabelas where not espelho and ordem < 200), 'sete tabelas só do servidor');
select pg_temp.ok((select bool_and(espelho) from espelho.gestao_tabelas where ordem < 100), 'as de antes seguem no espelho');

-- O servidor grava nas três formas de caminho.
select pg_temp.lote_srv(jsonb_build_array(
  jsonb_build_object('tipo', 'set', 'caminho', 'tenants/s1/invites/C1', 'dados',
    '{"email":"a@x.com","role":"consultor","token":"tok1","status":"pending","expiresAt":"2026-12-20T10:00:00.000000000Z","createdBy":"g","extra":1}'::jsonb),
  jsonb_build_object('tipo', 'set', 'caminho', 'tenants/s2/invites/C2', 'dados',
    '{"email":"b@x.com","role":"consultor","token":"tok2","status":"pending"}'::jsonb),
  jsonb_build_object('tipo', 'set', 'caminho', 'tenants/s1/private/profile', 'dados',
    '{"profile":{"cnpj":"00"},"responsiblePhone":"5551"}'::jsonb),
  jsonb_build_object('tipo', 'create', 'caminho', '_ratelimit/ip:1', 'dados',
    '{"count":1,"windowStartMs":1765000000000,"expiresAt":"2026-12-13T10:20:00.000000000Z"}'::jsonb),
  jsonb_build_object('tipo', 'set', 'caminho', '_password_reset/u1', 'dados',
    '{"tenantId":"s1","codeHash":"h","expiresAtMs":1765000900000,"attempts":0,"usedAtMs":null,"updatedAt":{"__op":"agora"}}'::jsonb),
  jsonb_build_object('tipo', 'set', 'caminho', 'artifacts/s1/public/data/stronix_transferencias/T1', 'dados',
    '{"tenantId":"s1","tipo":"consultor","de":"c","itens":[{"leadId":"L1","para":"d"}],"total":1,"em":"2026-12-13T10:00:00.000000000Z","desfeitaEm":null}'::jsonb),
  jsonb_build_object('tipo', 'create', 'caminho', 'artifacts/s1/public/data/stronix_nps_respostas/P1_L1', 'dados',
    '{"pesquisaId":"P1","professorId":"PR","leadId":"L1","nome":"Ana","notas":{"p1":9},"comentario":""}'::jsonb),
  jsonb_build_object('tipo', 'set', 'caminho', 'artifacts/s1/public/data/stronix_nps_totais/P1_PR', 'dados',
    '{"pesquisaId":"P1","professorId":"PR","turma":12,"p1":{"soma":9}}'::jsonb)
));

select pg_temp.ok((select academia_id = 's1' and token = 'tok1' and expira_em = '2026-12-20T10:00:00Z' and outros = '{"extra":1}'
                     from gestao.convites where id = 'C1'), 'convite na tabela, com a academia do caminho');
select pg_temp.ok((select perfil = '{"cnpj":"00"}' and telefone_responsavel = '5551'
                     from gestao.academias_privado where academia_id = 's1' and id = 'profile'), 'perfil privado');
select pg_temp.ok((select contagem = 1 and janela_inicio_ms = 1765000000000 from gestao.limites where id = 'ip:1'), 'limite (topo, sem academia)');
select pg_temp.ok((select academia = 's1' and tentativas = 0 and atualizado_em is not null from gestao.senha_codigos where id = 'u1'), 'código de senha');
select pg_temp.ok((select total = 1 and em is not null and desfeita_em is null from gestao.transferencias where academia_id = 's1' and id = 'T1'), 'transferência');
select pg_temp.ok((select turma = 12 and outros = '{"p1":{"soma":9}}' from gestao.nps_totais where id = 'P1_PR'), 'totais do NPS');

-- Atualização com increment no limite e create repetido recusado.
select pg_temp.lote_srv(jsonb_build_array(jsonb_build_object('tipo', 'update', 'caminho', '_ratelimit/ip:1',
  'campos', jsonb_build_array(jsonb_build_object('c', jsonb_build_array('count'), 'v', '{"__op":"somar","n":1}'::jsonb)))));
select pg_temp.ok((select contagem = 2 from gestao.limites where id = 'ip:1'), 'somar no limite');
do $$
begin
  perform pg_temp.lote_srv(jsonb_build_array(jsonb_build_object('tipo', 'create', 'caminho', 'artifacts/s1/public/data/stronix_nps_respostas/P1_L1',
    'dados', '{"pesquisaId":"P1"}'::jsonb)));
  raise exception 'FALHOU: segunda resposta passou';
exception when others then
  perform set_config('role', 'none', true);
  if sqlerrm <> 'ja-existe' then raise; end if;
end $$;

-- O servidor lê: documento, consulta na subcoleção da academia e no topo.
select pg_temp.ok(pg_temp.ler_srv('{"caminho":"tenants/s1/invites/C1"}')->'docs'->0->'dados'->>'token' = 'tok1', 'servidor lê o convite');
select pg_temp.ok(pg_temp.ids_srv(jsonb_build_object('caminho', 'tenants/s1/invites',
  'filtros', jsonb '[{"campo":"token","op":"==","valor":"tok1"}]')) = 'C1', 'consulta pelo token, só da academia do caminho');
select pg_temp.ok(pg_temp.ids_srv('{"caminho":"tenants/s2/invites"}') = 'C2', 'a outra academia tem o dela');
select pg_temp.ok(pg_temp.ler_srv('{"caminho":"_ratelimit/ip:1"}')->'docs'->0->'dados'->>'count' = '2', 'servidor lê o limite');
select pg_temp.ok(pg_temp.ids_srv('{"caminho":"_password_reset"}') = 'u1', 'consulta no topo');
select pg_temp.ok(pg_temp.ids_srv(jsonb_build_object('caminho', 'artifacts/s1/public/data/stronix_transferencias',
  'filtros', jsonb '[{"campo":"em","op":">=","valor":"2026-12-13T00:00:00.000000000Z"}]')) = 'T1', 'transferências desde');
-- O servidor também lê as tabelas de antes (o acoes.ler roda como quem chama).
select pg_temp.ok(pg_temp.ler_srv('{"caminho":"tenants/s1"}')->'docs'->0->'dados'->>'displayName' = 'Academia S1', 'servidor lê a academia');

-- O navegador não lê nem grava.
select pg_temp.ok(pg_temp.erro_nav('ler', '{"caminho":"tenants/s1/invites"}') <> 'passou', 'navegador não lê convites');
select pg_temp.ok(pg_temp.erro_nav('ler', '{"caminho":"_ratelimit/ip:1"}') <> 'passou', 'navegador não lê limites');
select pg_temp.ok(pg_temp.erro_nav('lote', jsonb_build_array(jsonb_build_object('tipo', 'set', 'caminho', 'tenants/s1/invites/X',
  'dados', '{"token":"t"}'::jsonb))) = 'sem-permissao', 'navegador não grava convite');
select pg_temp.ok(pg_temp.erro_nav('lote', jsonb_build_array(jsonb_build_object('tipo', 'set', 'caminho', '_ratelimit/x',
  'dados', '{"count":1}'::jsonb))) = 'outra-academia', 'navegador não grava no topo');
select pg_temp.ok(pg_temp.erro_nav('lote', jsonb_build_array(jsonb_build_object('tipo', 'set', 'caminho', 'artifacts/s1/public/data/stronix_nps_totais/Z',
  'dados', '{"turma":1}'::jsonb))) = 'sem-permissao', 'navegador não grava totais do NPS');

-- Caminhos que não existem.
do $$
begin
  perform pg_temp.ler_srv('{"caminho":"tenants/s1/naoexiste/1"}');
  raise exception 'FALHOU: subcoleção desconhecida passou';
exception when others then
  perform set_config('role', 'none', true);
  if sqlerrm <> 'caminho-desconhecido' then raise; end if;
end $$;
do $$
begin
  perform pg_temp.ler_srv('{"caminho":"stronix_leads/1"}');
  raise exception 'FALHOU: coleção da academia no topo passou';
exception when others then
  perform set_config('role', 'none', true);
  if sqlerrm <> 'caminho-desconhecido' then raise; end if;
end $$;

-- O preenchimento do espelho não apaga o que o servidor gravou.
select espelho.preencher_tabelas(true);
select pg_temp.ok((select count(*) = 2 from gestao.convites where academia_id in ('s1', 's2')), 'preencher não apaga convites');
select pg_temp.ok((select count(*) = 1 from gestao.limites where id = 'ip:1'), 'preencher não apaga limites');
select pg_temp.ok((select count(*) = 0 from espelho.conferir_tabelas(current_date) c
                    where c.tabela in (select tabela from espelho.gestao_tabelas where not espelho)), 'a conferência pula as do servidor');

-- Limpa os dados do teste.
do $$
declare t text;
begin
  for t in select tabela from espelho.gestao_tabelas where not global loop
    execute format('delete from gestao.%I where academia_id in (''s1'', ''s2'')', t);
  end loop;
  delete from gestao.limites;
  delete from gestao.senha_codigos;
  delete from gestao.academias where id in ('s1', 's2');
end $$;

-- Teste da leitura da Gestão na língua do Firestore (acoes.ler e acoes.agregar,
-- migration gestao_leitura) num Postgres local, com dados inventados. Roda pelo
-- supabase/gestao/testar.sh. Os dados entram pelo acoes.lote como o servidor; as
-- consultas rodam como o navegador (authenticated), então a RLS vale.

create or replace function pg_temp.ok(cond boolean, msg text) returns void language plpgsql as $$
begin
  if cond is distinct from true then raise exception 'FALHOU: %', msg; end if;
end $$;

create or replace function pg_temp.set(colecao text, id text, dados jsonb, academia text default 'h1') returns jsonb language sql as $$
  select jsonb_build_object('tipo', 'set', 'caminho', format('artifacts/%s/public/data/%s/%s', academia, colecao, id), 'dados', dados)
$$;

-- Lê como o navegador de quem ('uid' ou 'uid@academia').
create or replace function pg_temp.ler(quem text, p jsonb) returns jsonb language plpgsql as $$
declare r jsonb;
begin
  perform set_config('request.jwt.claims', jsonb_build_object('sub', split_part(quem, '@', 1), 'role', 'authenticated',
    'tenantId', coalesce(nullif(split_part(quem, '@', 2), ''), 'h1'))::text, true);
  perform set_config('role', 'authenticated', true);
  r := acoes.ler(p);
  perform set_config('role', 'none', true);
  perform set_config('request.jwt.claims', '', true);
  return r;
end $$;
create or replace function pg_temp.agregar(quem text, p jsonb) returns jsonb language plpgsql as $$
declare r jsonb;
begin
  perform set_config('request.jwt.claims', jsonb_build_object('sub', split_part(quem, '@', 1), 'role', 'authenticated',
    'tenantId', coalesce(nullif(split_part(quem, '@', 2), ''), 'h1'))::text, true);
  perform set_config('role', 'authenticated', true);
  r := acoes.agregar(p);
  perform set_config('role', 'none', true);
  perform set_config('request.jwt.claims', '', true);
  return r;
end $$;
-- Só os ids, na ordem.
create or replace function pg_temp.ids(quem text, p jsonb) returns text language sql as $$
  select coalesce(string_agg(d->>'id', ',' order by n), '')
    from jsonb_array_elements(pg_temp.ler(quem, p)->'docs') with ordinality as t(d, n)
$$;
-- A mensagem do erro (ou 'passou').
create or replace function pg_temp.erro(quem text, p jsonb) returns text language plpgsql as $$
begin
  perform pg_temp.ler(quem, p);
  return 'passou';
exception when others then
  perform set_config('role', 'none', true);
  return sqlerrm;
end $$;

create or replace function pg_temp.col(c text) returns text language sql as $$
  select 'artifacts/h1/public/data/' || c
$$;

insert into gestao.academias (id, nome, status, modulos) values
  ('h1', 'Academia H1', 'active', array['faltosos']),
  ('h2', 'Academia H2', 'active', array['faltosos']);
insert into gestao.usuarios (academia_id, id, nome, papel, auth_uid, professor_id, acesso) values
  ('h1', 'g', 'Gestora', 'admin', 'g', null, null),
  ('h1', 'c', 'Consultor', 'consultor', 'c', null, null),
  ('h1', 'cd', 'Só os dele', 'consultor', 'cd', null,
    '{"permissoes":["tela.financeiro","fin.receber"],"atende":true,"alcance":{"financeiro":"meu"}}'),
  ('h2', 'g', 'Gestor H2', 'admin', 'g', null, null);

select acoes.lote(jsonb_build_array(
  pg_temp.set('stronix_leads', 'L1', '{"name":"Ana","status":"Novo","tags":["vip","quente"],"interactionsCount":3,
    "createdAt":"2026-12-01T10:00:00.000000000Z","extra":{"nivel":2},"pontos":10,"lista":["a","b"]}'),
  pg_temp.set('stronix_leads', 'L2', '{"name":"Beto","status":"Agendado","tags":["quente"],"interactionsCount":1,
    "createdAt":"2026-12-03T10:00:00.000000000Z","extra":{"nivel":5},"pontos":"dez","lista":["c"]}'),
  pg_temp.set('stronix_leads', 'L3', '{"name":"Caio","status":"Novo","interactionsCount":7,
    "createdAt":"2026-12-02T10:00:00.000000000Z","professorId":"P1"}'),
  pg_temp.set('stronix_leads', 'L4', '{"name":"Duda","status":"Perda","interactionsCount":0}'),
  pg_temp.set('stronix_contratos', 'K1', '{"leadId":"L1","status":"ativo","value":199.9}'),
  pg_temp.set('stronix_contratos', 'K2', '{"leadId":"L2","status":"ativo","value":100}'),
  pg_temp.set('stronix_contratos', 'K3', '{"leadId":"L3","status":"cancelado","value":50}'),
  pg_temp.set('stronix_titulos', 'T1', '{"leadId":"L1","status":"aberto","valorCentavos":10000,"vencimento":"2026-12-10","donoAuthUid":"c"}'),
  pg_temp.set('stronix_titulos', 'T2', '{"leadId":"L2","status":"aberto","valorCentavos":5000,"vencimento":"2026-12-20","donoAuthUid":"cd"}'),
  pg_temp.set('stronix_titulos', 'T3', '{"leadId":"L3","status":"pago","valorCentavos":7000,"vencimento":"2026-11-20","donoAuthUid":"c"}'),
  pg_temp.set('stronix_comissao_fechamentos', '2026-11', '{"mes":"2026-11","status":"fechado"}'),
  pg_temp.set('stronix_comissao_fechamentos/2026-11/pessoas', 'c', '{"userId":"c","authUid":"c","total":1500}'),
  pg_temp.set('stronix_comissao_fechamentos/2026-11/pessoas', 'cd', '{"userId":"cd","authUid":"cd","total":900}'),
  pg_temp.set('stronix_leads', 'X1', '{"name":"De outra academia","status":"Novo"}', 'h2')
));

-- Consulta simples, documento no formato do app ---------------------------------------
select pg_temp.ok(pg_temp.ids('g', jsonb_build_object('caminho', pg_temp.col('stronix_leads'))) = 'L1,L2,L3,L4', 'sem filtro, pela ordem do id');
select pg_temp.ok((select d->'dados' @> '{"name":"Ana","tags":["vip","quente"],"interactionsCount":3,"extra":{"nivel":2}}'
    and d->'dados'->>'createdAt' = '2026-12-01T10:00:00.000000000Z' and d->>'versao' ~ '^\d{4}-\d\d-\d\dT.*Z$'
  from jsonb_array_elements(pg_temp.ler('g', jsonb_build_object('caminho', pg_temp.col('stronix_leads')))->'docs') d
  where d->>'id' = 'L1'), 'o documento volta como foi gravado, com a versão');
select pg_temp.ok(pg_temp.ids('g', jsonb_build_object('caminho', pg_temp.col('stronix_leads/L2'))) = 'L2', 'um documento pelo caminho');
select pg_temp.ok(pg_temp.ids('g', jsonb_build_object('caminho', pg_temp.col('stronix_leads/NAO'))) = '', 'documento que não existe');

-- Filtros em coluna -------------------------------------------------------------------
select pg_temp.ok(pg_temp.ids('g', jsonb_build_object('caminho', pg_temp.col('stronix_leads'),
  'filtros', jsonb '[{"campo":"status","op":"==","valor":"Novo"}]')) = 'L1,L3', '== em coluna de texto');
select pg_temp.ok(pg_temp.ids('g', jsonb_build_object('caminho', pg_temp.col('stronix_leads'),
  'filtros', jsonb '[{"campo":"status","op":"in","valor":["Agendado","Perda"]}]')) = 'L2,L4', 'in em coluna');
select pg_temp.ok(pg_temp.ids('g', jsonb_build_object('caminho', pg_temp.col('stronix_leads'),
  'filtros', jsonb '[{"campo":"interactionsCount","op":">=","valor":3}]')) = 'L1,L3', '>= em coluna inteira');
select pg_temp.ok(pg_temp.ids('g', jsonb_build_object('caminho', pg_temp.col('stronix_leads'),
  'filtros', jsonb '[{"campo":"createdAt","op":"<","valor":"2026-12-02T12:00:00.000000000Z"}]')) = 'L1,L3', '< em instante');
select pg_temp.ok(pg_temp.ids('g', jsonb_build_object('caminho', pg_temp.col('stronix_leads'),
  'filtros', jsonb '[{"campo":"tags","op":"array-contains","valor":"quente"}]')) = 'L1,L2', 'array-contains em lista');
select pg_temp.ok(pg_temp.ids('g', jsonb_build_object('caminho', pg_temp.col('stronix_leads'),
  'filtros', jsonb '[{"campo":"tags","op":"array-contains-any","valor":["vip","outra"]}]')) = 'L1', 'array-contains-any em lista');
select pg_temp.ok(pg_temp.ids('g', jsonb_build_object('caminho', pg_temp.col('stronix_leads'),
  'filtros', jsonb '[{"campo":"professorId","op":"==","valor":null}]')) = 'L1,L2,L4', '== null (ausente conta como null)');
select pg_temp.ok(pg_temp.ids('g', jsonb_build_object('caminho', pg_temp.col('stronix_leads'),
  'filtros', jsonb '[{"campo":"__name__","op":"in","valor":["L4","L2","ZZ"]}]')) = 'L2,L4', 'documentId in');
select pg_temp.ok(pg_temp.ids('g', jsonb_build_object('caminho', pg_temp.col('stronix_titulos'),
  'filtros', jsonb '[{"campo":"status","op":"==","valor":"aberto"},{"campo":"vencimento","op":"<","valor":"2026-12-15"}]')) = 'T1',
  'dois filtros (dia)');

-- Filtros em outros -------------------------------------------------------------------
select pg_temp.ok(pg_temp.ids('g', jsonb_build_object('caminho', pg_temp.col('stronix_leads'),
  'filtros', jsonb '[{"campo":"extra.nivel","op":">","valor":3}]')) = 'L2', 'campo dentro de mapa');
select pg_temp.ok(pg_temp.ids('g', jsonb_build_object('caminho', pg_temp.col('stronix_leads'),
  'filtros', jsonb '[{"campo":"pontos","op":">=","valor":0}]')) = 'L1', 'comparação só com o mesmo tipo');
select pg_temp.ok(pg_temp.ids('g', jsonb_build_object('caminho', pg_temp.col('stronix_leads'),
  'filtros', jsonb '[{"campo":"pontos","op":"in","valor":[10,"dez"]}]')) = 'L1,L2', 'in em outros');
select pg_temp.ok(pg_temp.ids('g', jsonb_build_object('caminho', pg_temp.col('stronix_leads'),
  'filtros', jsonb '[{"campo":"lista","op":"array-contains","valor":"c"}]')) = 'L2', 'array-contains em outros');
select pg_temp.ok(pg_temp.ids('g', jsonb_build_object('caminho', pg_temp.col('stronix_leads'),
  'filtros', jsonb '[{"campo":"lista","op":"array-contains-any","valor":["b","z"]}]')) = 'L1', 'array-contains-any em outros');

-- Ordem, limite e cursor --------------------------------------------------------------
select pg_temp.ok(pg_temp.ids('g', jsonb_build_object('caminho', pg_temp.col('stronix_leads'),
  'ordem', jsonb '[{"campo":"createdAt","dir":"desc"}]')) = 'L2,L3,L1', 'ordem desc deixa de fora quem não tem o campo');
select pg_temp.ok(pg_temp.ids('g', jsonb_build_object('caminho', pg_temp.col('stronix_leads'),
  'ordem', jsonb '[{"campo":"interactionsCount","dir":"asc"}]', 'limite', 2)) = 'L4,L2', 'ordem asc com limite');
select pg_temp.ok(pg_temp.ids('g', jsonb_build_object('caminho', pg_temp.col('stronix_leads'),
  'ordem', jsonb '[{"campo":"interactionsCount","dir":"asc"}]', 'limite', 2,
  'depois', jsonb '{"valores":[1],"id":"L2"}')) = 'L1,L3', 'startAfter pela ordem');
select pg_temp.ok(pg_temp.ids('g', jsonb_build_object('caminho', pg_temp.col('stronix_leads'),
  'ordem', jsonb '[{"campo":"createdAt","dir":"desc"}]', 'depois', jsonb '{"valores":["2026-12-03T10:00:00.000000000Z"],"id":"L2"}')) = 'L3,L1',
  'startAfter num instante, desc');
select pg_temp.ok(pg_temp.ids('g', jsonb_build_object('caminho', pg_temp.col('stronix_leads'),
  'ordem', jsonb '[{"campo":"extra.nivel","dir":"desc"}]')) = 'L2,L1', 'ordem por campo de outros');
select pg_temp.ok(pg_temp.ids('g', jsonb_build_object('caminho', pg_temp.col('stronix_leads'),
  'depois', jsonb '{"valores":[],"id":"L2"}')) = 'L3,L4', 'startAfter sem ordem (pelo id)');

-- Subcoleção e tenants ----------------------------------------------------------------
select pg_temp.ok(pg_temp.ids('g', jsonb_build_object('caminho', pg_temp.col('stronix_comissao_fechamentos/2026-11/pessoas'))) = 'c,cd',
  'subcoleção');
select pg_temp.ok(pg_temp.ids('g', jsonb_build_object('caminho', pg_temp.col('stronix_comissao_fechamentos/2026-11/pessoas/cd'))) = 'cd',
  'documento da subcoleção');
select pg_temp.ok(pg_temp.ids('g', jsonb_build_object('caminho', pg_temp.col('stronix_comissao_fechamentos/2026-10/pessoas'))) = '',
  'subcoleção de outro pai');
select pg_temp.ok(pg_temp.ids('c', jsonb_build_object('caminho', pg_temp.col('stronix_comissao_fechamentos/2026-11/pessoas'))) = 'c',
  'consultor vê só a dele (RLS)');
select pg_temp.ok(pg_temp.ids('g', '{"caminho":"tenants/h1"}') = 'h1', 'a academia em tenants');

-- RLS ---------------------------------------------------------------------------------
select pg_temp.ok(pg_temp.ids('g', '{"caminho":"artifacts/h2/public/data/stronix_leads"}') = '', 'outra academia não aparece');
select pg_temp.ok(pg_temp.ids('g@h2', '{"caminho":"artifacts/h2/public/data/stronix_leads"}') = 'X1', 'a dela aparece');
select pg_temp.ok(pg_temp.ids('cd', jsonb_build_object('caminho', pg_temp.col('stronix_titulos'))) = 'T2', 'só os dele no financeiro');
select pg_temp.ok(pg_temp.ids('zz@h9', jsonb_build_object('caminho', pg_temp.col('stronix_leads'))) = '', 'token de academia que não existe não vê nada');

-- Agregar -----------------------------------------------------------------------------
select pg_temp.ok(pg_temp.agregar('g', jsonb_build_object('caminho', pg_temp.col('stronix_titulos'),
  'filtros', jsonb '[{"campo":"status","op":"==","valor":"aberto"}]',
  'campos', jsonb '{"qtd":{"op":"count"},"total":{"op":"sum","campo":"valorCentavos"}}')) = '{"qtd":2,"total":15000}', 'count e sum');
select pg_temp.ok((pg_temp.agregar('g', jsonb_build_object('caminho', pg_temp.col('stronix_contratos'),
  'filtros', jsonb '[{"campo":"status","op":"==","valor":"ativo"}]',
  'campos', jsonb '{"total":{"op":"sum","campo":"value"}}'))->>'total')::numeric = 299.9, 'sum em reais volta em reais');
select pg_temp.ok((pg_temp.agregar('g', jsonb_build_object('caminho', pg_temp.col('stronix_leads'),
  'campos', jsonb '{"p":{"op":"sum","campo":"pontos"}}'))->>'p')::numeric = 10, 'sum em outros soma só números');
select pg_temp.ok(pg_temp.agregar('cd', jsonb_build_object('caminho', pg_temp.col('stronix_titulos'),
  'campos', jsonb '{"qtd":{"op":"count"}}')) = '{"qtd":1}', 'agregar respeita a RLS');

-- Consultas que não existem -----------------------------------------------------------
select pg_temp.ok(pg_temp.erro('g', '{"caminho":"outra/coisa"}') = 'caminho-desconhecido', 'caminho desconhecido');
select pg_temp.ok(pg_temp.erro('g', jsonb_build_object('caminho', pg_temp.col('stronix_leads'),
  'filtros', jsonb '[{"campo":"status","op":"!=","valor":"x"}]')) = 'consulta-invalida', 'operador que não existe');
select pg_temp.ok(pg_temp.erro('g', jsonb_build_object('caminho', pg_temp.col('stronix_leads'),
  'filtros', jsonb '[{"campo":"status","op":"in","valor":"x"}]')) = 'consulta-invalida', 'in sem lista');
select pg_temp.ok(pg_temp.erro('g', jsonb_build_object('caminho', pg_temp.col('stronix_leads'),
  'ordem', jsonb '[{"campo":"name"},{"campo":"status"}]', 'depois', jsonb '{"valores":["a","b"],"id":"L1"}')) = 'consulta-invalida',
  'cursor com duas ordens');
select pg_temp.ok(pg_temp.erro('g', jsonb_build_object('caminho', pg_temp.col('stronix_leads'), 'limite', -1)) = 'consulta-invalida',
  'limite negativo');
select pg_temp.ok(pg_temp.erro('g', jsonb_build_object('caminho', pg_temp.col('stronix_leads'),
  'filtros', jsonb '[{"campo":"x\"; drop table gestao.leads; --","op":"==","valor":1}]')) = 'passou'
  and (select count(*) from gestao.leads where academia_id = 'h1') = 4, 'nome de campo esquisito não vira SQL');

-- Quem não tem token não chama
do $$
begin
  set local role anon;
  begin
    perform acoes.ler('{"caminho":"tenants"}');
    raise exception 'FALHOU: anon chamou acoes.ler';
  exception when insufficient_privilege then null;
  end;
  reset role;
end $$;

-- Limpa os dados do teste.
do $$
declare t text;
begin
  for t in select tabela from espelho.gestao_tabelas where not global loop
    execute format('delete from gestao.%I where academia_id in (''h1'', ''h2'')', t);
  end loop;
  delete from gestao.presenca_dias where academia_id in ('h1', 'h2');
  delete from gestao.academias where id in ('h1', 'h2');
end $$;

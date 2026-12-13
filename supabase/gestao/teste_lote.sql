-- Teste da gravação em lote da Gestão (acoes.lote) num Postgres local, com dados
-- inventados. Roda pelo supabase/gestao/testar.sh, depois de todas as migrations
-- e do teste das regras. Cada caso grava pelo lote e confere a linha e o documento.

create or replace function pg_temp.ok(cond boolean, msg text) returns void language plpgsql as $$
begin
  if cond is distinct from true then raise exception 'FALHOU: %', msg; end if;
end $$;

create or replace function pg_temp.c(colecao text, id text, academia text default 'q1') returns text language sql as $$
  select format('artifacts/%s/public/data/%s/%s', academia, colecao, id)
$$;

-- O documento como o app o lê.
create or replace function pg_temp.doc(tabela text, id text, academia text default 'q1') returns jsonb language plpgsql as $$
declare l jsonb;
begin
  execute format('select to_jsonb(x) from gestao.%I x where x.academia_id = $1 and x.id = $2', tabela)
    using academia, id into l;
  return privado.doc_da_linha(tabela, l);
end $$;

-- A mensagem do erro do lote (null quando grava). Com claims, roda como o navegador.
create or replace function pg_temp.erro(ops jsonb, claims jsonb default null) returns text language plpgsql as $$
declare m text;
begin
  if claims is not null then
    perform set_config('request.jwt.claims', claims::text, true);
    perform set_config('role', 'authenticated', true);
  end if;
  begin
    perform acoes.lote(ops);
  exception when others then m := sqlerrm;
  end;
  perform set_config('role', 'none', true);
  perform set_config('request.jwt.claims', '', true);
  return m;
end $$;

create or replace function pg_temp.lote(ops jsonb) returns jsonb language sql as $$ select acoes.lote(ops) $$;

insert into gestao.academias (id, nome, status, modulos) values ('q1', 'Academia Q1', 'active', array['faltosos']);

-- set: colunas tipadas, outros e a volta para o documento.
select pg_temp.lote(jsonb_build_array(jsonb_build_object('tipo', 'set', 'caminho', pg_temp.c('stronix_leads', 'A'),
  'dados', '{"name":"Ana","tags":["vip"],"createdAt":"2026-12-03T22:55:44.123456000Z","interactionsCount":2,
             "birthDate":"1990-05-10T03:00:00.000000000Z","isMinor":false,"apelido":"Aninha","extra":{"x":1}}'::jsonb)));
select pg_temp.ok((select nome = 'Ana' and etiquetas = array['vip'] and interacoes = 2 and nascimento = '1990-05-10'
                     and criado_em = '2026-12-03T22:55:44.123456Z' and menor = false
                     and outros = '{"apelido":"Aninha","extra":{"x":1}}'
                     and doc_criado_em is not null and doc_atualizado_em is not null
                   from gestao.leads where academia_id = 'q1' and id = 'A'), 'set grava colunas e outros');
select pg_temp.ok(pg_temp.doc('leads', 'A') = '{"name":"Ana","tags":["vip"],"createdAt":"2026-12-03T22:55:44.123456000Z",
  "interactionsCount":2,"birthDate":"1990-05-10T03:00:00.000000000Z","isMinor":false,"apelido":"Aninha","extra":{"x":1}}',
  'documento volta igual (iso de 9 casas e nascimento na meia-noite de SP)');

-- Nascimento num ano de horário de verão: meia-noite de SP é 02:00Z.
select pg_temp.lote(jsonb_build_array(jsonb_build_object('tipo', 'set', 'caminho', pg_temp.c('stronix_leads', 'V'),
  'dados', '{"name":"Vera","birthDate":"1990-01-10T02:00:00.000000000Z"}'::jsonb)));
select pg_temp.ok(pg_temp.doc('leads', 'V')->>'birthDate' = '1990-01-10T02:00:00.000000000Z', 'nascimento no horário de verão');

-- reais viram centavos e voltam como reais.
select pg_temp.lote(jsonb_build_array(jsonb_build_object('tipo', 'set', 'caminho', pg_temp.c('stronix_contratos', 'K1'),
  'dados', '{"leadId":"A","value":1199.9,"listValue":1299,"status":"ativo"}'::jsonb)));
select pg_temp.ok((select valor_centavos = 119990 and valor_tabela_centavos = 129900 from gestao.contratos where id = 'K1'), 'reais viram centavos');
select pg_temp.ok((pg_temp.doc('contratos', 'K1')->>'value')::numeric = 1199.9, 'centavos voltam como reais');

-- set sem merge troca o documento inteiro.
select pg_temp.lote(jsonb_build_array(jsonb_build_object('tipo', 'set', 'caminho', pg_temp.c('stronix_contratos', 'K1'),
  'dados', '{"leadId":"A","status":"cancelado"}'::jsonb)));
select pg_temp.ok((select valor_centavos is null and status = 'cancelado' from gestao.contratos where id = 'K1'), 'set sem merge troca tudo');

-- set com merge: junta mapas, mapa vazio troca, especiais valem.
select pg_temp.lote(jsonb_build_array(jsonb_build_object('tipo', 'set', 'caminho', pg_temp.c('stronix_leads', 'A'), 'merge', true,
  'dados', '{"extra":{"y":2},"apelido":{"__op":"apagar"},"interactionsCount":{"__op":"somar","n":1},
             "lastInteractionAt":{"__op":"agora"},"tags":{"__op":"incluir","itens":["vip","novo"]},"vazio":{}}'::jsonb)));
select pg_temp.ok(pg_temp.doc('leads', 'A')->'extra' = '{"x":1,"y":2}', 'merge junta mapa');
select pg_temp.ok(not (pg_temp.doc('leads', 'A') ? 'apelido'), 'apagar tira o campo');
select pg_temp.ok((pg_temp.doc('leads', 'A')->>'interactionsCount')::int = 3, 'somar soma');
select pg_temp.ok(pg_temp.doc('leads', 'A')->'tags' = '["vip","novo"]', 'incluir não repete');
select pg_temp.ok(pg_temp.doc('leads', 'A')->'vazio' = '{}', 'mapa vazio no merge grava vazio');
select pg_temp.ok(pg_temp.doc('leads', 'A')->>'lastInteractionAt' ~ '^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{6}000Z$', 'agora vira iso de 9 casas');
select pg_temp.ok((select ultima_interacao_em = doc_atualizado_em from gestao.leads where id = 'A'), 'agora é o instante da gravação');
select pg_temp.ok(pg_temp.doc('leads', 'A')->>'name' = 'Ana', 'merge mantém o resto');

-- update por caminho, com e sem especiais.
select pg_temp.lote(jsonb_build_array(jsonb_build_object('tipo', 'update', 'caminho', pg_temp.c('stronix_leads', 'A'),
  'campos', '[{"c":["extra","z"],"v":3},{"c":["extra","x"],"v":{"__op":"apagar"}},{"c":["a.b"],"v":true},
              {"c":["tags"],"v":{"__op":"tirar","itens":["vip"]}},{"c":["name"],"v":"Ana Paula"}]'::jsonb)));
select pg_temp.ok(pg_temp.doc('leads', 'A')->'extra' = '{"y":2,"z":3}', 'update muda só o caminho');
select pg_temp.ok(pg_temp.doc('leads', 'A')->'a.b' = 'true', 'chave com ponto é uma chave só');
select pg_temp.ok(pg_temp.doc('leads', 'A')->'tags' = '["novo"]', 'tirar tira');
select pg_temp.ok((select nome = 'Ana Paula' from gestao.leads where id = 'A'), 'update muda a coluna');

-- incluir guarda os repetidos que já estavam; tirar compara igual, não "contém".
select pg_temp.lote(jsonb_build_array(jsonb_build_object('tipo', 'update', 'caminho', pg_temp.c('stronix_leads', 'A'),
  'campos', '[{"c":["lista"],"v":[1,1,{"a":1},{"a":1,"b":2}]}]'::jsonb)));
select pg_temp.lote(jsonb_build_array(jsonb_build_object('tipo', 'update', 'caminho', pg_temp.c('stronix_leads', 'A'),
  'campos', '[{"c":["lista"],"v":{"__op":"incluir","itens":[2,1,2]}}]'::jsonb)));
select pg_temp.ok(pg_temp.doc('leads', 'A')->'lista' = '[1,1,{"a":1},{"a":1,"b":2},2]', 'incluir como o arrayUnion');
select pg_temp.lote(jsonb_build_array(jsonb_build_object('tipo', 'update', 'caminho', pg_temp.c('stronix_leads', 'A'),
  'campos', '[{"c":["lista"],"v":{"__op":"tirar","itens":[{"a":1,"b":2},1]}}]'::jsonb)));
select pg_temp.ok(pg_temp.doc('leads', 'A')->'lista' = '[{"a":1},2]', 'tirar só o igual');

-- Valor que a coluna não aceita é recusado, e nada fica gravado.
select pg_temp.ok(pg_temp.erro(jsonb_build_array(jsonb_build_object('tipo', 'set', 'caminho', pg_temp.c('stronix_leads', 'X'),
  'dados', '{"name":"Xis","interactionsCount":"muitos"}'::jsonb))) = 'valor-invalido', 'valor inválido recusa');
select pg_temp.ok(not exists (select 1 from gestao.leads where id = 'X'), 'valor inválido não grava');

-- create e update conferem se existe.
select pg_temp.ok(pg_temp.erro(jsonb_build_array(jsonb_build_object('tipo', 'create', 'caminho', pg_temp.c('stronix_leads', 'A'),
  'dados', '{}'::jsonb))) = 'ja-existe', 'create recusa o que existe');
select pg_temp.ok(pg_temp.erro(jsonb_build_array(jsonb_build_object('tipo', 'update', 'caminho', pg_temp.c('stronix_leads', 'Nada'),
  'campos', '[{"c":["name"],"v":"x"}]'::jsonb))) = 'nao-existe', 'update recusa o que não existe');

-- A condição da transação: versão diferente recusa o lote inteiro.
select pg_temp.ok(pg_temp.erro(jsonb_build_array(
  jsonb_build_object('tipo', 'set', 'caminho', pg_temp.c('stronix_leads', 'B'), 'dados', '{"name":"Bia"}'::jsonb),
  jsonb_build_object('tipo', 'update', 'caminho', pg_temp.c('stronix_leads', 'A'),
    'campos', '[{"c":["name"],"v":"Outra"}]'::jsonb, 'quando', '{"versao":"2020-01-01T00:00:00.000000000Z"}'::jsonb)))
  = 'mudou', 'versão diferente recusa');
select pg_temp.ok(not exists (select 1 from gestao.leads where id = 'B'), 'lote recusado não grava nada');
select pg_temp.ok(pg_temp.erro(jsonb_build_array(jsonb_build_object('tipo', 'conferir', 'caminho', pg_temp.c('stronix_leads', 'A'),
  'quando', '{"existe":false}'::jsonb))) = 'mudou', 'existe diferente recusa');

-- Versão certa passa, e o lote devolve a versão nova.
do $$
declare v text; r jsonb;
begin
  select privado.iso9(doc_atualizado_em) into v from gestao.leads where academia_id = 'q1' and id = 'A';
  r := acoes.lote(jsonb_build_array(
    jsonb_build_object('tipo', 'conferir', 'caminho', 'artifacts/q1/public/data/stronix_leads/A', 'quando', jsonb_build_object('versao', v)),
    jsonb_build_object('tipo', 'create', 'caminho', 'artifacts/q1/public/data/stronix_leads/B', 'dados', '{"name":"Bia"}'::jsonb,
      'quando', '{"existe":false}'::jsonb)));
  perform pg_temp.ok(r->'docs'->1->>'versao' = (select privado.iso9(doc_atualizado_em) from gestao.leads where id = 'B'), 'devolve a versão');
  perform pg_temp.ok(jsonb_array_length(r->'docs') = 2, 'devolve uma entrada por operação');
end $$;

-- doc_criado_em fica na regravação.
do $$
declare antes timestamptz;
begin
  select doc_criado_em into antes from gestao.leads where id = 'B';
  perform acoes.lote('[{"tipo":"set","caminho":"artifacts/q1/public/data/stronix_leads/B","dados":{"name":"Bia 2"}}]');
  perform pg_temp.ok((select doc_criado_em = antes from gestao.leads where id = 'B'), 'criação fica');
end $$;

-- delete.
select pg_temp.lote('[{"tipo":"delete","caminho":"artifacts/q1/public/data/stronix_leads/B"},
                      {"tipo":"delete","caminho":"artifacts/q1/public/data/stronix_leads/Nunca"}]');
select pg_temp.ok(not exists (select 1 from gestao.leads where id = 'B'), 'delete apaga, e apagar o que não existe passa');

-- Caminhos: academia, subcoleção e desconhecido.
select pg_temp.lote('[{"tipo":"update","caminho":"tenants/q1","campos":[{"c":["displayName"],"v":"Q1 Nova"}]}]');
select pg_temp.ok((select nome = 'Q1 Nova' and status = 'active' from gestao.academias where id = 'q1'), 'grava a academia');
select pg_temp.lote('[{"tipo":"set","caminho":"artifacts/q1/public/data/stronix_comissao_fechamentos/2026-11/pessoas/c","dados":{"authUid":"c"}}]');
select pg_temp.ok(exists (select 1 from gestao.comissao_fechamento_pessoas where academia_id = 'q1' and fechamento_mes = '2026-11' and id = 'c'),
  'grava na subcoleção com a chave do pai');
select pg_temp.ok(pg_temp.erro('[{"tipo":"set","caminho":"artifacts/q1/public/data/colecao_que_nao_existe/x","dados":{}}]') = 'caminho-desconhecido',
  'coleção desconhecida recusa');
select pg_temp.ok(pg_temp.erro('[{"tipo":"set","caminho":"../leads","dados":{}}]') = 'caminho-desconhecido', 'caminho torto recusa');
select pg_temp.ok(pg_temp.erro('[]') = 'lote-invalido', 'lote vazio recusa');
select pg_temp.ok(pg_temp.erro('[{"tipo":"apagar_tudo","caminho":"tenants/q1"}]') = 'lote-invalido', 'tipo desconhecido recusa');
select pg_temp.ok(pg_temp.erro('[{"tipo":"update","caminho":"tenants/q1","campos":[{"c":[],"v":1}]}]') = 'lote-invalido', 'campo sem caminho recusa');

-- Presenças: os dias saem do documento do mês, e regravar refaz.
select pg_temp.lote('[{"tipo":"set","caminho":"artifacts/q1/public/data/stronix_presencas/A_2026-11",
  "dados":{"leadId":"A","mes":"2026-11","dias":{"2026-11-03":{"hora":"07:40","origens":["catraca"]},"2026-11-05":{"hora":"18:00"}}}}]');
select pg_temp.ok((select count(*) from gestao.presenca_dias where academia_id = 'q1' and mes_id = 'A_2026-11') = 2, 'presença gera os dias');
select pg_temp.lote('[{"tipo":"update","caminho":"artifacts/q1/public/data/stronix_presencas/A_2026-11",
  "campos":[{"c":["dias","2026-11-05"],"v":{"__op":"apagar"}}]}]');
select pg_temp.ok((select count(*) from gestao.presenca_dias where academia_id = 'q1' and mes_id = 'A_2026-11') = 1, 'regravar refaz os dias');
select pg_temp.lote('[{"tipo":"delete","caminho":"artifacts/q1/public/data/stronix_presencas/A_2026-11"}]');
select pg_temp.ok((select count(*) from gestao.presenca_dias where academia_id = 'q1' and mes_id = 'A_2026-11') = 0, 'apagar o mês apaga os dias');

-- O navegador: outra academia, sem permissão (as regras chegam na parte 2) e sem token.
select pg_temp.ok(pg_temp.erro('[{"tipo":"set","caminho":"artifacts/q2/public/data/stronix_leads/Z","dados":{"name":"Zé"}}]',
  '{"sub":"g","role":"authenticated","tenantId":"q1"}') = 'outra-academia', 'navegador não grava em outra academia');
select pg_temp.ok(pg_temp.erro('[{"tipo":"set","caminho":"artifacts/q1/public/data/stronix_leads/Z","dados":{"name":"Zé"}}]',
  '{"sub":"g","role":"authenticated","tenantId":"q1"}') = 'sem-permissao', 'navegador ainda não grava');
select pg_temp.ok(pg_temp.erro('[{"tipo":"set","caminho":"artifacts/q1/public/data/stronix_leads/Z","dados":{"name":"Zé"}}]',
  '{"role":"authenticated"}') = 'outra-academia', 'sem uid não grava');
select pg_temp.ok(not exists (select 1 from gestao.leads where id = 'Z'), 'nada do navegador foi gravado');

-- O navegador só chama o lote: as funções de dentro ficam fechadas.
select pg_temp.ok(has_function_privilege('authenticated', 'acoes.lote(jsonb)', 'execute'), 'navegador chama o lote');
select pg_temp.ok(not has_function_privilege('anon', 'acoes.lote(jsonb)', 'execute'), 'anon não chama o lote');
select pg_temp.ok(not has_function_privilege('authenticated', 'privado.refazer_presenca_dias(text, text)', 'execute'),
  'navegador não refaz presenças direto');
select pg_temp.ok(not has_function_privilege('authenticated', 'privado.linha_do_doc(text, text, text, text, jsonb)', 'execute'),
  'navegador não chama o tradutor direto');
select pg_temp.ok(has_function_privilege('authenticated', 'privado.academia_atual()', 'execute'), 'regras de leitura continuam abertas');

-- As regras rodam com o lote inteiro aplicado: o antes é o de antes do lote, o
-- depois é o final, e a regra que olha outra tabela vê o estado final (getAfter).
-- Uma regra de teste no lugar da que nega tudo: grava lead só com a configuração
-- "libera" no mesmo lote ou antes, e guarda o que recebeu.
create table pg_temp.visto (tabela text, tipo text, antes jsonb, depois jsonb);
grant all on pg_temp.visto to authenticated;
create or replace function privado.pode_gravar(p_tabela text, p_tipo text, p_academia text, p_pai_id text, p_id text,
  p_antes jsonb, p_depois jsonb) returns boolean language plpgsql as $f$
begin
  insert into pg_temp.visto values (p_tabela, p_tipo, p_antes, p_depois);
  return p_tabela = 'configuracoes'
      or exists (select 1 from gestao.configuracoes c where c.academia_id = p_academia and c.id = 'libera');
end $f$;
select pg_temp.ok(pg_temp.erro('[{"tipo":"set","caminho":"artifacts/q1/public/data/stronix_leads/R","dados":{"name":"Rui"}}]',
  '{"sub":"g","role":"authenticated","tenantId":"q1"}') = 'sem-permissao', 'regra de teste recusa sem a configuração');
select pg_temp.ok(pg_temp.erro('[{"tipo":"set","caminho":"artifacts/q1/public/data/stronix_leads/R","dados":{"name":"Rui"}},
                                 {"tipo":"update","caminho":"artifacts/q1/public/data/stronix_leads/R","campos":[{"c":["name"],"v":"Rui 2"}]},
                                 {"tipo":"set","caminho":"artifacts/q1/public/data/stronix_config/libera","dados":{"ok":true}}]',
  '{"sub":"g","role":"authenticated","tenantId":"q1"}') is null, 'a configuração gravada depois no mesmo lote vale (getAfter)');
select pg_temp.ok((select count(*) = 3 and bool_and(antes is null) from pg_temp.visto where tipo in ('set', 'update')), 'antes é o de antes do lote');
select pg_temp.ok((select bool_and(depois->>'name' = 'Rui 2') from pg_temp.visto where tabela = 'leads'), 'depois é o final do lote');
select pg_temp.ok(exists (select 1 from gestao.leads where academia_id = 'q1' and id = 'R'), 'lote liberado grava');

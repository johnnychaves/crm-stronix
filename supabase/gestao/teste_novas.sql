-- Teste das regras de gravação das tabelas que nasceram depois de 14/12/2026 e do que
-- mudou desde então nas de antes (migration gestao_gravacao_novas), num Postgres local,
-- com dados inventados. Roda pelo supabase/gestao/testar.sh logo depois do
-- teste_gravacao e antes do teste do lote (que troca a regra por uma de teste no fim).
-- Cada caso grava pelo acoes.lote como o navegador e desfaz.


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
  ('g1', 'm', 'Monta tudo', 'consultor', 'm', null, '{"atende":true,"permissoes":["cfg.contratos","mensagens.montar",
    "feed.postar","pagar.lancar","pagar.pagar","pagar.categorias","clube.montar","pesquisas.montar","contrato.editar"]}'),
  ('g1', 'pc', 'Cancela contas', 'consultor', 'pc', null, '{"atende":true,"permissoes":["pagar.cancelar"]}'),
  ('g1', 'eq', 'Cuida da equipe e dá aula', 'consultor', 'eq', 'P1', '{"atende":false,"permissoes":["cfg.equipe"]}'),
  ('g1', 'ce', 'Cuida da carreira e dá aula', 'consultor', 'ce', 'P1', '{"atende":false,"permissoes":["carreira.equipe"]}'),
  ('g1', 'ps', 'Cuida das pesquisas', 'consultor', 'ps', null, '{"atende":false,"permissoes":["pesquisas.montar"]}'),
  ('g1', 'p', 'Professor', 'professor', 'p', 'P1', null),
  ('g2', 'g2', 'Gestor G2', 'admin', 'g2', null, null),
  ('g3', 'g3', 'Gestor G3', 'admin', 'g3', null, null);

select pg_temp.grava(
  pg_temp.set('stronix_professores', 'P1', '{"nome":"Prof","trilhaId":"professor","nivel":"junior","nivelDesde":"2026-01-01"}'),
  pg_temp.set('stronix_professores', 'P2', '{"nome":"Outro","trilhaId":"professor","nivel":"junior","nivelDesde":"2026-01-01"}'),
  pg_temp.set('stronix_contratos', 'K1', '{"leadId":"L1","status":"ativo","value":100,"consultantAuthUid":"c",
    "assinatura":{"ultimoStatus":"enviado"},"recorrencia":{"status":"ativa"}}'),
  pg_temp.set('stronix_contrato_modelos', 'MD', '{"tenantId":"g1","nome":"Matrícula","blocos":[],"versao":0,"alterado":true,
    "origem":"branco","arquivado":false,"criadoPorId":"g","criadoEm":"2026-12-20T12:00:00.000000000Z","atualizadoPorId":"g",
    "atualizadoPorNome":"Gestora","atualizadoEm":"2026-12-20T12:00:00.000000000Z","publicadoEm":null}'),
  pg_temp.set('stronix_contrato_modelos', 'MP', '{"tenantId":"g1","nome":"Publicado","blocos":[{"t":"p","c":[{"x":"Oi"}]}],
    "versao":1,"alterado":false,"origem":"branco","arquivado":false,"criadoPorId":"g","criadoEm":"2026-12-20T12:00:00.000000000Z",
    "atualizadoPorId":"g","atualizadoPorNome":"Gestora","atualizadoEm":"2026-12-20T12:00:00.000000000Z",
    "publicadoEm":"2026-12-20T12:00:00.000000000Z"}'),
  pg_temp.set('stronix_feed_postagens', 'F1', '{"tenantId":"g1","texto":"Oi","midia":{"tipo":"nenhuma","fotos":[],"video":null},
    "modalidades":[],"comentarios":true,"fixada":false,"avisar":false,"publicarEm":"2026-12-20T12:00:00.000000000Z",
    "criadoPorId":"g","criadoPorNome":"Gestora","criadoEm":"2026-12-20T12:00:00.000000000Z","atualizadoPorId":"g",
    "atualizadoPorNome":"Gestora","atualizadoEm":"2026-12-20T12:00:00.000000000Z"}'),
  pg_temp.set('stronix_feed_comentarios', 'CA', '{"tenantId":"g1","postId":"F1","texto":"Legal","oculto":false,
    "autor":{"tipo":"aluno","id":"L1","nome":"Ana S."},"criadoEm":"2026-12-20T12:00:00.000000000Z"}'),
  pg_temp.set('stronix_contas_pagar', 'CP1', '{"tenantId":"g1","descricao":"Luz","fornecedorNome":null,"categoriaId":"energia",
    "valorCentavos":30000,"vencimento":"2027-01-10","competencia":"2026-12","codigoBarras":null,"pix":null,"obs":null,
    "fornecedorId":null,"valorEstimado":false,"status":"aberto","parcela":null,"grupoId":null,"recorrenciaId":null,"anexos":[],
    "origem":"manual","criadoPorId":"g","criadoPorNome":"Gestora","criadoEm":"2026-12-20T12:00:00.000000000Z"}'),
  pg_temp.set('stronix_contas_pagar', 'CP2', '{"tenantId":"g1","descricao":"Água","fornecedorNome":null,"categoriaId":"agua",
    "valorCentavos":10000,"vencimento":"2027-01-10","competencia":"2026-12","codigoBarras":null,"pix":null,"obs":null,
    "fornecedorId":null,"valorEstimado":true,"status":"aberto","parcela":null,"grupoId":null,"recorrenciaId":"R1","anexos":[],
    "origem":"recorrencia","criadoPorId":"g","criadoPorNome":"Gestora","criadoEm":"2026-12-20T12:00:00.000000000Z"}'),
  pg_temp.set('stronix_config', 'clube', '{"ligada":true,"desde":"2026-12-24","ganhos":{}}')
);

-- Chaves de um modelo de contrato novo, para não repetir.
create or replace function pg_temp.modelo(extra jsonb default '{}') returns jsonb language sql as $$
  select '{"tenantId":"g1","nome":"Novo","blocos":[],"versao":0,"alterado":true,"origem":"word","arquivado":false,
    "criadoPorId":"m","criadoEm":{"__op":"agora"},"atualizadoPorId":"m","atualizadoPorNome":"Monta",
    "atualizadoEm":{"__op":"agora"},"publicadoEm":null}'::jsonb || extra
$$;

-- Modelos de contrato ---------------------------------------------------------------
select pg_temp.pode('cfg.contratos cria modelo', 'm', pg_temp.set('stronix_contrato_modelos', 'MN', pg_temp.modelo()));
select pg_temp.nao('consultor de fábrica não cria modelo', 'c', pg_temp.set('stronix_contrato_modelos', 'MN', pg_temp.modelo()));
select pg_temp.nao('modelo não nasce publicado', 'm', pg_temp.set('stronix_contrato_modelos', 'MN', pg_temp.modelo('{"versao":1}')));
select pg_temp.nao('origem desconhecida', 'm', pg_temp.set('stronix_contrato_modelos', 'MN', pg_temp.modelo('{"origem":"html"}')));
select pg_temp.nao('sem o módulo não cria modelo', 'g3@g3', pg_temp.set('stronix_contrato_modelos', 'MN',
  pg_temp.modelo('{"tenantId":"g3"}'), 'g3'));
select pg_temp.pode('edita o rascunho', 'm', pg_temp.upd('stronix_contrato_modelos', 'MD',
  '{"nome":"Matrícula 2","atualizadoEm":{"__op":"agora"}}'));
select pg_temp.nao('edita sem a hora do servidor', 'm', pg_temp.upd('stronix_contrato_modelos', 'MD', '{"nome":"Matrícula 2"}'));
select pg_temp.nao('não troca a origem', 'm', pg_temp.upd('stronix_contrato_modelos', 'MD',
  '{"origem":"pdf","atualizadoEm":{"__op":"agora"}}'));
select pg_temp.pode('publica a versão 1 junto com o documento da versão', 'm',
  pg_temp.set('stronix_contrato_modelo_versoes', 'MD_1', '{"tenantId":"g1","modeloId":"MD","versao":1,"nome":"Matrícula",
    "blocos":[{"t":"p","c":[{"x":"Oi"}]}],"publicadoPorId":"m","publicadoPorNome":"Monta","publicadoEm":{"__op":"agora"}}'),
  pg_temp.upd('stronix_contrato_modelos', 'MD', '{"versao":1,"alterado":false,"publicadoEm":{"__op":"agora"},
    "atualizadoEm":{"__op":"agora"}}'));
select pg_temp.nao('não sobe o número sem a versão', 'm', pg_temp.upd('stronix_contrato_modelos', 'MD',
  '{"versao":1,"publicadoEm":{"__op":"agora"},"atualizadoEm":{"__op":"agora"}}'));
select pg_temp.nao('versão sem subir o número', 'm',
  pg_temp.set('stronix_contrato_modelo_versoes', 'MD_1', '{"tenantId":"g1","modeloId":"MD","versao":1,"nome":"Matrícula",
    "blocos":[{"t":"p"}],"publicadoPorId":"m","publicadoPorNome":"Monta","publicadoEm":{"__op":"agora"}}'));
select pg_temp.nao('id da versão não bate', 'm',
  pg_temp.set('stronix_contrato_modelo_versoes', 'MD_9', '{"tenantId":"g1","modeloId":"MD","versao":1,"nome":"Matrícula",
    "blocos":[{"t":"p"}],"publicadoPorId":"m","publicadoPorNome":"Monta","publicadoEm":{"__op":"agora"}}'),
  pg_temp.upd('stronix_contrato_modelos', 'MD', '{"versao":1,"publicadoEm":{"__op":"agora"},"atualizadoEm":{"__op":"agora"}}'));
select pg_temp.pode('apaga o nunca publicado', 'm', pg_temp.del('stronix_contrato_modelos', 'MD'));
select pg_temp.nao('não apaga o publicado', 'g', pg_temp.del('stronix_contrato_modelos', 'MP'));

-- Mensagens automáticas ---------------------------------------------------------------
create or replace function pg_temp.automacao(extra jsonb default '{}') returns jsonb language sql as $$
  select '{"tenantId":"g1","nome":"Parcela vence","gatilho":"parcela_vencimento","tipo":"servico",
    "quando":{"referencia":"antes","dias":[3],"hora":"09:00"},"publico":{},"canais":["zap","email"],
    "textos":{"app":"","zap":"Oi","email":"Oi","assunto":"Parcela"},"ligada":false,"modeloId":null,"criadoPorId":"m",
    "criadoEm":{"__op":"agora"},"atualizadoPorId":"m","atualizadoPorNome":"Monta","atualizadoEm":{"__op":"agora"}}'::jsonb || extra
$$;
select pg_temp.pode('mensagens.montar cria automação desligada', 'm', pg_temp.set('stronix_mensagens_automacoes', 'A1', pg_temp.automacao()));
select pg_temp.nao('não nasce ligada', 'm', pg_temp.set('stronix_mensagens_automacoes', 'A1', pg_temp.automacao('{"ligada":true}')));
select pg_temp.nao('gatilho desconhecido', 'm', pg_temp.set('stronix_mensagens_automacoes', 'A1', pg_temp.automacao('{"gatilho":"chuva"}')));
select pg_temp.nao('canal desconhecido', 'm', pg_temp.set('stronix_mensagens_automacoes', 'A1', pg_temp.automacao('{"canais":["sms"]}')));
select pg_temp.nao('hora inválida', 'm', pg_temp.set('stronix_mensagens_automacoes', 'A1',
  pg_temp.automacao('{"quando":{"referencia":"antes","dias":[3],"hora":"25:00"}}')));
select pg_temp.nao('sem o texto do app', 'm', pg_temp.set('stronix_mensagens_automacoes', 'A1',
  pg_temp.automacao() #- '{textos,app}'));
select pg_temp.nao('sem a hora', 'm', pg_temp.set('stronix_mensagens_automacoes', 'A1',
  pg_temp.automacao('{"quando":{"referencia":"antes","dias":[3]}}')));
select pg_temp.nao('consultor de fábrica não cria', 'c', pg_temp.set('stronix_mensagens_automacoes', 'A1', pg_temp.automacao()));
select pg_temp.grava(pg_temp.set('stronix_mensagens_automacoes', 'A1',
  pg_temp.automacao('{"criadoEm":"2026-12-20T12:00:00.000000000Z","atualizadoEm":"2026-12-20T12:00:00.000000000Z"}')));
select pg_temp.pode('liga a automação', 'm',
  pg_temp.upd('stronix_mensagens_automacoes', 'A1', '{"ligada":true,"atualizadoEm":{"__op":"agora"}}'));

select pg_temp.pode('grava os Ajustes', 'm', pg_temp.set('stronix_mensagens_config', 'ajustes', '{"tenantId":"g1",
  "horaInicio":"08:00","horaFim":"20:00","dias":[1,2,3,4,5,6],"maxPorAluno":2,"comecou":true,"atualizadoPorId":"m",
  "atualizadoEm":{"__op":"agora"}}'));
select pg_temp.pode('Ajustes com o número do WhatsApp', 'm', pg_temp.set('stronix_mensagens_config', 'ajustes', '{"tenantId":"g1",
  "horaInicio":"08:00","horaFim":"20:00","dias":[1],"maxPorAluno":2,"comecou":true,"atualizadoPorId":"m",
  "zapCanalId":"0f8fad5b-d9cb-469f-a165-70867728950e","zapCanalNome":"Pós-vendas","atualizadoEm":{"__op":"agora"}}'));
select pg_temp.nao('número sem nome', 'm', pg_temp.set('stronix_mensagens_config', 'ajustes', '{"tenantId":"g1",
  "horaInicio":"08:00","horaFim":"20:00","dias":[1],"maxPorAluno":2,"comecou":true,"atualizadoPorId":"m",
  "zapCanalId":"0f8fad5b-d9cb-469f-a165-70867728950e","zapCanalNome":null,"atualizadoEm":{"__op":"agora"}}'));
select pg_temp.nao('início depois do fim', 'm', pg_temp.set('stronix_mensagens_config', 'ajustes', '{"tenantId":"g1",
  "horaInicio":"21:00","horaFim":"20:00","dias":[1],"maxPorAluno":2,"comecou":true,"atualizadoPorId":"m",
  "atualizadoEm":{"__op":"agora"}}'));
select pg_temp.nao('outro id de ajustes', 'm', pg_temp.set('stronix_mensagens_config', 'outro', '{"tenantId":"g1",
  "horaInicio":"08:00","horaFim":"20:00","dias":[1],"maxPorAluno":2,"comecou":true,"atualizadoPorId":"m",
  "atualizadoEm":{"__op":"agora"}}'));

create or replace function pg_temp.regua(extra jsonb default '{}') returns jsonb language sql as $$
  select '{"tenantId":"g1","nome":"Faltou","ligada":false,"entrada":{"aula":true,"visita":false,"funis":[]},
    "etapas":[{"tipo":"zap","quando":{"horas":2}}],"paradas":{"pausaEquipe":true,"fimSemResposta":"deixar"},
    "criadoPorId":"m","criadoEm":{"__op":"agora"},"atualizadoPorId":"m","atualizadoPorNome":"Monta",
    "atualizadoEm":{"__op":"agora"}}'::jsonb || extra
$$;
select pg_temp.pode('cria a régua Faltou', 'm', pg_temp.set('stronix_mensagens_reguas', 'faltou', pg_temp.regua()));
select pg_temp.nao('régua de id desconhecido', 'm', pg_temp.set('stronix_mensagens_reguas', 'outra', pg_temp.regua()));
select pg_temp.nao('régua sem etapa', 'm', pg_temp.set('stronix_mensagens_reguas', 'veio', pg_temp.regua('{"etapas":[]}')));
select pg_temp.grava(pg_temp.set('stronix_mensagens_reguas', 'veio',
  pg_temp.regua('{"criadoEm":"2026-12-20T12:00:00.000000000Z","atualizadoEm":"2026-12-20T12:00:00.000000000Z"}')));
select pg_temp.nao('régua não se apaga', 'g', pg_temp.del('stronix_mensagens_reguas', 'veio'));
select pg_temp.nao('não troca quem criou a régua', 'm', pg_temp.upd('stronix_mensagens_reguas', 'veio',
  '{"criadoPorId":"c","atualizadoEm":{"__op":"agora"}}'));
select pg_temp.pode('liga a régua', 'm', pg_temp.upd('stronix_mensagens_reguas', 'veio',
  '{"ligada":true,"atualizadoEm":{"__op":"agora"}}'));

select pg_temp.pode('configuração das réguas', 'm', pg_temp.set('stronix_mensagens_reguas_config', 'leads', '{"tenantId":"g1",
  "precos":{"mus":9900},"passes":{},"passesSemana":10,"passeEsgotado":"pular","comecou":true,"zapCanalId":null,
  "zapCanalNome":null,"atualizadoPorId":"m","atualizadoEm":{"__op":"agora"}}'));
select pg_temp.nao('passes por semana acima de 100', 'm', pg_temp.set('stronix_mensagens_reguas_config', 'leads', '{"tenantId":"g1",
  "precos":{},"passes":{},"passesSemana":101,"passeEsgotado":"pular","comecou":true,"zapCanalId":null,
  "zapCanalNome":null,"atualizadoPorId":"m","atualizadoEm":{"__op":"agora"}}'));

-- Feed ----------------------------------------------------------------------------------
create or replace function pg_temp.post(extra jsonb default '{}') returns jsonb language sql as $$
  select '{"tenantId":"g1","texto":"Treino novo","midia":{"tipo":"nenhuma","fotos":[],"video":null},"modalidades":[],
    "comentarios":true,"fixada":false,"avisar":true,"publicarEm":{"__op":"agora"},"criadoPorId":"m","criadoPorNome":"Monta",
    "criadoEm":{"__op":"agora"},"atualizadoPorId":"m","atualizadoPorNome":"Monta","atualizadoEm":{"__op":"agora"}}'::jsonb || extra
$$;
select pg_temp.pode('feed.postar publica agora', 'm', pg_temp.set('stronix_feed_postagens', 'FN', pg_temp.post()));
select pg_temp.pode('agenda para daqui a 10 dias', 'm', pg_temp.set('stronix_feed_postagens', 'FN',
  pg_temp.post(jsonb_build_object('publicarEm', to_char((now() + interval '10 days') at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS".000000000Z"')))));
select pg_temp.nao('não agenda para daqui a 100 dias', 'm', pg_temp.set('stronix_feed_postagens', 'FN',
  pg_temp.post(jsonb_build_object('publicarEm', to_char((now() + interval '100 days') at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS".000000000Z"')))));
select pg_temp.nao('não publica no passado', 'm', pg_temp.set('stronix_feed_postagens', 'FN',
  pg_temp.post('{"publicarEm":"2026-01-01T12:00:00.000000000Z"}')));
select pg_temp.nao('postagem vazia', 'm', pg_temp.set('stronix_feed_postagens', 'FN', pg_temp.post('{"texto":""}')));
select pg_temp.pode('vídeo do YouTube', 'm', pg_temp.set('stronix_feed_postagens', 'FN', pg_temp.post(
  '{"midia":{"tipo":"video","fotos":[],"video":{"fonte":"youtube","id":"abc","url":"https://www.youtube.com/watch?v=abc"}}}')));
select pg_temp.nao('vídeo de outro site', 'm', pg_temp.set('stronix_feed_postagens', 'FN', pg_temp.post(
  '{"midia":{"tipo":"video","fotos":[],"video":{"fonte":"youtube","id":"abc","url":"https://evil.com/youtube.com/x"}}}')));
select pg_temp.pode('produto com fotos e WhatsApp', 'm', pg_temp.set('stronix_feed_postagens', 'FN', pg_temp.post(
  '{"midia":{"tipo":"fotos","fotos":[{"url":"x"}],"video":null},
    "produto":{"nome":"Camiseta","precoCentavos":5990,"botao":"whatsapp","link":null}}')));
select pg_temp.nao('produto sem fotos', 'm', pg_temp.set('stronix_feed_postagens', 'FN', pg_temp.post(
  '{"produto":{"nome":"Camiseta","precoCentavos":5990,"botao":"whatsapp","link":null}}')));
select pg_temp.nao('produto com link que não é https', 'm', pg_temp.set('stronix_feed_postagens', 'FN', pg_temp.post(
  '{"midia":{"tipo":"fotos","fotos":[{"url":"x"}],"video":null},
    "produto":{"nome":"Camiseta","precoCentavos":null,"botao":"link","link":"http://loja.com"}}')));
select pg_temp.nao('consultor de fábrica não posta', 'c', pg_temp.set('stronix_feed_postagens', 'FN', pg_temp.post()));
select pg_temp.pode('fixa a postagem', 'm', pg_temp.upd('stronix_feed_postagens', 'F1',
  '{"fixada":true,"atualizadoEm":{"__op":"agora"}}'));
select pg_temp.nao('não reagenda a que já saiu', 'm', pg_temp.upd('stronix_feed_postagens', 'F1',
  '{"publicarEm":{"__op":"agora"},"atualizadoEm":{"__op":"agora"}}'));
select pg_temp.nao('não mexe no contador de curtidas', 'm', pg_temp.upd('stronix_feed_postagens', 'F1', '{"curtidas":100}'));
select pg_temp.pode('apaga a postagem', 'm', pg_temp.del('stronix_feed_postagens', 'F1'));

select pg_temp.pode('WhatsApp dos pedidos', 'm', pg_temp.set('stronix_feed_config', 'pedidos', '{"tenantId":"g1",
  "whatsapp":"51999998888","atualizadoPorId":"m","atualizadoPorNome":"Monta","atualizadoEm":{"__op":"agora"}}'));
select pg_temp.nao('WhatsApp com o 55', 'm', pg_temp.set('stronix_feed_config', 'pedidos', '{"tenantId":"g1",
  "whatsapp":"5551999998888","atualizadoPorId":"m","atualizadoPorNome":"Monta","atualizadoEm":{"__op":"agora"}}'));

select pg_temp.pode('a academia responde', 'm', pg_temp.set('stronix_feed_comentarios', 'CN', '{"tenantId":"g1","postId":"F1",
  "texto":"Obrigado!","autor":{"tipo":"academia","id":"m","nome":"Academia"},"respondeA":{"id":"CA","nome":"Ana S."},
  "oculto":false,"criadoEm":{"__op":"agora"}}'),
  pg_temp.upd('stronix_feed_comentarios', 'CA', '{"respondido":true}'));
select pg_temp.nao('resposta sem dizer se está oculta', 'm', pg_temp.set('stronix_feed_comentarios', 'CN', '{"tenantId":"g1",
  "postId":"F1","texto":"Oi","autor":{"tipo":"academia","id":"m","nome":"Academia"},"respondeA":null,"oculto":null,
  "criadoEm":{"__op":"agora"}}'));
select pg_temp.nao('o navegador não escreve como aluno', 'm', pg_temp.set('stronix_feed_comentarios', 'CN', '{"tenantId":"g1",
  "postId":"F1","texto":"Oi","autor":{"tipo":"aluno","id":"L1","nome":"Ana S."},"respondeA":null,"oculto":false,
  "criadoEm":{"__op":"agora"}}'));
select pg_temp.nao('não comenta em postagem que não existe', 'm', pg_temp.set('stronix_feed_comentarios', 'CN', '{"tenantId":"g1",
  "postId":"FX","texto":"Oi","autor":{"tipo":"academia","id":"m","nome":"Academia"},"respondeA":null,"oculto":false,
  "criadoEm":{"__op":"agora"}}'));
select pg_temp.pode('oculta o comentário do aluno', 'm', pg_temp.upd('stronix_feed_comentarios', 'CA',
  '{"oculto":true,"ocultoPorId":"m","ocultoPorNome":"Monta","ocultoEm":{"__op":"agora"}}'));
select pg_temp.nao('não muda o texto do aluno', 'm', pg_temp.upd('stronix_feed_comentarios', 'CA', '{"texto":"Outro"}'));
select pg_temp.nao('não apaga o do aluno', 'm', pg_temp.del('stronix_feed_comentarios', 'CA'));
-- Como no firestore.rules, o get() do comentário vê a postagem de antes do lote: apagar
-- os dois juntos não passa, e o que sobra se apaga depois.
select pg_temp.nao('não apaga o do aluno no mesmo lote da postagem', 'm',
  pg_temp.del('stronix_feed_postagens', 'F1'), pg_temp.del('stronix_feed_comentarios', 'CA'));
select pg_temp.grava(pg_temp.del('stronix_feed_postagens', 'F1'));
select pg_temp.pode('apaga o do aluno quando a postagem sumiu', 'm', pg_temp.del('stronix_feed_comentarios', 'CA'));

-- Contas a pagar ------------------------------------------------------------------------
create or replace function pg_temp.conta(extra jsonb default '{}') returns jsonb language sql as $$
  select '{"tenantId":"g1","descricao":"Aluguel","fornecedorNome":"Imobiliária","categoriaId":"aluguel","valorCentavos":500000,
    "vencimento":"2027-01-05","competencia":"2027-01","codigoBarras":null,"pix":null,"obs":null,"fornecedorId":null,
    "valorEstimado":false,"status":"aberto","parcela":null,"grupoId":null,"recorrenciaId":null,"anexos":[],"origem":"manual",
    "criadoPorId":"m","criadoPorNome":"Monta","criadoEm":{"__op":"agora"}}'::jsonb || extra
$$;
select pg_temp.pode('pagar.lancar lança conta', 'm', pg_temp.set('stronix_contas_pagar', 'CN', pg_temp.conta()));
select pg_temp.nao('consultor de fábrica não lança', 'c', pg_temp.set('stronix_contas_pagar', 'CN', pg_temp.conta()));
select pg_temp.nao('não nasce paga', 'm', pg_temp.set('stronix_contas_pagar', 'CN', pg_temp.conta('{"status":"pago"}')));
-- O vencimento é coluna de data: o banco recusa antes da regra (valor-invalido).
select pg_temp.ok(pg_temp.tenta('m', pg_temp.set('stronix_contas_pagar', 'CN', pg_temp.conta('{"vencimento":"2027-13-01"}')))
  = 'valor-invalido', 'vencimento inválido');
select pg_temp.pode('parcela 1 de 3', 'm', pg_temp.set('stronix_contas_pagar', 'CN',
  pg_temp.conta('{"parcela":{"n":1,"de":3},"grupoId":"G1"}')));
select pg_temp.nao('parcela sem grupo', 'm', pg_temp.set('stronix_contas_pagar', 'CN', pg_temp.conta('{"parcela":{"n":1,"de":3}}')));
select pg_temp.pode('conta da comissão com o id do mês', 'm', pg_temp.set('stronix_contas_pagar', 'com-2027-01-c-0',
  pg_temp.conta('{"origem":"comissao"}')));
select pg_temp.nao('conta da comissão com outro id', 'm', pg_temp.set('stronix_contas_pagar', 'CN', pg_temp.conta('{"origem":"comissao"}')));
select pg_temp.pode('conta de todo mês com o id do modelo', 'm', pg_temp.set('stronix_contas_pagar', 'rec-R1-2027-01',
  pg_temp.conta('{"origem":"recorrencia","recorrenciaId":"R1"}')));
select pg_temp.nao('conta de todo mês com outro mês no id', 'm', pg_temp.set('stronix_contas_pagar', 'rec-R1-2027-02',
  pg_temp.conta('{"origem":"recorrencia","recorrenciaId":"R1"}')));
select pg_temp.pode('edita a conta aberta', 'm', pg_temp.upd('stronix_contas_pagar', 'CP1',
  '{"valorCentavos":31000,"atualizadoEm":{"__op":"agora"},"atualizadoPorId":"m"}'));
select pg_temp.nao('edição não muda a origem', 'm', pg_temp.upd('stronix_contas_pagar', 'CP1',
  '{"origem":"comissao","atualizadoEm":{"__op":"agora"}}'));
select pg_temp.pode('paga com juros', 'm', pg_temp.upd('stronix_contas_pagar', 'CP1', '{"status":"pago",
  "pagamento":{"valorCentavos":30500,"jurosCentavos":500,"descontoCentavos":0,"forma":"Pix","data":"2027-01-02","porId":"m",
  "porNome":"Monta","registradoEm":{"__op":"agora"}}}'));
select pg_temp.nao('pagamento que não fecha a conta', 'm', pg_temp.upd('stronix_contas_pagar', 'CP1', '{"status":"pago",
  "pagamento":{"valorCentavos":29000,"jurosCentavos":0,"descontoCentavos":0,"forma":"Pix","data":"2027-01-02","porId":"m",
  "porNome":"Monta","registradoEm":{"__op":"agora"}}}'));
select pg_temp.pode('confirma o valor da estimada ao pagar', 'm', pg_temp.upd('stronix_contas_pagar', 'CP2', '{"status":"pago",
  "valorCentavos":12345,"valorEstimado":false,"pagamento":{"valorCentavos":12345,"jurosCentavos":0,"descontoCentavos":0,
  "forma":"Boleto","data":"2027-01-02","porId":"m","porNome":"Monta","registradoEm":{"__op":"agora"}}}'));
select pg_temp.nao('quem só cancela não paga', 'pc', pg_temp.upd('stronix_contas_pagar', 'CP1', '{"status":"pago",
  "pagamento":{"valorCentavos":30000,"jurosCentavos":0,"descontoCentavos":0,"forma":"Pix","data":"2027-01-02","porId":"pc",
  "porNome":"Cancela","registradoEm":{"__op":"agora"}}}'));
select pg_temp.pode('cancela a conta aberta', 'pc', pg_temp.upd('stronix_contas_pagar', 'CP1',
  '{"status":"cancelado","cancelamento":{"motivo":"Lançada duas vezes","porId":"pc","porNome":"Cancela","em":{"__op":"agora"}}}'));
select pg_temp.nao('quem lança não cancela', 'm', pg_temp.upd('stronix_contas_pagar', 'CP1',
  '{"status":"cancelado","cancelamento":{"motivo":"x","porId":"m","porNome":"Monta","em":{"__op":"agora"}}}'));
select pg_temp.pode('anexa o boleto na pasta da conta', 'm', pg_temp.upd('stronix_contas_pagar', 'CP1', '{"anexos":[{
  "id":"a1","tipo":"boleto","nome":"boleto.pdf","path":"tenants/g1/pagar/CP1/0f8fad5b-d9cb-469f-a165-70867728950e.pdf",
  "contentType":"application/pdf","tamanho":1000,"porId":"m","porNome":"Monta","em":"2027-01-02T12:00:00Z"}]}'));
select pg_temp.nao('anexo fora da pasta da conta', 'm', pg_temp.upd('stronix_contas_pagar', 'CP1', '{"anexos":[{
  "id":"a1","tipo":"boleto","nome":"boleto.pdf","path":"tenants/g1/pagar/CP2/0f8fad5b-d9cb-469f-a165-70867728950e.pdf",
  "contentType":"application/pdf","tamanho":1000,"porId":"m","porNome":"Monta","em":"2027-01-02T12:00:00Z"}]}'));
select pg_temp.nao('conta não se apaga', 'g', pg_temp.del('stronix_contas_pagar', 'CP1'));

select pg_temp.pode('modelo de conta de todo mês', 'm', pg_temp.set('stronix_pagar_recorrentes', 'R2', '{"tenantId":"g1",
  "descricao":"Internet","fornecedorId":null,"fornecedorNome":null,"categoriaId":"servicos","valorCentavos":15000,"estimado":false,
  "dia":31,"inicio":"2027-01","fim":null,"pix":null,"obs":null,"ativo":true,"geradoAte":"2027-02","criadoPorId":"m",
  "criadoPorNome":"Monta","criadoEm":{"__op":"agora"}}'));
select pg_temp.nao('dia 32', 'm', pg_temp.set('stronix_pagar_recorrentes', 'R2', '{"tenantId":"g1",
  "descricao":"Internet","fornecedorId":null,"fornecedorNome":null,"categoriaId":"servicos","valorCentavos":15000,"estimado":false,
  "dia":32,"inicio":"2027-01","fim":null,"pix":null,"obs":null,"ativo":true,"geradoAte":"2027-02","criadoPorId":"m",
  "criadoPorNome":"Monta","criadoEm":{"__op":"agora"}}'));
select pg_temp.pode('fornecedor novo', 'm', pg_temp.set('stronix_fornecedores', 'FO1', '{"tenantId":"g1","nome":"CEEE",
  "documento":null,"contato":null,"pix":null,"categoriaId":"energia","ativo":true,"criadoPorId":"m","criadoEm":{"__op":"agora"}}'));
select pg_temp.nao('fornecedor sem nome', 'm', pg_temp.set('stronix_fornecedores', 'FO1', '{"tenantId":"g1","nome":null,
  "documento":null,"contato":null,"pix":null,"categoriaId":"energia","ativo":true,"criadoPorId":"m","criadoEm":{"__op":"agora"}}'));
select pg_temp.pode('pagar.categorias grava as categorias', 'm', pg_temp.set('stronix_config', 'contasPagar', '{"categorias":{}}'));
select pg_temp.nao('consultor de fábrica não grava as categorias', 'c', pg_temp.set('stronix_config', 'contasPagar', '{"categorias":{}}'));

-- Clube ---------------------------------------------------------------------------------
select pg_temp.pode('clube.montar cria prêmio', 'm', pg_temp.set('stronix_clube_premios', 'camiseta', '{"nome":"Camiseta",
  "pontos":500,"estoque":10,"ativo":true,"atualizadoPorId":"m","atualizadoEm":{"__op":"agora"}}'));
select pg_temp.nao('prêmio com zero pontos', 'm', pg_temp.set('stronix_clube_premios', 'camiseta', '{"nome":"Camiseta",
  "pontos":0,"atualizadoPorId":"m","atualizadoEm":{"__op":"agora"}}'));
select pg_temp.grava(pg_temp.set('stronix_clube_premios', 'garrafa', '{"nome":"Garrafa","pontos":100}'));
select pg_temp.nao('prêmio não se apaga', 'g', pg_temp.del('stronix_clube_premios', 'garrafa'));
select pg_temp.pode('clube.montar muda os pontos do Clube', 'm', pg_temp.upd('stronix_config', 'clube', '{"ganhos":{"aula":60}}'));
select pg_temp.nao('clube.montar não liga nem desliga', 'm', pg_temp.upd('stronix_config', 'clube', '{"ligada":false}'));
select pg_temp.pode('a gestora desliga o Clube', 'g', pg_temp.upd('stronix_config', 'clube', '{"ligada":false}'));

-- O que mudou nas de antes ---------------------------------------------------------------
select pg_temp.nao('quem cuida da equipe não troca o próprio nível', 'eq', pg_temp.upd('stronix_professores', 'P1', '{"nivel":"pleno"}'));
select pg_temp.pode('quem cuida da equipe troca o nível de outro', 'eq', pg_temp.upd('stronix_professores', 'P2', '{"nivel":"pleno"}'));
select pg_temp.pode('quem cuida da equipe troca a própria foto', 'eq', pg_temp.upd('stronix_professores', 'P1', '{"photoUrl":"x"}'));
select pg_temp.nao('quem cuida da equipe não apaga o próprio cadastro', 'eq', pg_temp.del('stronix_professores', 'P1'));
select pg_temp.pode('quem cuida da equipe apaga outro', 'eq', pg_temp.del('stronix_professores', 'P2'));
select pg_temp.nao('carreira.equipe não troca o próprio nível', 'ce', pg_temp.upd('stronix_professores', 'P1', '{"nivel":"pleno"}'));
select pg_temp.pode('carreira.equipe troca o nível de outro', 'ce', pg_temp.upd('stronix_professores', 'P2', '{"nivel":"pleno"}'));
select pg_temp.pode('a gestora troca qualquer nível', 'g', pg_temp.upd('stronix_professores', 'P1', '{"nivel":"pleno"}'));
select pg_temp.pode('pesquisas.montar troca o link do NPS', 'ps', pg_temp.upd('stronix_professores', 'P1', '{"npsCode":"abcdefghij"}'));
select pg_temp.nao('pesquisas.montar não troca o nome', 'ps', pg_temp.upd('stronix_professores', 'P1', '{"nome":"Outro"}'));

select pg_temp.pode('pesquisas.montar cria pesquisa', 'ps', pg_temp.set('stronix_nps_pesquisas', 'N1', '{"situacao":"rascunho"}'));
select pg_temp.nao('carreira.equipe não cria mais pesquisa', 'ce', pg_temp.set('stronix_nps_pesquisas', 'N1', '{"situacao":"rascunho"}'));

select pg_temp.nao('contrato não nasce com assinatura', 'c', pg_temp.set('stronix_contratos', 'KN',
  '{"leadId":"L1","status":"ativo","value":100,"consultantAuthUid":"c","assinatura":{"ultimoStatus":"enviado"}}'));
select pg_temp.pode('contrato sem assinatura nasce', 'c', pg_temp.set('stronix_contratos', 'KN',
  '{"leadId":"L1","status":"ativo","value":100,"consultantAuthUid":"c"}'));
select pg_temp.nao('o navegador não mexe na assinatura', 'c', pg_temp.upd('stronix_contratos', 'K1', '{"assinatura":null}'));
select pg_temp.nao('o navegador não mexe na recorrência', 'g', pg_temp.upd('stronix_contratos', 'K1', '{"recorrencia.status":"encerrada"}'));
select pg_temp.pode('o resto do contrato continua', 'c', pg_temp.upd('stronix_contratos', 'K1', '{"value":120}'));

select pg_temp.pode('comissões com a troca do quando', 'g', pg_temp.set('stronix_config', 'comissoes', '{"tenantId":"g1",
  "quando":"recebimento","quandoAntes":[{"quando":"venda","ate":"2027-01-02"}],"atualizadoPorId":"g","atualizadoEm":{"__op":"agora"}}'));
select pg_temp.nao('trocar o quando sem guardar a de antes', 'g', pg_temp.set('stronix_config', 'comissoes', '{"tenantId":"g1",
  "quando":"recebimento","atualizadoPorId":"g","atualizadoEm":{"__op":"agora"}}'));

select pg_temp.ok(not exists (select 1 from gestao.contas_pagar where academia_id = 'g1' and id = 'CN'), 'nada dos testes ficou gravado');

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

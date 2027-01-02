-- Regras de gravação das tabelas das coleções que nasceram depois de 14/12/2026, e o que
-- mudou desde então no firestore.rules das tabelas que já existiam (professores, contratos,
-- pesquisas de NPS, a configuração das comissões, do Clube e das contas a pagar).
--
-- Mesmo jeito da 20261213020000_gestao_gravacao.sql: uma função privado.regra_<tabela> por
-- tabela, chamada pela privado.pode_gravar no fim do acoes.lote, uma vez por documento.
-- "antes" é o documento antes do lote, "depois" o documento como fica. Ausente vale null.
-- As tabelas só do servidor (feed_curtidas, feed_vistas, catraca_*, pay_cartoes, notas,
-- mensagens_fila e as outras) continuam de fora: o navegador nunca grava nelas.
--
-- Mudou o firestore.rules de uma destas coleções, mude a regra aqui (numa migration nova)
-- e o supabase/gestao/teste_novas.sql.

-- ================================================================ ajudas
-- Dia (AAAA-MM-DD) e mês (AAAA-MM) em texto.
create function privado.e_dia(v jsonb) returns boolean language sql immutable set search_path = '' as $f$
  select privado.casa(v, '[0-9]{4}-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])')
$f$;
create function privado.e_mes(v jsonb) returns boolean language sql immutable set search_path = '' as $f$
  select privado.casa(v, '[0-9]{4}-(0[1-9]|1[0-2])')
$f$;

-- Texto de 1 a n letras.
create function privado.texto_de(v jsonb, n integer) returns boolean language sql immutable set search_path = '' as $f$
  select privado.e_texto(v) and privado.tam(v) between 1 and n
$f$;

-- Texto de 1 a n letras, ou nada (o textoOuNada das contas a pagar).
create function privado.texto_ou_nada(v jsonb, n integer) returns boolean language sql immutable set search_path = '' as $f$
  select privado.nulo(v) or privado.texto_de(v, n)
$f$;

-- Inteiro entre dois limites.
create function privado.int_entre(v jsonb, de numeric, ate numeric) returns boolean language sql immutable set search_path = '' as $f$
  select privado.e_int(v) and privado.n(v) between de and ate
$f$;

-- O valor está na lista (in [...]).
create function privado.um_de(v jsonb, lista text[]) returns boolean language sql immutable set search_path = '' as $f$
  select privado.e_texto(v) and (v #>> '{}') = any (lista)
$f$;

-- Toda a lista está dentro das opções (list.hasOnly).
create function privado.lista_so_de(v jsonb, opcoes jsonb) returns boolean language sql immutable set search_path = '' as $f$
  select privado.e_lista(v) and privado.contem_todos(opcoes, v)
$f$;

-- O canal do WhatsApp: sem número, os dois null; com número, o uuid e o nome.
create function privado.canal_zap_ok(d jsonb) returns boolean language sql immutable set search_path = '' as $f$
  select case when privado.nulo(d->'zapCanalId') then privado.nulo(d->'zapCanalNome')
    else privado.casa(d->'zapCanalId', '[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}')
      and privado.e_texto(d->'zapCanalNome') and privado.tam(d->'zapCanalNome') <= 60 end
$f$;

-- ================================================================ modelos de contrato
create function privado.modelo_de_contrato_ok(d jsonb) returns boolean language sql stable set search_path = '' as $f$
  select d->>'tenantId' = privado.academia_atual()
    and privado.texto_de(d->'nome', 120)
    and privado.e_lista(d->'blocos') and privado.tam(d->'blocos') <= 1500
    and privado.int_entre(d->'versao', 0, 2147483647)
    and privado.e_bool(d->'alterado') and privado.e_bool(d->'arquivado')
    and privado.um_de(d->'origem', array['branco', 'word', 'pdf', 'texto', 'copia'])
    and d->>'atualizadoEm' = privado.agora()
$f$;

create function privado.regra_contrato_modelos(op text, a jsonb, d jsonb, p_id text) returns boolean language sql stable set search_path = '' as $f$
  select privado.pode(array['cfg.contratos']) and privado.academia_ativa() and privado.tem_modulo('faltosos')
    and case op
    when 'create' then
      privado.chaves(d) <@ array['tenantId', 'nome', 'blocos', 'versao', 'alterado', 'origem', 'arquivado', 'criadoPorId', 'criadoEm', 'atualizadoPorId', 'atualizadoPorNome', 'atualizadoEm', 'publicadoEm']
      and privado.tem_chaves('contrato_modelos', d, array['tenantId', 'nome', 'blocos', 'versao', 'alterado', 'origem', 'arquivado', 'criadoPorId', 'criadoEm', 'atualizadoPorId', 'atualizadoPorNome', 'atualizadoEm', 'publicadoEm'])
      and privado.modelo_de_contrato_ok(d)
      and privado.n(d->'versao') = 0
      and privado.nulo(d->'publicadoEm')
      and d->>'criadoEm' = privado.agora()
    when 'update' then
      privado.chaves(d) <@ array['tenantId', 'nome', 'blocos', 'versao', 'alterado', 'origem', 'arquivado', 'criadoPorId', 'criadoEm', 'atualizadoPorId', 'atualizadoPorNome', 'atualizadoEm', 'publicadoEm']
      and privado.modelo_de_contrato_ok(d)
      and privado.igual(d->'criadoEm', a->'criadoEm')
      and privado.igual(d->'criadoPorId', a->'criadoPorId')
      and privado.igual(d->'origem', a->'origem')
      and ((privado.igual(d->'versao', a->'versao') and privado.igual(d->'publicadoEm', a->'publicadoEm'))
        or (privado.n(d->'versao') = privado.n(a->'versao') + 1
          and d->>'publicadoEm' = privado.agora()
          and privado.depois_de('contrato_modelo_versoes', p_id || '_' || (privado.n(d->'versao'))::bigint::text) is not null))
    when 'delete' then privado.n(a->'versao') = 0
  end
$f$;

create function privado.regra_contrato_modelo_versoes(op text, a jsonb, d jsonb, p_id text) returns boolean language sql stable set search_path = '' as $f$
  select op = 'create'
    and privado.pode(array['cfg.contratos']) and privado.academia_ativa() and privado.tem_modulo('faltosos')
    and privado.chaves(d) <@ array['tenantId', 'modeloId', 'versao', 'nome', 'blocos', 'publicadoPorId', 'publicadoPorNome', 'publicadoEm']
    and privado.tem_chaves('contrato_modelo_versoes', d, array['tenantId', 'modeloId', 'versao', 'nome', 'blocos', 'publicadoPorId', 'publicadoPorNome', 'publicadoEm'])
    and d->>'tenantId' = privado.academia_atual()
    and privado.e_texto(d->'modeloId')
    and privado.int_entre(d->'versao', 1, 2147483647)
    and p_id = (d->>'modeloId') || '_' || (privado.n(d->'versao'))::bigint::text
    and privado.texto_de(d->'nome', 120)
    and privado.e_lista(d->'blocos') and privado.tam(d->'blocos') between 1 and 1500
    and d->>'publicadoEm' = privado.agora()
    and privado.n(privado.depois_de('contrato_modelos', d->>'modeloId')->'versao') = privado.n(d->'versao')
$f$;

-- ================================================================ mensagens automáticas
create function privado.automacao_ok(d jsonb) returns boolean language sql stable set search_path = '' as $f$
  select d->>'tenantId' = privado.academia_atual()
    and privado.texto_de(d->'nome', 80)
    and privado.um_de(d->'gatilho', array['parcela_vencimento', 'parcela_recebida', 'contrato_venda', 'contrato_fim',
      'trancamento_volta', 'dias_sem_vir', 'experimental_depois', 'aniversario', 'tempo_de_casa'])
    and privado.um_de(d->'tipo', array['servico', 'relacionamento'])
    and privado.e_mapa(d->'quando') and privado.chaves(d->'quando') <@ array['referencia', 'dias', 'hora']
    and privado.um_de(d#>'{quando,referencia}', array['antes', 'no_dia', 'depois', 'fato'])
    and privado.e_lista(d#>'{quando,dias}') and privado.tam(d#>'{quando,dias}') <= 3
    and (privado.nulo(d#>'{quando,hora}') or privado.casa(d#>'{quando,hora}', '([01][0-9]|2[0-3]):[0-5][0-9]'))
    and privado.e_mapa(d->'publico') and privado.chaves(d->'publico') <@ array['soDeContrato', 'venda']
    and privado.e_lista(d->'canais') and privado.tam(d->'canais') between 1 and 3
    and privado.lista_so_de(d->'canais', '["app", "zap", "email"]')
    and privado.e_mapa(d->'textos') and privado.chaves(d->'textos') <@ array['app', 'zap', 'email', 'assunto']
    and (not (d->'textos') ? 'app' or (privado.e_texto(d#>'{textos,app}') and privado.tam(d#>'{textos,app}') <= 240))
    and (not (d->'textos') ? 'zap' or (privado.e_texto(d#>'{textos,zap}') and privado.tam(d#>'{textos,zap}') <= 1500))
    and (not (d->'textos') ? 'email' or (privado.e_texto(d#>'{textos,email}') and privado.tam(d#>'{textos,email}') <= 4000))
    and (not (d->'textos') ? 'assunto' or (privado.e_texto(d#>'{textos,assunto}') and privado.tam(d#>'{textos,assunto}') <= 120))
    and privado.e_bool(d->'ligada')
    and privado.texto_ate(d->'modeloId', 40)
    and d->>'atualizadoEm' = privado.agora()
$f$;

create function privado.regra_mensagens_automacoes(op text, a jsonb, d jsonb) returns boolean language sql stable set search_path = '' as $f$
  select privado.pode(array['mensagens.montar']) and privado.academia_ativa() and privado.tem_modulo('faltosos')
    and case op
    when 'create' then
      privado.chaves(d) <@ array['tenantId', 'nome', 'gatilho', 'tipo', 'quando', 'publico', 'canais', 'textos', 'ligada', 'modeloId', 'criadoPorId', 'criadoEm', 'atualizadoPorId', 'atualizadoPorNome', 'atualizadoEm']
      and privado.tem_chaves('mensagens_automacoes', d, array['tenantId', 'nome', 'gatilho', 'tipo', 'quando', 'publico', 'canais', 'textos', 'ligada', 'modeloId', 'criadoPorId', 'criadoEm', 'atualizadoPorId', 'atualizadoPorNome', 'atualizadoEm'])
      and privado.automacao_ok(d)
      and d->'ligada' = 'false'::jsonb
      and d->>'criadoEm' = privado.agora()
    when 'update' then
      privado.chaves(d) <@ array['tenantId', 'nome', 'gatilho', 'tipo', 'quando', 'publico', 'canais', 'textos', 'ligada', 'modeloId', 'criadoPorId', 'criadoEm', 'atualizadoPorId', 'atualizadoPorNome', 'atualizadoEm']
      and privado.automacao_ok(d)
      and privado.igual(d->'criadoEm', a->'criadoEm')
      and privado.igual(d->'criadoPorId', a->'criadoPorId')
    when 'delete' then true
  end
$f$;

-- Os Ajustes do envio (um documento só, "ajustes").
create function privado.regra_mensagens_config(op text, a jsonb, d jsonb, p_id text) returns boolean language sql stable set search_path = '' as $f$
  select op <> 'delete' and p_id = 'ajustes'
    and privado.pode(array['mensagens.montar']) and privado.academia_ativa() and privado.tem_modulo('faltosos')
    and privado.chaves(d) <@ array['tenantId', 'horaInicio', 'horaFim', 'dias', 'maxPorAluno', 'comecou', 'zapCanalId', 'zapCanalNome', 'atualizadoPorId', 'atualizadoEm']
    and privado.tem_chaves('mensagens_config', d, array['tenantId', 'horaInicio', 'horaFim', 'dias', 'maxPorAluno', 'comecou', 'atualizadoPorId', 'atualizadoEm'])
    and privado.canal_zap_ok(d)
    and d->>'tenantId' = privado.academia_atual()
    and privado.casa(d->'horaInicio', '([01][0-9]|2[0-3]):[0-5][0-9]')
    and privado.casa(d->'horaFim', '([01][0-9]|2[0-3]):[0-5][0-9]')
    and d->>'horaInicio' < d->>'horaFim'
    and privado.e_lista(d->'dias') and privado.tam(d->'dias') between 1 and 7
    and privado.lista_so_de(d->'dias', '[0, 1, 2, 3, 4, 5, 6]')
    and privado.int_entre(d->'maxPorAluno', 1, 5)
    and privado.e_bool(d->'comecou')
    and d->>'atualizadoEm' = privado.agora()
$f$;

-- As três réguas de follow-up dos leads (ids fixos).
create function privado.regua_ok(d jsonb) returns boolean language sql stable set search_path = '' as $f$
  select d->>'tenantId' = privado.academia_atual()
    and privado.texto_de(d->'nome', 80)
    and privado.e_bool(d->'ligada')
    and privado.e_mapa(d->'entrada') and privado.chaves(d->'entrada') <@ array['aula', 'visita', 'funis']
    and privado.e_bool(d#>'{entrada,aula}') and privado.e_bool(d#>'{entrada,visita}')
    and privado.e_lista(d#>'{entrada,funis}') and privado.tam(d#>'{entrada,funis}') <= 30
    and privado.e_lista(d->'etapas') and privado.tam(d->'etapas') between 1 and 8
    and privado.e_mapa(d->'paradas') and privado.chaves(d->'paradas') <@ array['pausaEquipe', 'fimSemResposta']
    and privado.e_bool(d#>'{paradas,pausaEquipe}')
    and privado.um_de(d#>'{paradas,fimSemResposta}', array['deixar', 'perda'])
    and d->>'atualizadoEm' = privado.agora()
$f$;

create function privado.regra_mensagens_reguas(op text, a jsonb, d jsonb, p_id text) returns boolean language sql stable set search_path = '' as $f$
  select privado.pode(array['mensagens.montar']) and privado.academia_ativa() and privado.tem_modulo('faltosos')
    and case op
    when 'create' then
      p_id in ('faltou', 'veio', 'cadastro')
      and privado.chaves(d) <@ array['tenantId', 'nome', 'ligada', 'entrada', 'etapas', 'paradas', 'criadoPorId', 'criadoEm', 'atualizadoPorId', 'atualizadoPorNome', 'atualizadoEm']
      and privado.tem_chaves('mensagens_reguas', d, array['tenantId', 'nome', 'ligada', 'entrada', 'etapas', 'paradas', 'criadoPorId', 'criadoEm', 'atualizadoPorId', 'atualizadoPorNome', 'atualizadoEm'])
      and privado.regua_ok(d)
      and d->'ligada' = 'false'::jsonb
      and d->>'criadoEm' = privado.agora()
    when 'update' then
      privado.chaves(d) <@ array['tenantId', 'nome', 'ligada', 'entrada', 'etapas', 'paradas', 'criadoPorId', 'criadoEm', 'atualizadoPorId', 'atualizadoPorNome', 'atualizadoEm']
      and privado.regua_ok(d)
      and privado.igual(d->'criadoEm', a->'criadoEm')
      and privado.igual(d->'criadoPorId', a->'criadoPorId')
    else false
  end
$f$;

-- A configuração das réguas (um documento só, "leads").
create function privado.regra_mensagens_reguas_config(op text, a jsonb, d jsonb, p_id text) returns boolean language sql stable set search_path = '' as $f$
  select op <> 'delete' and p_id = 'leads'
    and privado.pode(array['mensagens.montar']) and privado.academia_ativa() and privado.tem_modulo('faltosos')
    and privado.chaves(d) <@ array['tenantId', 'precos', 'passes', 'passesSemana', 'passeEsgotado', 'comecou', 'zapCanalId', 'zapCanalNome', 'atualizadoPorId', 'atualizadoEm']
    and privado.tem_chaves('mensagens_reguas_config', d, array['tenantId', 'precos', 'passes', 'passesSemana', 'passeEsgotado', 'comecou', 'zapCanalId', 'zapCanalNome', 'atualizadoPorId', 'atualizadoEm'])
    and d->>'tenantId' = privado.academia_atual()
    and privado.e_mapa(d->'precos') and privado.tam(d->'precos') <= 60
    and privado.e_mapa(d->'passes') and privado.tam(d->'passes') <= 60
    and privado.canal_zap_ok(d)
    and privado.int_entre(d->'passesSemana', 1, 100)
    and privado.um_de(d->'passeEsgotado', array['pular', 'esperar'])
    and privado.e_bool(d->'comecou')
    and d->>'atualizadoEm' = privado.agora()
$f$;

-- ================================================================ feed
create function privado.midia_ok(m jsonb) returns boolean language sql immutable set search_path = '' as $f$
  select privado.e_mapa(m)
    and privado.chaves(m) <@ array['tipo', 'fotos', 'video'] and array['tipo', 'fotos', 'video'] <@ privado.chaves(m)
    and privado.um_de(m->'tipo', array['nenhuma', 'fotos', 'video'])
    and privado.e_lista(m->'fotos') and privado.tam(m->'fotos') <= 10
    and (m->>'tipo' <> 'fotos' or privado.tam(m->'fotos') > 0)
    and (m->>'tipo' = 'fotos' or privado.tam(m->'fotos') = 0)
    and case when m->>'tipo' = 'video' then
        privado.e_mapa(m->'video') and privado.chaves(m->'video') <@ array['fonte', 'id', 'url', 'vertical']
        and privado.um_de(m#>'{video,fonte}', array['youtube', 'vimeo', 'instagram'])
        and privado.e_texto(m#>'{video,url}') and privado.tam(m#>'{video,url}') <= 300
        and privado.casa(m#>'{video,url}', 'https://(www[.])?(youtube[.]com|vimeo[.]com|instagram[.]com)/.*')
      else privado.nulo(m->'video') end
$f$;

create function privado.produto_ok(p jsonb, m jsonb) returns boolean language sql immutable set search_path = '' as $f$
  select privado.nulo(p) or (
    privado.e_mapa(p)
    and privado.chaves(p) <@ array['nome', 'precoCentavos', 'botao', 'link'] and array['nome', 'precoCentavos', 'botao', 'link'] <@ privado.chaves(p)
    and privado.texto_de(p->'nome', 80)
    and (privado.nulo(p->'precoCentavos') or privado.int_entre(p->'precoCentavos', 1, 100000000))
    and privado.um_de(p->'botao', array['whatsapp', 'link'])
    and case when p->>'botao' = 'whatsapp' then privado.nulo(p->'link')
      else privado.e_texto(p->'link') and privado.tam(p->'link') <= 500 and privado.casa(p->'link', 'https://[^ ]+') end
    and m->>'tipo' = 'fotos')
$f$;

create function privado.postagem_ok(d jsonb) returns boolean language sql stable set search_path = '' as $f$
  select d->>'tenantId' = privado.academia_atual()
    and privado.e_texto(d->'texto') and privado.tam(d->'texto') <= 2000
    and privado.midia_ok(d->'midia')
    and privado.produto_ok(d->'produto', d->'midia')
    and (privado.tam(d->'texto') > 0 or d#>>'{midia,tipo}' <> 'nenhuma')
    and privado.e_lista(d->'modalidades') and privado.tam(d->'modalidades') <= 20
    and privado.e_bool(d->'comentarios') and privado.e_bool(d->'fixada') and privado.e_bool(d->'avisar')
    and privado.instante(d->'publicarEm') < now() + interval '91 days'
$f$;

create function privado.regra_feed_postagens(op text, a jsonb, d jsonb) returns boolean language sql stable set search_path = '' as $f$
  select privado.pode(array['feed.postar']) and privado.academia_ativa() and privado.tem_modulo('faltosos')
    and case op
    when 'create' then
      privado.chaves(d) <@ array['tenantId', 'texto', 'midia', 'produto', 'modalidades', 'comentarios', 'fixada', 'avisar', 'publicarEm', 'criadoPorId', 'criadoPorNome', 'criadoEm', 'atualizadoPorId', 'atualizadoPorNome', 'atualizadoEm']
      and privado.tem_chaves('feed_postagens', d, array['tenantId', 'texto', 'midia', 'modalidades', 'comentarios', 'fixada', 'avisar', 'publicarEm', 'criadoPorId', 'criadoPorNome', 'criadoEm', 'atualizadoPorId', 'atualizadoPorNome', 'atualizadoEm'])
      and privado.postagem_ok(d)
      and privado.instante(d->'publicarEm') >= now()
      and d->>'criadoEm' = privado.agora()
      and d->>'atualizadoEm' = privado.agora()
    when 'update' then
      privado.mudou(a, d) <@ array['texto', 'midia', 'produto', 'modalidades', 'comentarios', 'fixada', 'avisar', 'publicarEm', 'atualizadoPorId', 'atualizadoPorNome', 'atualizadoEm']
      and privado.postagem_ok(d)
      and (privado.igual(d->'atualizadoEm', a->'atualizadoEm') or d->>'atualizadoEm' = privado.agora())
      and (privado.igual(d->'publicarEm', a->'publicarEm')
        or (privado.instante(a->'publicarEm') > now() and privado.instante(d->'publicarEm') >= now()))
    when 'delete' then true
  end
$f$;

-- O WhatsApp dos pedidos dos produtos (um documento só, "pedidos").
create function privado.regra_feed_config(op text, a jsonb, d jsonb, p_id text) returns boolean language sql stable set search_path = '' as $f$
  select op <> 'delete' and p_id = 'pedidos'
    and privado.pode(array['feed.postar']) and privado.academia_ativa() and privado.tem_modulo('faltosos')
    and privado.chaves(d) <@ array['tenantId', 'whatsapp', 'atualizadoPorId', 'atualizadoPorNome', 'atualizadoEm']
    and privado.tem_chaves('feed_config', d, array['tenantId', 'whatsapp', 'atualizadoPorId', 'atualizadoPorNome', 'atualizadoEm'])
    and d->>'tenantId' = privado.academia_atual()
    and privado.casa(d->'whatsapp', '[1-9][1-9][0-9]{8,9}')
    and d->>'atualizadoEm' = privado.agora()
$f$;

-- Os comentários: a academia responde, oculta e apaga o que é dela (o do aluno só o
-- servidor cria).
create function privado.regra_feed_comentarios(op text, a jsonb, d jsonb) returns boolean language sql stable set search_path = '' as $f$
  select privado.pode(array['feed.postar']) and privado.academia_ativa() and privado.tem_modulo('faltosos')
    and case op
    when 'create' then
      privado.chaves(d) <@ array['tenantId', 'postId', 'texto', 'autor', 'respondeA', 'oculto', 'criadoEm']
      and privado.tem_chaves('feed_comentarios', d, array['tenantId', 'postId', 'texto', 'autor', 'respondeA', 'oculto', 'criadoEm'])
      and d->>'tenantId' = privado.academia_atual()
      and privado.e_texto(d->'postId')
      and privado.antes_de('feed_postagens', d->>'postId') is not null
      and privado.texto_de(d->'texto', 500)
      and privado.e_mapa(d->'autor') and privado.chaves(d->'autor') <@ array['tipo', 'id', 'nome']
      and d#>>'{autor,tipo}' = 'academia'
      and (privado.nulo(d->'respondeA') or (privado.e_mapa(d->'respondeA') and privado.chaves(d->'respondeA') <@ array['id', 'nome']))
      and coalesce(d->'oculto', 'false'::jsonb) = 'false'::jsonb
      and d->>'criadoEm' = privado.agora()
    when 'update' then
      privado.mudou(a, d) <@ array['oculto', 'ocultoPorId', 'ocultoPorNome', 'ocultoEm', 'respondido']
      and privado.e_bool(d->'oculto')
      and (privado.igual(d->'respondido', a->'respondido') or d->'respondido' = 'true'::jsonb)
      and (privado.igual(d->'ocultoEm', a->'ocultoEm') or privado.nulo(d->'ocultoEm') or d->>'ocultoEm' = privado.agora())
    when 'delete' then
      a#>>'{autor,tipo}' = 'academia' or privado.antes_de('feed_postagens', a->>'postId') is null
  end
$f$;

-- ================================================================ contas a pagar
create function privado.campos_da_conta_ok(d jsonb) returns boolean language sql immutable set search_path = '' as $f$
  select privado.texto_de(d->'descricao', 80)
    and privado.texto_ou_nada(d->'fornecedorNome', 80)
    and privado.texto_ou_nada(d->'fornecedorId', 40)
    and privado.texto_de(d->'categoriaId', 40)
    and privado.int_entre(d->'valorCentavos', 1, 100000000)
    and privado.e_dia(d->'vencimento')
    and privado.e_mes(d->'competencia')
    and privado.texto_ou_nada(d->'codigoBarras', 60)
    and privado.texto_ou_nada(d->'pix', 140)
    and privado.texto_ou_nada(d->'obs', 500)
$f$;

create function privado.parcela_da_conta_ok(d jsonb) returns boolean language sql immutable set search_path = '' as $f$
  select case when privado.nulo(d->'parcela') then privado.nulo(d->'grupoId')
    else privado.e_mapa(d->'parcela')
      and privado.chaves(d->'parcela') <@ array['n', 'de'] and array['n', 'de'] <@ privado.chaves(d->'parcela')
      and privado.e_int(d#>'{parcela,n}') and privado.e_int(d#>'{parcela,de}')
      and privado.n(d#>'{parcela,n}') >= 1 and privado.n(d#>'{parcela,n}') <= privado.n(d#>'{parcela,de}')
      and privado.n(d#>'{parcela,de}') between 2 and 60
      and privado.texto_de(d->'grupoId', 40) end
$f$;

create function privado.origem_da_conta_ok(d jsonb, p_id text) returns boolean language sql immutable set search_path = '' as $f$
  select case d->>'origem'
    when 'manual' then privado.nulo(d->'recorrenciaId') and coalesce(d->'valorEstimado', 'false'::jsonb) = 'false'::jsonb
    when 'comissao' then privado.nulo(d->'recorrenciaId') and coalesce(d->'valorEstimado', 'false'::jsonb) = 'false'::jsonb
      and privado.nulo(d->'parcela')
      and p_id ~ ('^com-' || (d->>'competencia') || '-.+-[0-9]+$')
    when 'recorrencia' then privado.texto_de(d->'recorrenciaId', 40) and privado.e_bool(d->'valorEstimado')
      and privado.nulo(d->'parcela')
      and p_id = 'rec-' || (d->>'recorrenciaId') || '-' || substr(d->>'vencimento', 1, 7)
    else false end
$f$;

create function privado.pagamento_da_conta_ok(p jsonb, d jsonb) returns boolean language sql stable set search_path = '' as $f$
  select privado.e_mapa(p)
    and privado.chaves(p) <@ array['valorCentavos', 'jurosCentavos', 'descontoCentavos', 'forma', 'data', 'porId', 'porNome', 'registradoEm']
    and array['valorCentavos', 'jurosCentavos', 'descontoCentavos', 'forma', 'data', 'porId', 'porNome', 'registradoEm'] <@ privado.chaves(p)
    and privado.int_entre(p->'valorCentavos', 1, 100000000)
    and privado.e_int(p->'jurosCentavos') and privado.n(p->'jurosCentavos') >= 0
    and privado.e_int(p->'descontoCentavos') and privado.n(p->'descontoCentavos') >= 0
    and privado.n(p->'valorCentavos') = privado.n(d->'valorCentavos') + privado.n(p->'jurosCentavos') - privado.n(p->'descontoCentavos')
    and privado.um_de(p->'forma', array['Pix', 'Boleto', 'Transferência', 'Débito automático', 'Cartão', 'Dinheiro do caixa'])
    and privado.e_dia(p->'data')
    and p->>'registradoEm' = privado.agora()
$f$;

create function privado.anexo_da_conta_ok(x jsonb, p_id text) returns boolean language sql stable set search_path = '' as $f$
  select privado.e_mapa(x)
    and privado.chaves(x) <@ array['id', 'tipo', 'nome', 'path', 'contentType', 'tamanho', 'porId', 'porNome', 'em']
    and array['id', 'tipo', 'nome', 'path', 'contentType', 'tamanho', 'porId', 'porNome', 'em'] <@ privado.chaves(x)
    and privado.um_de(x->'tipo', array['boleto', 'nota', 'comprovante'])
    and privado.texto_de(x->'nome', 120)
    and privado.e_texto(x->'path')
    -- O caminho é 'tenants/<academia>/pagar/<conta>/<uuid>.<ext>'. A academia e a conta vão
    -- por igualdade de texto, para nenhum caractere delas valer como regra de busca.
    and left(x->>'path', char_length('tenants/' || privado.academia_atual() || '/pagar/' || p_id || '/'))
      = 'tenants/' || privado.academia_atual() || '/pagar/' || p_id || '/'
    and substr(x->>'path', char_length('tenants/' || privado.academia_atual() || '/pagar/' || p_id || '/') + 1)
      ~ '^[a-f0-9-]{36}[.](pdf|jpg|png)$'
    and privado.um_de(x->'contentType', array['application/pdf', 'image/jpeg', 'image/png'])
    and privado.int_entre(x->'tamanho', 1, 10485760)
    and privado.e_texto(x->'em')
$f$;

create function privado.anexos_da_conta_ok(a jsonb, d jsonb, p_id text) returns boolean language sql stable set search_path = '' as $f$
  select privado.pode(array['pagar.lancar', 'pagar.pagar'])
    and a->>'status' is distinct from 'cancelado'
    and privado.e_lista(d->'anexos') and privado.tam(d->'anexos') <= 10
    and (
      (privado.lista_cresce_um(a->'anexos', d->'anexos')
        and privado.anexo_da_conta_ok(d->'anexos'->(privado.tam(d->'anexos') - 1), p_id))
      or (privado.tam(d->'anexos') = privado.tam(coalesce(a->'anexos', '[]')) - 1
        and privado.contem_todos(coalesce(a->'anexos', '[]'), d->'anexos')))
$f$;

create function privado.conta_editada(a jsonb, d jsonb) returns boolean language sql stable set search_path = '' as $f$
  select privado.pode(array['pagar.lancar'])
    and a->>'status' = 'aberto'
    and privado.mudou(a, d) <@ array['descricao', 'fornecedorId', 'fornecedorNome', 'categoriaId', 'valorCentavos', 'vencimento', 'competencia', 'codigoBarras', 'pix', 'obs', 'valorEstimado', 'atualizadoEm', 'atualizadoPorId']
    and privado.campos_da_conta_ok(d)
    and (coalesce(d->'valorEstimado', 'false'::jsonb) = 'false'::jsonb or privado.igual(d->'valorEstimado', a->'valorEstimado'))
    and d->>'atualizadoEm' = privado.agora()
$f$;

create function privado.conta_paga(a jsonb, d jsonb) returns boolean language sql stable set search_path = '' as $f$
  select privado.pode(array['pagar.pagar'])
    and a->>'status' = 'aberto' and d->>'status' = 'pago'
    and privado.mudou(a, d) <@ array['status', 'pagamento', 'valorCentavos', 'valorEstimado']
    and case when a->'valorEstimado' = 'true'::jsonb then
        coalesce(d->'valorEstimado', 'false'::jsonb) = 'false'::jsonb
        and privado.int_entre(d->'valorCentavos', 1, 100000000)
        and privado.n(d#>'{pagamento,jurosCentavos}') = 0 and privado.n(d#>'{pagamento,descontoCentavos}') = 0
      else privado.igual(d->'valorEstimado', a->'valorEstimado') and privado.igual(d->'valorCentavos', a->'valorCentavos') end
    and privado.pagamento_da_conta_ok(d->'pagamento', d)
$f$;

create function privado.pagamento_desfeito(a jsonb, d jsonb) returns boolean language sql stable set search_path = '' as $f$
  select privado.pode(array['pagar.cancelar'])
    and a->>'status' = 'pago' and d->>'status' = 'aberto'
    and privado.mudou(a, d) <@ array['status', 'pagamento', 'estornos']
    and privado.nulo(d->'pagamento')
    and privado.lista_cresce_um(a->'estornos', d->'estornos')
    and (select privado.e_mapa(u)
          and privado.chaves(u) <@ array['motivo', 'porId', 'porNome', 'em', 'pagamento']
          and array['motivo', 'porId', 'porNome', 'em', 'pagamento'] <@ privado.chaves(u)
          and privado.texto_de(u->'motivo', 200)
          and privado.e_texto(u->'em')
          and privado.igual(u->'pagamento', a->'pagamento')
        from (select d->'estornos'->(privado.tam(d->'estornos') - 1) as u) s)
$f$;

create function privado.conta_cancelada(a jsonb, d jsonb) returns boolean language sql stable set search_path = '' as $f$
  select privado.pode(array['pagar.cancelar'])
    and a->>'status' = 'aberto' and d->>'status' = 'cancelado'
    and privado.mudou(a, d) <@ array['status', 'cancelamento']
    and privado.cancelamento_ok(d->'cancelamento', 200)
$f$;

create function privado.regra_contas_pagar(op text, a jsonb, d jsonb, p_id text) returns boolean language sql stable set search_path = '' as $f$
  select privado.academia_ativa() and privado.tem_modulo('faltosos')
    and case op
    when 'create' then
      privado.pode(array['pagar.lancar'])
      and privado.chaves(d) <@ array['tenantId', 'descricao', 'fornecedorNome', 'categoriaId', 'valorCentavos', 'vencimento', 'competencia', 'codigoBarras', 'pix', 'obs', 'fornecedorId', 'valorEstimado', 'status', 'parcela', 'grupoId', 'recorrenciaId', 'anexos', 'origem', 'criadoPorId', 'criadoPorNome', 'criadoEm']
      and privado.tem_chaves('contas_pagar', d, array['tenantId', 'descricao', 'fornecedorNome', 'categoriaId', 'valorCentavos', 'vencimento', 'competencia', 'codigoBarras', 'pix', 'obs', 'fornecedorId', 'valorEstimado', 'status', 'parcela', 'grupoId', 'recorrenciaId', 'anexos', 'origem', 'criadoPorId', 'criadoPorNome', 'criadoEm'])
      and d->>'tenantId' = privado.academia_atual()
      and privado.campos_da_conta_ok(d)
      and privado.parcela_da_conta_ok(d)
      and d->>'status' = 'aberto'
      and privado.origem_da_conta_ok(d, p_id)
      and coalesce(d->'anexos', '[]'::jsonb) = '[]'::jsonb
      and d->>'criadoEm' = privado.agora()
    when 'update' then
      case when privado.igual(d->'status', a->'status') then
        case when privado.mudou(a, d) <@ array['anexos'] then privado.anexos_da_conta_ok(a, d, p_id)
          else privado.conta_editada(a, d) end
      else privado.conta_paga(a, d) or privado.pagamento_desfeito(a, d) or privado.conta_cancelada(a, d) end
    else false
  end
$f$;

create function privado.modelo_da_recorrente_ok(d jsonb) returns boolean language sql immutable set search_path = '' as $f$
  select privado.texto_de(d->'descricao', 80)
    and (privado.nulo(d->'fornecedorId') or privado.texto_de(d->'fornecedorId', 40))
    and (privado.nulo(d->'fornecedorNome') or privado.texto_de(d->'fornecedorNome', 80))
    and privado.texto_de(d->'categoriaId', 40)
    and privado.int_entre(d->'valorCentavos', 1, 100000000)
    and privado.e_bool(d->'estimado') and privado.e_bool(d->'ativo')
    and privado.int_entre(d->'dia', 1, 31)
    and privado.e_mes(d->'inicio') and privado.e_mes(d->'geradoAte')
    and (privado.nulo(d->'fim') or (privado.e_mes(d->'fim') and d->>'fim' >= d->>'inicio'))
    and (privado.nulo(d->'pix') or privado.texto_de(d->'pix', 140))
    and (privado.nulo(d->'obs') or privado.texto_de(d->'obs', 500))
$f$;

create function privado.regra_pagar_recorrentes(op text, a jsonb, d jsonb) returns boolean language sql stable set search_path = '' as $f$
  select privado.pode(array['pagar.lancar']) and privado.academia_ativa() and privado.tem_modulo('faltosos')
    and case op
    when 'create' then
      privado.chaves(d) <@ array['tenantId', 'descricao', 'fornecedorId', 'fornecedorNome', 'categoriaId', 'valorCentavos', 'estimado', 'dia', 'inicio', 'fim', 'pix', 'obs', 'ativo', 'geradoAte', 'criadoPorId', 'criadoPorNome', 'criadoEm']
      and privado.tem_chaves('pagar_recorrentes', d, array['tenantId', 'descricao', 'fornecedorId', 'fornecedorNome', 'categoriaId', 'valorCentavos', 'estimado', 'dia', 'inicio', 'fim', 'pix', 'obs', 'ativo', 'geradoAte', 'criadoPorId', 'criadoPorNome', 'criadoEm'])
      and d->>'tenantId' = privado.academia_atual()
      and privado.modelo_da_recorrente_ok(d)
      and d->>'criadoEm' = privado.agora()
    when 'update' then
      privado.mudou(a, d) <@ array['descricao', 'fornecedorId', 'fornecedorNome', 'categoriaId', 'valorCentavos', 'estimado', 'dia', 'fim', 'pix', 'obs', 'ativo', 'geradoAte', 'atualizadoEm', 'atualizadoPorId']
      and privado.modelo_da_recorrente_ok(d)
      and d->>'atualizadoEm' = privado.agora()
    else false
  end
$f$;

create function privado.fornecedor_ok(d jsonb) returns boolean language sql immutable set search_path = '' as $f$
  select not privado.nulo(d->'nome') and privado.texto_ou_nada(d->'nome', 80)
    and privado.texto_ou_nada(d->'documento', 20)
    and privado.texto_ou_nada(d->'contato', 80)
    and privado.texto_ou_nada(d->'pix', 140)
    and privado.texto_ou_nada(d->'categoriaId', 40)
    and privado.e_bool(d->'ativo')
$f$;

create function privado.regra_fornecedores(op text, a jsonb, d jsonb) returns boolean language sql stable set search_path = '' as $f$
  select privado.pode(array['pagar.lancar']) and privado.academia_ativa() and privado.tem_modulo('faltosos')
    and case op
    when 'create' then
      privado.chaves(d) <@ array['tenantId', 'nome', 'documento', 'contato', 'pix', 'categoriaId', 'ativo', 'criadoPorId', 'criadoEm']
      and privado.tem_chaves('fornecedores', d, array['tenantId', 'nome', 'documento', 'contato', 'pix', 'categoriaId', 'ativo', 'criadoPorId', 'criadoEm'])
      and d->>'tenantId' = privado.academia_atual()
      and privado.fornecedor_ok(d)
      and d->>'criadoEm' = privado.agora()
    when 'update' then
      privado.mudou(a, d) <@ array['nome', 'documento', 'contato', 'pix', 'categoriaId', 'ativo', 'atualizadoEm', 'atualizadoPorId']
      and privado.fornecedor_ok(d)
      and d->>'atualizadoEm' = privado.agora()
    else false
  end
$f$;

-- ================================================================ clube
create function privado.regra_clube_premios(op text, a jsonb, d jsonb) returns boolean language sql stable set search_path = '' as $f$
  select op <> 'delete'
    and privado.pode(array['clube.montar']) and privado.academia_ativa() and privado.tem_modulo('faltosos')
    and privado.chaves(d) <@ array['nome', 'sub', 'pontos', 'estoque', 'desenho', 'retirar', 'ativo', 'excluido', 'atualizadoPorId', 'atualizadoEm']
    and privado.texto_de(coalesce(d->'nome', '"x"'), 40)
    and privado.e_texto(coalesce(d->'sub', '""')) and privado.tam(coalesce(d->'sub', '""')) <= 60
    and privado.e_texto(coalesce(d->'retirar', '""')) and privado.tam(coalesce(d->'retirar', '""')) <= 120
    and privado.e_texto(coalesce(d->'desenho', '""')) and privado.tam(coalesce(d->'desenho', '""')) <= 20
    and privado.int_entre(coalesce(d->'pontos', '1'), 1, 100000)
    and (privado.nulo(d->'estoque') or privado.int_entre(d->'estoque', 0, 9999))
    and privado.e_bool(coalesce(d->'ativo', 'true'))
    and privado.e_bool(coalesce(d->'excluido', 'false'))
    and d->>'atualizadoEm' = privado.agora()
$f$;

-- ================================================================ o que mudou nas de antes
-- Professores: quem dá aula não troca a própria trilha nem o próprio nível, e quem cuida
-- das pesquisas só troca o link do NPS. Agora recebe o id (é o professorId da pessoa).
drop function privado.regra_professores(text, jsonb, jsonb);

create function privado.professor_de_outro(p_id text) returns boolean language sql stable set search_path = '' as $f$
  select privado.gestor() or (privado.eu()).professor_id is distinct from p_id
$f$;

create function privado.carreira_mantida(a jsonb, d jsonb) returns boolean language sql immutable set search_path = '' as $f$
  select privado.igual(d->'trilhaId', a->'trilhaId')
    and privado.igual(d->'nivel', a->'nivel')
    and privado.igual(d->'nivelDesde', a->'nivelDesde')
$f$;

create function privado.regra_professores(op text, a jsonb, d jsonb, p_id text) returns boolean language sql stable set search_path = '' as $f$
  select privado.academia_ativa() and case op
    when 'create' then privado.pode(array['cfg.equipe'])
    when 'update' then
      (privado.pode(array['cfg.equipe']) and (privado.professor_de_outro(p_id) or privado.carreira_mantida(a, d)))
      or (privado.pode(array['carreira.equipe']) and (privado.professor_de_outro(p_id) or privado.carreira_mantida(a, d))
        and privado.mudou(a, d) <@ array['trilhaId', 'nivel', 'nivelDesde', 'photoUrl', 'photoPath', 'photoUpdatedAt', 'npsCode', 'npsCodeEm'])
      or (privado.pode(array['pesquisas.montar']) and privado.mudou(a, d) <@ array['npsCode', 'npsCodeEm'])
    when 'delete' then privado.pode(array['cfg.equipe']) and privado.professor_de_outro(p_id)
  end
$f$;

-- Configurações: as categorias das contas a pagar; o Clube (quem cuida muda os pontos,
-- o Pix e os prazos, mas ligar e desligar é só do gestor); e a regra de comissão de cada
-- venda seguir a escolha do dia dela (quandoAntes).
create or replace function privado.pode_config(p_id text) returns boolean language sql stable set search_path = '' as $f$
  select privado.gestor()
    or (p_id = 'general' and privado.pode(array['cfg.contratos', 'cfg.crm', 'cfg.diaadia']))
    or (p_id = 'metas' and privado.pode(array['cfg.metas']))
    or (p_id = 'financeiro' and privado.pode(array['cfg.contratos']))
    or (p_id = 'contasPagar' and privado.pode(array['pagar.categorias']))
    or (p_id = 'carreira' and privado.pode(array['carreira.equipe']))
    or (p_id = 'faltosos' and privado.pode(array['cfg.diaadia', 'faltosos.importar']))
$f$;

create or replace function privado.regra_configuracoes(op text, a jsonb, d jsonb, p_id text) returns boolean language sql stable set search_path = '' as $f$
  select privado.academia_ativa() and case when p_id <> 'comissoes' then
      privado.pode_config(p_id)
      or (p_id = 'clube' and a is not null and d is not null and privado.pode(array['clube.montar'])
        and not (privado.mudou(a, d) && array['ligada', 'desde', 'desligadaEm']))
    else op <> 'delete'
      and privado.pode(array['cfg.metas']) and privado.tem_modulo('faltosos')
      and privado.chaves(d) <@ array['tenantId', 'quando', 'canceladaDepois', 'niveisMeta', 'migrado', 'quandoAntes', 'atualizadoPorId', 'atualizadoEm']
      and d->>'tenantId' = privado.academia_atual()
      and coalesce(d->>'quando', 'venda') in ('venda', 'recebimento')
      and privado.e_lista(coalesce(d->'quandoAntes', '[]'::jsonb))
      and privado.tam(coalesce(d->'quandoAntes', '[]'::jsonb)) <= 60
      and (coalesce(d->>'quando', 'venda') = case when a is null then 'venda' else coalesce(a->>'quando', 'venda') end
        or coalesce(d->'quandoAntes', '[]'::jsonb) <> case when a is null then '[]'::jsonb else coalesce(a->'quandoAntes', '[]'::jsonb) end)
      and coalesce(d->>'canceladaDepois', 'descontar') in ('descontar', 'manter')
      and coalesce(d->>'niveisMeta', 'alto') in ('alto', 'soma')
      and (privado.nulo(d->'migrado') or privado.e_bool(d->'migrado'))
      and d->>'atualizadoEm' = privado.agora()
    end
$f$;

-- Contratos: a assinatura e a recorrência só o servidor grava.
create or replace function privado.regra_contratos(op text, a jsonb, d jsonb) returns boolean language sql stable set search_path = '' as $f$
  select privado.academia_ativa() and not privado.professor_de_fabrica() and case op
    when 'create' then privado.pode_padrao(array['contrato.editar'])
      and not d ? 'assinatura' and not d ? 'recorrencia'
    when 'update' then privado.pode_padrao(array['contrato.editar', 'contrato.corrigir', 'contrato.trancar', 'contrato.cancelar'])
      and (privado.igual(d->'consultantAuthUid', a->'consultantAuthUid') or privado.pode(array['contrato.responsavel']))
      and privado.igual(d->'assinatura', a->'assinatura')
      and privado.igual(d->'recorrencia', a->'recorrencia')
      and privado.igual(d->'recorrenciaRegra', a->'recorrenciaRegra')
    else false
  end
$f$;

-- Pesquisas de NPS: montam-nas quem tem pesquisas.montar (antes, carreira.equipe).
create or replace function privado.regra_nps_pesquisas(op text, a jsonb, d jsonb) returns boolean language sql stable set search_path = '' as $f$
  select privado.pode(array['pesquisas.montar']) and privado.academia_ativa() and privado.tem_modulo('faltosos') and case op
    when 'create' then d->>'situacao' = 'rascunho'
    when 'update' then a->>'situacao' = 'rascunho'
      or (d->>'situacao' = 'encerrada'
        and privado.igual(d->'perguntas', a->'perguntas')
        and privado.igual(d->'turmas', a->'turmas')
        and privado.igual(d->'inicio', a->'inicio')
        and privado.igual(d->'fim', a->'fim')
        and privado.igual(d->'ciclo', a->'ciclo'))
    when 'delete' then a->>'situacao' = 'rascunho'
  end
$f$;

-- ================================================================ a entrada
create or replace function privado.pode_gravar(p_tabela text, p_academia text, p_pai_id text, p_id text,
  p_antes jsonb, p_depois jsonb)
returns boolean language plpgsql stable set search_path = '' as $f$
declare
  op text := case when p_antes is null then 'create' when p_depois is null then 'delete' else 'update' end;
begin
  if p_antes is null and p_depois is null then return true; end if;  -- nada mudou
  if privado.uid() is null or not privado.na_academia() or p_academia is distinct from privado.academia_atual() then
    return false;
  end if;
  return coalesce(case p_tabela
    when 'leads' then privado.regra_leads(op, p_antes, p_depois)
    when 'interacoes' then privado.regra_interacoes(op, p_antes, p_depois)
    when 'usuarios' then privado.regra_usuarios(op, p_antes, p_depois, p_id)
    when 'origens' then privado.pode(array['cfg.crm']) and privado.academia_ativa()
    when 'etapas' then privado.pode(array['cfg.crm']) and privado.academia_ativa()
    when 'etiquetas' then privado.pode(array['cfg.crm']) and privado.academia_ativa()
    when 'motivos_perda' then privado.pode(array['cfg.crm']) and privado.academia_ativa()
    when 'dores' then privado.pode(array['cfg.crm']) and privado.academia_ativa()
    when 'funis' then privado.pode(array['cfg.crm']) and privado.academia_ativa()
    when 'modalidades' then privado.pode(array['cfg.contratos', 'cfg.diaadia']) and privado.academia_ativa()
    when 'unidades' then privado.pode(array['cfg.contratos', 'cfg.diaadia']) and privado.academia_ativa()
    when 'planos' then privado.pode(array['cfg.contratos']) and privado.academia_ativa()
    when 'rotina_modelos' then privado.pode(array['rotinas.montar']) and privado.academia_ativa()
    when 'professores' then privado.regra_professores(op, p_antes, p_depois, p_id)
    when 'equipe' then privado.regra_equipe(op, p_antes, p_depois)
    when 'agenda_grades' then privado.regra_agenda_grades(op, p_antes, p_depois)
    when 'agenda_fixos' then privado.regra_agenda_fixos(op, p_antes, p_depois)
    when 'agenda_aulas' then privado.regra_agenda_aulas(op, p_antes, p_depois)
    when 'registro' then privado.regra_registro(op, p_antes, p_depois)
    when 'metas' then privado.regra_metas(op, p_antes, p_depois, p_id)
    when 'comissao_regras' then privado.regra_comissao_regras(op, p_antes, p_depois)
    when 'comissao_fechamentos' then privado.regra_comissao_fechamentos(op, p_antes, p_depois, p_id)
    when 'comissao_fechamento_pessoas' then privado.regra_comissao_fechamento_pessoas(op, p_antes, p_depois, p_id, p_pai_id)
    when 'configuracoes' then privado.regra_configuracoes(op, p_antes, p_depois, p_id)
    when 'meta_dias_batidos' then privado.regra_meta_dias_batidos(op, p_antes, p_depois, p_id)
    when 'contratos' then privado.regra_contratos(op, p_antes, p_depois)
    when 'titulos' then privado.regra_titulos(op, p_antes, p_depois, p_id)
    when 'comprovantes' then privado.regra_comprovantes(op, p_antes, p_depois)
    when 'agendamentos' then privado.regra_agendamentos(op, p_antes, p_depois)
    when 'exp_vagas' then privado.regra_exp_vagas(op, p_antes, p_depois, p_id)
    when 'faltosos' then privado.regra_faltosos(op, p_antes, p_depois)
    when 'importacoes_nextfit' then privado.regra_importacao(op)
    when 'nextfit_alunos' then privado.regra_importacao(op)
    when 'presencas_mes' then privado.regra_importacao(op)
    when 'freepass' then privado.regra_freepass(op, p_antes, p_depois)
    when 'nps_pesquisas' then privado.regra_nps_pesquisas(op, p_antes, p_depois)
    when 'rotina_versoes' then privado.regra_rotina_versoes(op, p_antes, p_depois, p_id)
    when 'rotina_marcas' then privado.regra_rotina_marcas(op, p_antes, p_depois, p_id)
    -- As que nasceram depois de 14/12/2026.
    when 'contrato_modelos' then privado.regra_contrato_modelos(op, p_antes, p_depois, p_id)
    when 'contrato_modelo_versoes' then privado.regra_contrato_modelo_versoes(op, p_antes, p_depois, p_id)
    when 'mensagens_automacoes' then privado.regra_mensagens_automacoes(op, p_antes, p_depois)
    when 'mensagens_config' then privado.regra_mensagens_config(op, p_antes, p_depois, p_id)
    when 'mensagens_reguas' then privado.regra_mensagens_reguas(op, p_antes, p_depois, p_id)
    when 'mensagens_reguas_config' then privado.regra_mensagens_reguas_config(op, p_antes, p_depois, p_id)
    when 'feed_postagens' then privado.regra_feed_postagens(op, p_antes, p_depois)
    when 'feed_config' then privado.regra_feed_config(op, p_antes, p_depois, p_id)
    when 'feed_comentarios' then privado.regra_feed_comentarios(op, p_antes, p_depois)
    when 'contas_pagar' then privado.regra_contas_pagar(op, p_antes, p_depois, p_id)
    when 'pagar_recorrentes' then privado.regra_pagar_recorrentes(op, p_antes, p_depois)
    when 'fornecedores' then privado.regra_fornecedores(op, p_antes, p_depois)
    when 'clube_premios' then privado.regra_clube_premios(op, p_antes, p_depois)
    -- academias (tenants), perfis, catraca_vinculos, assinaturas, notas, mensagens_fila,
    -- mensagens_saidas, feed_curtidas, feed_vistas, clube_resgates, clube_pix e o resto:
    -- só o servidor grava.
    else false
  end, false);
end $f$;

-- Tudo isso roda dentro do acoes.lote (que roda como dono). O navegador não chama direto.
do $$
declare f record;
begin
  for f in
    select p.oid::regprocedure as assinatura from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'privado' and (p.proname like 'regra\_%' or p.proname in ('pode_config', 'pode_gravar',
       'e_dia', 'e_mes', 'texto_de', 'texto_ou_nada', 'int_entre', 'um_de', 'lista_so_de', 'canal_zap_ok',
       'modelo_de_contrato_ok', 'automacao_ok', 'regua_ok', 'midia_ok', 'produto_ok', 'postagem_ok',
       'campos_da_conta_ok', 'parcela_da_conta_ok', 'origem_da_conta_ok', 'pagamento_da_conta_ok',
       'anexo_da_conta_ok', 'anexos_da_conta_ok', 'conta_editada', 'conta_paga', 'pagamento_desfeito',
       'conta_cancelada', 'modelo_da_recorrente_ok', 'fornecedor_ok', 'professor_de_outro', 'carreira_mantida'))
  loop
    execute format('revoke all on function %s from public, anon, authenticated', f.assinatura);
  end loop;
end $$;

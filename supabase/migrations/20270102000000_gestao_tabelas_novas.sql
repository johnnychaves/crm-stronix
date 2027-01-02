-- GERADO por scripts/gerar-tabelas-gestao.js a partir de TABELAS_NOVAS em
-- supabase/gestao/tabelas.js. Não edite à mão: mude a lista e gere de novo.
--
-- Etapa 4 da divisão (https://claude.ai/artifact/1LgyLPWsJGMCXkFoqRwRih): as
-- tabelas das coleções que nasceram depois de 14/12/2026 (contrato para assinar,
-- nota fiscal, mensagens e réguas, Feed, Contas a pagar, STRONIX Pay, programa
-- da catraca, Comunidade e Clube). As do app o espelho preenche e confere; a
-- mensagens_emails (do topo) é só do servidor. Quem lê cada uma está na
-- 20270102010000_gestao_regras_novas; quem grava, na 20270102020000.

insert into espelho.gestao_tabelas (ordem, tabela, colecao, global, pai, chave_pai, comentario, indices, somas, espelho) values
  (201, 'contrato_modelos', 'stronix_contrato_modelos', false, null, null, 'Modelos de contrato para assinar (rascunho e número da última versão).', '[]', '[]', true),
  (202, 'contrato_modelo_versoes', 'stronix_contrato_modelo_versoes', false, null, null, 'Versões publicadas dos modelos de contrato (id é modelo_versao; ninguém muda).', '[["modelo_id"]]', '[]', true),
  (203, 'assinaturas', 'stronix_assinaturas', false, null, null, 'Contratos enviados para assinar (o id é o segredo do link). Só o servidor grava.', '[["lead_id"],["contrato_id"]]', '[]', true),
  (204, 'notas', 'stronix_notas', false, null, null, 'Notas fiscais de serviço (id é comprovante_parte). Só o servidor grava.', '[["comprovante_id"],["contrato_id"],["status","emitir_em"],["dono_auth_uid","emitir_em"]]', '[]', true),
  (205, 'notas_estado', 'stronix_notas_estado', false, null, null, 'Marcadores da tarefa da nota fiscal (estado, ceps, inscricao).', '[]', '[]', true),
  (206, 'mensagens_automacoes', 'stronix_mensagens_automacoes', false, null, null, 'Automações de mensagens aos alunos.', '[]', '[]', true),
  (207, 'mensagens_config', 'stronix_mensagens_config', false, null, null, 'Ajustes das mensagens (id ajustes) e o estado do servidor (id estado).', '[]', '[]', true),
  (208, 'mensagens_fila', 'stronix_mensagens_fila', false, null, null, 'A fila das mensagens automáticas (um item por aluno, fato e canal). Só o servidor grava.', '[["dia"],["lead_id"],["status"]]', '[]', true),
  (209, 'mensagens_saidas', 'stronix_mensagens_saidas', false, null, null, 'Quem pediu para não receber mensagens de relacionamento, por canal. Só o servidor grava.', '[]', '[]', true),
  (210, 'mensagens_reguas', 'stronix_mensagens_reguas', false, null, null, 'Réguas de follow-up dos leads (ids faltou, veio e cadastro).', '[]', '[]', true),
  (211, 'mensagens_reguas_config', 'stronix_mensagens_reguas_config', false, null, null, 'Preços, passes e o WhatsApp das réguas (id leads).', '[]', '[]', true),
  (212, 'mensagens_reguas_leads', 'stronix_mensagens_reguas_leads', false, null, null, 'Onde cada lead está na régua (id é o lead).', '[["regua_id"]]', '[]', true),
  (213, 'mensagens_emails', 'mensagens_emails', true, null, null, 'E-mails das mensagens enviados no dia, somando as academias (id é o dia).', '[]', '[]', false),
  (214, 'feed_postagens', 'stronix_feed_postagens', false, null, null, 'Postagens do Feed da academia no app do aluno.', '[["publicar_em"]]', '[]', true),
  (215, 'feed_comentarios', 'stronix_feed_comentarios', false, null, null, 'Comentários do Feed (lista plana com a postagem).', '[["post_id"],["criado_em"]]', '[]', true),
  (216, 'feed_curtidas', 'stronix_feed_curtidas', false, null, null, 'Curtidas do Feed (id é postagem_aluno).', '[["post_id"]]', '[]', true),
  (217, 'feed_vistas', 'stronix_feed_vistas', false, null, null, 'Quem viu cada postagem do Feed (id é postagem_aluno).', '[["post_id"]]', '[]', true),
  (218, 'feed_config', 'stronix_feed_config', false, null, null, 'O WhatsApp dos pedidos do Feed (id pedidos).', '[]', '[]', true),
  (219, 'contas_pagar', 'stronix_contas_pagar', false, null, null, 'Contas a pagar da academia. Valores em centavos.', '[["vencimento"],["competencia"],["status"],["recorrencia_id"],["grupo_id"]]', '[]', true),
  (220, 'pagar_recorrentes', 'stronix_pagar_recorrentes', false, null, null, 'As contas de todo mês (modelos que geram as contas a pagar).', '[]', '[]', true),
  (221, 'fornecedores', 'stronix_fornecedores', false, null, null, 'Fornecedores das contas a pagar.', '[]', '[]', true),
  (222, 'pay_cartoes', 'stronix_pay_cartoes', false, null, null, 'Cadastro do cartão do plano com recorrência (link, aceite e códigos da Stripe).', '[["contrato_id"]]', '[]', true),
  (223, 'catraca_aparelhos', 'stronix_catraca_aparelhos', false, null, null, 'Computadores com o STRONIX Catraca (a chave só como hash).', '[]', '[]', true),
  (224, 'catraca_liberacoes', 'stronix_catraca_liberacoes', false, null, null, 'Liberações à mão da catraca pela recepção.', '[["lead_id"],["em"]]', '[]', true),
  (225, 'comunidade_estado', 'stronix_comunidade_estado', false, null, null, 'O que a Comunidade guarda para não reler (meses, semana, retrato).', '[]', '[]', true),
  (226, 'clube_premios', 'stronix_clube_premios', false, null, null, 'Prêmios do Clube de recompensas (o do mesmo id vence o pronto do código).', '[]', '[]', true),
  (227, 'clube_pontos', 'stronix_clube_pontos', false, null, null, 'Entradas de pontos do Clube.', '[["lead_id"]]', '[]', true),
  (228, 'clube_pix', 'stronix_clube_pix', false, null, null, 'Pix do Clube por amigo que fechou plano (id é o amigo). Só o servidor grava.', '[["lead_id"],["status"]]', '[]', true),
  (229, 'clube_resgates', 'stronix_clube_resgates', false, null, null, 'Trocas de pontos por prêmios (o código vale 30 dias). Só o servidor grava.', '[["lead_id"],["status"]]', '[]', true),
  (230, 'clube_estado', 'stronix_clube_estado', false, null, null, 'Marcadores da tarefa da manhã do Clube.', '[]', '[]', true);

insert into espelho.gestao_colunas (tabela, ordem, coluna, campo, tipo) values
  ('contrato_modelos', 1, 'nome', 'nome', 't'),
  ('contrato_modelos', 2, 'blocos', 'blocos', 'json'),
  ('contrato_modelos', 3, 'versao', 'versao', 'int'),
  ('contrato_modelos', 4, 'alterado', 'alterado', 'bool'),
  ('contrato_modelos', 5, 'origem', 'origem', 't'),
  ('contrato_modelos', 6, 'arquivado', 'arquivado', 'bool'),
  ('contrato_modelos', 7, 'criado_por_id', 'criadoPorId', 't'),
  ('contrato_modelos', 8, 'criado_em', 'criadoEm', 'ts'),
  ('contrato_modelos', 9, 'atualizado_por_id', 'atualizadoPorId', 't'),
  ('contrato_modelos', 10, 'atualizado_por_nome', 'atualizadoPorNome', 't'),
  ('contrato_modelos', 11, 'atualizado_em', 'atualizadoEm', 'ts'),
  ('contrato_modelos', 12, 'publicado_em', 'publicadoEm', 'ts'),
  ('contrato_modelo_versoes', 1, 'modelo_id', 'modeloId', 't'),
  ('contrato_modelo_versoes', 2, 'versao', 'versao', 'int'),
  ('contrato_modelo_versoes', 3, 'nome', 'nome', 't'),
  ('contrato_modelo_versoes', 4, 'blocos', 'blocos', 'json'),
  ('contrato_modelo_versoes', 5, 'publicado_por_id', 'publicadoPorId', 't'),
  ('contrato_modelo_versoes', 6, 'publicado_por_nome', 'publicadoPorNome', 't'),
  ('contrato_modelo_versoes', 7, 'publicado_em', 'publicadoEm', 'ts'),
  ('assinaturas', 1, 'lead_id', 'leadId', 't'),
  ('assinaturas', 2, 'contrato_id', 'contratoId', 't'),
  ('assinaturas', 3, 'modelo_id', 'modeloId', 't'),
  ('assinaturas', 4, 'versao', 'versao', 'int'),
  ('assinaturas', 5, 'status', 'status', 't'),
  ('assinaturas', 6, 'codigo', 'codigo', 't'),
  ('assinaturas', 7, 'enviado_em', 'enviadoEm', 'ts'),
  ('assinaturas', 8, 'expira_em', 'expiraEm', 'ts'),
  ('assinaturas', 9, 'aberto_em', 'abertoEm', 'ts'),
  ('assinaturas', 10, 'bloquear', 'bloquear', 'bool'),
  ('assinaturas', 11, 'bloqueia_em', 'bloqueiaEm', 'ts'),
  ('assinaturas', 12, 'assinatura', 'assinatura', 'json'),
  ('notas', 1, 'comprovante_id', 'comprovanteId', 't'),
  ('notas', 2, 'parte', 'parte', 'int'),
  ('notas', 3, 'partes', 'partes', 'int'),
  ('notas', 4, 'lead_id', 'leadId', 't'),
  ('notas', 5, 'contrato_id', 'contratoId', 't'),
  ('notas', 6, 'titulo_ids', 'tituloIds', 'txt[]'),
  ('notas', 7, 'status', 'status', 't'),
  ('notas', 8, 'emitir_em', 'emitirEm', 'dia'),
  ('notas', 9, 'valor_centavos', 'valorCentavos', 'cent'),
  ('notas', 10, 'forma', 'forma', 't'),
  ('notas', 11, 'dono_auth_uid', 'donoAuthUid', 't'),
  ('notas', 12, 'tentativas', 'tentativas', 'int'),
  ('notas', 13, 'emissor', 'emissor', 'json'),
  ('notas', 14, 'erro', 'erro', 'json'),
  ('notas', 15, 'cancelamento', 'cancelamento', 'json'),
  ('notas', 16, 'criado_em', 'criadoEm', 'ts'),
  ('notas', 17, 'atualizado_em', 'atualizadoEm', 'ts'),
  ('notas_estado', 1, 'criados_ate', 'criadosAte', 'ts'),
  ('notas_estado', 2, 'desfeitos_ate', 'desfeitosAte', 'ts'),
  ('mensagens_automacoes', 1, 'nome', 'nome', 't'),
  ('mensagens_automacoes', 2, 'gatilho', 'gatilho', 't'),
  ('mensagens_automacoes', 3, 'tipo', 'tipo', 't'),
  ('mensagens_automacoes', 4, 'quando', 'quando', 'json'),
  ('mensagens_automacoes', 5, 'publico', 'publico', 'json'),
  ('mensagens_automacoes', 6, 'canais', 'canais', 'txt[]'),
  ('mensagens_automacoes', 7, 'textos', 'textos', 'json'),
  ('mensagens_automacoes', 8, 'ligada', 'ligada', 'bool'),
  ('mensagens_automacoes', 9, 'modelo_id', 'modeloId', 't'),
  ('mensagens_automacoes', 10, 'criado_por_id', 'criadoPorId', 't'),
  ('mensagens_automacoes', 11, 'criado_em', 'criadoEm', 'ts'),
  ('mensagens_automacoes', 12, 'atualizado_por_id', 'atualizadoPorId', 't'),
  ('mensagens_automacoes', 13, 'atualizado_por_nome', 'atualizadoPorNome', 't'),
  ('mensagens_automacoes', 14, 'atualizado_em', 'atualizadoEm', 'ts'),
  ('mensagens_config', 1, 'hora_inicio', 'horaInicio', 't'),
  ('mensagens_config', 2, 'hora_fim', 'horaFim', 't'),
  ('mensagens_config', 3, 'dias', 'dias', 'json'),
  ('mensagens_config', 4, 'max_por_aluno', 'maxPorAluno', 'int'),
  ('mensagens_config', 5, 'comecou', 'comecou', 'bool'),
  ('mensagens_config', 6, 'zap_canal_id', 'zapCanalId', 't'),
  ('mensagens_config', 7, 'zap_canal_nome', 'zapCanalNome', 't'),
  ('mensagens_config', 8, 'atualizado_por_id', 'atualizadoPorId', 't'),
  ('mensagens_config', 9, 'atualizado_em', 'atualizadoEm', 'ts'),
  ('mensagens_fila', 1, 'dia', 'dia', 'dia'),
  ('mensagens_fila', 2, 'lead_id', 'leadId', 't'),
  ('mensagens_fila', 3, 'automacao_id', 'automacaoId', 't'),
  ('mensagens_fila', 4, 'gatilho', 'gatilho', 't'),
  ('mensagens_fila', 5, 'tipo', 'tipo', 't'),
  ('mensagens_fila', 6, 'canal', 'canal', 't'),
  ('mensagens_fila', 7, 'status', 'status', 't'),
  ('mensagens_fila', 8, 'motivo', 'motivo', 't'),
  ('mensagens_fila', 9, 'texto', 'texto', 't'),
  ('mensagens_fila', 10, 'enviada_em', 'enviadaEm', 'ts'),
  ('mensagens_fila', 11, 'criado_em', 'criadoEm', 'ts'),
  ('mensagens_fila', 12, 'atualizado_em', 'atualizadoEm', 'ts'),
  ('mensagens_saidas', 1, 'lead_id', 'leadId', 't'),
  ('mensagens_saidas', 2, 'zap', 'zap', 'ts'),
  ('mensagens_saidas', 3, 'email', 'email', 'ts'),
  ('mensagens_saidas', 4, 'app', 'app', 'ts'),
  ('mensagens_saidas', 5, 'atualizado_em', 'atualizadoEm', 'ts'),
  ('mensagens_reguas', 1, 'nome', 'nome', 't'),
  ('mensagens_reguas', 2, 'ligada', 'ligada', 'bool'),
  ('mensagens_reguas', 3, 'entrada', 'entrada', 'json'),
  ('mensagens_reguas', 4, 'etapas', 'etapas', 'json'),
  ('mensagens_reguas', 5, 'paradas', 'paradas', 'json'),
  ('mensagens_reguas', 6, 'criado_por_id', 'criadoPorId', 't'),
  ('mensagens_reguas', 7, 'criado_em', 'criadoEm', 'ts'),
  ('mensagens_reguas', 8, 'atualizado_por_id', 'atualizadoPorId', 't'),
  ('mensagens_reguas', 9, 'atualizado_por_nome', 'atualizadoPorNome', 't'),
  ('mensagens_reguas', 10, 'atualizado_em', 'atualizadoEm', 'ts'),
  ('mensagens_reguas_config', 1, 'precos', 'precos', 'json'),
  ('mensagens_reguas_config', 2, 'passes', 'passes', 'json'),
  ('mensagens_reguas_config', 3, 'passes_semana', 'passesSemana', 'int'),
  ('mensagens_reguas_config', 4, 'passe_esgotado', 'passeEsgotado', 't'),
  ('mensagens_reguas_config', 5, 'comecou', 'comecou', 'bool'),
  ('mensagens_reguas_config', 6, 'zap_canal_id', 'zapCanalId', 't'),
  ('mensagens_reguas_config', 7, 'zap_canal_nome', 'zapCanalNome', 't'),
  ('mensagens_reguas_config', 8, 'atualizado_por_id', 'atualizadoPorId', 't'),
  ('mensagens_reguas_config', 9, 'atualizado_em', 'atualizadoEm', 'ts'),
  ('mensagens_reguas_leads', 1, 'lead_id', 'leadId', 't'),
  ('mensagens_reguas_leads', 2, 'regua_id', 'reguaId', 't'),
  ('mensagens_reguas_leads', 3, 'rodada', 'rodada', 't'),
  ('mensagens_reguas_leads', 4, 'status', 'status', 't'),
  ('mensagens_reguas_leads', 5, 'motivo', 'motivo', 't'),
  ('mensagens_reguas_leads', 6, 'feitas', 'feitas', 'json'),
  ('mensagens_reguas_leads', 7, 'passe', 'passe', 'json'),
  ('mensagens_reguas_leads', 8, 'anteriores', 'anteriores', 'json'),
  ('mensagens_reguas_leads', 9, 'atualizado_em', 'atualizadoEm', 'ts'),
  ('mensagens_emails', 1, 'enviados', 'enviados', 'int'),
  ('feed_postagens', 1, 'texto', 'texto', 't'),
  ('feed_postagens', 2, 'midia', 'midia', 'json'),
  ('feed_postagens', 3, 'produto', 'produto', 'json'),
  ('feed_postagens', 4, 'modalidades', 'modalidades', 'txt[]'),
  ('feed_postagens', 5, 'comentarios', 'comentarios', 'bool'),
  ('feed_postagens', 6, 'fixada', 'fixada', 'bool'),
  ('feed_postagens', 7, 'avisar', 'avisar', 'bool'),
  ('feed_postagens', 8, 'publicar_em', 'publicarEm', 'ts'),
  ('feed_postagens', 9, 'curtidas', 'curtidas', 'int'),
  ('feed_postagens', 10, 'vistas', 'vistas', 'int'),
  ('feed_postagens', 11, 'avisada_em', 'avisadaEm', 'ts'),
  ('feed_postagens', 12, 'criado_por_id', 'criadoPorId', 't'),
  ('feed_postagens', 13, 'criado_por_nome', 'criadoPorNome', 't'),
  ('feed_postagens', 14, 'criado_em', 'criadoEm', 'ts'),
  ('feed_postagens', 15, 'atualizado_por_id', 'atualizadoPorId', 't'),
  ('feed_postagens', 16, 'atualizado_por_nome', 'atualizadoPorNome', 't'),
  ('feed_postagens', 17, 'atualizado_em', 'atualizadoEm', 'ts'),
  ('feed_comentarios', 1, 'post_id', 'postId', 't'),
  ('feed_comentarios', 2, 'texto', 'texto', 't'),
  ('feed_comentarios', 3, 'autor', 'autor', 'json'),
  ('feed_comentarios', 4, 'responde_a', 'respondeA', 'json'),
  ('feed_comentarios', 5, 'oculto', 'oculto', 'bool'),
  ('feed_comentarios', 6, 'respondido', 'respondido', 'bool'),
  ('feed_comentarios', 7, 'denuncias', 'denuncias', 'int'),
  ('feed_comentarios', 8, 'criado_em', 'criadoEm', 'ts'),
  ('feed_curtidas', 1, 'post_id', 'postId', 't'),
  ('feed_curtidas', 2, 'lead_id', 'leadId', 't'),
  ('feed_curtidas', 3, 'em', 'em', 'ts'),
  ('feed_vistas', 1, 'post_id', 'postId', 't'),
  ('feed_vistas', 2, 'lead_id', 'leadId', 't'),
  ('feed_vistas', 3, 'em', 'em', 'ts'),
  ('feed_config', 1, 'whatsapp', 'whatsapp', 't'),
  ('feed_config', 2, 'atualizado_por_id', 'atualizadoPorId', 't'),
  ('feed_config', 3, 'atualizado_por_nome', 'atualizadoPorNome', 't'),
  ('feed_config', 4, 'atualizado_em', 'atualizadoEm', 'ts'),
  ('contas_pagar', 1, 'descricao', 'descricao', 't'),
  ('contas_pagar', 2, 'fornecedor_id', 'fornecedorId', 't'),
  ('contas_pagar', 3, 'fornecedor_nome', 'fornecedorNome', 't'),
  ('contas_pagar', 4, 'categoria_id', 'categoriaId', 't'),
  ('contas_pagar', 5, 'valor_centavos', 'valorCentavos', 'cent'),
  ('contas_pagar', 6, 'valor_estimado', 'valorEstimado', 'bool'),
  ('contas_pagar', 7, 'vencimento', 'vencimento', 'dia'),
  ('contas_pagar', 8, 'competencia', 'competencia', 't'),
  ('contas_pagar', 9, 'status', 'status', 't'),
  ('contas_pagar', 10, 'origem', 'origem', 't'),
  ('contas_pagar', 11, 'parcela', 'parcela', 'json'),
  ('contas_pagar', 12, 'grupo_id', 'grupoId', 't'),
  ('contas_pagar', 13, 'recorrencia_id', 'recorrenciaId', 't'),
  ('contas_pagar', 14, 'pagamento', 'pagamento', 'json'),
  ('contas_pagar', 15, 'cancelamento', 'cancelamento', 'json'),
  ('contas_pagar', 16, 'estornos', 'estornos', 'json'),
  ('contas_pagar', 17, 'anexos', 'anexos', 'json'),
  ('contas_pagar', 18, 'criado_por_id', 'criadoPorId', 't'),
  ('contas_pagar', 19, 'criado_em', 'criadoEm', 'ts'),
  ('contas_pagar', 20, 'atualizado_em', 'atualizadoEm', 'ts'),
  ('pagar_recorrentes', 1, 'descricao', 'descricao', 't'),
  ('pagar_recorrentes', 2, 'fornecedor_id', 'fornecedorId', 't'),
  ('pagar_recorrentes', 3, 'fornecedor_nome', 'fornecedorNome', 't'),
  ('pagar_recorrentes', 4, 'categoria_id', 'categoriaId', 't'),
  ('pagar_recorrentes', 5, 'valor_centavos', 'valorCentavos', 'cent'),
  ('pagar_recorrentes', 6, 'estimado', 'estimado', 'bool'),
  ('pagar_recorrentes', 7, 'dia', 'dia', 'int'),
  ('pagar_recorrentes', 8, 'inicio', 'inicio', 't'),
  ('pagar_recorrentes', 9, 'fim', 'fim', 't'),
  ('pagar_recorrentes', 10, 'ativo', 'ativo', 'bool'),
  ('pagar_recorrentes', 11, 'gerado_ate', 'geradoAte', 't'),
  ('pagar_recorrentes', 12, 'criado_em', 'criadoEm', 'ts'),
  ('pagar_recorrentes', 13, 'atualizado_em', 'atualizadoEm', 'ts'),
  ('fornecedores', 1, 'nome', 'nome', 't'),
  ('fornecedores', 2, 'documento', 'documento', 't'),
  ('fornecedores', 3, 'contato', 'contato', 't'),
  ('fornecedores', 4, 'pix', 'pix', 't'),
  ('fornecedores', 5, 'categoria_id', 'categoriaId', 't'),
  ('fornecedores', 6, 'ativo', 'ativo', 'bool'),
  ('fornecedores', 7, 'criado_em', 'criadoEm', 'ts'),
  ('fornecedores', 8, 'atualizado_em', 'atualizadoEm', 'ts'),
  ('pay_cartoes', 1, 'lead_id', 'leadId', 't'),
  ('pay_cartoes', 2, 'contrato_id', 'contratoId', 't'),
  ('pay_cartoes', 3, 'status', 'status', 't'),
  ('pay_cartoes', 4, 'ambiente', 'ambiente', 't'),
  ('pay_cartoes', 5, 'expira_em', 'expiraEm', 'ts'),
  ('pay_cartoes', 6, 'cadastrado_em', 'cadastradoEm', 'ts'),
  ('pay_cartoes', 7, 'criado_em', 'criadoEm', 'ts'),
  ('catraca_aparelhos', 1, 'nome', 'nome', 't'),
  ('catraca_aparelhos', 2, 'modo', 'modo', 't'),
  ('catraca_aparelhos', 3, 'versao', 'versao', 't'),
  ('catraca_aparelhos', 4, 'visto_em', 'vistoEm', 'ts'),
  ('catraca_aparelhos', 5, 'revogado_em', 'revogadoEm', 'ts'),
  ('catraca_aparelhos', 6, 'criado_em', 'criadoEm', 'ts'),
  ('catraca_liberacoes', 1, 'lead_id', 'leadId', 't'),
  ('catraca_liberacoes', 2, 'motivo', 'motivo', 't'),
  ('catraca_liberacoes', 3, 'aparelho_id', 'aparelhoId', 't'),
  ('catraca_liberacoes', 4, 'abriu', 'abriu', 'bool'),
  ('catraca_liberacoes', 5, 'em', 'em', 'ts'),
  ('catraca_liberacoes', 6, 'recebida_em', 'recebidaEm', 'ts'),
  ('comunidade_estado', 1, 'dia', 'dia', 't'),
  ('comunidade_estado', 2, 'forma', 'forma', 'int'),
  ('clube_premios', 1, 'nome', 'nome', 't'),
  ('clube_premios', 2, 'pontos', 'pontos', 'int'),
  ('clube_premios', 3, 'estoque', 'estoque', 'int'),
  ('clube_premios', 4, 'ativo', 'ativo', 'bool'),
  ('clube_premios', 5, 'excluido', 'excluido', 'bool'),
  ('clube_premios', 6, 'atualizado_por_id', 'atualizadoPorId', 't'),
  ('clube_premios', 7, 'atualizado_em', 'atualizadoEm', 'ts'),
  ('clube_pontos', 1, 'lead_id', 'leadId', 't'),
  ('clube_pontos', 2, 'tipo', 'tipo', 't'),
  ('clube_pontos', 3, 'pontos', 'pontos', 'int'),
  ('clube_pontos', 4, 'restam', 'restam', 'int'),
  ('clube_pontos', 5, 'dia', 'dia', 'dia'),
  ('clube_pontos', 6, 'vence_em', 'venceEm', 'dia'),
  ('clube_pontos', 7, 'amigo_id', 'amigoId', 't'),
  ('clube_pontos', 8, 'criado_em', 'criadoEm', 'ts'),
  ('clube_pix', 1, 'lead_id', 'leadId', 't'),
  ('clube_pix', 2, 'amigo_id', 'amigoId', 't'),
  ('clube_pix', 3, 'valor_centavos', 'valorCentavos', 'cent'),
  ('clube_pix', 4, 'contrato_id', 'contratoId', 't'),
  ('clube_pix', 5, 'status', 'status', 't'),
  ('clube_pix', 6, 'libera_em', 'liberaEm', 'dia'),
  ('clube_pix', 7, 'pago_em', 'pagoEm', 'ts'),
  ('clube_pix', 8, 'criado_em', 'criadoEm', 'ts'),
  ('clube_resgates', 1, 'lead_id', 'leadId', 't'),
  ('clube_resgates', 2, 'premio_id', 'premioId', 't'),
  ('clube_resgates', 3, 'pontos', 'pontos', 'int'),
  ('clube_resgates', 4, 'codigo', 'codigo', 't'),
  ('clube_resgates', 5, 'status', 'status', 't'),
  ('clube_resgates', 6, 'dia', 'dia', 'dia'),
  ('clube_resgates', 7, 'vale_ate', 'valeAte', 'dia'),
  ('clube_resgates', 8, 'criado_em', 'criadoEm', 'ts'),
  ('clube_estado', 1, 'dia', 'dia', 't'),
  ('clube_estado', 2, 'atualizado_em', 'atualizadoEm', 'ts');

create table gestao.contrato_modelos (
  academia_id text not null,
  id text not null,
  nome text,
  blocos jsonb,
  versao integer,
  alterado boolean,
  origem text,
  arquivado boolean,
  criado_por_id text,
  criado_em timestamptz,
  atualizado_por_id text,
  atualizado_por_nome text,
  atualizado_em timestamptz,
  publicado_em timestamptz,
  outros jsonb not null default '{}'::jsonb,
  doc_criado_em timestamptz,
  doc_atualizado_em timestamptz,
  primary key (academia_id, id)
);
comment on table gestao.contrato_modelos is 'Modelos de contrato para assinar (rascunho e número da última versão). Firestore: artifacts/{academia}/public/data/stronix_contrato_modelos/{id}.';
comment on column gestao.contrato_modelos.nome is 'Firestore: nome';
comment on column gestao.contrato_modelos.blocos is 'Firestore: blocos';
comment on column gestao.contrato_modelos.versao is 'Firestore: versao';
comment on column gestao.contrato_modelos.alterado is 'Firestore: alterado';
comment on column gestao.contrato_modelos.origem is 'Firestore: origem';
comment on column gestao.contrato_modelos.arquivado is 'Firestore: arquivado';
comment on column gestao.contrato_modelos.criado_por_id is 'Firestore: criadoPorId';
comment on column gestao.contrato_modelos.criado_em is 'Firestore: criadoEm';
comment on column gestao.contrato_modelos.atualizado_por_id is 'Firestore: atualizadoPorId';
comment on column gestao.contrato_modelos.atualizado_por_nome is 'Firestore: atualizadoPorNome';
comment on column gestao.contrato_modelos.atualizado_em is 'Firestore: atualizadoEm';
comment on column gestao.contrato_modelos.publicado_em is 'Firestore: publicadoEm';
alter table gestao.contrato_modelos enable row level security;

create table gestao.contrato_modelo_versoes (
  academia_id text not null,
  id text not null,
  modelo_id text,
  versao integer,
  nome text,
  blocos jsonb,
  publicado_por_id text,
  publicado_por_nome text,
  publicado_em timestamptz,
  outros jsonb not null default '{}'::jsonb,
  doc_criado_em timestamptz,
  doc_atualizado_em timestamptz,
  primary key (academia_id, id)
);
comment on table gestao.contrato_modelo_versoes is 'Versões publicadas dos modelos de contrato (id é modelo_versao; ninguém muda). Firestore: artifacts/{academia}/public/data/stronix_contrato_modelo_versoes/{id}.';
comment on column gestao.contrato_modelo_versoes.modelo_id is 'Firestore: modeloId';
comment on column gestao.contrato_modelo_versoes.versao is 'Firestore: versao';
comment on column gestao.contrato_modelo_versoes.nome is 'Firestore: nome';
comment on column gestao.contrato_modelo_versoes.blocos is 'Firestore: blocos';
comment on column gestao.contrato_modelo_versoes.publicado_por_id is 'Firestore: publicadoPorId';
comment on column gestao.contrato_modelo_versoes.publicado_por_nome is 'Firestore: publicadoPorNome';
comment on column gestao.contrato_modelo_versoes.publicado_em is 'Firestore: publicadoEm';
alter table gestao.contrato_modelo_versoes enable row level security;
create index contrato_modelo_versoes_modelo_id on gestao.contrato_modelo_versoes (academia_id, modelo_id);

create table gestao.assinaturas (
  academia_id text not null,
  id text not null,
  lead_id text,
  contrato_id text,
  modelo_id text,
  versao integer,
  status text,
  codigo text,
  enviado_em timestamptz,
  expira_em timestamptz,
  aberto_em timestamptz,
  bloquear boolean,
  bloqueia_em timestamptz,
  assinatura jsonb,
  outros jsonb not null default '{}'::jsonb,
  doc_criado_em timestamptz,
  doc_atualizado_em timestamptz,
  primary key (academia_id, id)
);
comment on table gestao.assinaturas is 'Contratos enviados para assinar (o id é o segredo do link). Só o servidor grava. Firestore: artifacts/{academia}/public/data/stronix_assinaturas/{id}.';
comment on column gestao.assinaturas.lead_id is 'Firestore: leadId';
comment on column gestao.assinaturas.contrato_id is 'Firestore: contratoId';
comment on column gestao.assinaturas.modelo_id is 'Firestore: modeloId';
comment on column gestao.assinaturas.versao is 'Firestore: versao';
comment on column gestao.assinaturas.status is 'Firestore: status';
comment on column gestao.assinaturas.codigo is 'Firestore: codigo';
comment on column gestao.assinaturas.enviado_em is 'Firestore: enviadoEm';
comment on column gestao.assinaturas.expira_em is 'Firestore: expiraEm';
comment on column gestao.assinaturas.aberto_em is 'Firestore: abertoEm';
comment on column gestao.assinaturas.bloquear is 'Firestore: bloquear';
comment on column gestao.assinaturas.bloqueia_em is 'Firestore: bloqueiaEm';
comment on column gestao.assinaturas.assinatura is 'Firestore: assinatura';
alter table gestao.assinaturas enable row level security;
create index assinaturas_lead_id on gestao.assinaturas (academia_id, lead_id);
create index assinaturas_contrato_id on gestao.assinaturas (academia_id, contrato_id);

create table gestao.notas (
  academia_id text not null,
  id text not null,
  comprovante_id text,
  parte integer,
  partes integer,
  lead_id text,
  contrato_id text,
  titulo_ids text[],
  status text,
  emitir_em date,
  valor_centavos bigint,
  forma text,
  dono_auth_uid text,
  tentativas integer,
  emissor jsonb,
  erro jsonb,
  cancelamento jsonb,
  criado_em timestamptz,
  atualizado_em timestamptz,
  outros jsonb not null default '{}'::jsonb,
  doc_criado_em timestamptz,
  doc_atualizado_em timestamptz,
  primary key (academia_id, id)
);
comment on table gestao.notas is 'Notas fiscais de serviço (id é comprovante_parte). Só o servidor grava. Firestore: artifacts/{academia}/public/data/stronix_notas/{id}.';
comment on column gestao.notas.comprovante_id is 'Firestore: comprovanteId';
comment on column gestao.notas.parte is 'Firestore: parte';
comment on column gestao.notas.partes is 'Firestore: partes';
comment on column gestao.notas.lead_id is 'Firestore: leadId';
comment on column gestao.notas.contrato_id is 'Firestore: contratoId';
comment on column gestao.notas.titulo_ids is 'Firestore: tituloIds';
comment on column gestao.notas.status is 'Firestore: status';
comment on column gestao.notas.emitir_em is 'Firestore: emitirEm';
comment on column gestao.notas.valor_centavos is 'Firestore: valorCentavos';
comment on column gestao.notas.forma is 'Firestore: forma';
comment on column gestao.notas.dono_auth_uid is 'Firestore: donoAuthUid';
comment on column gestao.notas.tentativas is 'Firestore: tentativas';
comment on column gestao.notas.emissor is 'Firestore: emissor';
comment on column gestao.notas.erro is 'Firestore: erro';
comment on column gestao.notas.cancelamento is 'Firestore: cancelamento';
comment on column gestao.notas.criado_em is 'Firestore: criadoEm';
comment on column gestao.notas.atualizado_em is 'Firestore: atualizadoEm';
alter table gestao.notas enable row level security;
create index notas_comprovante_id on gestao.notas (academia_id, comprovante_id);
create index notas_contrato_id on gestao.notas (academia_id, contrato_id);
create index notas_status_emitir_em on gestao.notas (academia_id, status, emitir_em);
create index notas_dono_auth_uid_emitir_em on gestao.notas (academia_id, dono_auth_uid, emitir_em);

create table gestao.notas_estado (
  academia_id text not null,
  id text not null,
  criados_ate timestamptz,
  desfeitos_ate timestamptz,
  outros jsonb not null default '{}'::jsonb,
  doc_criado_em timestamptz,
  doc_atualizado_em timestamptz,
  primary key (academia_id, id)
);
comment on table gestao.notas_estado is 'Marcadores da tarefa da nota fiscal (estado, ceps, inscricao). Só o servidor. Firestore: artifacts/{academia}/public/data/stronix_notas_estado/{id}.';
comment on column gestao.notas_estado.criados_ate is 'Firestore: criadosAte';
comment on column gestao.notas_estado.desfeitos_ate is 'Firestore: desfeitosAte';
alter table gestao.notas_estado enable row level security;

create table gestao.mensagens_automacoes (
  academia_id text not null,
  id text not null,
  nome text,
  gatilho text,
  tipo text,
  quando jsonb,
  publico jsonb,
  canais text[],
  textos jsonb,
  ligada boolean,
  modelo_id text,
  criado_por_id text,
  criado_em timestamptz,
  atualizado_por_id text,
  atualizado_por_nome text,
  atualizado_em timestamptz,
  outros jsonb not null default '{}'::jsonb,
  doc_criado_em timestamptz,
  doc_atualizado_em timestamptz,
  primary key (academia_id, id)
);
comment on table gestao.mensagens_automacoes is 'Automações de mensagens aos alunos. Firestore: artifacts/{academia}/public/data/stronix_mensagens_automacoes/{id}.';
comment on column gestao.mensagens_automacoes.nome is 'Firestore: nome';
comment on column gestao.mensagens_automacoes.gatilho is 'Firestore: gatilho';
comment on column gestao.mensagens_automacoes.tipo is 'Firestore: tipo';
comment on column gestao.mensagens_automacoes.quando is 'Firestore: quando';
comment on column gestao.mensagens_automacoes.publico is 'Firestore: publico';
comment on column gestao.mensagens_automacoes.canais is 'Firestore: canais';
comment on column gestao.mensagens_automacoes.textos is 'Firestore: textos';
comment on column gestao.mensagens_automacoes.ligada is 'Firestore: ligada';
comment on column gestao.mensagens_automacoes.modelo_id is 'Firestore: modeloId';
comment on column gestao.mensagens_automacoes.criado_por_id is 'Firestore: criadoPorId';
comment on column gestao.mensagens_automacoes.criado_em is 'Firestore: criadoEm';
comment on column gestao.mensagens_automacoes.atualizado_por_id is 'Firestore: atualizadoPorId';
comment on column gestao.mensagens_automacoes.atualizado_por_nome is 'Firestore: atualizadoPorNome';
comment on column gestao.mensagens_automacoes.atualizado_em is 'Firestore: atualizadoEm';
alter table gestao.mensagens_automacoes enable row level security;

create table gestao.mensagens_config (
  academia_id text not null,
  id text not null,
  hora_inicio text,
  hora_fim text,
  dias jsonb,
  max_por_aluno integer,
  comecou boolean,
  zap_canal_id text,
  zap_canal_nome text,
  atualizado_por_id text,
  atualizado_em timestamptz,
  outros jsonb not null default '{}'::jsonb,
  doc_criado_em timestamptz,
  doc_atualizado_em timestamptz,
  primary key (academia_id, id)
);
comment on table gestao.mensagens_config is 'Ajustes das mensagens (id ajustes) e o estado do servidor (id estado). Firestore: artifacts/{academia}/public/data/stronix_mensagens_config/{id}.';
comment on column gestao.mensagens_config.hora_inicio is 'Firestore: horaInicio';
comment on column gestao.mensagens_config.hora_fim is 'Firestore: horaFim';
comment on column gestao.mensagens_config.dias is 'Firestore: dias';
comment on column gestao.mensagens_config.max_por_aluno is 'Firestore: maxPorAluno';
comment on column gestao.mensagens_config.comecou is 'Firestore: comecou';
comment on column gestao.mensagens_config.zap_canal_id is 'Firestore: zapCanalId';
comment on column gestao.mensagens_config.zap_canal_nome is 'Firestore: zapCanalNome';
comment on column gestao.mensagens_config.atualizado_por_id is 'Firestore: atualizadoPorId';
comment on column gestao.mensagens_config.atualizado_em is 'Firestore: atualizadoEm';
alter table gestao.mensagens_config enable row level security;

create table gestao.mensagens_fila (
  academia_id text not null,
  id text not null,
  dia date,
  lead_id text,
  automacao_id text,
  gatilho text,
  tipo text,
  canal text,
  status text,
  motivo text,
  texto text,
  enviada_em timestamptz,
  criado_em timestamptz,
  atualizado_em timestamptz,
  outros jsonb not null default '{}'::jsonb,
  doc_criado_em timestamptz,
  doc_atualizado_em timestamptz,
  primary key (academia_id, id)
);
comment on table gestao.mensagens_fila is 'A fila das mensagens automáticas (um item por aluno, fato e canal). Só o servidor grava. Firestore: artifacts/{academia}/public/data/stronix_mensagens_fila/{id}.';
comment on column gestao.mensagens_fila.dia is 'Firestore: dia';
comment on column gestao.mensagens_fila.lead_id is 'Firestore: leadId';
comment on column gestao.mensagens_fila.automacao_id is 'Firestore: automacaoId';
comment on column gestao.mensagens_fila.gatilho is 'Firestore: gatilho';
comment on column gestao.mensagens_fila.tipo is 'Firestore: tipo';
comment on column gestao.mensagens_fila.canal is 'Firestore: canal';
comment on column gestao.mensagens_fila.status is 'Firestore: status';
comment on column gestao.mensagens_fila.motivo is 'Firestore: motivo';
comment on column gestao.mensagens_fila.texto is 'Firestore: texto';
comment on column gestao.mensagens_fila.enviada_em is 'Firestore: enviadaEm';
comment on column gestao.mensagens_fila.criado_em is 'Firestore: criadoEm';
comment on column gestao.mensagens_fila.atualizado_em is 'Firestore: atualizadoEm';
alter table gestao.mensagens_fila enable row level security;
create index mensagens_fila_dia on gestao.mensagens_fila (academia_id, dia);
create index mensagens_fila_lead_id on gestao.mensagens_fila (academia_id, lead_id);
create index mensagens_fila_status on gestao.mensagens_fila (academia_id, status);

create table gestao.mensagens_saidas (
  academia_id text not null,
  id text not null,
  lead_id text,
  zap timestamptz,
  email timestamptz,
  app timestamptz,
  atualizado_em timestamptz,
  outros jsonb not null default '{}'::jsonb,
  doc_criado_em timestamptz,
  doc_atualizado_em timestamptz,
  primary key (academia_id, id)
);
comment on table gestao.mensagens_saidas is 'Quem pediu para não receber mensagens de relacionamento, por canal. Só o servidor grava. Firestore: artifacts/{academia}/public/data/stronix_mensagens_saidas/{id}.';
comment on column gestao.mensagens_saidas.lead_id is 'Firestore: leadId';
comment on column gestao.mensagens_saidas.zap is 'Firestore: zap';
comment on column gestao.mensagens_saidas.email is 'Firestore: email';
comment on column gestao.mensagens_saidas.app is 'Firestore: app';
comment on column gestao.mensagens_saidas.atualizado_em is 'Firestore: atualizadoEm';
alter table gestao.mensagens_saidas enable row level security;

create table gestao.mensagens_reguas (
  academia_id text not null,
  id text not null,
  nome text,
  ligada boolean,
  entrada jsonb,
  etapas jsonb,
  paradas jsonb,
  criado_por_id text,
  criado_em timestamptz,
  atualizado_por_id text,
  atualizado_por_nome text,
  atualizado_em timestamptz,
  outros jsonb not null default '{}'::jsonb,
  doc_criado_em timestamptz,
  doc_atualizado_em timestamptz,
  primary key (academia_id, id)
);
comment on table gestao.mensagens_reguas is 'Réguas de follow-up dos leads (ids faltou, veio e cadastro). Firestore: artifacts/{academia}/public/data/stronix_mensagens_reguas/{id}.';
comment on column gestao.mensagens_reguas.nome is 'Firestore: nome';
comment on column gestao.mensagens_reguas.ligada is 'Firestore: ligada';
comment on column gestao.mensagens_reguas.entrada is 'Firestore: entrada';
comment on column gestao.mensagens_reguas.etapas is 'Firestore: etapas';
comment on column gestao.mensagens_reguas.paradas is 'Firestore: paradas';
comment on column gestao.mensagens_reguas.criado_por_id is 'Firestore: criadoPorId';
comment on column gestao.mensagens_reguas.criado_em is 'Firestore: criadoEm';
comment on column gestao.mensagens_reguas.atualizado_por_id is 'Firestore: atualizadoPorId';
comment on column gestao.mensagens_reguas.atualizado_por_nome is 'Firestore: atualizadoPorNome';
comment on column gestao.mensagens_reguas.atualizado_em is 'Firestore: atualizadoEm';
alter table gestao.mensagens_reguas enable row level security;

create table gestao.mensagens_reguas_config (
  academia_id text not null,
  id text not null,
  precos jsonb,
  passes jsonb,
  passes_semana integer,
  passe_esgotado text,
  comecou boolean,
  zap_canal_id text,
  zap_canal_nome text,
  atualizado_por_id text,
  atualizado_em timestamptz,
  outros jsonb not null default '{}'::jsonb,
  doc_criado_em timestamptz,
  doc_atualizado_em timestamptz,
  primary key (academia_id, id)
);
comment on table gestao.mensagens_reguas_config is 'Preços, passes e o WhatsApp das réguas (id leads). Firestore: artifacts/{academia}/public/data/stronix_mensagens_reguas_config/{id}.';
comment on column gestao.mensagens_reguas_config.precos is 'Firestore: precos';
comment on column gestao.mensagens_reguas_config.passes is 'Firestore: passes';
comment on column gestao.mensagens_reguas_config.passes_semana is 'Firestore: passesSemana';
comment on column gestao.mensagens_reguas_config.passe_esgotado is 'Firestore: passeEsgotado';
comment on column gestao.mensagens_reguas_config.comecou is 'Firestore: comecou';
comment on column gestao.mensagens_reguas_config.zap_canal_id is 'Firestore: zapCanalId';
comment on column gestao.mensagens_reguas_config.zap_canal_nome is 'Firestore: zapCanalNome';
comment on column gestao.mensagens_reguas_config.atualizado_por_id is 'Firestore: atualizadoPorId';
comment on column gestao.mensagens_reguas_config.atualizado_em is 'Firestore: atualizadoEm';
alter table gestao.mensagens_reguas_config enable row level security;

create table gestao.mensagens_reguas_leads (
  academia_id text not null,
  id text not null,
  lead_id text,
  regua_id text,
  rodada text,
  status text,
  motivo text,
  feitas jsonb,
  passe jsonb,
  anteriores jsonb,
  atualizado_em timestamptz,
  outros jsonb not null default '{}'::jsonb,
  doc_criado_em timestamptz,
  doc_atualizado_em timestamptz,
  primary key (academia_id, id)
);
comment on table gestao.mensagens_reguas_leads is 'Onde cada lead está na régua (id é o lead). Só o servidor. Firestore: artifacts/{academia}/public/data/stronix_mensagens_reguas_leads/{id}.';
comment on column gestao.mensagens_reguas_leads.lead_id is 'Firestore: leadId';
comment on column gestao.mensagens_reguas_leads.regua_id is 'Firestore: reguaId';
comment on column gestao.mensagens_reguas_leads.rodada is 'Firestore: rodada';
comment on column gestao.mensagens_reguas_leads.status is 'Firestore: status';
comment on column gestao.mensagens_reguas_leads.motivo is 'Firestore: motivo';
comment on column gestao.mensagens_reguas_leads.feitas is 'Firestore: feitas';
comment on column gestao.mensagens_reguas_leads.passe is 'Firestore: passe';
comment on column gestao.mensagens_reguas_leads.anteriores is 'Firestore: anteriores';
comment on column gestao.mensagens_reguas_leads.atualizado_em is 'Firestore: atualizadoEm';
alter table gestao.mensagens_reguas_leads enable row level security;
create index mensagens_reguas_leads_regua_id on gestao.mensagens_reguas_leads (academia_id, regua_id);

create table gestao.mensagens_emails (
  id text not null,
  enviados integer,
  outros jsonb not null default '{}'::jsonb,
  doc_criado_em timestamptz,
  doc_atualizado_em timestamptz,
  primary key (id)
);
comment on table gestao.mensagens_emails is 'E-mails das mensagens enviados no dia, somando as academias (id é o dia). Só o servidor. Firestore: mensagens_emails/{id}.';
comment on column gestao.mensagens_emails.enviados is 'Firestore: enviados';
alter table gestao.mensagens_emails enable row level security;

create table gestao.feed_postagens (
  academia_id text not null,
  id text not null,
  texto text,
  midia jsonb,
  produto jsonb,
  modalidades text[],
  comentarios boolean,
  fixada boolean,
  avisar boolean,
  publicar_em timestamptz,
  curtidas integer,
  vistas integer,
  avisada_em timestamptz,
  criado_por_id text,
  criado_por_nome text,
  criado_em timestamptz,
  atualizado_por_id text,
  atualizado_por_nome text,
  atualizado_em timestamptz,
  outros jsonb not null default '{}'::jsonb,
  doc_criado_em timestamptz,
  doc_atualizado_em timestamptz,
  primary key (academia_id, id)
);
comment on table gestao.feed_postagens is 'Postagens do Feed da academia no app do aluno. Firestore: artifacts/{academia}/public/data/stronix_feed_postagens/{id}.';
comment on column gestao.feed_postagens.texto is 'Firestore: texto';
comment on column gestao.feed_postagens.midia is 'Firestore: midia';
comment on column gestao.feed_postagens.produto is 'Firestore: produto';
comment on column gestao.feed_postagens.modalidades is 'Firestore: modalidades';
comment on column gestao.feed_postagens.comentarios is 'Firestore: comentarios';
comment on column gestao.feed_postagens.fixada is 'Firestore: fixada';
comment on column gestao.feed_postagens.avisar is 'Firestore: avisar';
comment on column gestao.feed_postagens.publicar_em is 'Firestore: publicarEm';
comment on column gestao.feed_postagens.curtidas is 'Firestore: curtidas';
comment on column gestao.feed_postagens.vistas is 'Firestore: vistas';
comment on column gestao.feed_postagens.avisada_em is 'Firestore: avisadaEm';
comment on column gestao.feed_postagens.criado_por_id is 'Firestore: criadoPorId';
comment on column gestao.feed_postagens.criado_por_nome is 'Firestore: criadoPorNome';
comment on column gestao.feed_postagens.criado_em is 'Firestore: criadoEm';
comment on column gestao.feed_postagens.atualizado_por_id is 'Firestore: atualizadoPorId';
comment on column gestao.feed_postagens.atualizado_por_nome is 'Firestore: atualizadoPorNome';
comment on column gestao.feed_postagens.atualizado_em is 'Firestore: atualizadoEm';
alter table gestao.feed_postagens enable row level security;
create index feed_postagens_publicar_em on gestao.feed_postagens (academia_id, publicar_em);

create table gestao.feed_comentarios (
  academia_id text not null,
  id text not null,
  post_id text,
  texto text,
  autor jsonb,
  responde_a jsonb,
  oculto boolean,
  respondido boolean,
  denuncias integer,
  criado_em timestamptz,
  outros jsonb not null default '{}'::jsonb,
  doc_criado_em timestamptz,
  doc_atualizado_em timestamptz,
  primary key (academia_id, id)
);
comment on table gestao.feed_comentarios is 'Comentários do Feed (lista plana com a postagem). Firestore: artifacts/{academia}/public/data/stronix_feed_comentarios/{id}.';
comment on column gestao.feed_comentarios.post_id is 'Firestore: postId';
comment on column gestao.feed_comentarios.texto is 'Firestore: texto';
comment on column gestao.feed_comentarios.autor is 'Firestore: autor';
comment on column gestao.feed_comentarios.responde_a is 'Firestore: respondeA';
comment on column gestao.feed_comentarios.oculto is 'Firestore: oculto';
comment on column gestao.feed_comentarios.respondido is 'Firestore: respondido';
comment on column gestao.feed_comentarios.denuncias is 'Firestore: denuncias';
comment on column gestao.feed_comentarios.criado_em is 'Firestore: criadoEm';
alter table gestao.feed_comentarios enable row level security;
create index feed_comentarios_post_id on gestao.feed_comentarios (academia_id, post_id);
create index feed_comentarios_criado_em on gestao.feed_comentarios (academia_id, criado_em);

create table gestao.feed_curtidas (
  academia_id text not null,
  id text not null,
  post_id text,
  lead_id text,
  em timestamptz,
  outros jsonb not null default '{}'::jsonb,
  doc_criado_em timestamptz,
  doc_atualizado_em timestamptz,
  primary key (academia_id, id)
);
comment on table gestao.feed_curtidas is 'Curtidas do Feed (id é postagem_aluno). Só o servidor. Firestore: artifacts/{academia}/public/data/stronix_feed_curtidas/{id}.';
comment on column gestao.feed_curtidas.post_id is 'Firestore: postId';
comment on column gestao.feed_curtidas.lead_id is 'Firestore: leadId';
comment on column gestao.feed_curtidas.em is 'Firestore: em';
alter table gestao.feed_curtidas enable row level security;
create index feed_curtidas_post_id on gestao.feed_curtidas (academia_id, post_id);

create table gestao.feed_vistas (
  academia_id text not null,
  id text not null,
  post_id text,
  lead_id text,
  em timestamptz,
  outros jsonb not null default '{}'::jsonb,
  doc_criado_em timestamptz,
  doc_atualizado_em timestamptz,
  primary key (academia_id, id)
);
comment on table gestao.feed_vistas is 'Quem viu cada postagem do Feed (id é postagem_aluno). Só o servidor. Firestore: artifacts/{academia}/public/data/stronix_feed_vistas/{id}.';
comment on column gestao.feed_vistas.post_id is 'Firestore: postId';
comment on column gestao.feed_vistas.lead_id is 'Firestore: leadId';
comment on column gestao.feed_vistas.em is 'Firestore: em';
alter table gestao.feed_vistas enable row level security;
create index feed_vistas_post_id on gestao.feed_vistas (academia_id, post_id);

create table gestao.feed_config (
  academia_id text not null,
  id text not null,
  whatsapp text,
  atualizado_por_id text,
  atualizado_por_nome text,
  atualizado_em timestamptz,
  outros jsonb not null default '{}'::jsonb,
  doc_criado_em timestamptz,
  doc_atualizado_em timestamptz,
  primary key (academia_id, id)
);
comment on table gestao.feed_config is 'O WhatsApp dos pedidos do Feed (id pedidos). Firestore: artifacts/{academia}/public/data/stronix_feed_config/{id}.';
comment on column gestao.feed_config.whatsapp is 'Firestore: whatsapp';
comment on column gestao.feed_config.atualizado_por_id is 'Firestore: atualizadoPorId';
comment on column gestao.feed_config.atualizado_por_nome is 'Firestore: atualizadoPorNome';
comment on column gestao.feed_config.atualizado_em is 'Firestore: atualizadoEm';
alter table gestao.feed_config enable row level security;

create table gestao.contas_pagar (
  academia_id text not null,
  id text not null,
  descricao text,
  fornecedor_id text,
  fornecedor_nome text,
  categoria_id text,
  valor_centavos bigint,
  valor_estimado boolean,
  vencimento date,
  competencia text,
  status text,
  origem text,
  parcela jsonb,
  grupo_id text,
  recorrencia_id text,
  pagamento jsonb,
  cancelamento jsonb,
  estornos jsonb,
  anexos jsonb,
  criado_por_id text,
  criado_em timestamptz,
  atualizado_em timestamptz,
  outros jsonb not null default '{}'::jsonb,
  doc_criado_em timestamptz,
  doc_atualizado_em timestamptz,
  primary key (academia_id, id)
);
comment on table gestao.contas_pagar is 'Contas a pagar da academia. Valores em centavos. Firestore: artifacts/{academia}/public/data/stronix_contas_pagar/{id}.';
comment on column gestao.contas_pagar.descricao is 'Firestore: descricao';
comment on column gestao.contas_pagar.fornecedor_id is 'Firestore: fornecedorId';
comment on column gestao.contas_pagar.fornecedor_nome is 'Firestore: fornecedorNome';
comment on column gestao.contas_pagar.categoria_id is 'Firestore: categoriaId';
comment on column gestao.contas_pagar.valor_centavos is 'Firestore: valorCentavos';
comment on column gestao.contas_pagar.valor_estimado is 'Firestore: valorEstimado';
comment on column gestao.contas_pagar.vencimento is 'Firestore: vencimento';
comment on column gestao.contas_pagar.competencia is 'Firestore: competencia';
comment on column gestao.contas_pagar.status is 'Firestore: status';
comment on column gestao.contas_pagar.origem is 'Firestore: origem';
comment on column gestao.contas_pagar.parcela is 'Firestore: parcela';
comment on column gestao.contas_pagar.grupo_id is 'Firestore: grupoId';
comment on column gestao.contas_pagar.recorrencia_id is 'Firestore: recorrenciaId';
comment on column gestao.contas_pagar.pagamento is 'Firestore: pagamento';
comment on column gestao.contas_pagar.cancelamento is 'Firestore: cancelamento';
comment on column gestao.contas_pagar.estornos is 'Firestore: estornos';
comment on column gestao.contas_pagar.anexos is 'Firestore: anexos';
comment on column gestao.contas_pagar.criado_por_id is 'Firestore: criadoPorId';
comment on column gestao.contas_pagar.criado_em is 'Firestore: criadoEm';
comment on column gestao.contas_pagar.atualizado_em is 'Firestore: atualizadoEm';
alter table gestao.contas_pagar enable row level security;
create index contas_pagar_vencimento on gestao.contas_pagar (academia_id, vencimento);
create index contas_pagar_competencia on gestao.contas_pagar (academia_id, competencia);
create index contas_pagar_status on gestao.contas_pagar (academia_id, status);
create index contas_pagar_recorrencia_id on gestao.contas_pagar (academia_id, recorrencia_id);
create index contas_pagar_grupo_id on gestao.contas_pagar (academia_id, grupo_id);

create table gestao.pagar_recorrentes (
  academia_id text not null,
  id text not null,
  descricao text,
  fornecedor_id text,
  fornecedor_nome text,
  categoria_id text,
  valor_centavos bigint,
  estimado boolean,
  dia integer,
  inicio text,
  fim text,
  ativo boolean,
  gerado_ate text,
  criado_em timestamptz,
  atualizado_em timestamptz,
  outros jsonb not null default '{}'::jsonb,
  doc_criado_em timestamptz,
  doc_atualizado_em timestamptz,
  primary key (academia_id, id)
);
comment on table gestao.pagar_recorrentes is 'As contas de todo mês (modelos que geram as contas a pagar). Firestore: artifacts/{academia}/public/data/stronix_pagar_recorrentes/{id}.';
comment on column gestao.pagar_recorrentes.descricao is 'Firestore: descricao';
comment on column gestao.pagar_recorrentes.fornecedor_id is 'Firestore: fornecedorId';
comment on column gestao.pagar_recorrentes.fornecedor_nome is 'Firestore: fornecedorNome';
comment on column gestao.pagar_recorrentes.categoria_id is 'Firestore: categoriaId';
comment on column gestao.pagar_recorrentes.valor_centavos is 'Firestore: valorCentavos';
comment on column gestao.pagar_recorrentes.estimado is 'Firestore: estimado';
comment on column gestao.pagar_recorrentes.dia is 'Firestore: dia';
comment on column gestao.pagar_recorrentes.inicio is 'Firestore: inicio';
comment on column gestao.pagar_recorrentes.fim is 'Firestore: fim';
comment on column gestao.pagar_recorrentes.ativo is 'Firestore: ativo';
comment on column gestao.pagar_recorrentes.gerado_ate is 'Firestore: geradoAte';
comment on column gestao.pagar_recorrentes.criado_em is 'Firestore: criadoEm';
comment on column gestao.pagar_recorrentes.atualizado_em is 'Firestore: atualizadoEm';
alter table gestao.pagar_recorrentes enable row level security;

create table gestao.fornecedores (
  academia_id text not null,
  id text not null,
  nome text,
  documento text,
  contato text,
  pix text,
  categoria_id text,
  ativo boolean,
  criado_em timestamptz,
  atualizado_em timestamptz,
  outros jsonb not null default '{}'::jsonb,
  doc_criado_em timestamptz,
  doc_atualizado_em timestamptz,
  primary key (academia_id, id)
);
comment on table gestao.fornecedores is 'Fornecedores das contas a pagar. Firestore: artifacts/{academia}/public/data/stronix_fornecedores/{id}.';
comment on column gestao.fornecedores.nome is 'Firestore: nome';
comment on column gestao.fornecedores.documento is 'Firestore: documento';
comment on column gestao.fornecedores.contato is 'Firestore: contato';
comment on column gestao.fornecedores.pix is 'Firestore: pix';
comment on column gestao.fornecedores.categoria_id is 'Firestore: categoriaId';
comment on column gestao.fornecedores.ativo is 'Firestore: ativo';
comment on column gestao.fornecedores.criado_em is 'Firestore: criadoEm';
comment on column gestao.fornecedores.atualizado_em is 'Firestore: atualizadoEm';
alter table gestao.fornecedores enable row level security;

create table gestao.pay_cartoes (
  academia_id text not null,
  id text not null,
  lead_id text,
  contrato_id text,
  status text,
  ambiente text,
  expira_em timestamptz,
  cadastrado_em timestamptz,
  criado_em timestamptz,
  outros jsonb not null default '{}'::jsonb,
  doc_criado_em timestamptz,
  doc_atualizado_em timestamptz,
  primary key (academia_id, id)
);
comment on table gestao.pay_cartoes is 'Cadastro do cartão do plano com recorrência (link, aceite e códigos da Stripe). Só o servidor. Firestore: artifacts/{academia}/public/data/stronix_pay_cartoes/{id}.';
comment on column gestao.pay_cartoes.lead_id is 'Firestore: leadId';
comment on column gestao.pay_cartoes.contrato_id is 'Firestore: contratoId';
comment on column gestao.pay_cartoes.status is 'Firestore: status';
comment on column gestao.pay_cartoes.ambiente is 'Firestore: ambiente';
comment on column gestao.pay_cartoes.expira_em is 'Firestore: expiraEm';
comment on column gestao.pay_cartoes.cadastrado_em is 'Firestore: cadastradoEm';
comment on column gestao.pay_cartoes.criado_em is 'Firestore: criadoEm';
alter table gestao.pay_cartoes enable row level security;
create index pay_cartoes_contrato_id on gestao.pay_cartoes (academia_id, contrato_id);

create table gestao.catraca_aparelhos (
  academia_id text not null,
  id text not null,
  nome text,
  modo text,
  versao text,
  visto_em timestamptz,
  revogado_em timestamptz,
  criado_em timestamptz,
  outros jsonb not null default '{}'::jsonb,
  doc_criado_em timestamptz,
  doc_atualizado_em timestamptz,
  primary key (academia_id, id)
);
comment on table gestao.catraca_aparelhos is 'Computadores com o STRONIX Catraca (a chave só como hash). Só o servidor. Firestore: artifacts/{academia}/public/data/stronix_catraca_aparelhos/{id}.';
comment on column gestao.catraca_aparelhos.nome is 'Firestore: nome';
comment on column gestao.catraca_aparelhos.modo is 'Firestore: modo';
comment on column gestao.catraca_aparelhos.versao is 'Firestore: versao';
comment on column gestao.catraca_aparelhos.visto_em is 'Firestore: vistoEm';
comment on column gestao.catraca_aparelhos.revogado_em is 'Firestore: revogadoEm';
comment on column gestao.catraca_aparelhos.criado_em is 'Firestore: criadoEm';
alter table gestao.catraca_aparelhos enable row level security;

create table gestao.catraca_liberacoes (
  academia_id text not null,
  id text not null,
  lead_id text,
  motivo text,
  aparelho_id text,
  abriu boolean,
  em timestamptz,
  recebida_em timestamptz,
  outros jsonb not null default '{}'::jsonb,
  doc_criado_em timestamptz,
  doc_atualizado_em timestamptz,
  primary key (academia_id, id)
);
comment on table gestao.catraca_liberacoes is 'Liberações à mão da catraca pela recepção. Só o servidor. Firestore: artifacts/{academia}/public/data/stronix_catraca_liberacoes/{id}.';
comment on column gestao.catraca_liberacoes.lead_id is 'Firestore: leadId';
comment on column gestao.catraca_liberacoes.motivo is 'Firestore: motivo';
comment on column gestao.catraca_liberacoes.aparelho_id is 'Firestore: aparelhoId';
comment on column gestao.catraca_liberacoes.abriu is 'Firestore: abriu';
comment on column gestao.catraca_liberacoes.em is 'Firestore: em';
comment on column gestao.catraca_liberacoes.recebida_em is 'Firestore: recebidaEm';
alter table gestao.catraca_liberacoes enable row level security;
create index catraca_liberacoes_lead_id on gestao.catraca_liberacoes (academia_id, lead_id);
create index catraca_liberacoes_em on gestao.catraca_liberacoes (academia_id, em);

create table gestao.comunidade_estado (
  academia_id text not null,
  id text not null,
  dia text,
  forma integer,
  outros jsonb not null default '{}'::jsonb,
  doc_criado_em timestamptz,
  doc_atualizado_em timestamptz,
  primary key (academia_id, id)
);
comment on table gestao.comunidade_estado is 'O que a Comunidade guarda para não reler (meses, semana, retrato). Só o servidor. Firestore: artifacts/{academia}/public/data/stronix_comunidade_estado/{id}.';
comment on column gestao.comunidade_estado.dia is 'Firestore: dia';
comment on column gestao.comunidade_estado.forma is 'Firestore: forma';
alter table gestao.comunidade_estado enable row level security;

create table gestao.clube_premios (
  academia_id text not null,
  id text not null,
  nome text,
  pontos integer,
  estoque integer,
  ativo boolean,
  excluido boolean,
  atualizado_por_id text,
  atualizado_em timestamptz,
  outros jsonb not null default '{}'::jsonb,
  doc_criado_em timestamptz,
  doc_atualizado_em timestamptz,
  primary key (academia_id, id)
);
comment on table gestao.clube_premios is 'Prêmios do Clube de recompensas (o do mesmo id vence o pronto do código). Firestore: artifacts/{academia}/public/data/stronix_clube_premios/{id}.';
comment on column gestao.clube_premios.nome is 'Firestore: nome';
comment on column gestao.clube_premios.pontos is 'Firestore: pontos';
comment on column gestao.clube_premios.estoque is 'Firestore: estoque';
comment on column gestao.clube_premios.ativo is 'Firestore: ativo';
comment on column gestao.clube_premios.excluido is 'Firestore: excluido';
comment on column gestao.clube_premios.atualizado_por_id is 'Firestore: atualizadoPorId';
comment on column gestao.clube_premios.atualizado_em is 'Firestore: atualizadoEm';
alter table gestao.clube_premios enable row level security;

create table gestao.clube_pontos (
  academia_id text not null,
  id text not null,
  lead_id text,
  tipo text,
  pontos integer,
  restam integer,
  dia date,
  vence_em date,
  amigo_id text,
  criado_em timestamptz,
  outros jsonb not null default '{}'::jsonb,
  doc_criado_em timestamptz,
  doc_atualizado_em timestamptz,
  primary key (academia_id, id)
);
comment on table gestao.clube_pontos is 'Entradas de pontos do Clube. Só o servidor. Firestore: artifacts/{academia}/public/data/stronix_clube_pontos/{id}.';
comment on column gestao.clube_pontos.lead_id is 'Firestore: leadId';
comment on column gestao.clube_pontos.tipo is 'Firestore: tipo';
comment on column gestao.clube_pontos.pontos is 'Firestore: pontos';
comment on column gestao.clube_pontos.restam is 'Firestore: restam';
comment on column gestao.clube_pontos.dia is 'Firestore: dia';
comment on column gestao.clube_pontos.vence_em is 'Firestore: venceEm';
comment on column gestao.clube_pontos.amigo_id is 'Firestore: amigoId';
comment on column gestao.clube_pontos.criado_em is 'Firestore: criadoEm';
alter table gestao.clube_pontos enable row level security;
create index clube_pontos_lead_id on gestao.clube_pontos (academia_id, lead_id);

create table gestao.clube_pix (
  academia_id text not null,
  id text not null,
  lead_id text,
  amigo_id text,
  valor_centavos bigint,
  contrato_id text,
  status text,
  libera_em date,
  pago_em timestamptz,
  criado_em timestamptz,
  outros jsonb not null default '{}'::jsonb,
  doc_criado_em timestamptz,
  doc_atualizado_em timestamptz,
  primary key (academia_id, id)
);
comment on table gestao.clube_pix is 'Pix do Clube por amigo que fechou plano (id é o amigo). Só o servidor grava. Firestore: artifacts/{academia}/public/data/stronix_clube_pix/{id}.';
comment on column gestao.clube_pix.lead_id is 'Firestore: leadId';
comment on column gestao.clube_pix.amigo_id is 'Firestore: amigoId';
comment on column gestao.clube_pix.valor_centavos is 'Firestore: valorCentavos';
comment on column gestao.clube_pix.contrato_id is 'Firestore: contratoId';
comment on column gestao.clube_pix.status is 'Firestore: status';
comment on column gestao.clube_pix.libera_em is 'Firestore: liberaEm';
comment on column gestao.clube_pix.pago_em is 'Firestore: pagoEm';
comment on column gestao.clube_pix.criado_em is 'Firestore: criadoEm';
alter table gestao.clube_pix enable row level security;
create index clube_pix_lead_id on gestao.clube_pix (academia_id, lead_id);
create index clube_pix_status on gestao.clube_pix (academia_id, status);

create table gestao.clube_resgates (
  academia_id text not null,
  id text not null,
  lead_id text,
  premio_id text,
  pontos integer,
  codigo text,
  status text,
  dia date,
  vale_ate date,
  criado_em timestamptz,
  outros jsonb not null default '{}'::jsonb,
  doc_criado_em timestamptz,
  doc_atualizado_em timestamptz,
  primary key (academia_id, id)
);
comment on table gestao.clube_resgates is 'Trocas de pontos por prêmios (o código vale 30 dias). Só o servidor grava. Firestore: artifacts/{academia}/public/data/stronix_clube_resgates/{id}.';
comment on column gestao.clube_resgates.lead_id is 'Firestore: leadId';
comment on column gestao.clube_resgates.premio_id is 'Firestore: premioId';
comment on column gestao.clube_resgates.pontos is 'Firestore: pontos';
comment on column gestao.clube_resgates.codigo is 'Firestore: codigo';
comment on column gestao.clube_resgates.status is 'Firestore: status';
comment on column gestao.clube_resgates.dia is 'Firestore: dia';
comment on column gestao.clube_resgates.vale_ate is 'Firestore: valeAte';
comment on column gestao.clube_resgates.criado_em is 'Firestore: criadoEm';
alter table gestao.clube_resgates enable row level security;
create index clube_resgates_lead_id on gestao.clube_resgates (academia_id, lead_id);
create index clube_resgates_status on gestao.clube_resgates (academia_id, status);

create table gestao.clube_estado (
  academia_id text not null,
  id text not null,
  dia text,
  atualizado_em timestamptz,
  outros jsonb not null default '{}'::jsonb,
  doc_criado_em timestamptz,
  doc_atualizado_em timestamptz,
  primary key (academia_id, id)
);
comment on table gestao.clube_estado is 'Marcadores da tarefa da manhã do Clube. Só o servidor. Firestore: artifacts/{academia}/public/data/stronix_clube_estado/{id}.';
comment on column gestao.clube_estado.dia is 'Firestore: dia';
comment on column gestao.clube_estado.atualizado_em is 'Firestore: atualizadoEm';
alter table gestao.clube_estado enable row level security;

-- Preenche as tabelas pelo espelho. Grava só o documento que mudou (pela hora
-- de atualização do Firestore); com p_tudo, regrava tudo. Apaga a linha cujo
-- documento sumiu ou cuja academia saiu da Gestão. Uma execução por vez.
create or replace function espelho.preencher_tabelas(p_tudo boolean default false) returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_academias text[];
  v_ensaio text[];
  t espelho.gestao_tabelas;
  v_chaves text[];
  v_cols text[];
  v_exprs text[];
  v_campos text[];
  v_g integer;
  v_a integer;
  v_gravados integer := 0;
  v_apagados integer := 0;
  v_por jsonb := '{}'::jsonb;
  v_copia bigint;
begin
  if not pg_try_advisory_xact_lock(hashtext('espelho.preencher_tabelas')) then
    return jsonb_build_object('pulada', true);
  end if;
  v_academias := espelho.academias_da_gestao();
  v_ensaio := array(select e.id from espelho.academias_de_ensaio e where e.id <> all(v_academias));
  insert into espelho.copias (tipo, cursor) values ('tabelas', jsonb_build_object('tudo', p_tudo))
  returning id into v_copia;

  for t in select * from espelho.gestao_tabelas where espelho order by ordem loop
    v_chaves := case when t.global then array['id']
      else array['academia_id'] || coalesce(array[t.chave_pai], '{}') || array['id'] end;
    select coalesce(array_agg(g.coluna order by g.ordem), '{}'),
           coalesce(array_agg(espelho.gestao_expr(g.tipo, g.campo) order by g.ordem), '{}'),
           coalesce(array_agg(g.campo order by g.ordem), '{}')
      into v_cols, v_exprs, v_campos
      from espelho.gestao_colunas g where g.tabela = t.tabela;
    execute format('insert into gestao.%I as x (%s) select %s from espelho.documentos d where %s'
      ' on conflict (%s) do update set %s'
      ' where $1 or x.doc_atualizado_em is distinct from excluded.doc_atualizado_em',
      t.tabela,
      array_to_string(v_chaves || v_cols || array['outros', 'doc_criado_em', 'doc_atualizado_em'], ', '),
      array_to_string(
        case when t.global then '{}'::text[]
          else array['d.tenant_id'] || case when t.chave_pai is null then '{}'::text[] else array['substring(d.pai from ''[^/]+$'')'] end end
        || array['d.doc_id'] || v_exprs
        || array[case when cardinality(v_campos) = 0 then 'd.dados' else format('d.dados - %L::text[]', v_campos) end,
                 'd.criado_em', 'd.atualizado_em'], ', '),
      espelho.gestao_filtro(t, '= any($2)'),
      array_to_string(v_chaves, ', '),
      (select string_agg(format('%I = excluded.%I', c, c), ', ')
         from unnest(v_cols || array['outros', 'doc_criado_em', 'doc_atualizado_em']) c))
      using p_tudo, v_academias;
    get diagnostics v_g = row_count;
    execute format('delete from gestao.%I x where %s and not exists (select 1 from espelho.documentos d where %s and %s)',
      t.tabela, case when t.global then 'x.id <> all($2)' else 'x.academia_id <> all($2)' end,
      espelho.gestao_liga(t), espelho.gestao_filtro(t, '= any($1)'))
      using v_academias, v_ensaio;
    get diagnostics v_a = row_count;
    v_gravados := v_gravados + v_g; v_apagados := v_apagados + v_a;
    if v_g + v_a > 0 then v_por := v_por || jsonb_build_object(t.tabela, jsonb_build_array(v_g, v_a)); end if;
  end loop;

  -- presenca_dias (depois de presencas_mes)
  insert into gestao.presenca_dias as x (academia_id, lead_id, dia, hora, origens, modalidades, mes_id)
  select distinct on (p.academia_id, p.lead_id, espelho.dia(e.key))
         p.academia_id, p.lead_id, espelho.dia(e.key), e.value->>'hora',
         espelho.textos(e.value->'origens'), espelho.textos(e.value->'modalidades'), p.id
    from gestao.presencas_mes p
   cross join lateral jsonb_each(case when jsonb_typeof(p.dias) = 'object' then p.dias else '{}'::jsonb end) e
   where p.mes is not null and p.lead_id is not null and espelho.dia(e.key) is not null
     and jsonb_typeof(e.value) = 'object'
   order by p.academia_id, p.lead_id, espelho.dia(e.key), p.id
  on conflict (academia_id, lead_id, dia) do update set
      hora = excluded.hora, origens = excluded.origens, modalidades = excluded.modalidades, mes_id = excluded.mes_id
    where (x.hora, x.origens, x.modalidades, x.mes_id)
          is distinct from (excluded.hora, excluded.origens, excluded.modalidades, excluded.mes_id);
  get diagnostics v_g = row_count;
  delete from gestao.presenca_dias x
   where not exists (select 1 from gestao.presencas_mes p
                      where p.academia_id = x.academia_id and p.id = x.mes_id and p.lead_id = x.lead_id
                        and p.mes is not null and jsonb_typeof(p.dias) = 'object'
                        and jsonb_typeof(p.dias->to_char(x.dia, 'YYYY-MM-DD')) = 'object');
  get diagnostics v_a = row_count;
  v_gravados := v_gravados + v_g; v_apagados := v_apagados + v_a;
  if v_g + v_a > 0 then v_por := v_por || jsonb_build_object('presenca_dias', jsonb_build_array(v_g, v_a)); end if;

  update espelho.copias
     set fim = now(), gravados = v_gravados, apagados = v_apagados,
         cursor = jsonb_build_object('tudo', p_tudo, 'academias', to_jsonb(v_academias), 'tabelas', v_por)
   where id = v_copia;
  return jsonb_build_object('gravados', v_gravados, 'apagados', v_apagados, 'tabelas', v_por);
end;
$$;

revoke all on function espelho.preencher_tabelas(boolean) from public, anon, authenticated;

-- A conferência do dia: preenche (o que mudou) e compara cada tabela com o
-- espelho. Grava em espelho.conferencias_tabelas, substituindo as linhas do dia,
-- e devolve as medidas. Não devolve dado de aluno: só contagens e somas.
create or replace function espelho.conferir_tabelas(p_dia date)
returns table (academia_id text, tabela text, medida text, no_espelho numeric, na_tabela numeric, bate boolean)
language plpgsql
set search_path = ''
as $$
declare
  v_academias text[];
  t espelho.gestao_tabelas;
  v_docs text;
  v_daqui text;
  v_falhas text;
  s jsonb;
  v_ins constant text := 'insert into espelho.conferencias_tabelas (dia, academia_id, tabela, medida, no_espelho, na_tabela)'
    ' select $1, a, %L, %L, %s, %s from unnest($2) as u(a)';
begin
  -- Espera um preenchimento que esteja rodando; o de baixo pega a mesma trava.
  perform pg_advisory_xact_lock(hashtext('espelho.preencher_tabelas'));
  perform espelho.preencher_tabelas(false);
  v_academias := espelho.academias_da_gestao();
  delete from espelho.conferencias_tabelas c where c.dia = p_dia;

  for t in select * from espelho.gestao_tabelas where espelho order by ordem loop
    v_docs := 'from espelho.documentos d where ' || espelho.gestao_filtro(t, '= a');
    v_daqui := format('from gestao.%I x where %s', t.tabela, case when t.global then 'x.id = a' else 'x.academia_id = a' end);
    execute format(v_ins, t.tabela, 'linhas', format('(select count(*) %s)', v_docs), format('(select count(*) %s)', v_daqui))
      using p_dia, v_academias;
    execute format(v_ins, t.tabela, 'desatualizadas', '0',
      format('(select count(*) %s and not exists (select 1 from gestao.%I x where %s and x.doc_atualizado_em is not distinct from d.atualizado_em))',
        v_docs, t.tabela, espelho.gestao_liga(t)))
      using p_dia, v_academias;
    select string_agg(f || '::int', ' + ' order by g.ordem) into v_falhas
      from espelho.gestao_colunas g, lateral espelho.gestao_falha(g.tipo, g.campo) f
     where g.tabela = t.tabela and f is not null;
    if v_falhas is not null then
      execute format(v_ins, t.tabela, 'valores_que_nao_converteram', '0',
        format('(select coalesce(sum(%s), 0) %s)', v_falhas, v_docs))
        using p_dia, v_academias;
    end if;
    for s in select * from jsonb_array_elements(t.somas) loop
      execute format(v_ins, t.tabela, 'soma_' || (s->>0),
        format('(select coalesce(sum(%s), 0) %s)', espelho.gestao_expr(s->>2, s->>1), v_docs),
        format('(select coalesce(sum(x.%I), 0) %s)', s->>0, v_daqui))
        using p_dia, v_academias;
    end loop;
  end loop;

  -- presenca_dias: os dias de cada mês no espelho contra as linhas
  insert into espelho.conferencias_tabelas (dia, academia_id, tabela, medida, no_espelho, na_tabela)
  select p_dia, a, 'presenca_dias', 'linhas',
         (select count(*) from espelho.documentos d
           cross join lateral jsonb_each(case when jsonb_typeof(d.dados->'dias') = 'object' then d.dados->'dias' else '{}'::jsonb end) e
           where d.colecao = 'stronix_presencas' and d.apagado_em is null and d.tenant_id = a
             and d.caminho = 'artifacts/' || d.tenant_id || '/public/data/stronix_presencas/' || d.doc_id
             and d.dados ? 'mes' and coalesce(d.dados->>'leadId', '') <> ''
             and espelho.dia(e.key) is not null and jsonb_typeof(e.value) = 'object'),
         (select count(*) from gestao.presenca_dias x where x.academia_id = a)
    from unnest(v_academias) as u(a);

  -- Documento de academia da Gestão que nenhuma tabela recebe (coleção nova).
  insert into espelho.conferencias_tabelas (dia, academia_id, tabela, medida, no_espelho, na_tabela)
  select p_dia, a, '*', 'documentos_sem_tabela',
         (select count(*) from espelho.documentos d
           where d.tenant_id = a and d.apagado_em is null and d.colecao <> 'tenants'
             and not exists (select 1 from espelho.gestao_tabelas g
                              where not g.global and d.colecao = g.colecao
                                and case when g.pai is null
                                      then d.caminho = 'artifacts/' || d.tenant_id || '/public/data/' || d.colecao || '/' || d.doc_id
                                      else d.pai ~ ('^artifacts/[^/]+/public/data/' || g.pai || '/[^/]+$') end)),
         0
    from unnest(v_academias) as u(a);

  return query
    select c.academia_id, c.tabela, c.medida, c.no_espelho, c.na_tabela, c.bate
      from espelho.conferencias_tabelas c
     where c.dia = p_dia
     order by c.bate, c.tabela, c.medida, c.academia_id;
end;
$$;

revoke all on function espelho.conferir_tabelas(date) from public, anon, authenticated;

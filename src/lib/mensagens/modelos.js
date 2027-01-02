// Os modelos prontos das mensagens automáticas. A academia escolhe começar por
// eles ou em branco (decisão do Johnny, 16/12/2026), e todo modelo entra
// DESLIGADO, para a academia revisar o texto antes de ligar. `recomendado`
// marca os que já vêm escolhidos na primeira abertura. Puro, sem pacote.
//
// O id do modelo fica gravado na automação (modeloId), para a tela saber quais
// já estão em uso: nunca muda depois de publicado.

const q = (referencia, dias, hora) => Object.freeze({ referencia, dias: Object.freeze(dias), hora });
const m = (id, nome, gatilho, quando, canais, textos, extra = {}) => Object.freeze({
  id, nome, gatilho, quando,
  canais: Object.freeze(canais),
  textos: Object.freeze({ app: '', zap: '', email: '', assunto: '', ...textos }),
  publico: Object.freeze(extra.publico || {}),
  recomendado: extra.recomendado === true,
});

const ASSINATURA = '\n\nEquipe [academia]';

export const MODELOS = Object.freeze([
  m('parcela_3_dias', 'Parcela vence em 3 dias', 'parcela_vencimento', q('antes', [3], '09:00'), ['app', 'zap'], {
    app: 'Oi, [primeiro_nome]! Sua parcela de [valor] vence [quando], dia [vencimento].',
    zap: `Oi, [primeiro_nome]! Passando para lembrar que sua parcela de [valor] do plano [plano] vence [quando], dia [vencimento].\n\nPara pagar agora: [link_pagamento]\n\nSe já pagou, pode desconsiderar.${ASSINATURA}`,
    email: `Oi, [primeiro_nome]!\n\nSua parcela de [valor] do plano [plano] vence [quando], dia [vencimento].\n\nPara pagar agora: [link_pagamento]\n\nSe já pagou, pode desconsiderar.${ASSINATURA}`,
    assunto: 'Sua parcela vence dia [vencimento]',
  }, { recomendado: true, publico: { soDeContrato: false } }),
  m('parcela_hoje', 'Parcela vence hoje', 'parcela_vencimento', q('no_dia', [0], '09:00'), ['app', 'zap'], {
    app: 'Oi, [primeiro_nome]! Hoje vence sua parcela de [valor].',
    zap: `Oi, [primeiro_nome]! Hoje vence sua parcela de [valor] do plano [plano].\n\nPara pagar agora: [link_pagamento]\n\nSe já pagou, pode desconsiderar.${ASSINATURA}`,
    email: `Oi, [primeiro_nome]!\n\nHoje vence sua parcela de [valor] do plano [plano].\n\nPara pagar agora: [link_pagamento]\n\nSe já pagou, pode desconsiderar.${ASSINATURA}`,
    assunto: 'Sua parcela vence hoje',
  }, { recomendado: true, publico: { soDeContrato: false } }),
  m('parcela_vencida', 'Parcela vencida', 'parcela_vencimento', q('depois', [3, 10], '10:00'), ['zap', 'email'], {
    app: 'Oi, [primeiro_nome]. Não encontramos o pagamento da parcela de [vencimento].',
    zap: `Oi, [primeiro_nome]. Não encontramos o pagamento da sua parcela de [valor], que venceu dia [vencimento].\n\nPara pagar agora: [link_pagamento]\n\nSe já pagou, responda esta mensagem que a gente confere.${ASSINATURA}`,
    email: `Oi, [primeiro_nome].\n\nNão encontramos o pagamento da sua parcela de [valor], que venceu dia [vencimento].\n\nPara pagar agora: [link_pagamento]\n\nSe já pagou, responda este e-mail que a gente confere.${ASSINATURA}`,
    assunto: 'Parcela de [vencimento] em aberto',
  }, { recomendado: true, publico: { soDeContrato: false } }),
  m('recibo', 'Recibo do pagamento', 'parcela_recebida', q('fato', [], null), ['email'], {
    app: 'Recebemos seu pagamento de [valor]. Obrigado, [primeiro_nome]!',
    zap: `Oi, [primeiro_nome]! Recebemos seu pagamento de [valor] em [data_pagamento].\n\nSeu comprovante: [link_comprovante]${ASSINATURA}`,
    email: `Oi, [primeiro_nome]!\n\nRecebemos seu pagamento de [valor] em [data_pagamento].\n\nSeu comprovante: [link_comprovante]${ASSINATURA}`,
    assunto: 'Recebemos seu pagamento',
  }),
  m('boas_vindas', 'Boas-vindas', 'contrato_venda', q('fato', [], null), ['zap', 'email'], {
    app: 'Bem-vindo(a) à [academia], [primeiro_nome]!',
    zap: `Bem-vindo(a) à [academia], [primeiro_nome]! Seu plano [plano] começa em [inicio].\n\nQualquer dúvida, é só responder aqui.${ASSINATURA}`,
    email: `Bem-vindo(a) à [academia], [primeiro_nome]!\n\nSeu plano [plano] começa em [inicio] e vai até [fim].\n\nQualquer dúvida, é só responder este e-mail.${ASSINATURA}`,
    assunto: 'Bem-vindo(a) à [academia]',
  }, { recomendado: true, publico: { venda: 'nova' } }),
  m('contrato_15_dias', 'Contrato vence em 15 dias', 'contrato_fim', q('antes', [15], '10:00'), ['app', 'zap'], {
    app: 'Oi, [primeiro_nome]! Seu plano [plano] termina em [fim]. Vamos renovar?',
    zap: `Oi, [primeiro_nome]! Seu plano [plano] termina em [fim].\n\nQuer renovar? Responda aqui que a gente te ajuda.${ASSINATURA}`,
    email: `Oi, [primeiro_nome]!\n\nSeu plano [plano] termina em [fim].\n\nQuer renovar? Responda este e-mail que a gente te ajuda.${ASSINATURA}`,
    assunto: 'Seu plano termina em [fim]',
  }, { recomendado: true }),
  m('contrato_terminou', 'Contrato terminou', 'contrato_fim', q('depois', [3], '10:00'), ['zap'], {
    app: 'Oi, [primeiro_nome]! Seu plano terminou. Que tal voltar?',
    zap: `Oi, [primeiro_nome]! Seu plano [plano] terminou em [fim] e a gente sente sua falta.\n\nQuer voltar? Responda aqui que a gente te ajuda.${ASSINATURA}`,
    email: `Oi, [primeiro_nome]!\n\nSeu plano [plano] terminou em [fim] e a gente sente sua falta.\n\nQuer voltar? Responda este e-mail que a gente te ajuda.${ASSINATURA}`,
    assunto: 'Sentimos sua falta',
  }),
  m('volta_trancamento', 'Volta do trancamento', 'trancamento_volta', q('antes', [2], '10:00'), ['app', 'zap'], {
    app: 'Oi, [primeiro_nome]! Seu plano volta a contar em [volta]. Te esperamos!',
    zap: `Oi, [primeiro_nome]! Seu plano [plano] volta a contar em [volta]. Te esperamos!${ASSINATURA}`,
    email: `Oi, [primeiro_nome]!\n\nSeu plano [plano] volta a contar em [volta]. Te esperamos!${ASSINATURA}`,
    assunto: 'Seu plano volta em [volta]',
  }),
  m('experimental_seguimento', 'Como foi a aula experimental?', 'experimental_depois', q('depois', [1], '11:00'), ['zap'], {
    app: 'Oi, [primeiro_nome]! Como foi a aula de [modalidade]?',
    zap: `Oi, [primeiro_nome]! Como foi a aula de [modalidade]? Conta pra gente o que achou.${ASSINATURA}`,
    email: `Oi, [primeiro_nome]!\n\nComo foi a aula de [modalidade]? Responda este e-mail e conte o que achou.${ASSINATURA}`,
    assunto: 'Como foi a aula?',
  }),
  m('sentimos_falta', 'Sentimos sua falta', 'dias_sem_vir', q('depois', [7], '10:00'), ['app', 'zap'], {
    app: 'Oi, [primeiro_nome]! Faz [dias_sem_vir] dias que não te vemos. Está tudo bem?',
    zap: `Oi, [primeiro_nome]! Faz [dias_sem_vir] dias que não te vemos por aqui. Está tudo bem?\n\nSe precisar mudar o horário, é só responder.${ASSINATURA}`,
    email: `Oi, [primeiro_nome]!\n\nFaz [dias_sem_vir] dias que não te vemos por aqui. Está tudo bem?\n\nSe precisar mudar o horário, é só responder.${ASSINATURA}`,
    assunto: 'Sentimos sua falta',
  }),
  m('aniversario', 'Aniversário', 'aniversario', q('no_dia', [0], '08:30'), ['app', 'zap'], {
    app: 'Feliz aniversário, [primeiro_nome]! 🎉',
    zap: `Feliz aniversário, [primeiro_nome]! 🎉\n\nToda a equipe da [academia] deseja um ano cheio de saúde e treinos.${ASSINATURA}`,
    email: `Feliz aniversário, [primeiro_nome]! 🎉\n\nToda a equipe da [academia] deseja um ano cheio de saúde e treinos.${ASSINATURA}`,
    assunto: 'Feliz aniversário, [primeiro_nome]!',
  }, { recomendado: true }),
  m('ano_de_casa', 'Aniversário de casa', 'tempo_de_casa', q('no_dia', [0], '09:00'), ['app', 'zap'], {
    app: '[primeiro_nome], hoje faz [anos] ano(s) que você treina com a gente!',
    zap: `[primeiro_nome], hoje faz [anos] ano(s) que você treina com a gente! Obrigado pela confiança.${ASSINATURA}`,
    email: `[primeiro_nome], hoje faz [anos] ano(s) que você treina com a gente!\n\nObrigado pela confiança.${ASSINATURA}`,
    assunto: '[anos] ano(s) com a gente',
  }),
]);

export const modeloDe = (id) => MODELOS.find((x) => x.id === id) || null;
export const MODELOS_RECOMENDADOS = Object.freeze(MODELOS.filter((x) => x.recomendado).map((x) => x.id));

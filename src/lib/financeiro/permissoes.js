// O que a pessoa pode fazer nas parcelas, pelo perfil de acesso (spec
// 2026-12-01). A ficha e a tela Financeiro perguntam aqui, para os botões das
// duas nunca discordarem.
import { ACTIONS, can, isSeller } from '../acesso.js';

export function acoesDoFinanceiro(user) {
  return {
    receber: can(user, ACTIONS.FIN_RECEBER),
    vencimento: can(user, ACTIONS.FIN_VENCIMENTO),
    renegociar: can(user, ACTIONS.FIN_RENEGOCIAR),
    cobranca: can(user, ACTIONS.FIN_COBRANCA),
    cancelar: can(user, ACTIONS.FIN_CANCELAR),
    desfazer: can(user, ACTIONS.FIN_DESFAZER),
  };
}

// Quem consegue ler as parcelas da academia: quem atende leads ou tem alguma
// permissão do Financeiro (o mexeNoFinanceiro do firestore.rules). Sem isso, a
// consulta seria recusada, então a tela nem pergunta.
export const leParcelas = (user) => isSeller(user) || can(user, ACTIONS.TELA_FINANCEIRO)
  || Object.values(acoesDoFinanceiro(user)).some(Boolean);

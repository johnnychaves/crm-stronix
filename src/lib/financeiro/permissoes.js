// O que a pessoa pode fazer nas parcelas, pelo perfil de acesso (spec
// 2026-12-01). A ficha e a tela Financeiro perguntam aqui, para os botões das
// duas nunca discordarem.
import { ACTIONS, can, isGestor, isSeller } from '../acesso.js';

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

// Quem vê a lista de quem assina o STRONIX Fit: só o gestor (Johnny,
// 25/12/2026), e com o STRONIX Coach ligado, que é quem sabe das assinaturas.
export const veQuemAssinaOFit = (user) => isGestor(user) && user?.tenantCoach === true;

// O que a pessoa pode fazer no Contas a pagar. Ver é o que abre o submenu.
export function acoesDoPagar(user) {
  return {
    lancar: can(user, ACTIONS.PAGAR_LANCAR),
    pagar: can(user, ACTIONS.PAGAR_PAGAR),
    cancelar: can(user, ACTIONS.PAGAR_CANCELAR),
    categorias: can(user, ACTIONS.PAGAR_CATEGORIAS),
  };
}

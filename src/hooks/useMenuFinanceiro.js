// Os submenus do Financeiro na lateral (menuFinanceiro.js), com o número do
// que pede alguém em cada um. Não abre consulta nova para as parcelas: usa as
// vencidas que o sino já lê (useAvisosNovos) e os contratos do App. As
// notas que precisam de alguém e as contas a pagar em aberto têm leitura
// própria, só com a emissão já ligada e só para quem vê as contas. O item
// aceso (`ativo`) é o da aba desenhada: a que está desligada cai na Cobrar.
import { useMemo } from 'react';
import { ACTIONS, can, donoFiltro } from '../lib/acesso.js';
import { abaDoFinanceiro, itensEmAtraso, ligadosDoFinanceiro, secaoDaAba, secoesDoFinanceiro } from '../lib/financeiro/menuFinanceiro.js';
import { parcelasSemRecorte } from '../lib/inicio/avisosNovos.js';
import { precisamDeVoce } from '../lib/notaFiscalMes.js';
import { contratosDaAba, painelDosRecorrentes } from '../lib/pay/recorrentesTela.js';
import { pedemAtencao } from '../lib/contasPagar/contas.js';
import { useContasAbertas } from './useContasPagar.js';
import { useNotasPendentes } from './useNotas.js';

const SEM_ITENS = Object.freeze([]);

export function useMenuFinanceiro({ db, appUser, abre, naTela = false, aba = null, contratos, parcelas, notaFiscal, hoje, listenersActive = true }) {
  const liberado = Boolean(abre) && can(appUser, ACTIONS.TELA_FINANCEIRO);
  const dono = donoFiltro(appUser, 'financeiro');
  const { pagar, pay, conta, fit, notas } = ligadosDoFinanceiro(appUser, notaFiscal);
  const { notas: pendentes } = useNotasPendentes({ db, dono, active: liberado && notas && listenersActive });
  const { contas: contasAbertas } = useContasAbertas({ db, active: liberado && pagar && listenersActive });
  const acesa = naTela ? secaoDaAba(abaDoFinanceiro(aba, { pagar, pay, conta, fit, notas }), { pagar, pay, conta, fit, notas }).id : null;
  return useMemo(() => {
    if (!liberado) return SEM_ITENS;
    // O sino do consultor conta só as parcelas dele, e a tela abre com a
    // academia toda: o número só aparece para quem vê os dois iguais.
    const atraso = parcelasSemRecorte(appUser) ? itensEmAtraso(parcelas) : 0;
    const atencao = pay ? painelDosRecorrentes({ contratos: contratosDaAba(contratos, { dono }), titulos: [], hoje }).atencao.length : 0;
    const numero = {
      receber: [atraso, 'em atraso'],
      pagar: [pedemAtencao(contasAbertas, hoje), 'para pagar'],
      pay: [atencao, atencao === 1 ? 'pede atenção' : 'pedem atenção'],
      notas: [precisamDeVoce(pendentes, hoje).length, 'para resolver'],
    };
    return secoesDoFinanceiro({ pagar, pay, fit, notas }).map((s) => ({ id: s.id, label: s.label, sub: (conta && s.subDaConta) || s.sub, ativo: s.id === acesa, badge: numero[s.id]?.[0] || 0, badgeTexto: numero[s.id]?.[1] }));
  }, [liberado, appUser, parcelas, pagar, contasAbertas, pay, conta, fit, notas, contratos, dono, pendentes, hoje, acesa]);
}

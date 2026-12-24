// O que os relatórios do Financeiro dividem (Recebimentos, Inadimplência e A
// receber): a linha de cada parcela, os recortes somados em dinheiro e os
// textos em reais. Puro. O valor anda em centavos, como na parcela, e o
// consultor é o da tela Financeiro (donoDoTitulo): o do contrato ou, na avulsa,
// quem lançou.
import { donoDoTitulo } from '../../financeiro/telaFinanceiro.js';
import { cutCode, countRows } from '../leads/base.js';
import { nomeDe, nomesDosClientes, reais, reaisDaPlanilha, reaisInteiros, tempoDeCasa } from '../clientes/comum.js';

export const AVULSA = 'avulsa';
// O primeiro dia com parcela no sistema: antes dele não há com o que comparar.
export const PARCELAS_DESDE = '2026-11-30';

export const emReais = (centavos) => reais((Number(centavos) || 0) / 100);
export const emReaisInteiros = (centavos) => reaisInteiros((Number(centavos) || 0) / 100);
export const naPlanilha = (centavos) => (centavos == null ? '' : reaisDaPlanilha(centavos / 100));
export const somaDe = (rows, campo) => rows.reduce((s, r) => s + (r[campo] || 0), 0);

/** Os nomes dos relatórios do Financeiro: os de Clientes e o contrato de cada parcela. */
export function nomesDoFinanceiro(ctx) {
  return { ...nomesDosClientes(ctx), contratos: new Map((ctx.contracts || []).map((c) => [c.id, c])) };
}

/** O que toda parcela tem na lista: de quem é, de que plano e com quem está. */
export function linhaDaParcela(t, { ctx, names }) {
  const lead = ctx.leadsById?.get(t.leadId) || null;
  const contract = names.contratos.get(t.contratoId) || null;
  const dono = donoDoTitulo(t, names.contratos);
  const doDono = { consultantId: dono.id, consultantName: dono.nome };
  const planId = t.contratoId ? names.planId(contract || {}) : AVULSA;
  const profId = names.profId(lead);
  return {
    id: t.id,
    leadId: t.leadId || null,
    lead,
    titulo: t,
    name: lead?.name || contract?.leadName || 'Cliente excluído',
    ownerId: names.ownerKey(doDono),
    owner: names.ownerLabel(doDono),
    planId,
    plan: planId === AVULSA ? 'Cobrança avulsa' : names.planName(planId),
    profId,
    prof: names.profName(profId, lead),
    // O que foi cobrado: o rótulo da parcela ou, na avulsa, a descrição.
    parcela: t.contratoId ? t.rotulo || 'Parcela' : t.descricao || 'Cobrança',
    ...tempoDeCasa(names.desde(t.leadId, lead), ctx.now),
  };
}

// Os recortes, somados em centavos pelo campo `campo` da linha.
const soma = (rows, id, valor, tipo, campo) => countRows(rows, (r) => r[id], nomeDe(rows, id, valor), tipo, undefined, (r) => r[campo]);
export const somaPorPlano = (rows, campo) => soma(rows, 'planId', 'plan', 'plano', campo);
export const somaPorForma = (rows, campo) => soma(rows, 'forma', 'forma', 'forma', campo);
export const somaPorQuem = (rows, campo) => soma(rows, 'quemId', 'quem', 'quem', campo);
export const somaPorConsultor = (rows, names, campo) =>
  countRows(rows, (r) => r.ownerId, names.ownerName, 'consultor', (id) => ({ note: names.ownerNote(id) }), (r) => r[campo]);

export const cortesDaParcela = (r) => [cutCode('plano', r.planId), cutCode('consultor', r.ownerId), cutCode('tempo', r.tempoId)];

// De quem são as parcelas lidas: de todos ou só as da pessoa ('Só os dele').
export const soMinhas = (ctx) => Boolean(ctx.soOsDele);

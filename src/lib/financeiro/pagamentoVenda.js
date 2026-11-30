// src/lib/financeiro/pagamentoVenda.js
// A parte Pagamento da venda (spec 2026-11-29-financeiro-do-cliente, seção 2),
// como estado puro. O ContractModal guarda o `estado`, e o pagamentoDaVenda
// deriva dele, a cada render, as parcelas, os títulos e o problema. As
// edições de quem vende (valor ou data de uma parcela, e a entrada) valem só
// enquanto o total, as vezes e o primeiro vencimento são os mesmos (a
// `chave`): mudou um deles, as parcelas voltam a ser as geradas. Assim nada é
// acertado num efeito.
import {
  comEntrada, conferirSoma, gerarParcelas, problemaDasParcelas, titulosDaVenda,
} from './titulos.js';

export const PAGAMENTO_INICIAL = Object.freeze({ parcelar: false, vezes: null, primeiro: null, edicoes: {}, entrada: null, chave: '' });

const chaveDe = (total, vezes, primeiro) => `${total}|${vezes}|${primeiro}`;

// `limite` é o parcelasNoCartao do plano (1 é à vista, sem a chave). `inicio`
// é o AAAA-MM-DD do início do contrato. Sem valor a receber (desconto de
// 100%), a venda não gera título: a regra só aceita título com valor.
export function pagamentoDaVenda({ estado = PAGAMENTO_INICIAL, totalCentavos, inicio, limite }) {
  const podeParcelar = limite > 1 && totalCentavos > 0;
  const vezes = Math.min(Math.max(2, Number(estado.vezes) || limite), Math.max(2, limite));
  const primeiro = estado.primeiro || inicio || '';
  const chave = chaveDe(totalCentavos, vezes, primeiro);
  if (!(totalCentavos > 0) || !inicio) {
    return { podeParcelar: false, parcelar: false, vezes, primeiro, chave, parcelas: [], titulos: [], problema: null, soma: null };
  }
  if (!podeParcelar || !estado.parcelar) {
    return {
      podeParcelar, parcelar: false, vezes, primeiro, chave, parcelas: [], problema: null, soma: null,
      titulos: titulosDaVenda({ parcelar: false, totalCentavos, inicio }),
    };
  }
  const valendo = estado.chave === chave;
  const entrada = valendo && estado.entrada != null ? estado.entrada : null;
  let parcelas = gerarParcelas({ totalCentavos, vezes, primeiroVencimento: primeiro });
  if (entrada != null) parcelas = comEntrada(parcelas, totalCentavos, entrada);
  if (valendo) parcelas = parcelas.map((p, i) => ({ ...p, ...(estado.edicoes[i] || {}) }));
  return {
    podeParcelar, parcelar: true, vezes, primeiro, chave, parcelas,
    titulos: titulosDaVenda({ parcelar: true, parcelas, entrada: entrada != null, totalCentavos, inicio }),
    problema: problemaDasParcelas(parcelas, totalCentavos),
    soma: conferirSoma(parcelas, totalCentavos),
  };
}

// Trocar o valor ou a data da parcela `i`. O valor da primeira é a entrada:
// as outras se redistribuem em partes iguais, e as trocas de valor delas
// saem (as de data ficam).
export function editarParcela(estado, derivado, i, patch) {
  const base = estado.chave === derivado.chave ? estado : { ...estado, edicoes: {}, entrada: null, chave: derivado.chave };
  if (i === 0 && patch.valorCentavos != null) {
    const edicoes = Object.fromEntries(Object.entries(base.edicoes)
      .map(([k, v]) => [k, v.vencimento ? { vencimento: v.vencimento } : null])
      .filter(([, v]) => v));
    return { ...base, entrada: patch.valorCentavos, edicoes };
  }
  return { ...base, edicoes: { ...base.edicoes, [i]: { ...(base.edicoes[i] || {}), ...patch } } };
}

// Trocar as vezes ou o primeiro vencimento refaz as parcelas: as edições e a
// entrada saem, senão voltar ao valor de antes as traria de volta (a `chave`
// bateria de novo).
export const refazerParcelas = (estado, patch) => ({ ...estado, ...patch, edicoes: {}, entrada: null, chave: '' });

// src/lib/financeiro/cobranca.js
// As contas do Financeiro da academia (spec
// docs/superpowers/specs/2026-12-01-financeiro-contas-a-receber-design.md): a
// fila de cobrança, a frase e a mensagem do Conversar, o A receber por dia, o
// caixa do dia, a renegociação, a validação das três janelas e os textos da
// linha do tempo. Valores em centavos inteiros, datas em texto AAAA-MM-DD do
// dia de Brasília. Puro: só importa ./titulos.js e ../format.js, que não
// importam pacote (o cobranca.test.js confere).
import { fmtBRL } from '../format.js';
import { diasDeAtraso, FORMAS, gerarParcelas, STATUS_TITULO } from './titulos.js';

const ISO_RE = /^\d{4}-\d{2}-\d{2}$/;
const brl = (centavos) => fmtBRL((Number(centavos) || 0) / 100);
const ddmm = (iso) => (ISO_RE.test(iso || '') ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}` : '');
const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;
const motivoLimpo = (m) => String(m || '').trim().replace(/\.+$/, '');

export const somaDosTitulos = (lista) => (lista || []).reduce((s, t) => s + (Number(t?.valorCentavos) || 0), 0);

// ---- A fila de cobrança (aba Cobrar) ----

// Um item por cliente e contrato; as avulsas do cliente formam um item à parte.
export const chaveDoItem = (t) => `${t.leadId}:${t.contratoId || 'avulsa'}`;
const contratoDe = (contratosById, id) => {
  if (!id || !contratosById) return null;
  return (contratosById instanceof Map ? contratosById.get(id) : contratosById[id]) || null;
};

// `titulos`: os em aberto (a consulta das vencidas). `contratosById`: Map (ou
// objeto) id -> contrato, para o plano e quem vendeu. Devolve os itens do mais
// antigo para o mais novo e, no empate, do maior valor para o menor.
export function itensDaFila(titulos, { hoje, contratosById } = {}) {
  const grupos = new Map();
  for (const t of titulos || []) {
    if (t?.status !== STATUS_TITULO.ABERTO || !ISO_RE.test(t.vencimento || '') || t.vencimento >= hoje) continue;
    const chave = chaveDoItem(t);
    if (!grupos.has(chave)) grupos.set(chave, []);
    grupos.get(chave).push(t);
  }
  return [...grupos.entries()]
    .map(([chave, lista]) => {
      const ordenados = lista.slice().sort((a, b) => a.vencimento.localeCompare(b.vencimento) || (a.ordem ?? 0) - (b.ordem ?? 0));
      const primeiro = ordenados[0];
      return {
        chave,
        leadId: primeiro.leadId,
        contratoId: primeiro.contratoId || null,
        contrato: contratoDe(contratosById, primeiro.contratoId),
        descricao: primeiro.contratoId ? null : primeiro.descricao || null,
        titulos: ordenados,
        totalCentavos: somaDosTitulos(ordenados),
        maisAntigo: primeiro.vencimento,
        diasAtraso: diasDeAtraso(primeiro, hoje),
      };
    })
    .sort((a, b) => a.maisAntigo.localeCompare(b.maisAntigo) || b.totalCentavos - a.totalCentavos || a.chave.localeCompare(b.chave));
}

// "A parcela venceu há 21 dias, R$ 273,90." ou "3 parcelas vencidas, a mais
// antiga há 21 dias, R$ 821,70.". Na avulsa, "cobrança".
export function fraseDoItem(item) {
  const n = item.titulos.length;
  const dias = plural(item.diasAtraso, 'dia', 'dias');
  const avulsa = !item.contratoId;
  if (n === 1) return `${avulsa ? 'A cobrança' : 'A parcela'} venceu há ${dias}, ${brl(item.totalCentavos)}.`;
  return `${n} ${avulsa ? 'cobranças vencidas' : 'parcelas vencidas'}, a mais antiga há ${dias}, ${brl(item.totalCentavos)}.`;
}

// A mensagem pronta do Conversar (decisão 8 da spec). Entra na caixa e nunca é
// enviada sozinha. Na avulsa, a descrição entra entre parênteses (decisão 5 do
// plano: "do seu Reavaliação física" não funciona).
export function mensagemDeCobranca(item, { primeiroNome = '', planoNome = '' } = {}) {
  const oi = primeiroNome ? `Oi, ${primeiroNome}! Tudo bem?` : 'Oi! Tudo bem?';
  const n = item.titulos.length;
  const total = brl(item.totalCentavos);
  const quando = ddmm(item.maisAntigo);
  let corpo;
  if (!item.contratoId) {
    const desc = planoNome || item.descricao;
    const de = desc ? ` (${desc})` : '';
    corpo = n === 1
      ? `da cobrança de ${total}${de}, que venceu em ${quando}.`
      : `das ${n} cobranças${de}, que somam ${total}. A mais antiga venceu em ${quando}.`;
  } else {
    const doPlano = planoNome ? ` do seu ${planoNome}` : '';
    corpo = n === 1
      ? `da parcela de ${total}${doPlano}, que venceu em ${quando}.`
      : `das ${n} parcelas${doPlano}, que somam ${total}. A mais antiga venceu em ${quando}.`;
  }
  return `${oi} Passando para lembrar ${corpo} Posso te ajudar a acertar?`;
}

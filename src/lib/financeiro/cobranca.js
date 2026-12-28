// src/lib/financeiro/cobranca.js
// As contas do Financeiro da academia (spec
// docs/superpowers/specs/2026-12-01-financeiro-contas-a-receber-design.md): a
// fila de cobrança, a frase e a mensagem do Conversar, o A receber por dia, o
// caixa do dia, a renegociação, a validação das três janelas e os textos da
// linha do tempo. Valores em centavos inteiros, datas em texto AAAA-MM-DD do
// dia de Brasília. Puro: só importa ./titulos.js, ./taxa.js e ../format.js, que não
// importam pacote (o cobranca.test.js confere).
import { fmtBRL } from '../format.js';
import { diasDeAtraso, FORMAS, gerarParcelas, STATUS_TITULO, totalRecebidoCentavos } from './titulos.js';
import { taxaRegistrada } from './taxa.js';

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
    // Com avulsas de descrições diferentes, nenhuma delas fala pelas outras.
    const descs = new Set(item.titulos.map((t) => t?.descricao).filter(Boolean));
    const desc = planoNome || (descs.size > 1 ? '' : [...descs][0] || item.descricao);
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

// ---- A receber por dia (aba A receber) ----

const diaSeguinte = (iso) => {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + 1)).toISOString().slice(0, 10);
};

// Os títulos em aberto agrupados pelo dia do vencimento, do mais cedo para o
// mais tarde, com o total do dia. Dentro do dia, do maior valor para o menor.
export function agruparPorVencimento(titulos, hoje) {
  const amanha = diaSeguinte(hoje);
  const dias = new Map();
  for (const t of titulos || []) {
    if (t?.status !== STATUS_TITULO.ABERTO || !ISO_RE.test(t.vencimento || '')) continue;
    if (!dias.has(t.vencimento)) dias.set(t.vencimento, []);
    dias.get(t.vencimento).push(t);
  }
  return [...dias.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([dia, lista]) => ({
      dia,
      rotulo: dia === hoje ? `Hoje, ${ddmm(dia)}` : dia === amanha ? `Amanhã, ${ddmm(dia)}` : ddmm(dia),
      totalCentavos: somaDosTitulos(lista),
      titulos: lista.slice().sort((a, b) => (Number(b.valorCentavos) || 0) - (Number(a.valorCentavos) || 0)),
    }));
}

// ---- Caixa do dia ----

const msDe = (v) => {
  if (typeof v?.toMillis === 'function') return v.toMillis();
  if (v instanceof Date) return v.getTime();
  if (typeof v?.seconds === 'number') return v.seconds * 1000;
  return 0;
};

// Os títulos pagos no dia (a consulta `recebimento.data == dia`). O desfeito
// volta a aberto e fica fora. Só relatório: não há fechamento do dia.
// `totalCentavos` é o bruto (com multa e juros); a taxa da maquininha (PR 3) é
// a gravada em cada recebimento, e o de antes dela conta 0 e entra em `semTaxa`.
export function caixaDoDia(titulosPagos) {
  const recebimentos = (titulosPagos || [])
    .filter((t) => t?.status === STATUS_TITULO.PAGO && t.recebimento)
    .sort((a, b) => msDe(b.recebimento.registradoEm) - msDe(a.recebimento.registradoEm));
  const porForma = new Map();
  const porPessoa = new Map();
  let totalCentavos = 0;
  let taxaCentavos = 0;
  let semTaxa = 0;
  for (const t of recebimentos) {
    const r = t.recebimento;
    const v = totalRecebidoCentavos(r);
    const tx = taxaRegistrada(r) ? r.taxaCentavos : 0;
    if (!taxaRegistrada(r)) semTaxa += 1;
    totalCentavos += v;
    taxaCentavos += tx;
    const f = porForma.get(r.forma) || { totalCentavos: 0, taxaCentavos: 0 };
    f.totalCentavos += v;
    f.taxaCentavos += tx;
    porForma.set(r.forma, f);
    const chave = r.porId || '';
    const p = porPessoa.get(chave) || { porId: r.porId ?? null, porNome: r.porNome || 'Sem nome', totalCentavos: 0 };
    p.totalCentavos += v;
    porPessoa.set(chave, p);
  }
  return {
    totalCentavos,
    taxaCentavos,
    liquidoCentavos: totalCentavos - taxaCentavos,
    semTaxa,
    porForma: [...porForma.entries()]
      .map(([forma, f]) => ({ forma, totalCentavos: f.totalCentavos, taxaCentavos: f.taxaCentavos, liquidoCentavos: f.totalCentavos - f.taxaCentavos }))
      .sort((a, b) => b.totalCentavos - a.totalCentavos || FORMAS.indexOf(a.forma) - FORMAS.indexOf(b.forma)),
    porPessoa: [...porPessoa.values()].sort((a, b) => b.totalCentavos - a.totalCentavos || a.porNome.localeCompare(b.porNome)),
    recebimentos,
  };
}

// ---- As três janelas ----
// Cada `problema*` devolve o texto do que falta, ou '' quando dá para gravar.
// A gravação (titulosWrites.js) confere de novo.

const MOTIVO_MAX = 200;
const problemaDoMotivo = (motivo) => {
  const m = String(motivo || '').trim();
  if (!m) return 'Escreva o motivo.';
  if (m.length > MOTIVO_MAX) return `O motivo vai até ${MOTIVO_MAX} caracteres.`;
  return '';
};

export function problemaTrocaVencimento({ titulo, para, motivo, hoje }) {
  if (titulo?.status !== STATUS_TITULO.ABERTO) return 'Essa parcela não está mais em aberto.';
  if (!ISO_RE.test(para || '')) return 'Escolha o novo vencimento.';
  if (para < hoje) return 'O novo vencimento é hoje ou depois.';
  if (para === titulo.vencimento) return 'O novo vencimento é igual ao atual.';
  return problemaDoMotivo(motivo);
}

export const RENEGOCIACAO_MAX = 24;
export const DESCONTO_SO_GESTOR = 'Só o gestor dá desconto na renegociação.';

// `podeDesconto` falso (quem não tem o Cancelar parcela, só do gestor de
// fábrica): o total novo não pode ficar abaixo do que é cancelado. O padrão é
// true para a tela que ainda não passa a permissão; a gravação (renegociar)
// sempre passa.
// A parcela da venda, a cobrança lançada à mão e a importada da Next Fit contam
// diferente na comissão por recebimento (as duas últimas ficam fora). As novas
// parcelas levam uma origem só, então a renegociação junta só parcelas da mesma.
export const ORIGENS_MISTURADAS = 'Renegocie em separado as parcelas da venda, as cobranças lançadas à mão e as trazidas da Next Fit: elas contam diferente na comissão.';
export const origemDaParcela = (t) => (t?.origem === 'nextfit' || t?.origem === 'cobranca' ? t.origem : 'venda');
export const origensMisturadas = (titulos) => new Set((titulos || []).map(origemDaParcela)).size > 1;

export function problemaRenegociacao({ titulos, totalCentavos, vezes, primeiroVencimento, motivo, hoje, podeDesconto = true }) {
  const lista = titulos || [];
  if (!lista.length) return 'Marque ao menos uma parcela.';
  if (new Set(lista.map((t) => t.id)).size !== lista.length) return 'Uma parcela foi marcada duas vezes.';
  if (lista.some((t) => t.status !== STATUS_TITULO.ABERTO)) return 'Só parcelas em aberto entram na renegociação.';
  const contratoId = lista[0].contratoId;
  if (!contratoId || lista.some((t) => t.contratoId !== contratoId)) return 'As parcelas precisam ser do mesmo contrato.';
  if (origensMisturadas(lista)) return ORIGENS_MISTURADAS;
  if (lista.length > RENEGOCIACAO_MAX) return `Marque no máximo ${RENEGOCIACAO_MAX} parcelas.`;
  if (!Number.isInteger(totalCentavos) || totalCentavos <= 0) return 'Informe o novo total.';
  if (!(Number.isInteger(vezes) && vezes >= 1 && vezes <= RENEGOCIACAO_MAX)) return `Escolha de 1 a ${RENEGOCIACAO_MAX} parcelas.`;
  if (totalCentavos < vezes) return 'Cada parcela precisa de pelo menos R$ 0,01.';
  if (!podeDesconto && totalCentavos < somaDosTitulos(lista)) return DESCONTO_SO_GESTOR;
  if (!ISO_RE.test(primeiroVencimento || '')) return 'Escolha o primeiro vencimento.';
  if (primeiroVencimento < hoje) return 'O primeiro vencimento é hoje ou depois.';
  return problemaDoMotivo(motivo);
}

// `contratoId` undefined: ainda não escolheu; null: avulsa.
export function problemaNovaCobranca({ leadId, contratoId, descricao, rotulo, valorCentavos, vencimento }) {
  if (!leadId) return 'Escolha o cliente.';
  if (!Number.isInteger(valorCentavos) || valorCentavos <= 0) return 'Informe o valor.';
  if (contratoId === undefined) return 'Escolha de qual contrato é a cobrança.';
  const desc = String(descricao || '').trim();
  if (contratoId === null && !desc) return 'Diga do que é a cobrança.';
  if (contratoId) {
    const r = String(rotulo || '').trim();
    if (!r) return 'Diga do que é a cobrança.';
    if (r.length > 40) return 'Num contrato, o nome da cobrança vai até 40 letras.';
  }
  if (desc.length > 80) return 'A descrição vai até 80 caracteres.';
  if (!ISO_RE.test(vencimento || '')) return 'Escolha o vencimento.';
  return '';
}

// ---- Renegociação ----

// As parcelas novas: a divisão da venda (gerarParcelas: partes iguais, o resto
// dos centavos na primeira, um mês entre elas), com o rótulo "Renegociação 1 de 3".
export function parcelasDaRenegociacao({ totalCentavos, vezes, primeiroVencimento }) {
  const parcelas = gerarParcelas({ totalCentavos, vezes, primeiroVencimento });
  return parcelas.map((p) => ({ ...p, rotulo: `Renegociação ${p.ordem + 1} de ${parcelas.length}` }));
}

// "3x de R$ 80,00", ou "3x (R$ 80,60 e 2x de R$ 80,58)" quando a primeira leva
// o resto dos centavos (decisão 4 do plano).
export function vezesTexto(totalCentavos, vezes) {
  // A data não entra no texto; gerarParcelas só precisa de uma.
  const p = gerarParcelas({ totalCentavos, vezes, primeiroVencimento: '2000-01-01' });
  if (p.length === 1 || p[0].valorCentavos === p[1].valorCentavos) return `${p.length}x de ${brl(p[0].valorCentavos)}`;
  return `${p.length}x (${brl(p[0].valorCentavos)} e ${p.length - 1}x de ${brl(p[1].valorCentavos)})`;
}

export const descontoDaRenegociacao = (titulos, totalCentavos) => Math.max(0, somaDosTitulos(titulos) - (Number(totalCentavos) || 0));

// ---- Textos da linha do tempo (tipo `financeiro`, balde Contrato) ----

const nomeDaCobranca = (t) => (t?.contratoId ? t.rotulo : t?.descricao || t?.rotulo || '');

export function textoDaTrocaDeVencimento({ titulo, de, para, motivo }) {
  const alvo = titulo?.contratoId && /^\d+ de \d+$/.test(titulo.rotulo || '') ? `da parcela ${titulo.rotulo}` : `de ${nomeDaCobranca(titulo)}`;
  return `Vencimento ${alvo} trocado de ${ddmm(de)} para ${ddmm(para)}. Motivo: ${motivoLimpo(motivo)}.`;
}

export function textoDaRenegociacao({ titulos, totalCentavos, vezes, primeiroVencimento, motivo }) {
  const n = (titulos || []).length;
  const quando = vezes === 1 ? 'vencendo' : 'a primeira';
  return `Renegociação de ${plural(n, 'parcela', 'parcelas')} (${brl(somaDosTitulos(titulos))}) em ${vezesTexto(totalCentavos, vezes)}, ${quando} em ${ddmm(primeiroVencimento)}. Motivo: ${motivoLimpo(motivo)}.`;
}

export function textoDaCobranca({ contratoId, descricao, rotulo, valorCentavos, vencimento }) {
  const nome = contratoId ? (descricao ? `${rotulo} (${descricao})` : rotulo) : descricao;
  return `Cobrança lançada: ${nome}, ${brl(valorCentavos)}, vence ${ddmm(vencimento)}.`;
}

// O título como a tela mostra: na avulsa, a descrição no lugar do rótulo
// "Avulsa". Só para a tela; a gravação relê o documento.
export const comNomeNaTela = (t) => (t?.contratoId || !t?.descricao ? t : { ...t, rotulo: t.descricao });

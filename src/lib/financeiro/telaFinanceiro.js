// As contas da tela Financeiro (spec 2026-12-01-financeiro-contas-a-receber,
// "A tela"): o período da aba A receber, o recorte por consultor, a ordem da
// fila com o Pular, os textos de cada título e os três números da faixa.
// Puro: só importa ../format.js e ./titulos.js, que não importam pacote. As
// datas são texto AAAA-MM-DD do calendário de Brasília (hojeEmBrasilia), e a conta entre dias
// é feita em UTC sobre o texto, para o horário de verão não mexer nela.
import { fmtBRL } from '../format.js';
import { totalRecebidoCentavos } from './titulos.js';
import { ehFit } from './fit.js';

const DIA_RE = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
const DIA_MS = 86400000;
const pad = (n) => String(n).padStart(2, '0');
const utc = (dia) => {
  const [y, m, d] = dia.split('-').map(Number);
  const t = Date.UTC(y, m - 1, d);
  return new Date(t).getUTCDate() === d ? t : NaN;
};
const doUtc = (t) => {
  const d = new Date(t);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
};

export const diaValido = (s) => typeof s === 'string' && DIA_RE.test(s) && Number.isFinite(utc(s));
export const somarDias = (dia, n) => doUtc(utc(dia) + n * DIA_MS);
export const ddmm = (dia) => (diaValido(dia) ? `${dia.slice(8, 10)}/${dia.slice(5, 7)}` : '');
export const ddmmaaaa = (dia) => (diaValido(dia) ? `${ddmm(dia)}/${dia.slice(0, 4)}` : '');
// dd/mm no ano de hoje, dd/mm/aaaa nos outros ("venceu 10/11" e "venceu 10/11/2025").
export const diaCurto = (dia, hoje) => (diaValido(dia) && diaValido(hoje) && dia.slice(0, 4) !== hoje.slice(0, 4) ? ddmmaaaa(dia) : ddmm(dia));
export const brl = (centavos) => fmtBRL((Number(centavos) || 0) / 100);
export const reaisComSinal = (centavos) => `${centavos < 0 ? '− ' : ''}${brl(Math.abs(centavos))}`;
export const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;

// ---- O período da aba A receber ----

export const PERIODOS_A_RECEBER = Object.freeze(['hoje', 'semana', 'mes']);
export const PERIODO_PADRAO = 'semana';
export const MAX_DIAS_INTERVALO = 92;
const ROTULO = Object.freeze({ hoje: 'Hoje', semana: 'Esta semana', mes: 'Este mês' });

// Motivo da recusa do intervalo livre, ou null quando ele vale. O endereço
// (screenParams) e o balão do Período usam a mesma regra.
export function recusaDoIntervalo(de, ate) {
  if (!de || !ate) return 'Escolha as duas datas.';
  if (!diaValido(de) || !diaValido(ate)) return 'Essa data não existe.';
  if (ate < de) return 'A data final vem antes da inicial.';
  if ((utc(ate) - utc(de)) / DIA_MS + 1 > MAX_DIAS_INTERVALO) return `O período vai até ${MAX_DIAS_INTERVALO} dias.`;
  return null;
}

// A semana vai de segunda a domingo; o domingo dela.
const domingoDe = (dia) => somarDias(dia, (7 - new Date(utc(dia)).getUTCDay()) % 7);
const fimDoMes = (dia) => doUtc(Date.UTC(Number(dia.slice(0, 4)), Number(dia.slice(5, 7)), 0));

// A janela de vencimento da aba. Os atalhos começam hoje (as vencidas moram na
// aba Cobrar); o intervalo que vale ganha do atalho.
export function janelaAReceber({ periodo = null, de = null, ate = null } = {}, hoje) {
  if (recusaDoIntervalo(de, ate) === null) return { tipo: 'intervalo', de, ate, rotulo: `${ddmm(de)} a ${ddmm(ate)}` };
  const p = PERIODOS_A_RECEBER.includes(periodo) ? periodo : PERIODO_PADRAO;
  const fim = p === 'hoje' ? hoje : (p === 'semana' ? domingoDe(hoje) : fimDoMes(hoje));
  return { tipo: p, de: hoje, ate: fim, rotulo: ROTULO[p] };
}

// ---- Dono, recorte e textos ----

// Quem vendeu: o consultor do contrato e, na avulsa, quem a criou (spec, "Cabeçalho").
export function donoDoTitulo(titulo, contratosById) {
  if (!titulo?.contratoId) return { id: titulo?.criadoPorId ?? null, nome: titulo?.criadoPorNome ?? null };
  const c = contratosById?.get(titulo.contratoId);
  return { id: c?.consultantId ?? null, nome: c?.consultantName ?? null };
}

// Os títulos da pílula Consultor. Sem pessoa escolhida, todos; null (carregando) segue null.
export function doRecorte(titulos, resp, contratosById) {
  if (titulos == null) return null;
  if (!resp?.length) return titulos;
  return titulos.filter((t) => resp.includes(donoDoTitulo(t, contratosById).id));
}

export function descricaoDoTitulo(t, contratosById) {
  if (ehFit(t)) return 'STRONIX Fit · mensalidade';
  if (!t?.contratoId) return `${t?.descricao || 'Cobrança'} (avulsa)`;
  return `${contratosById?.get(t.contratoId)?.planName || 'Contrato'} · ${t.rotulo}`;
}

export function descricaoDoItem(item, contratosById) {
  const lista = item?.titulos || [];
  if (!item?.contratoId) return `${lista.map((t) => t.descricao).filter(Boolean).join(', ') || 'Cobrança'} (avulsa)`;
  const plano = contratosById?.get(item.contratoId)?.planName || 'Contrato';
  return `${plano} · ${lista.length === 1 ? lista[0].rotulo : plural(lista.length, 'parcela', 'parcelas')}`;
}

// A ação aberta a partir de uma linha de título (A receber e o menu ⋯).
export const acaoDoTitulo = (tipo, t) => ({ tipo, leadId: t.leadId, contratoId: t.contratoId ?? null, tituloId: t.id, marcados: [t.id] });

// A vencida mais antiga do item, que o Receber e o Trocar vencimento usam.
export const primeiroDoItem = (item) => [...(item?.titulos || [])]
  .sort((a, b) => String(a.vencimento).localeCompare(String(b.vencimento)) || (a.ordem ?? 0) - (b.ordem ?? 0))[0] || null;

// ---- A fila ----

// O item pulado vai para o fim, na ordem em que foi pulado.
export function comPulados(itens, pulados) {
  const pulou = new Set(pulados || []);
  const fim = [...pulou].map((c) => itens.find((i) => i.chave === c)).filter(Boolean);
  return [...itens.filter((i) => !pulou.has(i.chave)), ...fim];
}

// O Agora fica parado: é o escolhido enquanto ele existe; senão, o primeiro.
export const agoraDe = (itens, chave) => (itens.length ? itens.find((i) => i.chave === chave) || itens[0] : null);

// ---- A faixa ----

const soma = (lista, valor) => (lista || []).reduce((s, t) => s + (Number(valor(t)) || 0), 0);
const CARREGANDO = Object.freeze({ valor: '…', sub: '', tom: null });

// Os três números. `totais` é o do useTotaisAReceber (null carregando,
// { erro: true } na falha), que soma tudo o que está em aberto: o vencido sai
// dele, porque tem número próprio ao lado (Johnny, 27/12/2026). Com o Consultor escolhido (`filtrado`), o A
// receber soma a lista do período, porque a soma do servidor não sabe o dono
// do contrato.
export function numerosDaFaixa({ totais, vencidas, periodo, pagosHoje, filtrado, rotuloPeriodo }) {
  let receber = CARREGANDO;
  if (filtrado) {
    if (periodo) receber = { valor: brl(soma(periodo, (t) => t.valorCentavos)), sub: `${plural(periodo.length, 'parcela', 'parcelas')}, ${String(rotuloPeriodo).toLowerCase()}`, tom: periodo.length ? 'aberto' : null };
  } else if (totais?.erro) {
    receber = { valor: '—', sub: 'Não deu para somar agora', tom: null };
  } else if (totais && vencidas) {
    const qtd = Math.max(0, totais.qtd - vencidas.length);
    receber = { valor: brl(Math.max(0, totais.centavos - soma(vencidas, (t) => t.valorCentavos))), sub: qtd ? `${plural(qtd, 'parcela', 'parcelas')} no prazo` : 'Nada a vencer', tom: qtd ? 'aberto' : null };
  }
  const clientes = new Set((vencidas || []).map((t) => t.leadId)).size;
  const vencido = vencidas
    ? { valor: brl(soma(vencidas, (t) => t.valorCentavos)), sub: vencidas.length ? plural(clientes, 'cliente', 'clientes') : 'Nada vencido', tom: vencidas.length ? 'ruim' : null }
    : CARREGANDO;
  const hoje = pagosHoje
    ? { valor: brl(soma(pagosHoje, (t) => totalRecebidoCentavos(t.recebimento))), sub: plural(pagosHoje.length, 'recebimento', 'recebimentos'), tom: pagosHoje.length ? 'bom' : null }
    : CARREGANDO;
  return [
    { key: 'receber', label: 'A receber', ...receber },
    { key: 'vencido', label: 'Vencido', ...vencido },
    { key: 'hoje', label: 'Entrou hoje', ...hoje },
  ];
}

// O texto que muda quando as listas ao vivo mudam (id, situação e valor de cada
// título), para a soma do servidor ser relida quando outra aba ou pessoa grava.
// null enquanto alguma lista não chegou.
export function assinaturaDasListas(...listas) {
  if (listas.some((l) => l == null)) return null;
  return listas.map((l) => l.map((t) => `${t.id}:${t.status}:${t.valorCentavos}`).sort().join(',')).join('|');
}

// As listas longas mostram 50 linhas por vez, e o "Mostrar mais" soma outras 50.
export const LIMITE_LISTA = 50;

// Os grupos de dia da aba A receber cortados nas primeiras `limite` parcelas,
// na ordem em que aparecem. O total do dia fica o do dia inteiro. `ocultos` é
// quantas ficaram de fora.
export function cortarGrupos(grupos, limite) {
  let resta = limite;
  let total = 0;
  const out = [];
  for (const g of grupos || []) {
    total += g.titulos.length;
    if (resta <= 0) continue;
    const parte = g.titulos.slice(0, resta);
    resta -= parte.length;
    out.push(parte.length === g.titulos.length ? g : { ...g, titulos: parte });
  }
  return { grupos: out, ocultos: Math.max(0, total - limite) };
}

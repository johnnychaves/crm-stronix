// A automação de mensagem: o rascunho do editor, a validação, o que se grava e
// os textos da lista. Puro (só importa o catálogo e o texto), a api/ lê.
//
// As chaves gravadas são as da regra de stronix_mensagens_automacoes
// (mensagensRules.test.js): mudou aqui, muda a regra e publica antes do merge.
import { CANAIS, GATILHOS, NOME_DO_CANAL, gatilhoDe } from './catalogo.js';
import { variaveisDesconhecidas } from './texto.js';

export const NOME_MAX = 80;
export const TEXTO_MAX = Object.freeze({ app: 240, zap: 1500, email: 4000, assunto: 120 });
export const DIAS_POR_AUTOMACAO = 3;
const HORA_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;

export const TEXTOS_VAZIOS = Object.freeze({ app: '', zap: '', email: '', assunto: '' });

// O que o gatilho aceita no "Para quem". Ausente vale o padrão.
export const PUBLICO_PADRAO = Object.freeze({
  parcela_vencimento: Object.freeze({ soDeContrato: false }),
  contrato_venda: Object.freeze({ venda: 'nova' }),
});
export const VENDAS = Object.freeze(['nova', 'renovacao', 'todas']);
export const publicoPadrao = (gatilho) => ({ ...(PUBLICO_PADRAO[gatilho] || {}) });

// O "quando" que o gatilho começa: o primeiro que ele aceita.
export function quandoPadrao(gatilho) {
  const gt = gatilhoDe(gatilho);
  const referencia = gt?.referencias[0] ?? null;
  if (referencia === 'fato') return { referencia, dias: [], hora: null };
  if (referencia === 'no_dia') return { referencia, dias: [0], hora: '09:00' };
  return { referencia, dias: referencia ? [1] : [], hora: '09:00' };
}

export function rascunhoEmBranco() {
  return { nome: '', gatilho: null, quando: { referencia: null, dias: [], hora: '09:00' }, publico: {}, canais: [], textos: { ...TEXTOS_VAZIOS }, modeloId: null };
}

export function rascunhoDoModelo(modelo) {
  return {
    nome: modelo.nome,
    gatilho: modelo.gatilho,
    quando: { referencia: modelo.quando.referencia, dias: [...modelo.quando.dias], hora: modelo.quando.hora },
    publico: { ...publicoPadrao(modelo.gatilho), ...modelo.publico },
    canais: [...modelo.canais],
    textos: { ...TEXTOS_VAZIOS, ...modelo.textos },
    modeloId: modelo.id,
  };
}

// O rascunho de uma automação gravada, para o editor.
export function rascunhoDaAutomacao(a) {
  const quando = a?.quando || {};
  return {
    nome: a?.nome ?? '',
    gatilho: GATILHOS[a?.gatilho] ? a.gatilho : null,
    quando: { referencia: quando.referencia ?? null, dias: Array.isArray(quando.dias) ? [...quando.dias] : [], hora: quando.hora ?? null },
    publico: { ...publicoPadrao(a?.gatilho), ...(a?.publico || {}) },
    canais: CANAIS.filter((c) => (a?.canais || []).includes(c)),
    textos: { ...TEXTOS_VAZIOS, ...(a?.textos || {}) },
    modeloId: a?.modeloId ?? null,
  };
}

// Trocar o gatilho leva o "quando" e o "para quem" ao padrão dele. O nome, os
// canais e os textos ficam.
export function trocarGatilho(r, gatilho) {
  return { ...r, gatilho, quando: quandoPadrao(gatilho), publico: publicoPadrao(gatilho) };
}

export function trocarReferencia(r, referencia) {
  const dias = referencia === 'no_dia' ? [0] : referencia === 'fato' ? [] : (r.quando.dias.filter((d) => d > 0).length ? r.quando.dias.filter((d) => d > 0) : [1]);
  return { ...r, quando: { referencia, dias, hora: referencia === 'fato' ? null : (r.quando.hora || '09:00') } };
}

export const horaValida = (h) => HORA_RE.test(String(h ?? ''));
const minutos = (h) => { const [hh, mm] = h.split(':').map(Number); return hh * 60 + mm; };

// O que impede gravar, com o campo do editor, ou null. `ajustes` (opcional)
// confere o horário contra a janela da academia.
export function problemaDaAutomacao(r, ajustes = null) {
  const nome = String(r?.nome ?? '').trim();
  if (!nome) return { campo: 'nome', texto: 'Dê um nome à automação.' };
  if (nome.length > NOME_MAX) return { campo: 'nome', texto: `O nome passa de ${NOME_MAX} letras.` };
  const gt = gatilhoDe(r.gatilho);
  if (!gt) return { campo: 'gatilho', texto: 'Escolha o que dispara a mensagem.' };
  const { referencia, dias, hora } = r.quando || {};
  if (!gt.referencias.includes(referencia)) return { campo: 'quando', texto: 'Escolha quando a mensagem sai.' };
  if (referencia === 'antes' || referencia === 'depois') {
    if (!Array.isArray(dias) || !dias.length) return { campo: 'quando', texto: 'Diga quantos dias.' };
    if (dias.length > DIAS_POR_AUTOMACAO) return { campo: 'quando', texto: `No máximo ${DIAS_POR_AUTOMACAO} dias por automação.` };
    if (dias.some((d) => !Number.isInteger(d) || d < 1 || d > gt.diasMax)) return { campo: 'quando', texto: `Os dias vão de 1 a ${gt.diasMax}.` };
    if (new Set(dias).size !== dias.length) return { campo: 'quando', texto: 'Tem dia repetido.' };
  }
  if (referencia !== 'fato') {
    if (!horaValida(hora)) return { campo: 'quando', texto: 'Escolha o horário.' };
    if (ajustes && (minutos(hora) < minutos(ajustes.horaInicio) || minutos(hora) > minutos(ajustes.horaFim))) {
      return { campo: 'quando', texto: `O horário fica entre ${ajustes.horaInicio} e ${ajustes.horaFim} (aba Ajustes).` };
    }
  }
  if (r.gatilho === 'contrato_venda' && !VENDAS.includes(r.publico?.venda)) return { campo: 'publico', texto: 'Escolha quais vendas recebem.' };
  const canais = CANAIS.filter((c) => (r.canais || []).includes(c));
  if (!canais.length) return { campo: 'canais', texto: 'Marque ao menos um canal.' };
  for (const c of canais) {
    const texto = String(r.textos?.[c] ?? '').trim();
    if (!texto) return { campo: `texto-${c}`, texto: `Escreva o texto do ${NOME_DO_CANAL[c]}.` };
    if (texto.length > TEXTO_MAX[c]) return { campo: `texto-${c}`, texto: `O texto do ${NOME_DO_CANAL[c]} passa de ${TEXTO_MAX[c]} letras.` };
    const erradas = variaveisDesconhecidas(texto, r.gatilho);
    if (erradas.length) return { campo: `texto-${c}`, texto: `O texto do ${NOME_DO_CANAL[c]} tem [${erradas[0]}], que esta automação não conhece.` };
  }
  if (canais.includes('email')) {
    const assunto = String(r.textos?.assunto ?? '').trim();
    if (!assunto) return { campo: 'texto-email', texto: 'Escreva o assunto do e-mail.' };
    if (assunto.length > TEXTO_MAX.assunto) return { campo: 'texto-email', texto: `O assunto passa de ${TEXTO_MAX.assunto} letras.` };
    const erradas = variaveisDesconhecidas(assunto, r.gatilho);
    if (erradas.length) return { campo: 'texto-email', texto: `O assunto tem [${erradas[0]}], que esta automação não conhece.` };
  }
  return null;
}

// O que falta, para o rodapé do editor ("Falta: nome, quando e um canal.").
export function faltaTexto(r) {
  const falta = [];
  if (!String(r?.nome ?? '').trim()) falta.push('nome');
  if (!gatilhoDe(r?.gatilho)) falta.push('o que dispara');
  if (!(r?.canais || []).length) falta.push('um canal');
  if (!falta.length) return null;
  const ultima = falta.pop();
  return `Falta: ${falta.length ? `${falta.join(', ')} e ${ultima}` : ultima}.`;
}

// Os campos da automação que vão ao banco (sem quem, quando e tenant).
export function camposParaGravar(r) {
  const canais = CANAIS.filter((c) => (r.canais || []).includes(c));
  const referencia = r.quando.referencia;
  const dias = referencia === 'antes' || referencia === 'depois' ? [...r.quando.dias].sort((a, b) => a - b) : referencia === 'no_dia' ? [0] : [];
  const publico = r.gatilho === 'parcela_vencimento'
    ? { soDeContrato: r.publico?.soDeContrato === true }
    : r.gatilho === 'contrato_venda' ? { venda: r.publico.venda } : {};
  const t = (x, max) => String(x ?? '').trim().slice(0, max);
  return {
    nome: String(r.nome).trim(),
    gatilho: r.gatilho,
    tipo: gatilhoDe(r.gatilho).tipo,
    quando: { referencia, dias, hora: referencia === 'fato' ? null : r.quando.hora },
    publico,
    canais,
    textos: { app: t(r.textos.app, TEXTO_MAX.app), zap: t(r.textos.zap, TEXTO_MAX.zap), email: t(r.textos.email, TEXTO_MAX.email), assunto: t(r.textos.assunto, TEXTO_MAX.assunto) },
    modeloId: r.modeloId ?? null,
  };
}

const NO_DIA = Object.freeze({
  parcela_vencimento: 'No dia do vencimento',
  contrato_fim: 'No dia do fim do contrato',
  trancamento_volta: 'No dia da volta',
  aniversario: 'No dia do aniversário',
  tempo_de_casa: 'No dia em que completa mais um ano',
});
const NO_FATO = Object.freeze({
  parcela_recebida: 'Na hora em que a parcela é recebida',
  contrato_venda: 'Na hora da venda',
});

const listaDeDias = (dias) => {
  const d = [...dias].sort((a, b) => a - b);
  const nums = d.length > 1 ? `${d.slice(0, -1).join(', ')} e ${d[d.length - 1]}` : String(d[0]);
  return `${nums} ${d.length === 1 && d[0] === 1 ? 'dia' : 'dias'}`;
};

// "3 dias antes do vencimento, às 09:00", "3 e 10 dias depois do vencimento,
// às 10:00", "No dia do aniversário, às 08:30", "Na hora da venda".
export function quandoTexto(a) {
  const gt = gatilhoDe(a?.gatilho);
  const q = a?.quando || {};
  if (!gt || !q.referencia) return '';
  if (q.referencia === 'fato') return NO_FATO[a.gatilho] || 'Na hora do fato';
  const hora = horaValida(q.hora) ? `, às ${q.hora}` : '';
  if (q.referencia === 'no_dia') return `${NO_DIA[a.gatilho] || 'No dia'}${hora}`;
  if (!q.dias?.length) return '';
  return `${listaDeDias(q.dias)} ${q.referencia === 'antes' ? 'antes' : 'depois'} ${gt.base}${hora}`;
}

// As automações agrupadas para a lista, na ordem do catálogo e, no grupo, pelo nome.
export function automacoesPorGrupo(automacoes, grupos) {
  return grupos
    .map((g) => ({
      ...g,
      itens: automacoes
        .filter((a) => gatilhoDe(a.gatilho)?.grupo === g.id)
        .sort((x, y) => String(x.nome).localeCompare(String(y.nome), 'pt-BR')),
    }))
    .filter((g) => g.itens.length);
}

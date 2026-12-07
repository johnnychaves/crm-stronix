// src/lib/agenda/ocupacao.js
// A conta pura da Ocupação: quanto das vagas da semana está tomado, por modalidade.
// Spec: docs/superpowers/specs/2026-12-03-agendas-design.md (seção 10).
import { instanteDaAula } from './semana.js';

const lista = (v) => (Array.isArray(v) ? v : []);
const OCUPA = new Set(['marcada', 'presente', 'faltou']);
const pctDe = (tomadas, vagas) => (vagas > 0 ? Math.round((tomadas / vagas) * 100) : 0);
// Compara em inteiros para 69,9% não virar 70% por arredondamento.
const nivelDe = (tomadas, vagas) => (vagas <= 0 || tomadas * 100 < vagas * 70 ? 'livre' : tomadas >= vagas ? 'lotada' : 'quase');
const razao = (a) => (a.vagas > 0 ? a.tomadas / a.vagas : 0);
const porDiaEHora = (a, b) => a.dia.localeCompare(b.dia) || String(a.inicio).localeCompare(String(b.inicio));

function resumoDaAula(a) {
  const vagas = Number(a.vagas) || 0;
  const tomadas = Number(a.ocupadas) || 0;
  return { chave: a.chave, dia: a.dia, diaSemana: a.diaSemana, inicio: a.inicio, duracaoMin: a.duracaoMin, vagas, tomadas, pct: pctDe(tomadas, vagas) };
}

// Passou como na Agenda: o fim da aula (início mais a duração) já chegou.
const jaPassou = (a, agora) => {
  if (!agora) return false;
  const inicio = instanteDaAula(a.dia, a.inicio);
  return inicio ? inicio.getTime() + (Number(a.duracaoMin) || 60) * 60_000 <= agora.getTime() : false;
};

function entradaDe(modalidadeId, aulas, agora) {
  const itens = aulas.map(resumoDaAula);
  const vagas = itens.reduce((s, a) => s + a.vagas, 0);
  const tomadas = itens.reduce((s, a) => s + a.tomadas, 0);
  const reservas = aulas.flatMap((a) => lista(a.reservas)).filter((r) => OCUPA.has(r?.status) && !r.fora);
  const fixas = reservas.filter((r) => r.origem === 'fixo').length;

  // O quadro é por hora cheia: "18:30" cai na célula das 18. As aulas chegam
  // em ordem de início, então a primeira de cada célula dá a chave.
  const celulas = new Map();
  for (const a of [...itens].sort(porDiaEHora)) {
    const hora = String(a.inicio ?? '').slice(0, 2);
    const k = `${a.diaSemana}_${hora}`;
    const c = celulas.get(k) ?? { diaSemana: a.diaSemana, hora, vagas: 0, tomadas: 0, chave: a.chave };
    c.vagas += a.vagas;
    c.tomadas += a.tomadas;
    celulas.set(k, c);
  }

  return {
    modalidadeId, vagas, tomadas, fixas, avulsas: reservas.length - fixas, pct: pctDe(tomadas, vagas),
    maisCheios: itens.filter((a) => a.tomadas > 0)
      .sort((a, b) => razao(b) - razao(a) || b.tomadas - a.tomadas || porDiaEHora(a, b))
      .slice(0, 3),
    // Aula que já passou não tem vaga para oferecer; sem nenhuma pela frente, o bloco some.
    comMaisVaga: itens.filter((a) => a.vagas > a.tomadas && !jaPassou(a, agora))
      .sort((a, b) => (b.vagas - b.tomadas) - (a.vagas - a.tomadas) || porDiaEHora(a, b))
      .slice(0, 3),
    celulas: [...celulas.values()].map((c) => ({ ...c, nivel: nivelDe(c.tomadas, c.vagas) })),
  };
}

// `modalities` define a ordem; aula de modalidade que não está na lista vai no fim.
// `agora` (opcional) tira do "Com mais vaga" as aulas que já passaram.
export function ocupacaoDaSemana({ aulas, modalities, agora = null } = {}) {
  const validas = lista(aulas).filter((a) => a && a.status !== 'cancelada');
  const ids = lista(modalities).map((m) => m.id);
  const extras = [...new Set(validas.map((a) => a.modalidadeId ?? null).filter((id) => !ids.includes(id)))];
  return [...ids, ...extras]
    .map((id) => [id, validas.filter((a) => (a.modalidadeId ?? null) === id)])
    .filter(([, as]) => as.length)
    .map(([id, as]) => entradaDe(id, as, agora));
}

// As cores dos três níveis no mapa da tela Ocupação. `mistura` é quanto da cor
// cheia da modalidade (--m) entra no fundo, sobre o cartão; `fundo: 'mt'` é o
// tom escuro da modalidade sólido. `texto` diz a cor do número: 'mt' (o tom
// escuro no claro e o --mtd no escuro), 'foreground' ou 'branco'. O
// ocupacaoContraste.test.js refaz a conta de 4,5:1 com estes valores.
export const CORES_DA_OCUPACAO = Object.freeze({
  livre: Object.freeze({ mistura: 12, texto: 'mt' }),
  quase: Object.freeze({ mistura: 30, texto: 'foreground' }),
  lotada: Object.freeze({ fundo: 'mt', texto: 'branco' }),
});

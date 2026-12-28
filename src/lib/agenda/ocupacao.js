// src/lib/agenda/ocupacao.js
// A conta pura da Ocupação: quanto das vagas da semana está tomado, por modalidade.
// Spec: docs/superpowers/specs/2026-12-03-agendas-design.md (seção 10).
import { instanteDaAula } from './semana.js';

const lista = (v) => (Array.isArray(v) ? v : []);
const queValem = (aulas) => lista(aulas).filter((a) => a && a.status !== 'cancelada');
const OCUPA = new Set(['marcada', 'presente', 'faltou']);
const pctDe = (tomadas, vagas) => (vagas > 0 ? Math.round((tomadas / vagas) * 100) : 0);
const razao = (a) => (a.vagas > 0 ? a.tomadas / a.vagas : 0);
const porDiaEHora = (a, b) => a.dia.localeCompare(b.dia) || String(a.inicio).localeCompare(String(b.inicio));

function resumoDaAula(a) {
  const vagas = Number(a.vagas) || 0;
  const tomadas = Number(a.ocupadas) || 0;
  return { chave: a.chave, modalidadeId: a.modalidadeId ?? null, dia: a.dia, diaSemana: a.diaSemana, inicio: a.inicio, duracaoMin: a.duracaoMin, vagas, tomadas, pct: pctDe(tomadas, vagas) };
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

  return {
    modalidadeId, vagas, tomadas, fixas, avulsas: reservas.length - fixas, pct: pctDe(tomadas, vagas),
    maisCheios: itens.filter((a) => a.tomadas > 0)
      .sort((a, b) => razao(b) - razao(a) || b.tomadas - a.tomadas || porDiaEHora(a, b))
      .slice(0, 3),
    // Aula que já passou não tem vaga para oferecer; sem nenhuma pela frente, o bloco some.
    comMaisVaga: itens.filter((a) => a.vagas > a.tomadas && !jaPassou(a, agora))
      .sort((a, b) => (b.vagas - b.tomadas) - (a.vagas - a.tomadas) || porDiaEHora(a, b))
      .slice(0, 3),
  };
}

// A semana inteira numa conta só, sem separar por modalidade.
export const ocupacaoDasAulas = (aulas, agora = null) => entradaDe(null, queValem(aulas), agora);

// `modalities` define a ordem; aula de modalidade que não está na lista vai no fim.
// `agora` (opcional) tira do "Com mais vaga" as aulas que já passaram.
export function ocupacaoDaSemana({ aulas, modalities, agora = null } = {}) {
  const validas = queValem(aulas);
  const ids = lista(modalities).map((m) => m.id);
  const extras = [...new Set(validas.map((a) => a.modalidadeId ?? null).filter((id) => !ids.includes(id)))];
  return [...ids, ...extras]
    .map((id) => [id, validas.filter((a) => (a.modalidadeId ?? null) === id)])
    .filter(([, as]) => as.length)
    .map(([id, as]) => entradaDe(id, as, agora));
}

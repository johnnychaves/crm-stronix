// Os times da Comunidade (Johnny, 24/12/2026): Manhã, Tarde e Noite disputam a
// semana. Cada aluno está no turno em que mais treina, e ganha o time que mais
// passar da própria semana normal. Assim o time menor disputa de igual para
// igual. Tudo sai da catraca. Puro: a api/ lê.
import { somarDias } from '../faltosos/dias.js';
import { segundaDe, TETO_DA_SEMANA } from './contas.js';

export const TIMES = Object.freeze(['manha', 'tarde', 'noite']);
// O turno de cada um sai das últimas 8 semanas, e a semana normal do time, das
// últimas 4 em que a academia teve treino.
export const SEMANAS_DO_TURNO = 8;
export const SEMANAS_DA_MEDIA = 4;
// Time com menos treinos que isso na semana normal não disputa: dois ou três
// alunos decidiriam tudo.
export const NORMAL_MINIMO = 10;

export function turnoDaHora(hora) {
  const m = /^(\d{2}):(\d{2})$/.exec(hora ?? '');
  if (!m || Number(m[1]) > 23) return null;
  if (Number(m[1]) < 12) return 'manha';
  return Number(m[1]) < 18 ? 'tarde' : 'noite';
}

// O turno com mais treinos. No empate, o do treino mais novo.
export function timeDoAluno(horas) {
  const conta = new Map();
  for (const [dia, hora] of Object.entries(horas ?? {}).sort(([a], [b]) => (a < b ? -1 : 1))) {
    const t = turnoDaHora(hora);
    if (t) conta.set(t, { n: (conta.get(t)?.n ?? 0) + 1, dia });
  }
  return [...conta].sort(([, a], [, b]) => b.n - a.n || (a.dia < b.dia ? 1 : -1))[0]?.[0] ?? null;
}

const zerado = () => Object.fromEntries(TIMES.map((t) => [t, 0]));

// Os treinos de cada pessoa numa semana, até o teto.
function treinosNaSemana(horas, seg) {
  const fim = somarDias(seg, 6);
  return Math.min(TETO_DA_SEMANA, Object.keys(horas).filter((d) => d >= seg && d <= fim).length);
}
function somaPorTime(pessoas, timeDe, seg) {
  const soma = zerado();
  for (const { id, horas } of pessoas) if (timeDe[id]) soma[timeDe[id]] += treinosNaSemana(horas, seg);
  return soma;
}
const total = (soma) => TIMES.reduce((s, t) => s + soma[t], 0);
const media = (somas) => Object.fromEntries(TIMES.map((t) => [t, Math.round((somas.reduce((s, x) => s + x[t], 0) / somas.length) * 10) / 10]));

// Os times que podem disputar, com quanto cada um fez da própria semana normal.
// Vazio quando não há disputa: menos de dois times de verdade.
export function placar(feitos, normal) {
  const lista = TIMES.filter((t) => (normal?.[t] ?? 0) >= NORMAL_MINIMO).map((id) => ({ id, feitos: feitos[id], normal: normal[id] }));
  return lista.length >= 2 ? lista : [];
}
const parte = (t) => t.feitos / t.normal;

// O que vale a semana inteira e é contado uma vez, na segunda: o time de cada
// um, a semana normal de cada time e quem ganhou a semana passada. `pessoas` são
// { id, horas: { dia: 'HH:MM' } } dos alunos de agora.
export function abrirSemana({ pessoas, seg }) {
  const desde = somarDias(seg, -7 * SEMANAS_DO_TURNO);
  const timeDe = {};
  for (const { id, horas } of pessoas) {
    const t = timeDoAluno(Object.fromEntries(Object.entries(horas).filter(([d]) => d >= desde && d < seg)));
    if (t) timeDe[id] = t;
  }
  // Da mais nova para a mais velha. A semana sem treino nenhum (antes da catraca,
  // academia fechada) não entra na média.
  const somas = Array.from({ length: SEMANAS_DO_TURNO }, (_, i) => somaPorTime(pessoas, timeDe, somarDias(seg, -7 * (i + 1))));
  const daMedia = (de) => somas.slice(de).filter(total).slice(0, SEMANAS_DA_MEDIA);
  const atuais = daMedia(0);
  const antes = daMedia(1);
  const passada = total(somas[0]) && antes.length >= 2 ? placar(somas[0], media(antes)) : [];
  const [primeiro, segundo] = [...passada].sort((a, b) => parte(b) - parte(a));
  return {
    timeDe,
    normal: atuais.length >= 2 ? media(atuais) : zerado(),
    venceu: primeiro && parte(primeiro) > parte(segundo) ? primeiro.id : null,
  };
}

// A semana de agora: quantos treinos cada time já fez. Quem começou a treinar
// nesta semana entra no turno do primeiro treino e soma para ele.
export function contarSemana({ pessoas, timeDe, hoje }) {
  const seg = segundaDe(hoje);
  const feitos = zerado();
  const novos = {};
  const dias = {};
  for (const { id, horas } of pessoas) {
    const n = treinosNaSemana(horas, seg);
    if (!n) continue;
    const primeiro = Object.keys(horas).filter((d) => d >= seg).sort()[0];
    const time = timeDe[id] ?? turnoDaHora(horas[primeiro]);
    if (!time) continue;
    if (!timeDe[id]) novos[id] = time;
    feitos[time] += n;
    dias[id] = n;
  }
  return { feitos, novos, dias };
}

// O que vai ao app. A soma guardada pode ter alguns minutos: o treino da própria
// pessoa entra na hora.
export function disputaDaPessoa({ abertura, semana, leadId, horas, hoje }) {
  const seg = segundaDe(hoje);
  const minhas = contarSemana({ pessoas: [{ id: leadId, horas }], timeDe: { ...abertura.timeDe, ...semana.novos }, hoje });
  const meu = abertura.timeDe[leadId] ?? semana.novos[leadId] ?? minhas.novos[leadId] ?? null;
  const feitos = { ...semana.feitos };
  if (meu) feitos[meu] += Math.max(0, (minhas.dias[leadId] ?? 0) - (semana.dias[leadId] ?? 0));
  const lista = placar(feitos, abertura.normal);
  if (!lista.length) return null;
  return { ate: somarDias(seg, 6), meu: lista.some((t) => t.id === meu) ? meu : null, placar: lista, venceu: abertura.venceu };
}

// Os treinos por semana de uma pessoa, para a dupla: { '2027-01-11': 2 }. Aqui
// não há teto, porque cada um cumpre a própria meta.
export function treinosPorSemana(dias, { hoje, semanas }) {
  const seg = segundaDe(hoje);
  const todos = new Set(dias);
  return Object.fromEntries(Array.from({ length: semanas }, (_, i) => {
    const s = somarDias(seg, -7 * i);
    const fim = somarDias(s, 6);
    return [s, [...todos].filter((d) => d >= s && d <= fim && d <= hoje).length];
  }));
}

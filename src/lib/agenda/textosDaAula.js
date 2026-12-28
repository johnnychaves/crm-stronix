// Os textos de uma reserva da Agenda: quando foi, como saiu e o detalhe de quem
// entrou como reposição, exceção ou pela fila. Puro.
import { ddmm, diaEmBrasilia, somarDias } from '../faltosos/dias.js';
import { horaDeBrasilia } from '../../../api/_horarioDeBrasilia.js';

export const comPonto = (t) => (/[.!?]$/.test(t) ? t : `${t}.`);
const instanteDe = (v) => {
  const t = typeof v?.toDate === 'function' ? v.toDate() : v ? new Date(v) : null;
  return t && Number.isFinite(t.getTime()) ? t : null;
};
export const quandoFoi = (v) => { const t = instanteDe(v); return t ? `${ddmm(diaEmBrasilia(t))} às ${horaDeBrasilia(t)}` : null; };

export function quandoCancelou(r) {
  const quando = quandoFoi(r.canceladaEm);
  if (r.canceladaComo === 'trancado') return `${quando ? `Saiu em ${quando}` : 'Saiu'}: contrato trancado.`;
  if (r.canceladaComo === 'sem-contrato' || r.canceladaComo === 'contrato') return `${quando ? `Saiu em ${quando}` : 'Saiu'}: sem contrato.`;
  if (r.canceladaComo === 'reagendada') return `${quando ? `Reagendou em ${quando}` : 'Reagendou'} para outro horário.`;
  return `${quando ? `Cancelou em ${quando}` : 'Cancelou'}, ${r.canceladaNoPrazo === false ? 'fora do prazo' : 'no prazo'}.`;
}

export const detalheDaReserva = (r) => [
  r.origem === 'reposicao' ? ({ academia: 'Com crédito da academia.', fixo: 'Com crédito do horário fixo.' }[r.creditoUsado] ?? 'Com crédito de reposição.') : null,
  r.excecao?.motivo ? `Exceção: ${comPonto(r.excecao.motivo)}` : null,
  r.daFila ? 'Entrou pela fila.' : null,
].filter(Boolean).join(' ');

const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
// "7 a 13 de dezembro", ou "29 de dezembro a 4 de janeiro" quando a semana vira o mês.
export function semanaPorExtenso(segunda) {
  const fim = somarDias(segunda, 6);
  const d = (s) => Number(s.slice(8, 10));
  const m = (s) => MESES[Number(s.slice(5, 7)) - 1];
  return m(segunda) === m(fim) ? `${d(segunda)} a ${d(fim)} de ${m(fim)}` : `${d(segunda)} de ${m(segunda)} a ${d(fim)} de ${m(fim)}`;
}

// src/lib/agenda/quadro.js
// A conta pura do quadro da semana da Grade de horários: a cor de cada
// modalidade, a faixa de horas que o quadro mostra e o aviso de professor em
// duas aulas ao mesmo tempo, as variáveis de cor da faixa e a prévia do
// "Adicionar vários". Só importa a conta pura da grade.
import { gerarHorarios } from './grades.js';

// Decisão do PR da tela (03/12/2026): Pilates verde-água, Funcional rosa,
// Musculação violeta. Modalidade é cadastro livre, então o nome é procurado
// sem acento e sem caixa, e as outras pegam a reserva pela ordem. `texto` é o
// texto no claro e `escuro`, o tom 300 para o texto no escuro, porque a cor
// cheia fica abaixo de 4,5:1 sobre o fundo escuro.
const CORES = [
  ['pilates', { cor: '#14B8A6', texto: '#0F766E', escuro: '#5EEAD4' }],
  ['funcional', { cor: '#F43F5E', texto: '#BE123C', escuro: '#FDA4AF' }],
  ['musculacao', { cor: '#8B5CF6', texto: '#6D28D9', escuro: '#C4B5FD' }],
];
const RESERVA = [
  { cor: '#0EA5E9', texto: '#0369A1', escuro: '#7DD3FC' },
  { cor: '#F59E0B', texto: '#B45309', escuro: '#FCD34D' },
  { cor: '#64748B', texto: '#334155', escuro: '#CBD5E1' },
];
const SEM_MODALIDADE = { cor: '#64748B', texto: '#334155', escuro: '#CBD5E1' };

const semAcento = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toLowerCase();

// `indice` é a posição da modalidade no cadastro, para a reserva não mudar de cor
// quando outra modalidade ganha grade.
export function corDaModalidade(nome, indice = 0) {
  const n = semAcento(nome);
  const achada = n && CORES.find(([chave]) => n.includes(chave));
  if (achada) return achada[1];
  const i = Number.isInteger(indice) && indice >= 0 ? indice : 0;
  return RESERVA[i % RESERVA.length];
}

const minutos = (hhmm) => {
  const m = /^(\d{2}):(\d{2})$/.exec(String(hhmm ?? ''));
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
};
const duracao = (h) => {
  const d = Number(h?.duracaoMin);
  return Number.isFinite(d) && d > 0 ? d : 60;
};
export const inicioEmMinutos = minutos;
export const duracaoDoHorario = duracao;

// { de, ate } em horas cheias: das 6h às 22h, e mais largo se alguma aula sair disso.
export function faixaDoQuadro(horarios) {
  let de = 6;
  let ate = 22;
  for (const h of Array.isArray(horarios) ? horarios : []) {
    const ini = minutos(h?.inicio);
    if (ini == null) continue;
    de = Math.min(de, Math.floor(ini / 60));
    ate = Math.max(ate, Math.min(24, Math.ceil((ini + duracao(h)) / 60)));
  }
  return { de, ate };
}

// O primeiro horário do rascunho que bate com outra grade do mesmo professor,
// no mesmo dia e com as aulas se cruzando: { horario, grade, outro } ou null.
export function conflitoDeProfessor(rascunho, grades) {
  const prof = rascunho?.professorId;
  if (!prof) return null;
  const outras = (Array.isArray(grades) ? grades : []).filter((g) => g && g.id !== rascunho.id && g.professorId === prof && g.ativo !== false);
  for (const h of Array.isArray(rascunho.horarios) ? rascunho.horarios : []) {
    const ini = minutos(h.inicio);
    if (ini == null) continue;
    const fim = ini + duracao(h);
    for (const g of outras) {
      for (const o of Array.isArray(g.horarios) ? g.horarios : []) {
        const oIni = minutos(o.inicio);
        if (oIni == null || Number(o.diaSemana) !== Number(h.diaSemana)) continue;
        if (oIni < fim && ini < oIni + duracao(o)) return { horario: h, grade: g, outro: o };
      }
    }
  }
  return null;
}

// As variáveis de cor da faixa: --m (a cor), --mt e --mtd (o texto no claro e
// no escuro) e os fundos.
export function estiloDaModalidade(modalidadeId, modalities) {
  const lista = Array.isArray(modalities) ? modalities : [];
  const i = lista.findIndex((m) => m.id === modalidadeId);
  const { cor, texto, escuro } = i >= 0 ? corDaModalidade(lista[i].name, i) : SEM_MODALIDADE;
  return { '--m': cor, '--mt': texto, '--mtd': escuro, '--mbg': `${cor}24`, '--mbg2': `${cor}4D` };
}

// O padrão do "Adicionar vários" da gaveta.
export const ADD_PADRAO = Object.freeze({ dias: [], de: '06:00', ate: '12:00', intervaloMin: '60', duracaoMin: '50', vagas: '', vagasExperimental: '0' });

const inteiro = (v) => /^\s*\d+\s*$/.test(String(v ?? ''));

// As aulas que o "Adicionar vários" acrescentaria agora, sem as que já existem.
export function previaDaEdicao(edicao) {
  const a = edicao?.add;
  if (!a || !inteiro(a.duracaoMin) || !inteiro(a.vagas) || !inteiro(a.vagasExperimental)) return [];
  return gerarHorarios(a, edicao.d.horarios);
}

// A cor do assunto (data-assunto) de cada modalidade na STRONIX Gestão, com os
// mesmos nomes conhecidos de cima; as outras se revezam. Sem modalidade é azul,
// a cor da visita.
const ASSUNTOS = [['pilates', 'ciano'], ['funcional', 'rosa'], ['musculacao', 'roxo']];
const ASSUNTOS_DA_RESERVA = ['azul', 'laranja', 'ciano', 'rosa', 'roxo'];
export function assuntoDaModalidade(modalidadeId, modalities) {
  const lista = Array.isArray(modalities) ? modalities : [];
  const i = lista.findIndex((m) => m.id === modalidadeId);
  if (i < 0) return 'azul';
  const nome = semAcento(lista[i].name);
  return ASSUNTOS.find(([chave]) => nome.includes(chave))?.[1] || ASSUNTOS_DA_RESERVA[i % ASSUNTOS_DA_RESERVA.length];
}

// A conta dos horários de aula experimental e de visita (pedido do Johnny,
// 10/12/2026): a lista tirada das grades, horários do dia, quem ocupa e qual vaga gravar.
import { describe, expect, it } from 'vitest';
import {
  TIPOS_DE_HORARIO, normalizarHorariosExp, horariosDasGrades,
  horariosPara, registroOcupa, horariosDoDia, diasComHorario, textoDoHorario, vagaParaGravar, idDaVaga,
  vagaParaGravarDoc, nomeCurto, nomesJuntos, CHAVES_DA_VAGA,
} from '../agenda/horariosExp.js';

const AULA = TIPOS_DE_HORARIO.AULA;
const VISITA = TIPOS_DE_HORARIO.VISITA;
const modalities = [{ id: 'm1', name: 'Musculação' }, { id: 'm2', name: 'Funcional' }];
const units = [{ id: 'u1', name: 'Centro' }, { id: 'u2', name: 'Moinhos' }];
const h14 = { id: 'he_14', diaSemana: 4, inicio: '14:00', duracaoMin: 60, vagas: 1, modalidadeIds: ['m1'] };
const h15 = { id: 'he_15', diaSemana: 4, inicio: '15:00', duracaoMin: 60, vagas: 2, modalidadeIds: ['m1'] };
const h16 = { id: 'he_16', diaSemana: 4, inicio: '16:00', duracaoMin: 60, vagas: 1, modalidadeIds: ['m1'] };
// Quinta, 10/12/2026.
const QUI = new Date(2026, 11, 10);
const as = (h, m = 0) => new Date(2026, 11, 10, h, m);
const reg = (id, at, extra = {}) => ({ id, type: 'aula', status: 'agendada', modality: 'Musculação', scheduledFor: at, leadName: 'Lucas Martins', ...extra });

describe('normalizarHorariosExp', () => {
  it('fica só com o horário inteiro e ordena por dia e hora', () => {
    const lista = normalizarHorariosExp([
      h15, h14,
      { id: 'x1', diaSemana: 9, inicio: '10:00', modalidadeIds: ['m1'] },
      { id: 'x2', diaSemana: 1, inicio: '25:00', modalidadeIds: ['m1'] },
      { id: 'x3', diaSemana: 1, inicio: '10:00', modalidadeIds: [] },
      { id: 'he_14', diaSemana: 2, inicio: '10:00', modalidadeIds: ['m1'] },
      'lixo',
    ]);
    expect(lista.map((h) => h.id)).toEqual(['he_14', 'he_15']);
  });
  it('a visita precisa da unidade; vagas e duração caem no padrão', () => {
    expect(normalizarHorariosExp([{ id: 'v', diaSemana: 1, inicio: '10:00' }], VISITA)).toEqual([]);
    expect(normalizarHorariosExp([{ id: 'v', diaSemana: 1, inicio: '10:00', unidadeId: 'u1', vagas: 0 }], VISITA))
      .toEqual([{ id: 'v', diaSemana: 1, inicio: '10:00', duracaoMin: 60, vagas: 1, unidadeId: 'u1' }]);
  });
});

// Os horários moram na Grade de horários (Johnny, 10/12/2026: "Deixa tudo
// dentro da grade de horários"): a lista sai das grades de experimental e de visita.
describe('horariosDasGrades', () => {
  const hs = (id, diaSemana, inicio, vagas = 2) => ({ id, diaSemana, inicio, duracaoMin: 60, vagas, vagasExperimental: 0 });
  const grades = [
    { id: 'g1', tipo: 'experimental', modalidadeId: 'm1', professorId: '', ativo: true, horarios: [hs('h_b', 4, '15:00'), hs('h_a', 4, '14:00', 1)] },
    { id: 'g2', tipo: 'visita', modalidadeId: '', unitId: 'u2', professorId: '', ativo: true, horarios: [hs('h_v', 1, '10:00')] },
    // Turma (com ou sem tipo) e grade desligada não dão horário ao Agendar.
    { id: 'g3', modalidadeId: 'm1', professorId: 'p1', ativo: true, horarios: [hs('h_t', 4, '18:00', 8)] },
    { id: 'g4', tipo: 'aula', modalidadeId: 'm1', professorId: 'p1', horarios: [hs('h_u', 4, '19:00', 8)] },
    { id: 'g5', tipo: 'experimental', modalidadeId: 'm2', ativo: false, horarios: [hs('h_off', 4, '09:00')] },
  ];
  it('tira a lista de cada tipo, com o id do horário da grade', () => {
    const { horariosExperimental, horariosVisita } = horariosDasGrades(grades);
    expect(horariosExperimental).toEqual([
      { id: 'h_a', diaSemana: 4, inicio: '14:00', duracaoMin: 60, vagas: 1, modalidadeIds: ['m1'] },
      { id: 'h_b', diaSemana: 4, inicio: '15:00', duracaoMin: 60, vagas: 2, modalidadeIds: ['m1'] },
    ]);
    expect(horariosVisita).toEqual([{ id: 'h_v', diaSemana: 1, inicio: '10:00', duracaoMin: 60, vagas: 2, unidadeId: 'u2' }]);
  });
  it('sem grade, as listas vêm vazias', () => {
    expect(horariosDasGrades(null)).toEqual({ horariosExperimental: [], horariosVisita: [] });
  });
});

describe('horariosPara', () => {
  it('acha os horários da modalidade e da unidade pelo nome', () => {
    const hs = [h14, { ...h15, modalidadeIds: ['m2'] }];
    expect(horariosPara({ horarios: hs, tipo: AULA, modalidade: ' musculação ', modalities }).map((h) => h.id)).toEqual(['he_14']);
    expect(horariosPara({ horarios: hs, tipo: AULA, modalidade: 'Pilates', modalities })).toEqual([]);
    const vs = [{ id: 'hv1', diaSemana: 1, inicio: '10:00', duracaoMin: 60, vagas: 1, unidadeId: 'u2' }];
    expect(horariosPara({ horarios: vs, tipo: VISITA, unidade: 'Moinhos', units }).map((h) => h.id)).toEqual(['hv1']);
  });
});

describe('registroOcupa', () => {
  const ctx = (h) => ({ horario: h, inicio: as(Number(h.inicio.slice(0, 2))), tipo: AULA, modalities, units });
  it('ocupa o horário do mesmo instante e da mesma modalidade', () => {
    expect(registroOcupa(reg('a', as(14)), ctx(h14))).toBe(true);
    expect(registroOcupa(reg('a', as(14), { modality: 'Funcional' }), ctx(h14))).toBe(false);
    expect(registroOcupa(reg('a', as(14), { modality: null }), ctx(h14))).toBe(true);
    expect(registroOcupa(reg('a', as(14), { status: 'cancelled' }), ctx(h14))).toBe(false);
    expect(registroOcupa(reg('a', as(14), { type: 'visita' }), ctx(h14))).toBe(false);
  });
  it('o encaixe fora da lista ocupa todo horário que cruza (1 hora)', () => {
    const r = reg('a', as(15, 30));
    expect(registroOcupa(r, ctx(h14))).toBe(false);
    expect(registroOcupa(r, ctx(h15))).toBe(true);
    expect(registroOcupa(r, ctx(h16))).toBe(true);
    // Termina às 15:00: não encosta no 15:00.
    expect(registroOcupa(reg('b', as(14)), ctx(h15))).toBe(false);
  });
  it('a visita ocupa só o horário da unidade dela', () => {
    const hv = { id: 'hv', diaSemana: 4, inicio: '10:00', duracaoMin: 60, vagas: 1, unidadeId: 'u1' };
    const c = { horario: hv, inicio: as(10), tipo: VISITA, modalities, units };
    expect(registroOcupa({ id: 'v', type: 'visita', status: 'agendada', unit: 'Centro', scheduledFor: as(10) }, c)).toBe(true);
    expect(registroOcupa({ id: 'v', type: 'visita', status: 'agendada', unit: 'Moinhos', scheduledFor: as(10) }, c)).toBe(false);
  });
});

describe('horariosDoDia', () => {
  it('fecha o passado e o cheio, e conta as vagas', () => {
    const linhas = horariosDoDia({
      horarios: [h14, h15, { ...h14, id: 'he_9', inicio: '09:00' }], dia: QUI, agora: as(10, 30), tipo: AULA, modalities, units,
      registros: [reg('a', as(14)), reg('b', as(15), { leadName: 'Paula Rocha' })],
    });
    expect(linhas.map((l) => [l.horario.inicio, l.estado, l.livres])).toEqual([['09:00', 'passou', 1], ['14:00', 'cheio', 0], ['15:00', 'livre', 1]]);
    expect(linhas.map(textoDoHorario)).toEqual(['Já passou', 'Ocupado · Lucas M.', '1 de 2 vagas · Paula R.']);
  });
  it('não conta o agendamento que este Agendar move', () => {
    const [l] = horariosDoDia({ horarios: [h14], dia: QUI, agora: as(8), tipo: AULA, modalities, units, registros: [reg('meu', as(14))], ignorarIds: ['meu'] });
    expect(l.estado).toBe('livre');
  });
  it('o horário de outro dia da semana não aparece', () => {
    expect(horariosDoDia({ horarios: [{ ...h14, diaSemana: 1 }], dia: QUI, registros: [], tipo: AULA })).toEqual([]);
  });
});

describe('diasComHorario', () => {
  it('a partir de hoje, só os dias com horário', () => {
    const dias = diasComHorario([h14, { ...h14, id: 'x', diaSemana: 6 }], as(10), 3);
    expect(dias.map((d) => [d.off, d.date.getDate()])).toEqual([[0, 10], [2, 12], [7, 17]]);
  });
});

describe('vagaParaGravar', () => {
  const inicio = as(14);
  const base = { horario: { ...h14, vagas: 2 }, inicio, tipo: AULA, modalities, units, aulaId: 'novo' };
  const vaga = (aulaId, at = inicio) => ({ aulaId, inicio: at });
  it('a primeira vaga livre', () => {
    expect(vagaParaGravar({ ...base, registros: [], vagas: [null, null] })).toEqual({ n: 1 });
    expect(vagaParaGravar({ ...base, registros: [reg('a', inicio)], vagas: [vaga('a'), null] })).toEqual({ n: 2 });
  });
  it('o horário cheio não tem vaga, mesmo sem vaga gravada (agendado por outro caminho)', () => {
    expect(vagaParaGravar({ ...base, registros: [reg('a', inicio), reg('b', inicio)], vagas: [null, null] })).toBeNull();
  });
  it('a vaga de um registro que saiu dali é regravada', () => {
    const movido = reg('a', as(16));
    const cancelado = reg('b', inicio, { status: 'cancelled' });
    expect(vagaParaGravar({ ...base, registros: [movido, cancelado], vagas: [vaga('a'), vaga('b')] })).toEqual({ n: 1 });
    // O registro apagado (fora da leitura) também libera.
    expect(vagaParaGravar({ ...base, registros: [], vagas: [vaga('sumiu'), null] })).toEqual({ n: 1 });
  });
  it('quem já segura a vaga não grava outra', () => {
    expect(vagaParaGravar({ ...base, registros: [reg('novo', inicio)], vagas: [vaga('novo'), null] })).toEqual({ jaTem: true });
  });
  it('o próprio registro, que está sendo movido para cá, não ocupa', () => {
    const b = { ...base, horario: h14 };
    expect(vagaParaGravar({ ...b, registros: [reg('novo', as(16))], vagas: [null] })).toEqual({ n: 1 });
  });
  // Bug do code review de 11/12/2026: a grade trocou de modalidade com gente
  // marcada. O registro antigo não ocupa mais o horário, mas a vaga dele segue
  // válida (a regra não deixa regravar), e o horário vazio dava "acabou de ser
  // ocupado". Agora o número segue para a próxima vaga livre.
  it('pula a vaga presa a um registro que não ocupa mais o horário', () => {
    const b = { ...base, horario: h14 };
    const outraModalidade = reg('antigo', inicio, { modality: 'Crossfit' });
    expect(vagaParaGravar({ ...b, registros: [outraModalidade], vagas: [vaga('antigo'), null] })).toEqual({ n: 2 });
    // A lotação continua a dos ocupantes: com o horário cheio, nada.
    expect(vagaParaGravar({ ...b, registros: [outraModalidade, reg('x', inicio)], vagas: [vaga('antigo'), vaga('x'), null] })).toBeNull();
  });
});

describe('o documento da vaga', () => {
  it('tem o id fixo e as chaves da regra', () => {
    expect(idDaVaga('he_14', '2026-12-10', 2)).toBe('he_14_2026-12-10_2');
    const d = vagaParaGravarDoc({ tenantId: 't', horario: h14, inicio: as(14), n: 1, aulaId: 'a', porUid: 'u', em: 'SERVIDOR' });
    expect(Object.keys(d).sort()).toEqual([...CHAVES_DA_VAGA].sort());
    expect(d.dia).toBe('2026-12-10');
  });
});

describe('nomes', () => {
  it('nome curto e lista com "e"', () => {
    expect(nomeCurto('Lucas Martins da Silva')).toBe('Lucas S.');
    expect(nomeCurto('Ana')).toBe('Ana');
    expect(nomesJuntos(['Carlos Lima', 'Bia Rocha'])).toBe('Carlos Lima e Bia Rocha');
    expect(nomesJuntos(['A', 'B', 'C'])).toBe('A, B e C');
  });
});

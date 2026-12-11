// O encaixe fora dos horários de aula experimental e de visita (decisão do
// Johnny, 10/12/2026, opção A): ocupa uma vaga de cada horário que cruza, e o
// horário cheio é aceito com aviso.
import { describe, expect, it } from 'vitest';
import {
  FAIXA_ENCAIXE, FAIXA_VISITA, diaPorExtenso, encaixeDoState, horaDoMinuto, instanteDoEncaixe, minutoDoPonto,
  pedidoDoHorario, planoDoEncaixe, quadroDosHorarios, textoDoEncaixe, vagasDoEncaixe,
} from '../agenda/encaixe.js';
import { TIPOS_DE_HORARIO, vagaParaGravar } from '../agenda/horariosExp.js';

const AULA = TIPOS_DE_HORARIO.AULA;
const VISITA = TIPOS_DE_HORARIO.VISITA;
const modalities = [{ id: 'm1', name: 'Musculação' }, { id: 'm2', name: 'Funcional' }];
const units = [{ id: 'u1', name: 'Centro' }];
const h14 = { id: 'he_14', diaSemana: 4, inicio: '14:00', duracaoMin: 60, vagas: 1, modalidadeIds: ['m1'] };
const h15 = { id: 'he_15', diaSemana: 4, inicio: '15:00', duracaoMin: 60, vagas: 1, modalidadeIds: ['m1'] };
const h16 = { id: 'he_16', diaSemana: 4, inicio: '16:00', duracaoMin: 60, vagas: 1, modalidadeIds: ['m1'] };
const hv = { id: 'hv_10', diaSemana: 4, inicio: '10:00', duracaoMin: 60, vagas: 2, unidadeId: 'u1' };
const horarios = [h14, h15, h16];
const as = (h, m = 0, d = 10) => new Date(2026, 11, d, h, m);
const AGORA = as(9);
const reg = (id, at, extra = {}) => ({ id, type: 'aula', status: 'agendada', modality: 'Musculação', scheduledFor: at, leadName: 'Lucas Martins', ...extra });

describe('minutoDoPonto', () => {
  it('arredonda para 15 minutos e não sai do quadro', () => {
    // Quadro das 6h às 22h, 32 px por hora: 9 horas e meia abaixo do topo é 15:30.
    expect(minutoDoPonto({ y: 9.5 * 32, de: 6, ate: 22 })).toBe(15 * 60 + 30);
    expect(minutoDoPonto({ y: 9.5 * 32 + 3, de: 6, ate: 22 })).toBe(15 * 60 + 30);
    expect(minutoDoPonto({ y: 9.5 * 32 + 5, de: 6, ate: 22 })).toBe(15 * 60 + 45);
    expect(minutoDoPonto({ y: -40, de: 6, ate: 22 })).toBe(6 * 60);
    expect(minutoDoPonto({ y: 9999, de: 6, ate: 22 })).toBe(21 * 60);
    expect(minutoDoPonto({ y: NaN, de: 6, ate: 22 })).toBeNull();
  });
  it('monta o instante e a hora', () => {
    expect(horaDoMinuto(930)).toBe('15:30');
    expect(instanteDoEncaixe(new Date(2026, 11, 10), 930)).toEqual(as(15, 30));
    expect(instanteDoEncaixe(null, 930)).toBeNull();
  });
});

describe('planoDoEncaixe', () => {
  it('15:30 cruza o 15:00 e o 16:00, livres', () => {
    const p = planoDoEncaixe({ horarios, tipo: AULA, at: as(15, 30), modalidade: 'Musculação', registros: [], agora: AGORA, modalities });
    expect(p.cruzados.map((c) => c.horario.id)).toEqual(['he_15', 'he_16']);
    expect(p.cheios).toEqual([]);
    expect(p.naLista).toBe(false);
    expect(p.passou).toBe(false);
    expect(p.fim).toEqual(as(16, 30));
  });
  it('13:30 cruza o 14:00 cheio e diz quem está nele', () => {
    const p = planoDoEncaixe({ horarios, tipo: AULA, at: as(13, 30), modalidade: 'Musculação', registros: [reg('a', as(14))], agora: AGORA, modalities });
    expect(p.cruzados.map((c) => c.horario.id)).toEqual(['he_14']);
    expect(p.cheios.map((c) => c.horario.id)).toEqual(['he_14']);
    const t = textoDoEncaixe(p, AGORA);
    expect(t.quando).toBe('Hoje, 13:30 a 14:30.');
    expect(t.aviso).toBe('O horário das 14:00 já está com Lucas M. O encaixe passa da vaga. Confirme só se a academia consegue atender.');
  });
  it('o agendamento do próprio lead não ocupa (o Agendar o move)', () => {
    const p = planoDoEncaixe({ horarios, tipo: AULA, at: as(13, 30), modalidade: 'Musculação', registros: [reg('a', as(14))], agora: AGORA, modalities, ignorarIds: ['a'] });
    expect(p.cheios).toEqual([]);
  });
  it('só cruza horários da modalidade e do mesmo dia', () => {
    const p = planoDoEncaixe({ horarios, tipo: AULA, at: as(15, 30), modalidade: 'Funcional', registros: [], agora: AGORA, modalities });
    expect(p.cruzados).toEqual([]);
    expect(textoDoEncaixe(p, AGORA).ocupa).toBe('Não cruza nenhum horário da lista.');
    const sexta = planoDoEncaixe({ horarios, tipo: AULA, at: as(15, 30, 11), modalidade: 'Musculação', agora: AGORA, modalities });
    expect(sexta.cruzados).toEqual([]);
  });
  it('solto no começo do horário é o horário da lista', () => {
    const p = planoDoEncaixe({ horarios, tipo: AULA, at: as(15), modalidade: 'Musculação', agora: AGORA, modalities });
    expect(p.naLista).toBe(true);
    expect(p.cruzados.map((c) => c.horario.id)).toEqual(['he_15']);
  });
  it('a visita cruza pelo horário da unidade', () => {
    const p = planoDoEncaixe({ horarios: [hv], tipo: VISITA, at: as(10, 30), unidade: 'Centro', registros: [], agora: AGORA, units });
    expect(p.cruzados.map((c) => c.horario.id)).toEqual(['hv_10']);
    expect(textoDoEncaixe(p, AGORA).ocupa).toBe('Ocupa uma vaga do 10:00, que está livre.');
  });
  it('o texto junta os horários livres', () => {
    const p = planoDoEncaixe({ horarios, tipo: AULA, at: as(15, 30), modalidade: 'Musculação', agora: AGORA, modalities });
    expect(textoDoEncaixe(p, AGORA).ocupa).toBe('Ocupa uma vaga do 15:00 e do 16:00, que estão livres.');
  });
});

describe('diaPorExtenso', () => {
  it('hoje, amanhã e o resto com o dia da semana', () => {
    expect(diaPorExtenso(as(15), AGORA)).toBe('Hoje');
    expect(diaPorExtenso(as(15, 0, 11), AGORA)).toBe('Amanhã');
    expect(diaPorExtenso(as(15, 0, 14), AGORA)).toBe('segunda 14/12');
  });
});

describe('vagasDoEncaixe', () => {
  const c = (horario, conferida) => ({ horario, inicio: as(Number(horario.inicio.slice(0, 2))), conferida });
  it('grava a vaga de cada horário livre e pula o cheio aceito', () => {
    const r = vagasDoEncaixe([c(h14, null), c(h15, { n: 1 })], ['he_14']);
    expect(r.vagas.map((v) => [v.horario.id, v.n])).toEqual([['he_15', 1]]);
    expect(r.encheu).toEqual([]);
  });
  it('o horário que encheu depois da confirmação barra o encaixe', () => {
    const r = vagasDoEncaixe([c(h14, null), c(h15, { n: 1 })], []);
    expect(r.encheu.map((h) => h.id)).toEqual(['he_14']);
  });
  it('a vaga que o registro já segura não grava de novo', () => {
    expect(vagasDoEncaixe([c(h15, { jaTem: true })]).vagas).toEqual([]);
  });
});

describe('vagaParaGravar no encaixe', () => {
  it('a vaga guarda o instante do registro, não o do horário', () => {
    // O encaixe das 15:30 já segura a vaga do 15:00 (inicio 15:30): não grava outra.
    const vagas = [{ aulaId: 'enc', inicio: as(15, 30) }];
    const registros = [reg('enc', as(15, 30))];
    expect(vagaParaGravar({ horario: h15, inicio: as(15), inicioDoRegistro: as(15, 30), registros, vagas, aulaId: 'enc', tipo: AULA, modalities }))
      .toEqual({ jaTem: true });
    // E outro agendamento às 15:00 encontra o horário cheio.
    expect(vagaParaGravar({ horario: h15, inicio: as(15), registros, vagas, aulaId: 'novo', tipo: AULA, modalities })).toBeNull();
  });
});

describe('quadroDosHorarios', () => {
  const datas = [7, 8, 9, 10, 11, 12, 13].map((d) => new Date(2026, 11, d));
  const base = { horariosExperimental: horarios, horariosVisita: [hv], datas, modalities, units, agora: AGORA };
  it('uma faixa por modalidade com horário, a visita e os encaixes', () => {
    const q = quadroDosHorarios({ ...base, registros: [reg('a', as(14)), reg('b', as(15, 30), { leadName: 'Mariana Costa' }), reg('c', as(15), { status: 'cancelled' })] });
    expect(q.faixas.map((f) => f.id)).toEqual(['m1', FAIXA_VISITA, FAIXA_ENCAIXE]);
    expect(q.grades.map((g) => g.id)).toEqual(['exp-m1', 'exp-visita', 'exp-encaixe']);
    // O 14:00 está cheio com Lucas; o encaixe das 15:30 ocupa o 15:00 e o 16:00.
    expect(q.info.get('he_14')).toMatchObject({ estado: 'cheia', texto: 'Lucas M.', curto: 'Lucas' });
    expect(q.info.get('he_15')).toMatchObject({ estado: 'cheia', texto: 'Mariana C.' });
    expect(q.info.get('he_16')).toMatchObject({ estado: 'cheia' });
    expect(q.info.get('hv_10')).toMatchObject({ estado: 'livre', texto: 'Livre', titulo: 'Visita na unidade Centro' });
    expect(quadroDosHorarios({ ...base, agora: as(12) }).info.get('hv_10')).toMatchObject({ estado: 'passou', texto: '', curto: '' });
    expect(q.info.get('r_b')).toMatchObject({ encaixe: true, texto: 'Mariana C.', estado: 'cheia' });
    expect(q.grades[2].horarios).toEqual([{ id: 'r_b', diaSemana: 4, inicio: '15:30', duracaoMin: 60, vagas: 1 }]);
    expect(q.totais).toEqual({ agendamentos: 2, ocupados: 3 });
    expect(q.info.get('he_15').rotulo).toBe('Experimental de Musculação, quinta 10/12 às 15:00, cheio, com Mariana C.');
  });
  it('não mostra como encaixe o agendamento de modalidade sem horário', () => {
    const q = quadroDosHorarios({ ...base, registros: [reg('x', as(15, 30), { modality: 'Pilates' })] });
    expect(q.grades.some((g) => g.id === 'exp-encaixe')).toBe(false);
  });
  it('livre e parcial', () => {
    const h = { ...h15, vagas: 2 };
    const q = quadroDosHorarios({ ...base, horariosExperimental: [h], registros: [reg('a', as(15))] });
    expect(q.info.get('he_15')).toMatchObject({ estado: 'livre', texto: '1/2', fracao: 0.5 });
    const vazio = quadroDosHorarios({ ...base, horariosExperimental: [h], registros: [] });
    expect(vazio.info.get('he_15')).toMatchObject({ estado: 'livre', texto: 'Livre', rotulo: 'Experimental de Musculação, quinta 10/12 às 15:00, 2 vagas livres' });
  });
  it('sem horário nenhum', () => {
    expect(quadroDosHorarios({ ...base, horariosExperimental: [], horariosVisita: [] }).semHorario).toBe(true);
  });
});

describe('encaixeDoState', () => {
  it('aceita só o encaixe inteiro que a ficha manda', () => {
    expect(encaixeDoState({ encaixe: { leadId: 'L1', nome: 'Mariana', tipo: 'aula', modalidade: 'Musculação', ignorarIds: ['a', 3] } }))
      .toEqual({ leadId: 'L1', nome: 'Mariana', tipo: 'aula', modalidade: 'Musculação', unidade: null, ignorarIds: ['a'] });
    expect(encaixeDoState({ encaixe: { leadId: 'L1', tipo: 'visita', unidade: 'Centro' } })).toMatchObject({ tipo: 'visita', unidade: 'Centro', modalidade: null });
    expect(encaixeDoState({ encaixe: { leadId: 'L1', tipo: 'aula' } })).toBeNull();
    expect(encaixeDoState({ encaixe: { tipo: 'aula', modalidade: 'Musculação' } })).toBeNull();
    expect(encaixeDoState({ encaixe: { leadId: 'L1', tipo: 'outro', modalidade: 'x' } })).toBeNull();
    expect(encaixeDoState(null)).toBeNull();
  });
});

describe('pedidoDoHorario (o "Marcar pessoa" da gaveta)', () => {
  const inicio = new Date(2026, 11, 10, 16, 0);
  const base = { estado: 'livre', tipo: 'aula', modalidade: 'Pilates', unidade: null, inicio, horario: { id: 'h_abc12345' } };
  it('leva o tipo, a modalidade, o instante e o horário', () => {
    expect(pedidoDoHorario(base, new Date(2026, 11, 10, 10, 0))).toEqual({
      tipo: 'aula', modalidade: 'Pilates', unidade: null, at: inicio.toISOString(), horarioId: 'h_abc12345',
    });
  });
  it('a visita leva a unidade', () => {
    expect(pedidoDoHorario({ ...base, tipo: 'visita', modalidade: null, unidade: 'Sede' }, new Date(2026, 11, 10, 10, 0)))
      .toMatchObject({ tipo: 'visita', modalidade: null, unidade: 'Sede' });
  });
  it('não sai do horário cheio, do que passou nem do que já começou', () => {
    expect(pedidoDoHorario({ ...base, estado: 'cheia' }, new Date(2026, 11, 10, 10, 0))).toBeNull();
    expect(pedidoDoHorario({ ...base, estado: 'passou' }, new Date(2026, 11, 10, 18, 0))).toBeNull();
    expect(pedidoDoHorario(base, new Date(2026, 11, 10, 16, 10))).toBeNull();
    expect(pedidoDoHorario(null)).toBeNull();
  });
});

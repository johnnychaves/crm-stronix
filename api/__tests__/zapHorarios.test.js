// A conta dos horários de aula experimental e de visita na ponte com o
// Stronizap (api/_zapHorarios.js), sempre no horário de Brasília. Roda em
// UTC, como a função da Vercel.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import {
  horariosDaPonte, horarioDoPedido, vagaDoPedido, idsDasVagas, janelaDoDia, temHorarios
} from '../_zapHorarios.js';
import { diaDeBrasilia } from '../_horarioDeBrasilia.js';

const fusoDaMaquina = process.env.TZ;
beforeAll(() => { process.env.TZ = 'UTC'; });
afterAll(() => {
  if (fusoDaMaquina === undefined) delete process.env.TZ;
  else process.env.TZ = fusoDaMaquina;
});

const modalities = [{ id: 'm1', name: 'Pilates' }, { id: 'm2', name: 'Funcional' }];
const units = [{ id: 'u1', name: 'Centro' }];
// Sexta às 21:30 de Brasília: já é sábado em UTC.
const NOITE = { id: 'he_noite', diaSemana: 5, inicio: '21:30', duracaoMin: 60, vagas: 2, modalidadeIds: ['m1'] };
const MANHA = { id: 'he_manha', diaSemana: 5, inicio: '07:00', duracaoMin: 60, vagas: 1, modalidadeIds: ['m1'] };
const listas = { horariosExperimental: [NOITE, MANHA], horariosVisita: [] };
// Sexta, 02/10/2026, às 10:00 de Brasília.
const AGORA = new Date('2026-10-02T13:00:00.000Z');
const SEXTA_NOITE = new Date('2026-10-03T00:30:00.000Z');

const aula = (id, at, extra = {}) => ({ id, type: 'aula', modality: 'Pilates', status: 'agendada', scheduledFor: at, ...extra });

describe('horariosDaPonte', () => {
  it('conta o dia de Brasília: a aula das 21:30 de sexta fica na sexta, e a das 7:00 que passou sai', () => {
    const { aula: porModalidade, visita } = horariosDaPonte({
      listas, modalities, units, registros: [aula('r1', SEXTA_NOITE)], now: AGORA
    });
    expect(visita).toEqual([]);
    expect(porModalidade).toHaveLength(1);
    expect(porModalidade[0].modality).toBe('Pilates');
    expect(porModalidade[0].days[0]).toEqual({
      date: '2026-10-02', label: 'Hoje', times: [{ time: '21:30', durationMin: 60, vagas: 2, livres: 1 }]
    });
    expect(porModalidade[0].days[1]).toEqual({
      date: '2026-10-09', label: 'Sexta',
      times: [{ time: '07:00', durationMin: 60, vagas: 1, livres: 1 }, { time: '21:30', durationMin: 60, vagas: 2, livres: 2 }]
    });
  });

  it('o horário cheio vai junto, com nenhuma vaga, e o registro cancelado não ocupa', () => {
    const registros = [
      aula('r1', SEXTA_NOITE), aula('r2', SEXTA_NOITE), aula('r3', SEXTA_NOITE, { status: 'cancelled' })
    ];
    const [{ days }] = horariosDaPonte({ listas, modalities, units, registros, now: AGORA }).aula;
    expect(days[0].times[0]).toMatchObject({ time: '21:30', livres: 0 });
  });

  it('sem horário cadastrado, as listas vêm vazias', () => {
    expect(temHorarios({})).toBe(false);
    expect(temHorarios(listas)).toBe(true);
    expect(horariosDaPonte({ listas: {}, modalities, units, now: AGORA })).toEqual({ aula: [], visita: [] });
  });
});

describe('horarioDoPedido', () => {
  const pedido = (extra) => ({ type: 'aula_experimental', modality: 'Pilates', unit: null, ...extra });

  it('acha o horário pelo dia e pela hora de Brasília', () => {
    const r = horarioDoPedido({ listas, schedule: pedido(), at: SEXTA_NOITE, modalities, units });
    expect(r.horario.id).toBe('he_noite');
    expect(r.dia).toBe(diaDeBrasilia(SEXTA_NOITE));
    // Lê as 20 vagas que a regra aceita, para pular uma vaga presa (vagaParaGravar).
    expect(idsDasVagas(r)).toEqual(Array.from({ length: 20 }, (_, i) => `he_noite_2026-10-02_${i + 1}`));
    expect(janelaDoDia(r.dia)).toEqual({ de: new Date('2026-10-02T03:00:00.000Z'), ate: new Date('2026-10-03T03:00:00.000Z') });
  });

  it('fora da lista é recusado no campo do horário', () => {
    const r = horarioDoPedido({ listas, schedule: pedido(), at: new Date('2026-10-02T23:00:00.000Z'), modalities, units });
    expect(r.refusal).toEqual({
      status: 422,
      body: { error: 'fora_dos_horarios', field: 'time', message: expect.stringContaining('não está na lista') }
    });
  });

  it('modalidade sem horário segue livre', () => {
    expect(horarioDoPedido({ listas, schedule: pedido({ modality: 'Funcional' }), at: SEXTA_NOITE, modalities, units }))
      .toEqual({ horario: null });
  });
});

describe('vagaDoPedido', () => {
  const slot = horarioDoPedido({
    listas, schedule: { type: 'aula_experimental', modality: 'Pilates' }, at: SEXTA_NOITE, modalities, units
  });
  const base = { tenantId: 't1', horario: slot.horario, tipo: slot.tipo, dia: slot.dia, at: SEXTA_NOITE, porUid: 'auth-ana', em: 'agora' };

  it('grava a primeira vaga vencida ou vazia', () => {
    const vencida = { aulaId: 'sumiu', inicio: SEXTA_NOITE };
    const r = vagaDoPedido({ ...base, registros: [aula('r1', SEXTA_NOITE)], vagas: [vencida, null], aulaId: 'novo' });
    expect(r).toEqual({
      id: 'he_noite_2026-10-02_1',
      doc: { tenantId: 't1', horarioId: 'he_noite', dia: '2026-10-02', n: 1, inicio: SEXTA_NOITE, aulaId: 'novo', porUid: 'auth-ana', em: 'agora' }
    });
  });

  it('o horário cheio devolve null, e o registro que já tem vaga, jaTem', () => {
    const registros = [aula('r1', SEXTA_NOITE), aula('r2', SEXTA_NOITE)];
    const vagas = [{ aulaId: 'r1', inicio: SEXTA_NOITE }, { aulaId: 'r2', inicio: SEXTA_NOITE }];
    expect(vagaDoPedido({ ...base, registros, vagas, aulaId: 'novo' })).toBeNull();
    expect(vagaDoPedido({ ...base, registros, vagas, aulaId: 'r2' })).toEqual({ jaTem: true });
  });
});

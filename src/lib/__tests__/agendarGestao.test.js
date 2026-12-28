// As contas do Agendar da STRONIX Gestão (agendarGestao.js): os passos, a folha
// do calendário, o que falta em "Dia e horário" e o pedido que vai para a ficha.
import { describe, expect, it } from 'vitest';
import {
  casasDoMes, dataDe, estadoInicial, estadoVazio, faltaNoQuando, horasLivresDo, instanteDe, maisDias, maisMeses, montarPedido, passosDoAgendar,
  professoresDoPedido, professoresDoRegistro, repetirPorSemana,
} from '../agendarGestao.js';
import { SOLO_TRAINING } from '../professores.js';

const HOJE = '2026-12-28'; // segunda
const AGORA = new Date(2026, 11, 28, 15, 0);
const AULAS3 = { id: 't1', name: '3 aulas', modalidadeId: 'm1', kind: 'aulas', quantity: 3, ativo: true };
const DIAS7 = { id: 't2', name: '7 dias', modalidadeId: 'm1', kind: 'dias', quantity: 7, ativo: true };

describe('passos', () => {
  it('a aula vai de modalidade a conferir, e o freepass por dias sozinho só pede o começo', () => {
    expect(passosDoAgendar({ tipo: 'aula' })).toEqual(['tipo', 'mod', 'passe', 'quando', 'prof', 'fim']);
    expect(passosDoAgendar({ tipo: 'passe', comTipo: false, soInicio: true })).toEqual(['mod', 'passe', 'inicio', 'fim']);
    expect(passosDoAgendar({ tipo: 'passe', comTipo: false })).toEqual(['mod', 'passe', 'quando', 'prof', 'fim']);
  });
  it('lead em Perda não tem o passo do freepass, e sem outra pessoa não pergunta quem fala', () => {
    expect(passosDoAgendar({ tipo: 'aula', comPasse: false })).not.toContain('passe');
    expect(passosDoAgendar({ tipo: 'mensagem', comQuem: false })).toEqual(['tipo', 'quando', 'fim']);
  });
});

describe('calendário', () => {
  it('no mês de hoje sai a semana que passou e entra o começo do mês seguinte', () => {
    const casas = casasDoMes('2026-12', HOJE);
    expect(casas).toHaveLength(35);
    expect(casas[0]).toBe('2026-12-28');
    expect(casas[4]).toBe('2027-01-01');
  });
  it('mês cheio começa na segunda, com as casas vazias antes do dia 1º', () => {
    const casas = casasDoMes('2027-01', HOJE);
    expect(casas.slice(0, 5)).toEqual([null, null, null, null, '2027-01-01']);
    expect(casas[casas.length - 1]).toBe('2027-01-31');
  });
  it('o mês seguinte do dia 31 cai no último dia', () => {
    expect(maisMeses('2027-01-31', 1)).toBe('2027-02-28');
    expect(maisDias('2026-12-31', 1)).toBe('2027-01-01');
  });
  it('hoje só oferece as horas que ainda não passaram', () => {
    expect(horasLivresDo(HOJE, AGORA)[0]).toBe('16:00');
    expect(horasLivresDo('2026-12-29', AGORA)[0]).toBe('09:00');
  });
});

describe('o que falta em Dia e horário', () => {
  const livre = (...aulas) => faltaNoQuando({ aulas, agora: AGORA });
  it('uma aula: o dia e depois o horário', () => {
    expect(livre({ d: null, h: null })).toBe('Escolha o dia.');
    expect(livre({ d: HOJE, h: null })).toBe('Escolha o horário.');
    expect(livre({ d: '2028-06-30', h: '18:00' })).toBe('');
  });
  it('horário que já passou e aula em dia repetido não passam', () => {
    expect(livre({ d: HOJE, h: '09:00' })).toMatch(/já passou/);
    expect(livre({ d: '2026-12-29', h: '09:00' }, { d: '2026-12-29', h: '18:00' })).toMatch(/2ª aula está no mesmo dia/);
    expect(faltaNoQuando({ aulas: [{ d: '2026-12-29', h: '09:00' }], agora: AGORA, tomados: ['2026-12-29'] })).toMatch(/mesmo dia de outra aula/);
  });
  it('com horários cadastrados, o que sumiu da lista ou lotou barra, e o encaixe confirmado passa', () => {
    const linhasDe = () => [{ horario: { inicio: '09:00' }, estado: 'cheio' }, { horario: { inicio: '10:00' }, estado: 'livre' }];
    const uma = (h, extra) => faltaNoQuando({ aulas: [{ d: '2026-12-29', h }], agora: AGORA, linhasDe, ...extra });
    expect(uma('10:00')).toBe('');
    expect(uma('09:00')).toMatch(/lotar/);
    expect(uma('09:30')).toMatch(/não está mais na lista/);
    expect(uma('09:30', { encaixe: instanteDe('2026-12-29', '09:30') })).toBe('');
    expect(uma('10:00', { lendo: true })).toMatch(/Lendo/);
    expect(uma('10:00', { erro: true })).toMatch(/Não deu para ler/);
  });
  it('repete a primeira aula no mesmo horário, uma por semana', () => {
    expect(repetirPorSemana([{ d: '2026-12-29', h: '09:00' }, {}, {}]).map((a) => `${a.d} ${a.h}`)).toEqual(['2026-12-29 09:00', '2027-01-05 09:00', '2027-01-12 09:00']);
  });
});

describe('pedido', () => {
  const est = (x) => ({ ...estadoVazio(HOJE), ...x });
  const H = { id: 'h1', diaSemana: 2, inicio: '09:00', duracaoMin: 50, vagas: 2 };
  it('a mensagem vai com quem fala e sem nada de compromisso', () => {
    const p = montarPedido({ est: est({ tipo: 'mensagem', aulas: [{ d: '2027-06-30', h: '10:00' }], obs: ' Oi ' }), dono: { id: 'u9', name: 'Bia' } });
    expect(p).toMatchObject({ typeId: 'mensagem', typeLabel: 'Mensagem', date: new Date(2027, 5, 30, 10, 0), note: 'Oi', contactOwnerId: 'u9', contactOwnerName: 'Bia', freepass: null, professorIds: null, horario: null, unidade: null });
  });
  it('a visita leva a unidade e o horário da lista', () => {
    const p = montarPedido({ est: est({ tipo: 'visita', un: 'Centro', aulas: [{ d: '2026-12-29', h: '09:00' }] }), horarioDe: () => H });
    expect(p).toMatchObject({ typeLabel: 'Visita', unidade: 'Centro', horario: { ...H, tipo: 'visita' }, encaixe: null, contactOwnerId: null });
  });
  it('o freepass por aulas manda as aulas em ordem, cada uma com o professor e o horário dela', () => {
    const p = montarPedido({
      est: est({
        tipo: 'aula', mod: 'Funcional', passe: { kind: 'launch', type: AULAS3 }, cada: true,
        aulas: [{ d: '2027-01-12', h: '09:00', prof: ['p2'] }, { d: '2026-12-29', h: '09:00', prof: ['p1', 'p2'] }, { d: '2027-01-05', h: '09:00', prof: [SOLO_TRAINING] }],
      }),
      horarioDe: () => H,
    });
    expect(p).toMatchObject({ date: new Date(2026, 11, 29, 9, 0), professorId: 'p1', professorIds: ['p1', 'p2'], horario: null, freepass: { kind: 'launch', typeId: 't1' } });
    expect(p.freepass.aulas.map((a) => [a.date.getDate(), a.professorId, a.soloTraining, a.horarioId])).toEqual([[29, 'p1', false, 'h1'], [5, null, true, 'h1'], [12, 'p2', false, 'h1']]);
  });
  it('o freepass por dias junto da aula não leva lista de aulas, e o que corre vai pelo id', () => {
    const aula = { tipo: 'aula', mod: 'Funcional', prof: ['p1'], aulas: [{ d: '2026-12-29', h: '09:00' }] };
    expect(montarPedido({ est: est({ ...aula, passe: { kind: 'launch', type: DIAS7 } }), horarioDe: () => H })).toMatchObject({ horario: { id: 'h1', tipo: 'aula' }, freepass: { kind: 'launch', typeId: 't2' } });
    expect(montarPedido({ est: est({ ...aula, passe: { kind: 'use', freepassId: 'f1' } }), fresh: true }).freepass).toEqual({ kind: 'use', freepassId: 'f1', moving: false, fresh: true });
  });
  it('o encaixe da Agenda vai sem horário da lista', () => {
    const p = montarPedido({ est: est({ tipo: 'aula', mod: 'Funcional', passe: { kind: 'avulsa' }, prof: ['p1'], aulas: [{ d: '2026-12-29', h: '09:30' }], encaixe: { at: new Date(2026, 11, 29, 9, 30), aceitos: ['h1'] } }), horarioDe: () => H });
    expect(p).toMatchObject({ horario: null, encaixe: { tipo: 'aula', aceitos: ['h1'] }, freepass: { kind: 'avulsa' } });
  });
  it('Treina sozinho não vira professor', () => {
    expect(professoresDoPedido([SOLO_TRAINING])).toEqual({ professorId: null, professorIds: [], soloTraining: true });
  });
});

describe('como a janela nasce', () => {
  const base = { hoje: HOJE, modalities: [{ id: 'm1', name: 'Funcional' }], units: [{ id: 'u1', name: 'Centro' }], professoresDe: () => [{ id: 'p1' }] };
  it('o Remarcar da aula do freepass já sabe a modalidade, o freepass e o professor', () => {
    const e = estadoInicial({
      ...base, inicio: { type: 'aula', remarcar: true }, lead: { appointmentModality: 'Funcional' }, pendingAula: { freepassId: 'f1', professorIds: ['p1', 'saiu'] },
      escolha: () => ({ kind: 'use', moving: true, freepass: { id: 'f1', typeName: '3 aulas' } }),
    });
    expect(e).toMatchObject({ tipo: 'aula', mod: 'Funcional', passe: { kind: 'use', freepassId: 'f1', moving: true }, prof: ['p1'] });
  });
  it('a aula avulsa continua avulsa, e a que já faltou pergunta de novo o freepass', () => {
    const args = { ...base, inicio: { type: 'aula', remarcar: true }, lead: { appointmentModality: 'Funcional' }, escolha: () => ({ kind: 'launch', types: [] }) };
    expect(estadoInicial({ ...args, pendingAula: { professorId: 'p1' } }).passe).toEqual({ kind: 'avulsa' });
    expect(estadoInicial(args).passe).toBe(null);
  });
  it('modalidade apagada e unidade que mudou de nome ficam para escolher', () => {
    expect(estadoInicial({ ...base, inicio: { type: 'aula', modalidade: 'Yoga' }, lead: {} }).mod).toBe(null);
    expect(estadoInicial({ ...base, inicio: { type: 'visita', remarcar: true }, lead: { appointmentUnit: 'Antiga' } }).un).toBe(null);
  });
  it('a volta do encaixe traz o dia e a hora; com o horário da lista, não é encaixe', () => {
    const at = new Date(2026, 11, 29, 9, 30);
    const de = (encaixe) => estadoInicial({ ...base, inicio: { type: 'visita', encaixe }, lead: {} });
    expect(de({ at, unidade: 'Centro', aceitos: ['h1'] })).toMatchObject({ un: 'Centro', aulas: [{ d: '2026-12-29', h: '09:30' }], encaixe: { at, aceitos: ['h1'] } });
    expect(de({ at, unidade: 'Centro', horarioId: 'h1' }).encaixe).toBe(null);
  });
  it('sem o passo do freepass (lead em Perda), a aula é avulsa', () => {
    expect(estadoInicial({ ...base, inicio: { type: 'aula', modalidade: 'Funcional' }, lead: {} }).passe).toEqual({ kind: 'avulsa' });
  });
  it('quem não dá mais a modalidade sai da lista', () => {
    expect(professoresDoRegistro({ professorId: 'saiu' }, [{ id: 'p1' }])).toEqual([]);
    expect(professoresDoRegistro({ soloTraining: true }, [])).toEqual([SOLO_TRAINING]);
  });
  it('o dia em texto é o do relógio do navegador', () => {
    expect(dataDe('2026-12-28')).toEqual(new Date(2026, 11, 28));
  });
});

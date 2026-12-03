// O que o aluno pode na Agenda (src/lib/agenda/aluno.js). Hora e dia sempre de
// Brasília, então o processo roda em UTC, como no agendaSemana.test.js.

/* global process -- o lint de src/ é o do navegador, e este teste troca o fuso do processo do Node */
import { describe, it, expect, vi, afterAll } from 'vitest';

const fusoDaMaquina = vi.hoisted(() => {
  const antes = process.env.TZ;
  process.env.TZ = 'UTC';
  return antes;
});

import {
  contratoDoDia, usoNaSemana, situacaoParaMarcar, avisoDePrazo,
  fixosDoAluno, vagasDeFixo, situacaoParaFixo, proximasAulasDoAluno,
} from '../agenda/aluno.js';
import { instanteDaAula } from '../agenda/semana.js';

afterAll(() => {
  if (fusoDaMaquina === undefined) delete process.env.TZ;
  else process.env.TZ = fusoDaMaquina;
});

const br = (dia, hora = '00:00') => instanteDaAula(dia, hora);
const MODS = [{ id: 'pil', name: 'Pilates' }, { id: 'func', name: 'Funcional' }];

const planos = [
  { id: 'flow', modalityIds: ['pil'], agenda: { pil: { aulasSemana: 2 } } },
  { id: 'move', modalityIds: ['func'], agenda: { func: { aulasSemana: 3 } } },
];
const contrato = (extra = {}) => ({
  id: 'c1', leadId: 'a1', planId: 'move', status: 'ativo',
  startsAt: br('2026-11-01'), endsAt: br('2027-11-01'), ...extra,
});
const flow = (extra = {}) => contrato({ id: 'cf', planId: 'flow', ...extra });

const reserva = (leadId, origem, status, extra = {}) => ({ leadId, nome: `Aluno ${leadId}`, contractId: null, origem, status, ...extra });
const aula = (extra = {}) => ({
  chave: 'g1_2026-12-10_1800', gradeId: 'g1', horarioId: 'h1', modalidadeId: 'func',
  dia: '2026-12-10', inicio: '18:00', vagas: 8, ocupadas: 0, status: 'aberta', reservas: [], ...extra,
});

describe('contratoDoDia', () => {
  const instante = br('2026-12-10', '18:00');

  it('com Flow e Move, usa o Flow no pilates e o Move no funcional', () => {
    const contratos = [contrato(), flow()];
    expect(contratoDoDia({ contratos, planos, leadId: 'a1', modalidadeId: 'pil', instante }).contrato.id).toBe('cf');
    const m = contratoDoDia({ contratos, planos, leadId: 'a1', modalidadeId: 'func', instante });
    expect(m.contrato.id).toBe('c1');
    expect(m.regra.aulasSemana).toBe(3);
  });

  it('trancado, cancelado, vencido ou agendado no dia não serve', () => {
    for (const c of [
      contrato({ status: 'trancado' }),
      contrato({ status: 'cancelado' }),
      contrato({ endsAt: br('2026-12-01') }),
      contrato({ startsAt: br('2026-12-20') }),
    ]) {
      expect(contratoDoDia({ contratos: [c], planos, leadId: 'a1', modalidadeId: 'func', instante })).toBeNull();
    }
  });

  it('o a vencer serve', () => {
    const c = contrato({ endsAt: br('2026-12-20') });
    expect(contratoDoDia({ contratos: [c], planos, leadId: 'a1', modalidadeId: 'func', instante }).contrato.id).toBe('c1');
  });

  it('sem agendaRegra segue o plano de hoje; com {} não serve', () => {
    expect(contratoDoDia({ contratos: [contrato()], planos, leadId: 'a1', modalidadeId: 'func', instante })).not.toBeNull();
    expect(contratoDoDia({ contratos: [contrato({ agendaRegra: {} })], planos, leadId: 'a1', modalidadeId: 'func', instante })).toBeNull();
    const copia = contrato({ agendaRegra: { func: { aulasSemana: 1 } } });
    expect(contratoDoDia({ contratos: [copia], planos, leadId: 'a1', modalidadeId: 'func', instante }).regra.aulasSemana).toBe(1);
  });

  it('com dois válidos, vence o de fim mais distante', () => {
    const contratos = [contrato({ id: 'curto', endsAt: br('2027-01-01') }), contrato({ id: 'longo' }), contrato({ id: 'outro', leadId: 'a2', endsAt: br('2028-01-01') })];
    expect(contratoDoDia({ contratos, planos, leadId: 'a1', modalidadeId: 'func', instante }).contrato.id).toBe('longo');
  });
});

describe('usoNaSemana', () => {
  const fun = (n, r, extra = {}) => aula({ chave: `k${n}`, reservas: [r], ...extra });

  it('2 fixas e 1 avulsa contam 3; cancelada no prazo não conta; fora do prazo conta', () => {
    const aulas = [
      fun(1, reserva('a1', 'fixo', 'marcada')),
      fun(2, reserva('a1', 'fixo', 'presente')),
      fun(3, reserva('a1', 'checkin', 'faltou')),
      fun(4, reserva('a1', 'checkin', 'cancelada', { canceladaNoPrazo: true })),
    ];
    expect(usoNaSemana({ aulas, leadId: 'a1', modalidadeId: 'func' })).toBe(3);
    aulas.push(fun(5, reserva('a1', 'checkin', 'cancelada', { canceladaNoPrazo: false })));
    expect(usoNaSemana({ aulas, leadId: 'a1', modalidadeId: 'func' })).toBe(4);
  });

  it('não conta aula de outra modalidade, de outro aluno nem cancelada pela academia', () => {
    const aulas = [
      fun(1, reserva('a1', 'fixo', 'marcada'), { modalidadeId: 'pil' }),
      fun(2, reserva('a2', 'fixo', 'marcada')),
      fun(3, reserva('a1', 'fixo', 'marcada'), { status: 'cancelada' }),
    ];
    expect(usoNaSemana({ aulas, leadId: 'a1', modalidadeId: 'func' })).toBe(0);
  });
});

describe('situacaoParaMarcar', () => {
  const marcadas = (n) => Array.from({ length: n }, (_, i) => aula({ chave: `x${i}`, dia: '2026-12-08', reservas: [reserva('a1', 'fixo', 'marcada')] }));
  const base = (extra = {}) => ({ aula: aula(), aluno: { leadId: 'a1' }, contratos: [contrato()], planos, aulas: [], modalities: MODS, ...extra });

  it('pode, com "2 de 3 nesta semana"', () => {
    const s = situacaoParaMarcar(base({ aulas: marcadas(2) }));
    expect(s).toMatchObject({ pode: true, motivo: null, texto: '2 de 3 nesta semana', uso: 2, limite: 3 });
    expect(s.contrato.id).toBe('c1');
  });

  it('com 3 de 3, limite', () => {
    expect(situacaoParaMarcar(base({ aulas: marcadas(3) }))).toMatchObject({ pode: false, motivo: 'limite', texto: 'Já fez 3 de 3 nesta semana' });
  });

  it('já marcado vem primeiro; a reserva cancelada não conta como marcado', () => {
    const a = aula({ reservas: [reserva('a1', 'checkin', 'marcada')] });
    expect(situacaoParaMarcar(base({ aula: a, contratos: [] }))).toMatchObject({ pode: false, motivo: 'ja-marcado', texto: 'Já está nesta aula' });
    const c = aula({ reservas: [reserva('a1', 'checkin', 'cancelada', { canceladaNoPrazo: true })] });
    expect(situacaoParaMarcar(base({ aula: c })).pode).toBe(true);
  });

  it('sem contrato valendo no dia', () => {
    expect(situacaoParaMarcar(base({ contratos: [] }))).toMatchObject({ pode: false, motivo: 'sem-contrato', texto: 'Sem contrato valendo em 10/12' });
    expect(situacaoParaMarcar(base({ contratos: [contrato({ status: 'cancelado' })] })).texto).toBe('Sem contrato valendo em 10/12');
  });

  it('contrato com a modalidade que venceu diz quando', () => {
    const s = situacaoParaMarcar(base({ contratos: [contrato({ endsAt: br('2026-11-28') })] }));
    expect(s).toMatchObject({ pode: false, motivo: 'sem-contrato', texto: 'Contrato vencido em 28/11' });
  });

  it('contrato valendo sem a modalidade', () => {
    expect(situacaoParaMarcar(base({ contratos: [flow()] }))).toMatchObject({ pode: false, motivo: 'sem-modalidade', texto: 'O contrato não tem Funcional' });
    expect(situacaoParaMarcar(base({ contratos: [flow()], modalities: undefined })).texto).toBe('O contrato não tem esta modalidade');
  });

  it('aula lotada', () => {
    expect(situacaoParaMarcar(base({ aula: aula({ ocupadas: 8 }) }))).toMatchObject({ pode: false, motivo: 'lotada', texto: 'Aula lotada' });
  });
});

describe('avisoDePrazo', () => {
  const a = aula();
  const prazos = { checkinAbreDias: 3, checkinFechaMin: 5, cancelaAteMin: 10 };

  it('marcar: antes de abrir, aberto e fechado', () => {
    // Abre à meia-noite de Brasília do dia da aula menos 3 dias.
    expect(avisoDePrazo({ aula: a, prazos, agora: br('2026-12-06', '23:59'), acao: 'marcar' })).toEqual({
      noPrazo: false,
      texto: 'O check-in desta aula só abre em 07/12. A equipe pode marcar mesmo assim, o prazo só barra quem marca pelo app.',
    });
    expect(avisoDePrazo({ aula: a, prazos, agora: br('2026-12-07', '00:00'), acao: 'marcar' })).toEqual({ noPrazo: true, texto: null });
    expect(avisoDePrazo({ aula: a, prazos, agora: br('2026-12-10', '17:55'), acao: 'marcar' })).toEqual({ noPrazo: true, texto: null });
    expect(avisoDePrazo({ aula: a, prazos, agora: br('2026-12-10', '17:56'), acao: 'marcar' })).toEqual({
      noPrazo: false,
      texto: 'O check-in desta aula fechou às 17:55. A equipe pode marcar mesmo assim, o prazo só barra quem marca pelo app.',
    });
  });

  it('cancelar: às 17:49 no prazo, às 17:51 fora', () => {
    expect(avisoDePrazo({ aula: a, prazos, agora: br('2026-12-10', '17:49'), acao: 'cancelar' })).toEqual({ noPrazo: true, texto: null });
    expect(avisoDePrazo({ aula: a, prazos, agora: br('2026-12-10', '17:51'), acao: 'cancelar' })).toEqual({
      noPrazo: false,
      texto: 'Fora do prazo de cancelamento (até 17:50). A aula vai contar como feita.',
    });
  });

  it('sem prazos, usa o padrão', () => {
    expect(avisoDePrazo({ aula: a, agora: br('2026-12-10', '17:51'), acao: 'cancelar' }).noPrazo).toBe(false);
    expect(avisoDePrazo({ aula: a, prazos: { cancelaAteMin: 'x' }, agora: br('2026-12-10', '17:49'), acao: 'cancelar' }).noPrazo).toBe(true);
  });
});

describe('horário fixo', () => {
  const grades = [
    { id: 'gp', name: 'Pilates', modalidadeId: 'pil', ativo: true, horarios: [
      { id: 'p1', diaSemana: 2, inicio: '08:00', vagas: 4 },
      { id: 'p2', diaSemana: 4, inicio: '08:00', vagas: 4 },
      { id: 'p3', diaSemana: 1, inicio: '19:00', vagas: 2 },
    ] },
    { id: 'gf', name: 'Funcional', modalidadeId: 'func', ativo: true, horarios: [{ id: 'f1', diaSemana: 4, inicio: '18:00', vagas: 8 }] },
  ];
  const fx = (gradeId, horarioId, alunos, modalidadeId = 'pil') => ({ id: `${gradeId}_${horarioId}`, gradeId, horarioId, modalidadeId, alunos, alunoIds: alunos.map((x) => x.leadId) });
  const al = (leadId, desde = '2026-12-01') => ({ leadId, nome: `Aluno ${leadId}`, desde, porUid: 'u' });

  it('fixosDoAluno agrupa por modalidade, em ordem de dia e hora, sem o que sumiu', () => {
    const fixos = [
      fx('gp', 'p2', [al('a1')]),
      fx('gp', 'p1', [al('a1', '2026-12-08')]),
      fx('gf', 'f1', [al('a1')], 'func'),
      fx('gp', 'sumiu', [al('a1')]),
      fx('gx', 'p1', [al('a1')]),
      fx('gp', 'p3', [al('a2')]),
    ];
    const r = fixosDoAluno({ fixos, grades, leadId: 'a1' });
    expect(Object.keys(r).sort()).toEqual(['func', 'pil']);
    expect(r.pil.map((f) => f.horarioId)).toEqual(['p1', 'p2']);
    expect(r.pil[0]).toEqual({ gradeId: 'gp', horarioId: 'p1', modalidadeId: 'pil', gradeName: 'Pilates', diaSemana: 2, inicio: '08:00', desde: '2026-12-08' });
  });

  it('vagasDeFixo nunca fica negativo', () => {
    expect(vagasDeFixo({ horario: { vagas: 4 }, fixosDoc: fx('gp', 'p1', [al('a1')]) })).toBe(3);
    expect(vagasDeFixo({ horario: { vagas: 1 }, fixosDoc: fx('gp', 'p1', [al('a1'), al('a2')]) })).toBe(0);
    expect(vagasDeFixo({ horario: { vagas: 4 } })).toBe(4);
  });

  const base = (extra = {}) => ({
    aluno: { leadId: 'a1' }, grade: grades[0], horario: grades[0].horarios[2], fixos: [], grades,
    contratos: [flow()], planos, desde: '2026-12-10', modalities: MODS, ...extra,
  });

  it('pode pôr o fixo', () => {
    expect(situacaoParaFixo(base())).toEqual({ pode: true, motivo: null, texto: null });
  });

  it('recusa o terceiro fixo de pilates com o contrato de 2 aulas', () => {
    const fixos = [fx('gp', 'p1', [al('a1')]), fx('gp', 'p2', [al('a1')])];
    expect(situacaoParaFixo(base({ fixos }))).toEqual({ pode: false, motivo: 'limite-fixos', texto: 'Já tem 2 de 2 horários fixos de Pilates' });
  });

  it('recusa o horário com as vagas de fixo tomadas', () => {
    const fixos = [fx('gp', 'p3', [al('a2'), al('a3')])];
    expect(situacaoParaFixo(base({ fixos }))).toEqual({ pode: false, motivo: 'sem-vaga', texto: 'Sem vaga de fixo' });
  });

  it('já fixo, sem contrato e sem modalidade', () => {
    expect(situacaoParaFixo(base({ fixos: [fx('gp', 'p3', [al('a1')])] })).motivo).toBe('ja-fixo');
    // desde é quinta 10/12; a primeira segunda às 19:00 é 14/12.
    expect(situacaoParaFixo(base({ contratos: [] }))).toEqual({ pode: false, motivo: 'sem-contrato', texto: 'Sem contrato valendo em 14/12' });
    expect(situacaoParaFixo(base({ contratos: [contrato()] }))).toEqual({ pode: false, motivo: 'sem-modalidade', texto: 'O contrato não tem Pilates' });
  });

  it('o contrato é conferido no primeiro dia do horário, não no desde', () => {
    // Começa em 12/12: na quinta 10/12 ainda é agendado, na segunda 14/12 já vale.
    expect(situacaoParaFixo(base({ contratos: [flow({ startsAt: br('2026-12-12') })] })).pode).toBe(true);
  });
});

describe('proximasAulasDoAluno', () => {
  const grades = [{ id: 'gf', name: 'Funcional', modalidadeId: 'func', ativo: true, horarios: [
    { id: 'f1', diaSemana: 2, inicio: '18:00', vagas: 8 },
    { id: 'f2', diaSemana: 4, inicio: '07:00', vagas: 8 },
  ] }];
  const fixos = [{ id: 'gf_f1', gradeId: 'gf', horarioId: 'f1', modalidadeId: 'func', alunos: [{ leadId: 'a1', nome: 'Ana', desde: '2026-12-08' }], alunoIds: ['a1'] }];
  const doc = (dia, inicio, horarioId, reservas, extra = {}) => ({
    id: `gf_${dia}_${inicio.replace(':', '')}`, gradeId: 'gf', horarioId, modalidadeId: 'func', dia, inicio, vagas: 8, status: 'aberta', reservas, ...extra,
  });

  it('junta fixas e gravadas de hoje até 14 dias, sem repetir e sem as canceladas', () => {
    const docs = [
      // A fixa de 08/12 gravada, com o aluno ainda marcado: não repete.
      doc('2026-12-08', '18:00', 'f1', [reserva('a1', 'fixo', 'marcada')]),
      // A fixa de 15/12 cancelada pelo aluno: sai.
      doc('2026-12-15', '18:00', 'f1', [reserva('a1', 'fixo', 'cancelada', { canceladaNoPrazo: true })]),
      // Avulsa na quinta 10/12.
      doc('2026-12-10', '07:00', 'f2', [reserva('a1', 'checkin', 'marcada')]),
      // Avulsa antes de hoje: fora.
      doc('2026-12-03', '07:00', 'f2', [reserva('a1', 'checkin', 'marcada')]),
    ];
    const r = proximasAulasDoAluno({ leadId: 'a1', fixos, grades, docs, hoje: '2026-12-07' });
    expect(r.map((a) => `${a.dia} ${a.inicio} ${a.origem}`)).toEqual([
      '2026-12-08 18:00 fixo',
      '2026-12-10 07:00 checkin',
    ]);
    expect(r[0]).toEqual({
      chave: 'gf_2026-12-08_1800', gradeId: 'gf', horarioId: 'f1', modalidadeId: 'func', dia: '2026-12-08', inicio: '18:00', origem: 'fixo', gradeName: 'Funcional',
    });
  });

  it('a fixa conta a partir do desde e até o fim da janela; aula cancelada pela academia sai', () => {
    const docs = [doc('2026-12-08', '18:00', 'f1', [], { status: 'cancelada' })];
    const r = proximasAulasDoAluno({ leadId: 'a1', fixos, grades, docs, hoje: '2026-12-01', dias: 21 });
    // De 01/12 a 21/12: terças 01 (antes do desde), 08 (cancelada), 15.
    expect(r.map((a) => a.dia)).toEqual(['2026-12-15']);
  });
});

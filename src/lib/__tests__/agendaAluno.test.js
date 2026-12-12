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
  contratoDoDia, usoNaSemana, situacaoParaMarcar, aulaNoMesmoHorario, avisoDePrazo, situacaoNoDia, foraDaAgenda,
  fixosDoAluno, vagasDeFixo, situacaoParaFixo, proximasAulasDoAluno, contratosDaAgenda, proximoDiaDoHorario,
} from '../agenda/aluno.js';
import { aulasDaSemana, instanteDaAula } from '../agenda/semana.js';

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

  const doDia = (contratos, dia, hora, modalidadeId = 'func') =>
    contratoDoDia({ contratos, planos, leadId: 'a1', modalidadeId, instante: br(dia, hora) });

  it('vale do dia do início ao dia do fim, inclusive, pelo dia de Brasília', () => {
    // Fim gravado à meia-noite de 10/12: a aula de 10/12 às 18:00 ainda serve.
    expect(doDia([contrato({ endsAt: br('2026-12-10') })], '2026-12-10', '18:00')).not.toBeNull();
    expect(doDia([contrato({ endsAt: br('2026-12-10') })], '2026-12-11', '07:00')).toBeNull();
    // Fim às 14:30 de 10/12 serve a aula das 18:00 do mesmo dia.
    expect(doDia([contrato({ endsAt: br('2026-12-10', '14:30') })], '2026-12-10', '18:00')).not.toBeNull();
    // Início às 14:30 de 03/12 serve a aula das 08:00 do mesmo dia, e não a de 02/12.
    expect(doDia([contrato({ startsAt: br('2026-12-03', '14:30') })], '2026-12-03', '08:00')).not.toBeNull();
    expect(doDia([contrato({ startsAt: br('2026-12-03', '14:30') })], '2026-12-02', '18:00')).toBeNull();
  });

  it('renovação sobreposta: até a véspera vale o antigo, depois o novo', () => {
    const contratos = [
      contrato({ id: 'antigo', endsAt: br('2026-12-09') }),
      contrato({ id: 'novo', startsAt: br('2026-12-10'), endsAt: br('2027-12-10') }),
    ];
    expect(doDia(contratos, '2026-12-09', '18:00').contrato.id).toBe('antigo');
    expect(doDia(contratos, '2026-12-10', '07:00').contrato.id).toBe('novo');
  });

  it('a renovação emendada não vale antes de começar', () => {
    const contratos = [
      contrato({ id: 'antigo', endsAt: br('2026-12-10') }),
      contrato({ id: 'novo', seamless: true, startsAt: br('2026-12-11'), endsAt: br('2027-12-11'), agendaRegra: { func: { aulasSemana: 5 } } }),
    ];
    const r = doDia(contratos, '2026-12-10', '18:00');
    expect(r.contrato.id).toBe('antigo');
    expect(r.regra.aulasSemana).toBe(3);
    expect(doDia(contratos, '2026-12-11', '07:00').regra.aulasSemana).toBe(5);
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

  it('com o Flow valendo e o Move vencido, a aula de funcional diz que o Move venceu', () => {
    const s = situacaoParaMarcar(base({ contratos: [flow(), contrato({ endsAt: br('2026-11-28') })] }));
    expect(s).toMatchObject({ pode: false, motivo: 'sem-contrato', texto: 'Contrato vencido em 28/11' });
  });

  it('a aula do dia seguinte ao fim diz quando venceu', () => {
    const s = situacaoParaMarcar(base({ aula: aula({ dia: '2026-12-11', inicio: '07:00' }), contratos: [contrato({ endsAt: br('2026-12-10') })] }));
    expect(s.texto).toBe('Contrato vencido em 10/12');
  });

  it('remarcar a própria aula cancelada fora do prazo não soma no limite', () => {
    const cancelada = reserva('a1', 'checkin', 'cancelada', { canceladaNoPrazo: false });
    const a = aula({ reservas: [cancelada] });
    const s = situacaoParaMarcar(base({ aula: a, aulas: [...marcadas(2), a] }));
    expect(s).toMatchObject({ pode: true, texto: '2 de 3 nesta semana' });
  });

  it('conta só as aulas da semana da aula', () => {
    const outra = Array.from({ length: 3 }, (_, i) => aula({ chave: `y${i}`, dia: '2026-12-15', reservas: [reserva('a1', 'fixo', 'marcada')] }));
    expect(situacaoParaMarcar(base({ aulas: outra }))).toMatchObject({ pode: true, texto: '0 de 3 nesta semana' });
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
    expect(r.pil[0]).toEqual({ gradeId: 'gp', horarioId: 'p1', modalidadeId: 'pil', gradeName: 'Pilates', diaSemana: 2, inicio: '08:00', desde: '2026-12-08', ativa: true });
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

  it('o fixo de grade inativa não conta no limite', () => {
    const inativa = { id: 'gi', name: 'Pilates antigo', modalidadeId: 'pil', ativo: false, horarios: [
      { id: 'i1', diaSemana: 2, inicio: '10:00', vagas: 4 }, { id: 'i2', diaSemana: 4, inicio: '10:00', vagas: 4 },
    ] };
    const gs = [...grades, inativa];
    const fixos = [fx('gi', 'i1', [al('a1')]), fx('gi', 'i2', [al('a1')])];
    expect(fixosDoAluno({ fixos, grades: gs, leadId: 'a1' }).pil.map((f) => f.ativa)).toEqual([false, false]);
    expect(situacaoParaFixo(base({ fixos, grades: gs })).pode).toBe(true);
  });

  it('contrato que começa às 14:30 do primeiro dia deixa pôr o fixo das 08:00', () => {
    // desde 10/12 (quinta) e horário p2 de quinta às 08:00.
    expect(situacaoParaFixo(base({ horario: grades[0].horarios[1], contratos: [flow({ startsAt: br('2026-12-10', '14:30') })] })).pode).toBe(true);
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

  it('com foraDe, sai a aula em que o aluno está fora (trancado ou sem contrato)', () => {
    const docs = [doc('2026-12-10', '07:00', 'f2', [reserva('a1', 'checkin', 'marcada')])];
    const foraDe = (leadId, mod, dia) => (dia === '2026-12-08' || dia === '2026-12-10' ? 'trancado' : null);
    const r = proximasAulasDoAluno({ leadId: 'a1', fixos, grades, docs, hoje: '2026-12-07', agora: br('2026-12-07', '09:00'), foraDe });
    expect(r.map((a) => a.dia)).toEqual(['2026-12-15']);
  });

  it('com agora, sai a aula de hoje que já começou', () => {
    const docs = [doc('2026-12-08', '07:00', 'f2', [reserva('a1', 'checkin', 'marcada')])];
    const args = { leadId: 'a1', fixos, grades, docs, hoje: '2026-12-08', dias: 1 };
    expect(proximasAulasDoAluno(args).map((a) => a.inicio)).toEqual(['07:00', '18:00']);
    expect(proximasAulasDoAluno({ ...args, agora: br('2026-12-08', '07:00') }).map((a) => a.inicio)).toEqual(['18:00']);
    expect(proximasAulasDoAluno({ ...args, agora: br('2026-12-08', '06:59') }).map((a) => a.inicio)).toEqual(['07:00', '18:00']);
  });

  it('a fixa conta a partir do desde e até o fim da janela; aula cancelada pela academia sai', () => {
    const docs = [doc('2026-12-08', '18:00', 'f1', [], { status: 'cancelada' })];
    const r = proximasAulasDoAluno({ leadId: 'a1', fixos, grades, docs, hoje: '2026-12-01', dias: 21 });
    // De 01/12 a 21/12: terças 01 (antes do desde), 08 (cancelada), 15.
    expect(r.map((a) => a.dia)).toEqual(['2026-12-15']);
  });
});

describe('aba Aulas da ficha', () => {
  it('contratosDaAgenda: todos os do aluno, os que valem primeiro e os que acabaram no fim', () => {
    const agora = new Date('2026-12-02T13:00:00Z');
    const r = contratosDaAgenda({
      leadId: 'a1', agora, planos: [{ id: 'pl', modalityIds: ['fun'], agenda: { fun: { aulasSemana: 3 } } }],
      contratos: [
        { id: 'futuro', leadId: 'a1', status: 'ativo', startsAt: new Date('2027-01-01'), endsAt: new Date('2027-12-31'), agendaRegra: { pil: { aulasSemana: 2 } } },
        { id: 'vale', leadId: 'a1', status: 'ativo', planId: 'pl', startsAt: new Date('2026-01-01'), endsAt: new Date('2026-12-31') },
        { id: 'velho', leadId: 'a1', status: 'ativo', startsAt: new Date('2025-01-01'), endsAt: new Date('2025-12-31') },
        { id: 'cancelado', leadId: 'a1', status: 'cancelado', endsAt: new Date('2027-12-31') },
        { id: 'outro', leadId: 'b2', status: 'ativo', endsAt: new Date('2027-12-31') },
      ],
    });
    expect(r.map((x) => x.contrato.id)).toEqual(['vale', 'futuro', 'velho', 'cancelado']);
    expect(r.map((x) => x.situacao)).toEqual(['a_vencer', 'agendado', 'vencido', 'cancelado']);
    expect(r[0].regras.fun.aulasSemana).toBe(3);
    expect(r[1].regras.pil.aulasSemana).toBe(2);
  });

  it('proximoDiaDoHorario: hoje só se ainda não começou', () => {
    // Quarta, 02/12/2026, 10h em Brasília.
    const agora = new Date('2026-12-02T13:00:00Z');
    expect(proximoDiaDoHorario({ horario: { diaSemana: 3, inicio: '18:00' }, hoje: '2026-12-02', agora })).toBe('2026-12-02');
    expect(proximoDiaDoHorario({ horario: { diaSemana: 3, inicio: '07:00' }, hoje: '2026-12-02', agora })).toBe('2026-12-09');
    expect(proximoDiaDoHorario({ horario: { diaSemana: 1, inicio: '07:00' }, hoje: '2026-12-02', agora })).toBe('2026-12-07');
    expect(proximoDiaDoHorario({ horario: { diaSemana: 7, inicio: '09:00' }, hoje: '2026-12-02', agora })).toBe('2026-12-06');
    // Contrato agendado para 10/12 (quinta): a primeira aula a partir dele.
    expect(proximoDiaDoHorario({ horario: { diaSemana: 1, inicio: '07:00' }, hoje: '2026-12-02', agora, aPartirDe: '2026-12-10' })).toBe('2026-12-14');
    expect(proximoDiaDoHorario({ horario: { diaSemana: 4, inicio: '07:00' }, hoje: '2026-12-02', agora, aPartirDe: '2026-12-10' })).toBe('2026-12-10');
  });
});

describe('revisão final do PR 2', () => {
  // A fixa cancelada antes e a avulsa marcada depois, na mesma aula.
  const comAs2 = aula({ reservas: [reserva('a1', 'fixo', 'cancelada', { canceladaNoPrazo: true }), reserva('a1', 'checkin', 'marcada')], ocupadas: 1 });

  it('reservaDe prefere a reserva que vale: conta na semana, já está marcado e aparece nas próximas', () => {
    expect(usoNaSemana({ aulas: [comAs2], leadId: 'a1', modalidadeId: 'func' })).toBe(1);
    expect(situacaoParaMarcar({ aula: comAs2, aluno: { leadId: 'a1' }, contratos: [contrato()], planos, aulas: [comAs2], modalities: MODS }))
      .toMatchObject({ pode: false, motivo: 'ja-marcado' });
    const g = { id: 'g1', name: 'Funcional', modalidadeId: 'func', ativo: true, horarios: [{ id: 'h1', diaSemana: 4, inicio: '18:00', vagas: 8 }] };
    const docs = [{ id: comAs2.chave, ...comAs2 }];
    expect(proximasAulasDoAluno({ leadId: 'a1', fixos: [], grades: [g], docs, hoje: '2026-12-07' }).map((a) => a.chave)).toEqual([comAs2.chave]);
  });

  it('a cancelada fora do prazo conta mesmo com outra cancelada no prazo depois', () => {
    const a = aula({ reservas: [reserva('a1', 'fixo', 'cancelada', { canceladaNoPrazo: false }), reserva('a1', 'checkin', 'cancelada', { canceladaNoPrazo: true })] });
    expect(usoNaSemana({ aulas: [a], leadId: 'a1', modalidadeId: 'func' })).toBe(1);
  });

  it('o fixo retirado (com ate) sai de fixosDoAluno, das vagas de fixo e do limite de fixos', () => {
    const g = { id: 'g1', name: 'Funcional', modalidadeId: 'func', ativo: true, horarios: [{ id: 'h1', diaSemana: 4, inicio: '18:00', vagas: 1 }] };
    const doc = { gradeId: 'g1', horarioId: 'h1', modalidadeId: 'func', alunos: [{ leadId: 'a1', desde: '2026-11-05', ate: '2026-12-10' }] };
    expect(fixosDoAluno({ fixos: [doc], grades: [g], leadId: 'a1' })).toEqual({});
    expect(vagasDeFixo({ horario: g.horarios[0], fixosDoc: doc })).toBe(1);
    expect(situacaoParaFixo({ aluno: { leadId: 'a1' }, grade: g, horario: g.horarios[0], fixos: [doc], grades: [g], contratos: [contrato()], planos, desde: '2026-12-10', modalities: MODS }))
      .toMatchObject({ pode: true });
  });
});

describe('o contrato pela data do cancelamento e do trancamento (PR 3, decisão 16)', () => {
  const doDia = (contratos, dia, modalidadeId = 'func') =>
    contratoDoDia({ contratos, planos, leadId: 'a1', modalidadeId, dia });

  it('cancelado em 10/12 vale em 10/12 e não vale em 11/12', () => {
    const c = contrato({ status: 'cancelado', cancelledAt: br('2026-12-10', '15:00') });
    expect(doDia([c], '2026-12-10')?.contrato.id).toBe('c1');
    expect(doDia([c], '2026-12-11')).toBeNull();
  });

  it('trancado em 10/12 vale em 09/12 e não vale em 10/12 nem em 20/12', () => {
    const c = contrato({ status: 'trancado', pausedAt: br('2026-12-10', '09:00'), endsAt: br('2026-12-15') });
    expect(doDia([c], '2026-12-09')?.contrato.id).toBe('c1');
    expect(doDia([c], '2026-12-10')).toBeNull();
    expect(doDia([c], '2026-12-20')).toBeNull();
  });

  it('situacaoParaMarcar com contrato trancado diz "Contrato trancado"', () => {
    const s = situacaoParaMarcar({
      aula: aula(), aluno: { leadId: 'a1' }, planos, aulas: [], modalities: MODS,
      contratos: [contrato({ status: 'trancado', pausedAt: br('2026-12-01') })],
    });
    expect(s).toMatchObject({ pode: false, motivo: 'trancado', texto: 'Contrato trancado' });
  });

  it('situacaoNoDia: vale, trancado ou sem-contrato', () => {
    const base = { planos, leadId: 'a1', dia: '2026-12-10' };
    expect(situacaoNoDia({ ...base, contratos: [contrato()], modalidadeId: 'func' })).toBe('vale');
    expect(situacaoNoDia({ ...base, contratos: [contrato({ status: 'trancado', pausedAt: br('2026-12-01') })], modalidadeId: 'func' })).toBe('trancado');
    expect(situacaoNoDia({ ...base, contratos: [], modalidadeId: 'func' })).toBe('sem-contrato');
  });

  it('foraDe: Flow ativo e Move trancado; aluno sem contrato', () => {
    const foraDe = foraDaAgenda({
      contratos: [flow(), contrato({ status: 'trancado', pausedAt: br('2026-12-01') })],
      planos,
    });
    expect(foraDe('a1', 'pil', '2026-12-10')).toBeNull();
    expect(foraDe('a1', 'func', '2026-12-10')).toBe('trancado');
    expect(foraDe('a2', 'func', '2026-12-10')).toBe('sem-contrato');
  });
});

describe('fixo e próximas aulas com quem está fora (PR 3, Tarefa 2)', () => {
  const al = (leadId) => ({ leadId, nome: `Aluno ${leadId}`, desde: '2026-12-01', porUid: 'u' });
  const fixosDoc = { gradeId: 'gp', horarioId: 'p1', alunos: Array.from({ length: 8 }, (_, i) => al(`x${i}`)) };

  it('vagasDeFixo não conta quem está em semContrato', () => {
    expect(vagasDeFixo({ horario: { vagas: 8 }, fixosDoc })).toBe(0);
    expect(vagasDeFixo({ horario: { vagas: 8 }, fixosDoc, semContrato: ['x3'] })).toBe(1);
  });

  it('situacaoParaFixo libera a vaga de fixo de quem está sem contrato, e não a do trancado', () => {
    const grades = [{ id: 'gp', name: 'Pilates', modalidadeId: 'pil', ativo: true, horarios: [{ id: 'p1', diaSemana: 2, inicio: '08:00', vagas: 8 }] }];
    const args = {
      aluno: { leadId: 'a1' }, grade: grades[0], horario: grades[0].horarios[0], fixos: [{ ...fixosDoc, modalidadeId: 'pil' }], grades,
      contratos: [flow()], planos, desde: '2026-12-08', modalities: MODS,
    };
    expect(situacaoParaFixo(args).motivo).toBe('sem-vaga');
    expect(situacaoParaFixo({ ...args, foraDe: (id) => (id === 'x3' ? 'sem-contrato' : null) }).pode).toBe(true);
    expect(situacaoParaFixo({ ...args, foraDe: (id) => (id === 'x3' ? 'trancado' : null) }).motivo).toBe('sem-vaga');
  });

  it('proximasAulasDoAluno mostra a aula cancelada pela academia e não a que o aluno cancelou', () => {
    const grades = [{ id: 'gf', name: 'Funcional', modalidadeId: 'func', ativo: true, horarios: [
      { id: 'f1', diaSemana: 2, inicio: '18:00', vagas: 8 },
      { id: 'f2', diaSemana: 4, inicio: '07:00', vagas: 8 },
    ] }];
    const docs = [
      { id: 'gf_2026-12-08_1800', gradeId: 'gf', horarioId: 'f1', modalidadeId: 'func', dia: '2026-12-08', inicio: '18:00', vagas: 8, status: 'cancelada',
        reservas: [reserva('a1', 'checkin', 'cancelada', { canceladaNoPrazo: null, creditoDaAcademia: true, canceladaComo: 'academia' })] },
      { id: 'gf_2026-12-10_0700', gradeId: 'gf', horarioId: 'f2', modalidadeId: 'func', dia: '2026-12-10', inicio: '07:00', vagas: 8, status: 'aberta',
        reservas: [reserva('a1', 'checkin', 'cancelada', { canceladaNoPrazo: true })] },
    ];
    const r = proximasAulasDoAluno({ leadId: 'a1', fixos: [], grades, docs, hoje: '2026-12-07' });
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ dia: '2026-12-08', cancelada: true });
  });
});

describe('situacaoParaMarcar no limite, com o saldo (PR 3, Tarefa 4)', () => {
  const tres = Array.from({ length: 3 }, (_, i) => aula({ chave: `z${i}`, dia: '2026-12-08', reservas: [reserva('a1', 'fixo', 'marcada')] }));
  const base = (extra = {}) => ({ aula: aula(), aluno: { leadId: 'a1' }, contratos: [contrato()], planos, aulas: tres, modalities: MODS, ...extra });
  const comCredito = { proximo: 'aluno', motivo: null, total: 1, usadasNoPeriodo: 0, quantidade: 2, periodo: 'mes', dia: '2026-12-10' };

  it('3 de 3 com crédito: entra como reposição', () => {
    const s = situacaoParaMarcar(base({ saldo: comCredito }));
    expect(s).toMatchObject({ pode: true, motivo: 'reposicao', origem: 'reposicao', creditoUsado: 'aluno', texto: 'Passa do limite da semana. Entra como reposição.', uso: 3, limite: 3 });
    expect(situacaoParaMarcar(base({ saldo: { ...comCredito, proximo: 'academia' } })).creditoUsado).toBe('academia');
  });

  it('3 de 3 sem crédito: sem-credito, com a exceção', () => {
    const s = situacaoParaMarcar(base({ saldo: { ...comCredito, proximo: null, motivo: 'sem-credito', total: 0 } }));
    expect(s).toMatchObject({ pode: false, motivo: 'sem-credito', podeExcecao: true, texto: 'Já fez 3 de 3 nesta semana e não tem crédito de reposição.' });
  });

  it('3 de 3 com as reposições do período usadas', () => {
    const s = situacaoParaMarcar(base({ saldo: { ...comCredito, proximo: null, motivo: 'reposicoes-usadas', usadasNoPeriodo: 2 } }));
    expect(s).toMatchObject({ pode: false, motivo: 'reposicoes-usadas', podeExcecao: true, texto: 'Já fez 3 de 3 nesta semana e usou as 2 reposições de dezembro.' });
    const uma = situacaoParaMarcar(base({ saldo: { ...comCredito, proximo: null, motivo: 'reposicoes-usadas', quantidade: 1, usadasNoPeriodo: 1 } }));
    expect(uma.texto).toBe('Já fez 3 de 3 nesta semana e usou a reposição de dezembro.');
  });

  it('3 de 3, sem crédito e a aula lotada: lotada, sem exceção', () => {
    const s = situacaoParaMarcar(base({ aula: aula({ ocupadas: 8 }), saldo: { ...comCredito, proximo: null, motivo: 'sem-credito' } }));
    expect(s).toMatchObject({ pode: false, motivo: 'lotada', podeExcecao: false });
  });

  it('3 de 3 com o saldo ainda não lido: limite, sem decidir', () => {
    expect(situacaoParaMarcar(base())).toMatchObject({ pode: false, motivo: 'limite', texto: 'Já fez 3 de 3 nesta semana', podeExcecao: true, saldo: null });
  });

  it('contrato trancado: sem exceção', () => {
    const s = situacaoParaMarcar(base({ contratos: [contrato({ status: 'trancado', pausedAt: br('2026-12-01') })], saldo: comCredito }));
    expect(s.motivo).toBe('trancado');
    expect(s.podeExcecao).toBeFalsy();
  });

  it('abaixo do limite nada muda', () => {
    const s = situacaoParaMarcar(base({ aulas: tres.slice(0, 2), saldo: comCredito }));
    expect(s).toMatchObject({ pode: true, motivo: null, texto: '2 de 3 nesta semana' });
  });
});

describe('revisão das Tarefas 1 a 5 do PR 3', () => {
  it('a renovação cancelada antes de começar não vale no dia do início', () => {
    const a = contrato({ id: 'A', endsAt: br('2026-12-09') });
    const b = contrato({
      id: 'B', renewedFromId: 'A', status: 'cancelado',
      startsAt: br('2026-12-10'), endsAt: br('2027-12-10'), cancelledAt: br('2026-12-10'),
    });
    expect(contratoDoDia({ contratos: [a, b], planos, leadId: 'a1', modalidadeId: 'func', dia: '2026-12-10' })).toBeNull();
  });

  it('trancou e renovou sem reativar: depois da renovação não está mais trancado', () => {
    const a2 = contrato({ id: 'A2', status: 'trancado', startsAt: br('2026-01-01'), endsAt: br('2026-06-30'), pausedAt: br('2026-06-01') });
    const b2 = contrato({ id: 'B2', renewedFromId: 'A2', startsAt: br('2026-07-01'), endsAt: br('2026-12-31') });
    const base = { contratos: [a2, b2], planos, leadId: 'a1', modalidadeId: 'func' };
    expect(situacaoNoDia({ ...base, dia: '2026-06-15' })).toBe('trancado');
    expect(situacaoNoDia({ ...base, dia: '2027-01-10' })).toBe('sem-contrato');
    const s = situacaoParaMarcar({ aula: aula({ dia: '2027-01-10' }), aluno: { leadId: 'a1' }, contratos: [a2, b2], planos, aulas: [], modalities: MODS });
    expect(s).toMatchObject({ pode: false, motivo: 'sem-contrato', texto: 'Contrato vencido em 31/12' });
  });

  it('o fixo depois do fim do contrato não conta no uso da semana', () => {
    const grades = [{ id: 'gf', name: 'Funcional', modalidadeId: 'func', ativo: true, horarios: [
      { id: 'seg', diaSemana: 1, inicio: '18:00', vagas: 8 },
      { id: 'qui', diaSemana: 4, inicio: '18:00', vagas: 8 },
    ] }];
    const fixos = [{ gradeId: 'gf', horarioId: 'qui', modalidadeId: 'func', alunos: [{ leadId: 'a1', nome: 'Ana', desde: '2026-11-02' }] }];
    const contratos = [contrato({ endsAt: br('2026-12-09'), agendaRegra: { func: { aulasSemana: 1 } } })];
    const foraDe = foraDaAgenda({ contratos, planos });
    const aulas = aulasDaSemana({ grades, fixos, docs: [], segunda: '2026-12-07', agora: br('2026-12-05'), foraDe });
    const segunda = aulas.find((a) => a.dia === '2026-12-07');
    const s = situacaoParaMarcar({ aula: segunda, aluno: { leadId: 'a1' }, contratos, planos, aulas, modalities: MODS });
    expect(s).toMatchObject({ pode: true, uso: 0, limite: 1 });
  });
});

// Bug de regra achado na caça de cenários de 12/12/2026: o aluno com Pilates e
// Funcional marcava as duas aulas no mesmo horário. Johnny: "não tem como ele
// estar em dois horários".
describe('aula no mesmo horário', () => {
  const pilates = (extra = {}) => aula({
    chave: 'g2_2026-12-10_1800', gradeId: 'g2', modalidadeId: 'pil', duracaoMin: 60,
    reservas: [reserva('a1', 'checkin', 'marcada')], ...extra,
  });
  const base = (aulas, extra = {}) => ({ aula: aula({ duracaoMin: 60 }), aluno: { leadId: 'a1' }, contratos: [contrato(), flow()], planos, aulas, modalities: MODS, ...extra });

  it('marcado no Pilates das 18:00, não marca o Funcional das 18:00', () => {
    const s = situacaoParaMarcar(base([pilates()]));
    expect(s).toMatchObject({ pode: false, motivo: 'mesmo-horario', texto: 'Já está na aula de Pilates das 18:00, no mesmo horário' });
  });

  it('a aula que cruza pela duração também barra; a que encosta não', () => {
    expect(situacaoParaMarcar(base([pilates({ inicio: '17:30' })])).motivo).toBe('mesmo-horario');
    expect(situacaoParaMarcar(base([pilates({ inicio: '18:45', duracaoMin: 30 })])).motivo).toBe('mesmo-horario');
    expect(situacaoParaMarcar(base([pilates({ inicio: '17:00' })])).pode).toBe(true);
    expect(situacaoParaMarcar(base([pilates({ inicio: '19:00' })])).pode).toBe(true);
  });

  it('outro dia, reserva cancelada, de quem não ocupa vaga, aula cancelada ou de outro aluno não barram', () => {
    expect(situacaoParaMarcar(base([pilates({ dia: '2026-12-09' })])).pode).toBe(true);
    expect(situacaoParaMarcar(base([pilates({ reservas: [reserva('a1', 'checkin', 'cancelada', { canceladaNoPrazo: true })] })])).pode).toBe(true);
    expect(situacaoParaMarcar(base([pilates({ reservas: [reserva('a1', 'fixo', 'marcada', { fora: true })] })])).pode).toBe(true);
    expect(situacaoParaMarcar(base([pilates({ status: 'cancelada' })])).pode).toBe(true);
    expect(situacaoParaMarcar(base([pilates({ reservas: [reserva('b2', 'checkin', 'marcada')] })])).pode).toBe(true);
  });

  it('vale também na mesma modalidade, e sem duração a aula dura 60 minutos', () => {
    const outra = aula({ chave: 'g3_2026-12-10_1830', gradeId: 'g3', inicio: '18:30', reservas: [reserva('a1', 'checkin', 'marcada')] });
    expect(aulaNoMesmoHorario({ aula: aula(), aulas: [outra], leadId: 'a1' })?.chave).toBe('g3_2026-12-10_1830');
    expect(aulaNoMesmoHorario({ aula: aula(), aulas: [{ ...outra, inicio: '19:00' }], leadId: 'a1' })).toBeNull();
  });
});

// A conta da semana da Agenda (src/lib/agenda/semana.js). O instante da aula
// sai no horário de Brasília, seja qual for o fuso do processo, então este
// arquivo põe o processo em UTC antes de importar e confere de novo num fuso
// do outro lado do mundo.

/* global process -- o lint de src/ é o do navegador, e este teste troca o fuso do processo do Node */
import { describe, it, expect, vi, afterAll } from 'vitest';

const fusoDaMaquina = vi.hoisted(() => {
  const antes = process.env.TZ;
  process.env.TZ = 'UTC';
  return antes;
});

import {
  segundaDe, diasDaSemana, chaveDaAula, instanteDaAula, ehFixoNoDia,
  ocupadasDe, conciliarFixos, aulasDaSemana, horarioDaAula, problemaDeVagasComAulas,
} from '../agenda/semana.js';

afterAll(() => {
  if (fusoDaMaquina === undefined) delete process.env.TZ;
  else process.env.TZ = fusoDaMaquina;
});

const SEGUNDA = '2026-12-07';
// Depois da semana: a aula gravada fica com o que foi gravado (a futura segue a grade).
const DEPOIS = new Date('2026-12-20T12:00:00Z');

const grade = (extra = {}) => ({
  id: 'g1', name: 'Funcional manhã', modalidadeId: 'func', unitId: 'u1',
  professorId: 'p1', professorName: 'Heloísa', ativo: true, prazos: { cancelaAteMin: 10 },
  horarios: [
    { id: 'h1', diaSemana: 2, inicio: '18:00', duracaoMin: 50, vagas: 5, vagasExperimental: 1 },
    { id: 'h2', diaSemana: 4, inicio: '07:30', vagas: 8, vagasExperimental: 0 },
  ],
  ...extra,
});

const fixos = (alunos, extra = {}) => ({ id: 'g1_h1', gradeId: 'g1', horarioId: 'h1', modalidadeId: 'func', alunos, alunoIds: alunos.map((a) => a.leadId), ...extra });
const fixo = (leadId, desde) => ({ leadId, nome: `Aluno ${leadId}`, desde, porUid: 'u' });
const reserva = (leadId, origem, status) => ({ leadId, nome: `Aluno ${leadId}`, contractId: null, origem, status });

describe('dias da semana', () => {
  it('a troca de fuso pegou', () => {
    expect(new Date(0).getTimezoneOffset()).toBe(0);
  });

  it('segundaDe acha a segunda da semana, de segunda a domingo', () => {
    expect(segundaDe('2026-12-06')).toBe('2026-11-30');
    expect(segundaDe('2026-12-07')).toBe('2026-12-07');
    expect(segundaDe('2026-12-10')).toBe('2026-12-07');
    expect(segundaDe('2026-12-13')).toBe('2026-12-07');
    expect(segundaDe('2026-02-31')).toBeNull();
  });

  it('diasDaSemana dá os sete dias com o número do DIAS_DA_SEMANA', () => {
    const dias = diasDaSemana(SEGUNDA);
    expect(dias).toHaveLength(7);
    expect(dias[0]).toEqual({ dia: '2026-12-07', diaSemana: 1 });
    expect(dias[6]).toEqual({ dia: '2026-12-13', diaSemana: 7 });
  });

  it('chaveDaAula tira os dois-pontos da hora', () => {
    expect(chaveDaAula('g1', '2026-12-08', '07:30')).toBe('g1_2026-12-08_0730');
  });

  it('instanteDaAula é a hora de Brasília em UTC', () => {
    expect(instanteDaAula('2026-12-08', '18:00').toISOString()).toBe('2026-12-08T21:00:00.000Z');
  });

  it('instanteDaAula não muda com o processo em outro fuso', () => {
    const antes = process.env.TZ;
    process.env.TZ = 'Asia/Tokyo';
    try {
      expect(new Date(0).getTimezoneOffset()).toBe(-540);
      expect(instanteDaAula('2026-12-08', '18:00').toISOString()).toBe('2026-12-08T21:00:00.000Z');
    } finally {
      process.env.TZ = antes;
    }
  });

  it('ehFixoNoDia compara o desde com o dia', () => {
    expect(ehFixoNoDia({ desde: '2026-12-08' }, '2026-12-08')).toBe(true);
    expect(ehFixoNoDia({ desde: '2026-12-01' }, '2026-12-08')).toBe(true);
    expect(ehFixoNoDia({ desde: '2026-12-09' }, '2026-12-08')).toBe(false);
  });

  it('ehFixoNoDia com desde vazio ou inválido é false', () => {
    expect(ehFixoNoDia({ desde: '' }, '2026-12-08')).toBe(false);
    expect(ehFixoNoDia({ desde: '2026-02-31' }, '2026-12-08')).toBe(false);
    expect(ehFixoNoDia({ desde: '0' }, '2026-12-08')).toBe(false);
    expect(ehFixoNoDia({}, '2026-12-08')).toBe(false);
    expect(ehFixoNoDia(null, '2026-12-08')).toBe(false);
  });
});

describe('ocupadasDe', () => {
  it('conta marcada, presente e faltou e não conta cancelada', () => {
    expect(ocupadasDe([
      reserva('a', 'avulsa', 'marcada'), reserva('b', 'fixo', 'presente'),
      reserva('c', 'fixo', 'faltou'), reserva('d', 'fixo', 'cancelada'),
    ])).toBe(3);
    expect(ocupadasDe(undefined)).toBe(0);
  });
});

describe('conciliarFixos', () => {
  it('põe no começo o fixo do dia sem reserva, na ordem do documento', () => {
    const existentes = [reserva('x', 'avulsa', 'marcada')];
    const r = conciliarFixos(existentes, fixos([fixo('b', '2026-12-01'), fixo('a', '2026-12-08'), fixo('z', '2026-12-09')]), '2026-12-08');
    expect(r.map((x) => x.leadId)).toEqual(['b', 'a', 'x']);
    expect(r[0]).toEqual({ leadId: 'b', nome: 'Aluno b', contractId: null, origem: 'fixo', status: 'marcada' });
    expect(existentes).toHaveLength(1);
  });

  it('não põe o fixo que já tem reserva valendo ou fixa cancelada', () => {
    const r = conciliarFixos([reserva('a', 'fixo', 'cancelada'), reserva('b', 'avulsa', 'marcada')], fixos([fixo('a', '2026-12-01'), fixo('b', '2026-12-01')]), '2026-12-08');
    expect(r.map((x) => `${x.leadId}:${x.status}`)).toEqual(['a:cancelada', 'b:marcada']);
  });

  it('a avulsa cancelada não segura o fixo, e continua lá', () => {
    const avulsa = reserva('a', 'avulsa', 'cancelada');
    const r = conciliarFixos([avulsa], fixos([fixo('a', '2026-12-08')]), '2026-12-08');
    expect(r.map((x) => `${x.leadId}:${x.origem}:${x.status}`)).toEqual(['a:fixo:marcada', 'a:avulsa:cancelada']);
  });

  it('tira a fixa marcada de quem saiu dos fixos e deixa a cancelada e a presente', () => {
    const r = conciliarFixos([
      reserva('saiu', 'fixo', 'marcada'), reserva('cancelou', 'fixo', 'cancelada'),
      reserva('veio', 'fixo', 'presente'), reserva('avulso', 'avulsa', 'marcada'),
    ], fixos([]), '2026-12-08');
    expect(r.map((x) => x.leadId)).toEqual(['cancelou', 'veio', 'avulso']);
  });

  it('tira a fixa marcada de quem só é fixo depois do dia', () => {
    const r = conciliarFixos([reserva('a', 'fixo', 'marcada')], fixos([fixo('a', '2026-12-15')]), '2026-12-08');
    expect(r).toEqual([]);
  });

  it('nunca toca na reserva de check-in', () => {
    const checkin = reserva('c', 'checkin', 'marcada');
    const r = conciliarFixos([checkin], null, '2026-12-08');
    expect(r).toEqual([checkin]);
  });
});

describe('aulasDaSemana', () => {
  // A grade de aula experimental e a de visita (o "Para que é" da Grade) só dão
  // os horários do Agendar: nunca viram aula da Agenda, da ficha nem do app.
  it('ignora as grades de aula experimental e de visita', () => {
    const grades = [grade(), grade({ id: 'g2', tipo: 'experimental', professorId: '' }), grade({ id: 'g3', tipo: 'visita', modalidadeId: '' })];
    const aulas = aulasDaSemana({ grades, fixos: [], docs: [], segunda: SEGUNDA });
    expect(aulas.map((a) => a.gradeId)).toEqual(['g1', 'g1']);
  });

  it('a grade com um horário na terça e um na quinta dá as duas aulas nas datas certas', () => {
    const aulas = aulasDaSemana({ grades: [grade()], fixos: [], docs: [], segunda: SEGUNDA });
    expect(aulas.map((a) => a.chave)).toEqual(['g1_2026-12-08_1800', 'g1_2026-12-10_0730']);
    expect(aulas[0]).toEqual({
      chave: 'g1_2026-12-08_1800', gradeId: 'g1', horarioId: 'h1', modalidadeId: 'func', unitId: 'u1',
      professorId: 'p1', professorName: 'Heloísa', gradeName: 'Funcional manhã',
      dia: '2026-12-08', diaSemana: 2, inicio: '18:00', duracaoMin: 50, vagas: 5, status: 'aberta',
      reservas: [], ocupadas: 0, fila: [], gravada: false, prazos: { cancelaAteMin: 10 },
    });
    expect(aulas[1].duracaoMin).toBe(60);
  });

  it('ordena por dia e depois pela hora', () => {
    const g = grade({ horarios: [
      { id: 'a', diaSemana: 3, inicio: '19:00', vagas: 5 },
      { id: 'b', diaSemana: 3, inicio: '06:00', vagas: 5 },
      { id: 'c', diaSemana: 1, inicio: '20:00', vagas: 5 },
    ] });
    const aulas = aulasDaSemana({ grades: [g], fixos: [], docs: [], segunda: SEGUNDA });
    expect(aulas.map((a) => `${a.dia} ${a.inicio}`)).toEqual(['2026-12-07 20:00', '2026-12-09 06:00', '2026-12-09 19:00']);
  });

  it('grade inativa não gera aula, mas a aula gravada dela aparece', () => {
    const doc = { id: 'g1_2026-12-08_1800', gradeId: 'g1', horarioId: 'h1', modalidadeId: 'func', unitId: 'u1', professorId: 'p1', professorName: 'Heloísa', dia: '2026-12-08', inicio: '18:00', duracaoMin: 50, vagas: 5, status: 'aberta', reservas: [reserva('a', 'avulsa', 'marcada')], fila: [] };
    expect(aulasDaSemana({ grades: [grade({ ativo: false })], fixos: [], docs: [], segunda: SEGUNDA })).toEqual([]);
    const aulas = aulasDaSemana({ grades: [grade({ ativo: false })], fixos: [], docs: [doc], segunda: SEGUNDA });
    expect(aulas).toHaveLength(1);
    expect(aulas[0]).toMatchObject({ chave: doc.id, gravada: true, ocupadas: 1, diaSemana: 2, gradeName: 'Funcional manhã' });
  });

  it('a aula gravada de horário que saiu da grade ou de grade que sumiu aparece', () => {
    const doc = (gradeId, horarioId, inicio) => ({ id: `${gradeId}_2026-12-09_${inicio.replace(':', '')}`, gradeId, horarioId, modalidadeId: 'func', dia: '2026-12-09', inicio, vagas: 5, status: 'aberta', reservas: [reserva('a', 'avulsa', 'marcada')] });
    const aulas = aulasDaSemana({ grades: [grade()], fixos: [], docs: [doc('g1', 'velho', '12:00'), doc('sumiu', 'h9', '13:00')], segunda: SEGUNDA });
    expect(aulas.map((a) => a.chave)).toEqual(['g1_2026-12-08_1800', 'g1_2026-12-09_1200', 'sumiu_2026-12-09_1300', 'g1_2026-12-10_0730']);
    expect(aulas[2]).toMatchObject({ gradeName: null, prazos: null, duracaoMin: 60, fila: [] });
  });

  it('sem documento, entra o fixo com desde antes ou no dia, e não o de depois', () => {
    const f = fixos([fixo('a', '2026-12-01'), fixo('b', '2026-12-08'), fixo('c', '2026-12-09')]);
    const [terca] = aulasDaSemana({ grades: [grade()], fixos: [f], docs: [], segunda: SEGUNDA });
    expect(terca.reservas.map((r) => r.leadId)).toEqual(['a', 'b']);
    expect(terca.reservas.every((r) => r.origem === 'fixo' && r.status === 'marcada')).toBe(true);
    expect(terca.ocupadas).toBe(2);
    expect(terca.gravada).toBe(false);
  });

  it('com documento, o fixo novo entra, a fixa marcada de quem saiu some e a cancelada fica', () => {
    const doc = {
      id: 'g1_2026-12-08_1800', gradeId: 'g1', horarioId: 'h1', modalidadeId: 'func', unitId: 'u1',
      professorId: 'p2', professorName: 'Gilson', dia: '2026-12-08', inicio: '18:00', duracaoMin: 45, vagas: 6, status: 'aberta',
      ocupadas: 99,
      reservas: [reserva('saiu', 'fixo', 'marcada'), reserva('cancelou', 'fixo', 'cancelada'), reserva('ck', 'checkin', 'marcada')],
      fila: [{ leadId: 'f' }],
    };
    const f = fixos([fixo('novo', '2026-12-01')]);
    const [terca] = aulasDaSemana({ grades: [grade()], fixos: [f], docs: [doc], segunda: SEGUNDA, agora: DEPOIS });
    expect(terca.reservas.map((r) => `${r.leadId}:${r.status}`)).toEqual(['novo:marcada', 'cancelou:cancelada', 'ck:marcada']);
    expect(terca).toMatchObject({ gravada: true, vagas: 6, professorId: 'p2', professorName: 'Gilson', duracaoMin: 45, ocupadas: 2, fila: [{ leadId: 'f' }] });
  });

  it('a aula órfã mostra só o que está gravado, sem conciliar com os fixos', () => {
    const reservas = [reserva('saiu', 'fixo', 'marcada'), reserva('x', 'avulsa', 'marcada')];
    const doc = { id: 'g1_2026-12-08_1800', gradeId: 'g1', horarioId: 'h1', dia: '2026-12-08', inicio: '18:00', vagas: 5, status: 'aberta', reservas };
    const f = fixos([fixo('novo', '2026-12-01')]);
    const aulas = aulasDaSemana({ grades: [grade({ ativo: false })], fixos: [f], docs: [doc], segunda: SEGUNDA });
    expect(aulas).toHaveLength(1);
    expect(aulas[0].reservas).toEqual(reservas);
    expect(aulas[0].ocupadas).toBe(2);
  });

  it('o horário que mudou de hora leva o fixo só para a hora nova, e a aula antiga fica como gravada', () => {
    const g = grade({ horarios: [{ id: 'h1', diaSemana: 2, inicio: '19:00', vagas: 5 }] });
    const gravadas = [reserva('x', 'avulsa', 'marcada')];
    const doc = { id: 'g1_2026-12-08_1800', gradeId: 'g1', horarioId: 'h1', dia: '2026-12-08', inicio: '18:00', vagas: 5, status: 'aberta', reservas: gravadas };
    const f = fixos([fixo('a', '2026-12-01')]);
    const aulas = aulasDaSemana({ grades: [g], fixos: [f], docs: [doc], segunda: SEGUNDA });
    expect(aulas.map((a) => a.chave)).toEqual(['g1_2026-12-08_1800', 'g1_2026-12-08_1900']);
    expect(aulas[0]).toMatchObject({ gravada: true, reservas: gravadas });
    expect(aulas[1]).toMatchObject({ gravada: false });
    expect(aulas[1].reservas.map((r) => r.leadId)).toEqual(['a']);
  });

  it('a aula gravada de um horário da grade usa o gradeId e o horarioId da grade', () => {
    const doc = { id: 'g1_2026-12-08_1800', gradeId: 'outra', horarioId: 'velho', dia: '2026-12-08', inicio: '18:00', vagas: 7, status: 'aberta', reservas: [] };
    const f = fixos([fixo('a', '2026-12-01')]);
    const [terca] = aulasDaSemana({ grades: [grade()], fixos: [f], docs: [doc], segunda: SEGUNDA, agora: DEPOIS });
    expect(terca).toMatchObject({ gradeId: 'g1', horarioId: 'h1', vagas: 7, gravada: true });
    expect(terca.reservas.map((r) => r.leadId)).toEqual(['a']);
  });
});

describe('horarioDaAula', () => {
  it('acha o horário da grade ativa pelo dia da semana e pela chave', () => {
    expect(horarioDaAula(grade(), '2026-12-08', 'g1_2026-12-08_1800')).toMatchObject({ id: 'h1' });
    expect(horarioDaAula(grade(), '2026-12-10', 'g1_2026-12-10_0730')).toMatchObject({ id: 'h2' });
  });

  it('sem grade, com a grade desligada ou com outro dia da semana, devolve null', () => {
    expect(horarioDaAula(null, '2026-12-08', 'g1_2026-12-08_1800')).toBeNull();
    expect(horarioDaAula(grade({ ativo: false }), '2026-12-08', 'g1_2026-12-08_1800')).toBeNull();
    expect(horarioDaAula(grade(), '2026-12-09', 'g1_2026-12-09_1800')).toBeNull();
  });

  it('o horário que mudou de 07:00 para 08:00 com o mesmo id não acha a aula antiga das 07:00', () => {
    const g = grade({ horarios: [{ id: 'h1', diaSemana: 2, inicio: '08:00', vagas: 5 }] });
    expect(horarioDaAula(g, '2026-12-08', 'g1_2026-12-08_0700')).toBeNull();
    expect(horarioDaAula(g, '2026-12-08', 'g1_2026-12-08_0800')).toMatchObject({ id: 'h1' });
  });

  it('a aula gravada de grade apagada não concilia com os fixos que sobraram', () => {
    const reservas = [reserva('x', 'avulsa', 'marcada')];
    const doc = { id: 'g1_2026-12-08_1800', gradeId: 'g1', horarioId: 'h1', dia: '2026-12-08', inicio: '18:00', vagas: 5, status: 'aberta', reservas };
    const [aula] = aulasDaSemana({ grades: [], fixos: [fixos([fixo('a', '2026-12-01')])], docs: [doc], segunda: SEGUNDA });
    expect(aula.reservas).toEqual(reservas);
  });
});

describe('revisão final do PR 2: fixo com fim e aula futura pela grade', () => {
  it('ehFixoNoDia vale de desde até o dia antes de ate', () => {
    const a = { ...fixo('a', '2026-12-01'), ate: '2026-12-14' };
    expect(ehFixoNoDia(a, '2026-11-30')).toBe(false);
    expect(ehFixoNoDia(a, '2026-12-07')).toBe(true);
    expect(ehFixoNoDia(a, '2026-12-13')).toBe(true);
    expect(ehFixoNoDia(a, '2026-12-14')).toBe(false);
  });

  it('o fixo retirado continua na aula que passou e sai da aula futura', () => {
    const f = fixos([{ ...fixo('a', '2026-12-01'), ate: '2026-12-15' }]);
    const passada = aulasDaSemana({ grades: [grade()], fixos: [f], docs: [], segunda: SEGUNDA, agora: instanteDaAula('2026-12-09', '12:00') })[0];
    expect(passada.reservas.map((r) => r.leadId)).toEqual(['a']);
    const futura = aulasDaSemana({ grades: [grade()], fixos: [f], docs: [], segunda: '2026-12-14', agora: instanteDaAula('2026-12-09', '12:00') })[0];
    expect(futura.reservas).toEqual([]);
  });

  it('a aula gravada que ainda não começou segue o professor, as vagas e a duração da grade de agora', () => {
    const doc = {
      id: 'g1_2026-12-08_1800', gradeId: 'g1', horarioId: 'h1', modalidadeId: 'func', unitId: 'u1',
      professorId: 'p2', professorName: 'Gilson', dia: '2026-12-08', inicio: '18:00', duracaoMin: 45, vagas: 6, status: 'aberta', reservas: [],
    };
    const g = grade({ professorId: 'p3', professorName: 'Leonardo' });
    const antes = aulasDaSemana({ grades: [g], fixos: [], docs: [doc], segunda: SEGUNDA, agora: instanteDaAula('2026-12-08', '17:59') })[0];
    expect(antes).toMatchObject({ gravada: true, professorId: 'p3', professorName: 'Leonardo', vagas: 5, duracaoMin: 50 });
    const depois = aulasDaSemana({ grades: [g], fixos: [], docs: [doc], segunda: SEGUNDA, agora: instanteDaAula('2026-12-08', '18:00') })[0];
    expect(depois).toMatchObject({ professorId: 'p2', professorName: 'Gilson', vagas: 6, duracaoMin: 45 });
    // O filtro de professor da Agenda (a.professorId) acha a aula futura pelo professor novo.
    expect([antes].filter((a) => a.professorId === 'p3')).toHaveLength(1);
  });

  it('problemaDeVagasComAulas recusa baixar as vagas abaixo dos marcados de uma aula futura gravada', () => {
    const doc = { id: 'g1_2026-12-10_0730', gradeId: 'g1', horarioId: 'h2', dia: '2026-12-10', inicio: '07:30', vagas: 8, status: 'aberta', reservas: ['a', 'b', 'c', 'd', 'e'].map((l) => reserva(l, 'checkin', 'marcada')) };
    const passada = { ...doc, id: 'g1_2026-12-03_0730', dia: '2026-12-03' };
    const g = grade({ horarios: [grade().horarios[0], { ...grade().horarios[1], vagas: 4 }] });
    const agora = instanteDaAula('2026-12-08', '12:00');
    expect(problemaDeVagasComAulas({ grade: g, aulas: [passada, doc], fixos: [], agora })).toEqual({
      field: 'horarios', horarioId: 'h2',
      message: 'A aula de quinta, 10/12 às 07:30 já tem 5 alunos marcados. Baixe as vagas depois dessa aula, ou cancele algum aluno.',
    });
    expect(problemaDeVagasComAulas({ grade: g, aulas: [passada], fixos: [], agora })).toBeNull();
    expect(problemaDeVagasComAulas({ grade: grade(), aulas: [doc], fixos: [], agora })).toBeNull();
    expect(problemaDeVagasComAulas({ grade: g, aulas: [{ ...doc, status: 'cancelada' }], fixos: [], agora })).toBeNull();
  });
});

describe('quem não ocupa vaga (PR 3, Tarefa 2)', () => {
  const ANTES = instanteDaAula('2026-12-08', '12:00');
  const quatro = ['a', 'b', 'c', 'd'].map((id) => reserva(id, 'checkin', 'marcada'));
  const docTerca = (extra = {}) => ({ id: 'g1_2026-12-08_1800', gradeId: 'g1', horarioId: 'h1', modalidadeId: 'func', dia: '2026-12-08', inicio: '18:00', vagas: 5, status: 'aberta', reservas: quatro, ...extra });
  const foraDe = (leadId) => (leadId === 'b' ? 'trancado' : null);
  const g4 = () => grade({ horarios: [{ id: 'h1', diaSemana: 2, inicio: '18:00', vagas: 4 }] });

  it('aula futura com 4 marcados e um trancado: ocupadas 3 e a reserva com fora', () => {
    const [terca] = aulasDaSemana({ grades: [g4()], fixos: [], docs: [docTerca()], segunda: SEGUNDA, agora: ANTES, foraDe });
    expect(terca.ocupadas).toBe(3);
    expect(terca.reservas.find((r) => r.leadId === 'b').fora).toBe('trancado');
    expect(terca.reservas.filter((r) => r.fora)).toHaveLength(1);
  });

  it('sem foraDe, ninguém fica fora', () => {
    const [terca] = aulasDaSemana({ grades: [g4()], fixos: [], docs: [docTerca()], segunda: SEGUNDA, agora: ANTES });
    expect(terca.ocupadas).toBe(4);
  });

  it('aula que já começou: ninguém fica fora', () => {
    const [terca] = aulasDaSemana({ grades: [g4()], fixos: [], docs: [docTerca()], segunda: SEGUNDA, agora: DEPOIS, foraDe });
    expect(terca.ocupadas).toBe(4);
    expect(terca.reservas.some((r) => r.fora)).toBe(false);
  });

  it('a reserva presente nunca fica fora', () => {
    const doc = docTerca({ reservas: [reserva('b', 'checkin', 'presente')] });
    const [terca] = aulasDaSemana({ grades: [g4()], fixos: [], docs: [doc], segunda: SEGUNDA, agora: ANTES, foraDe });
    expect(terca.ocupadas).toBe(1);
  });

  it('ocupadasDe pula a reserva com fora', () => {
    expect(ocupadasDe([reserva('a', 'checkin', 'marcada'), { ...reserva('b', 'checkin', 'marcada'), fora: 'sem-contrato' }])).toBe(1);
  });

  it('a aula cancelada não concilia: o fixo novo não entra', () => {
    const doc = docTerca({ status: 'cancelada', reservas: [] });
    const f = fixos([fixo('novo', '2026-12-08')]);
    const [terca] = aulasDaSemana({ grades: [grade()], fixos: [f], docs: [doc], segunda: SEGUNDA, agora: ANTES });
    expect(terca.status).toBe('cancelada');
    expect(terca.reservas).toEqual([]);
  });
});

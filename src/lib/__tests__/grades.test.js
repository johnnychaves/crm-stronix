import { describe, it, expect } from 'vitest';
import {
  PRAZOS_PADRAO, NOME_MAX, rascunhoDaGrade, gerarHorarios, ordenarHorarios, problemaDaGrade,
  gradeDoRascunho, resumoDaGrade, gradesPorModalidade, problemaDeVagasComFixos,
  problemaDeHorarioTirado, problemaDeExcluirComFixos,
} from '../agenda/grades.js';

const modalities = [{ id: 'm1', name: 'Pilates' }, { id: 'm2', name: 'Funcional' }, { id: 'm3', name: 'Musculação' }];
const professores = [
  { id: 'p1', nome: 'Leo', modalidadeIds: ['m1'] },
  { id: 'p2', nome: 'Gilson', modalidadeIds: ['m2'], ativo: false },
];
const ctx = { grades: [], modalities, professores };
const h = (o = {}) => ({ id: 'h_a', diaSemana: 1, inicio: '18:00', duracaoMin: '50', vagas: '4', vagasExperimental: '1', ...o });
const valido = (o = {}) => ({
  id: null, name: 'Pilates manhã', modalidadeId: 'm1', professorId: 'p1', unitId: '', professorIdOriginal: '',
  professorName: '', ativo: true, order: null,
  prazos: { checkinAbreDias: '3', checkinFechaMin: '5', cancelaAteMin: '10', filaFechaMin: '30' },
  horarios: [h()], ...o,
});

describe('rascunhoDaGrade', () => {
  it('grade nova traz os prazos padrão como texto e nenhum horário', () => {
    const r = rascunhoDaGrade(null);
    expect(r).toMatchObject({ id: null, name: '', ativo: true, horarios: [], professorIdOriginal: '' });
    expect(r.prazos).toEqual({ checkinAbreDias: '3', checkinFechaMin: '5', cancelaAteMin: '10', filaFechaMin: '30' });
    expect(PRAZOS_PADRAO.filaFechaMin).toBe(30);
  });
  it('grade gravada vira texto, ordenada, guardando o professor original', () => {
    const r = rascunhoDaGrade({
      id: 'g1', name: 'X', modalidadeId: 'm1', unitId: null, professorId: 'p1', professorName: 'Leo', ativo: false, order: 2,
      prazos: { checkinAbreDias: 7, cancelaAteMin: 'lixo' },
      horarios: [
        { id: 'h_2', diaSemana: 2, inicio: '08:00', duracaoMin: 50, vagas: 4, vagasExperimental: 1 },
        { id: 'h_1', diaSemana: 1, inicio: '09:00', duracaoMin: 50, vagas: 4 },
      ],
    });
    expect(r.professorIdOriginal).toBe('p1');
    expect(r.ativo).toBe(false);
    expect(r.unitId).toBe('');
    expect(r.prazos).toEqual({ checkinAbreDias: '7', checkinFechaMin: '5', cancelaAteMin: '10', filaFechaMin: '30' });
    expect(r.horarios.map((x) => x.id)).toEqual(['h_1', 'h_2']);
    expect(r.horarios[1]).toMatchObject({ duracaoMin: '50', vagas: '4', vagasExperimental: '1', diaSemana: 2 });
  });
  it('aguenta lixo sem lançar', () => {
    expect(() => rascunhoDaGrade({ horarios: 'x', prazos: 5 })).not.toThrow();
    expect(rascunhoDaGrade({ horarios: [null, 3] }).horarios).toEqual([]);
  });
});

describe('gerarHorarios', () => {
  const base = { dias: [1, 2, 3, 4, 5], de: '06:00', ate: '12:00', intervaloMin: 60, duracaoMin: 50, vagas: 4 };
  it('segunda a sexta das 06 às 12 dá 30 linhas', () => {
    const l = gerarHorarios(base);
    expect(l).toHaveLength(30);
    expect(l.filter((x) => x.diaSemana === 3).pop().inicio).toBe('11:00');
    expect(l[0]).toMatchObject({ diaSemana: 1, inicio: '06:00', duracaoMin: '50', vagas: '4', vagasExperimental: '0' });
  });
  it('não repete o que existe', () => {
    const l = gerarHorarios({ ...base, dias: [1] }, [{ diaSemana: 1, inicio: '07:00' }]);
    expect(l.map((x) => x.inicio)).toEqual(['06:00', '08:00', '09:00', '10:00', '11:00']);
  });
  it('não gera com entrada inválida', () => {
    expect(gerarHorarios({ ...base, de: '12:00' })).toEqual([]);
    expect(gerarHorarios({ ...base, de: '13:00' })).toEqual([]);
    expect(gerarHorarios({ ...base, intervaloMin: 0 })).toEqual([]);
    expect(gerarHorarios({ ...base, dias: [] })).toEqual([]);
    expect(gerarHorarios({ ...base, de: '25:00' })).toEqual([]);
  });
  it('vira a noite sem passar de 23:59', () => {
    const l = gerarHorarios({ ...base, dias: [1], de: '22:00', ate: '23:59' });
    expect(l.map((x) => x.inicio)).toEqual(['22:00', '23:00']);
    expect(gerarHorarios({ ...base, dias: [1], de: '22:00', ate: '00:00' })).toEqual([]);
  });
  it('cada linha tem id próprio', () => {
    const l = gerarHorarios(base);
    l.forEach((x) => expect(x.id).toMatch(/^h_[a-z0-9]{1,8}$/));
    expect(new Set(l.map((x) => x.id)).size).toBe(l.length);
  });
});

describe('ordenarHorarios', () => {
  it('por dia e hora', () => {
    const o = ordenarHorarios([h({ id: 'c', diaSemana: 2, inicio: '07:00' }), h({ id: 'b', inicio: '19:00' }), h({ id: 'a', inicio: '06:00' })]);
    expect(o.map((x) => x.id)).toEqual(['a', 'b', 'c']);
  });
});

describe('problemaDaGrade', () => {
  it('grade válida não tem problema', () => {
    expect(problemaDaGrade(valido(), ctx)).toBeNull();
  });
  it('confere cada regra, na ordem', () => {
    const casos = [
      [valido({ name: '  ' }), 'name', 'Dê um nome à grade.'],
      [valido({ modalidadeId: 'zz' }), 'modalidadeId', 'Escolha a modalidade.'],
      [valido({ professorId: 'zz' }), 'professorId', 'Escolha um professor dessa modalidade.'],
      [valido({ horarios: [] }), 'horarios', 'Adicione ao menos um horário.'],
      [valido({ horarios: Array.from({ length: 201 }, (_, i) => h({ id: `h_${i}`, diaSemana: (i % 7) + 1, inicio: `${String(i % 24).padStart(2, '0')}:${String(i % 60).padStart(2, '0')}` })) }), 'horarios', 'A grade aceita até 200 horários.'],
      [valido({ horarios: [h({ diaSemana: 8 })] }), 'horarios', 'Confira o dia e a hora do horário.'],
      [valido({ horarios: [h({ inicio: '24:00' })] }), 'horarios', 'Confira o dia e a hora do horário.'],
      [valido({ horarios: [h({ duracaoMin: '5' })] }), 'horarios', 'A duração vai de 10 a 240 minutos.'],
      [valido({ horarios: [h({ vagas: '0' })] }), 'horarios', 'As vagas vão de 1 a 50.'],
      [valido({ horarios: [h({ vagasExperimental: '5' })] }), 'horarios', 'As vagas de aula experimental não passam das vagas do horário.'],
      [valido({ prazos: { ...valido().prazos, checkinAbreDias: '61' } }), 'prazos', 'Confira os prazos da grade.'],
      [valido({ prazos: { ...valido().prazos, filaFechaMin: '1441' } }), 'prazos', 'Confira os prazos da grade.'],
      [valido({ prazos: { ...valido().prazos, cancelaAteMin: '' } }), 'prazos', 'Confira os prazos da grade.'],
    ];
    casos.forEach(([d, field, message]) => expect(problemaDaGrade(d, ctx)).toMatchObject({ field, message }));
  });
  it('o nome vai até 80 caracteres, contado depois de aparar', () => {
    expect(NOME_MAX).toBe(80);
    expect(problemaDaGrade(valido({ name: ` ${'a'.repeat(80)} ` }), ctx)).toBeNull();
    expect(problemaDaGrade(valido({ name: 'a'.repeat(81) }), ctx)).toEqual({ field: 'name', message: 'O nome vai até 80 caracteres.' });
  });
  it('o problema do horário leva o horarioId', () => {
    const p = problemaDaGrade(valido({ horarios: [h(), h({ id: 'h_b', vagas: '99' })] }), ctx);
    expect(p).toMatchObject({ field: 'horarios', horarioId: 'h_b' });
  });
  it('experimental em branco conta como 0', () => {
    expect(problemaDaGrade(valido({ horarios: [h({ vagasExperimental: '' })] }), ctx)).toBeNull();
  });
  it('dia e hora repetidos apontam o segundo', () => {
    const p = problemaDaGrade(valido({ horarios: [h(), h({ id: 'h_b' })] }), ctx);
    expect(p).toEqual({ field: 'horarios', message: 'Há dois horários no mesmo dia e hora.', horarioId: 'h_b' });
  });
  it('nome repetido ignora caixa e a própria grade', () => {
    const grades = [{ id: 'g1', name: ' pilates MANHÃ ' }];
    expect(problemaDaGrade(valido(), { ...ctx, grades })).toMatchObject({ field: 'name', message: 'Já existe uma grade com esse nome.' });
    expect(problemaDaGrade(valido({ id: 'g1' }), { ...ctx, grades })).toBeNull();
  });
  it('com dois problemas, ganha o primeiro da ordem', () => {
    const grades = [{ id: 'g1', name: 'Pilates manhã' }];
    const c = { ...ctx, grades };
    expect(problemaDaGrade(valido({ modalidadeId: 'zz' }), c).field).toBe('name');
    expect(problemaDaGrade(valido({ modalidadeId: 'zz', horarios: [] }), ctx).field).toBe('modalidadeId');
    expect(problemaDaGrade(valido({ horarios: [h({ duracaoMin: '5', vagas: '0' })] }), ctx).message).toBe('A duração vai de 10 a 240 minutos.');
    const ruim = problemaDaGrade(valido({ horarios: [h(), h({ id: 'h_b' }), h({ id: 'h_c', diaSemana: 2, vagas: '0' })] }), ctx);
    expect(ruim).toMatchObject({ message: 'As vagas vão de 1 a 50.', horarioId: 'h_c' });
    const p = problemaDaGrade(valido({ horarios: [h({ vagas: '0' })], prazos: { ...valido().prazos, checkinAbreDias: '99' } }), ctx);
    expect(p.field).toBe('horarios');
  });
  it('bordas de hora e de número', () => {
    ['6:00', '06:60'].forEach((inicio) => expect(problemaDaGrade(valido({ horarios: [h({ inicio })] }), ctx))
      .toMatchObject({ message: 'Confira o dia e a hora do horário.' }));
    expect(problemaDaGrade(valido({ horarios: [h({ vagas: '4 ' })] }), ctx)).toBeNull();
  });
  it('professor original na lista com a modalidade errada é recusado', () => {
    const d = valido({ modalidadeId: 'm2', professorId: 'p1', professorIdOriginal: 'p1' });
    expect(problemaDaGrade(d, ctx)).toMatchObject({ field: 'professorId' });
  });
  it('professor de outra modalidade é recusado', () => {
    expect(problemaDaGrade(valido({ modalidadeId: 'm2' }), ctx)).toMatchObject({ field: 'professorId' });
  });
  it('professor inativo: novo recusado, o que a grade já tinha passa', () => {
    const inativo = valido({ modalidadeId: 'm2', professorId: 'p2' });
    expect(problemaDaGrade(inativo, ctx)).toMatchObject({ field: 'professorId' });
    expect(problemaDaGrade({ ...inativo, professorIdOriginal: 'p2' }, ctx)).toBeNull();
    expect(problemaDaGrade(valido({ professorId: 'sumiu', professorIdOriginal: 'sumiu' }), ctx)).toBeNull();
  });
});

describe('gradeDoRascunho', () => {
  it('converte, ordena e mantém os ids', () => {
    const g = gradeDoRascunho(valido({
      name: ' Pilates ', unitId: '', order: 3,
      horarios: [h({ id: 'h_z', diaSemana: 2, inicio: '07:00', vagasExperimental: '' }), h({ id: 'h_y' })],
    }), { professores });
    expect(Object.keys(g)).toEqual(['name', 'modalidadeId', 'unitId', 'professorId', 'professorName', 'ativo', 'order', 'prazos', 'horarios']);
    expect(g).toMatchObject({ name: 'Pilates', unitId: null, professorName: 'Leo', ativo: true, order: 3 });
    expect(g.prazos).toEqual(PRAZOS_PADRAO);
    expect(g.horarios).toEqual([
      { id: 'h_y', diaSemana: 1, inicio: '18:00', duracaoMin: 50, vagas: 4, vagasExperimental: 1 },
      { id: 'h_z', diaSemana: 2, inicio: '07:00', duracaoMin: 50, vagas: 4, vagasExperimental: 0 },
    ]);
  });
  it('professor fora da lista mantém a cópia do rascunho', () => {
    expect(gradeDoRascunho(valido({ professorId: 'sumiu', professorName: 'Ana' }), { professores }).professorName).toBe('Ana');
  });
});

describe('resumoDaGrade', () => {
  it('soma horários e vagas', () => {
    const horarios = Array.from({ length: 55 }, () => ({ vagas: 4 }));
    expect(resumoDaGrade({ horarios })).toEqual({ horarios: 55, vagas: 220 });
    expect(resumoDaGrade({})).toEqual({ horarios: 0, vagas: 0 });
    expect(resumoDaGrade(null)).toEqual({ horarios: 0, vagas: 0 });
  });
});

describe('gradesPorModalidade', () => {
  it('segue as modalidades, inativas por último, sem modalidade vazia', () => {
    const grades = [
      { id: 'a', name: 'B', modalidadeId: 'm2', ativo: false },
      { id: 'b', name: 'A', modalidadeId: 'm2' },
      { id: 'c', name: 'C', modalidadeId: 'm1' },
      { id: 'd', name: 'D', modalidadeId: 'fora' },
    ];
    const r = gradesPorModalidade(grades, modalities);
    expect(r.map((x) => x.modalidadeId)).toEqual(['m1', 'm2', null]);
    expect(r[1].grades.map((g) => g.id)).toEqual(['b', 'a']);
    expect(r[2].grades.map((g) => g.id)).toEqual(['d']);
    const o = gradesPorModalidade([
      { id: 'a', name: 'A', modalidadeId: 'm1' },
      { id: 'b', name: 'B', modalidadeId: 'm1', order: 2 },
      { id: 'c', name: 'Z', modalidadeId: 'm1', order: 1 },
    ], modalities);
    expect(o[0].grades.map((g) => g.id)).toEqual(['c', 'b', 'a']);
    expect(gradesPorModalidade('x', null)).toEqual([]);
  });
});

describe('problemaDeVagasComFixos', () => {
  const alunos = (...nomes) => nomes.map((nome, i) => ({ leadId: `l${i}`, nome, desde: '2026-12-01', porUid: 'u' }));
  const grade = (vagas) => ({ id: 'g1', horarios: [h({ id: 'h1', diaSemana: 4, inicio: '18:00', vagas: String(vagas) })] });
  const fixos = (...nomes) => [{ id: 'g1_h1', gradeId: 'g1', horarioId: 'h1', alunos: alunos(...nomes) }];

  it('vagas menores que os fixos recusa, com os primeiros nomes', () => {
    expect(problemaDeVagasComFixos({ grade: grade(4), fixos: fixos('Ana Lima', 'Bruno', 'Carla', 'Davi', 'Eva') })).toEqual({
      field: 'horarios', horarioId: 'h1',
      message: 'O horário de quinta às 18:00 tem 5 alunos fixos: Ana, Bruno, Carla, Davi e Eva. Tire algum antes de baixar as vagas.',
    });
  });
  it('o fixo retirado (com ate) não conta', () => {
    const f = fixos('Ana', 'Bruno', 'Carla', 'Davi', 'Eva');
    f[0].alunos[0].ate = '2026-12-10';
    expect(problemaDeVagasComFixos({ grade: grade(4), fixos: f })).toBeNull();
  });
  it('com mais de 5, três nomes e "e mais N"', () => {
    const p = problemaDeVagasComFixos({ grade: grade(2), fixos: fixos('Ana', 'Bruno', 'Carla', 'Davi', 'Eva', 'Fábio') });
    expect(p.message).toBe('O horário de quinta às 18:00 tem 6 alunos fixos: Ana, Bruno, Carla e mais 3. Tire algum antes de baixar as vagas.');
  });
  it('um aluno só fala no singular', () => {
    expect(problemaDeVagasComFixos({ grade: grade(0), fixos: fixos('Ana') }).message).toContain('tem 1 aluno fixo: Ana.');
  });
  it('vagas iguais aos fixos passam', () => {
    expect(problemaDeVagasComFixos({ grade: grade(2), fixos: fixos('Ana', 'Bruno') })).toBeNull();
  });
  it('sem documento de fixos, de outra grade ou grade nova, passa', () => {
    expect(problemaDeVagasComFixos({ grade: grade(1), fixos: [] })).toBeNull();
    expect(problemaDeVagasComFixos({ grade: grade(1), fixos: [{ gradeId: 'g2', horarioId: 'h1', alunos: alunos('A', 'B') }] })).toBeNull();
    expect(problemaDeVagasComFixos({ grade: { ...grade(1), id: null }, fixos: fixos('A', 'B') })).toBeNull();
  });
});

describe('fixos travam tirar horário e excluir a grade', () => {
  const alunos = (...nomes) => nomes.map((nome, i) => ({ leadId: `l${i}`, nome, desde: '2026-12-01' }));
  const antes = { id: 'g1', horarios: [h({ id: 'h1', diaSemana: 2, inicio: '18:00' }), h({ id: 'h2', diaSemana: 4, inicio: '07:00' })] };
  const fixos = [
    { gradeId: 'g1', horarioId: 'h1', alunos: alunos('Ana', 'Bruno') },
    { gradeId: 'g1', horarioId: 'h2', alunos: [{ ...alunos('Carla')[0], ate: '2026-12-02' }] },
    { gradeId: 'g2', horarioId: 'h9', alunos: alunos('Davi') },
  ];
  const sem = (id) => ({ ...antes, horarios: antes.horarios.filter((x) => x.id !== id) });

  it('tirar o horário com aluno fixo vigente recusa, com quantos e por onde sair', () => {
    expect(problemaDeHorarioTirado({ antes, depois: sem('h1'), fixos })).toEqual({
      field: 'horarios', horarioId: 'h1',
      message: 'O horário de terça às 18:00 tem 2 alunos fixos, que precisam sair antes, pela aba Frequência da ficha ou pela gaveta da aula.',
    });
  });
  it('um aluno fala no singular', () => {
    const f = [{ gradeId: 'g1', horarioId: 'h1', alunos: alunos('Ana') }];
    expect(problemaDeHorarioTirado({ antes, depois: sem('h1'), fixos: f }).message)
      .toBe('O horário de terça às 18:00 tem 1 aluno fixo, que precisa sair antes, pela aba Frequência da ficha ou pela gaveta da aula.');
  });
  it('o horário só com fixo retirado (com ate) sai, e o que continua na grade não conta', () => {
    expect(problemaDeHorarioTirado({ antes, depois: sem('h2'), fixos })).toBeNull();
    expect(problemaDeHorarioTirado({ antes, depois: antes, fixos })).toBeNull();
  });
  it('grade nova ou sem fixos passa', () => {
    expect(problemaDeHorarioTirado({ antes: { ...antes, id: null }, depois: sem('h1'), fixos })).toBeNull();
    expect(problemaDeHorarioTirado({ antes, depois: sem('h1'), fixos: [] })).toBeNull();
  });
  it('excluir a grade com aluno fixo vigente recusa, somando os horários', () => {
    const f = [fixos[0], { ...fixos[1], alunos: [...fixos[1].alunos, { leadId: 'l9', nome: 'Eva' }] }];
    expect(problemaDeExcluirComFixos({ grade: antes, fixos: f })).toEqual({
      field: null,
      message: 'A grade tem 3 alunos fixos, que precisam sair antes, pela aba Frequência da ficha ou pela gaveta da aula.',
    });
    expect(problemaDeExcluirComFixos({ grade: antes, fixos: [fixos[0]].map((x) => ({ ...x, alunos: alunos('Ana') })) }).message)
      .toBe('A grade tem 1 aluno fixo, que precisa sair antes, pela aba Frequência da ficha ou pela gaveta da aula.');
  });
  it('excluir a grade sem fixo vigente passa', () => {
    expect(problemaDeExcluirComFixos({ grade: antes, fixos: fixos.slice(1) })).toBeNull();
    expect(problemaDeExcluirComFixos({ grade: antes, fixos: [] })).toBeNull();
  });
});

import { describe, it, expect } from 'vitest';
import { normalizeContracts } from '../operacional/base.js';
import {
  estadoDaPesquisa, fimPassou, notaDaAcademia, notasDaResposta, novaPesquisa, oQueAvalia, podeAbrir, npsDoCiclo, paraGravar,
  PERGUNTA_ACADEMIA, PERGUNTA_PRINCIPAL_PADRAO, perguntasDoAluno, perguntasDoRascunho, pesquisaEmCurso, problemaDaPesquisa,
  progressoDaTurma, recebeRespostas, resumoDaPesquisa, semProfessorNoDia, textoDaPergunta, turmasDoDia,
} from '../professor/pesquisas.js';
import { somarResposta } from '../professor/nps.js';

const ANUAL_DEZ = { frequencia: 'anual', mes: 12 };
const SEM_JUN = { frequencia: 'semestral', mes: 6 };

const form = (over = {}) => ({
  nome: 'Junho de 2027', inicio: '2027-06-01', fim: '2027-06-20', ciclo: 2027,
  perguntas: [{ texto: PERGUNTA_PRINCIPAL_PADRAO, principal: true }, { texto: 'De 0 a 10, as aulas ajudam?', principal: false }],
  ...over,
});

describe('problemaDaPesquisa', () => {
  it('a pesquisa nova já vem com a principal sugerida e pede o nome', () => {
    expect(novaPesquisa().perguntas).toEqual([{ texto: PERGUNTA_PRINCIPAL_PADRAO, principal: true }]);
    expect(problemaDaPesquisa(novaPesquisa())).toMatchObject({ campo: 'nome' });
  });

  it('aceita o formulário certo', () => {
    expect(problemaDaPesquisa(form())).toBeNull();
    expect(problemaDaPesquisa(form({ inicio: '2027-12-01', fim: '2027-12-15', ciclo: 2028 }))).toBeNull();
  });

  it('recusa datas e perguntas fora da regra', () => {
    expect(problemaDaPesquisa(form({ inicio: '' }))).toMatchObject({ campo: 'inicio' });
    expect(problemaDaPesquisa(form({ fim: '2027-05-31' }))).toMatchObject({ campo: 'fim' });
    expect(problemaDaPesquisa(form({ ciclo: null }))).toBeNull();
    expect(problemaDaPesquisa(form({ perguntas: [] }))).toMatchObject({ campo: 'perguntas' });
    const seis = Array.from({ length: 6 }, (_, i) => ({ texto: `P${i}`, principal: i === 0 }));
    expect(problemaDaPesquisa(form({ perguntas: seis }))).toMatchObject({ campo: 'perguntas' });
    expect(problemaDaPesquisa(form({ perguntas: [{ texto: 'A', principal: true }, { texto: '  ', principal: false }] }))).toMatchObject({ campo: 'pergunta-1' });
    expect(problemaDaPesquisa(form({ perguntas: [{ texto: 'A', principal: true }, { texto: 'B', principal: true }] }))).toMatchObject({ campo: 'perguntas' });
    expect(problemaDaPesquisa(form({ perguntas: [{ texto: 'A', principal: false }] }))).toMatchObject({ campo: 'perguntas' });
  });
});

describe('paraGravar', () => {
  it('dá às perguntas o id pela posição e apara os textos', () => {
    expect(paraGravar(form({ nome: '  Junho  ', perguntas: [{ texto: ' A ', principal: false }, { texto: 'B', principal: true }] }))).toEqual({
      nome: 'Junho', inicio: '2027-06-01', fim: '2027-06-20', ciclo: 2027,
      perguntas: [{ id: 'p1', texto: 'A', principal: false }, { id: 'p2', texto: 'B', principal: true }],
      perguntaAcademia: PERGUNTA_ACADEMIA,
    });
  });
});

describe('estado da pesquisa', () => {
  const aberta = { situacao: 'aberta', inicio: '2027-06-01', fim: '2027-06-20' };
  it('a aberta encerra sozinha depois do fim, e o último dia ainda recebe', () => {
    expect(estadoDaPesquisa(aberta, '2027-06-20')).toBe('aberta');
    expect(estadoDaPesquisa(aberta, '2027-06-21')).toBe('encerrada');
    expect(estadoDaPesquisa({ situacao: 'encerrada' }, '2027-06-05')).toBe('encerrada');
    expect(estadoDaPesquisa({ situacao: 'rascunho' }, '2027-06-05')).toBe('rascunho');
    expect(estadoDaPesquisa({}, '2027-06-05')).toBe('rascunho');
  });

  it('abre de uma semana antes do início até o último dia, e não depois do fim', () => {
    const r = { inicio: '2027-06-01', fim: '2027-06-20' };
    expect(podeAbrir(r, '2027-05-24')).toBe(false);
    expect(podeAbrir(r, '2027-05-25')).toBe(true);
    expect(podeAbrir(r, '2027-06-20')).toBe(true);
    expect(fimPassou(r, '2027-06-20')).toBe(false);
    expect(fimPassou(r, '2027-06-21')).toBe(true);
    expect(podeAbrir(r, '2027-06-21')).toBe(false);
  });

  it('aberta antes do início não recebe resposta', () => {
    expect(recebeRespostas(aberta, '2027-05-31')).toBe(false);
    expect(recebeRespostas(aberta, '2027-06-01')).toBe(true);
    expect(recebeRespostas(aberta, '2027-06-21')).toBe(false);
  });

  it('a pesquisa em curso ignora a vencida e o rascunho', () => {
    const vencida = { id: 'v', situacao: 'aberta', inicio: '2027-01-01', fim: '2027-01-10' };
    const rascunho = { id: 'r', situacao: 'rascunho', inicio: '2027-06-01', fim: '2027-06-20' };
    expect(pesquisaEmCurso([vencida, rascunho], '2027-06-05')).toBeNull();
    expect(pesquisaEmCurso([vencida, rascunho, { ...aberta, id: 'a' }], '2027-06-05')?.id).toBe('a');
  });
});

describe('turmasDoDia', () => {
  it('conta a carteira em vigor de cada professor ativo, sem o trancado e sem quem não tem aluno', () => {
    const PLANOS = [{ id: 'move', modalityIds: ['func'] }];
    const PROFS = [
      { id: 'p1', modalidadeIds: ['func'] },
      { id: 'p2', modalidadeIds: ['func'], ativo: false },
      { id: 'p3', modalidadeIds: ['func'] },
    ];
    const lead = (id, professorId) => ({ id, professorId });
    const c = (id, leadId, over = {}) => ({
      id, leadId, planId: 'move', status: 'ativo', value: 2388,
      startsAt: new Date('2027-01-10T12:00:00'), endsAt: new Date('2028-01-10T12:00:00'), createdAt: new Date('2027-01-10T12:00:00'), ...over,
    });
    const contratos = normalizeContracts([
      c('c1', 'ana'), c('c2', 'bia'), c('c3', 'caio', { status: 'trancado', pausedAt: new Date('2027-03-01T12:00:00') }), c('c4', 'dani'),
    ]);
    const clientes = [lead('ana', 'p1'), lead('bia', 'p1'), lead('caio', 'p1'), lead('dani', 'p2')];
    expect(turmasDoDia({ clientes, contratos, planos: PLANOS, professores: PROFS, agora: new Date('2027-06-01T12:00:00') })).toEqual({ p1: 2 });
  });
});

describe('progressoDaTurma', () => {
  it('pede 10 respostas e metade da turma', () => {
    expect(progressoDaTurma(20, 9)).toEqual({ pct: 45, vale: false, faltam: 1, nuncaVale: false });
    expect(progressoDaTurma(20, 10)).toMatchObject({ vale: true, faltam: 0 });
    expect(progressoDaTurma(24, 11)).toMatchObject({ vale: false, faltam: 1 });
    expect(progressoDaTurma(24, 12)).toMatchObject({ vale: true, pct: 50 });
  });

  it('turma de menos de 10 nunca vale, e turma zero não divide', () => {
    expect(progressoDaTurma(8, 8)).toMatchObject({ vale: false, nuncaVale: true });
    expect(progressoDaTurma(0, 0)).toEqual({ pct: 0, vale: false, faltam: 10, nuncaVale: true });
  });
});

describe('npsDoCiclo', () => {
  const pergs = [{ id: 'p1', texto: 'Principal', principal: true }, { id: 'p2', texto: 'Outra', principal: false }];
  const pesquisa = (id, inicio, over = {}) => ({ id, inicio, fim: inicio, ciclo: 2027, situacao: 'encerrada', perguntas: pergs, turmas: { p1: 20 }, ...over });
  const totaisDe = (pesquisaId, notas) => {
    let t = { pesquisaId, professorId: 'p1' };
    notas.forEach((n) => { t = somarResposta(t, { p1: n, p2: 10 }); });
    return t;
  };
  const doze = [10, 10, 10, 10, 10, 10, 9, 9, 9, 9, 8, 8];

  it('fica com as pesquisas do ciclo que abriram e têm turma do professor', () => {
    const r = npsDoCiclo({
      pesquisas: [
        pesquisa('jun', '2027-06-01'),
        pesquisa('rasc', '2027-07-01', { situacao: 'rascunho' }),
        pesquisa('outro', '2026-06-01', { ciclo: 2026 }),
        pesquisa('semTurma', '2027-08-01', { turmas: { p9: 10 } }),
      ],
      totais: [totaisDe('jun', doze)],
      professorId: 'p1',
      trilha: ANUAL_DEZ, chave: '2027',
    });
    expect(r.itens.map((i) => i.pesquisa.id)).toEqual(['jun']);
    expect(r).toMatchObject({ nota: 9.33, pesquisas: 1, passa: true, promotores: 83 });
  });

  it('a encerrada antes do dia do início nunca recebeu resposta e fica fora do ciclo', () => {
    const fechou = (iso) => ({ toDate: () => new Date(iso) });
    const r = npsDoCiclo({
      pesquisas: [
        pesquisa('cedo', '2027-06-01', { encerradaEm: fechou('2026-11-25T20:00:00') }),
        pesquisa('jun', '2027-06-01', { encerradaEm: fechou('2027-06-20T20:00:00') }),
      ],
      totais: [],
      professorId: 'p1',
      trilha: ANUAL_DEZ, chave: '2027',
    });
    expect(r.itens.map((i) => i.pesquisa.id)).toEqual(['jun']);
  });

  it('a pesquisa sem totais aparece com zero respostas e sem nota', () => {
    const r = npsDoCiclo({ pesquisas: [pesquisa('dez', '2027-12-01', { situacao: 'aberta' })], totais: [], professorId: 'p1', trilha: ANUAL_DEZ, chave: '2027' });
    expect(r.itens[0].resultado).toMatchObject({ respostas: 0, turma: 20, valida: false, nota: null });
    expect(r).toMatchObject({ nota: null, pesquisas: 0, promotores: null });
  });

  it('promotores somados das válidas; a inválida fica fora da nota e da porcentagem', () => {
    const r = npsDoCiclo({
      pesquisas: [pesquisa('jun', '2027-06-01'), pesquisa('dez', '2027-12-01'), pesquisa('pouca', '2027-09-01')],
      totais: [totaisDe('jun', doze), totaisDe('dez', [...Array(10).fill(10)]), totaisDe('pouca', [6, 6])],
      professorId: 'p1',
      trilha: ANUAL_DEZ, chave: '2027',
    });
    expect(r.itens.map((i) => i.pesquisa.id)).toEqual(['jun', 'pouca', 'dez']);
    expect(r.nota).toBe(9.66); // (9,33 + 10) ÷ 2, com a média de duas casas de cada pesquisa
    expect(r.pesquisas).toBe(2);
    expect(r.promotores).toBe(91);
  });

  it('a pesquisa conta pela data em que abre, e o ciclo gravado não importa', () => {
    const r = npsDoCiclo({
      pesquisas: [pesquisa('dez', '2027-12-01', { ciclo: 2028 }), pesquisa('jan', '2028-01-10', { ciclo: 2027 })],
      totais: [],
      professorId: 'p1',
      trilha: ANUAL_DEZ,
      chave: '2027',
    });
    expect(r.itens.map((i) => i.pesquisa.id)).toEqual(['dez']);
  });

  it('no semestral, a de junho conta no primeiro e a de dezembro no segundo', () => {
    const pesquisas = [pesquisa('jun', '2027-06-01'), pesquisa('dez', '2027-12-01')];
    const ids = (chave) => npsDoCiclo({ pesquisas, totais: [], professorId: 'p1', trilha: SEM_JUN, chave }).itens.map((i) => i.pesquisa.id);
    expect(ids('2027-1')).toEqual(['jun']);
    expect(ids('2027-2')).toEqual(['dez']);
  });
});

describe('resumoDaPesquisa', () => {
  it('soma as respostas e a turma da pesquisa em curso', () => {
    const p = { id: 'a', situacao: 'aberta', inicio: '2027-06-01', fim: '2027-06-20', turmas: { p1: 20, p2: 24 } };
    const totais = [{ pesquisaId: 'a', professorId: 'p1', respostas: 14 }, { pesquisaId: 'a', professorId: 'p2', respostas: 9 }, { pesquisaId: 'x', professorId: 'p1', respostas: 3 }];
    expect(resumoDaPesquisa([p], totais, '2027-06-10')).toEqual({ pesquisa: p, respostas: 23, turma: 44 });
    expect(resumoDaPesquisa([p], totais, '2027-06-21')).toBeNull();
  });

  // Quem respondeu as duas está nos dois totais: somar tudo contaria a pessoa duas vezes.
  it('com a nota da academia, conta cada pessoa uma vez e inclui quem não tem professor', () => {
    const p = { id: 'a', situacao: 'aberta', inicio: '2027-06-01', fim: '2027-06-20', turmas: { p1: 20 }, semProfessor: 5, perguntaAcademia: 'E a academia?' };
    const totais = [{ pesquisaId: 'a', professorId: 'p1', respostas: 14 }, { pesquisaId: 'a', academia: true, respostas: 16 }];
    expect(resumoDaPesquisa([p], totais, '2027-06-10')).toEqual({ pesquisa: p, respostas: 16, turma: 25 });
  });
});

describe('a pergunta com o nome', () => {
  it('usa o tratamento do cadastro e, sem ele, só o primeiro nome', () => {
    const t = (prof) => textoDaPergunta(PERGUNTA_PRINCIPAL_PADRAO, prof);
    expect(t({ nome: 'Bruno Carvalho', tratamento: 'professor' })).toBe('De 0 a 10, como você avalia o atendimento do professor Bruno?');
    expect(t({ nome: 'Ana Souza', tratamento: 'professora' })).toBe('De 0 a 10, como você avalia o atendimento da professora Ana?');
    expect(t({ nome: 'Ana Souza' })).toBe('De 0 a 10, como você avalia o atendimento de Ana?');
    expect(t(null)).toBe('De 0 a 10, como você avalia o atendimento do professor?');
    expect(textoDaPergunta('[professor] explica bem?', { nome: 'Ana', tratamento: 'professora' })).toBe('professora Ana explica bem?');
  });

  // Bug do review de 22/12/2026: "do [professor]" virava "do professora Ana".
  it('a palavra que o gestor escreve antes do [professor] acompanha quem dá a aula', () => {
    const bruno = { nome: 'Bruno', tratamento: 'professor' };
    const ana = { nome: 'Ana', tratamento: 'professora' };
    const t = (texto, prof) => textoDaPergunta(texto, prof);
    for (const antes of ['de', 'do', 'da', 'do professor', 'da professora']) {
      expect([bruno, ana, { nome: 'Ana' }, null].map((p) => t(`O treino ${antes} [professor]?`, p)))
        .toEqual(['O treino do professor Bruno?', 'O treino da professora Ana?', 'O treino de Ana?', 'O treino do professor?']);
    }
    expect([t('Recomendaria o [professor]?', ana), t('Recomendaria o [professor]?', { nome: 'Ana' })]).toEqual(['Recomendaria a professora Ana?', 'Recomendaria Ana?']);
    expect([t('Nota ao [professor]', ana), t('Treina com [professor]?', bruno), t('Treina com [professor]?', { nome: 'Ana' })])
      .toEqual(['Nota à professora Ana', 'Treina com o professor Bruno?', 'Treina com Ana?']);
    expect(t('Na saída [professor] ajuda?', ana)).toBe('Na saída professora Ana ajuda?');
  });

  it('só a pergunta padrão de antes é trocada no rascunho', () => {
    expect(perguntasDoRascunho([
      { texto: 'De 0 a 10, quanto você recomendaria essas aulas a um amigo?', principal: true }, { texto: 'Gostou?', principal: false },
    ]).map((q) => q.texto)).toEqual([PERGUNTA_PRINCIPAL_PADRAO, 'Gostou?']);
  });
});

describe('a nota da academia', () => {
  const p = { id: 'a', perguntas: [{ id: 'p1', texto: 'Atendimento de [professor]?', principal: true }], perguntaAcademia: 'E a academia?' };
  it('é o NPS e a média do total dela, e null na pesquisa que não pergunta', () => {
    let total = { pesquisaId: 'a', academia: true };
    [10, 9, 8, 3].forEach((n) => { total = somarResposta(total, { academia: n }); });
    expect(notaDaAcademia(p, [{ pesquisaId: 'a', professorId: 'p1', respostas: 9 }, total])).toEqual({ respostas: 4, nps: 25, media: 7.5, promotores: 2, neutros: 1, detratores: 1 });
    expect(notaDaAcademia(p, [])).toMatchObject({ respostas: 0, nps: null, media: null });
    expect(notaDaAcademia({ ...p, perguntaAcademia: undefined }, [total])).toBeNull();
  });

  it('quem não tem professor responde só a da academia', () => {
    expect(perguntasDoAluno(p, { nome: 'Ana' }).map((q) => q.texto)).toEqual(['Atendimento de Ana?', 'E a academia?']);
    expect(perguntasDoAluno(p, null).map((q) => q.id)).toEqual(['academia']);
    expect(notasDaResposta({ academia: 9 }, perguntasDoAluno(p, null))).toEqual({ notas: {}, notaAcademia: 9 });
    expect(notasDaResposta({ p1: 9 }, perguntasDoAluno(p, { nome: 'Ana' }))).toBeNull();
    expect(notasDaResposta({}, [])).toBeNull();
  });
});

describe('quem responde', () => {
  const agora = new Date(2027, 5, 10, 12);
  const contrato = (leadId, planId, over = {}) => ({ leadId, planId, status: 'ativo', value: 100, startsAt: new Date(2027, 0, 1), endsAt: new Date(2027, 11, 31), createdAt: new Date(2027, 0, 1), ...over });
  const planos = [{ id: 'move', modalityIds: ['func'] }, { id: 'start', modalityIds: ['musc'] }];
  const ana = { id: 'p1', nome: 'Ana', modalidadeIds: ['func'] };
  const pesquisa = { id: 'a', turmas: { p1: 1 }, perguntaAcademia: 'E a academia?' };
  const quem = (over = {}) => oQueAvalia({
    pesquisa, lead: { id: 'l1', professorId: 'p1' }, professor: ana, contratos: normalizeContracts([contrato('l1', 'move')]), planos, agora, ...over,
  });

  it('o aluno da carteira avalia os dois', () => expect(quem()).toEqual({ professor: ana, academia: true }));

  it('sem professor, fora da modalidade dele, professor desligado ou sem turma: só a academia', () => {
    const so = { professor: null, academia: true };
    expect(quem({ lead: { id: 'l1' }, professor: null })).toEqual(so);
    expect(quem({ contratos: normalizeContracts([contrato('l1', 'start')]) })).toEqual(so);
    expect(quem({ professor: { ...ana, ativo: false } })).toEqual(so);
    expect(quem({ pesquisa: { ...pesquisa, turmas: { p2: 4 } } })).toEqual(so);
  });

  it('sem contrato em vigor ninguém responde, e a pesquisa de antes não chama quem não tem professor', () => {
    expect(quem({ contratos: normalizeContracts([contrato('l1', 'move', { endsAt: new Date(2027, 4, 1) })]) })).toBeNull();
    expect(quem({ pesquisa: { ...pesquisa, perguntaAcademia: undefined }, lead: { id: 'l1' }, professor: null })).toBeNull();
  });

  it('conta quem tem contrato em vigor fora de toda turma', () => {
    const contratos = normalizeContracts([contrato('l1', 'move'), contrato('l2', 'start'), contrato('l3', 'move', { endsAt: new Date(2027, 1, 1) })]);
    expect(semProfessorNoDia({ clientes: [{ id: 'l1' }, { id: 'l2' }, { id: 'l3' }], contratos, agora, turmas: { p1: 1 } })).toBe(1);
  });
});

describe('paraGravar e o ciclo', () => {
  it('grava o ano do início no ciclo, só para a regra da pesquisa encerrada', () => {
    expect(paraGravar(form({ inicio: '2027-12-01', fim: '2027-12-15' })).ciclo).toBe(2027);
    expect(novaPesquisa()).not.toHaveProperty('ciclo');
  });
});

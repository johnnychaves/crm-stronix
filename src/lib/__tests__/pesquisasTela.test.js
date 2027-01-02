import { describe, expect, it } from 'vitest';
import {
  comentariosDaPesquisa, evolucaoDaAcademia, grupoDaResposta, linhasDosProfessores, pesquisaAnterior, pesquisaPadrao, pesquisasDaTela, semNotaTexto,
} from '../pesquisasTela.js';

const PERGUNTAS = [{ id: 'p1', texto: 'O atendimento?', principal: true }, { id: 'p2', texto: 'As aulas?', principal: false }];
const pesq = (id, inicio, fim, over = {}) => ({ id, nome: id, inicio, fim, situacao: 'encerrada', encerradaEm: new Date(`${fim}T12:00:00-03:00`), perguntas: PERGUNTAS, perguntaAcademia: 'E a academia?', turmas: { a: 20, b: 12 }, semProfessor: 0, ...over });
const MAR = pesq('mar', '2027-03-01', '2027-03-20');
const JUN = pesq('jun', '2027-06-01', '2027-06-20');
const SET = pesq('set', '2027-09-01', '2027-09-20', { situacao: 'aberta', encerradaEm: null });
const academia = (id, promotores, detratores) => ({ pesquisaId: id, academia: true, respostas: promotores + detratores, porPergunta: { academia: { soma: promotores * 10, promotores, neutros: 0, detratores } } });
const doProf = (id, professorId, respostas, soma, faixas = {}) => ({ pesquisaId: id, professorId, respostas, porPergunta: { p1: { soma, promotores: 0, neutros: 0, detratores: 0, ...faixas } } });

describe('as pesquisas da tela', () => {
  it('sem o rascunho e a que fechou antes de começar, da mais nova para a mais antiga', () => {
    const nunca = pesq('nunca', '2027-12-01', '2027-12-20', { encerradaEm: new Date('2027-11-28T12:00:00-03:00') });
    const lista = pesquisasDaTela([MAR, pesq('ras', '2027-10-01', '2027-10-20', { situacao: 'rascunho' }), SET, nunca, JUN], '2027-09-10');
    expect(lista.map((p) => p.id)).toEqual(['set', 'jun', 'mar']);
  });

  it('abre na que está aberta; antes de ela começar, na última com resposta', () => {
    const lista = [SET, JUN, MAR];
    const totais = [academia('mar', 10, 2)];
    expect(pesquisaPadrao(lista, totais, '2027-09-10').id).toBe('set');
    expect(pesquisaPadrao(lista, totais, '2027-08-28').id).toBe('mar');
    expect(pesquisaPadrao(lista, [], '2027-08-28').id).toBe('set');
    expect(pesquisaPadrao([], [], '2027-08-28')).toBe(null);
  });

  it('a evolução vai até a escolhida e pula a que não tem nota da academia', () => {
    const semAcademia = pesq('abr', '2027-04-01', '2027-04-20', { perguntaAcademia: undefined });
    const totais = [academia('mar', 8, 2), academia('jun', 9, 1), academia('set', 5, 5)];
    expect(evolucaoDaAcademia([SET, JUN, semAcademia, MAR], totais, SET).map((p) => [p.id, p.nps])).toEqual([['mar', 60], ['jun', 80], ['set', 0]]);
    expect(evolucaoDaAcademia([SET, JUN, semAcademia, MAR], totais, JUN).map((p) => p.id)).toEqual(['mar', 'jun']);
  });
});

describe('a nota de cada professor', () => {
  const professores = [{ id: 'a', nome: 'Ana' }, { id: 'b', nome: 'Bruno' }, { id: 'z', nome: 'Sem turma' }];

  it('a nota mais alta primeiro, sem nota no fim, com a da pesquisa anterior', () => {
    const totais = [doProf('jun', 'a', 12, 108, { promotores: 8, neutros: 3, detratores: 1 }), doProf('jun', 'b', 4, 40), doProf('mar', 'a', 10, 85)];
    const linhas = linhasDosProfessores({ pesquisa: JUN, anterior: pesquisaAnterior([SET, JUN, MAR], JUN), totais, professores });
    expect(linhas.map((l) => [l.id, l.nota, l.antes, l.respostas, l.turma])).toEqual([['a', 9, 8.5, 12, 20], ['b', null, null, 4, 12]]);
    expect(linhas[0]).toMatchObject({ promotores: 8, neutros: 3, detratores: 1 });
    expect(semNotaTexto(linhas[1].progresso)).toBe('Faltam 6 respostas');
  });

  it('professor que saiu do cadastro continua na pesquisa, e turma pequena nunca vale', () => {
    const [l] = linhasDosProfessores({ pesquisa: { ...JUN, turmas: { x: 6, vazio: 0 } }, anterior: null, totais: [doProf('jun', 'x', 6, 60)], professores });
    expect(l).toMatchObject({ id: 'x', prof: null, nota: null });
    expect(semNotaTexto(l.progresso)).toBe('Turma com menos de 10 alunos');
  });
});

describe('os comentários', () => {
  it('o grupo é o da nota mais baixa', () => {
    expect(grupoDaResposta(10, 6)).toBe('baixa');
    expect(grupoDaResposta(7, 10)).toBe('neutros');
    expect(grupoDaResposta(null, 9)).toBe('alta');
    expect(grupoDaResposta(0, null)).toBe('baixa');
    expect(grupoDaResposta(null, null)).toBe(null);
  });

  it('só quem escreveu, do mais novo para o mais antigo, com as duas notas', () => {
    const ts = (n) => ({ toMillis: () => n });
    const respostas = [
      { id: '1', leadId: 'l1', nome: 'Lia', professorId: 'a', notas: { p1: 9, p2: 3 }, notaAcademia: 5, comentario: ' Bom. ', criadaEm: ts(1) },
      { id: '2', leadId: 'l2', nome: 'Rui', professorId: 'a', notas: { p1: 9 }, comentario: '  ', criadaEm: ts(2) },
      { id: '3', leadId: 'l3', nome: 'Bia', professorId: null, notas: {}, notaAcademia: 10, comentario: 'Adoro!', criadaEm: ts(3) },
    ];
    expect(comentariosDaPesquisa(respostas, JUN)).toEqual([
      { id: '3', leadId: 'l3', nome: 'Bia', professorId: null, texto: 'Adoro!', atendimento: null, academia: 10, grupo: 'alta', ms: 3 },
      { id: '1', leadId: 'l1', nome: 'Lia', professorId: 'a', texto: 'Bom.', atendimento: 9, academia: 5, grupo: 'baixa', ms: 1 },
    ]);
  });
});

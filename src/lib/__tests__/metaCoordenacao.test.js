import { describe, expect, it } from 'vitest';
import {
  decisoesDe, emAndamento, espera, etiquetaDoItem, fraseDoItem, gruposDaMeta, montarEquipe, numerosDaSemana, precisaDeVoce, progressoDaSemana,
} from '../metaCoordenacao.js';

const HOJE = '2026-12-22';
const falta = (id, professorId, desde = '2026-12-21') => ({ leadId: id, nome: id, professorId, grupo: 'falta', desde });
const pedido = (extra = {}) => ({ motivo: 'financeiro', observacao: '', abertoDia: '2026-12-18', prazo: '2026-12-21', passouDoPrazo: false, por: 'Ana Souza', tentativas: 0, estado: 'aberto', voltaEm: null, confereEm: null, sumiuDeNovo: false, gestor: null, ...extra });
const cancela = (extra = {}, p = {}) => ({ leadId: 'c1', nome: 'Bruno', area: 'cancelamento', situacao: 'conversar', pedido: pedido(p), ultimo: null, ...extra });
const vence = (faltam, extra = {}) => ({ leadId: 'v', nome: 'Vera', area: faltam < 0 ? 'vencido' : 'renovacao', faltam, fimDia: '2026-12-29', ...extra });
const emTexto = (partes) => partes.map((p) => (typeof p === 'string' ? p : p.b)).join('');

describe('equipe', () => {
  const professores = [{ id: 'a', name: 'Ana Souza' }, { id: 'b', name: 'Beto' }, { id: 'x', name: 'Saiu', ativo: false }];

  it('uma linha por professor ativo, com o que fez, o que falta e o que parou', () => {
    const itens = [falta('1', 'a', '2026-12-18'), falta('2', 'a', '2026-12-19'), falta('3', 'a', '2026-12-10T12:00:00.000Z'), falta('4', null)];
    const time = [
      { leadId: '9', professorId: 'a', tarefa: 'falta', em: '2026-12-21T12:00:00.000Z' },
      { leadId: '8', professorId: null, tarefa: 'renovacao', em: '2026-12-21T12:00:00.000Z' },
    ];
    const { equipe, semProfessor } = montarEquipe({ itens, time, professores, hoje: HOJE });
    // 18/12 são 4 dias, parado; 19/12 são 3, ainda no prazo.
    expect(equipe).toEqual([
      { id: 'a', nome: 'Ana Souza', feitos: 1, fazer: 3, parados: 2, total: 4 },
      { id: 'b', nome: 'Beto', feitos: 0, fazer: 0, parados: 0, total: 0 },
    ]);
    expect(semProfessor.map((s) => s.leadId)).toEqual(['4']);
  });

  it('o mesmo contato no time e na Meta do professor conta uma vez', () => {
    const time = [{ leadId: '9', professorId: 'a', tarefa: 'falta', em: '2026-12-21T12:00:00.000Z' }];
    const feitos = [
      { leadId: '9', professorId: 'a', em: '2026-12-21T12:00:01.000Z' },
      { leadId: '7', professorId: 'a', em: '2026-12-21T12:00:01.000Z', voltou: true },
    ];
    expect(montarEquipe({ time, feitos, professores, hoje: HOJE }).equipe[0]).toMatchObject({ id: 'a', feitos: 2, total: 2 });
    expect(numerosDaSemana([...time, { codigo: 'ficou' }, { codigo: 'vai_renovar' }], feitos)).toEqual({ contatos: 3, voltaram: 1, vaoRenovar: 1, ficaram: 1 });
  });

  it('professor inativo só aparece se ainda tem aluno na lista', () => {
    expect(montarEquipe({ itens: [falta('1', 'x')], professores, hoje: HOJE }).equipe.map((e) => e.id)).toEqual(['x', 'a', 'b']);
  });
});

describe('precisa de você', () => {
  it('na ordem: passou do prazo, decisão, professor parado e sem professor', () => {
    const itens = [
      cancela({ leadId: 'g1', situacao: 'gestor' }, { gestor: { texto: 'Posso dar um mês?', por: 'Renata Lima', dia: '2026-12-21', resposta: null } }),
      cancela({ leadId: 'g2', situacao: 'gestor', ultimo: { dia: '2026-12-20' } }, { tentativas: 3 }),
      cancela({ leadId: 'p1' }, { passouDoPrazo: true }),
      cancela({ leadId: 'ok' }), vence(3),
    ];
    const equipe = [{ id: 'a', nome: 'Ana Souza', parados: 6, feitos: 3, total: 18 }, { id: 'b', nome: 'Beto', parados: 5, feitos: 0, total: 5 }];
    const lista = precisaDeVoce(itens, { equipe, semProfessor: [falta('s', null)] });
    expect(lista.map((l) => l.id)).toEqual(['prazo:p1', 'decidir:g1', 'decidir:g2', 'parado:a', 'sem-professor']);
    expect(lista.map((l) => l.botao)).toEqual(['Ver a conversa', 'Responder', 'Decidir', 'Ver as tarefas', null]);
    expect(emTexto(lista[1].frase)).toBe('A coordenação pede: “Posso dar um mês?”');
    expect(lista[1].nota).toBe('Pedido de Renata, em 21/12');
    expect(emTexto(lista[2].frase)).toBe('Quer cancelar e não respondeu depois de 3 tentativas.');
    expect(emTexto(lista[3].frase)).toBe('Esperam há mais de 3 dias. Nesta semana, fez 3 de 18.');
    expect(lista[4].nome).toBe('1 faltoso sem professor');
  });

  it('só oferece as respostas que o servidor aceita', () => {
    const comPedido = cancela({ situacao: 'gestor' }, { gestor: { texto: 'x', resposta: null } });
    expect(decisoesDe(comPedido)).toEqual(['sim', 'nao']);
    expect(decisoesDe(cancela({ situacao: 'gestor' }))).toEqual(['tentar', 'encerrar']);
    expect(decisoesDe(cancela({ situacao: 'gestor' }, { gestor: { texto: 'x', resposta: { decisao: 'nao' } } }))).toEqual(['tentar', 'encerrar']);
  });
});

describe('textos', () => {
  it('etiqueta do vencimento pela pressa', () => {
    const de = (n) => etiquetaDoItem(vence(n), HOJE);
    expect([de(-12), de(-1), de(0), de(1), de(7), de(8), de(30), de(31)]).toEqual([
      { texto: 'Venceu há 12 dias', assunto: 'grave' }, { texto: 'Venceu há 1 dia', assunto: 'grave' }, { texto: 'Vence hoje', assunto: 'grave' },
      { texto: 'Vence amanhã', assunto: 'grave' }, { texto: 'Vence em 7 dias', assunto: 'grave' }, { texto: 'Vence em 8 dias', assunto: 'atencao' },
      { texto: 'Vence em 30 dias', assunto: 'atencao' }, { texto: 'Vence em 31 dias', assunto: 'neutro' },
    ]);
  });

  it('etiqueta de quem quer cancelar', () => {
    const de = (p) => etiquetaDoItem(cancela({}, p), HOJE).texto;
    expect(de({ prazo: '2026-12-23' })).toBe('Conversar até amanhã');
    expect(de({ prazo: '2026-12-22' })).toBe('Conversar hoje');
    expect(de({ passouDoPrazo: true })).toBe('Passou do prazo');
    expect(de({ sumiuDeNovo: true })).toBe('Sumiu de novo');
  });

  it('a frase do Agora', () => {
    expect(emTexto(fraseDoItem(vence(7), HOJE))).toBe('O contrato termina em 7 dias, em 29/12.');
    expect(emTexto(fraseDoItem(vence(-3, { fimDia: '2026-12-19' }), HOJE))).toBe('O contrato venceu há 3 dias, em 19/12.');
    expect(emTexto(fraseDoItem(cancela({}, { prazo: '2026-12-23' }), HOJE))).toMatch(/^Contou a Ana em 18\/12 que quer cancelar\. Motivo: .+\. Converse até 23\/12\.$/);
    expect(emTexto(fraseDoItem(cancela({}, { prazo: null, motivo: null, gestor: { texto: 'x', resposta: { decisao: 'sim', texto: 'Um mês.' } } }), HOJE)))
      .toBe('Contou a Ana em 18/12 que quer cancelar. O gestor respondeu: pode oferecer. “Um mês.”');
  });

  it('o que se espera de cada um em andamento', () => {
    expect(espera(cancela({ situacao: 'consultor' }, { estado: 'trancar' }))).toBe('Quer trancar, falta o consultor fazer no contrato');
    expect(espera(cancela({ situacao: 'conferindo' }, { confereEm: '2027-01-05' }))).toBe('Vai ficar. O sistema confere em 05/01');
    expect(espera(cancela({ situacao: 'esperando' }, { voltaEm: '2026-12-24' }))).toBe('Voltar a falar em 24/12');
    expect(espera(cancela({ situacao: 'gestor' }))).toBe('Não respondeu 3 vezes, esperando o gestor');
  });

  it('quem espera o gestor sai da fila da coordenação', () => {
    const itens = [cancela({ situacao: 'gestor' }), cancela({ leadId: 'c2' }), vence(3), vence(-3)];
    const g = gruposDaMeta(itens);
    expect([g.cancelar.length, g.renovar.length, g.vencidos.length]).toEqual([1, 1, 1]);
    expect(emAndamento(itens, [cancela({ situacao: 'consultor' })])).toHaveLength(2);
  });
});

describe('progresso da semana', () => {
  it('conta cada aluno uma vez, sem o do professor, a decisão do gestor nem quem voltou para a fila', () => {
    const grupos = { cancelar: [{ leadId: 'c1' }], renovar: [{ leadId: 'r1' }], vencidos: [] };
    const time = [
      { leadId: 'a', tarefa: 'renovacao', codigo: 'vai_renovar' }, { leadId: 'a', tarefa: 'renovacao', codigo: 'pensando' },
      { leadId: 'r1', tarefa: 'renovacao', codigo: 'nao_respondeu' }, { leadId: 'b', tarefa: 'falta', codigo: 'volta' }, { leadId: 'd', tarefa: 'cancelamento', codigo: 'sim' },
    ];
    expect(progressoDaSemana(time, grupos)).toEqual({ feitas: 1, total: 3 });
  });
});

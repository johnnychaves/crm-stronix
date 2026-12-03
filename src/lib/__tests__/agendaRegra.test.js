// src/lib/__tests__/agendaRegra.test.js
// A regra de agenda do plano e do contrato vendido, por modalidade: leitura,
// rascunho da gaveta, validação, o que se grava e o texto.
import { describe, it, expect } from 'vitest';
import {
  regraDaModalidade, regraDeAgenda, agendaDoContrato, rascunhoDaAgenda,
  problemaDaAgenda, agendaDoRascunho, agendaTexto,
} from '../agenda/regra.js';

const REG = { aulasSemana: 2, noApp: true, reposicoes: { quantidade: 2, periodo: 'mes' } };
const VAZIO = { aulasSemana: '', noApp: true, reposicoes: '0', periodo: 'mes' };

describe('leitura', () => {
  it('plano sem agenda dá {}, e o rascunho traz uma entrada em branco por modalidade', () => {
    expect(regraDeAgenda({ modalityIds: ['m1'] })).toEqual({});
    expect(rascunhoDaAgenda({ modalityIds: ['m1', 'm2'] })).toEqual({ m1: VAZIO, m2: VAZIO });
  });

  it('lê a regra gravada com os padrões', () => {
    expect(regraDeAgenda({ modalityIds: ['m1'], agenda: { m1: { aulasSemana: 3 } } }))
      .toEqual({ m1: { aulasSemana: 3, noApp: true, reposicoes: { quantidade: 0, periodo: 'mes' } } });
    expect(regraDaModalidade({ aulasSemana: 3, noApp: false, reposicoes: { quantidade: 100, periodo: 'x' } }))
      .toEqual({ aulasSemana: 3, noApp: false, reposicoes: { quantidade: 0, periodo: 'mes' } });
  });

  it('número fora da faixa ou quebrado é sem agenda', () => {
    [0, 15, 2.5, 'x', null, undefined, true, [2], ' ', '0x2', '1e1', {}].forEach((n) => expect(regraDaModalidade({ aulasSemana: n })).toBeNull());
    expect(regraDeAgenda({ modalityIds: ['m1'], agenda: { m1: { aulasSemana: 15 } } })).toEqual({});
  });

  it('quantidade de reposições com tipo errado vira 0, e texto com espaços vale', () => {
    expect(regraDaModalidade({ aulasSemana: ' 3 ', reposicoes: { quantidade: true } }).reposicoes.quantidade).toBe(0);
    expect(regraDaModalidade({ aulasSemana: '3', reposicoes: { quantidade: '1e1' } }).reposicoes.quantidade).toBe(0);
    expect(regraDaModalidade({ aulasSemana: 3, reposicoes: { quantidade: ' 4' } }).reposicoes.quantidade).toBe(4);
  });

  it('só noApp false desliga', () => {
    [undefined, null, 0, 'false', true].forEach((v) => expect(regraDaModalidade({ aulasSemana: 1, noApp: v }).noApp).toBe(true));
    expect(regraDaModalidade({ aulasSemana: 1, noApp: false }).noApp).toBe(false);
  });

  it('agenda com tipo errado não lança', () => {
    [[], 'x', 5, null, { m1: [] }, { m1: 'x' }, { m1: { aulasSemana: 2, reposicoes: 'x' } }, { m1: { aulasSemana: 2, reposicoes: [] } }].forEach((agenda) => {
      const plano = { modalityIds: ['m1'], agenda };
      expect(() => { regraDeAgenda(plano); rascunhoDaAgenda(plano); agendaDoRascunho(agenda, ['m1']); problemaDaAgenda(agenda, ['m1']); }).not.toThrow();
    });
  });

  it('ignora a chave de modalidade que saiu do plano', () => {
    const plano = { modalityIds: ['m1'], agenda: { m1: REG, m9: REG } };
    expect(Object.keys(regraDeAgenda(plano))).toEqual(['m1']);
    expect(Object.keys(regraDeAgenda(plano, ['m9']))).toEqual(['m9']);
  });
});

describe('rascunho e gravação', () => {
  it('o rascunho lê a regra, e o número em branco mantém o resto', () => {
    const plano = { modalityIds: ['m1', 'm2'], agenda: { m1: REG, m2: { aulasSemana: null, noApp: false, reposicoes: { quantidade: 3, periodo: 'semana' } } } };
    expect(rascunhoDaAgenda(plano)).toEqual({
      m1: { aulasSemana: '2', noApp: true, reposicoes: '2', periodo: 'mes' },
      m2: { aulasSemana: '', noApp: false, reposicoes: '3', periodo: 'semana' },
    });
  });

  it('grava null na modalidade em branco e leva as outras', () => {
    const r = agendaDoRascunho({ m1: { aulasSemana: '2', noApp: false, reposicoes: '1', periodo: 'contrato' }, m2: VAZIO }, ['m1', 'm2', 'm3']);
    expect(r).toEqual({
      m1: { aulasSemana: 2, noApp: false, reposicoes: { quantidade: 1, periodo: 'contrato' } },
      m2: { aulasSemana: null, noApp: true, reposicoes: { quantidade: 0, periodo: 'mes' } },
      m3: { aulasSemana: null, noApp: true, reposicoes: { quantidade: 0, periodo: 'mes' } },
    });
  });

  it('reposição em branco grava 0', () => {
    expect(agendaDoRascunho({ m1: { ...VAZIO, aulasSemana: '1', reposicoes: '' } }, ['m1']).m1.reposicoes.quantidade).toBe(0);
  });
});

describe('problemaDaAgenda', () => {
  const ids = ['m1', 'm2'];
  it('em branco e válido passam', () => {
    expect(problemaDaAgenda({ m1: VAZIO, m2: { ...VAZIO, aulasSemana: '14', reposicoes: '' } }, ids)).toBeNull();
    expect(problemaDaAgenda(undefined, ids)).toBeNull();
  });

  it('diz o primeiro problema na ordem das modalidades', () => {
    const agenda = { m1: { ...VAZIO, aulasSemana: '2', reposicoes: '100' }, m2: { ...VAZIO, aulasSemana: '15' } };
    expect(problemaDaAgenda(agenda, ids)).toEqual({ field: 'agenda', campo: 'reposicoes', modalidadeId: 'm1', message: 'As reposições vão de 0 a 99.' });
    expect(problemaDaAgenda({ m2: { ...VAZIO, aulasSemana: '15' } }, ids)).toEqual({
      field: 'agenda', campo: 'aulasSemana', modalidadeId: 'm2', message: 'As aulas por semana vão de 1 a 14. Em branco é livre, sem agenda.',
    });
    ['0', '2.5', 'x'].forEach((n) => expect(problemaDaAgenda({ m1: { ...VAZIO, aulasSemana: n } }, ids)?.modalidadeId).toBe('m1'));
  });

  it('com as aulas em branco, não confere as reposições', () => {
    expect(problemaDaAgenda({ m1: { ...VAZIO, reposicoes: '500' } }, ids)).toBeNull();
  });
});

describe('agendaDoContrato', () => {
  const plano = { modalityIds: ['m1'], agenda: { m1: { ...REG, aulasSemana: 5 } } };
  it('com a cópia, vale a cópia mesmo que o plano tenha mudado', () => {
    expect(agendaDoContrato({ agendaRegra: { m1: REG, m2: { aulasSemana: 0 } } }, plano)).toEqual({ m1: REG });
  });
  it('com a cópia {}, sem agenda mesmo que o plano tenha', () => {
    expect(agendaDoContrato({ agendaRegra: {} }, plano)).toEqual({});
  });
  it('cópia ou agenda em array é como se não existisse', () => {
    expect(agendaDoContrato({ agendaRegra: [REG] }, plano).m1.aulasSemana).toBe(5);
    expect(regraDeAgenda({ modalityIds: ['0'], agenda: [REG] })).toEqual({});
    expect(rascunhoDaAgenda({ modalityIds: ['0'], agenda: [REG] })['0']).toEqual(VAZIO);
  });
  it('sem a chave, vale o plano de hoje; sem plano, {}', () => {
    expect(agendaDoContrato({}, plano).m1.aulasSemana).toBe(5);
    expect(agendaDoContrato({}, null)).toEqual({});
    expect(agendaDoContrato(null, undefined)).toEqual({});
  });
});

describe('agendaTexto', () => {
  const r = (aulasSemana, quantidade, periodo = 'mes') => ({ aulasSemana, noApp: true, reposicoes: { quantidade, periodo } });
  it('singular, plural, sem reposição e os três períodos', () => {
    expect(agendaTexto(r(1, 0))).toBe('1 aula por semana, sem reposição');
    expect(agendaTexto(r(2, 2))).toBe('2 aulas por semana, 2 reposições por mês');
    expect(agendaTexto(r(3, 1, 'semana'))).toBe('3 aulas por semana, 1 reposição por semana');
    expect(agendaTexto(r(3, 2, 'contrato'))).toBe('3 aulas por semana, 2 reposições no contrato');
    expect(agendaTexto(null)).toBe('Livre, sem agenda');
  });
});

// src/lib/__tests__/metas.test.js
// A conta das Metas da academia (spec 2026-11-29-comissao-no-contrato-e-metas,
// Parte 2): os tipos, o nome e o alvo de cada meta, a divisão igual, a
// validação de cada passo do editor, o que se grava e a cópia do mês anterior.
import { describe, it, expect } from 'vitest';
import {
  TIPOS_META, ehDinheiro, nomeDaMeta, alvoTexto, valorTexto, dividirIgual, somaDaDivisao, problemaDoPasso,
  problemaDaMeta, metaParaGravar, aplicarMeta, copiarMetas, novoIdDeMeta, vendedoresDaDivisao, lerValor, valorParaCampo,
} from '../metas/metas.js';

const planos = [{ id: 'p1', name: 'Clube+ Start' }, { id: 'p2', name: 'Clube+ Flow' }];
const ctx = (metas = []) => ({ metas, planos, mes: '2026-11' });

describe('tipos e textos', () => {
  it('os quatro tipos da spec, e o dinheiro é faturamento e receita', () => {
    expect(TIPOS_META.map((t) => t.id)).toEqual(['faturamento', 'receita', 'alunos', 'vendas_contrato']);
    expect(TIPOS_META.map((t) => t.label)).toEqual(['Faturamento', 'Receita', 'Alunos ativos', 'Vendas de um contrato']);
    expect(['faturamento', 'receita', 'alunos', 'vendas_contrato'].map(ehDinheiro)).toEqual([true, true, false, false]);
  });

  it('o nome de cada meta', () => {
    expect(nomeDaMeta({ tipo: 'faturamento' }, planos)).toBe('Faturamento');
    expect(nomeDaMeta({ tipo: 'receita' }, planos)).toBe('Receita');
    expect(nomeDaMeta({ tipo: 'alunos' }, planos)).toBe('Alunos ativos');
    expect(nomeDaMeta({ tipo: 'vendas_contrato', planoId: 'p1' }, planos)).toBe('Vendas Clube+ Start');
    expect(nomeDaMeta({ tipo: 'vendas_contrato', planoId: 'sumiu' }, planos)).toBe('Vendas de um contrato excluído');
  });

  it('o alvo em dinheiro, em alunos e em vendas', () => {
    expect(alvoTexto({ tipo: 'faturamento', alvo: 6000000 })).toBe('R$ 60.000,00');
    expect(alvoTexto({ tipo: 'alunos', alvo: 600 })).toBe('600 alunos');
    expect(alvoTexto({ tipo: 'alunos', alvo: 1 })).toBe('1 aluno');
    expect(alvoTexto({ tipo: 'vendas_contrato', alvo: 20 })).toBe('20 vendas');
    expect(valorTexto('vendas_contrato', 1)).toBe('1 venda');
  });
});

describe('os campos de valor', () => {
  it('dinheiro em centavos, unidades inteiras, vazio null e inválido NaN', () => {
    expect(lerValor('faturamento', '60.000')).toBe(6000000);
    expect(lerValor('receita', 'R$ 1.234,56')).toBe(123456);
    expect(lerValor('faturamento', '')).toBe(null);
    expect(lerValor('faturamento', 'abc')).toBeNaN();
    expect(lerValor('alunos', '600')).toBe(600);
    expect(lerValor('vendas_contrato', '2,5')).toBeNaN();
    expect(valorParaCampo('faturamento', 6000000)).toBe('60000,00');
    expect(valorParaCampo('alunos', 600)).toBe('600');
    expect(valorParaCampo('alunos', null)).toBe('');
  });
});

describe('divisão', () => {
  it('reparte igual, com o resto na primeira pessoa', () => {
    expect(dividirIgual(6000000, ['a', 'b', 'c'])).toEqual([{ userId: 'a', alvo: 2000000 }, { userId: 'b', alvo: 2000000 }, { userId: 'c', alvo: 2000000 }]);
    expect(dividirIgual(100, ['a', 'b', 'c']).map((d) => d.alvo)).toEqual([34, 33, 33]);
    expect(dividirIgual(100, [])).toEqual([]);
    expect(somaDaDivisao([{ alvo: 34 }, { alvo: 33 }, { alvo: null }])).toBe(67);
  });

  it('os consultores da divisão são os que vendem, ativos e com nome, em ordem de nome', () => {
    const users = [
      { id: 'b', name: 'Bruno', role: 'consultant' },
      { id: 'a', name: 'Ana', role: 'consultor' },
      { id: 'g', name: 'Johnny', role: 'admin' },
      { id: 'p', name: 'Heloísa', role: 'professor' },
      { id: 'x', name: 'Saiu', role: 'consultant', active: false },
      { id: 'n', role: 'consultant' },
    ];
    expect(vendedoresDaDivisao(users).map((u) => u.id)).toEqual(['a', 'b', 'g']);
  });
});

describe('validação do editor', () => {
  const base = { id: null, tipo: 'faturamento', planoId: null, alvo: 6000000, divisao: [] };

  it('passo 1: o tipo, o contrato e a meta repetida', () => {
    expect(problemaDoPasso({ ...base, tipo: null }, ctx(), 0)).toBe('Escolha o que medir.');
    expect(problemaDoPasso({ ...base, tipo: 'vendas_contrato' }, ctx(), 0)).toBe('Escolha o contrato.');
    expect(problemaDoPasso(base, ctx([{ id: 'm1', tipo: 'faturamento' }]), 0)).toBe('Já existe uma meta de Faturamento em novembro.');
    expect(problemaDoPasso({ ...base, tipo: 'vendas_contrato', planoId: 'p1' }, ctx([{ id: 'm1', tipo: 'vendas_contrato', planoId: 'p1' }]), 0))
      .toBe('Já existe uma meta de Vendas Clube+ Start em novembro.');
    expect(problemaDoPasso({ ...base, tipo: 'vendas_contrato', planoId: 'p2' }, ctx([{ id: 'm1', tipo: 'vendas_contrato', planoId: 'p1' }]), 0)).toBe(null);
    expect(problemaDoPasso({ ...base, id: 'm1' }, ctx([{ id: 'm1', tipo: 'faturamento' }]), 0)).toBe(null);
  });

  it('passo 2: a meta', () => {
    for (const alvo of [null, 0, -5, 1.5]) expect(problemaDoPasso({ ...base, alvo }, ctx(), 1), String(alvo)).toBe('Informe a meta.');
    expect(problemaDoPasso(base, ctx(), 1)).toBe(null);
  });

  it('passo 3: a divisão não passa da meta', () => {
    expect(problemaDoPasso({ ...base, alvo: 100, divisao: [{ userId: 'a', alvo: -1 }] }, ctx(), 2)).toBe('Confira os valores da divisão.');
    expect(problemaDoPasso({ ...base, alvo: 100, divisao: [{ userId: 'a', alvo: 1.5 }] }, ctx(), 2)).toBe('Confira os valores da divisão.');
    expect(problemaDoPasso({ ...base, alvo: 100, divisao: [{ userId: 'a', alvo: 60 }, { userId: 'b', alvo: 41 }] }, ctx(), 2)).toBe('A divisão passa da meta.');
    expect(problemaDoPasso({ ...base, alvo: 100, divisao: [{ userId: 'a', alvo: 60 }, { userId: 'b', alvo: null }] }, ctx(), 2)).toBe(null);
  });

  it('a meta inteira devolve o primeiro problema', () => {
    expect(problemaDaMeta({ ...base, tipo: null, alvo: 0 }, ctx())).toBe('Escolha o que medir.');
    expect(problemaDaMeta({ ...base, alvo: 0 }, ctx())).toBe('Informe a meta.');
    expect(problemaDaMeta(base, ctx())).toBe(null);
  });
});

describe('o que se grava', () => {
  it('o contrato só em vendas, e a divisão só com quem tem alvo', () => {
    expect(metaParaGravar({ id: 'm1', tipo: 'faturamento', planoId: 'p1', alvo: 100, divisao: [{ userId: 'a', alvo: 60 }, { userId: 'b', alvo: 0 }, { userId: 'c', alvo: null }] }))
      .toEqual({ id: 'm1', tipo: 'faturamento', alvo: 100, divisao: [{ userId: 'a', alvo: 60 }] });
    expect(metaParaGravar({ id: 'm2', tipo: 'vendas_contrato', planoId: 'p1', alvo: 20, divisao: [] }))
      .toEqual({ id: 'm2', tipo: 'vendas_contrato', planoId: 'p1', alvo: 20, divisao: [] });
    expect(metaParaGravar({ tipo: 'alunos', alvo: 600 }).id).toMatch(/^meta-[a-z0-9]{6}$/);
  });

  it('aplicar troca pelo id ou acrescenta no fim', () => {
    const a = { id: 'm1', tipo: 'faturamento', alvo: 1 };
    const b = { id: 'm2', tipo: 'alunos', alvo: 2 };
    expect(aplicarMeta([a], b)).toEqual([a, b]);
    expect(aplicarMeta([a, b], { ...a, alvo: 9 })).toEqual([{ ...a, alvo: 9 }, b]);
    expect(aplicarMeta(null, a)).toEqual([a]);
  });

  it('copiar mantém as metas e tira da divisão quem não vende mais', () => {
    const metas = [{ id: 'm1', tipo: 'faturamento', alvo: 300, divisao: [{ userId: 'a', alvo: 100 }, { userId: 'saiu', alvo: 200 }] }, { id: 'm2', tipo: 'alunos', alvo: 600, divisao: [] }];
    expect(copiarMetas(metas, ['a', 'b'])).toEqual([{ id: 'm1', tipo: 'faturamento', alvo: 300, divisao: [{ userId: 'a', alvo: 100 }] }, { id: 'm2', tipo: 'alunos', alvo: 600, divisao: [] }]);
  });

  it('o id novo', () => {
    expect(novoIdDeMeta()).toMatch(/^meta-[a-z0-9]{6}$/);
  });
});

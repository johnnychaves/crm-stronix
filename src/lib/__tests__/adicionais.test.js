// src/lib/__tests__/adicionais.test.js
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  normalizeAdicionais, adicionalLinha, somaAdicionais, adicionaisOferecidos,
  adicionaisDoContrato, adicionalTexto, adicionaisFrase, adicionalProblem, saveAdicional
} from '../adicionais.js';

const musc = { id: 'a1', name: 'Musculação', modalidadeId: 'm-musc', valorMensal: 9.9, ativo: true };

describe('adicionais.js só importa ./planos.js', () => {
  it('sem pacote nem import dinâmico', () => {
    const src = readFileSync(new URL('../adicionais.js', import.meta.url), 'utf8');
    const froms = [...src.matchAll(/from\s+['"]([^'"]+)['"]/g)].map((m) => m[1]);
    expect(froms).toEqual(['./planos.js']);
    expect(src).not.toMatch(/import\(/);
  });
});

describe('normalizeAdicionais', () => {
  it('descarta o que não fecha, apara e não repete id', () => {
    const out = normalizeAdicionais([
      { id: ' a1 ', name: ' Musculação ', modalidadeId: 'm', valorMensal: '9.9' },
      { id: 'a1', name: 'Repetido', modalidadeId: 'm', valorMensal: 5 },
      { name: 'Sem id', modalidadeId: 'm', valorMensal: 5 },
      { id: 'a2', modalidadeId: 'm', valorMensal: 5 },
      { id: 'a3', name: 'Sem modalidade', valorMensal: 5 },
      { id: 'a4', name: 'Negativo', modalidadeId: 'm', valorMensal: -1 },
      { id: 'a5', name: 'Texto', modalidadeId: 'm', valorMensal: 'abc' },
      { id: 'a6', name: 'Desligado', modalidadeId: 'm', valorMensal: 0, ativo: false }
    ]);
    expect(out).toEqual([
      { id: 'a1', name: 'Musculação', modalidadeId: 'm', valorMensal: 9.9, ativo: true },
      { id: 'a6', name: 'Desligado', modalidadeId: 'm', valorMensal: 0, ativo: false }
    ]);
  });
  it('entrada que não é lista dá []', () => {
    expect(normalizeAdicionais(undefined)).toEqual([]);
    expect(normalizeAdicionais({})).toEqual([]);
  });
});

describe('adicionalLinha', () => {
  it('R$ 9,90 por 12 meses dá 118,80', () => {
    expect(adicionalLinha({ adicional: musc, meses: 12 })).toEqual({
      id: 'a1', nome: 'Musculação', modalidadeId: 'm-musc',
      valorMensalTabela: 9.9, valorMensal: 9.9, meses: 12, totalTabela: 118.8, total: 118.8
    });
  });
  it('arredonda a centavos e respeita o preço trocado', () => {
    const l = adicionalLinha({ adicional: musc, meses: 3, valorMensal: 8.33 });
    expect(l.total).toBe(24.99);
    expect(l.totalTabela).toBe(29.7);
    expect(l.valorMensalTabela).toBe(9.9);
  });
  it('valor inválido vale a tabela', () => {
    expect(adicionalLinha({ adicional: musc, meses: 2, valorMensal: 'x' }).valorMensal).toBe(9.9);
  });
});

describe('somaAdicionais', () => {
  it('soma total e tabela', () => {
    const a = adicionalLinha({ adicional: musc, meses: 12, valorMensal: 5 });
    const b = adicionalLinha({ adicional: musc, meses: 12 });
    expect(somaAdicionais([a, b])).toEqual({ total: 178.8, totalTabela: 237.6 });
  });
  it('vazio ou ausente dá zeros', () => {
    expect(somaAdicionais([])).toEqual({ total: 0, totalTabela: 0 });
    expect(somaAdicionais()).toEqual({ total: 0, totalTabela: 0 });
  });
});

describe('adicionaisOferecidos', () => {
  const pil = { id: 'a2', name: 'Pilates', modalidadeId: 'm-pil', valorMensal: 20, ativo: true };
  const off = { id: 'a3', name: 'Funcional', modalidadeId: 'm-fun', valorMensal: 20, ativo: false };
  const catalogo = [musc, pil, off];
  it('só ativos aceitos e de modalidade que o plano não tem', () => {
    const plano = { modalityIds: ['m-pil'], adicionaisAceitos: ['a1', 'a2', 'a3'] };
    expect(adicionaisOferecidos({ plano, catalogo }).map((a) => a.id)).toEqual(['a1']);
  });
  it('plano sem adicionaisAceitos não oferece nada', () => {
    expect(adicionaisOferecidos({ plano: { modalityIds: [] }, catalogo })).toEqual([]);
  });
});

describe('adicionaisDoContrato', () => {
  it('lê a lista e descarta item sem total numérico', () => {
    const l = adicionalLinha({ adicional: musc, meses: 12 });
    expect(adicionaisDoContrato({ adicionais: [l, { id: 'x' }, null] })).toEqual([l]);
  });
  it('campo ausente ou que não é lista dá []', () => {
    expect(adicionaisDoContrato({})).toEqual([]);
    expect(adicionaisDoContrato({ adicionais: 'x' })).toEqual([]);
    expect(adicionaisDoContrato(null)).toEqual([]);
  });
});

describe('textos', () => {
  const l = adicionalLinha({ adicional: musc, meses: 12 });
  it('adicionalTexto', () => {
    expect(adicionalTexto(l)).toBe('Musculação, R$ 9,90 por mês');
  });
  it('adicionaisFrase', () => {
    expect(adicionaisFrase([l])).toBe('Inclui o adicional Musculação (R$ 9,90 por mês).');
    const p = adicionalLinha({ adicional: { ...musc, id: 'a2', name: 'Pilates' }, meses: 12, valorMensal: 20 });
    expect(adicionaisFrase([l, p])).toBe(
      'Inclui o adicional Musculação (R$ 9,90 por mês). Inclui o adicional Pilates (R$ 20,00 por mês).'
    );
    expect(adicionaisFrase([])).toBe('');
    expect(adicionaisFrase()).toBe('');
  });
});

describe('adicionalProblem', () => {
  const lista = [musc];
  const ok = { id: 'novo', name: 'Pilates', modalidadeId: 'm', valorMensal: 20 };
  it('aceita rascunho válido', () => {
    expect(adicionalProblem(ok, lista)).toBeNull();
    expect(adicionalProblem({ ...ok, valorMensal: '0,01' }, lista)).toBeNull();
  });
  it('nome obrigatório e único, sem acento nem caixa, ignorando o próprio id', () => {
    expect(adicionalProblem({ ...ok, name: ' ' }, lista)).toBe('Dê um nome ao adicional.');
    expect(adicionalProblem({ ...ok, name: 'musculacao' }, lista)).toBe('Já existe um adicional com esse nome.');
    expect(adicionalProblem({ ...ok, id: 'a1', name: 'MUSCULAÇÃO', modalidadeId: 'm-musc' }, lista)).toBeNull();
  });
  it('modalidade obrigatória e valor de 0,01 a 99999', () => {
    expect(adicionalProblem({ ...ok, modalidadeId: '' }, lista)).toBe('Escolha a modalidade.');
    expect(adicionalProblem({ ...ok, valorMensal: 0 }, lista)).toBe('Informe o valor por mês.');
    expect(adicionalProblem({ ...ok, valorMensal: 9.999 }, lista)).toBe('Informe o valor por mês.');
    expect(adicionalProblem({ ...ok, valorMensal: '9,999' }, lista)).toBe('Informe o valor por mês.');
    expect(adicionalProblem({ ...ok, valorMensal: '' }, lista)).toBe('Informe o valor por mês.');
    expect(adicionalProblem({ ...ok, valorMensal: 100000 }, lista)).toBe('Informe o valor por mês.');
  });
});

describe('saveAdicional', () => {
  it('acrescenta com id novo e não muta a lista', () => {
    const lista = [musc];
    const out = saveAdicional(lista, { name: ' Pilates ', modalidadeId: 'm', valorMensal: '20' });
    expect(lista).toHaveLength(1);
    expect(out).toHaveLength(2);
    expect(out[1]).toMatchObject({ name: 'Pilates', modalidadeId: 'm', valorMensal: 20, ativo: true });
    expect(out[1].id).toMatch(/^adicional-[a-z0-9]{6}$/);
  });
  it('troca pelo id mantendo a ordem', () => {
    const b = { id: 'b', name: 'B', modalidadeId: 'm', valorMensal: 1, ativo: true };
    const out = saveAdicional([musc, b], { ...musc, valorMensal: 12, ativo: false });
    expect(out.map((a) => a.id)).toEqual(['a1', 'b']);
    expect(out[0]).toMatchObject({ valorMensal: 12, ativo: false });
  });
});

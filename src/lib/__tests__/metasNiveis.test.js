// src/lib/__tests__/metasNiveis.test.js
// Os níveis de meta da academia (spec 2026-11-29-niveis-de-meta, seções 1 e 3):
// a lista com o padrão e a Meta em primeiro, o nome vazio, longo ou repetido, o
// limite de 5, o nível em uso que não sai nem muda de lugar, os níveis de uma
// meta e a situação de quem fez quanto.
import { describe, it, expect } from 'vitest';
import {
  NIVEL_META, niveisDaAcademia, problemaDosNiveis, niveisEmUsoNasMetas, niveisEmUsoNasRegras, motivoDoNivelFixo, podeTrocar, trilhaDe,
  novoIdDeNivel, niveisDaMeta, pessoasDosNiveis, niveisDaPessoa, situacaoDosNiveis,
} from '../metas/niveis.js';

const N = (id, nome) => ({ id, nome });

describe('a lista da academia', () => {
  it('sem lista gravada, só a Meta', () => {
    expect(niveisDaAcademia(undefined)).toEqual([N('meta', 'Meta')]);
    expect(niveisDaAcademia({ niveis: 'x' })).toEqual([N('meta', 'Meta')]);
  });

  it('a Meta sempre em primeiro, renomeável, sem repetir id nem nome vazio', () => {
    expect(niveisDaAcademia({ niveis: [N('s', 'Supermeta'), N('meta', ' Meta base '), N('s', 'Outra'), N('h', ''), { nome: 'sem id' }] }))
      .toEqual([N('meta', 'Meta base'), N('s', 'Supermeta')]);
    expect(niveisDaAcademia({ niveis: [N('meta', '')] })).toEqual([N('meta', 'Meta')]);
  });

  it('o nome vazio, longo ou repetido, o limite de 5 e a Meta obrigatória', () => {
    expect(problemaDosNiveis([N('meta', 'Meta'), N('s', 'Supermeta')])).toBe(null);
    expect(problemaDosNiveis([N('s', 'Supermeta')])).toBe('A Meta precisa ser o primeiro nível.');
    expect(problemaDosNiveis([N('meta', 'Meta'), N('s', '  ')])).toBe('Dê um nome a cada nível.');
    expect(problemaDosNiveis([N('meta', 'Meta'), N('s', 'x'.repeat(31))])).toBe('Use até 30 caracteres no nome de cada nível.');
    expect(problemaDosNiveis([N('meta', 'Meta'), N('s', 'Supermeta'), N('h', ' SUPERMETA ')])).toBe('Dois níveis não podem ter o mesmo nome.');
    expect(problemaDosNiveis([N('meta', 'Meta'), N('s', 'Hipérmeta'), N('h', 'hipermeta')])).toBe('Dois níveis não podem ter o mesmo nome.');
    const seis = [N('meta', 'Meta'), ...[1, 2, 3, 4, 5].map((i) => N(`n${i}`, `Nível ${i}`))];
    expect(problemaDosNiveis(seis)).toBe('A lista tem no máximo 5 níveis.');
    expect(problemaDosNiveis(seis.slice(0, 5))).toBe(null);
  });

  it('o nível em uso não sai nem muda de lugar, e a Meta nunca', () => {
    const docs = [
      { metas: [{ id: 'm1', alvo: 10, niveis: { s: { alvo: 20, divisao: [] }, vazio: { alvo: 0 } } }] },
      { metas: [{ id: 'm2', alvo: 5 }] },
    ];
    const emUso = niveisEmUsoNasMetas(docs);
    expect([...emUso]).toEqual(['s']);
    const lista = [N('meta', 'Meta'), N('s', 'Supermeta'), N('h', 'Hipermeta'), N('x', 'Extra')];
    expect(motivoDoNivelFixo(lista[0], emUso)).toBe('A Meta é obrigatória e fica sempre em primeiro.');
    expect(motivoDoNivelFixo(lista[1], emUso)).toBe('Usado em alguma meta ou regra de comissão. Não sai da lista nem muda de lugar.');
    expect(motivoDoNivelFixo(lista[2], emUso)).toBe(null);
    expect(podeTrocar(lista, 2, 3, emUso)).toBe(true);
    expect(podeTrocar(lista, 1, 2, emUso)).toBe(false);
    expect(podeTrocar(lista, 0, 1, new Set())).toBe(false);
    expect(podeTrocar(lista, 3, 4, emUso)).toBe(false);
  });

  it('o nível de uma regra de comissão também está em uso, e a Meta nunca entra', () => {
    expect([...niveisEmUsoNasRegras([{ metaNivelId: 's' }, { metaNivelId: null }, { metaNivelId: 'meta' }, { tipo: 'venda' }, { metaNivelId: 's' }])]).toEqual(['s']);
  });

  it('o id novo', () => {
    expect(novoIdDeNivel()).toMatch(/^nivel-[a-z0-9]{6}$/);
    expect(NIVEL_META).toBe('meta');
  });
});

describe('os níveis de uma meta', () => {
  const academia = [N('meta', 'Meta'), N('s', 'Supermeta'), N('h', 'Hipermeta')];
  const meta = {
    alvo: 100, divisao: [{ userId: 'ana', alvo: 50 }, { userId: 'bia', alvo: 50 }],
    niveis: { h: { alvo: 150, divisao: [{ userId: 'ana', alvo: 75 }, { userId: 'caio', alvo: 10 }] }, s: { alvo: 0 }, fora: { alvo: 999 } },
  };

  it('na ordem da academia, sem o nível em branco nem o que não está na lista', () => {
    expect(niveisDaMeta(meta, academia).map((n) => [n.id, n.nome, n.alvo])).toEqual([['meta', 'Meta', 100], ['h', 'Hipermeta', 150]]);
    expect(niveisDaMeta({ alvo: 7 }, [])).toEqual([{ id: 'meta', nome: 'Meta', alvo: 7, divisao: [] }]);
  });

  it('quem tem parte em algum nível, e os níveis da parte de cada um', () => {
    const niveis = niveisDaMeta(meta, academia);
    // O nível fora da lista da academia não traz ninguém.
    expect(pessoasDosNiveis(niveis)).toEqual(['ana', 'bia', 'caio']);
    expect(pessoasDosNiveis(niveisDaMeta({ ...meta, niveis: { fora: { alvo: 9, divisao: [{ userId: 'zé', alvo: 1 }] } } }, academia))).toEqual(['ana', 'bia']);
    expect(niveisDaPessoa(niveis, 'ana').map((n) => [n.id, n.alvo])).toEqual([['meta', 50], ['h', 75]]);
    expect(niveisDaPessoa(niveis, 'bia').map((n) => n.id)).toEqual(['meta']);
    expect(niveisDaPessoa(niveis, 'caio').map((n) => n.id)).toEqual(['h']);
  });

  it('a trilha da medida, ou só a Meta na medida sem trilha', () => {
    expect(trilhaDe({ trilha: [{ id: 's', batido: true }] })).toEqual([{ id: 's', batido: true }]);
    expect(trilhaDe({ alvo: 10, feito: 12 })).toEqual([{ id: 'meta', nome: 'Meta', alvo: 10, batido: true }]);
    expect(trilhaDe({ alvo: 0, feito: 12 })[0].batido).toBe(false);
  });

  it('a situação: o mais alto batido, o próximo, o que falta e o caminho', () => {
    const niveis = [{ id: 'meta', nome: 'Meta', alvo: 100 }, { id: 's', nome: 'Supermeta', alvo: 120 }, { id: 'h', nome: 'Hipermeta', alvo: 150 }];
    expect(situacaoDosNiveis(niveis, 90)).toMatchObject({ nivelBatido: null, proximo: { id: 'meta' }, falta: 10, pctProximo: 0.9, todosBatidos: false });
    expect(situacaoDosNiveis(niveis, 120)).toMatchObject({ nivelBatido: { id: 's' }, proximo: { id: 'h' }, falta: 30, pctProximo: 0.8 });
    expect(situacaoDosNiveis(niveis, 180)).toMatchObject({ nivelBatido: { id: 'h' }, proximo: null, falta: 0, pctProximo: 1.2, todosBatidos: true });
    // Parte igual em dois níveis: bate os dois juntos.
    expect(situacaoDosNiveis([{ id: 'meta', nome: 'Meta', alvo: 15 }, { id: 's', nome: 'Supermeta', alvo: 15 }], 15).nivelBatido.id).toBe('s');
    expect(situacaoDosNiveis([], 10)).toMatchObject({ trilha: [], nivelBatido: null, proximo: null, pctProximo: 0, todosBatidos: false });
  });
});

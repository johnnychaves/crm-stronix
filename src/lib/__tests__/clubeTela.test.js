// As contas da tela Clube (src/lib/clube/tela.js): a fila da recepção, a busca,
// os textos do Pix e a leitura dos campos de número.
import { describe, expect, it } from 'vitest';
import { buscarResgates, lerInteiro, lerPix, linhaDoPix, motivoDoPix, paraEntregar, pedidoDaChave, pixEmOrdem, pixLiberado, pixParaCampo, quandoTexto, reais, valorDosPontos } from '../clube/tela.js';

const HOJE = '2026-12-23';
const r = (id, dia, extra = {}) => ({ id, status: 'aberto', dia, valeAte: '2027-01-20', codigo: '0937', nome: 'João Sá', premioNome: 'Água sem gás', ...extra });

describe('a fila da recepção', () => {
  it('traz o mais novo primeiro e deixa de fora o vencido e o entregue', () => {
    const fila = [
      r('a', '2026-12-20'),
      r('b', HOJE, { criadoEm: new Date(1000) }),
      r('c', HOJE, { criadoEm: new Date(2000) }),
      r('d', '2026-11-20', { valeAte: '2026-12-22' }),
      r('e', HOJE, { status: 'entregue' }),
      r('f', '2026-11-23', { valeAte: HOJE }),
    ];
    expect(paraEntregar(fila, HOJE).map((x) => x.id)).toEqual(['c', 'b', 'a', 'f']);
    expect(paraEntregar(null, HOJE)).toEqual([]);
  });

  it('acha pelo código, pelo nome sem acento e pelo prêmio', () => {
    const fila = [r('a', HOJE), r('b', HOJE, { codigo: '4821', nome: 'Bia', premioNome: 'Camiseta' })];
    const ids = (t) => buscarResgates(fila, t).map((x) => x.id);
    expect(ids('')).toEqual(['a', 'b']);
    expect(ids('09')).toEqual(['a']);
    expect(ids('937')).toEqual([]);
    expect(ids(' JOAO ')).toEqual(['a']);
    expect(ids('camis')).toEqual(['b']);
  });

  it('diz hoje, ontem ou a data', () => {
    expect(quandoTexto(HOJE, HOJE)).toBe('hoje');
    expect(quandoTexto('2026-12-22', HOJE)).toBe('ontem');
    expect(quandoTexto('2026-12-17', HOJE)).toBe('17/12');
  });
});

describe('o Pix das indicações', () => {
  const pix = { id: 'p', leadNome: 'Mariana Teixeira', amigoNome: 'Paula Reis', modalidadeNome: 'Pilates', valorCentavos: 15000, liberaEm: '2026-12-21' };
  it('o que libera antes vem antes, e só o liberado se paga', () => {
    expect(pixEmOrdem([{ ...pix, id: '2', liberaEm: '2026-12-27' }, pix]).map((p) => p.id)).toEqual(['p', '2']);
    expect(pixLiberado(pix, HOJE)).toBe(true);
    expect(pixLiberado({ ...pix, liberaEm: '2026-12-24' }, HOJE)).toBe(false);
    expect(pixLiberado({ ...pix, liberaEm: null }, HOJE)).toBe(false);
  });
  it('os textos', () => {
    expect(linhaDoPix(pix, HOJE)).toBe('Pode pagar desde 21/12');
    expect(linhaDoPix({ ...pix, liberaEm: HOJE }, HOJE)).toBe('Pode pagar hoje');
    expect(linhaDoPix({ ...pix, liberaEm: '2026-12-27' }, HOJE)).toBe('Libera em 27/12');
    expect(motivoDoPix(pix)).toBe('Paula Reis fechou Pilates, plano de 12 meses');
    expect(motivoDoPix({})).toBe('O amigo fechou o plano de 12 meses');
    expect(motivoDoPix({ ...pix, meses: 24 })).toBe('Paula Reis fechou Pilates, plano de 24 meses');
    const msg = pedidoDaChave(pix, 'Mariana');
    expect(msg).toContain('Oi, Mariana!');
    expect(msg).toContain('indicou Paula,');
    expect(msg).toMatch(/R\$\s150 /);
  });
});

describe('os números', () => {
  it('o dinheiro só mostra centavos quando eles existem', () => {
    expect(reais(5000).replace(/\s/g, ' ')).toBe('R$ 50');
    expect(reais(12050).replace(/\s/g, ' ')).toBe('R$ 120,50');
    expect(valorDosPontos(500).replace(/\s/g, ' ')).toBe('R$ 50');
  });
  it('os campos recusam o que não é número ou passa do limite', () => {
    expect(lerInteiro(' 12 ', [1, 31])).toBe(12);
    for (const t of ['', '0', '32', '1,5', '-3', 'doze']) expect(lerInteiro(t, [1, 31]), t).toBe(null);
    expect(lerPix('120,5')).toBe(12050);
    expect(lerPix('1000')).toBe(100000);
    for (const t of ['', '0', '1000,01', '1.000', '50,123', 'x']) expect(lerPix(t), t).toBe(null);
    expect([5000, 12050].map(pixParaCampo)).toEqual(['50', '120,50']);
  });
});

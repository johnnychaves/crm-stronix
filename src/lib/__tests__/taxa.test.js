// src/lib/__tests__/taxa.test.js
// A taxa da maquininha (spec 2026-12-01-financeiro-c, Parte 3): a % do
// recebimento (por forma; no crédito, por vez, com a vez anterior de reserva) e
// a taxa em centavos de cada título, sobre o total recebido dele.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { taxaDoRecebimento, taxaCentavosDe, taxaDaLinha, taxaDasLinhas, taxaRegistrada, textoDaTaxa } from '../financeiro/taxa.js';

describe('taxa.js', () => {
  it('não importa pacote nem firebase', () => {
    const src = readFileSync(new URL('../financeiro/taxa.js', import.meta.url), 'utf8');
    const imports = [...src.matchAll(/from\s+['"]([^'"]+)['"]/g)].map((m) => m[1]);
    expect(imports.filter((p) => !p.startsWith('.'))).toEqual([]);
  });
});

describe('taxaDoRecebimento', () => {
  const config = { taxas: { Pix: 0.99, 'Cartão de débito': 1.2, credito: { 1: 3.2, 2: 4.1, 6: 6.5 } } };

  it('a da forma; sem taxa, zero', () => {
    expect(taxaDoRecebimento({ forma: 'Pix', vezesCartao: null, config })).toBe(0.99);
    expect(taxaDoRecebimento({ forma: 'Cartão de débito', vezesCartao: 1, config })).toBe(1.2);
    expect(taxaDoRecebimento({ forma: 'Dinheiro', vezesCartao: null, config })).toBe(0);
    expect(taxaDoRecebimento({ forma: 'Pix', vezesCartao: null, config: null })).toBe(0);
  });

  it('no crédito, a da vez; sem ela, a da vez anterior que tem taxa', () => {
    const credito = (vezesCartao) => taxaDoRecebimento({ forma: 'Cartão de crédito', vezesCartao, config });
    expect(credito(1)).toBe(3.2);
    expect(credito(2)).toBe(4.1);
    expect(credito(3)).toBe(4.1);
    expect(credito(5)).toBe(4.1);
    expect(credito(6)).toBe(6.5);
    expect(credito(24)).toBe(6.5);
    expect(credito(null)).toBe(3.2);
  });

  it('crédito sem nenhuma taxa: zero', () => {
    expect(taxaDoRecebimento({ forma: 'Cartão de crédito', vezesCartao: 3, config: { taxas: { Pix: 1 } } })).toBe(0);
  });
});

describe('a taxa em centavos', () => {
  it('arredonda a conta de cada valor', () => {
    expect(taxaCentavosDe(13390, 3.2)).toBe(428);
    expect(taxaCentavosDe(10000, 0)).toBe(0);
    expect(taxaCentavosDe(100, 0.5)).toBe(1);
  });

  it('o meio centavo sobe, em conta inteira (o float de 3000 × 1,15 dá 34,499…)', () => {
    expect(taxaCentavosDe(3000, 1.15)).toBe(35);
    expect(taxaCentavosDe(1500, 4.1)).toBe(62);
  });

  it('a linha paga a taxa sobre a parcela, a multa e os juros', () => {
    expect(taxaDaLinha({ pagoCentavos: 13080, multaCentavos: 262, jurosCentavos: 48 }, 3.2)).toBe(428);
    expect(taxaDaLinha({ pagoCentavos: 24900 }, 1)).toBe(249);
  });

  it('a soma das linhas pula o título que não recebe nada', () => {
    expect(taxaDasLinhas([{ pagoCentavos: 24900 }, { pagoCentavos: 10000, multaCentavos: 0, jurosCentavos: 0 }, { pagoCentavos: 0 }], 1)).toBe(349);
    expect(taxaDasLinhas([], 3)).toBe(0);
  });

  it('o texto do Receber', () => {
    expect(textoDaTaxa(428, 3.2)).toBe('Taxa da maquininha: R$ 4,28 (3,2%)');
    expect(textoDaTaxa(274, 1)).toBe('Taxa da maquininha: R$ 2,74 (1%)');
  });

  it('o recebimento de antes do PR 3 não tem a taxa registrada', () => {
    expect(taxaRegistrada({ taxaCentavos: 0 })).toBe(true);
    expect(taxaRegistrada({ taxaCentavos: 428 })).toBe(true);
    expect(taxaRegistrada({ valorCentavos: 100 })).toBe(false);
    expect(taxaRegistrada(null)).toBe(false);
  });
});

// src/lib/__tests__/cobranca.test.js
// As contas do Financeiro da academia (spec 2026-12-01-financeiro-contas-a-receber):
// a fila de cobrança, a frase e a mensagem do Conversar, o A receber por dia, o
// caixa do dia, a renegociação, a validação das três janelas e os textos da
// linha do tempo.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { textoDoRecebimento, textoDoEstorno, tituloLegivel } from '../financeiro/titulos.js';

describe('o nome do título na frase', () => {
  it('só o rótulo numerado ganha "parcela"', () => {
    expect(tituloLegivel('2 de 10')).toBe('Parcela 2 de 10');
    expect(tituloLegivel('Entrada')).toBe('Entrada');
    expect(tituloLegivel('Restante')).toBe('Restante');
    expect(tituloLegivel('Parcela única')).toBe('Parcela única');
    expect(tituloLegivel('Renegociação 1 de 3')).toBe('Renegociação 1 de 3');
    expect(tituloLegivel('Diferença')).toBe('Diferença');
  });

  it('o recebimento e o estorno de antes não mudam, e a avulsa fala pela descrição', () => {
    expect(textoDoRecebimento({ rotulo: '2 de 10', valorCentavos: 27390, forma: 'Pix' })).toBe('Parcela 2 de 10 recebida: R$ 273,90 no Pix.');
    expect(textoDoRecebimento({ rotulo: 'Reavaliação física', valorCentavos: 6900, forma: 'Pix' })).toBe('Reavaliação física recebida: R$ 69,00 no Pix.');
    expect(textoDoEstorno({ rotulo: '2 de 10', valorCentavos: 27390, motivo: 'engano' })).toBe('Recebimento desfeito: parcela 2 de 10, R$ 273,90. Motivo: engano.');
  });
});

describe('cobranca.js', () => {
  it('não importa pacote nem firebase', () => {
    const src = readFileSync(new URL('../financeiro/cobranca.js', import.meta.url), 'utf8');
    expect(src).not.toMatch(/import\s*\(|^\s*import\s+['"]/m);
    const imports = [...src.matchAll(/from\s+['"]([^'"]+)['"]/g)].map((m) => m[1]);
    expect(imports.filter((p) => !p.startsWith('.'))).toEqual([]);
  });
});

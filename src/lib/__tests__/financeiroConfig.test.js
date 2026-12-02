// src/lib/__tests__/financeiroConfig.test.js
// A configuração do Financeiro (stronix_config/financeiro, spec
// 2026-12-01-financeiro-c): a leitura, o que a tela aceita e o que se grava.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  configFinanceiro, cobraAcrescimo, lerPercentual, lerDias, percentualTexto, problemaDoCampo, patchDaConfig,
} from '../financeiro/config.js';

describe('config.js', () => {
  it('não importa pacote nem firebase', () => {
    const src = readFileSync(new URL('../financeiro/config.js', import.meta.url), 'utf8');
    const imports = [...src.matchAll(/from\s+['"]([^'"]+)['"]/g)].map((m) => m[1]);
    expect(imports.filter((p) => !p.startsWith('.'))).toEqual([]);
  });
});

describe('configFinanceiro', () => {
  it('sem documento: sem multa, sem juros e tolerância zero', () => {
    expect(configFinanceiro(null)).toEqual({ multaPercent: null, jurosMesPercent: null, toleranciaDias: 0 });
    expect(configFinanceiro(undefined)).toEqual({ multaPercent: null, jurosMesPercent: null, toleranciaDias: 0 });
  });

  it('lê os valores válidos e descarta os de fora', () => {
    expect(configFinanceiro({ multaPercent: 2, jurosMesPercent: 1, toleranciaDias: 3 })).toEqual({ multaPercent: 2, jurosMesPercent: 1, toleranciaDias: 3 });
    expect(configFinanceiro({ multaPercent: 25, jurosMesPercent: '1', toleranciaDias: 31 })).toEqual({ multaPercent: null, jurosMesPercent: null, toleranciaDias: 0 });
    expect(configFinanceiro({ multaPercent: 2.555 }).multaPercent).toBe(null);
    expect(configFinanceiro({ multaPercent: 1.15 }).multaPercent).toBe(1.15);
  });

  it('é idempotente: aceita o que ela mesma devolveu, com campos a mais', () => {
    const c = { ...configFinanceiro({ multaPercent: 2 }), pronta: true, erro: false };
    expect(configFinanceiro(c)).toEqual({ multaPercent: 2, jurosMesPercent: null, toleranciaDias: 0 });
  });

  it('cobra acréscimo só com multa ou juros acima de zero', () => {
    expect(cobraAcrescimo(configFinanceiro(null))).toBe(false);
    expect(cobraAcrescimo(configFinanceiro({ multaPercent: 0, jurosMesPercent: 0 }))).toBe(false);
    expect(cobraAcrescimo(configFinanceiro({ jurosMesPercent: 1 }))).toBe(true);
  });
});

describe('o que a tela aceita', () => {
  it('lê percentual com vírgula ou ponto e até duas casas', () => {
    expect(lerPercentual('')).toBe(null);
    expect(lerPercentual('  ')).toBe(null);
    expect(lerPercentual('2,5')).toBe(2.5);
    expect(lerPercentual('2.75')).toBe(2.75);
    expect(Number.isNaN(lerPercentual('2,555'))).toBe(true);
    expect(Number.isNaN(lerPercentual('abc'))).toBe(true);
  });

  it('lê os dias como inteiro, e vazio é zero', () => {
    expect(lerDias('')).toBe(0);
    expect(lerDias('5')).toBe(5);
    expect(Number.isNaN(lerDias('3,5'))).toBe(true);
  });

  it('diz o problema de cada campo', () => {
    expect(problemaDoCampo('multaPercent', 2)).toBe('');
    expect(problemaDoCampo('multaPercent', null)).toBe('');
    expect(problemaDoCampo('multaPercent', 25)).toBe('Use um número de 0 a 20.');
    expect(problemaDoCampo('jurosMesPercent', 11)).toBe('Use um número de 0 a 10.');
    expect(problemaDoCampo('multaPercent', Number.NaN)).toBe('Use um número com até duas casas, como 2 ou 2,5.');
    expect(problemaDoCampo('toleranciaDias', 31)).toBe('Use um número inteiro de 0 a 30 dias.');
    expect(problemaDoCampo('toleranciaDias', Number.NaN)).toBe('Use um número inteiro de 0 a 30 dias.');
    expect(problemaDoCampo('outro', 1)).toBe('Campo desconhecido.');
  });

  it('escreve o percentual com vírgula', () => {
    expect(percentualTexto(2.5)).toBe('2,5');
    expect(percentualTexto(2)).toBe('2');
    expect(percentualTexto(null)).toBe('');
  });

  it('o que se grava é o campo sozinho', () => {
    expect(patchDaConfig('multaPercent', 2)).toEqual({ multaPercent: 2 });
    expect(patchDaConfig('toleranciaDias', 0)).toEqual({ toleranciaDias: 0 });
  });
});

// src/lib/__tests__/recebimento.test.js
// As contas da tela de recebimento: a distribuição do dinheiro pelos títulos,
// o CPF e a máscara de reais.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  BANDEIRAS, distribuirRecebimento, cpfValido, maskCpf, cpfFinal, maskReais, lerReais,
} from '../financeiro/recebimento.js';

const dois = [{ id: 'a', valorCentavos: 24900 }, { id: 'b', valorCentavos: 27390 }];

describe('distribuirRecebimento', () => {
  it('paga os dois inteiros quando o valor cobre tudo', () => {
    const r = distribuirRecebimento(dois, 52290);
    expect(r.problema).toBeUndefined();
    expect(r.restanteCentavos).toBe(0);
    expect(r.linhas).toEqual([
      { id: 'a', valorCentavos: 24900, pagoCentavos: 24900, ficaCentavos: 0 },
      { id: 'b', valorCentavos: 27390, pagoCentavos: 27390, ficaCentavos: 0 },
    ]);
  });

  it('o segundo fica em parte e o restante é o que falta dele', () => {
    const r = distribuirRecebimento(dois, 40000);
    expect(r.linhas[0].ficaCentavos).toBe(0);
    expect(r.linhas[1]).toMatchObject({ pagoCentavos: 15100, ficaCentavos: 12290 });
    expect(r.restanteCentavos).toBe(12290);
  });

  it('com pouco dinheiro, o primeiro fica em parte e o segundo não é pago', () => {
    const r = distribuirRecebimento(dois, 10000);
    expect(r.linhas[0]).toMatchObject({ pagoCentavos: 10000, ficaCentavos: 14900 });
    expect(r.linhas[1]).toMatchObject({ pagoCentavos: 0, ficaCentavos: 27390 });
    expect(r.restanteCentavos).toBe(14900);
  });

  it('nunca deixa dois títulos em parte', () => {
    for (let v = 1; v <= 52290; v += 997) {
      const r = distribuirRecebimento(dois, v);
      const emParte = r.linhas.filter((l) => l.pagoCentavos > 0 && l.ficaCentavos > 0);
      expect(emParte.length).toBeLessThanOrEqual(1);
    }
  });

  it('recusa valor maior que a soma', () => {
    const r = distribuirRecebimento(dois, 52291);
    expect(r.problema).toBe('O valor recebido passa do total dos títulos marcados.');
    expect(r.linhas).toEqual([]);
    expect(r.restanteCentavos).toBe(0);
  });

  it('recusa valor vazio, zero, negativo ou quebrado', () => {
    for (const v of [null, undefined, 0, -5, 10.5]) {
      expect(distribuirRecebimento(dois, v).problema).toBe('Informe o valor recebido.');
    }
  });

  it('recusa lista vazia ou ausente', () => {
    expect(distribuirRecebimento([], 100).problema).toBe('Marque ao menos um título.');
    expect(distribuirRecebimento(undefined, 100).problema).toBe('Marque ao menos um título.');
  });
});

describe('CPF', () => {
  it('aceita com e sem máscara', () => {
    expect(cpfValido('529.982.247-25')).toBe(true);
    expect(cpfValido('52998224725')).toBe(true);
  });

  it('recusa repetido, dígito errado e tamanho errado', () => {
    expect(cpfValido('111.111.111-11')).toBe(false);
    expect(cpfValido('529.982.247-26')).toBe(false);
    expect(cpfValido('5299822472')).toBe(false);
    expect(cpfValido('')).toBe(false);
  });

  it('maskCpf monta aos poucos e corta em 11 dígitos', () => {
    expect(maskCpf('1234')).toBe('123.4');
    expect(maskCpf('1234567')).toBe('123.456.7');
    expect(maskCpf('1234567890')).toBe('123.456.789-0');
    expect(maskCpf('12345678909999')).toBe('123.456.789-09');
  });

  it('cpfFinal guarda só os dois últimos dígitos', () => {
    expect(cpfFinal('123.456.789-09')).toBe('***.***.***-09');
    expect(cpfFinal('12345678909')).toBe('***.***.***-09');
    expect(cpfFinal('')).toBe('');
    expect(cpfFinal('123')).toBe('');
  });
});

describe('reais', () => {
  it('maskReais vira reais enquanto digita', () => {
    expect(maskReais('27600')).toBe('276,00');
    expect(maskReais('5')).toBe('0,05');
    expect(maskReais('')).toBe('');
    expect(maskReais('1234567')).toBe('12.345,67');
    expect(maskReais('R$ 2,76')).toBe('2,76');
  });

  it('lerReais devolve centavos inteiros', () => {
    expect(lerReais('276,00')).toBe(27600);
    expect(lerReais('12.345,67')).toBe(1234567);
    expect(lerReais('')).toBeNull();
  });
});

describe('bordas', () => {
  it('três títulos: primeiro inteiro, segundo em parte, terceiro sem pagar', () => {
    const r = distribuirRecebimento([{ id: 'a', valorCentavos: 1000 }, { id: 'b', valorCentavos: 2000 }, { id: 'c', valorCentavos: 3000 }], 2500);
    expect(r.linhas.map((l) => l.pagoCentavos)).toEqual([1000, 1500, 0]);
    expect(r.restanteCentavos).toBe(500);
  });

  it('lerReais devolve null quando o número perde precisão', () => {
    expect(lerReais('99999999999999999999')).toBeNull();
  });

  it('cpfFinal só aceita 11 dígitos', () => {
    expect(cpfFinal('529982247250')).toBe('');
  });
});

describe('módulo puro', () => {
  it('a lista de bandeiras é fixa', () => {
    expect(BANDEIRAS).toEqual(['Visa', 'Mastercard', 'Elo', 'Hipercard', 'American Express', 'Outra']);
    expect(Object.isFrozen(BANDEIRAS)).toBe(true);
  });

  it('não importa pacote nem firebase', () => {
    const src = readFileSync(new URL('../financeiro/recebimento.js', import.meta.url), 'utf8');
    expect(src).not.toMatch(/import\s*\(|^\s*import\s+['"]/m);
    const imports = [...src.matchAll(/from\s+['"]([^'"]+)['"]/g)].map((m) => m[1]);
    expect(imports.filter((p) => !p.startsWith('.'))).toEqual([]);
  });
});

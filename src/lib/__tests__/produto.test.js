// O produto de cada academia (plano da divisão Stronilead e STRONIX Gestão).
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  PRODUTOS, NOME_DO_PRODUTO, ENDERECO_DO_PRODUTO,
  produtoDe, ehGestao, produtoDoHost, enderecoDoProduto,
} from '../produto.js';
import { MODULES } from '../modules.js';

describe('produtoDe', () => {
  it('com o módulo faltosos é a Gestão, pela lista, pelo documento ou pelas vagas', () => {
    expect(produtoDe([MODULES.FALTOSOS])).toBe(PRODUTOS.GESTAO);
    expect(produtoDe({ modules: [MODULES.FALTOSOS, MODULES.INDICACAO_UNIVERSAL] })).toBe(PRODUTOS.GESTAO);
    expect(ehGestao({ modules: ['faltosos'] })).toBe(true);
  });

  it('sem o módulo é o Stronilead, mesmo com outro módulo ligado', () => {
    expect(produtoDe([])).toBe(PRODUTOS.STRONILEAD);
    expect(produtoDe({ modules: [MODULES.INDICACAO_UNIVERSAL] })).toBe(PRODUTOS.STRONILEAD);
    expect(ehGestao([])).toBe(false);
  });

  it('a falha nunca dá a Gestão: sem documento, sem lista ou fora do formato é Stronilead', () => {
    for (const ruim of [undefined, null, {}, { modules: 'faltosos' }, { modules: ['FALTOSOS'] }, 42]) {
      expect(produtoDe(ruim)).toBe(PRODUTOS.STRONILEAD);
    }
  });
});

describe('produtoDoHost', () => {
  it('reconhece os domínios de cada produto, com www, porta, caixa e ponto final', () => {
    expect(produtoDoHost('stronilead.com.br')).toBe(PRODUTOS.STRONILEAD);
    expect(produtoDoHost('www.stronilead.com.br')).toBe(PRODUTOS.STRONILEAD);
    expect(produtoDoHost('crmstronix.com.br')).toBe(PRODUTOS.STRONILEAD);
    expect(produtoDoHost('gestaostronix.com.br')).toBe(PRODUTOS.GESTAO);
    expect(produtoDoHost('WWW.GestaoStronix.com.br:443')).toBe(PRODUTOS.GESTAO);
    expect(produtoDoHost('gestaostronix.com.br.')).toBe(PRODUTOS.GESTAO);
  });

  it('preview da Vercel, localhost e endereço estranho não são de produto nenhum', () => {
    for (const h of ['crm-stronix.vercel.app', 'crm-stronix-git-x.vercel.app', 'localhost:5173', '127.0.0.1', 'stronixacademia.com.br', 'gestaostronix.com.br.evil.com', '', null, undefined]) {
      expect(produtoDoHost(h)).toBeNull();
    }
  });
});

describe('nome e endereço', () => {
  it('cada produto tem nome e endereço https sem barra no fim', () => {
    for (const p of Object.values(PRODUTOS)) {
      expect(NOME_DO_PRODUTO[p]).toBeTruthy();
      expect(ENDERECO_DO_PRODUTO[p]).toMatch(/^https:\/\/[a-z.]+[a-z]$/);
      expect(produtoDoHost(new URL(ENDERECO_DO_PRODUTO[p]).host)).toBe(p);
    }
    expect(NOME_DO_PRODUTO[PRODUTOS.GESTAO]).toBe('STRONIX Gestão');
  });

  it('produto desconhecido cai no endereço do Stronilead', () => {
    expect(enderecoDoProduto(PRODUTOS.GESTAO)).toBe('https://gestaostronix.com.br');
    expect(enderecoDoProduto('outro')).toBe('https://stronilead.com.br');
    expect(enderecoDoProduto(undefined)).toBe('https://stronilead.com.br');
  });
});

describe('produto.js só importa o modules.js', () => {
  // A api/ lê este arquivo: pacote ou módulo do navegador quebraria a função.
  it('não chega a pacote nem a outro arquivo', () => {
    const texto = readFileSync(fileURLToPath(new URL('../produto.js', import.meta.url)), 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
    const de = [...texto.matchAll(/\bfrom\s*['"]([^'"]+)['"]|\bimport\s*\(?\s*['"]([^'"]+)['"]/g)].map((m) => m[1] ?? m[2]);
    expect(de).toEqual(['./modules.js']);
  });
});

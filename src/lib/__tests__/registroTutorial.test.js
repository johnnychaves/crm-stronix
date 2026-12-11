// O tutorial em balões do Registro geral (pedido do Johnny em 11/12/2026):
// os passos de cada situação e a posição do balão.
import { describe, it, expect } from 'vitest';
import { passosDoRegistro, registroTutorialVisto, marcarTutorialVistoNaSessao } from '../registroTutorial.js';
import { posicaoDoBalao } from '../passeio.js';

describe('passosDoRegistro', () => {
  it('com registro e Exportar: início, busca, filtros, linha, cadeado e exportar', () => {
    expect(passosDoRegistro({ podeExportar: true }).map((p) => p.id)).toEqual(['inicio', 'busca', 'filtros', 'linha', 'cadeado', 'exportar']);
  });
  it('sem registro nenhum, só o início e o cadeado', () => {
    expect(passosDoRegistro({ temRegistro: false, podeExportar: true }).map((p) => p.id)).toEqual(['inicio', 'cadeado']);
  });
  it('sem linha na lista (filtros), sem a linha nem o Exportar', () => {
    expect(passosDoRegistro({ temLinha: false, podeExportar: true }).map((p) => p.id)).toEqual(['inicio', 'busca', 'filtros', 'cadeado']);
  });
  it('só o Gestão fala das parcelas', () => {
    expect(passosDoRegistro({ gestao: true })[0].texto).toContain('parcelas');
    expect(passosDoRegistro({ gestao: false })[0].texto).not.toContain('parcelas');
  });
});

describe('registroTutorialVisto', () => {
  it('lê a marca do cadastro e a da sessão', () => {
    expect(registroTutorialVisto({ id: 'a', introsDismissed: { 'registro-geral': true } })).toBe(true);
    expect(registroTutorialVisto({ id: 'b', introsDismissed: { rotinas: true } })).toBe(false);
    marcarTutorialVistoNaSessao({ id: 'b' });
    expect(registroTutorialVisto({ id: 'b' })).toBe(true);
  });
});

describe('posicaoDoBalao', () => {
  const janela = { width: 1000, height: 800 };
  const balao = { width: 300, height: 200 };
  it('sem alvo, no meio', () => {
    expect(posicaoDoBalao(null, balao, janela)).toEqual({ top: 300, left: 350, lado: 'meio' });
  });
  it('embaixo quando cabe, em cima quando não, preso na janela', () => {
    expect(posicaoDoBalao({ top: 100, left: 900, width: 80, height: 40 }, balao, janela)).toEqual({ top: 154, left: 686, lado: 'baixo' });
    expect(posicaoDoBalao({ top: 700, left: 100, width: 200, height: 40 }, balao, janela)).toMatchObject({ top: 486, lado: 'cima' });
  });
});

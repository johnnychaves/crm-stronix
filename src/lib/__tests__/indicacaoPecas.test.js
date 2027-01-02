// As duas peças do link universal de indicação: a forma de cada academia, onde cada
// coisa chega em cada passo e a mola que leva até lá.
import { describe, it, expect } from 'vitest';
import {
  ABERTURA_ATE, FORMAS, QUADRO, RECUO_ATE, MARE_DESDE, alvosDaCena, alvosDoEnvio, avancar, estadoInicial, formaDaAcademia,
} from '../indicacaoPecas.js';

const PASSOS = ['cpf', 'birth', 'hello', 'friend', 'convite', 'vencido', 'nota', 'resumo', 'sent'];

describe('a forma de cada academia', () => {
  it('a Stronix usa o próprio símbolo, pelo id, pelo apelido e em maiúsculas', () => {
    for (const slug of ['stronix-crm-app', 'stronix-academia', 'Stronix-Academia']) expect(formaDaAcademia(slug), slug).toBe('stronix');
  });

  it('as outras academias, e o endereço vazio ou estranho, usam a forma neutra', () => {
    for (const slug of ['academia-teste', '', undefined, 'constructor', '__proto__']) expect(formaDaAcademia(slug), String(slug)).toBe('neutra');
  });

  it('toda forma cabe no quadro e tem o ponto do nome dentro dela', () => {
    for (const f of Object.values(FORMAS)) {
      expect(f.topo + f.alto).toBeLessThanOrEqual(QUADRO.h);
      expect(f.letra.y).toBeGreaterThan(f.topo);
      expect(f.letra.y).toBeLessThan(f.topo + f.alto);
      expect(f.foto.y - f.foto.r).toBeGreaterThan(f.topo);
      expect(f.foto.y + f.foto.r).toBeLessThan(f.topo + f.alto);
    }
  });
});

describe('os alvos de cada passo', () => {
  it('todo passo define as mesmas chaves, para a mola nunca ficar sem destino', () => {
    const chaves = Object.keys(alvosDaCena('cpf')).sort();
    for (const p of PASSOS) expect(Object.keys(alvosDaCena(p)).sort(), p).toEqual(chaves);
  });

  it('o contorno se desenha com a data e a peça do amigo enche com os dados, sem fechar antes do envio', () => {
    expect(alvosDaCena('birth', { nascimento: 0.5 }).contorno).toBe(0.5);
    expect(alvosDaCena('friend', { pronto: 0 }).cheio).toBe(0);
    expect(alvosDaCena('friend', { pronto: 1 }).cheio).toBeLessThan(1);
  });

  it('o convite abre no nome de quem chamou e depois mostra o lugar do amigo', () => {
    expect(alvosDaCena('convite', { segundos: 0 })).toEqual(alvosDaCena('hello'));
    expect(alvosDaCena('convite', { segundos: ABERTURA_ATE, pronto: 0.5 })).toEqual(alvosDaCena('friend', { pronto: 0.5 }));
    expect(alvosDaCena('convite', { pronto: 1 })).toEqual(alvosDaCena('friend', { pronto: 1 }));
  });

  it('na pesquisa a segunda peça enche com a nota e chega mais perto, sem encostar antes do envio', () => {
    expect(alvosDaCena('nota', { pronto: 0 }).cheio).toBe(0);
    expect(alvosDaCena('nota', { pronto: 0.7 }).cheio).toBe(0.7);
    expect(alvosDaCena('nota', { pronto: 1 }).ax).toBeLessThan(alvosDaCena('nota', { pronto: 0 }).ax);
    expect(alvosDaCena('nota', { pronto: 1 }).ax).toBeGreaterThan(0);
  });

  it('no fim as peças se encostam, cheias, e a cor toma a tela', () => {
    expect(alvosDaCena('sent')).toMatchObject({ ax: 0, ay: 0, cheio: 1, mare: 1 });
    for (const p of PASSOS.slice(0, -1)) expect(alvosDaCena(p).mare, p).toBe(0);
  });
});

describe('o envio', () => {
  const fim = alvosDaCena('sent');
  it('recua, encaixa e só depois a cor toma a tela', () => {
    expect(alvosDoEnvio(fim, 0).ax).toBeGreaterThan(alvosDaCena('friend').ax);
    expect(alvosDoEnvio(fim, RECUO_ATE)).toMatchObject({ ax: 0, ay: 0, mare: 0 });
    expect(alvosDoEnvio(fim, MARE_DESDE)).toEqual(fim);
  });

  // 0,05 s é o pior quadro que o desenho aceita: um celular travando não pode estourar a mola.
  it.each([[1 / 120], [1 / 60], [0.05]])('com quadros de %f s, chega ao fim em 3 segundos sem estourar', (dt) => {
    const estado = estadoInicial(alvosDaCena('friend', { pronto: 1 }));
    for (let t = 0; t < 3; t += dt) {
      avancar(estado, alvosDoEnvio(fim, t), dt, { step: 'sent', segundos: t });
      for (const [k, m] of Object.entries(estado)) expect(Math.abs(m.x), k).toBeLessThan(2.5);
    }
    for (const [k, m] of Object.entries(estado)) expect(m.x, k).toBeCloseTo(fim[k], 1);
  });
});

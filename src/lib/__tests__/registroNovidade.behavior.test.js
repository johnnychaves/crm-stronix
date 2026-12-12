// @vitest-environment jsdom
// src/lib/__tests__/registroNovidade.behavior.test.js
// A novidade do Registro geral (Johnny, 11/12/2026: "o tutorial não avisa que
// foi criado essa função"): ao abrir a ficha, um balão no "Mais ações" conta
// que o Registro geral existe, uma vez por pessoa e só para quem pode vê-lo.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createElement as h, act } from 'react';
import { createRoot } from 'react-dom/client';
import {
  mostrarNovidadeDoRegistro, passosDaNovidade, marcarNovidadeVistaNaSessao, marcarTutorialVistoNaSessao,
  NOVIDADE_REGISTRO_ATE,
} from '../registroTutorial.js';

const dispensas = vi.hoisted(() => []);
vi.mock('../rotinasWrites.js', () => ({ dismissIntro: (args) => { dispensas.push(args); return Promise.resolve(); } }));

const { NovidadeDoRegistro } = await import('../../components/profile/registro/NovidadeDoRegistro.jsx');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
Element.prototype.scrollIntoView ??= function scrollIntoView() {};

describe('mostrarNovidadeDoRegistro', () => {
  const hoje = new Date('2026-12-11T15:00:00');
  it('só para quem pode ver o Registro geral', () => {
    expect(mostrarNovidadeDoRegistro({ id: 'n1' }, { pode: true, now: hoje })).toBe(true);
    expect(mostrarNovidadeDoRegistro({ id: 'n2' }, { pode: false, now: hoje })).toBe(false);
    expect(mostrarNovidadeDoRegistro(null, { pode: true, now: hoje })).toBe(false);
  });
  it('some depois de vista, de quem já viu o tutorial da gaveta e depois do prazo', () => {
    expect(mostrarNovidadeDoRegistro({ id: 'n3', introsDismissed: { 'novidade-registro-geral': true } }, { pode: true, now: hoje })).toBe(false);
    expect(mostrarNovidadeDoRegistro({ id: 'n4', introsDismissed: { 'registro-geral': true } }, { pode: true, now: hoje })).toBe(false);
    marcarNovidadeVistaNaSessao({ id: 'n5' });
    expect(mostrarNovidadeDoRegistro({ id: 'n5' }, { pode: true, now: hoje })).toBe(false);
    marcarTutorialVistoNaSessao({ id: 'n6' });
    expect(mostrarNovidadeDoRegistro({ id: 'n6' }, { pode: true, now: hoje })).toBe(false);
    const depois = new Date(`${NOVIDADE_REGISTRO_ATE}T12:00:00`);
    depois.setDate(depois.getDate() + 1);
    expect(mostrarNovidadeDoRegistro({ id: 'n7' }, { pode: true, now: depois })).toBe(false);
  });
  it('um passo só, no Mais ações; parcelas só no Gestão', () => {
    expect(passosDaNovidade().map((p) => p.alvos)).toEqual([['novidade-registro']]);
    expect(passosDaNovidade({ gestao: true })[0].texto).toContain('parcelas');
    expect(passosDaNovidade()[0].texto).not.toContain('parcelas');
  });
});

describe('NovidadeDoRegistro na ficha', () => {
  let root = null;
  beforeEach(() => { vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] }); vi.setSystemTime(new Date('2026-12-11T15:00:00')); dispensas.length = 0; });
  afterEach(() => { act(() => root?.unmount()); root = null; document.body.innerHTML = ''; vi.useRealTimers(); });

  async function montar(props) {
    const el = document.createElement('div');
    document.body.appendChild(el);
    const botao = document.createElement('button');
    botao.setAttribute('data-tutorial', 'novidade-registro');
    document.body.appendChild(botao);
    root = createRoot(el);
    await act(async () => { root.render(h(NovidadeDoRegistro, { db: {}, pode: true, botaoRef: { current: botao }, ...props })); });
    await act(async () => { vi.advanceTimersByTime(1200); });
    return botao;
  }

  it('aparece ao abrir a ficha e "Abrir o Registro geral" abre a gaveta e grava a marca', async () => {
    const onAbrirRegistro = vi.fn();
    await montar({ appUser: { id: 'u-a' }, onAbrirRegistro });
    expect(document.body.textContent).toContain('Novo: Registro geral');
    const abrir = [...document.querySelectorAll('button')].find((b) => b.textContent === 'Abrir o Registro geral');
    await act(async () => { abrir.click(); });
    expect(onAbrirRegistro).toHaveBeenCalledTimes(1);
    expect(dispensas).toEqual([{ db: {}, userId: 'u-a', introId: 'novidade-registro-geral' }]);
    expect(document.querySelector('[data-slot="passeio"]')).toBeNull();
  });

  it('"Entendi" fecha, grava a marca e devolve o foco ao botão; não volta na mesma sessão', async () => {
    const botao = await montar({ appUser: { id: 'u-b' } });
    const entendi = [...document.querySelectorAll('button')].find((b) => b.textContent === 'Entendi');
    await act(async () => { entendi.click(); });
    expect(document.activeElement).toBe(botao);
    expect(dispensas.map((d) => d.introId)).toEqual(['novidade-registro-geral']);
    act(() => root.unmount());
    document.body.innerHTML = '';
    await montar({ appUser: { id: 'u-b' } });
    expect(document.querySelector('[data-slot="passeio"]')).toBeNull();
  });

  it('não aparece para quem não pode ver o Registro geral', async () => {
    await montar({ appUser: { id: 'u-c' }, pode: false });
    expect(document.querySelector('[data-slot="passeio"]')).toBeNull();
  });
});

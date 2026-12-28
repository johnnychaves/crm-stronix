// @vitest-environment jsdom
// O campo com a máscara de reais guarda o cursor. O bug: corrigir um número no meio do
// "Valor final" jogava o cursor para o fim, o dígito seguinte entrava lá e o contrato saía
// com outro valor (2.882,70 virava 2.827,07 no lugar de 2.782,70).
import { describe, it, expect, afterEach } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { createElement as h, act, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { digitarReais } from '../digitarReais.js';
import { NumeroGrande, CampoNaLinha } from '../../views/ficha/CamposDaJanela.jsx';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let root = null;
function Campo({ inicial }) {
  const [valor, setValor] = useState(inicial);
  return h('input', { value: valor, onChange: (e) => setValor(digitarReais(e)) });
}
// Os dois campos de dinheiro das janelas da Gestão, que entregam o texto já com a máscara.
const daJanela = (Peca) => function CampoDaGestao({ inicial }) {
  const [valor, onMudar] = useState(inicial);
  return h(Peca, { nome: 'Valor', valor, onMudar });
};
async function montar(inicial, Peca = Campo) {
  const container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => { root.render(h(Peca, { inicial })); });
  return container.querySelector('input');
}
afterEach(async () => {
  await act(async () => { root?.unmount(); });
  root = null;
  document.body.innerHTML = '';
});

const setValor = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
// O que o navegador faz numa tecla: muda o texto na posição do cursor, anda com ele e avisa.
const editar = async (el, inicio, fim, texto, inputType) => {
  await act(async () => {
    setValor.call(el, el.value.slice(0, inicio) + texto + el.value.slice(fim));
    el.setSelectionRange(inicio + texto.length, inicio + texto.length);
    el.dispatchEvent(new InputEvent('input', { bubbles: true, inputType }));
  });
};
const tecla = async (el, t) => {
  const c = el.selectionStart;
  if (t === 'Backspace') return c > 0 && editar(el, c - 1, c, '', 'deleteContentBackward');
  if (t === 'Delete') return editar(el, c, c + 1, '', 'deleteContentForward');
  return editar(el, c, el.selectionEnd, t, 'insertText');
};
const teclas = async (el, lista) => { for (const t of lista) await tecla(el, t); };

describe('digitarReais', () => {
  it('trocar um número no meio não embaralha o valor', async () => {
    const el = await montar('2.882,70');
    el.setSelectionRange(3, 3); // logo depois do primeiro 8
    await teclas(el, ['Backspace', '7']);
    expect(el.value).toBe('2.782,70');
    await teclas(el, ['Backspace', '9']);
    expect(el.value).toBe('2.982,70');
  });

  it.each([['NumeroGrande', NumeroGrande], ['CampoNaLinha', CampoNaLinha]])('o %s das janelas da Gestão também guarda o cursor', async (_, Peca) => {
    const el = await montar('2.882,70', daJanela(Peca));
    el.setSelectionRange(3, 3);
    await teclas(el, ['Backspace', '7']);
    expect(el.value).toBe('2.782,70');
  });

  it('digitar do zero e apagar no fim continuam como antes', async () => {
    const el = await montar('');
    await teclas(el, [...'300150']);
    expect(el.value).toBe('3.001,50');
    expect(el.selectionStart).toBe(8);
    await teclas(el, ['Backspace', 'Backspace']);
    expect(el.value).toBe('30,01');
  });

  it('o Backspace depois do ponto e o Delete antes dele não travam', async () => {
    const el = await montar('2.882,70');
    el.setSelectionRange(2, 2);
    await teclas(el, ['Backspace', 'Backspace']);
    expect(el.value).toBe('882,70');
    const outro = await montar('2.882,70');
    outro.setSelectionRange(1, 1);
    await teclas(outro, ['Delete', 'Delete']);
    expect(outro.value).toBe('282,70');
  });

  it('nenhum campo da tela aplica a máscara de reais sem guardar o cursor', () => {
    const src = join(import.meta.dirname, '../..');
    const soltos = readdirSync(src, { recursive: true })
      .filter((f) => f.endsWith('.jsx'))
      .filter((f) => /maskReais\(\s*(e|ev|event)\.(target|currentTarget)\.value/.test(readFileSync(join(src, f), 'utf8')));
    expect(soltos).toEqual([]);
  });
});

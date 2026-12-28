// @vitest-environment jsdom
// A página pública do contrato para assinar: confere quem é antes de mostrar o texto,
// só assina com o "li e concordo" e o desenho, e manda ao servidor os mesmos campos.
import { act, createElement as h } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AssinarScreen } from '../../views/public/AssinarScreen.jsx';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const ID = 'Ab12Cd34Ef56Gh78Ij90Kl12';
const CAPA = { found: true, academia: 'Academia Teste', logoUrl: null, logoEscuroUrl: null, cor: null, papel: 'aluno', primeiroNome: 'Ana', situacao: 'aberto', codigo: 'CT-1' };
const DOC = { codigo: 'CT-1', versao: 2, nome: 'Ana Teste', papel: 'aluno', nomeDoAluno: 'Ana Teste', blocos: [{ t: 'p', c: [{ x: 'Cláusula única.' }] }], hash: 'abc', situacao: 'aberto', assinatura: null };
const PNG = 'data:image/png;base64,AAAA';
let root;
let respostas;
let pedidos;
beforeEach(() => {
  pedidos = [];
  respostas = { 'assinatura-info': [200, CAPA], 'assinatura-abrir': [200, { found: true, documento: DOC }] };
  globalThis.fetch = vi.fn(async (_u, { body }) => {
    const b = JSON.parse(body);
    pedidos.push(b);
    const [status, dados] = respostas[b.action];
    return { status, json: async () => dados };
  });
  const ctx = new Proxy({ getImageData: () => ({ data: new Uint8ClampedArray(4).fill(255) }) }, { get: (o, k) => o[k] ?? (() => {}), set: () => true });
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(ctx);
  vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue(PNG);
  vi.spyOn(HTMLCanvasElement.prototype, 'clientWidth', 'get').mockReturnValue(1);
  window.scrollTo = () => {};
});
afterEach(async () => {
  await act(async () => { root?.unmount(); });
  document.body.innerHTML = '';
  vi.restoreAllMocks();
});
const corpo = () => document.body.textContent;
const clicar = async (el) => { await act(async () => { el.click(); }); };
const botao = (t) => [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === t);
const digitar = async (el, v) => { await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })); }); };
async function abrir() {
  root = createRoot(document.body.appendChild(document.createElement('div')));
  await act(async () => { root.render(h(AssinarScreen, { slug: 'academia-teste', id: ID })); });
}
async function conferir() {
  const [cpf, nasc] = document.querySelectorAll('input');
  await digitar(cpf, '52998224725');
  await digitar(nasc, '14031994');
  await act(async () => { document.querySelector('form').requestSubmit(); });
}
const desenhar = async () => {
  const c = document.querySelector('canvas');
  for (const tipo of ['pointerdown', 'pointermove', 'pointerup']) await act(async () => { c.dispatchEvent(new MouseEvent(tipo, { bubbles: true, cancelable: true, clientX: 10, clientY: 10 })); });
};

describe('AssinarScreen', () => {
  it('só mostra o texto depois do CPF e da data, e só assina com o concordo e o desenho', async () => {
    await abrir();
    expect(corpo()).toContain('Olá, Ana.');
    expect(corpo()).not.toContain('Cláusula única.');
    await act(async () => { document.querySelector('form').requestSubmit(); });
    expect(document.querySelector('[role=alert]').textContent).toContain('Digite o CPF com os 11 números.');
    expect(pedidos).toHaveLength(1);
    await conferir();
    expect(pedidos[1]).toEqual({ action: 'assinatura-abrir', slug: 'academia-teste', id: ID, cpf: '529.982.247-25', nascimento: '14/03/1994' });
    expect(corpo()).toContain('Cláusula única.');

    await clicar(botao('Assinar o contrato'));
    expect(document.querySelector('[role=alert]').textContent).toContain('Marque que leu e concorda com o contrato.');
    await clicar(document.querySelector('input[type=checkbox]'));
    await clicar(botao('Assinar o contrato'));
    expect(document.querySelector('[role=alert]').textContent).toContain('Desenhe a sua assinatura no quadro.');
    expect(pedidos).toHaveLength(2);

    await desenhar();
    respostas['assinatura-assinar'] = [200, { documento: { ...DOC, situacao: 'assinado', assinatura: { nome: 'Ana Teste', cpfFinal: '***-25', em: '2026-12-28T13:00:00.000Z', desenho: PNG } } }];
    await clicar(botao('Assinar o contrato'));
    expect(pedidos[2]).toEqual({ action: 'assinatura-assinar', slug: 'academia-teste', id: ID, cpf: '529.982.247-25', nascimento: '14/03/1994', desenho: PNG, concordo: true, hash: 'abc' });
    expect(corpo()).toContain('Pronto, contrato assinado.');
    expect(corpo()).toContain('MP 2.200-2/2001');
    expect(corpo()).toContain('Cláusula única.');
    expect(botao('Salvar em PDF')).toBeTruthy();
  });

  it('o vencido, o assinado e o link trocado dizem isso', async () => {
    respostas['assinatura-info'] = [200, { ...CAPA, situacao: 'vencido' }];
    await abrir();
    expect(corpo()).toContain('O link passou do prazo.');
    expect(document.querySelector('form')).toBeNull();
    await act(async () => { root.unmount(); });
    respostas['assinatura-info'] = [200, { ...CAPA, situacao: 'assinado' }];
    await abrir();
    expect(corpo()).toContain('Este contrato já foi assinado.');
    await act(async () => { root.unmount(); });
    respostas['assinatura-info'] = [200, { found: false }];
    await abrir();
    expect(corpo()).toContain('Não encontramos este contrato.');
  });
});

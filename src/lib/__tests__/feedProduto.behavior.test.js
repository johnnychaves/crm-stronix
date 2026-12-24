// @vitest-environment jsdom
// A gaveta do Feed com o Produto, em jsdom: os campos, a prévia, o WhatsApp dos
// pedidos pedido antes de publicar, a troca de tipo sem perder o que se
// escreveu e a edição.
import { describe, it, expect, vi, afterEach, beforeAll } from 'vitest';
import { createElement as h, act } from 'react';
import { createRoot } from 'react-dom/client';
import { ToastContext } from '../../contexts/ToastContext.jsx';

vi.mock('../firebase.js', () => ({ appId: 'acad', db: {}, storage: {} }));
vi.mock('../feed/feedWrites.js', () => ({
  criarPostagem: vi.fn(async () => 'p1'),
  salvarPostagem: vi.fn(async () => {}),
  apagarPostagem: vi.fn(async () => {}),
  gravarWhatsappDosPedidos: vi.fn(async () => {}),
}));
const { criarPostagem, salvarPostagem, gravarWhatsappDosPedidos } = await import('../feed/feedWrites.js');
const { PostagemGaveta } = await import('../../views/feed/PostagemGaveta.jsx');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };
beforeAll(() => { URL.createObjectURL = () => 'blob:foto'; URL.revokeObjectURL = () => {}; });

const AGORA = Date.parse('2026-12-24T17:00:00Z');
const toast = { success: vi.fn(), error: vi.fn(), info: vi.fn(), show: vi.fn(), warning: vi.fn(), dismiss: vi.fn() };
const onClose = vi.fn();
const COM = { whatsapp: '51999990000', estado: 'pronto' };
const SEM = { whatsapp: null, estado: 'pronto' };

let root = null;
async function montar(props = {}) {
  const el = document.createElement('div');
  document.body.appendChild(el);
  root = createRoot(el);
  await act(async () => {
    root.render(h(ToastContext.Provider, { value: toast }, h(PostagemGaveta, {
      open: true, onClose, db: {}, appUser: { id: 'g1', name: 'Gestor' }, modalities: [], alunos: new Map(), academia: 'STRONIX Academia', agora: AGORA, pedidos: COM, ...props,
    })));
  });
}
afterEach(async () => {
  await act(async () => { root?.unmount(); });
  root = null;
  document.body.innerHTML = '';
  vi.clearAllMocks();
});

const texto = () => document.body.textContent.replace(/\s/g, ' ');
const botao = (t) => [...document.body.querySelectorAll('button')].find((b) => b.textContent.trim().startsWith(t)) || null;
const campo = (id) => document.getElementById(id);
const clicar = async (el) => { await act(async () => { el.click(); }); };
const digitar = async (el, valor) => {
  const set = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value').set;
  await act(async () => { set.call(el, valor); el.dispatchEvent(new Event('input', { bubbles: true })); });
};
const porFoto = async () => {
  const input = document.body.querySelector('input[type="file"]');
  Object.defineProperty(input, 'files', { configurable: true, value: [new File(['x'], 'c.jpg', { type: 'image/jpeg' })] });
  await act(async () => { input.dispatchEvent(new Event('change', { bubbles: true })); });
};

describe('gaveta do Feed com o Produto', () => {
  it('publica o produto pelo WhatsApp já gravado, com a prévia do cartão', async () => {
    await montar();
    expect(campo('feed-produto-nome')).toBeNull();
    await clicar(botao('Produto'));
    expect(texto()).toContain('Consulte o valor');
    await porFoto();
    await digitar(campo('feed-produto-nome'), 'Camiseta STRONIX');
    await digitar(campo('feed-produto-preco'), '89,90');
    expect(texto()).toContain('R$ 89,90');
    expect(texto()).toContain('Os pedidos chegam em');
    await clicar(botao('Publicar agora'));
    expect(gravarWhatsappDosPedidos).not.toHaveBeenCalled();
    expect(criarPostagem).toHaveBeenCalledTimes(1);
    expect(criarPostagem.mock.calls[0][0].rascunho).toMatchObject({ midia: 'produto', produto: { nome: 'Camiseta STRONIX', preco: '89,90', botao: 'whatsapp' } });
    expect(onClose).toHaveBeenCalled();
  });

  it('sem número gravado, pede antes de publicar e grava o número primeiro', async () => {
    await montar({ pedidos: SEM });
    await clicar(botao('Produto'));
    await porFoto();
    await digitar(campo('feed-produto-nome'), 'Whey');
    await clicar(botao('Publicar agora'));
    expect(criarPostagem).not.toHaveBeenCalled();
    expect(texto()).toContain('Diga qual WhatsApp recebe os pedidos.');
    await digitar(campo('feed-produto-zap'), '51999990000');
    await clicar(botao('Publicar agora'));
    expect(gravarWhatsappDosPedidos).toHaveBeenCalledWith(expect.objectContaining({ whatsapp: '51999990000' }));
    expect(criarPostagem).toHaveBeenCalledTimes(1);
    expect(gravarWhatsappDosPedidos.mock.invocationCallOrder[0]).toBeLessThan(criarPostagem.mock.invocationCallOrder[0]);
  });

  it('o botão Comprar pede um link https e não pede o WhatsApp', async () => {
    await montar({ pedidos: SEM });
    await clicar(botao('Produto'));
    await porFoto();
    await digitar(campo('feed-produto-nome'), 'Whey');
    await clicar(botao('Comprar'));
    expect(campo('feed-produto-zap')).toBeNull();
    await digitar(campo('feed-produto-link'), 'http://loja.com.br');
    await clicar(botao('Publicar agora'));
    expect(criarPostagem).not.toHaveBeenCalled();
    await digitar(campo('feed-produto-link'), 'https://loja.com.br/whey');
    await clicar(botao('Publicar agora'));
    expect(criarPostagem).toHaveBeenCalledTimes(1);
    expect(gravarWhatsappDosPedidos).not.toHaveBeenCalled();
  });

  it('trocar de Produto para outro tipo e voltar não perde o que se escreveu', async () => {
    await montar();
    await clicar(botao('Produto'));
    await porFoto();
    await digitar(campo('feed-produto-nome'), 'Camiseta');
    await clicar(botao('Só texto'));
    expect(campo('feed-produto-nome')).toBeNull();
    await clicar(botao('Produto'));
    expect(campo('feed-produto-nome').value).toBe('Camiseta');
    expect(document.body.querySelector('img[alt="Foto 1"]')).toBeTruthy();
  });

  it('editar abre com o produto gravado e salva a mudança', async () => {
    const postagem = {
      id: 'p1', texto: '', midia: { tipo: 'fotos', fotos: [{ url: 'https://x/1.jpg', path: 'p/1.jpg' }], video: null },
      produto: { nome: 'Camiseta', precoCentavos: 8990, botao: 'link', link: 'https://loja.com.br/c' },
      modalidades: [], comentarios: true, publicarEm: new Date(AGORA - 3600000),
    };
    await montar({ postagem });
    expect(campo('feed-produto-nome').value).toBe('Camiseta');
    expect(campo('feed-produto-preco').value).toBe('89,90');
    expect(campo('feed-produto-link').value).toBe('https://loja.com.br/c');
    await digitar(campo('feed-produto-preco'), '');
    await clicar(botao('Salvar'));
    expect(salvarPostagem.mock.calls[0][0].rascunho.produto).toMatchObject({ nome: 'Camiseta', preco: '', botao: 'link' });
  });
});

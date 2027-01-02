// O Produto do Feed (pedido do Johnny, 24/12/2026): preço, link e WhatsApp, o
// rascunho da gaveta, a ida e volta da edição, a troca de tipo e o que vai
// para o app do aluno.
import { describe, expect, it } from 'vitest';
import {
  lerLinkDoProduto, lerPrecoDoProduto, lerWhatsappDosPedidos, mensagemDoPedido, precoTexto, produtoDe, produtoParaOApp, PRODUTO_LINK_MAX, PRODUTO_NOME_MAX,
} from '../feed/produto.js';
import { camposParaGravar, problemaDaPostagem, rascunhoDaPostagem, rascunhoVazio } from '../feed/postagens.js';

const AGORA = Date.parse('2026-12-24T17:00:00Z');
const FOTO = { url: 'https://x/1.jpg', path: 'tenants/acad/feed/p/1.jpg', largura: 1200, altura: 1500 };
const rascunho = (produto = {}, extra = {}) => ({
  ...rascunhoVazio(), midia: 'produto', fotos: [FOTO], produto: { nome: 'Camiseta STRONIX', preco: '89,90', botao: 'whatsapp', link: '', ...produto }, ...extra,
});
const ZAP = { whatsapp: '51999990000' };
const falta = (r, opts = ZAP) => problemaDaPostagem(r, AGORA, opts)?.campo ?? null;

describe('o que se digita', () => {
  it('o preço vira centavos inteiros; vazio é sem preço; o que não é preço não passa', () => {
    expect(lerPrecoDoProduto('89,90')).toBe(8990);
    expect(lerPrecoDoProduto('R$ 1.299,00')).toBe(129900);
    expect(lerPrecoDoProduto('19,99')).toBe(1999);
    expect(lerPrecoDoProduto('45')).toBe(4500);
    expect(lerPrecoDoProduto('  ')).toBeNull();
    for (const t of ['0', '0,00', '-10', 'dez reais', '10 a 20', '1e5', '1000000,01']) expect(lerPrecoDoProduto(t), t).toBeUndefined();
    expect(precoTexto(8990).replace(/\s/g, ' ')).toBe('R$ 89,90');
    expect(precoTexto(null)).toBe('Consulte o valor');
  });

  it('o link é só https, inteiro e sem senha dentro', () => {
    expect(lerLinkDoProduto(' https://loja.com.br/camiseta?cor=preta ')).toBe('https://loja.com.br/camiseta?cor=preta');
    for (const t of ['', 'loja.com.br', 'http://loja.com.br', 'javascript:alert(1)', 'https://eu:senha@loja.com.br', 'https://loja', 'https://loja com.br', `https://loja.com.br/${'a'.repeat(PRODUTO_LINK_MAX)}`]) {
      expect(lerLinkDoProduto(t), t).toBeNull();
    }
  });

  it('o WhatsApp é DDD e número, com ou sem o 55', () => {
    expect(lerWhatsappDosPedidos('(51) 9 9999-0000')).toBe('51999990000');
    expect(lerWhatsappDosPedidos('+55 51 99999-0000')).toBe('51999990000');
    expect(lerWhatsappDosPedidos('(55) 9 9999-0000')).toBe('55999990000');
    expect(lerWhatsappDosPedidos('(51) 3333-0000')).toBe('5133330000');
    for (const t of ['', '99999-0000', '051999990000', '5199999000012']) expect(lerWhatsappDosPedidos(t), t).toBeNull();
  });
});

describe('o rascunho do produto', () => {
  it('pede foto, nome, preço que feche, link e o WhatsApp dos pedidos', () => {
    expect(falta(rascunho())).toBeNull();
    expect(falta(rascunho({}, { fotos: [] }))).toBe('fotos');
    expect(falta(rascunho({}, { fotos: Array(11).fill(FOTO) }))).toBe('fotos');
    expect(falta(rascunho({ nome: '   ' }))).toBe('nome');
    expect(falta(rascunho({ nome: 'x'.repeat(PRODUTO_NOME_MAX) }))).toBeNull();
    expect(falta(rascunho({ nome: 'x'.repeat(PRODUTO_NOME_MAX + 1) }))).toBe('nome');
    expect(falta(rascunho({ preco: 'barato' }))).toBe('preco');
    expect(falta(rascunho({ preco: '' }))).toBeNull();
    expect(falta(rascunho({ botao: 'link', link: '' }))).toBe('link');
    expect(falta(rascunho({ botao: 'link', link: 'http://loja.com.br' }))).toBe('link');
    expect(falta(rascunho({ botao: 'outro' }))).toBe('botao');
    expect(falta(rascunho(), { whatsapp: null })).toBe('whatsapp');
  });

  it('o botão Comprar não precisa do WhatsApp, e a postagem comum também não', () => {
    expect(falta(rascunho({ botao: 'link', link: 'https://loja.com.br/x' }), { whatsapp: null })).toBeNull();
    expect(falta({ ...rascunhoVazio(), texto: 'oi' }, { whatsapp: null })).toBeNull();
  });

  it('grava as fotos em midia e o resto em produto, e a edição volta igual', () => {
    const r = rascunho({ nome: '  Camiseta   STRONIX ' }, { texto: 'P, M e G' });
    const d = camposParaGravar(r, [FOTO]);
    expect(d).toMatchObject({
      texto: 'P, M e G',
      midia: { tipo: 'fotos', fotos: [FOTO], video: null },
      produto: { nome: 'Camiseta STRONIX', precoCentavos: 8990, botao: 'whatsapp', link: null },
    });
    const volta = rascunhoDaPostagem({ ...d, publicarEm: new Date(AGORA - 1000) }, AGORA);
    expect(volta).toMatchObject({ midia: 'produto', fotos: [FOTO], texto: 'P, M e G', produto: { nome: 'Camiseta STRONIX', preco: '89,90', botao: 'whatsapp', link: '' } });
    expect(camposParaGravar(volta, volta.fotos)).toEqual(d);

    const comLink = camposParaGravar(rascunho({ preco: '', botao: 'link', link: 'https://loja.com.br/x' }), [FOTO]);
    expect(comLink.produto).toEqual({ nome: 'Camiseta STRONIX', precoCentavos: null, botao: 'link', link: 'https://loja.com.br/x' });
    expect(camposParaGravar(rascunhoDaPostagem(comLink, AGORA), [FOTO])).toEqual(comLink);
  });

  it('trocar de Produto para outro tipo grava null, e voltar traz o que estava escrito', () => {
    const r = rascunho();
    const fotos = { ...r, midia: 'fotos' };
    expect(camposParaGravar(fotos, [FOTO])).toMatchObject({ produto: null, midia: { tipo: 'fotos', fotos: [FOTO] } });
    expect(camposParaGravar({ ...r, midia: 'nenhuma', texto: 'oi' })).toMatchObject({ produto: null, midia: { tipo: 'nenhuma', fotos: [] } });
    const video = camposParaGravar({ ...r, midia: 'video', videoLink: 'https://youtu.be/Xk3b9QmVb2E' });
    expect(video).toMatchObject({ produto: null, midia: { tipo: 'video', fotos: [] } });
    expect(camposParaGravar({ ...fotos, midia: 'produto' }, [FOTO])).toEqual(camposParaGravar(r, [FOTO]));
  });

  it('a postagem antiga, sem o campo, é comum', () => {
    const antiga = { texto: 'x', midia: { tipo: 'fotos', fotos: [FOTO], video: null }, publicarEm: new Date(AGORA - 1000) };
    expect(produtoDe(antiga)).toBeNull();
    expect(rascunhoDaPostagem(antiga, AGORA)).toMatchObject({ midia: 'fotos', produto: { nome: '', preco: '', botao: 'whatsapp', link: '' } });
  });
});

describe('o que vai para o app', () => {
  const p = (produto) => ({ produto: { nome: 'Camiseta STRONIX', precoCentavos: 8990, botao: 'whatsapp', link: null, ...produto } });

  it('o pedido escrito, com e sem preço', () => {
    expect(mensagemDoPedido(produtoDe(p())).replace(/\s/g, ' ')).toBe('Oi! Vi no app e quero: Camiseta STRONIX, R$ 89,90.');
    expect(mensagemDoPedido(produtoDe(p({ precoCentavos: null })))).toBe('Oi! Vi no app e quero: Camiseta STRONIX.');
  });

  it('o WhatsApp vai pronto para abrir, com o 55', () => {
    const r = produtoParaOApp(p({ nome: 'Whey 100% & creatina' }), '51999990000');
    expect(Object.keys(r).sort()).toEqual(['botao', 'nome', 'precoCentavos', 'url']);
    const u = new URL(r.url);
    expect(u.origin + u.pathname).toBe('https://wa.me/5551999990000');
    expect(u.searchParams.get('text').replace(/\s/g, ' ')).toBe('Oi! Vi no app e quero: Whey 100% & creatina, R$ 89,90.');
  });

  it('sem número, com link estragado ou postagem comum, vai null', () => {
    expect(produtoParaOApp(p(), null)).toBeNull();
    expect(produtoParaOApp(p({ botao: 'link', link: 'javascript:alert(1)' }), '51999990000')).toBeNull();
    expect(produtoParaOApp({ produto: null }, '51999990000')).toBeNull();
    expect(produtoParaOApp(p({ botao: 'link', link: 'https://loja.com.br/x', precoCentavos: 10.5 }), null))
      .toEqual({ nome: 'Camiseta STRONIX', precoCentavos: null, botao: 'link', url: 'https://loja.com.br/x' });
  });
});

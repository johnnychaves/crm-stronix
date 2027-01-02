// A postagem de Produto do Feed (pedido do Johnny, 24/12/2026): a academia
// mostra a foto, o nome e o preço, e o aluno pede pelo WhatsApp da academia ou
// abre um link de compra. É só divulgação: não gera parcela, venda nem estoque.
// Puro: só importa ../format.js, que também é puro, porque a api/ (ponte do app
// do aluno) lê as mesmas regras.
import { fmtBRL, parseValorBRL, valorToInput } from '../format.js';

export const PRODUTO_NOME_MAX = 80;
export const PRODUTO_LINK_MAX = 500;
// R$ 1.000.000,00. Passou disso, é erro de digitação.
export const PRODUTO_PRECO_MAX = 100_000_000;
// O valor gravado nunca muda: o app do aluno lê estes dois.
export const BOTOES_DO_PRODUTO = Object.freeze([
  { id: 'whatsapp', rotulo: 'Quero este', dica: 'Abre o WhatsApp da academia com o pedido escrito.' },
  { id: 'link', rotulo: 'Comprar', dica: 'Abre um link de compra da academia.' },
]);
export const SEM_PRECO = 'Consulte o valor';

export const produtoVazio = () => ({ nome: '', preco: '', botao: 'whatsapp', link: '' });

const umaLinha = (v) => String(v ?? '').replace(/\s+/g, ' ').trim();
const botaoDe = (id) => BOTOES_DO_PRODUTO.find((b) => b.id === id) ?? null;
export const rotuloDoBotao = (id) => (botaoDe(id) ?? BOTOES_DO_PRODUTO[0]).rotulo;

const precoValido = (c) => Number.isInteger(c) && c > 0 && c <= PRODUTO_PRECO_MAX;

// O preço digitado, em centavos. Vazio é null (sem preço), e o que não é um
// preço é undefined.
export function lerPrecoDoProduto(texto) {
  const s = String(texto ?? '').trim();
  if (!s) return null;
  if (!/^(R\$)?\s*[\d.,]+$/i.test(s)) return undefined;
  const v = parseValorBRL(s);
  if (v == null) return undefined;
  const centavos = Math.round(v * 100);
  if (Math.abs(v * 100 - centavos) > 1e-6 || !precoValido(centavos)) return undefined;
  return centavos;
}

// "R$ 89,90" ou "Consulte o valor".
export const precoTexto = (centavos) => (precoValido(centavos) ? fmtBRL(centavos / 100) : SEM_PRECO);

// O link de compra limpo, ou null. Só https, sem usuário e senha no endereço.
export function lerLinkDoProduto(texto) {
  const s = String(texto ?? '').trim();
  if (!/^https:\/\/\S+$/i.test(s)) return null;
  let u;
  try {
    u = new URL(s);
  } catch {
    return null;
  }
  if (u.protocol !== 'https:' || u.username || u.password || !/[^.]\.[^.]/.test(u.hostname)) return null;
  return u.href.length <= PRODUTO_LINK_MAX ? u.href : null;
}

// O WhatsApp que recebe os pedidos: DDD e número, só dígitos (10 ou 11), ou
// null. O 55 da frente sai, e o DDD nunca começa em zero.
export function lerWhatsappDosPedidos(texto) {
  let d = String(texto ?? '').replace(/\D/g, '');
  if (d.length > 11 && d.startsWith('55')) d = d.slice(2);
  return /^[1-9][1-9]\d{8,9}$/.test(d) ? d : null;
}

// O que falta no produto do rascunho, ou null. { campo, texto }.
export function problemaDoProduto(produto) {
  const nome = umaLinha(produto?.nome);
  if (!nome) return { campo: 'nome', texto: 'Escreva o nome do produto.' };
  if (nome.length > PRODUTO_NOME_MAX) return { campo: 'nome', texto: `O nome passa de ${PRODUTO_NOME_MAX} letras.` };
  if (lerPrecoDoProduto(produto?.preco) === undefined) return { campo: 'preco', texto: 'Confira o preço, como 89,90. Sem preço, deixe o campo vazio.' };
  if (!botaoDe(produto?.botao)) return { campo: 'botao', texto: 'Escolha o que o botão faz.' };
  if (produto.botao === 'link') {
    if (!String(produto.link ?? '').trim()) return { campo: 'link', texto: 'Cole o link de compra.' };
    if (!lerLinkDoProduto(produto.link)) return { campo: 'link', texto: 'O link de compra precisa ser completo e começar com https://.' };
  }
  return null;
}

// O produto como se grava. No WhatsApp o link vai null: o número mora na
// configuração do Feed, e trocar o número vale para as postagens de antes.
export const produtoParaGravar = (produto) => ({
  nome: umaLinha(produto.nome),
  precoCentavos: lerPrecoDoProduto(produto.preco) ?? null,
  botao: produto.botao,
  link: produto.botao === 'link' ? lerLinkDoProduto(produto.link) : null,
});

// O produto de uma postagem gravada, conferido, ou null na postagem comum. O
// preço estragado vira "sem preço".
export function produtoDe(postagem) {
  const p = postagem?.produto;
  const nome = p && typeof p === 'object' ? umaLinha(p.nome) : '';
  if (!nome) return null;
  const botao = botaoDe(p.botao)?.id ?? 'whatsapp';
  return {
    nome,
    precoCentavos: precoValido(p.precoCentavos) ? p.precoCentavos : null,
    botao,
    link: botao === 'link' ? lerLinkDoProduto(p.link) : null,
  };
}

// De volta para os campos da gaveta.
export const rascunhoDoProduto = (postagem) => {
  const p = produtoDe(postagem);
  if (!p) return produtoVazio();
  return { nome: p.nome, preco: p.precoCentavos ? valorToInput(p.precoCentavos / 100) : '', botao: p.botao, link: p.link ?? '' };
};

// "Oi! Vi no app e quero: Camiseta STRONIX, R$ 89,90."
export const mensagemDoPedido = ({ nome, precoCentavos }) => (
  `Oi! Vi no app e quero: ${nome}${precoValido(precoCentavos) ? `, ${precoTexto(precoCentavos)}` : ''}.`
);

// O produto que vai ao app do aluno, com o endereço pronto para abrir, ou null.
// Sem número gravado ou com o link estragado não há o que o botão abra: vai
// null, e o app mostra as fotos e o texto como numa postagem comum.
export function produtoParaOApp(postagem, whatsapp) {
  const p = produtoDe(postagem);
  if (!p) return null;
  let url = p.link;
  if (p.botao === 'whatsapp') {
    const numero = lerWhatsappDosPedidos(whatsapp);
    try {
      url = numero && `https://wa.me/55${numero}?text=${encodeURIComponent(mensagemDoPedido(p))}`;
    } catch {
      url = null; // nome com um símbolo quebrado ao meio
    }
  }
  return url ? { nome: p.nome, precoCentavos: p.precoCentavos, botao: p.botao, url } : null;
}

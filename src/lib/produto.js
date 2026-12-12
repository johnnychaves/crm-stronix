// Produto de cada academia: Stronilead (só o CRM) ou STRONIX Gestão.
// Plano da divisão (Johnny, 10/12/2026): https://claude.ai/artifact/1LgyLPWsJGMCXkFoqRwRih
//
// Hoje os dois moram no mesmo código e no mesmo Firebase. Quem decide o
// produto é o módulo `faltosos` ("Stronix 2.0"): com ele, Gestão; sem ele,
// Stronilead. Uma academia é uma ou outra, nunca as duas: a Gestão já tem o
// CRM inteiro dentro.
//
// Este arquivo é a conta única do produto e do endereço de cada um. Ele ainda
// não muda nada na tela: as etapas seguintes da divisão (endereço próprio,
// links e nome na tela) perguntam aqui.
//
// Puro e só com o modules.js, porque a api/ também o lê
// (produtoImports.test.js).

import { hasModule, MODULES } from './modules.js';

export const PRODUTOS = Object.freeze({
  STRONILEAD: 'stronilead',
  GESTAO: 'gestao',
});

// Nome do produto para gente ler.
export const NOME_DO_PRODUTO = Object.freeze({
  [PRODUTOS.STRONILEAD]: 'STRONILEAD',
  [PRODUTOS.GESTAO]: 'STRONIX Gestão',
});

// Endereço principal de cada produto (decisão do Johnny, 11/12/2026:
// gestaostronix.com.br). Sem barra no fim.
export const ENDERECO_DO_PRODUTO = Object.freeze({
  [PRODUTOS.STRONILEAD]: 'https://stronilead.com.br',
  [PRODUTOS.GESTAO]: 'https://gestaostronix.com.br',
});

// Os domínios que respondem por cada produto. crmstronix.com.br é o endereço
// antigo do Stronilead, que só redireciona. Preview da Vercel e localhost não
// são de produto nenhum (null): ali vale o da academia.
const HOSTS = Object.freeze({
  'stronilead.com.br': PRODUTOS.STRONILEAD,
  'www.stronilead.com.br': PRODUTOS.STRONILEAD,
  'crmstronix.com.br': PRODUTOS.STRONILEAD,
  'www.crmstronix.com.br': PRODUTOS.STRONILEAD,
  'gestaostronix.com.br': PRODUTOS.GESTAO,
  'www.gestaostronix.com.br': PRODUTOS.GESTAO,
});

// O produto da academia. Aceita o que o hasModule aceita: o documento
// tenants/{id}, a lista de módulos (appUser.tenantModules) ou as vagas do
// getSeatUsage. Sem documento ou com a lista fora do formato, Stronilead: é o
// produto de quem não tem nada ligado, e a falha nunca dá a Gestão a ninguém.
export function produtoDe(tenantOrModules) {
  return hasModule(tenantOrModules, MODULES.FALTOSOS) ? PRODUTOS.GESTAO : PRODUTOS.STRONILEAD;
}

export function ehGestao(tenantOrModules) {
  return produtoDe(tenantOrModules) === PRODUTOS.GESTAO;
}

// A academia fica fora da cobrança? Por enquanto, toda a Gestão (Johnny,
// 11/12/2026: "O gestão stronix não irei cobrar. Ainda."): sem teste grátis,
// sem assinatura no Asaas, sem mensalidade atrasada e sem limite de vagas.
// Quando ele decidir cobrar, a mudança começa aqui.
export function semCobranca(tenantOrModules) {
  return ehGestao(tenantOrModules);
}

// O produto de um endereço (o host, com ou sem porta, em qualquer caixa).
// null quando o endereço não é de produto nenhum.
export function produtoDoHost(host) {
  if (typeof host !== 'string') return null;
  const limpo = host.trim().toLowerCase().replace(/:\d+$/, '').replace(/\.$/, '');
  return HOSTS[limpo] || null;
}

// O endereço do produto; produto desconhecido cai no Stronilead.
export function enderecoDoProduto(produto) {
  return ENDERECO_DO_PRODUTO[produto] || ENDERECO_DO_PRODUTO[PRODUTOS.STRONILEAD];
}

// O endereço do produto da academia (o documento ou a lista de módulos, como
// no produtoDe). É o endereço fixo dos links que saem para fora e precisam
// valer em qualquer lugar: o do Stronizap, o da TV, o link universal de
// indicação, o comprovante e o resumo diário.
export function enderecoDoProdutoDe(tenantOrModules) {
  return enderecoDoProduto(produtoDe(tenantOrModules));
}

// A origem dos links que a pessoa copia na tela (indicação do cliente, NPS,
// convite da equipe). Em produção, o endereço do produto da academia, mesmo
// quando a pessoa entrou pelo domínio do outro produto. Fora dos domínios dos
// produtos (preview da Vercel, localhost), a origem aberta, para o teste não
// mandar ninguém para a produção.
export function origemDosLinks(tenantOrModules, origemAtual) {
  let host = null;
  try { host = new URL(origemAtual).host; } catch { host = null; }
  if (host && !produtoDoHost(host)) return origemAtual;
  return enderecoDoProdutoDe(tenantOrModules);
}

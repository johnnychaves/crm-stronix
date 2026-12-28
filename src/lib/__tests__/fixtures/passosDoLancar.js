// A janela Lançar contrato anda em passos (plano, dados do aluno, valor e pagamento): estes atalhos
// vão ao passo certo pelos mesmos botões que a pessoa usa.
import { act } from 'react';

const NOMES = { plano: 'Plano', dados: 'Dados do aluno', valor: 'Valor', pagamento: 'Pagamento' };
const ORDEM = Object.keys(NOMES);
const setValor = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
const todos = (sel, raiz = document.body) => [...raiz.querySelectorAll(sel)];

export const texto = (el) => el.textContent.replace(/\s/g, ' ');
export const clicar = async (el) => { await act(async () => { el.click(); }); };
export const digitar = async (el, valor) => {
  await act(async () => { setValor.call(el, valor); el.dispatchEvent(new Event('input', { bubbles: true })); });
};
export const tecla = async (el, key) => { await act(async () => { el.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })); }); };

export const passo = () => document.body.querySelector('[data-passo]');
export const passoAtual = () => passo()?.dataset.passo ?? null;
export const botao = (nome) => todos('button').find((b) => (b.getAttribute('aria-label') || b.textContent).trim() === nome) || null;
// Os botões do rodapé seguem no Tab quando travados: quem diz é o aria-disabled.
export const ligado = (b) => !b.disabled && b.getAttribute('aria-disabled') !== 'true';
export const chave = (nome) => todos('[role="switch"]').find((s) => s.labels[0]?.textContent.startsWith(nome)) || null;
export const grupo = (nome) => document.body.querySelector(`[role="group"][aria-label="${nome}"]`);
export const opcao = (nomeDoGrupo, nome) => todos('button', grupo(nomeDoGrupo)).find((b) => b.textContent.trim() === nome) || null;
export const status = () => todos('p[role="status"]').find((p) => p.closest('footer')).textContent;
export const avisoDeErro = () => document.body.querySelector('[role="alert"]');
export const total = () => texto(document.body.querySelector('[data-slot="resumo-total"] .sr-only'));
export const resumo = () => texto(document.body.querySelector('[data-slot="resumo"]'));

export async function irAte(nome) {
  if (ORDEM.indexOf(passoAtual()) > ORDEM.indexOf(nome)) {
    await clicar(todos('nav[aria-label="Passos"] button').find((b) => b.getAttribute('aria-label').includes(`: ${NOMES[nome]}`)));
  }
  for (let i = 0; i < 4 && passoAtual() !== nome; i += 1) await clicar(botao('Continuar'));
}

// ---- plano
export const busca = () => document.body.querySelector('input[aria-label="Buscar plano"]');
export const planos = () => todos('button[aria-pressed]', passo()).filter((b) => b.textContent.includes('por mês'));
export const nomeDoPlano = (b) => b.querySelector('span span').textContent;
export const nomesDosPlanos = () => planos().map(nomeDoPlano);
export async function escolherPlano(nome) {
  await irAte('plano');
  await digitar(busca(), nome);
  await clicar(planos().find((b) => nomeDoPlano(b) === nome));
}
export const campoAdicional = (nome = 'Musculação') => document.body.querySelector(`input[aria-label="Valor por mês, ${nome}"]`);

// ---- valor
export const inicios = () => todos('[data-slot="inicio"] button[aria-pressed]');
export const inicio = (nome) => inicios().find((b) => b.textContent.startsWith(nome)) || null;
export const dataDeInicio = () => document.body.querySelector('input[aria-label="Data de início"]');
export const avisoDaVigencia = () => document.body.querySelector('[data-slot="vigencia-aviso"]');
export const tipos = () => (grupo('Tipo de desconto') ? todos('button', grupo('Tipo de desconto')) : []);
export const campoDesconto = () => todos('label', passo()).find((l) => ['Porcentagem de desconto', 'Desconto em reais', 'Valor final do contrato'].includes(l.firstElementChild?.textContent))?.querySelector('input') || null;
export const contaDoDesconto = () => document.body.querySelector('[data-slot="conta-do-desconto"]');
export const MOTIVO = 'Motivo do desconto ou do preço';
export const motivo = (nome) => opcao(MOTIVO, nome);

// ---- pagamento
export const jeitos = () => (grupo('Como vai pagar') ? todos('button', grupo('Como vai pagar')).map((b) => b.textContent.trim()) : []);
export const jeito = async (nome) => { await clicar(opcao('Como vai pagar', nome)); };
export const vezes = () => Number(grupo('Número de parcelas').querySelector('[aria-live]').textContent);
export async function porVezes(n) {
  while (vezes() < n) await clicar(botao('Mais uma parcela'));
  while (vezes() > n) await clicar(botao('Menos uma parcela'));
}
export const data = (rotulo) => document.body.querySelector(`input[aria-label="Vencimento de ${rotulo}"]`);
// As linhas ficam recolhidas quando as datas seguem a regra; uma parcela só não tem linha.
export async function linhas() {
  const abrir = todos('button[aria-expanded="false"]', passo()).find((b) => /^Ver as \d+ parcelas$/.test(b.textContent.trim()));
  if (abrir) await clicar(abrir);
  return todos('[data-slot="parcela-linha"]').map((l) => ({
    rotulo: l.querySelector('[data-slot="parcela-rotulo"]').textContent,
    valor: texto(l.querySelector('[data-slot="parcela-valor"]')),
    data: l.querySelector('input').value,
    editada: l.dataset.editada === 'true',
  }));
}

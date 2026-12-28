// A janela Receber anda em passos: estes atalhos vão ao passo certo antes de
// mexer nele, pelos mesmos botões que a pessoa usa.
import { act } from 'react';

const NOMES = { valor: 'Valor', forma: 'Forma', bandeira: 'Bandeira', vezes: 'Vezes', codigos: 'Códigos', conferir: 'Conferir' };
const SETTERS = {
  INPUT: Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set,
  TEXTAREA: Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set,
};

export const clicar = async (el) => { await act(async () => { el.click(); }); };
export const digitar = async (campo, texto) => {
  await act(async () => { SETTERS[campo.tagName].call(campo, texto); campo.dispatchEvent(new Event('input', { bubbles: true })); });
};

// O pedaço da janela com o passo aberto. Em volta dele fica o resto da tela.
export const passo = () => document.body.querySelector('[data-passo]');
export const passoAtual = () => passo()?.dataset.passo ?? null;
export const botaoDoReceber = () => document.body.querySelector('[data-slot="receber"]');

// Para trás pela linha dos passos, para a frente pelo Continuar. Para quando o
// passo trava, e quem chamou confere onde ficou.
export async function irPara(nome) {
  const volta = [...document.body.querySelectorAll('nav[aria-label="Passos"] button')].find((b) => b.getAttribute('aria-label').includes(`: ${NOMES[nome]}`));
  if (volta && !volta.disabled) await clicar(volta);
  for (let i = 0; i < 6 && passoAtual() !== nome; i += 1) await clicar(botaoDoReceber());
}

export const opcao = (nome) => [...passo().querySelectorAll('button[aria-pressed]')].find((b) => (b.getAttribute('aria-label') || b.textContent).trim() === nome) || null;
export const campo = (rotulo) => {
  const porNome = [...passo().querySelectorAll(':is(input, textarea)[aria-label]')].find((c) => c.getAttribute('aria-label') === rotulo);
  const label = [...passo().querySelectorAll('label')].find((l) => (l.firstElementChild ? l.firstElementChild.textContent === rotulo : l.textContent.trim() === rotulo));
  return porNome || label?.control || null;
};

export async function escolherForma(nome) { await irPara('forma'); await clicar(opcao(nome)); }
export async function escolherBandeira(nome) { await irPara('bandeira'); await clicar(opcao(nome)); }
export async function escolherVezes(n) {
  await irPara('vezes');
  await clicar([...passo().querySelectorAll('button')].find((b) => b.textContent.startsWith(`${n}x`)));
}
export async function digitarValor(texto) { await irPara('valor'); await digitar(campo('Valor recebido'), texto); }
export async function confirmar() { await irPara('conferir'); await clicar(botaoDoReceber()); }

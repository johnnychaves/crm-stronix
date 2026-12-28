// @vitest-environment jsdom
// O passo Valor e desconto da gaveta de lançamento (Stronix 2.0) e a oferta do
// adicional de modalidade no cartão do plano: o desconto é uma chave (desligada, o
// cliente paga a tabela), a máscara de reais, a conta ao vivo, o motivo só quando é
// obrigatório, o total (plano com desconto mais adicionais) e a troca de plano.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createElement as h, act } from 'react';
import { createRoot } from 'react-dom/client';
import { GeneralConfigContext } from '../../contexts/GeneralConfigContext.jsx';

const { LancarContratoGaveta } = await import('../../modals/LancarContratoGaveta.jsx');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
// O Switch do Radix mede o tamanho com ResizeObserver, que o jsdom não tem.
globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };

const D = (y, m, d, hh = 0, mi = 0) => new Date(y, m - 1, d, hh, mi);
const appUser = { id: 'u1', name: 'Bruno', authUid: 'auth-1' };
const catalogo = [
  { id: 'ad-musc', name: 'Musculação', modalidadeId: 'm-musc', valorMensal: 9.9, ativo: true },
  { id: 'ad-off', name: 'Funcional', modalidadeId: 'm-func', valorMensal: 20, ativo: false },
];
const planos = [
  { id: 'flow', name: 'Flow', value: 2760, durationMonths: 12, active: true, order: 1, modalityIds: ['m-pil'], adicionaisAceitos: ['ad-musc', 'ad-off'] },
  { id: 'flow2', name: 'Flow Plus', value: 2900, durationMonths: 12, active: true, order: 2, modalityIds: ['m-pil'], adicionaisAceitos: ['ad-musc'] },
  { id: 'start', name: 'Start', value: 1308, durationMonths: 12, active: true, order: 3, modalityIds: ['m-musc'], adicionaisAceitos: ['ad-musc'] },
  { id: 'move', name: 'Move', value: 2388, durationMonths: 12, active: true, order: 4, modalityIds: ['m-func'], adicionaisAceitos: [] },
];
const lead = { id: 'l1', name: 'Rafael Moreira', status: 'Negociação' };

let root = null;
async function montar(props = {}) {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(D(2026, 12, 10, 10, 20));
  const container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => {
    root.render(h(GeneralConfigContext.Provider, { value: { planos, contratos: [], adicionais: catalogo, modalities: [] } },
      h(LancarContratoGaveta, { appUser, db: {}, onClose: () => {}, onDone: () => {}, lead, mode: 'matricula', ...props })));
  });
}
afterEach(async () => {
  await act(async () => { root?.unmount(); });
  root = null;
  document.body.innerHTML = '';
  vi.useRealTimers();
});

const campo = () => document.body.querySelector('[role="combobox"]');
const opcoes = () => [...document.body.querySelectorAll('[role="option"]')];
const botao = (texto) => [...document.body.querySelectorAll('button')].find((b) => b.textContent.trim() === texto) || null;
const botaoCom = (trecho) => [...document.body.querySelectorAll('button')].find((b) => b.textContent.replace(/\s/g, ' ').includes(trecho)) || null;
const clicar = async (el) => { await act(async () => { el.click(); }); };
const setValor = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
const digitar = async (el, valor) => { await act(async () => { setValor.call(el, valor); el.dispatchEvent(new Event('input', { bubbles: true })); }); };
const texto = (el) => el.textContent.replace(/\s/g, ' ');
const total = () => texto(document.body.querySelector('[data-slot="lancar-total"]'));
const statusDoRodape = () => document.body.querySelector('[data-slot="lancar-status"]').textContent;
const cartaoDoPlano = () => document.body.querySelector('[data-slot="plano-cartao"]');
const campoAdicional = () => document.body.querySelector('input[aria-label="Valor por mês, Musculação"]');
const chave = () => document.body.querySelector('[role="switch"][aria-label="Dar desconto"]');
const campoDesconto = () => document.body.querySelector('[data-slot="desconto-campo"] input');
const grupoMotivo = () => document.body.querySelector('[role="group"][aria-label="Motivo do desconto ou do preço"]');
const escolher = async (nome) => {
  await clicar(campo());
  await digitar(campo(), nome);
  await clicar(opcoes().find((o) => o.querySelector('[title]').getAttribute('title') === nome));
};
const irAoValor = async (nome) => {
  await escolher(nome);
  await clicar(botao('Continuar'));
  await clicar(botao('Continuar'));
};

describe('o passo Valor e desconto', () => {
  it('mostra o cartão do valor do contrato com o valor por mês, e a chave começa desligada sem mais nada', async () => {
    await montar();
    await irAoValor('Flow');
    const cartao = document.body.querySelector('[data-slot="valor-cartao"]');
    expect(texto(cartao)).toContain('R$ 2.760,00');
    expect(texto(cartao)).toContain('R$ 230,00 por mês');
    expect(chave().getAttribute('aria-checked')).toBe('false');
    expect(document.body.textContent).toContain('O cliente paga a tabela.');
    expect(campoDesconto()).toBeNull();
    expect(document.body.querySelector('[role="group"][aria-label="Tipo de desconto"]')).toBeNull();
    expect(grupoMotivo()).toBeNull();
    expect(botao('Configurar parcelas').disabled).toBe(false);
  });

  it('ligar a chave abre %, R$ e valor final, com a máscara de reais e a conta ao vivo', async () => {
    await montar();
    await irAoValor('Flow');
    await clicar(chave());
    const tipos = [...document.body.querySelectorAll('[role="group"][aria-label="Tipo de desconto"] button')].map((b) => b.textContent.trim());
    expect(tipos).toEqual(['%', 'R$', 'Valor final']);
    await clicar(botao('R$'));
    await digitar(campoDesconto(), '27600');
    expect(campoDesconto().value).toBe('276,00');
    expect(texto(document.body.querySelector('[data-slot="desconto-resultado"]'))).toContain('− R$ 276,00 (10%), o plano fica em R$ 2.484,00');
    expect(total()).toContain('R$ 2.484,00');
    // Só dígitos entram.
    await digitar(campoDesconto(), '27a6x00');
    expect(campoDesconto().value).toBe('276,00');
  });

  it('a porcentagem aceita até 100, com uma casa', async () => {
    await montar();
    await irAoValor('Flow');
    await clicar(chave());
    await digitar(campoDesconto(), '10');
    expect(texto(document.body.querySelector('[data-slot="desconto-resultado"]'))).toContain('− R$ 276,00 (10%), o plano fica em R$ 2.484,00');
    await digitar(campoDesconto(), '150');
    expect(campoDesconto().value).toBe('10'); // passou de 100: fica o valor de antes
    await digitar(campoDesconto(), '10.5');
    expect(campoDesconto().value).toBe('10,5');
    expect(texto(document.body.querySelector('[data-slot="desconto-resultado"]'))).toContain('− R$ 289,80 (10,5%), o plano fica em R$ 2.470,20');
    await digitar(campoDesconto(), '12,55');
    expect(campoDesconto().value).toBe('12,5');
  });

  it('valor final acima da tabela do plano avisa e não dá desconto', async () => {
    await montar();
    await irAoValor('Flow');
    await clicar(chave());
    await clicar(botao('Valor final'));
    await digitar(campoDesconto(), '300000');
    expect(campoDesconto().value).toBe('3.000,00');
    const aviso = document.body.querySelector('[data-slot="desconto-resultado"]');
    expect(texto(aviso)).toContain('O valor final não pode passar de R$ 2.760,00, o contrato sem desconto.');
    expect(aviso.className).toContain('amber');
    expect(total()).toContain('R$ 2.760,00');
    expect(grupoMotivo()).toBeNull();
    expect(statusDoRodape().replace(/\s/g, ' ')).toBe('O valor final não pode passar de R$ 2.760,00, o contrato sem desconto.');
    expect(botao('Configurar parcelas').disabled).toBe(true);
  });

  it('desligar a chave apaga o valor digitado e o motivo', async () => {
    await montar();
    await irAoValor('Flow');
    await clicar(chave());
    await digitar(campoDesconto(), '10');
    await clicar(botao('Fidelidade'));
    expect(botao('Fidelidade').getAttribute('aria-pressed')).toBe('true');
    await clicar(chave());
    expect(campoDesconto()).toBeNull();
    expect(grupoMotivo()).toBeNull();
    expect(total()).toContain('R$ 2.760,00');
    await clicar(chave());
    expect(campoDesconto().value).toBe('');
    expect(grupoMotivo()).toBeNull();
  });

  it('o motivo só existe com desconto, com a frase certa, e o Continuar espera por ele', async () => {
    await montar();
    await irAoValor('Flow');
    expect(grupoMotivo()).toBeNull();
    await clicar(chave());
    await digitar(campoDesconto(), '10');
    expect(grupoMotivo()).not.toBeNull();
    expect(document.body.textContent).toContain('Obrigatório por causa do desconto.');
    expect(statusDoRodape()).toBe('Escolha o motivo do desconto.');
    expect(botao('Configurar parcelas').disabled).toBe(true);
    await clicar(botao('Campanha'));
    expect(statusDoRodape()).toBe('Continue para o próximo passo.');
    expect(botao('Configurar parcelas').disabled).toBe(false);
  });

  it('ligar a chave sem digitar nada pede o desconto', async () => {
    await montar();
    await irAoValor('Flow');
    await clicar(chave());
    expect(statusDoRodape()).toBe('Informe o desconto.');
  });
});

describe('o adicional de modalidade no cartão do plano', () => {
  it('só aparece em plano que aceita adicional ativo; o inativo não é oferecido', async () => {
    await montar();
    await escolher('Flow');
    expect(cartaoDoPlano().querySelector('[data-slot="adicional-bloco"]')).not.toBeNull();
    expect(botaoCom('Incluir Musculação, R$ 9,90 por mês')).not.toBeNull();
    expect(botaoCom('Incluir Funcional')).toBeNull();
    await clicar(botao('Trocar plano'));
    await digitar(campo(), 'Move');
    await clicar(opcoes()[0]);
    expect(document.body.querySelector('[data-slot="adicional-bloco"]')).toBeNull();
  });

  it('plano que já traz a modalidade diz que ela já está incluída', async () => {
    await montar();
    await escolher('Start');
    expect(texto(document.body.querySelector('[data-slot="adicional-bloco"]'))).toContain('Musculação já está incluída neste plano.');
    expect(botaoCom('Incluir')).toBeNull();
  });

  it('incluir mostra a pílula com a conta, que acompanha o que se digita com a máscara de reais, e o total soma o adicional', async () => {
    await montar();
    await escolher('Flow');
    await clicar(botaoCom('Incluir Musculação'));
    expect(campoAdicional().value).toBe('9,90');
    expect(texto(document.body.querySelector('[data-slot="adicional-bloco"]'))).toContain('R$ 9,90 × 12 meses = R$ 118,80');
    expect(total()).toContain('R$ 2.878,80');
    await digitar(campoAdicional(), '800');
    expect(campoAdicional().value).toBe('8,00');
    expect(texto(document.body.querySelector('[data-slot="adicional-bloco"]'))).toContain('R$ 8,00 × 12 meses = R$ 96,00');
    expect(total()).toContain('R$ 2.856,00');
  });

  it('o foco nunca cai no body ao incluir e ao tirar', async () => {
    await montar();
    await escolher('Flow');
    await clicar(botaoCom('Incluir Musculação'));
    expect(document.activeElement).toBe(campoAdicional());
    await clicar(document.body.querySelector('button[aria-label="Tirar Musculação"]'));
    expect(document.activeElement).toBe(botaoCom('Incluir Musculação'));
  });

  it('o passo feito do plano cita o adicional', async () => {
    await montar();
    await escolher('Flow');
    await clicar(botaoCom('Incluir Musculação'));
    await clicar(botao('Continuar'));
    expect(document.body.querySelector('[data-passo="Plano"][data-estado="feito"]').textContent).toContain('Flow + Musculação');
  });

  it('isentar o adicional zera só ele, pede motivo e desfaz com o valor de antes', async () => {
    await montar();
    await escolher('Flow');
    await clicar(botaoCom('Incluir Musculação'));
    await digitar(campoAdicional(), '800');
    await clicar(botao('Continuar'));
    await clicar(botao('Continuar'));
    const isentar = () => document.body.querySelector('[role="switch"][aria-label="Isentar Musculação"]');
    expect(total()).toContain('R$ 2.856,00');
    await clicar(isentar());
    expect(total()).toContain('R$ 2.760,00');
    expect(texto(document.body.querySelector('[data-slot="valor-cartao"]'))).toContain('Isento');
    expect(grupoMotivo()).not.toBeNull();
    // Com o valor final, o contrato fica no digitado e o desconto é só do plano.
    await clicar(chave());
    await clicar(botao('Valor final'));
    await digitar(campoDesconto(), '270000');
    expect(total()).toContain('R$ 2.700,00');
    expect(texto(document.body.querySelector('[data-slot="desconto-resultado"]'))).toContain('o plano fica em R$ 2.700,00');
    await clicar(chave());
    await clicar(isentar());
    expect(total()).toContain('R$ 2.856,00');
  });

  it('o desconto incide só no plano, e o valor final é o total do contrato, com o adicional', async () => {
    await montar();
    await escolher('Flow');
    await clicar(botaoCom('Incluir Musculação'));
    await clicar(botao('Continuar'));
    await clicar(botao('Continuar'));
    expect(texto(document.body.querySelector('[data-slot="valor-cartao"]'))).toContain('Adicional');
    await clicar(chave());
    await digitar(campoDesconto(), '10');
    expect(total()).toContain('R$ 2.602,80');
    await clicar(botao('Valor final'));
    expect(campoDesconto().getAttribute('aria-label')).toBe('Valor final do contrato');
    expect(document.body.textContent).toContain('O valor final já inclui o adicional.');
    await digitar(campoDesconto(), '280000');
    expect(total()).toContain('R$ 2.800,00');
    expect(texto(document.body.querySelector('[data-slot="desconto-resultado"]'))).toContain('o plano fica em R$ 2.681,20');
  });

  it('o preço do adicional fora da tabela pede o motivo, e a frase diz qual; voltar à tabela o solta', async () => {
    await montar();
    await escolher('Flow');
    await clicar(botaoCom('Incluir Musculação'));
    await digitar(campoAdicional(), '500');
    await clicar(botao('Continuar'));
    await clicar(botao('Continuar'));
    expect(document.body.textContent).toContain('Obrigatório: o preço do adicional está fora da tabela.');
    expect(statusDoRodape()).toBe('Escolha o motivo do preço do adicional.');
    await clicar(botao('Outro'));
    expect(botao('Outro').getAttribute('aria-pressed')).toBe('true');
    // Volta ao plano, põe o preço da tabela: a seção do motivo some e o motivo some junto.
    await clicar(document.body.querySelector('[data-passo="Plano"] button'));
    await digitar(campoAdicional(), '990');
    await clicar(botao('Continuar'));
    expect(grupoMotivo()).toBeNull();
  });

  it('trocar de plano desliga o adicional que o novo não aceita, mantém o que aceita e zera o desconto', async () => {
    await montar();
    await escolher('Flow');
    await clicar(botaoCom('Incluir Musculação'));
    await clicar(botao('Continuar'));
    await clicar(botao('Continuar'));
    await clicar(chave());
    await digitar(campoDesconto(), '10');
    await clicar(document.body.querySelector('[data-passo="Plano"] button'));
    await clicar(botao('Trocar plano'));
    await digitar(campo(), 'Flow Plus');
    await clicar(opcoes().find((o) => o.querySelector('[title]').getAttribute('title') === 'Flow Plus'));
    expect(campoAdicional().value).toBe('9,90');
    expect(total()).toContain('R$ 3.018,80');
    await clicar(botao('Trocar plano'));
    await digitar(campo(), 'Move');
    await clicar(opcoes()[0]);
    expect(campoAdicional()).toBeNull();
    expect(total()).toContain('R$ 2.388,00');
    // O Início já estava feito: o Continuar do plano cai direto no Valor.
    await clicar(botao('Continuar'));
    expect(chave().getAttribute('aria-checked')).toBe('false');
  });
});

describe('a renovação e o adicional', () => {
  const inicio = D(2026, 1, 12);
  const fim = D(2027, 1, 12);
  const adicional = { id: 'ad-musc', nome: 'Musculação', modalidadeId: 'm-musc', valorMensalTabela: 9.9, valorMensal: 8, meses: 12, total: 96 };
  const atual = { id: 'c1', leadId: 'l2', planId: 'flow', planName: 'Flow', value: 2760, durationMonths: 12, status: 'ativo', startsAt: inicio, endsAt: fim, createdAt: inicio, adicionais: [adicional] };
  const leadCliente = {
    id: 'l2', name: 'Camila Rezende', lifecycleStage: 'cliente', currentContractId: 'c1', currentPlanName: 'Flow',
    currentContractValue: 2856, currentContractStartsAt: inicio, currentContractEndsAt: fim, currentContractStatus: 'ativo',
  };
  const props = { lead: leadCliente, mode: 'renovacao', currentContract: atual, renewedFromId: 'c1' };

  it('pré-marca os adicionais do contrato anterior, com o preço que tinham', async () => {
    await montar(props);
    await escolher('Flow');
    expect(campoAdicional().value).toBe('8,00');
    expect(total()).toContain('R$ 2.856,00');
  });

  it('não repõe o adicional que a pessoa tirou ao trocar de plano', async () => {
    await montar(props);
    await escolher('Flow');
    await clicar(document.body.querySelector('button[aria-label="Tirar Musculação"]'));
    await clicar(botao('Trocar plano'));
    await digitar(campo(), 'Flow Plus');
    await clicar(opcoes().find((o) => o.querySelector('[title]').getAttribute('title') === 'Flow Plus'));
    expect(campoAdicional()).toBeNull();
    expect(botaoCom('Incluir Musculação')).not.toBeNull();
  });
});

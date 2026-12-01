// @vitest-environment jsdom
// O adicional de modalidade no ContractModal de verdade (spec
// 2026-11-30-adicional-de-modalidade, "A venda e a renovação"), em jsdom: o bloco
// sob o plano só com o módulo e com plano que aceita adicional ativo, a conta ao
// digitar, o motivo do preço, a troca de plano, a renovação com os do contrato
// anterior, o total no recibo e no Pagamento, o desconto só no plano e a
// gravação.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createElement as h, act } from 'react';
import { createRoot } from 'react-dom/client';
import { ToastContext } from '../../contexts/ToastContext.jsx';
import { GeneralConfigContext } from '../../contexts/GeneralConfigContext.jsx';

vi.mock('../contractsWrites.js', () => ({ commitMatricula: vi.fn(async () => ({ titulos: [] })) }));
const { commitMatricula } = await import('../contractsWrites.js');
const { ContractModal } = await import('../../modals/ContractModal.jsx');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const D = (y, m, d, hh = 0, mi = 0) => new Date(y, m - 1, d, hh, mi);
const toast = { show: vi.fn(), success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn(), dismiss: vi.fn() };
const MOD = ['faltosos'];
const ana = { id: 'ana', name: 'Ana Souza', authUid: 'uid-ana', role: 'consultant', tenantModules: MOD };

const catalogo = [
  { id: 'ad-musc', name: 'Musculação', modalidadeId: 'm-musc', valorMensal: 9.9, ativo: true },
  { id: 'ad-off', name: 'Funcional', modalidadeId: 'm-func', valorMensal: 20, ativo: false }
];
const planos = [
  { id: 'flow', name: 'Flow', value: 2484, durationMonths: 12, active: true, order: 1, modalityIds: ['m-pil'], adicionaisAceitos: ['ad-musc', 'ad-off'] },
  { id: 'flow2', name: 'Flow Plus', value: 2600, durationMonths: 12, active: true, order: 4, modalityIds: ['m-pil'], adicionaisAceitos: ['ad-musc'] },
  { id: 'start', name: 'Start', value: 1308, durationMonths: 12, active: true, order: 2, modalityIds: ['m-musc'], adicionaisAceitos: ['ad-musc'] },
  { id: 'move', name: 'Move', value: 2388, durationMonths: 12, active: true, order: 3, modalityIds: ['m-func'], adicionaisAceitos: [] }
];
const lead = { id: 'l1', name: 'Rafael Moreira', status: 'Negociação', consultantId: 'ana', consultantName: 'Ana Souza', consultantAuthUid: 'uid-ana' };

let root = null;
async function montar({ appUser = ana, modo = 'matricula', leadExtra = {}, currentContract = null, contratos = [], adicionais = catalogo } = {}) {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(D(2026, 12, 10, 10, 20));
  const container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => {
    root.render(h(ToastContext.Provider, { value: toast }, h(GeneralConfigContext.Provider, { value: { planos, contratos, adicionais } },
      h(ContractModal, { appUser, db: {}, onClose: () => {}, onDone: () => {}, lead: { ...lead, ...leadExtra }, mode: modo, currentContract }))));
  });
}
afterEach(async () => {
  await act(async () => { root?.unmount(); });
  root = null;
  document.body.innerHTML = '';
  vi.useRealTimers();
  vi.clearAllMocks();
});

const bloco = () => document.body.querySelector('[data-slot="adicional-bloco"]');
const rodape = () => document.body.querySelector('[data-slot="contract-footer"]');
const recibo = () => document.body.querySelector('aside[aria-label="Recibo"]');
const botao = (texto) => [...document.body.querySelectorAll('button')].find((b) => b.textContent.trim() === texto) || null;
const botaoCom = (trecho) => [...document.body.querySelectorAll('button')].find((b) => b.textContent.replace(/\s/g, ' ').includes(trecho)) || null;
const plano = (nome) => [...document.body.querySelectorAll('[role="radio"]')].find((r) => r.textContent.includes(nome));
const campoAdicional = () => document.body.querySelector('input[aria-label="Valor por mês, Musculação"]');
const clicar = async (el) => { await act(async () => { el.click(); }); };
const setValor = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
const digitar = async (input, texto) => { await act(async () => { setValor.call(input, texto); input.dispatchEvent(new Event('input', { bubbles: true })); }); };
const texto = (el) => el.textContent.replace(/\s/g, ' ');

describe('o adicional no ContractModal', () => {
  it('sem o módulo, nada aparece e a venda grava como antes', async () => {
    await montar({ appUser: { ...ana, tenantModules: [] } });
    await clicar(plano('Flow'));
    expect(bloco()).toBe(null);
    await clicar(botao('Confirmar matrícula'));
    expect(commitMatricula.mock.calls[0][0].adicionais).toEqual([]);
  });

  it('o bloco aparece sob o plano que aceita adicional ativo, com o botão da oferta', async () => {
    await montar();
    await clicar(plano('Flow'));
    expect(bloco()).not.toBe(null);
    expect(botaoCom('Incluir Musculação, R$ 9,90 por mês')).not.toBe(null);
    // o adicional desativado não é oferecido
    expect(botaoCom('Incluir Funcional')).toBe(null);
  });

  it('plano sem adicional aceito não mostra o bloco', async () => {
    await montar();
    await clicar(plano('Move'));
    expect(bloco()).toBe(null);
  });

  it('plano que já traz a modalidade diz que ela já está incluída e não oferece', async () => {
    await montar();
    await clicar(plano('Start'));
    expect(texto(bloco())).toContain('Musculação já está incluída neste plano.');
    expect(botaoCom('Incluir')).toBe(null);
  });

  it('incluir mostra o valor por mês na tabela e a conta, que acompanha o que se digita', async () => {
    await montar();
    await clicar(plano('Flow'));
    await clicar(botaoCom('Incluir Musculação'));
    expect(campoAdicional().value).toBe('9,90');
    expect(texto(bloco())).toContain('R$ 9,90 × 12 meses = R$ 118,80');
    await digitar(campoAdicional(), '8');
    expect(texto(bloco())).toContain('R$ 8,00 × 12 meses = R$ 96,00');
  });

  it('o X tira o adicional e a oferta volta', async () => {
    await montar();
    await clicar(plano('Flow'));
    await clicar(botaoCom('Incluir Musculação'));
    await clicar(document.body.querySelector('button[aria-label="Tirar Musculação"]'));
    expect(campoAdicional()).toBe(null);
    expect(botaoCom('Incluir Musculação')).not.toBe(null);
  });

  it('o recibo mostra o adicional e o total, e a venda grava o valor do plano e a linha do adicional', async () => {
    await montar();
    await clicar(plano('Flow'));
    await clicar(botaoCom('Incluir Musculação'));
    expect(texto(recibo())).toContain('Adicional, Musculação');
    expect(texto(recibo())).toContain('R$ 2.602,80');
    await clicar(botao('Confirmar matrícula'));
    const args = commitMatricula.mock.calls[0][0];
    expect(args.value).toBe(2484);
    expect(args.adicionais).toHaveLength(1);
    expect(args.adicionais[0]).toMatchObject({ id: 'ad-musc', nome: 'Musculação', valorMensalTabela: 9.9, valorMensal: 9.9, meses: 12, total: 118.8 });
    // sem desconto no plano e sem preço trocado, nenhum motivo
    expect(args.contractExtra.discountReason).toBe(null);
  });

  it('o preço do adicional fora da tabela pede o motivo, e o rodapé diz qual', async () => {
    await montar();
    await clicar(plano('Flow'));
    await clicar(botaoCom('Incluir Musculação'));
    await digitar(campoAdicional(), '5');
    expect(texto(rodape())).toContain('Escolha o motivo do preço do adicional.');
    expect(botao('Confirmar matrícula').disabled).toBe(true);
    await clicar(botao('Campanha'));
    expect(texto(rodape())).not.toContain('Escolha o motivo');
    expect(botao('Confirmar matrícula').disabled).toBe(false);
    await clicar(botao('Confirmar matrícula'));
    const args = commitMatricula.mock.calls[0][0];
    expect(args.contractExtra.discountReason).toBe('Campanha');
    expect(args.adicionais[0].valorMensal).toBe(5);
  });

  it('valor do adicional acima da tabela é aceito (e pede o motivo, por estar fora da tabela)', async () => {
    await montar();
    await clicar(plano('Flow'));
    await clicar(botaoCom('Incluir Musculação'));
    await digitar(campoAdicional(), '12');
    expect(texto(bloco())).toContain('R$ 12,00 × 12 meses = R$ 144,00');
    await clicar(botao('Outro'));
    await clicar(botao('Confirmar matrícula'));
    expect(commitMatricula.mock.calls[0][0].adicionais[0].total).toBe(144);
  });

  it('campo do valor vazio trava o Confirmar com o motivo à vista', async () => {
    await montar();
    await clicar(plano('Flow'));
    await clicar(botaoCom('Incluir Musculação'));
    await digitar(campoAdicional(), '');
    expect(texto(rodape())).toContain('Informe o valor por mês do adicional.');
    expect(botao('Confirmar matrícula').disabled).toBe(true);
  });

  it('trocar de plano desliga o adicional que o plano novo não aceita', async () => {
    await montar();
    await clicar(plano('Flow'));
    await clicar(botaoCom('Incluir Musculação'));
    await clicar(plano('Move'));
    await clicar(plano('Flow'));
    // ao voltar ao Flow a oferta está desligada de novo
    expect(campoAdicional()).toBe(null);
    expect(botaoCom('Incluir Musculação')).not.toBe(null);
    await clicar(botao('Confirmar matrícula'));
    expect(commitMatricula.mock.calls[0][0].adicionais).toEqual([]);
  });

  it('o desconto incide só no plano, também no modo "Valor final"', async () => {
    await montar();
    await clicar(plano('Flow'));
    await clicar(botaoCom('Incluir Musculação'));
    await clicar(botao('Valor final do plano'));
    await digitar(document.body.querySelector('input[aria-label="Valor final do plano"]'), '2000');
    await clicar(botao('Campanha'));
    expect(texto(recibo())).toContain('R$ 2.118,80');
    await clicar(botao('Confirmar matrícula'));
    const args = commitMatricula.mock.calls[0][0];
    expect(args.value).toBe(2000);
    expect(args.adicionais[0].total).toBe(118.8);
    // o Pagamento gera o título sobre o total: plano com desconto mais adicional
    expect(args.titulos.reduce((s, t) => s + t.valorCentavos, 0)).toBe(211880);
  });
});

describe('o modo "Valor final" com adicional', () => {
  it('sem adicional o rótulo e o aria-label ficam como eram', async () => {
    await montar();
    await clicar(plano('Flow'));
    expect(botao('Valor final')).not.toBe(null);
    await clicar(botao('Valor final'));
    expect(document.body.querySelector('input[aria-label="Valor final do contrato"]')).not.toBe(null);
  });

  it('com adicional incluído diz que o valor é do plano e que o adicional soma por fora', async () => {
    await montar();
    await clicar(plano('Flow'));
    await clicar(botao('Valor final'));
    await clicar(botaoCom('Incluir Musculação'));
    expect(botao('Valor final')).toBe(null);
    expect(botao('Valor final do plano')).not.toBe(null);
    expect(document.body.querySelector('input[aria-label="Valor final do plano"]')).not.toBe(null);
    expect(document.body.querySelector('input[aria-label="Valor final do contrato"]')).toBe(null);
    expect(texto(document.body)).toContain('O adicional soma por fora.');
  });
});

describe('foco, validação e motivo do bloco', () => {
  it('ao incluir, o foco vai para o campo do valor por mês; ao tirar, volta para o botão da oferta', async () => {
    await montar();
    await clicar(plano('Flow'));
    await clicar(botaoCom('Incluir Musculação'));
    expect(document.activeElement).toBe(campoAdicional());
    await clicar(document.body.querySelector('button[aria-label="Tirar Musculação"]'));
    expect(document.activeElement).toBe(botaoCom('Incluir Musculação'));
  });

  it('o valor inválido liga a mensagem ao campo por aria-describedby e aria-invalid', async () => {
    await montar();
    await clicar(plano('Flow'));
    await clicar(botaoCom('Incluir Musculação'));
    expect(campoAdicional().getAttribute('aria-invalid')).toBe(null);
    await digitar(campoAdicional(), '');
    expect(campoAdicional().getAttribute('aria-invalid')).toBe('true');
    const msg = document.getElementById(campoAdicional().getAttribute('aria-describedby'));
    expect(msg.textContent).toBe('Informe o valor por mês do adicional.');
  });

  it('recusa mais de duas casas e notação científica, e aceita o valor de duas casas', async () => {
    await montar();
    await clicar(plano('Flow'));
    await clicar(botaoCom('Incluir Musculação'));
    await digitar(campoAdicional(), '9,999');
    expect(texto(rodape())).toContain('Informe o valor por mês do adicional.');
    await digitar(campoAdicional(), '1e3');
    expect(texto(rodape())).toContain('Informe o valor por mês do adicional.');
    await digitar(campoAdicional(), '9,5');
    expect(texto(rodape())).not.toContain('Informe o valor por mês do adicional.');
    expect(texto(bloco())).toContain('R$ 9,50 × 12 meses = R$ 114,00');
  });

  it('o motivo não fica guardado quando o preço volta à tabela e não há desconto', async () => {
    await montar();
    await clicar(plano('Flow'));
    await clicar(botaoCom('Incluir Musculação'));
    await digitar(campoAdicional(), '5');
    await clicar(botao('Campanha'));
    expect(botao('Campanha').getAttribute('aria-pressed')).toBe('true');
    await digitar(campoAdicional(), '9,90');
    expect(botao('Campanha').getAttribute('aria-pressed')).toBe('false');
    await digitar(campoAdicional(), '5');
    expect(texto(rodape())).toContain('Escolha o motivo do preço do adicional.');
  });

  it('tirar o adicional fora da tabela também solta o motivo', async () => {
    await montar();
    await clicar(plano('Flow'));
    await clicar(botaoCom('Incluir Musculação'));
    await digitar(campoAdicional(), '5');
    await clicar(botao('Campanha'));
    await clicar(document.body.querySelector('button[aria-label="Tirar Musculação"]'));
    await clicar(botaoCom('Incluir Musculação'));
    await digitar(campoAdicional(), '5');
    expect(botao('Campanha').getAttribute('aria-pressed')).toBe('false');
  });
});

describe('a renovação com adicional', () => {
  const linha = { id: 'ad-musc', nome: 'Musculação', modalidadeId: 'm-musc', valorMensalTabela: 9.9, valorMensal: 5, meses: 12, total: 60, totalTabela: 118.8 };
  const atual = (extra = {}) => ({
    id: 'k1', leadId: 'l1', planId: 'flow', planName: 'Flow', value: 2544, listValue: 2878.8, durationMonths: 12, status: 'ativo',
    startsAt: D(2026, 1, 10), endsAt: D(2026, 12, 31), createdAt: D(2026, 1, 9), adicionais: [linha], ...extra
  });
  const leadRenov = { currentContractId: 'k1', currentPlanName: 'Flow', currentContractValue: 2544, currentContractStartsAt: D(2026, 1, 10), currentContractEndsAt: D(2026, 12, 31), currentContractStatus: 'ativo' };

  it('abre com o adicional do contrato anterior ligado, no preço que tinha', async () => {
    await montar({ modo: 'renovacao', leadExtra: leadRenov, currentContract: atual(), contratos: [atual()] });
    expect(campoAdicional().value).toBe('5,00');
    expect(texto(bloco())).toContain('R$ 5,00 × 12 meses = R$ 60,00');
    // o preço gravado está abaixo da tabela de hoje, então pede o motivo
    expect(texto(rodape())).toContain('Escolha o motivo do preço do adicional.');
  });

  it('não pré-marca quando o plano escolhido não aceita o adicional', async () => {
    await montar({ modo: 'renovacao', leadExtra: leadRenov, currentContract: atual(), contratos: [atual()] });
    await clicar(plano('Move'));
    expect(bloco()).toBe(null);
    await clicar(plano('Start'));
    expect(campoAdicional()).toBe(null);
  });

  it('não pré-marca adicional que saiu da venda', async () => {
    await montar({
      modo: 'renovacao', leadExtra: leadRenov, currentContract: atual(), contratos: [atual()],
      adicionais: [{ ...catalogo[0], ativo: false }]
    });
    expect(campoAdicional()).toBe(null);
  });

  it('o adicional que a pessoa tirou não volta sozinho ao trocar de plano', async () => {
    await montar({ modo: 'renovacao', leadExtra: leadRenov, currentContract: atual(), contratos: [atual()] });
    await clicar(document.body.querySelector('button[aria-label="Tirar Musculação"]'));
    await digitar(document.body.querySelector('input[aria-label="Buscar outro plano"]'), 'Plus');
    await clicar(plano('Flow Plus'));
    expect(campoAdicional()).toBe(null);
    await clicar(plano('Flow'));
    expect(campoAdicional()).toBe(null);
    await clicar(botao('Confirmar renovação'));
    expect(commitMatricula.mock.calls[0][0].adicionais).toEqual([]);
  });

  it('o contrato novo grava o adicional pré-marcado, com o motivo escolhido', async () => {
    await montar({ modo: 'renovacao', leadExtra: leadRenov, currentContract: atual(), contratos: [atual()] });
    await clicar(botao('Retorno'));
    await clicar(botao('Confirmar renovação'));
    const args = commitMatricula.mock.calls[0][0];
    expect(args.adicionais[0]).toMatchObject({ id: 'ad-musc', valorMensal: 5, valorMensalTabela: 9.9, total: 60 });
    expect(args.contractExtra.discountReason).toBe('Retorno');
  });
});

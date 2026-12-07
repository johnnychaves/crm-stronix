// @vitest-environment jsdom
// As duas saídas da gaveta de lançamento (Stronix 2.0) e a gravação: "Lançar e receber
// depois" grava e fecha, "Receber agora" grava e abre o recebimento, o duplo clique grava
// uma vez, a falha aparece no rodapé em role="alert", e o X continua ligado durante o envio
// (o onDone chega com stale: true). Os mesmos contratos de gravação do ContractModal.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createElement as h, act, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { ToastContext } from '../../contexts/ToastContext.jsx';
import { GeneralConfigContext } from '../../contexts/GeneralConfigContext.jsx';

const hoisted = vi.hoisted(() => ({ receber: null }));
vi.mock('../contractsWrites.js', () => ({
  commitMatricula: vi.fn(async (args) => ({ titulos: (args.titulos || []).map((t, i) => ({ ...t, id: `t${i}` })) })),
}));
vi.mock('../../modals/ReceberTitulosModal.jsx', async () => {
  const { createElement } = await import('react');
  return {
    ReceberTitulosModal: (props) => {
      hoisted.receber = props;
      return createElement('div', { 'data-slot': 'receber-stub' }, createElement('button', { type: 'button', onClick: props.onClose }, 'Fechar recebimento'));
    },
  };
});
const { commitMatricula } = await import('../contractsWrites.js');
const { LancarContratoGaveta } = await import('../../modals/LancarContratoGaveta.jsx');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };

const D = (y, m, d, hh = 0, mi = 0) => new Date(y, m - 1, d, hh, mi);
const toast = { show: vi.fn(), success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn(), dismiss: vi.fn() };
const appUser = { id: 'ana', name: 'Ana Souza', authUid: 'uid-ana', role: 'consultant', tenantModules: ['faltosos'] };
const catalogo = [{ id: 'ad-musc', name: 'Musculação', modalidadeId: 'm-musc', valorMensal: 9.9, ativo: true }];
const planos = [
  { id: 'flow', name: 'Flow', value: 2760, durationMonths: 12, active: true, order: 1, modalityIds: ['m-pil'], adicionaisAceitos: ['ad-musc'], parcelasCartao: 3, agenda: { 'm-pil': { aulasSemana: 2, reposicoes: { quantidade: 1, periodo: 'semana' } } } },
  { id: 'livre', name: 'Livre', value: 1200, durationMonths: 12, active: true, order: 2, modalityIds: ['m-pil', 'm-mus'], agenda: { 'm-pil': { aulasSemana: null } } },
];
const lead = { id: 'l1', name: 'Rafael Moreira', status: 'Negociação', consultantId: 'ana', consultantName: 'Ana Souza', consultantAuthUid: 'uid-ana' };

let root = null;
async function montar({ props = {}, contratos = [], onDone = vi.fn(), onClose = vi.fn(), controlado = false } = {}) {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(D(2026, 12, 10, 10, 20));
  const container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  const gaveta = (fechar) => h(LancarContratoGaveta, { appUser, db: {}, lead, mode: 'matricula', usersList: [], onClose: fechar, onDone, ...props });
  // `controlado`: quem abre fecha, como as telas: o onClose desmonta a gaveta.
  const Tela = () => {
    const [aberta, setAberta] = useState(true);
    return aberta ? gaveta(() => { onClose(); setAberta(false); }) : null;
  };
  await act(async () => {
    root.render(h(ToastContext.Provider, { value: toast }, h(GeneralConfigContext.Provider, { value: { planos, contratos, adicionais: catalogo, modalities: [] } },
      controlado ? h(Tela) : gaveta(onClose))));
  });
  return { onDone, onClose };
}
afterEach(async () => {
  await act(async () => { root?.unmount(); });
  root = null;
  document.body.innerHTML = '';
  vi.useRealTimers();
  vi.clearAllMocks();
  hoisted.receber = null;
});

const campo = () => document.body.querySelector('[role="combobox"]');
const opcoes = () => [...document.body.querySelectorAll('[role="option"]')];
const botao = (t) => [...document.body.querySelectorAll('button')].find((b) => b.textContent.trim() === t) || null;
const botaoCom = (t) => [...document.body.querySelectorAll('button')].find((b) => b.textContent.includes(t)) || null;
const clicar = async (el) => { await act(async () => { el.click(); }); };
const setValor = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
const digitar = async (el, v) => { await act(async () => { setValor.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })); }); };
const rodape = () => document.body.querySelector('[data-slot="lancar-rodape"]');
const statusDoRodape = () => document.body.querySelector('[data-slot="lancar-status"]').textContent;
const jeito = (nome) => [...document.body.querySelectorAll('[role="radiogroup"][aria-label="Como o cliente vai pagar"] [role="radio"]')].find((r) => r.textContent.startsWith(nome));
const depois = () => botao('Lançar e receber depois');
const agora = () => botao('Receber agora');
const argumentos = () => commitMatricula.mock.calls[0][0];

async function irAParcelas({ desconto = null, adicional = false, motivo = null } = {}) {
  await clicar(campo());
  await digitar(campo(), 'Flow');
  await clicar(opcoes()[0]);
  if (adicional) await clicar(botaoCom('Incluir Musculação'));
  await clicar(botao('Continuar'));
  await clicar(botao('Continuar'));
  if (desconto) {
    await clicar(document.body.querySelector('[role="switch"][aria-label="Dar desconto"]'));
    await digitar(document.body.querySelector('[data-slot="desconto-campo"] input'), desconto.valor);
    if (desconto.motivo) await clicar(botao(desconto.motivo));
  } else if (motivo) await clicar(botao(motivo));
  await clicar(botao('Configurar parcelas'));
}

describe('Lançar e receber depois', () => {
  it('grava o plano com desconto, os adicionais e os títulos, e fecha com onDone({ stale: false })', async () => {
    const { onDone } = await montar();
    await irAParcelas({ desconto: { valor: '10', motivo: 'Campanha' }, adicional: true });
    expect(depois().disabled).toBe(false);
    await clicar(depois());
    expect(commitMatricula).toHaveBeenCalledTimes(1);
    const a = argumentos();
    expect(a.plan.id).toBe('flow');
    expect(a.value).toBe(2484); // o plano, com o desconto, sem o adicional
    expect(a.adicionais).toHaveLength(1);
    expect(a.adicionais[0]).toMatchObject({ id: 'ad-musc', valorMensal: 9.9, meses: 12, total: 118.8 });
    expect(a.titulos).toEqual([{ ordem: 0, rotulo: 'Parcela única', valorCentavos: 260280, vencimento: '2026-12-10' }]);
    expect(a.titulos.reduce((s, t) => s + t.valorCentavos, 0)).toBe(Math.round((2484 + 118.8) * 100));
    expect(a.contractExtra).toMatchObject({ discountMode: 'percent', discountValue: 276, discountReason: 'Campanha', parcelasRegra: 3 });
    expect(a.mode).toBe('matricula');
    expect(a.renewedFromId).toBeNull();
    expect(a.previousContract).toBeNull();
    expect(a.responsavel).toMatchObject({ id: 'ana' });
    expect(a.troca).toBeNull();
    expect(toast.success).toHaveBeenCalledWith('Matrícula realizada!');
    expect(onDone).toHaveBeenCalledTimes(1);
    expect(onDone).toHaveBeenCalledWith({ stale: false });
    expect(hoisted.receber).toBeNull();
  });

  it('grava agendaRegra só com as modalidades com agenda, normalizada; plano sem agenda grava {}', async () => {
    await montar();
    await irAParcelas();
    await clicar(depois());
    expect(argumentos().contractExtra.agendaRegra).toEqual({ 'm-pil': { aulasSemana: 2, noApp: true, reposicoes: { quantidade: 1, periodo: 'semana' } } });
  });

  it('plano sem agenda em nenhuma modalidade grava agendaRegra {}', async () => {
    await montar();
    await clicar(campo());
    await digitar(campo(), 'Livre');
    await clicar(opcoes()[0]);
    await clicar(botao('Continuar'));
    await clicar(botao('Continuar'));
    await clicar(botao('Configurar parcelas'));
    await clicar(depois());
    expect(argumentos().contractExtra.agendaRegra).toEqual({});
  });

  it('sem desconto e com o preço da tabela, não grava motivo', async () => {
    await montar();
    await irAParcelas({ adicional: true });
    await clicar(depois());
    expect(argumentos().contractExtra).toMatchObject({ discountMode: 'nenhum', discountValue: 0, discountReason: null });
  });

  it('parcelado: os títulos somam o total, com o resto dos centavos na primeira', async () => {
    await montar();
    await irAParcelas();
    await clicar(jeito('Parcelado'));
    await clicar(document.body.querySelector('button[aria-label="Mais uma parcela"]'));
    await clicar(depois());
    const t = argumentos().titulos;
    expect(t.map((x) => x.rotulo)).toEqual(['1 de 3', '2 de 3', '3 de 3']);
    expect(t.map((x) => x.ordem)).toEqual([0, 1, 2]);
    expect(t.reduce((s, x) => s + x.valorCentavos, 0)).toBe(276000);
  });

  it('sem valor a receber, só a primeira saída existe e nenhum título é gravado', async () => {
    await montar();
    await irAParcelas({ desconto: { valor: '100', motivo: 'Campanha' } });
    expect(agora()).toBeNull();
    await clicar(depois());
    expect(argumentos().titulos).toEqual([]);
    expect(argumentos().value).toBe(0);
  });

  it('parcela com problema desliga as duas saídas e o rodapé diz o motivo; clicar não grava', async () => {
    await montar();
    await irAParcelas();
    await clicar(jeito('Parcelado'));
    await clicar(document.body.querySelector('button[aria-label="Mais uma parcela"]'));
    const datas = [...document.body.querySelectorAll('[data-slot="parcela-linha"] input[type="date"]')];
    await digitar(datas[2], '2026-12-11');
    expect(depois().disabled).toBe(true);
    expect(agora().disabled).toBe(true);
    expect(statusDoRodape()).toBe('As datas precisam seguir a ordem das parcelas.');
    await clicar(depois());
    expect(commitMatricula).not.toHaveBeenCalled();
  });
});

describe('Receber agora', () => {
  it('grava e abre o recebimento com o primeiro título e os outros; o onDone só roda quando ele fecha', async () => {
    const { onDone } = await montar();
    await irAParcelas();
    await clicar(jeito('Parcelado'));
    await clicar(agora());
    expect(commitMatricula).toHaveBeenCalledTimes(1);
    expect(onDone).not.toHaveBeenCalled();
    expect(document.body.querySelector('[data-slot="receber-stub"]')).not.toBeNull();
    expect(hoisted.receber.titulo.ordem).toBe(0);
    expect(hoisted.receber.titulos.map((t) => t.id)).toEqual(['t0', 't1']);
    expect(hoisted.receber.contrato).toEqual({ planName: 'Flow', parcelasRegra: 3 });
    expect(hoisted.receber.lead.id).toBe('l1');
    await clicar(botao('Fechar recebimento'));
    expect(onDone).toHaveBeenCalledTimes(1);
    expect(onDone).toHaveBeenCalledWith({ stale: false });
  });
});

describe('o envio', () => {
  it('o duplo clique grava uma vez só', async () => {
    let soltar;
    commitMatricula.mockImplementationOnce(() => new Promise((r) => { soltar = () => r({ titulos: [] }); }));
    const { onDone } = await montar();
    await irAParcelas();
    await act(async () => { depois().click(); depois().click(); });
    expect(commitMatricula).toHaveBeenCalledTimes(1);
    await act(async () => { soltar(); });
    expect(commitMatricula).toHaveBeenCalledTimes(1);
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it('durante o envio o corpo fica inerte, o rodapé diz que grava e Esc não fecha', async () => {
    let soltar;
    commitMatricula.mockImplementationOnce(() => new Promise((r) => { soltar = () => r({ titulos: [] }); }));
    const { onClose } = await montar();
    await irAParcelas();
    await clicar(depois());
    expect(document.body.querySelector('[inert]')).not.toBeNull();
    expect(statusDoRodape()).toBe('Gravando…');
    await act(async () => { document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); });
    expect(onClose).not.toHaveBeenCalled();
    expect(document.body.querySelector('[role="alertdialog"]')).toBeNull();
    await act(async () => { soltar(); });
  });

  it('a falha aparece no rodapé em role="alert", na hora, e a gaveta volta a ser editável', async () => {
    commitMatricula.mockRejectedValueOnce(new Error('sem rede'));
    const erro = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { onDone } = await montar();
    await irAParcelas();
    await clicar(depois());
    const alerta = rodape().querySelector('[role="alert"]');
    expect(alerta.textContent).toBe('Não foi possível salvar. Tente novamente.');
    expect(toast.error).toHaveBeenCalled();
    expect(onDone).not.toHaveBeenCalled();
    expect(document.body.querySelector('[inert]')).toBeNull();
    expect(depois().disabled).toBe(false);
    // Mexer em qualquer campo tira o aviso; a nova tentativa grava.
    await clicar(jeito('Parcelado'));
    expect(rodape().querySelector('[role="alert"]')).toBeNull();
    // Voltar ao mesmo estado de quando falhou não traz o aviso de volta.
    await clicar(jeito('À vista'));
    expect(rodape().querySelector('[role="alert"]')).toBeNull();
    await clicar(depois());
    expect(commitMatricula).toHaveBeenCalledTimes(2);
    erro.mockRestore();
  });

  it('"Receber agora" com o X durante o commit pendente dá stale: true e não abre o recebimento', async () => {
    let soltar;
    commitMatricula.mockImplementationOnce(() => new Promise((r) => { soltar = () => r({ titulos: [{ ordem: 0, id: 't0' }] }); }));
    const { onDone } = await montar({ controlado: true });
    await irAParcelas();
    await clicar(agora());
    await clicar(document.body.querySelector('button[aria-label="Fechar"]'));
    await act(async () => { soltar(); });
    expect(onDone).toHaveBeenCalledTimes(1);
    expect(onDone).toHaveBeenCalledWith({ stale: true });
    expect(hoisted.receber).toBeNull();
  });

  it('o X continua ligado durante o envio, e o onDone chega com stale: true', async () => {
    let soltar;
    commitMatricula.mockImplementationOnce(() => new Promise((r) => { soltar = () => r({ titulos: [] }); }));
    const { onDone, onClose } = await montar({ controlado: true });
    await irAParcelas();
    await clicar(depois());
    await clicar(document.body.querySelector('button[aria-label="Fechar"]'));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(document.body.querySelector('[role="dialog"]')).toBeNull();
    await act(async () => { soltar(); });
    expect(onDone).toHaveBeenCalledTimes(1);
    expect(onDone).toHaveBeenCalledWith({ stale: true });
  });
});

describe('a renovação', () => {
  const inicio = D(2026, 9, 12);
  const fim = D(2027, 3, 12);
  const adicional = { id: 'ad-musc', nome: 'Musculação', modalidadeId: 'm-musc', valorMensal: 8, valorMensalTabela: 9.9, meses: 12, total: 96, totalTabela: 118.8 };
  const atual = { id: 'c1abcdef', leadId: 'l2', planId: 'flow', planName: 'Flow', value: 2760, durationMonths: 12, status: 'ativo', startsAt: inicio, endsAt: fim, createdAt: inicio, adicionais: [adicional], agendaRegra: { 'm-pil': { aulasSemana: 7, noApp: false, reposicoes: { quantidade: 9, periodo: 'mes' } } } };
  const leadCliente = {
    id: 'l2', name: 'Camila Rezende', lifecycleStage: 'cliente', currentContractId: 'c1abcdef', currentPlanName: 'Flow',
    currentContractValue: 2856, currentContractStartsAt: inicio, currentContractEndsAt: fim, currentContractStatus: 'ativo',
    consultantId: 'ana', consultantName: 'Ana Souza', consultantAuthUid: 'uid-ana',
  };

  it('grava o contrato anterior, o id renovado e o adicional pré-marcado', async () => {
    const { onDone } = await montar({ props: { lead: leadCliente, mode: 'renovacao', currentContract: atual, renewedFromId: 'c1abcdef' }, contratos: [atual] });
    await irAParcelas({ motivo: 'Outro' });
    await clicar(depois());
    const a = argumentos();
    expect(a.mode).toBe('renovacao');
    expect(a.renewedFromId).toBe('c1abcdef');
    expect(a.previousContract).toBe(atual);
    expect(a.adicionais[0]).toMatchObject({ id: 'ad-musc', valorMensal: 8 });
    expect(a.contractExtra.agendaRegra).toEqual({ 'm-pil': { aulasSemana: 2, noApp: true, reposicoes: { quantidade: 1, periodo: 'semana' } } }); // a do plano de hoje
    expect(a.contractExtra.discountReason).toBe('Outro'); // o preço do adicional (8) está fora da tabela (9,90)
    expect(toast.success).toHaveBeenCalledWith('Renovação registrada!');
    expect(onDone).toHaveBeenCalledWith({ stale: false });
  });
});

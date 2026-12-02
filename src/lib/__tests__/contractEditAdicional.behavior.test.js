// @vitest-environment jsdom
// O adicional de modalidade no Corrigir (spec 2026-11-30-adicional-de-modalidade,
// "O Corrigir"): o modal parte da parte do PLANO (sem contar o adicional em
// dobro), mostra os adicionais do contrato e os que o plano aceita, avisa do que
// o plano não aceita mais sem tirar sozinho e grava o que sobra.
import { describe, it, expect, vi, beforeAll, afterAll, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { createElement as h, act } from 'react';
import { createRoot } from 'react-dom/client';
import { ToastContext } from '../../contexts/ToastContext.jsx';
import { GeneralConfigContext } from '../../contexts/GeneralConfigContext.jsx';
import { DISCOUNT_REASONS } from '../renewal.js';

vi.mock('../contractsWrites.js', () => ({ commitContractPatch: vi.fn(async () => {}) }));
const { commitContractPatch } = await import('../contractsWrites.js');
const { ContractEditModal } = await import('../../modals/ContractEditModal.jsx');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const D = (y, m, d) => new Date(y, m - 1, d);
const toast = { show: vi.fn(), success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn(), dismiss: vi.fn() };
const MOD = ['faltosos'];
const appUser = { id: 'u1', name: 'Bruno', authUid: 'auth-1', tenantModules: MOD };
const catalogo = [{ id: 'ad-musc', name: 'Musculação', modalidadeId: 'm-musc', valorMensal: 9.9, ativo: true }];
const flow = { id: 'flow', name: 'Flow', value: 2760, durationMonths: 12, active: true, order: 1, modalityIds: ['m-pil'], adicionaisAceitos: ['ad-musc'] };
const linha = { id: 'ad-musc', nome: 'Musculação', modalidadeId: 'm-musc', valorMensalTabela: 9.9, valorMensal: 9.9, meses: 12, total: 118.8, totalTabela: 118.8 };
const contrato = {
  id: 'k1', leadId: 'l1', planId: 'flow', planName: 'Flow', value: 2878.8, listValue: 2878.8, durationMonths: 12, status: 'ativo',
  startsAt: D(2026, 10, 11), endsAt: D(2027, 10, 11), createdAt: D(2026, 10, 9), adicionais: [linha], discountMode: 'nenhum'
};
const lead = { id: 'l1', name: 'Ana Lima', currentContractId: 'k1', currentPlanName: 'Flow', currentContractValue: 2878.8 };

let root = null;
async function montar({ planos = [flow], contract = contrato, adicionais = catalogo, user = appUser, titulos, titulosCarregando, titulosErro } = {}) {
  const container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => {
    root.render(h(ToastContext.Provider, { value: toast },
      h(GeneralConfigContext.Provider, { value: { planos, contratos: [contract], adicionais } },
        h(ContractEditModal, { lead, appUser: user, db: {}, contract, titulos, titulosCarregando, titulosErro, onClose: () => {}, onDone: () => {} }))));
  });
}
beforeAll(() => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date(2026, 10, 30, 10, 0)); });
afterAll(() => { vi.useRealTimers(); });
afterEach(async () => {
  await act(async () => { root?.unmount(); });
  document.body.innerHTML = '';
  root = null;
  vi.clearAllMocks();
});

const texto = (el) => el.textContent.replace(/\s/g, ' ');
const botao = (rotulo) => [...document.querySelectorAll('button')].find((el) => el.textContent.trim() === rotulo) || null;
const clicar = async (el) => { expect(el).toBeTruthy(); await act(async () => { el.click(); }); };
const campoAdicional = () => document.body.querySelector('input[aria-label="Valor por mês, Musculação"]');
const campoValor = () => [...document.querySelectorAll('input[type="text"]')].find((i) => !i.getAttribute('aria-label'));
const setValor = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
const digitar = async (input, t) => { await act(async () => { setValor.call(input, t); input.dispatchEvent(new Event('input', { bubbles: true })); }); };
const gravado = () => {
  expect(commitContractPatch).toHaveBeenCalledTimes(1);
  return commitContractPatch.mock.calls[0][0];
};

describe('o Corrigir com adicional', () => {
  it('sem o módulo, fica como era: sem bloco e com o valor gravado', async () => {
    const simples = { ...contrato, adicionais: undefined, value: 2760, listValue: 2760 };
    await montar({ user: { ...appUser, tenantModules: [] }, contract: simples });
    expect(document.body.querySelector('[data-slot="adicional-bloco"]')).toBe(null);
    expect(campoValor().value).toBe('2760,00');
    await clicar(botao('Salvar correção'));
    expect(gravado().contractPatch.value).toBe(2760);
  });

  it('mostra os adicionais do contrato e o valor inicial é o do plano, sem o adicional', async () => {
    await montar();
    expect(campoAdicional().value).toBe('9,90');
    expect(campoValor().value).toBe('2760,00');
    expect(texto(document.body)).toContain('Plano R$ 2.760,00 + adicional R$ 118,80 = total do contrato R$ 2.878,80.');
  });

  it('salvar sem mexer não muda o valor do contrato (o adicional não conta em dobro)', async () => {
    await montar();
    await clicar(botao('Salvar correção'));
    const w = gravado();
    expect(w.contractPatch.value).toBe(2878.8);
    expect(w.contractPatch.listValue).toBe(2878.8);
    expect(w.contractPatch.adicionais).toHaveLength(1);
    expect(w.contractPatch.adicionais[0]).toMatchObject({ id: 'ad-musc', valorMensal: 9.9, valorMensalTabela: 9.9, total: 118.8 });
  });

  it('o texto da correção ganha a frase do adicional', async () => {
    await montar();
    await clicar(botao('Salvar correção'));
    expect(gravado().interactionText).toContain('Inclui o adicional Musculação (R$ 9,90 por mês).');
  });

  it('o adicional que o plano não aceita mais fica marcado, com aviso, e o salvar segue liberado', async () => {
    await montar({ planos: [{ ...flow, adicionaisAceitos: [] }] });
    expect(campoAdicional()).not.toBe(null);
    expect(texto(document.body)).toContain('Este plano não aceita Musculação. Tire se ele não vale mais.');
    await clicar(botao('Salvar correção'));
    expect(gravado().contractPatch.adicionais).toHaveLength(1);
  });

  it('o plano fora do catálogo não recebe o aviso de "não aceita"', async () => {
    await montar({ contract: { ...contrato, planId: 'sumiu', planName: 'Antigo' } });
    expect(campoAdicional()).not.toBe(null);
    expect(texto(document.body)).not.toContain('não aceita');
  });

  it('adicional cuja modalidade o plano já traz bloqueia o salvar, com o motivo no rodapé', async () => {
    await montar({ planos: [{ ...flow, modalityIds: ['m-pil', 'm-musc'] }] });
    const msg = 'Musculação já está incluída neste plano. Tire o adicional para seguir.';
    expect(texto(document.body)).toContain(msg);
    expect(botao('Salvar correção').disabled).toBe(true);
    expect(texto(document.querySelector('[data-slot="edit-footer"]'))).toContain(msg);
    await clicar(document.body.querySelector('button[aria-label="Tirar Musculação"]'));
    expect(botao('Salvar correção').disabled).toBe(false);
  });

  it('ao tirar o adicional que o plano não oferece mais, o foco vai para o plano', async () => {
    await montar({ planos: [{ ...flow, adicionaisAceitos: [] }] });
    await clicar(document.body.querySelector('button[aria-label="Tirar Musculação"]'));
    expect(document.activeElement.tagName).toBe('SELECT');
  });

  it('tirar o adicional e salvar grava o contrato sem ele e com o valor do plano', async () => {
    await montar();
    await clicar(document.body.querySelector('button[aria-label="Tirar Musculação"]'));
    await clicar(botao('Salvar correção'));
    const w = gravado();
    expect(w.contractPatch.adicionais).toEqual([]);
    expect(w.contractPatch.value).toBe(2760);
    expect(w.contractPatch.listValue).toBe(2760);
  });

  it('mudar o preço do adicional pede o motivo, mesmo sem desconto no plano', async () => {
    await montar();
    await digitar(campoAdicional(), '5');
    expect(texto(document.body)).toContain('Motivo do preço do adicional');
    await clicar(botao('Salvar correção'));
    expect(commitContractPatch).not.toHaveBeenCalled();
    expect(toast.warning).toHaveBeenCalledWith('Escolha o motivo do preço do adicional.');
    await clicar(botao('Campanha'));
    await clicar(botao('Salvar correção'));
    const w = gravado();
    expect(w.contractPatch.adicionais[0]).toMatchObject({ valorMensal: 5, total: 60 });
    expect(w.contractPatch.value).toBe(2820);
    expect(w.contractPatch.discountReason).toBe('Campanha');
  });

  it('um adicional que o plano aceita e o contrato não tem pode ser incluído', async () => {
    const simples = { ...contrato, adicionais: undefined, value: 2760, listValue: 2760 };
    await montar({ contract: simples });
    expect(campoAdicional()).toBe(null);
    await clicar([...document.querySelectorAll('button')].find((b) => b.textContent.includes('Incluir Musculação')));
    expect(campoAdicional().value).toBe('9,90');
    await clicar(botao('Salvar correção'));
    const w = gravado();
    expect(w.contractPatch.value).toBe(2878.8);
    expect(w.contractPatch.adicionais[0]).toMatchObject({ id: 'ad-musc', total: 118.8 });
  });
});

// O Corrigir refaz as parcelas em aberto do Financeiro quando o total muda
// (Financeiro B): mostra o antes e o depois e grava as parcelas no lote do contrato.
describe('o Corrigir refaz as parcelas em aberto', () => {
  const parcela = (id, extra = {}) => ({ id, contratoId: 'k1', leadId: 'l1', valorCentavos: 143940, status: 'aberto', vencimento: `2026-12-1${id.slice(1)}`, rotulo: `${id.slice(1)} de 2`, ordem: Number(id.slice(1)), ...extra });
  const bloco = () => document.body.querySelector('[data-slot="parcelas-correcao"]');
  const tirar = () => clicar(document.body.querySelector('button[aria-label="Tirar Musculação"]'));
  // O Corrigir pede o motivo quando o preço muda; escolhe o primeiro se ele aparecer.
  const salvar = async () => {
    const motivo = botao(DISCOUNT_REASONS[0]);
    if (motivo) await clicar(motivo);
    await clicar(botao('Salvar correção'));
  };

  it('sem mudar o total, o bloco não aparece', async () => {
    await montar({ titulos: [parcela('t1'), parcela('t2')] });
    expect(bloco()).toBe(null);
  });

  it('contrato sem valor gravado (importado da Next Fit) não mexe nas parcelas', async () => {
    const importado = { ...contrato, value: undefined, listValue: undefined };
    await montar({ contract: importado, titulos: [parcela('t1'), parcela('t2')] });
    await digitar(campoValor(), '2.880,00');
    expect(bloco()).toBe(null);
    await salvar();
    expect(gravado().titulosCorrigidos).toEqual([]);
    expect(gravado().tituloNovo).toBe(null);
  });

  it('tirando o adicional, mostra o antes e o depois e grava as parcelas no lote', async () => {
    await montar({ titulos: [parcela('t1'), parcela('t2')] });
    await tirar();
    // O total cai R$ 118,80: em aberto 287880 - 11880 = 276000, R$ 1.380,00 cada.
    expect(texto(bloco())).toContain('R$ 1.439,40');
    expect(texto(bloco())).toContain('R$ 1.380,00');
    await salvar();
    const g = gravado();
    expect(g.titulosCorrigidos.map((x) => [x.id, x.de, x.para])).toEqual([['t1', 143940, 138000], ['t2', 143940, 138000]]);
    expect(g.interactionText).toContain('As 2 parcelas em aberto passaram a somar R$ 2.760,00.');
  });

  it('sem parcela em aberto e o total subindo, pede o vencimento e cria a diferença', async () => {
    await montar({ titulos: [parcela('t1', { status: 'pago' })] });
    // Plano de R$ 2.760 para R$ 2.880: o total sobe R$ 120,00.
    await digitar(campoValor(), '2.880,00');
    expect(texto(bloco())).toContain('Nova');
    const venc = document.body.querySelector('input[aria-label="Vencimento da parcela nova"]');
    expect(venc.value).toBe('2026-11-30');
    await salvar();
    expect(gravado().tituloNovo).toEqual({ contratoId: 'k1', leadId: 'l1', valorCentavos: 12000, ordem: 2, vencimento: '2026-11-30' });
  });

  it('o total caindo mais que o aberto cancela as em aberto e avisa o pago a mais', async () => {
    await montar({ titulos: [parcela('t1', { status: 'pago', valorCentavos: 280000 }), parcela('t2', { valorCentavos: 7880 })] });
    await tirar();
    // Em aberto R$ 78,80, o total cai R$ 118,80: sobra -R$ 40,00.
    expect(texto(bloco())).toContain('Cancelada');
    expect(texto(bloco())).toContain('O cliente já pagou R$ 40,00 a mais que o novo total. A devolução é feita por fora.');
    await salvar();
    expect(gravado().titulosCanceladosPorCorrecao).toEqual(['t2']);
  });

  it('sem o módulo, nada de parcelas', async () => {
    await montar({ titulos: [parcela('t1')], user: { ...appUser, tenantModules: [] }, contract: { ...contrato, adicionais: undefined, value: 2760, listValue: 2760 } });
    await digitar(campoValor(), '2.880,00');
    expect(bloco()).toBe(null);
  });

  it('o vencimento da parcela nova não pode ser antes de hoje', async () => {
    await montar({ titulos: [parcela('t1', { status: 'pago' })] });
    await digitar(campoValor(), '2.880,00');
    const venc = document.body.querySelector('input[aria-label="Vencimento da parcela nova"]');
    expect(venc.min).toBe('2026-11-30');
    await digitar(venc, '2026-11-29');
    await salvar();
    expect(commitContractPatch).not.toHaveBeenCalled();
    expect(toast.warning).toHaveBeenCalledWith('O vencimento da parcela nova não pode ser antes de hoje.');
  });

  it('com as parcelas ainda carregando, o Salvar fica desligado e o rodapé diz por quê', async () => {
    await montar({ titulos: null, titulosCarregando: true });
    expect(botao('Salvar correção').disabled).toBe(true);
    expect(texto(document.querySelector('[data-slot="edit-footer"]'))).toContain('Carregando as parcelas…');
  });

  it('com a leitura das parcelas que falhou, o Salvar fica desligado e o rodapé diz que não deu para ler', async () => {
    await montar({ titulos: null, titulosCarregando: true, titulosErro: true });
    expect(botao('Salvar correção').disabled).toBe(true);
    expect(texto(document.querySelector('[data-slot="edit-footer"]'))).toContain('Não deu para ler as parcelas. Recarregue a página.');
  });

  it('sem o módulo, o carregamento das parcelas não trava o Salvar', async () => {
    await montar({ titulos: null, titulosCarregando: true, user: { ...appUser, tenantModules: [] }, contract: { ...contrato, adicionais: undefined, value: 2760, listValue: 2760 } });
    expect(botao('Salvar correção').disabled).toBe(false);
    expect(texto(document.querySelector('[data-slot="edit-footer"]'))).not.toContain('Carregando as parcelas');
  });

  it('a ficha avisa o modal enquanto as parcelas não chegaram, pela mesma condição com que as lê', () => {
    const ficha = readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), '../../views/LeadProfileView.jsx'), 'utf8');
    const modal = ficha.slice(ficha.indexOf('<ContractEditModal'), ficha.indexOf('/>', ficha.indexOf('<ContractEditModal')));
    expect(modal).toContain('titulosCarregando={financeiroOn && titulos === null}');
  });

  it('a regra recusando o lote vira o aviso das parcelas que mudaram', async () => {
    commitContractPatch.mockRejectedValueOnce(Object.assign(new Error('x'), { code: 'permission-denied' }));
    await montar({ titulos: [parcela('t1'), parcela('t2')] });
    await tirar();
    await salvar();
    expect(toast.error).toHaveBeenCalledWith('As parcelas mudaram. Feche e abra de novo.');
  });
});

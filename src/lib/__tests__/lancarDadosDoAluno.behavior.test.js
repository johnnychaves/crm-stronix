// @vitest-environment jsdom
// O passo "Dados do aluno" na gaveta de lançar contrato (Cadastro obrigatório).
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createElement as h, act } from 'react';
import { createRoot } from 'react-dom/client';
import { ToastContext } from '../../contexts/ToastContext.jsx';
import { GeneralConfigContext } from '../../contexts/GeneralConfigContext.jsx';
import { configDoCadastro } from '../cadastroObrigatorio.js';

vi.mock('../contractsWrites.js', () => ({ commitMatricula: vi.fn(async () => ({ titulos: [] })) }));
vi.mock('../../modals/ReceberTitulosModal.jsx', () => ({ ReceberTitulosModal: () => null }));
const { commitMatricula } = await import('../contractsWrites.js');
const { LancarContratoGaveta } = await import('../../modals/LancarContratoGaveta.jsx');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };

const toast = { show: vi.fn(), success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn(), dismiss: vi.fn() };
const appUser = { id: 'ana', name: 'Ana Souza', authUid: 'uid-ana', role: 'consultant', tenantModules: ['faltosos'] };
const lead = { id: 'l1', name: 'Rafael Moreira', status: 'Negociação', consultantId: 'ana', consultantName: 'Ana Souza', consultantAuthUid: 'uid-ana' };
const nada = Object.fromEntries(['origem', 'objetivo', 'modalidade', 'horario', 'cpf', 'nascimento', 'sexo', 'email', 'cep', 'rua', 'numero', 'complemento', 'bairro', 'professor', 'dias'].map((k) => [k, false]));

let root = null;
async function montar(cadastro) {
  const container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  const valor = { planos: [{ id: 'flow', name: 'Flow', value: 1200, durationMonths: 12, active: true, modalityIds: ['mu'] }], contratos: [], adicionais: [], modalities: [{ id: 'mu', name: 'Musculação' }], professores: [], sources: [], dores: [], cadastro };
  await act(async () => {
    root.render(h(ToastContext.Provider, { value: toast }, h(GeneralConfigContext.Provider, { value: valor },
      h(LancarContratoGaveta, { appUser, db: {}, lead, mode: 'matricula', usersList: [], onClose: vi.fn(), onDone: vi.fn() }))));
  });
  await clicar(document.body.querySelector('[role="combobox"]'));
  await clicar(document.body.querySelector('[role="option"]'));
}
afterEach(async () => {
  await act(async () => { root?.unmount(); });
  root = null;
  document.body.innerHTML = '';
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});
const botao = (t) => [...document.body.querySelectorAll('button')].find((b) => b.textContent.trim() === t);
const clicar = async (el) => { expect(el).toBeTruthy(); await act(async () => { el.click(); }); };
const campo = (nome) => document.body.querySelector(`input[name="${nome}"]`);
const digitar = async (el, v) => {
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, v);
    el.dispatchEvent(new Event('input', { bubbles: true }));
  });
};
const status = () => document.body.querySelector('[data-slot="lancar-status"]').textContent;

it('sem campo marcado, a matrícula segue como antes', async () => {
  await montar(configDoCadastro(null));
  expect(document.body.textContent).not.toContain('Dados do aluno');
});

describe('com campos marcados', () => {
  it('trava no que falta, o CEP preenche a rua, e a venda leva os dados', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, json: async () => ({ logradouro: 'Rua Padre Chagas', bairro: 'Moinhos', localidade: 'Porto Alegre', uf: 'RS' }) })));
    await montar(configDoCadastro({ cliente: { ...nada, cpf: true, cep: true, rua: true, numero: true, bairro: true } }));
    await clicar(botao('Continuar'));
    expect(status()).toBe('Falta o CPF.');
    expect(botao('Continuar').disabled).toBe(true);
    await digitar(campo('cpf'), '52998224725');
    await digitar(campo('cep'), '90570080');
    expect(campo('street').value).toBe('Rua Padre Chagas');
    expect(status()).toBe('Falta o número. Sem número, escreva S/N.');
    await digitar(campo('number'), '215');
    await clicar(botao('Continuar'));
    await clicar(botao('Continuar'));
    await clicar(botao('Configurar parcelas'));
    await clicar(botao('Lançar e receber depois'));
    expect(commitMatricula.mock.calls[0][0].leadExtra).toEqual({
      cpf: '529.982.247-25', cpfDigits: '52998224725',
      address: { cep: '90570-080', street: 'Rua Padre Chagas', number: '215', complement: '', neighborhood: 'Moinhos', city: 'Porto Alegre', state: 'RS' },
    });
  });
});

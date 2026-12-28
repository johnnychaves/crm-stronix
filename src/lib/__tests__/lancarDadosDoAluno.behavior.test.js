// @vitest-environment jsdom
// O passo "Dados do aluno" na janela de lançar contrato (Cadastro obrigatório).
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createElement as h, act } from 'react';
import { createRoot } from 'react-dom/client';
import { ToastContext } from '../../contexts/ToastContext.jsx';
import { GeneralConfigContext } from '../../contexts/GeneralConfigContext.jsx';
import { configDoCadastro } from '../cadastroObrigatorio.js';
import { botao, clicar, digitar, escolherPlano, irAte, ligado, opcao, passo, status } from './fixtures/passosDoLancar.js';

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
async function montar(cadastro, dadosDoLead = {}) {
  const container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  const valor = { planos: [{ id: 'flow', name: 'Flow', value: 1200, durationMonths: 12, active: true, modalityIds: ['mu'] }], contratos: [], adicionais: [], modalities: [{ id: 'mu', name: 'Musculação' }], professores: [], sources: [], dores: [], cadastro };
  await act(async () => {
    root.render(h(ToastContext.Provider, { value: toast }, h(GeneralConfigContext.Provider, { value: valor },
      h(LancarContratoGaveta, { appUser, db: {}, lead: { ...lead, ...dadosDoLead }, mode: 'matricula', usersList: [], onClose: vi.fn(), onDone: vi.fn() }))));
  });
  await escolherPlano('Flow');
}
afterEach(async () => {
  await act(async () => { root?.unmount(); });
  root = null;
  document.body.innerHTML = '';
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});
const campo = (nome) => document.body.querySelector(`input[name="${nome}"]`);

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
    expect(ligado(botao('Continuar'))).toBe(false);
    await digitar(campo('cpf'), '52998224725');
    await digitar(campo('cep'), '90570080');
    expect(campo('street').value).toBe('Rua Padre Chagas');
    expect(status()).toBe('Falta o número. Sem número, escreva S/N.');
    await digitar(campo('number'), '215');
    await irAte('pagamento');
    await clicar(botao('Receber depois'));
    expect(commitMatricula.mock.calls[0][0].leadExtra).toEqual({
      cpf: '529.982.247-25', cpfDigits: '52998224725',
      address: { cep: '90570-080', street: 'Rua Padre Chagas', number: '215', complement: '', neighborhood: 'Moinhos', city: 'Porto Alegre', state: 'RS' },
    });
  });

  it('o que é escolha se responde num toque, e quem é menor pela data é avisado', async () => {
    await montar(configDoCadastro({ cliente: { ...nada, nascimento: true, sexo: true, horario: true, dias: true } }));
    await irAte('dados');
    await digitar(campo('birthDate'), `${new Date().getFullYear() - 10}-01-01`);
    expect(passo().textContent).toContain('Pela data, tem menos de 18 anos.');
    await clicar(opcao('Sexo', 'Feminino'));
    await clicar(opcao('Melhor horário', 'Noite'));
    expect(status()).toBe('Escolha os dias por semana.');
    await clicar(opcao('Dias por semana', '3'));
    expect(opcao('Dias por semana', '3').getAttribute('aria-label')).toBe('3 dias por semana');
    await irAte('pagamento');
    await clicar(botao('Receber depois'));
    expect(commitMatricula.mock.calls[0][0].leadExtra).toMatchObject({ sexo: 'Feminino', melhorHorario: 'noite', diasSemana: 3 });
  });

  it('com o cadastro completo, o passo não existe', async () => {
    await montar(configDoCadastro({ cliente: { ...nada, sexo: true } }), { sexo: 'Feminino' });
    expect(document.body.textContent).not.toContain('Dados do aluno');
  });
});

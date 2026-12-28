// @vitest-environment jsdom
// O passo "Responsável pela venda" da gaveta de lançamento: só o gestor o tem, com a regra
// do ContractModal (vendaResponsavel.js): o dono do lead marcado, a lista de quem vende e
// está ativo, a troca pede o motivo, e o responsável e a troca chegam ao commitMatricula. O
// consultor vê só o aviso de que a venda vai para o dono do lead, dentro do passo Valor.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createElement as h, act } from 'react';
import { createRoot } from 'react-dom/client';
import { ToastContext } from '../../contexts/ToastContext.jsx';
import {
  botao, clicar, digitar, escolherPlano, grupo, irAte, ligado, opcao, passo, passoAtual, status,
} from './fixtures/passosDoLancar.js';
import { GeneralConfigContext } from '../../contexts/GeneralConfigContext.jsx';

vi.mock('../contractsWrites.js', () => ({ commitMatricula: vi.fn(async () => ({ titulos: [] })) }));
const { commitMatricula } = await import('../contractsWrites.js');
const { LancarContratoGaveta } = await import('../../modals/LancarContratoGaveta.jsx');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };

const toast = { show: vi.fn(), success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn(), dismiss: vi.fn() };
const gestor = { id: 'gus', name: 'Gustavo Alves', authUid: 'uid-gus', role: 'admin', tenantModules: ['faltosos'] };
const carla = { id: 'carla', name: 'Carla Dias', authUid: 'uid-carla', role: 'consultant', tenantModules: ['faltosos'] };
const ana = { id: 'ana', name: 'Ana Souza', authUid: 'uid-ana', role: 'consultant', active: true };
const bia = { id: 'bia', name: 'Bia Lima', authUid: 'uid-bia', role: 'consultant', active: true };
const prof = { id: 'pro', name: 'Paulo Prof', authUid: 'uid-pro', role: 'professor', active: true };
const usersList = [ana, bia, prof, { id: 'off', name: 'Desligada', role: 'consultant', active: false }];
const planos = [{ id: 'flow', name: 'Flow', value: 1200, durationMonths: 6, active: true, order: 1, modalityIds: ['m-pil'] }];
const lead = { id: 'l1', name: 'Rafael Moreira', status: 'Negociação', consultantId: 'ana', consultantName: 'Ana Souza', consultantAuthUid: 'uid-ana' };

let root = null;
async function montar(appUser) {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 11, 10, 10, 20));
  const container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => {
    root.render(h(ToastContext.Provider, { value: toast }, h(GeneralConfigContext.Provider, { value: { planos, contratos: [], adicionais: [], modalities: [] } },
      h(LancarContratoGaveta, { appUser, db: {}, lead, mode: 'matricula', usersList, onClose: () => {}, onDone: () => {} }))));
  });
}
afterEach(async () => {
  await act(async () => { root?.unmount(); });
  root = null;
  document.body.innerHTML = '';
  vi.useRealTimers();
  vi.clearAllMocks();
});

const VENDA = 'Responsável pela venda';
const escolhidos = () => [...grupo(VENDA).querySelectorAll('button')].filter((b) => b.getAttribute('aria-pressed') === 'true').map((b) => b.textContent.trim());
const campoDoMotivo = () => document.body.querySelector('input[maxlength="200"]');
const irAoResponsavel = async () => { await escolherPlano('Flow'); await irAte('valor'); };

describe('de quem é a venda', () => {
  it('o gestor escolhe no passo do valor; o consultor não tem a escolha', async () => {
    await montar(gestor);
    await irAoResponsavel();
    expect(grupo(VENDA)).not.toBeNull();
    await act(async () => { root.unmount(); });
    root = null;
    document.body.innerHTML = '';
    await montar(carla);
    await irAoResponsavel();
    expect(grupo(VENDA)).toBeNull();
  });

  it('mostra o dono do lead marcado e quem vende e está ativo, e o aviso de que a venda vai para ele', async () => {
    await montar(gestor);
    await irAoResponsavel();
    expect([...grupo(VENDA).querySelectorAll('button')].map((b) => b.textContent.trim())).toEqual(['Ana Souza', 'Bia Lima']);
    expect(escolhidos()).toEqual(['Ana Souza']);
    expect(document.body.textContent).toContain('Esta venda vai para a meta de Ana Souza, responsável pelo lead.');
    expect(ligado(botao('Continuar'))).toBe(true);
  });

  it('trocar pede o motivo, diz para quem a venda vai, e voltar ao dono apaga a troca', async () => {
    await montar(gestor);
    await irAoResponsavel();
    await clicar(opcao(VENDA, 'Bia Lima'));
    expect(document.body.textContent).toContain('Você está trocando o responsável pela venda: ela sai da meta de Ana Souza e vai para Bia Lima.');
    expect(status()).toBe('Escreva o motivo da troca do responsável.');
    expect(ligado(botao('Continuar'))).toBe(false);
    await clicar(botao('Continuar'));
    expect(passoAtual()).toBe('valor');
    await digitar(campoDoMotivo(), 'Ana de férias');
    expect(ligado(botao('Continuar'))).toBe(true);
    await clicar(opcao(VENDA, 'Ana Souza'));
    expect(campoDoMotivo()).toBeNull();
    expect(ligado(botao('Continuar'))).toBe(true);
  });

  it('o responsável e a troca chegam ao commitMatricula', async () => {
    await montar(gestor);
    await irAoResponsavel();
    await clicar(opcao(VENDA, 'Bia Lima'));
    await digitar(campoDoMotivo(), 'Ana de férias');
    await irAte('pagamento');
    await clicar(botao('Receber depois'));
    const a = commitMatricula.mock.calls[0][0];
    expect(a.responsavel).toEqual({ id: 'bia', name: 'Bia Lima', authUid: 'uid-bia' });
    expect(a.troca).toEqual({ deId: 'ana', deNome: 'Ana Souza', motivo: 'Ana de férias', porId: 'gus', porNome: 'Gustavo Alves' });
  });

  it('sem troca, grava o dono do lead e nenhuma troca', async () => {
    await montar(gestor);
    await irAoResponsavel();
    await irAte('pagamento');
    await clicar(botao('Receber depois'));
    const a = commitMatricula.mock.calls[0][0];
    expect(a.responsavel).toMatchObject({ id: 'ana', name: 'Ana Souza' });
    expect(a.troca).toBeNull();
  });

  it('o consultor vê só o aviso, no passo do valor, quando a venda é do lead de outra pessoa', async () => {
    await montar(carla);
    await irAoResponsavel();
    expect(passo().textContent).toContain('Esta venda vai para a meta de Ana Souza, responsável pelo lead.');
    expect(grupo(VENDA)).toBeNull();
  });

  it('o consultor dono do lead não vê aviso nenhum', async () => {
    await montar({ ...ana, tenantModules: ['faltosos'] });
    await irAoResponsavel();
    expect(document.body.textContent).not.toContain('Esta venda vai para a meta');
  });
});

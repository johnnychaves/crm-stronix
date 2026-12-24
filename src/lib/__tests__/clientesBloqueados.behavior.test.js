// @vitest-environment jsdom
// A tela Clientes bloqueados: quem a Gestão bloqueia pela parcela vencida e quem
// veio bloqueado da Next Fit. Quem vê a dívida, quem libera e o foco depois.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createElement as h, act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router';
import { configFinanceiro } from '../financeiro/config.js';
import { hojeEmBrasilia } from '../financeiro/titulos.js';
import { somarDias } from '../faltosos/dias.js';
import { ToastProvider } from '../../contexts/ToastContext.jsx';
import { GeneralConfigContext } from '../../contexts/GeneralConfigContext.jsx';
import { LeadProfileContext } from '../../contexts/LeadProfileContext.jsx';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };

const m = vi.hoisted(() => ({ leads: [], devendo: [], titulos: [], ouvinte: null }));
vi.mock('../firebase.js', () => ({ appId: 'acad', LEADS_PATH: 'leads', TITULOS_PATH: 'titulos', ASSINATURAS_PATH: 'assinaturas', INTERACTIONS_PATH: 'inter', db: {}, auth: {}, storage: {} }));
vi.mock('firebase/firestore', async (original) => ({
  ...(await original()),
  collection: (...p) => p.at(-1),
  documentId: () => 'ID',
  where: (campo) => campo,
  query: (col, ...w) => (col === 'leads' && w.includes('ID') ? 'leadsPorId' : col),
  onSnapshot: (col, ok) => {
    const lista = { leadsPorId: m.devendo, titulos: m.titulos }[col];
    if (lista) ok({ docs: lista.map((l) => ({ id: l.id, data: () => l })) });
    else if (col === 'leads') { m.ouvinte = ok; ok({ docs: m.leads.map((l) => ({ id: l.id, data: () => l })) }); } else ok({ docs: [] });
    return () => {};
  },
}));
const liberar = vi.hoisted(() => vi.fn());
vi.mock('../bloqueioNextFitWrites.js', () => ({ liberarBloqueioNextFit: liberar }));

const daGestao = vi.hoisted(() => ({ liberarBloqueio: vi.fn(), bloquearDeNovo: vi.fn() }));
vi.mock('../bloqueioInadimplenciaWrites.js', () => daGestao);

const { ClientesBloqueadosView } = await import('../../views/clientes/ClientesBloqueadosView.jsx');

const GESTORA = { id: 'ana', name: 'Ana', role: 'admin', authUid: 'a1' };
const lead = (id, valorCentavos, over = {}) => ({
  id, name: `Pessoa ${id}`, consultantAuthUid: 'd1',
  bloqueioNextFit: { ativo: true, em: '2026-12-22', devendoDesde: valorCentavos ? '2026-07-18' : null, valorCentavos }, ...over,
});
let root;
let container;
const FINANCEIRO = { ...configFinanceiro(null), pronta: true, erro: false };
const LIGADO = { ...FINANCEIRO, bloqueio: { ...FINANCEIRO.bloqueio, ligado: true } };
async function montar(appUser = GESTORA, financeiro = FINANCEIRO, contratos = []) {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => {
    root.render(h(MemoryRouter, null, h(ToastProvider, null, h(LeadProfileContext.Provider,
      { value: { openProfile: () => {}, leadHref: (id) => `/acad/ficha/${id}` } },
      h(GeneralConfigContext.Provider, { value: { financeiro } },
        h(ClientesBloqueadosView, { db: {}, appUser, contratos, contratosProntos: true, configurarHref: '/acad/configuracoes/financeiro' }))))));
  });
}
const botao = (t) => [...document.querySelectorAll('button')].filter((b) => b.textContent.trim() === t);
const clicar = (b) => act(async () => { b.click(); });
const chega = (leads) => act(async () => { m.leads = leads; m.ouvinte({ docs: leads.map((l) => ({ id: l.id, data: () => l })) }); });

beforeEach(() => { m.leads = [lead('a', 11980), lead('b', 0)]; m.devendo = []; m.titulos = []; liberar.mockReset().mockResolvedValue(); });
afterEach(async () => { await act(async () => { root?.unmount(); }); document.body.innerHTML = ''; vi.restoreAllMocks(); });

describe('Clientes bloqueados: os que vieram da Next Fit', () => {
  it('mostra a dívida do dia da lista e o Liberar', async () => {
    await montar();
    expect(container.textContent).toContain('Vieram bloqueados da Next Fit2');
    expect(container.textContent.replace(/\u00a0/g, ' ')).toContain('Devia R$ 119,80 na Next Fit, desde 18/07/2026');
    expect(container.textContent).toContain('Sem dívida na Next Fit');
    expect(container.textContent).toContain('Bloqueados por falta de assinatura');
    expect(botao('Liberar')).toHaveLength(2);
  });

  it('sem o Financeiro, a pessoa vê quem está bloqueado e não vê a dívida nem o Liberar', async () => {
    await montar({ id: 'r', name: 'Rec', role: 'consultant', authUid: 'r1', acesso: { perfilId: 'x', permissoes: ['tela.clientes'] } });
    expect(container.textContent).toContain('Pessoa a');
    expect(container.textContent).not.toContain('Devia');
    expect(botao('Liberar')).toHaveLength(0);
  });

  it('Liberar pede confirmação, grava e devolve o foco à lista', async () => {
    await montar();
    await clicar(botao('Liberar')[0]);
    expect(liberar).not.toHaveBeenCalled();
    expect(document.body.textContent).toContain('desbloqueie lá também');
    await clicar([...document.querySelectorAll('[role="dialog"] button')].find((b) => b.textContent.trim() === 'Liberar'));
    expect(liberar).toHaveBeenCalledTimes(1);
    expect(liberar.mock.calls[0][0].lead.id).toBe('a');
    await chega([lead('b', 0)]);
    await act(async () => { await new Promise((r) => { setTimeout(r, 20); }); });
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    expect(document.activeElement?.id).toBe('sec-nextfit');
  });

  it('a falha fica na janela e deixa tentar de novo', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    liberar.mockRejectedValueOnce(new Error('sem rede'));
    await montar();
    await clicar(botao('Liberar')[0]);
    const confirmar = () => [...document.querySelectorAll('[role="dialog"] button')].find((b) => b.textContent.trim() === 'Liberar');
    await clicar(confirmar());
    expect(document.querySelector('[role="dialog"]').textContent).toContain('Não foi possível liberar');
    await clicar(confirmar());
    expect(liberar).toHaveBeenCalledTimes(2);
  });

  it('o cartão recusado até a última tentativa entra na lista, com o motivo do banco', async () => {
    m.leads = [];
    const c = (id, status) => ({ id, leadId: `l-${id}`, leadName: `Pessoa ${id}`, planName: 'Clube+ Flow', status: 'ativo', recorrencia: { status, bloqueadaEm: status === 'bloqueada' ? '2026-12-20' : null, tentativa: { motivo: 'Sem limite no cartão' } } });
    await montar(GESTORA, FINANCEIRO, [c('fim', 'bloqueada'), c('tenta', 'recusada')]);
    expect(container.textContent).toContain('Bloqueados por cartão recusado1');
    expect(container.textContent).toContain('Pessoa fim');
    expect(container.textContent).toContain('Sem limite no cartão');
    expect(container.textContent).not.toContain('Pessoa tenta');
    expect(container.textContent).not.toContain('Ninguém bloqueado.');
  });

  it('sem ninguém marcado, a tela é a de antes', async () => {
    m.leads = [];
    await montar();
    expect(container.textContent).not.toContain('Vieram bloqueados da Next Fit');
    expect(container.textContent).toContain('Ninguém bloqueado.');
  });
});

describe('Clientes bloqueados: o bloqueio da Gestão', () => {
  const HOJE = hojeEmBrasilia();
  const devendo = () => {
    m.leads = [];
    m.devendo = [{ id: 'd', name: 'Pessoa d' }, { id: 's', name: 'Pessoa s', bloqueioLiberado: { ate: somarDias(HOJE, 2), motivo: 'Paga na sexta' } }];
    m.titulos = [
      { id: 't1', leadId: 'd', status: 'aberto', vencimento: somarDias(HOJE, -9), valorCentavos: 119890 },
      { id: 't2', leadId: 's', status: 'aberto', vencimento: somarDias(HOJE, -20), valorCentavos: 10000 },
      { id: 't3', leadId: 'folga', status: 'aberto', vencimento: somarDias(HOJE, -3), valorCentavos: 10000 },
    ];
  };
  const secao = () => document.getElementById('sec-devendo').closest('section');

  it('desligado, diz que ninguém é bloqueado e leva à configuração', async () => {
    devendo();
    await montar();
    expect(container.textContent).toContain('O bloqueio por inadimplência está desligado');
    expect(container.textContent).not.toContain('Pessoa d');
    expect(container.querySelector('a[href="/acad/configuracoes/financeiro"]').textContent).toBe('Ligar o bloqueio');
  });

  it('ligado, lista quem passou da folga e quem está liberado, e não quem está nela', async () => {
    devendo();
    await montar(GESTORA, LIGADO);
    const texto = secao().textContent.replace(/\u00a0/g, ' ');
    expect(texto).toContain('Pessoa d');
    expect(texto).toContain('R$ 1.198,90');
    expect(texto).toContain('Pessoa s');
    expect(texto).toContain('Paga na sexta');
    expect(container.textContent).not.toContain('Pessoa folga');
  });

  it('liberar por alguns dias pede o motivo e grava; bloquear de novo grava na hora', async () => {
    devendo();
    await montar(GESTORA, LIGADO);
    await clicar(botao('Liberar por alguns dias')[0]);
    const janela = () => document.querySelector('[role="dialog"]');
    const confirmar = () => [...janela().querySelectorAll('button')].find((b) => b.textContent.startsWith('Liberar até'));
    await clicar(confirmar());
    expect(daGestao.liberarBloqueio).not.toHaveBeenCalled();
    const area = janela().querySelector('textarea');
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(area, 'Paga na sexta');
      area.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await clicar(confirmar());
    expect(daGestao.liberarBloqueio).toHaveBeenCalledWith(expect.objectContaining({ ate: somarDias(HOJE, 3), motivo: 'Paga na sexta', lead: expect.objectContaining({ id: 'd' }) }));
    await clicar(botao('Bloquear de novo')[0]);
    expect(daGestao.bloquearDeNovo).toHaveBeenCalledWith(expect.objectContaining({ lead: expect.objectContaining({ id: 's' }) }));
  });
});

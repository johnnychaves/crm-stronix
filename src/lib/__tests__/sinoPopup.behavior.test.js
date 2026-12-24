// @vitest-environment jsdom
// O sino e o pop-up dos avisos na tela: o que chega com o sistema aberto
// aparece e some sozinho, o sino aberto não deixa pop-up por cima, o resumo das
// parcelas sai uma vez por dia e o "Marcar como lidas" passa os ids.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { createElement as h, act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router';

vi.mock('../firebase.js', () => ({ db: {}, auth: {}, appId: 'acad' }));
const { NotificationBell } = await import('../../components/layout/NotificationBell.jsx');
const { LeadProfileContext } = await import('../../contexts/LeadProfileContext.jsx');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };

const consultor = { id: 'c1', authUid: 'c1', role: 'consultant', tenantModules: ['faltosos'] };
const HOJE = '2026-12-24';
const indicado = (id, min = 1) => ({ id, name: `Lead ${id}`, referralVia: 'link', referredByName: 'Maria', consultantId: 'c1', createdAt: new Date(Date.now() - min * 60_000) });
const parcela = { id: 'a-vencer:t1', tituloId: 't1', nome: 'Ana', rotulo: 'Entrada', valorCentavos: 10000, vencimento: HOJE, href: '/acad/ficha/l1/financeiro' };

let root; let container;
const desenhar = (props) => act(async () => {
  root.render(h(MemoryRouter, null, h(LeadProfileContext.Provider, { value: { openProfile: () => {}, leadHref: (id) => `/acad/ficha/${id}`, from: null } },
    h(NotificationBell, { appUser: consultor, tenantId: 'acad', leads: [], handoffLeads: [], cancelamentos: [], seenIds: [], lastSeenReferralsAt: 0, ...props }))));
});
const banners = () => [...document.querySelectorAll('.aviso-banner')];
const sino = () => document.getElementById('sino-avisos');
const andar = (ms) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });

beforeEach(() => {
  vi.useFakeTimers({ now: new Date(2026, 11, 24, 12, 0) });
  localStorage.clear(); sessionStorage.clear();
  container = document.createElement('div'); document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(async () => {
  await act(async () => { root.unmount(); });
  document.body.innerHTML = '';
  vi.useRealTimers();
});

describe('o pop-up', () => {
  it('a indicação que chega aparece, some em 6 segundos e não volta', async () => {
    await desenhar();
    expect(banners()).toHaveLength(0);
    const leads = [indicado('a')];
    await desenhar({ leads });
    expect(banners()[0].textContent).toContain('Maria indicou Lead a.');
    expect(sino().getAttribute('aria-label')).toBe('Notificações, 1 sem ler');
    await andar(5800);
    expect(banners()).toHaveLength(1);
    await andar(400);
    await andar(400); // a saída
    expect(banners()).toHaveLength(0);
    // O sino continua contando: sair da tela não é ler.
    await desenhar({ leads: [...leads] });
    expect(banners()).toHaveLength(0);
    expect(sino().getAttribute('aria-label')).toBe('Notificações, 1 sem ler');
  });

  it('com o mouse em cima ele não some', async () => {
    await desenhar({ leads: [indicado('a')] });
    await act(async () => { banners()[0].dispatchEvent(new MouseEvent('mouseover', { bubbles: true })); });
    await andar(20_000);
    expect(banners()).toHaveLength(1);
  });

  const evento = (alvo, tipo, opcoes) => act(async () => { alvo.dispatchEvent(new (tipo.startsWith('focus') ? FocusEvent : MouseEvent)(tipo, { bubbles: true, cancelable: true, ...opcoes })); });

  it('tirar o mouse não solta o aviso que está com o foco', async () => {
    await desenhar({ leads: [indicado('a')] });
    const link = banners()[0].querySelector('a');
    await act(async () => { link.focus(); });
    await evento(banners()[0], 'mouseover');
    await evento(banners()[0], 'mouseout', { relatedTarget: document.body });
    await andar(20_000);
    expect(banners()).toHaveLength(1);
    await act(async () => { link.blur(); });
    await andar(6200);
    await andar(400);
    expect(banners()).toHaveLength(0);
  });

  it('a indicação que entra no grupo conta os 6 segundos de novo', async () => {
    const tres = ['a', 'b', 'c'].map((id) => indicado(id));
    await desenhar({ leads: tres });
    await andar(5000);
    await desenhar({ leads: [indicado('d', 0), ...tres] });
    expect(banners()[0].textContent).toContain('4 novas indicações');
    await andar(5000);
    expect(banners()).toHaveLength(1);
  });

  it('a que chega com o grupo saindo da tela não sai junto', async () => {
    const tres = ['a', 'b', 'c'].map((id) => indicado(id));
    await desenhar({ leads: tres });
    await act(async () => { banners()[0].querySelector('button[aria-label^="Fechar"]').click(); });
    await desenhar({ leads: [indicado('d', 0), ...tres] });
    await andar(400);
    expect(banners()).toHaveLength(1);
    expect(banners()[0].textContent).toContain('Lead d');
  });

  it('clicar nele não tira o foco de onde a pessoa está', async () => {
    await desenhar({ leads: [indicado('a')] });
    const apertar = new MouseEvent('mousedown', { bubbles: true, cancelable: true });
    await act(async () => { banners()[0].querySelector('button').dispatchEvent(apertar); });
    expect(apertar.defaultPrevented).toBe(true);
  });

  it('diz há quanto tempo chegou', async () => {
    await desenhar({ leads: [indicado('a', 4)] });
    expect(banners()[0].textContent).toContain('há 4 min');
  });

  it('a indicação antiga fica só no sino', async () => {
    await desenhar({ leads: [indicado('a', 60)] });
    expect(banners()).toHaveLength(0);
    expect(sino().getAttribute('aria-label')).toContain('1 sem ler');
  });

  it('o resumo das parcelas sai uma vez por dia, e só com os contratos lidos', async () => {
    const avisosNovos = { hoje: HOJE, aVencer: [parcela], parcelas: [] };
    await desenhar({ avisosNovos });
    await andar(3000);
    expect(banners()).toHaveLength(0);
    await desenhar({ avisosNovos, parcelasProntas: true });
    await andar(1600);
    expect(banners()[0].textContent).toContain('1 parcela vence hoje');
    expect(banners()[0].querySelector('a').getAttribute('href')).toContain('/acad/financeiro/a-receber');
    await andar(6200);
    await andar(400);
    await desenhar({ avisosNovos: { ...avisosNovos, aVencer: [{ ...parcela }] }, parcelasProntas: true });
    await andar(3000);
    expect(banners()).toHaveLength(0);
  });
});

describe('o sino', () => {
  it('aberto, mostra a lista, tira o pop-up e marca como lidas com os ids', async () => {
    const onMarkAllSeen = vi.fn();
    await desenhar({ leads: [indicado('a')], avisosNovos: { hoje: HOJE, aVencer: [parcela], parcelas: [] }, onMarkAllSeen });
    expect(banners()).toHaveLength(1);
    await act(async () => { sino().click(); });
    expect(banners()).toHaveLength(0);
    const painel = document.querySelector('[role="dialog"]');
    expect([...painel.querySelectorAll('h3')].map((x) => x.textContent)).toEqual(['Parcelas', 'Indicações']);
    expect(painel.textContent).not.toMatch(/novidade/i);
    await act(async () => { [...painel.querySelectorAll('button')].find((b) => b.textContent === 'Marcar como lidas').click(); });
    expect(onMarkAllSeen).toHaveBeenCalledWith(['a-vencer:t1']);
  });
});

// @vitest-environment jsdom
// A aba Cobrar (spec 2026-12-01, "Aba Cobrar"): o Agora com a frase, o
// contrato e quem vendeu; o Agora parado enquanto o item existe; a linha da
// fila que traz o item; o Pular; as ações; o Conversar com a mensagem pronta;
// a fila vazia.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createElement as h, act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router';
import { ToastContext } from '../../contexts/ToastContext.jsx';
import { LeadProfileContext } from '../../contexts/LeadProfileContext.jsx';
import { CobrarAba } from '../../views/financeiro/CobrarAba.jsx';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };

const HOJE = '2026-12-01';
const toast = { show: vi.fn(), success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn(), dismiss: vi.fn() };
const PERFIL = { openProfile: () => {}, leadHref: (id) => `/acad/ficha/${id}`, from: 'financeiro' };
const contratosById = new Map([
  ['k1', { id: 'k1', planName: 'Clube+ Flow', consultantId: 'u1', consultantName: 'Ana Souza' }],
  ['k2', { id: 'k2', planName: 'Clube+ Start', consultantId: 'u2', consultantName: 'Bruno Lima' }],
]);
const leadsById = new Map([
  ['l1', { id: 'l1', name: 'Carla Menezes', whatsapp: '51999990001' }],
  ['l2', { id: 'l2', name: 'Diego Ramos', whatsapp: '51999990002' }],
  ['l3', { id: 'l3', name: 'Paula Teixeira', whatsapp: '' }],
  ['l4', { id: 'l4', name: 'Renato Alves', whatsapp: '51999990004' }],
]);
const t1 = { id: 't1', leadId: 'l1', contratoId: 'k1', rotulo: '3 de 10', ordem: 3, valorCentavos: 27390, vencimento: '2026-11-10', status: 'aberto' };
const t2 = { id: 't2', leadId: 'l2', contratoId: 'k2', rotulo: '5 de 10', ordem: 5, valorCentavos: 12088, vencimento: '2026-11-15', status: 'aberto' };
const t3 = { id: 't3', leadId: 'l3', contratoId: null, rotulo: 'Avulsa', ordem: 1, descricao: 'Reavaliação física', criadoPorId: 'u1', criadoPorNome: 'Ana Souza', valorCentavos: 6900, vencimento: '2026-11-20', status: 'aberto' };
const t4 = { id: 't4', leadId: 'l4', contratoId: 'k2', rotulo: '2 de 10', ordem: 2, valorCentavos: 21890, vencimento: '2026-11-01', status: 'aberto' };
const item = (t, dias) => ({ chave: `${t.leadId}:${t.contratoId ?? 'avulsa'}`, leadId: t.leadId, contratoId: t.contratoId, titulos: [t], totalCentavos: t.valorCentavos, maisAntigo: t.vencimento, diasAtraso: dias });
const FILA = [item(t1, 21), item(t2, 16), item(t3, 11)];

let root = null;
const onAcao = vi.fn();
const arvore = (props) => h(MemoryRouter, null, h(ToastContext.Provider, { value: toast }, h(LeadProfileContext.Provider, { value: PERFIL },
  h(CobrarAba, { fila: FILA, leadsById, contratosById, hoje: HOJE, appUser: { id: 'g', role: 'admin' }, caixaHoje: null, semana: { centavos: 39390, qtd: 2 }, onAcao, ...props }))));
async function montar(props) {
  root = createRoot(document.body.appendChild(document.createElement('div')));
  await act(async () => { root.render(arvore(props)); });
}
const renderizar = (props) => act(async () => { root.render(arvore(props)); });
afterEach(async () => { await act(async () => { root?.unmount(); }); root = null; document.body.innerHTML = ''; vi.restoreAllMocks(); vi.clearAllMocks(); });

const agora = () => document.body.querySelector('section[aria-label^="Agora"]');
const botao = (texto, dentro = document.body) => [...dentro.querySelectorAll('button')].find((b) => b.textContent.trim().startsWith(texto)) || null;
// A linha da fila começa pelas iniciais da foto, fora da leitura de tela.
const naFila = (nome) => [...document.body.querySelectorAll('[data-linha]')].find((b) => b.textContent.includes(nome));
const clicar = async (el) => { await act(async () => { el.click(); }); };
const abrirConversar = async () => {
  const gatilho = botao('Conversar', agora());
  await act(async () => { gatilho.focus(); gatilho.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); });
};
// Link, vencimento e renegociação moram nos três pontinhos, e a ação roda depois de o menu fechar.
const peloMenu = async (texto) => {
  const gatilho = agora().querySelector('[aria-label^="Mais ações de"]');
  await act(async () => { gatilho.focus(); gatilho.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); });
  await clicar(itemDoMenu(texto));
  await act(async () => { await new Promise((r) => { setTimeout(r, 20); }); });
};
const itemDoMenu = (texto) => [...document.body.querySelectorAll('[role="menuitem"]')].find((i) => i.textContent.includes(texto));

describe('aba Cobrar', () => {
  it('o Agora é o atraso mais antigo, com a frase, o contrato, o vencimento e quem vendeu', async () => {
    await montar();
    const t = agora().textContent;
    expect(t).toContain('Agora · 1 de 3');
    expect(t).toContain('Carla Menezes');
    expect(t).toContain('venceu há 21 dias');
    expect(t).toContain('Clube+ Flow · 3 de 10');
    expect(t).toContain('venceu 10/11');
    expect(t).toContain('vendida por Ana Souza');
    expect(agora().querySelector('a').getAttribute('href')).toBe('/acad/ficha/l1/financeiro');
  });

  it('a fila Depois traz os outros, e a linha leva o item ao Agora', async () => {
    await montar();
    const depois = document.body.querySelector('section[aria-labelledby]');
    expect(depois.textContent).toContain('Diego Ramos');
    expect(depois.textContent).toContain('há 16 dias');
    expect(depois.textContent).toContain('R$ 120,88');
    await clicar(naFila('Diego Ramos'));
    expect(agora().textContent).toContain('Diego Ramos');
    expect(document.activeElement).toBe(agora());
  });

  it('o Agora fica parado quando chega um atraso mais antigo, e troca quando o item sai', async () => {
    await montar();
    await clicar(naFila('Diego Ramos'));
    await renderizar({ fila: [item(t4, 30), ...FILA] });
    expect(agora().textContent).toContain('Diego Ramos');
    await renderizar({ fila: [item(t4, 30), item(t1, 21), item(t3, 11)] });
    expect(agora().textContent).toContain('Renato Alves');
  });

  it('Pular manda o item para o fim da fila', async () => {
    await montar();
    await clicar(botao('Pular', agora()));
    expect(agora().textContent).toContain('Diego Ramos');
    const nomes = [...document.body.querySelectorAll('section[aria-labelledby] li')].map((li) => li.textContent);
    expect(nomes.at(-1)).toContain('Carla Menezes');
  });

  it('Pular fica no próximo da ordem mesmo se a fila muda no mesmo instante', async () => {
    await montar();
    const pular = botao('Pular', agora());
    await act(async () => { pular.click(); root.render(arvore({ fila: [item(t4, 30), ...FILA] })); });
    expect(agora().textContent).toContain('Diego Ramos');
  });

  it('o item do Agora que sai da fila sem ação nela leva o foco ao Agora novo', async () => {
    await montar();
    expect(agora().textContent).toContain('Carla Menezes');
    await renderizar({ fila: [item(t2, 16), item(t3, 11)] });
    expect(agora().textContent).toContain('Diego Ramos');
    expect(document.activeElement).toBe(agora());
    expect(agora().className).toContain('meta-entra');
  });

  it('a fila que muda com o foco em outro lugar (um filtro) não rouba o foco', async () => {
    await montar();
    const fora = document.body.appendChild(document.createElement('button'));
    fora.focus();
    await renderizar({ fila: [item(t2, 16), item(t3, 11)] });
    expect(agora().textContent).toContain('Diego Ramos');
    expect(document.activeElement).toBe(fora);
  });

  it('o último item que sai leva o foco ao bloco vazio, e não ao body', async () => {
    await montar({ fila: [item(t1, 21)] });
    await renderizar({ fila: [] });
    const vazio = [...document.body.querySelectorAll('section')].find((s) => s.textContent.includes('Ninguém em atraso.'));
    expect(document.activeElement).toBe(vazio);
  });

  it('as ações levam o item, com a vencida mais antiga e todas as vencidas marcadas', async () => {
    const t1b = { ...t1, id: 't1b', rotulo: '4 de 10', ordem: 4, vencimento: '2026-11-25' };
    await montar({ fila: [{ ...item(t1, 21), titulos: [t1b, t1], totalCentavos: 54780 }] });
    await clicar(botao('Receber', agora()));
    expect(onAcao).toHaveBeenLastCalledWith({ tipo: 'receber', leadId: 'l1', contratoId: 'k1', tituloId: 't1', marcados: ['t1b', 't1'] });
    await peloMenu('Trocar vencimento');
    expect(onAcao.mock.lastCall[0]).toMatchObject({ tipo: 'trocar', tituloId: 't1' });
    await peloMenu('Renegociar');
    expect(onAcao.mock.lastCall[0]).toMatchObject({ tipo: 'renegociar', marcados: ['t1b', 't1'] });
  });

  it('a avulsa não tem Renegociar e mostra a descrição', async () => {
    await montar({ fila: [item(t3, 11)] });
    expect(agora().textContent).toContain('Reavaliação física (avulsa)');
    const gatilho = agora().querySelector('[aria-label^="Mais ações de"]');
    await act(async () => { gatilho.focus(); gatilho.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); });
    expect(itemDoMenu('Trocar vencimento')).toBeTruthy();
    expect(itemDoMenu('Renegociar')).toBeUndefined();
    expect(botao('Pular', agora())).toBeNull();
  });

  it('o Conversar abre o WhatsApp com a mensagem pronta; sem Stronizap a opção fica apagada', async () => {
    const abrir = vi.spyOn(window, 'open').mockImplementation(() => null);
    await montar();
    await abrirConversar();
    expect(itemDoMenu('Stronizap').getAttribute('aria-disabled')).toBe('true');
    await clicar(itemDoMenu('WhatsApp'));
    const url = abrir.mock.calls[0][0];
    expect(url.startsWith('https://wa.me/5551999990001?text=')).toBe(true);
    expect(decodeURIComponent(url)).toContain('Oi, Carla!');
    expect(decodeURIComponent(url)).toContain('Clube+ Flow');
  });

  it('com o Stronizap conectado, ele abre o /chamar com a mensagem', async () => {
    const abrir = vi.spyOn(window, 'open').mockImplementation(() => null);
    await montar({ appUser: { id: 'g', role: 'admin', tenantZap: true } });
    await abrirConversar();
    await clicar(itemDoMenu('Stronizap'));
    expect(abrir.mock.calls[0][0].startsWith('https://stronizap.com.br/chamar/5551999990001?texto=')).toBe(true);
  });

  it('cliente sem WhatsApp avisa em vez de abrir', async () => {
    const abrir = vi.spyOn(window, 'open').mockImplementation(() => null);
    await montar({ fila: [item(t3, 11)] });
    await abrirConversar();
    await clicar(itemDoMenu('WhatsApp'));
    expect(abrir).not.toHaveBeenCalled();
    expect(toast.warning).toHaveBeenCalledWith('Paula Teixeira está sem WhatsApp cadastrado.');
  });

  it('fila vazia diz que ninguém está em atraso e o que vence na semana; carregando também diz', async () => {
    await montar({ fila: [] });
    expect(document.body.textContent).toContain('Ninguém em atraso.');
    expect(document.body.textContent).toContain('Vence esta semana: R$ 393,90 em 2 parcelas.');
    await renderizar({ fila: null });
    expect(document.body.textContent).toContain('Carregando a fila…');
  });

  it('com erro de leitura, a fila e o caixa dizem que não deu para ler, em vez de carregar para sempre', async () => {
    await montar({ fila: null, erro: true, erroCaixa: true });
    expect(document.body.textContent).toContain('Não deu para ler a fila. Recarregue a página.');
    expect(document.body.textContent).toContain('Não deu para ler o caixa. Recarregue a página.');
    expect(document.body.textContent).not.toContain('Carregando');
  });

  it('o vencimento de outro ano leva o ano', async () => {
    const velho = { ...t1, vencimento: '2025-11-10' };
    await montar({ fila: [item(velho, 386)] });
    expect(agora().textContent).toContain('venceu 10/11/2025');
  });

  it('o Depois mostra 50 por vez, e o Mostrar mais leva o foco ao primeiro novo', async () => {
    const muitos = Array.from({ length: 61 }, (_, i) => item({ ...t1, id: `x${i}`, leadId: `x${i}`, contratoId: `c${i}` }, 100 - i));
    await montar({ fila: muitos });
    const linhas = () => document.body.querySelectorAll('[data-linha]');
    expect(linhas().length).toBe(50);
    const mais = botao('Mostrar mais');
    expect(mais.textContent).toContain('Mostrar mais 10');
    await clicar(mais);
    expect(linhas().length).toBe(60);
    expect(botao('Mostrar mais')).toBeNull();
    expect(document.activeElement).toBe(document.body.querySelector('[data-linha="50"]'));
  });
});

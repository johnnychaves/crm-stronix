// @vitest-environment jsdom
// A aba A receber (spec 2026-12-01, "Aba A receber"): os títulos em aberto do
// período por dia, com o total do dia; a linha com cliente, contrato ou
// descrição, quem vendeu e valor; o Receber e o menu ⋯ (Cancelar só do
// gestor, Renegociar só em contrato); o período por atalho ou intervalo.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createElement as h, act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router';
import { LeadProfileContext } from '../../contexts/LeadProfileContext.jsx';
import { cortarGrupos, janelaAReceber } from '../financeiro/telaFinanceiro.js';
import { agruparPorVencimento } from '../financeiro/cobranca.js';
import { AReceberAba } from '../../views/financeiro/AReceberAba.jsx';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };

const HOJE = '2026-12-01';
const PERFIL = { openProfile: () => {}, leadHref: (id) => `/acad/ficha/${id}`, from: 'financeiro' };
const contratosById = new Map([
  ['k1', { id: 'k1', planName: 'Clube+ Flow', consultantId: 'u1', consultantName: 'Ana Souza' }],
  ['k2', { id: 'k2', planName: 'Clube+ Start', consultantId: 'u2', consultantName: 'Bruno Lima' }],
]);
const leadsById = new Map([['l1', { id: 'l1', name: 'Carla Menezes' }], ['l2', { id: 'l2', name: 'Diego Ramos' }], ['l3', { id: 'l3', name: 'Lara Souto' }]]);
const a1 = { id: 'a1', leadId: 'l1', contratoId: 'k1', rotulo: '4 de 10', valorCentavos: 27390, vencimento: '2026-12-01', status: 'aberto' };
const a2 = { id: 'a2', leadId: 'l2', contratoId: 'k2', rotulo: '6 de 10', valorCentavos: 12088, vencimento: '2026-12-02', status: 'aberto' };
const a3 = { id: 'a3', leadId: 'l3', contratoId: null, rotulo: 'Avulsa', descricao: 'Camiseta STRONIX', criadoPorId: 'u1', criadoPorNome: 'Ana Souza', valorCentavos: 6000, vencimento: '2026-12-04', status: 'aberto' };

let root = null;
const onAcao = vi.fn();
const onPeriodo = vi.fn();
const onIntervalo = vi.fn();
// Os grupos vêm cortados da casca (cortarGrupos), como na tela.
const arvore = (props = {}) => {
  const titulos = 'titulos' in props ? props.titulos : [a1, a2, a3];
  const corte = titulos ? cortarGrupos(agruparPorVencimento(titulos, HOJE), props.limite ?? 50) : null;
  return h(MemoryRouter, null, h(LeadProfileContext.Provider, { value: PERFIL },
    h(AReceberAba, { janela: janelaAReceber({}, HOJE), onPeriodo, onIntervalo, leadsById, contratosById, appUser: { id: 'c', role: 'consultant' }, onAcao, ...props, titulos, grupos: corte?.grupos ?? null, ocultos: corte?.ocultos ?? 0 })));
};
async function montar(props) {
  root = createRoot(document.body.appendChild(document.createElement('div')));
  await act(async () => { root.render(arvore(props)); });
}
afterEach(async () => { await act(async () => { root?.unmount(); }); root = null; document.body.innerHTML = ''; vi.clearAllMocks(); });
const botao = (texto) => [...document.body.querySelectorAll('button')].find((b) => b.textContent.trim().startsWith(texto)) || null;
const clicar = async (el) => { await act(async () => { el.click(); }); };
const esperar = async () => { await act(async () => { await new Promise((r) => setTimeout(r, 20)); }); };
const abrirMenu = async (rotulo) => {
  const g = document.body.querySelector(`[aria-label="${rotulo}"]`);
  await act(async () => { g.focus(); g.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); });
};
const itemDoMenu = (texto) => [...document.body.querySelectorAll('[role="menuitem"]')].find((x) => x.textContent.includes(texto)) || null;
const setValor = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
const digitar = async (input, v) => { await act(async () => { setValor.call(input, v); input.dispatchEvent(new Event('input', { bubbles: true })); }); };

describe('aba A receber', () => {
  it('agrupa por dia com o total, e cada linha diz cliente, contrato, quem vendeu e valor', async () => {
    await montar();
    const t = document.body.textContent;
    expect(t).toContain('Hoje, 01/12');
    expect(t).toContain('Amanhã, 02/12');
    expect(t).toContain('Carla Menezes');
    expect(t).toContain('Clube+ Flow · 4 de 10');
    expect(t).toContain('Bruno Lima');
    expect(t).toContain('Camiseta STRONIX (avulsa)');
    expect(t).toContain('R$ 273,90');
    expect(t).toContain('3 parcelas, R$ 454,78');
  });

  it('o Receber da linha leva o título', async () => {
    await montar();
    await clicar(botao('Receber'));
    expect(onAcao).toHaveBeenCalledWith({ tipo: 'receber', leadId: 'l1', contratoId: 'k1', tituloId: 'a1', marcados: ['a1'] });
  });

  it('o menu do consultor não tem Cancelar; a avulsa não tem Renegociar', async () => {
    await montar();
    await abrirMenu('Mais ações da parcela 4 de 10 de Carla Menezes');
    expect(itemDoMenu('Renegociar')).not.toBeNull();
    expect(itemDoMenu('Abrir ficha').getAttribute('href')).toBe('/acad/ficha/l1/financeiro');
    expect(itemDoMenu('Cancelar parcela')).toBeNull();
    await act(async () => { document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); });
    await abrirMenu('Mais ações da cobrança Camiseta STRONIX de Lara Souto');
    expect(itemDoMenu('Renegociar')).toBeNull();
  });

  it('a avulsa sem descrição diz "a cobrança avulsa" no leitor de tela', async () => {
    await montar({ titulos: [{ ...a3, descricao: '' }] });
    expect(botao('Receber').textContent).toBe('Receber a cobrança avulsa de Lara Souto');
    expect(document.body.querySelector('[aria-label="Mais ações da cobrança avulsa de Lara Souto"]')).not.toBeNull();
  });

  it('a avulsa com descrição diz "a cobrança" e o nome dela no leitor de tela', async () => {
    await montar({ titulos: [a3] });
    expect(botao('Receber').textContent).toBe('Receber a cobrança Camiseta STRONIX de Lara Souto');
  });

  it('o gestor cancela pelo menu, e a ação chega depois de o menu fechar', async () => {
    await montar({ appUser: { id: 'g', role: 'admin' } });
    await abrirMenu('Mais ações da parcela 4 de 10 de Carla Menezes');
    await clicar(itemDoMenu('Cancelar parcela'));
    await esperar();
    expect(onAcao).toHaveBeenCalledWith(expect.objectContaining({ tipo: 'cancelar', tituloId: 'a1' }));
  });

  it('o período troca pelo atalho, e o intervalo só aplica quando vale', async () => {
    await montar();
    await clicar(document.body.querySelector('[aria-label="Vence"]'));
    await clicar([...document.body.querySelectorAll('[role="menuitemradio"]')].find((b) => b.textContent.includes('Este mês')));
    expect(onPeriodo).toHaveBeenCalledWith('mes');
    await clicar(document.body.querySelector('[aria-label="Vence"]'));
    const [de, ate] = document.body.querySelectorAll('input[type="date"]');
    await digitar(de, '2026-12-01');
    await digitar(ate, '2027-04-01');
    expect(document.body.textContent).toContain('O período vai até 92 dias.');
    await clicar(botao('Aplicar'));
    expect(onIntervalo).not.toHaveBeenCalled();
    await digitar(ate, '2026-12-31');
    await clicar(botao('Aplicar'));
    expect(onIntervalo).toHaveBeenCalledWith('2026-12-01', '2026-12-31');
  });

  it('nada no período e carregando dizem isso', async () => {
    await montar({ titulos: [] });
    expect(document.body.textContent).toContain('Nada vence neste período.');
    await act(async () => { root.unmount(); });
    await montar({ titulos: null });
    expect(document.body.textContent).toContain('Carregando as parcelas…');
  });

  it('o Aplicar com as duas datas vazias diz o que falta', async () => {
    await montar();
    await clicar(document.body.querySelector('[aria-label="Vence"]'));
    const status = () => document.body.querySelector('form [role="status"]').textContent;
    expect(status()).toBe('');
    await clicar(botao('Aplicar'));
    expect(status()).toBe('Escolha as duas datas.');
    expect(onIntervalo).not.toHaveBeenCalled();
  });

  it('com erro de leitura, diz que não deu para ler em vez de carregar para sempre', async () => {
    await montar({ titulos: null, erro: true });
    expect(document.body.textContent).toContain('Não deu para ler as parcelas. Recarregue a página.');
    expect(document.body.textContent).not.toContain('Carregando as parcelas…');
  });

  it('mostra 50 parcelas por vez, e o Mostrar mais pede outras e leva o foco à primeira nova', async () => {
    const muitas = Array.from({ length: 60 }, (_, i) => ({ ...a1, id: `m${i}`, valorCentavos: 10000 - i }));
    const onMais = vi.fn();
    await montar({ titulos: muitas, onMais });
    expect(document.body.querySelectorAll('tbody tr').length).toBe(50);
    expect(document.body.textContent).toContain('60 parcelas');
    const mais = botao('Mostrar mais');
    expect(mais.textContent).toContain('Mostrar mais 10');
    await clicar(mais);
    expect(onMais).toHaveBeenCalledTimes(1);
    await act(async () => { root.render(arvore({ titulos: muitas, onMais, limite: 100 })); });
    expect(document.body.querySelectorAll('tbody tr').length).toBe(60);
    expect(botao('Mostrar mais')).toBeNull();
    expect(document.activeElement).toBe(document.body.querySelector('[data-linha="50"] a'));
  });
});

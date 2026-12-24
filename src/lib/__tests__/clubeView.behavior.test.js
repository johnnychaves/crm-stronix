// @vitest-environment jsdom
// A tela Clube da Gestão: a recepção entrega pelo código, quem cuida do clube
// mexe nos prêmios e em como o aluno ganha, e o Pix só se marca depois da
// confirmação. Pontos e dinheiro passam pelo servidor.
import { act, createElement as h } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };
Element.prototype.scrollIntoView ??= () => {};

const s = vi.hoisted(() => ({ clube: null, resumo: null }));
const w = vi.hoisted(() => ({ chamar: vi.fn(async () => ({ ok: true })), ligar: vi.fn(async () => {}), config: vi.fn(async () => {}), premio: vi.fn(async () => 'x'), excluir: vi.fn(async () => {}), reler: vi.fn() }));
vi.mock('../firebase.js', () => ({ appId: 'acad', db: {}, auth: {} }));
vi.mock('../../hooks/useClube.js', () => ({ useClube: () => s.clube, useResumoDoClube: () => ({ ...s.resumo, reler: w.reler }), chamarClube: w.chamar }));
vi.mock('../../hooks/useLeadsPorId.js', () => ({ useLeadsPorId: () => new Map([['l1', { id: 'l1', name: 'Mariana Teixeira', whatsapp: '51999990001' }]]) }));
vi.mock('../clubeWrites.js', () => ({ ligarClube: w.ligar, salvarConfigDoClube: w.config, salvarPremio: w.premio, excluirPremio: w.excluir }));

const { ToastContext } = await import('../../contexts/ToastContext.jsx');
const { GeneralConfigContext } = await import('../../contexts/GeneralConfigContext.jsx');
const { ClubeView } = await import('../../views/clube/ClubeView.jsx');
const { configDoClube } = await import('../clube/config.js');
const { premiosDe } = await import('../clube/premios.js');

const toast = { show: vi.fn(), success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn(), dismiss: vi.fn() };
const GESTOR = { id: 'g1', authUid: 'u1', role: 'admin', tenantId: 'acad', tenantModules: ['faltosos'] };
const RECEPCAO = { ...GESTOR, id: 'c1', role: 'consultant' };
const CUIDA = { ...RECEPCAO, acesso: { permissoes: ['clube.entregar', 'clube.montar'], atende: true } };
const MODALIDADES = [{ id: 'm1', name: 'Musculação' }, { id: 'm2', name: 'Natação' }];
const PLANOS = [
  { id: 'start', name: 'Plano Start', durationMonths: 12, value: 1308, modalityIds: ['m1'] }, { id: 'flex', name: 'Plano Flex', durationMonths: 1, value: 199, modalityIds: ['m1'] },
  { id: 'nado', name: 'Plano Nado', durationMonths: 12, value: 1200, modalityIds: ['m2'] }, { id: 'velho', name: 'Plano Velho', durationMonths: 12, value: 900, modalityIds: ['m1'], active: false },
];
const LIGADO = { ligada: true, desde: '2026-12-01' };
const abertos = [
  { id: 'r1', leadId: 'l1', nome: 'Mariana Teixeira', premioId: 'pronto-agua-sem-gas', premioNome: 'Água sem gás', desenho: 'agua', pontos: 50, codigo: '4821', status: 'aberto', dia: '2026-12-23', valeAte: '2027-01-22' },
  { id: 'r2', leadId: 'l2', nome: 'Rafael Nunes', premioId: 'pronto-camiseta', premioNome: 'Camiseta', desenho: 'camiseta', pontos: 400, codigo: '0937', status: 'aberto', dia: '2026-12-22', valeAte: '2027-01-21' },
];
const pix = [
  { id: 'a1', leadId: 'l1', leadNome: 'Mariana Teixeira', amigoNome: 'Paula Reis', planoNome: 'Plano Flow', valorCentavos: 15000, liberaEm: '2026-12-21', status: 'a_pagar' },
  { id: 'a2', leadId: 'l2', leadNome: 'Rafael Nunes', amigoNome: 'Bruno Sá', planoNome: 'Plano Start', valorCentavos: 5000, liberaEm: '2026-12-27', status: 'a_pagar' },
];

let root;
async function tela({ appUser = GESTOR, aba = null, doc = LIGADO, pronta = true } = {}) {
  root = createRoot(document.body.appendChild(document.createElement('div')));
  await act(async () => {
    root.render(h(MemoryRouter, null, h(ToastContext.Provider, { value: toast }, h(GeneralConfigContext.Provider, { value: { clube: { ...configDoClube(doc), pronta, erro: false }, modalities: MODALIDADES, planos: PLANOS } },
      h(ClubeView, { db: {}, appUser, aba, onAba: vi.fn(), listenersActive: true })))));
  });
}
const texto = () => document.body.textContent;
const botao = (t) => [...document.body.querySelectorAll('button')].find((b) => b.getAttribute('aria-label') === t || (!b.getAttribute('aria-label') && b.textContent.trim() === t));
const campo = (rotulo) => document.querySelector(`input[aria-label="${rotulo}"]`);
const clicar = async (el) => { await act(async () => { el.click(); }); };
async function digitar(el, valor) {
  const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement : HTMLInputElement;
  await act(async () => { Object.getOwnPropertyDescriptor(proto.prototype, 'value').set.call(el, valor); el.dispatchEvent(new Event('input', { bubbles: true })); });
}
const sair = async (el) => { await act(async () => { el.focus(); el.blur(); }); };

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers({ now: new Date('2026-12-23T15:00:00Z'), toFake: ['Date'] });
  s.clube = { abertos, entregues: [], pix, premios: premiosDe([]), erro: null };
  s.resumo = { dados: { fecharam: 6, indicados: 23, pix: { centavos: 35000 }, premios: { entregues: 31, pontos: 2840 }, comAlunos: { pontos: 18450 }, porPremio: {} }, erro: false };
});
afterEach(async () => { await act(async () => { root?.unmount(); }); root = null; document.body.innerHTML = ''; vi.useRealTimers(); });

describe('a recepção', () => {
  it('acha pelo código e entrega pelo servidor', async () => {
    await tela({ appUser: RECEPCAO });
    expect(document.querySelectorAll('[role="tab"]')).toHaveLength(0);
    await digitar(document.querySelector('input[type="search"]'), '0937');
    expect(botao('Entregar Água sem gás para Mariana Teixeira')).toBeUndefined();
    await clicar(botao('Entregar Camiseta para Rafael Nunes'));
    expect(w.chamar).toHaveBeenCalledWith('clube-entregar', { id: 'r2' });
    expect(toast.success).toHaveBeenCalledWith('Camiseta entregue.');
    expect(w.reler).toHaveBeenCalled();
  });

  it('a recusa do servidor aparece com o texto dele', async () => {
    w.chamar.mockRejectedValueOnce(new Error('Esse código já foi entregue.'));
    await tela({ appUser: RECEPCAO });
    await clicar(botao('Entregar Camiseta para Rafael Nunes'));
    expect(toast.error).toHaveBeenCalledWith('Esse código já foi entregue.');
  });

  it('vê o Pix e não o paga, nem abre os prêmios pelo endereço', async () => {
    await tela({ appUser: RECEPCAO, aba: 'premios' });
    expect(texto()).toContain('Paula Reis fechou o Plano Flow');
    expect(botao('Marcar como pago')).toBeUndefined();
    expect(botao('Novo prêmio')).toBeUndefined();
  });

  it('sem nada na fila, diz o que vai aparecer ali', async () => {
    s.clube = { ...s.clube, abertos: [], pix: [] };
    await tela();
    expect(texto()).toContain('Nada para entregar agora.');
    expect(texto()).toContain('Nenhum Pix esperando.');
  });
});

describe('o Pix', () => {
  it('só o liberado tem botão, e marcar pede a confirmação', async () => {
    await tela();
    expect([...document.querySelectorAll('button')].filter((b) => b.textContent === 'Marcar como pago')).toHaveLength(1);
    await clicar(botao('Marcar como pago'));
    expect(w.chamar).not.toHaveBeenCalled();
    await clicar(botao('Sim, já paguei'));
    expect(w.chamar).toHaveBeenCalledWith('clube-pix-pago', { id: 'a1' });
    expect(document.querySelector('[role="dialog"]')).toBe(null);
  });

  it('a falha fica na janela', async () => {
    w.chamar.mockRejectedValueOnce(new Error('Esse Pix mudou. Recarregue a página.'));
    await tela();
    await clicar(botao('Marcar como pago'));
    await clicar(botao('Sim, já paguei'));
    expect(document.querySelector('[role="dialog"] [role="alert"]').textContent).toBe('Esse Pix mudou. Recarregue a página.');
  });
});

describe('os prêmios', () => {
  it('cria com o que foi digitado, e o que falta segura o botão', async () => {
    await tela({ aba: 'premios' });
    await clicar(botao('Novo prêmio'));
    await clicar(botao('Criar prêmio'));
    expect(texto()).toContain('Dê um nome ao prêmio.');
    expect(document.activeElement.id).toBe('premio-nome');
    await digitar(document.querySelector('#premio-nome'), 'Toalha');
    await digitar(document.querySelector('#premio-pontos'), '120');
    await clicar(botao('Criar prêmio'));
    expect(w.premio).toHaveBeenCalledWith(expect.objectContaining({ id: null, appUser: GESTOR, campos: expect.objectContaining({ nome: 'Toalha', pontos: 120, estoque: null, ativo: true }) }));
  });

  it('editar grava só o que mudou', async () => {
    await tela({ aba: 'premios' });
    await clicar(botao('Editar Energético'));
    await digitar(document.querySelector('#premio-pontos'), '150');
    await clicar(botao('Salvar'));
    expect(w.premio).toHaveBeenCalledWith({ db: {}, id: 'pronto-energetico', campos: { pontos: 150 }, appUser: GESTOR });
  });

  it('tirar do clube confirma na própria gaveta', async () => {
    await tela({ aba: 'premios' });
    await clicar(botao('Editar Energético'));
    await clicar(botao('Tirar do clube'));
    expect(w.excluir).not.toHaveBeenCalled();
    await clicar(botao('Tirar'));
    expect(w.excluir).toHaveBeenCalledWith({ db: {}, id: 'pronto-energetico', appUser: GESTOR });
  });

  it('a chave No app grava na hora', async () => {
    await tela({ aba: 'premios' });
    await clicar(botao('Energético no app'));
    expect(w.premio).toHaveBeenCalledWith({ db: {}, id: 'pronto-energetico', campos: { ativo: false }, appUser: GESTOR });
  });
});

describe('como ganha', () => {
  it('a frequência grava um campo por vez, e o número que não serve não grava', async () => {
    await tela({ aba: 'ganhos' });
    const dias = campo('Dias de treino no mês');
    await digitar(dias, '40');
    await sair(dias);
    expect(texto()).toContain('Use de 1 a 31.');
    expect(w.config).not.toHaveBeenCalled();
    await digitar(dias, '8');
    await sair(dias);
    expect(w.config).toHaveBeenCalledWith({ db: {}, patch: { ganhos: { frequencia: { minimo: 8 } } }, appUser: GESTOR });
  });

  it('o Pix é escolhido plano por plano, e só o que paga mostra o valor', async () => {
    await tela({ aba: 'ganhos' });
    expect(texto()).toContain('1 de 3 planos paga.');
    expect(texto()).toContain('12 meses, R$ 1.308');
    expect(texto()).not.toContain('Plano Velho');
    expect(campo('Pix do Plano Start').value).toBe('50');
    expect(campo('Pix do Plano Flex')).toBeFalsy();
    await clicar(botao('Plano Flex'));
    expect(w.config).toHaveBeenLastCalledWith({ db: {}, patch: { pixPlanos: { flex: { ligado: true, centavos: 5000, desde: '2026-12-23' } } }, appUser: GESTOR });
    await clicar(botao('Plano Start'));
    expect(w.config).toHaveBeenLastCalledWith({ db: {}, patch: { pixPlanos: { start: { ligado: false, centavos: 5000, desligadaEm: '2026-12-23' } } }, appUser: GESTOR });
  });

  it('o plano sem valor abre o campo ao ligar e só paga quando o valor chega', async () => {
    await tela({ aba: 'ganhos' });
    await clicar(botao('Plano Nado'));
    expect(w.config).not.toHaveBeenCalled();
    const nado = campo('Pix do Plano Nado');
    expect(nado.value).toBe('');
    await digitar(nado, '80');
    await sair(nado);
    expect(w.config).toHaveBeenCalledWith({ db: {}, patch: { pixPlanos: { nado: { ligado: true, centavos: 8000, desde: '2026-12-23' } } }, appUser: GESTOR });
  });

  it('quem cuida sem ser gestor espera a primeira ligada', async () => {
    await tela({ appUser: CUIDA, aba: 'ganhos', doc: null });
    expect(texto()).toContain('O gestor precisa ligar o Clube na Loja');
    expect(campo('Dias de treino no mês').readOnly).toBe(true);
  });
});

describe('a chave', () => {
  it('desligado, o gestor monta tudo antes e liga dali', async () => {
    await tela({ doc: null, aba: 'premios' });
    expect(texto()).toContain('O clube está desligado');
    expect(botao('Editar Energético')).toBeTruthy();
    await clicar(botao('Clube de recompensas'));
    expect(w.ligar).not.toHaveBeenCalled();
    await clicar(botao('Ligar'));
    expect(w.ligar).toHaveBeenCalledWith({ db: {}, ligar: true, appUser: GESTOR, hojeDia: '2026-12-23' });
  });

  it('quem não é gestor não tem a chave', async () => {
    await tela({ doc: null, appUser: CUIDA });
    expect(texto()).toContain('Quem liga é o gestor.');
    expect(botao('Clube de recompensas')).toBeUndefined();
  });

  it('sem a leitura da configuração, não diz que está desligado', async () => {
    await tela({ doc: null, pronta: false });
    expect(texto()).toContain('Carregando o Clube…');
    expect(texto()).not.toContain('O clube está desligado');
  });
});

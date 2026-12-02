// @vitest-environment jsdom
// src/lib/__tests__/equipeTela.behavior.test.js
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createElement as h, act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter, useLocation } from 'react-router';

const estado = vi.hoisted(() => ({ leitura: { fichas: [], pronto: true, erro: null }, aulas: [], apagados: [] }));
// Com o módulo, a gaveta e o Dar acesso escolhem o perfil (spec 2026-12-01); aqui, os de fábrica.
vi.mock('../../hooks/usePerfis.js', async () => {
  const { listaDePerfis } = await import('../perfis.js');
  return { usePerfis: ({ enabled }) => ({ perfis: enabled ? listaDePerfis([]) : null, erro: false }) };
});
vi.mock('../../hooks/useEquipeFichas.js', () => ({ useEquipeFichas: () => estado.leitura }));
vi.mock('../../hooks/useSeatLimits.js', () => ({ useSeatLimits: () => null }));
vi.mock('../settingsLeads.js', () => ({ leadsWhere: async () => estado.aulas }));
vi.mock('firebase/firestore', async (orig) => ({
  ...(await orig()),
  doc: (...a) => ({ path: a.slice(1).join('/') }),
  deleteDoc: async (ref) => { estado.apagados.push(ref.path); },
  writeBatch: () => { const fila = []; return { delete: (ref) => fila.push(ref.path), commit: async () => { estado.apagados.push(...fila); } }; },
}));
// A gaveta grava pelo equipeWrites: aqui a pessoa nova nasce sem Firebase.
vi.mock('../equipe/equipeWrites.js', async (orig) => ({
  ...(await orig()),
  criarPessoa: async () => ({ fichaId: 'f-nova', professorId: 'p-novo' }),
}));
vi.mock('../firebase.js', () => ({ auth: {}, appId: 'acad', storage: {}, LEADS_PATH: 'l', PROFESSORS_PATH: 'p', USERS_PATH: 'u', EQUIPE_PATH: 'e' }));
const avisos = vi.hoisted(() => ({ warning: [], error: [] }));
vi.mock('../../contexts/ToastContext.jsx', () => ({ useToast: () => ({ success: () => {}, error: (m) => avisos.error.push(m), warning: (m) => avisos.warning.push(m), info: () => {} }) }));

const { TeamAccessSection } = await import('../../views/settings/TeamAccessSection.jsx');
const { GeneralConfigContext } = await import('../../contexts/GeneralConfigContext.jsx');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };
let root;
afterEach(async () => {
  await act(async () => root?.unmount()); document.body.innerHTML = '';
  estado.leitura = { fichas: [], pronto: true, erro: null }; estado.aulas = []; estado.apagados = []; avisos.warning = []; avisos.error = [];
  vi.restoreAllMocks();
});

const GESTOR = { id: 'g1', authUid: 'g1', name: 'Johnny', role: 'admin', tenantId: 'acad', tenantModules: ['faltosos'] };
const EQUIPE = [GESTOR, { id: 'u2', authUid: 'u2', name: 'Camila', role: 'consultant', email: 'c@x.com' }];
const PROFESSORES = [{ id: 'p1', nome: 'Marina', modalidadeIds: [] }];

const onde = { caminho: null };
function Endereco() { onde.caminho = useLocation().pathname; return null; }
const arvore = (caminho, props) => h(MemoryRouter, { initialEntries: [caminho] },
  h(Endereco),
  h(GeneralConfigContext.Provider, { value: { modalities: [{ id: 'm1', name: 'Funcional' }], professores: PROFESSORES } },
    h(TeamAccessSection, { db: {}, appUser: GESTOR, usersList: EQUIPE, leads: [], listenersActive: true, ...props })));

async function montar(caminho, props = {}) {
  const el = document.createElement('div');
  document.body.appendChild(el);
  root = createRoot(el);
  await act(async () => { root.render(arvore(caminho, props)); });
}

describe('Equipe & acessos', () => {
  it('a lista junta quem tem login e o professor sem login, e o card Professores saiu', async () => {
    await montar('/acad/configuracoes/equipe');
    const nomes = [...document.querySelectorAll('a[aria-label^="Abrir a ficha de"]')].map((a) => a.getAttribute('aria-label'));
    expect(nomes).toEqual(['Abrir a ficha de Camila', 'Abrir a ficha de Johnny', 'Abrir a ficha de Marina']);
    expect(document.body.textContent).not.toContain('Participação');
  });
  it('com o id no endereço, mostra a ficha', async () => {
    await montar('/acad/configuracoes/equipe/p1', { pessoaId: 'p1', pessoaAba: 'dados' });
    expect(document.querySelector('h1').textContent).toBe('Marina');
  });
  it('o Dar acesso da ficha abre o diálogo da pessoa', async () => {
    await montar('/acad/configuracoes/equipe/p1/acesso', { pessoaId: 'p1', pessoaAba: 'acesso' });
    const dar = [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Dar acesso');
    await act(async () => { dar.click(); });
    expect(document.querySelector('[role="dialog"]').textContent).toContain('Dar acesso a Marina');
  });
  it('id que não existe diz isso, sem quebrar', async () => {
    await montar('/acad/configuracoes/equipe/zzz', { pessoaId: 'zzz', pessoaAba: 'dados' });
    expect(document.body.textContent).toContain('Não achamos essa pessoa na equipe.');
  });
  it('sem a leitura das fichas, a ficha não deixa editar', async () => {
    estado.leitura = { fichas: [], pronto: false, erro: null };
    await montar('/acad/configuracoes/equipe/p1', { pessoaId: 'p1', pessoaAba: 'dados' });
    expect(document.querySelector('h1')).toBeNull();
    estado.leitura = { fichas: [], pronto: true, erro: new Error('x') };
    await act(async () => root.unmount());
    document.body.innerHTML = '';
    await montar('/acad/configuracoes/equipe/p1', { pessoaId: 'p1', pessoaAba: 'dados' });
    expect(document.body.textContent).toContain('Não deu para ler as fichas da equipe.');
    expect(document.querySelector('h1')).toBeNull();
  });
  it('Excluir cadastro: recusa quando há aulas registradas', async () => {
    vi.spyOn(window, 'confirm').mockImplementation(() => true);
    estado.aulas = [{ id: 'l1' }];
    await montar('/acad/configuracoes/equipe/p1', { pessoaId: 'p1', pessoaAba: 'dados' });
    const botao = [...document.querySelectorAll('button')].find((b) => b.textContent.includes('Excluir cadastro'));
    await act(async () => botao.click());
    expect(avisos.warning.join(' ')).toContain('tem aulas ou alunos registrados');
    expect(estado.apagados).toEqual([]);
  });
  it('Excluir cadastro: apaga o professor quando nada o usa', async () => {
    vi.spyOn(window, 'confirm').mockImplementation(() => true);
    await montar('/acad/configuracoes/equipe/p1', { pessoaId: 'p1', pessoaAba: 'dados' });
    const botao = [...document.querySelectorAll('button')].find((b) => b.textContent.includes('Excluir cadastro'));
    await act(async () => botao.click());
    expect(estado.apagados).toEqual(['artifacts/acad/public/data/p/p1']);
  });
  it('o professor que ganha login continua com a ficha aberta no endereço antigo', async () => {
    const props = { pessoaId: 'p1', pessoaAba: 'acesso' };
    await montar('/acad/configuracoes/equipe/p1/acesso', props);
    expect(document.querySelector('h1').textContent).toBe('Marina');
    const comLogin = [...EQUIPE, { id: 'u9', authUid: 'u9', name: 'Marina', role: 'professor', professorId: 'p1', email: 'm@x.com' }];
    await act(async () => { root.render(arvore('/acad/configuracoes/equipe/p1/acesso', { ...props, usersList: comLogin })); });
    expect(document.querySelector('h1').textContent).toBe('Marina');
    expect(document.body.textContent).not.toContain('Não achamos essa pessoa na equipe.');
  });
  it('o Resolver da Visão geral abre a ficha da pessoa em Acesso ao app', async () => {
    const feito = vi.fn();
    await montar('/acad/configuracoes/equipe', { focusId: 'u2', onFocusHandled: feito });
    expect(feito).toHaveBeenCalled();
    expect(onde.caminho).toBe('/acad/configuracoes/equipe/u2/acesso');
  });
  it('abrir a ficha leva o foco ao título, e voltar leva ao link da pessoa', async () => {
    await montar('/acad/configuracoes/equipe');
    await act(async () => { root.render(arvore('/acad/configuracoes/equipe/p1', { pessoaId: 'p1', pessoaAba: 'dados' })); });
    expect(document.activeElement.tagName).toBe('H1');
    await act(async () => { root.render(arvore('/acad/configuracoes/equipe', {})); });
    expect(document.activeElement.getAttribute('aria-label')).toBe('Abrir a ficha de Marina');
  });
  it('o cabeçalho tem só o Cadastrar pessoa', async () => {
    await montar('/acad/configuracoes/equipe');
    const rotulos = [...document.querySelectorAll('button')].map((b) => b.textContent.trim());
    expect(rotulos).toContain('Cadastrar pessoa');
    expect(rotulos).not.toContain('Convidar por e-mail');
    expect(rotulos).not.toContain('Cadastrar professor');
    expect(rotulos).not.toContain('Cadastrar consultor');
  });
  it('o atalho da Visão geral abre a gaveta de cadastrar', async () => {
    const feito = vi.fn();
    await montar('/acad/configuracoes/equipe', { focusId: 'new', onFocusHandled: feito });
    expect(feito).toHaveBeenCalled();
    expect(document.querySelector('[role="dialog"]').textContent).toContain('Cadastrar pessoa');
    expect(onde.caminho).toBe('/acad/configuracoes/equipe');
  });
  it('depois de cadastrar, o Completar a ficha abre a ficha da pessoa nova', async () => {
    await montar('/acad/configuracoes/equipe?funcao=professor');
    // O cartão da função tem a descrição junto; o resto pelo texto exato, senão
    // o "Cadastrar" acharia o "Cadastrar pessoa" do cabeçalho.
    const botao = (t) => [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === t)
      ?? [...document.querySelectorAll('button')].find((b) => b.textContent.trim().startsWith(t));
    const clicar = async (el) => act(async () => { el.click(); await new Promise((r) => setTimeout(r, 0)); });
    await clicar(botao('Cadastrar pessoa'));
    await clicar(botao('Professor'));
    const nome = document.querySelector('input[name="nome"]');
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
    await act(async () => { setter.call(nome, 'Paula Martins'); nome.dispatchEvent(new Event('input', { bubbles: true })); });
    await clicar(botao('Continuar'));
    await clicar(botao('Funcional'));
    await clicar(botao('Continuar'));
    await clicar(botao('Estágio'));
    await clicar(botao('Continuar'));
    await clicar(botao('Sem acesso por enquanto'));
    await clicar(botao('Cadastrar'));
    await clicar(botao('Completar a ficha'));
    expect(onde.caminho).toBe('/acad/configuracoes/equipe/f-nova');
  });
  it('os filtros da lista vão no link da ficha e voltam no link de volta', async () => {
    await montar('/acad/configuracoes/equipe?funcao=professor');
    const link = document.querySelector('a[aria-label="Abrir a ficha de Marina"]');
    expect(link.getAttribute('href')).toBe('/acad/configuracoes/equipe/p1?funcao=professor');
  });
  it('Desligar fica na ficha e nas Movimentações, menos para o gestor e para si mesmo', async () => {
    const desligar = () => [...document.querySelectorAll('button')].filter((b) => b.textContent.trim() === 'Desligar');
    await montar('/acad/configuracoes/equipe/u2', { pessoaId: 'u2', pessoaAba: 'dados' });
    expect(desligar()).toHaveLength(1);
    await act(async () => { desligar()[0].click(); await new Promise((r) => setTimeout(r, 0)); });
    expect(document.querySelector('[role="dialog"]').textContent).toContain('Desligar Camila');
    await act(async () => root.unmount()); root = null; document.body.innerHTML = '';
    await montar('/acad/configuracoes/equipe/u2/movimentacoes', { pessoaId: 'u2', pessoaAba: 'movimentacoes' });
    expect(desligar()).toHaveLength(2);
    await act(async () => root.unmount()); root = null; document.body.innerHTML = '';
    await montar('/acad/configuracoes/equipe/g1', { pessoaId: 'g1', pessoaAba: 'dados' });
    expect(desligar()).toHaveLength(0);
  });
  it('a ficha desligada tem Readmitir no lugar de Desligar', async () => {
    estado.leitura = { fichas: [{ id: 'f-ze', nome: 'Zé', funcao: 'consultor', status: 'desligado', movimentacoes: [{ tipo: 'admissao', data: '2024-01-02' }, { tipo: 'desligamento', data: '2025-01-02' }] }], pronto: true, erro: null };
    await montar('/acad/configuracoes/equipe/f-ze', { pessoaId: 'f-ze', pessoaAba: 'dados' });
    const rotulos = [...document.querySelectorAll('button')].map((b) => b.textContent.trim());
    expect(rotulos).toContain('Readmitir');
    expect(rotulos).not.toContain('Desligar');
    expect(rotulos).not.toContain('Excluir cadastro');
  });
});

// @vitest-environment jsdom
// A entrada das Configurações da Gestão (cinco grupos, um por vez, e a busca)
// e o caminho de ida e volta até uma página, em jsdom e sem Firebase. O que
// cada página tem é do teste dela: aqui ela vira um marcador com a seção.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, createElement as h } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter, useLocation, useNavigate } from 'react-router';
import { hrefFor, parseAppPath } from '../routes.js';
import { GeneralConfigContext } from '../../contexts/GeneralConfigContext.jsx';

vi.mock('../firebase.js', () => ({ LEADS_PATH: 'stronix_leads' }));
const fire = vi.hoisted(() => ({ integrations: {}, avisar: null, lidos: [] }));
vi.mock('firebase/firestore', async (original) => ({
  ...(await original()),
  doc: (_db, ...p) => p.join('/'),
  onSnapshot: (ref, ok) => {
    fire.lidos.push(ref);
    fire.avisar = () => ok({ exists: () => true, data: () => ({ integrations: fire.integrations }) });
    fire.avisar();
    return () => {};
  },
}));
vi.mock('../../views/configuracoes/ConteudoDaPagina.jsx', async () => {
  const { createElement } = await import('react');
  return { LE_A_BASE: new Set(), ConteudoDaPagina: ({ secao }) => createElement('div', { 'data-pagina': secao }) };
});

const { ConfiguracoesGestao } = await import('../../views/configuracoes/ConfiguracoesGestao.jsx');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };

const GESTOR = { id: 'g', name: 'Bianca', role: 'admin', tenantId: 'acad', tenantModules: ['faltosos'] };
const comPerfil = (permissoes) => ({
  id: 'e', name: 'Estela', role: 'consultant', tenantModules: ['faltosos'],
  acesso: { perfilId: 'x', permissoes, alcance: {}, versao: 1 },
});

let onde = null;
let planos = [];
function Tela({ appUser }) {
  const l = useLocation();
  const navigate = useNavigate();
  onde = l;
  const p = parseAppPath(l.pathname);
  return h(ConfiguracoesGestao, {
    appUser, modules: appUser.tenantModules, db: {}, usersList: [], funnels: [], statuses: [], sources: [], modalities: [], planos, lossReasons: [], metaWeekdays: [1],
    semSub: !p.sub, section: p.sub,
    onSection: (id) => navigate(hrefFor('acad', 'settings', { sub: id }), { replace: true, state: l.state }),
  });
}
let root = null;
async function montar(caminho = '', appUser = GESTOR) {
  root = createRoot(document.body.appendChild(document.createElement('div')));
  await act(async () => {
    root.render(h(MemoryRouter, { initialEntries: [`/acad/configuracoes${caminho}`], useTransitions: false },
      h(GeneralConfigContext.Provider, { value: {} }, h(Tela, { appUser }))));
  });
}
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-28T12:00:00'));
  planos = [];
  fire.integrations = {};
  fire.lidos = [];
});
afterEach(async () => {
  await act(async () => { root?.unmount(); });
  root = null;
  document.body.innerHTML = '';
  vi.useRealTimers();
});

const linhas = () => [...document.querySelectorAll('li a')];
const nomes = () => linhas().map((a) => a.id.replace('ir-', ''));
const grupos = () => [...document.querySelectorAll('[aria-label="Grupos das configurações"] button')];
const aceso = () => grupos().find((b) => b.getAttribute('aria-pressed') === 'true')?.textContent.split(',')[0];
const clicar = (el) => act(async () => { el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 })); });
const grupo = (nome) => grupos().find((b) => b.textContent.startsWith(nome));
const pagina = () => document.querySelector('[data-pagina]')?.dataset.pagina;
const campo = () => document.querySelector('input[aria-label="Buscar uma configuração"]');
const buscar = (texto) => act(async () => {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(campo(), texto);
  campo().dispatchEvent(new Event('input', { bubbles: true }));
});

describe('a entrada', () => {
  it('abre no primeiro grupo e mostra um grupo por vez', async () => {
    await montar();
    expect(grupos().map((b) => b.textContent.split(',')[0])).toEqual(['Academia', 'Equipe', 'Vendas', 'Leads e alunos', 'Conexões']);
    expect(aceso()).toBe('Academia');
    expect(nomes()).toEqual(['profile', 'logo', 'modalidades', 'financeiro']);
  });
  it('o grupo escolhido vai para o endereço, e o primeiro não', async () => {
    await montar();
    await clicar(grupo('Conexões'));
    expect(onde.search).toBe('?grupo=conexoes');
    expect(aceso()).toBe('Conexões');
    expect(nomes()).toEqual(['zap', 'catraca', 'coach', 'tv', 'pay']);
    await clicar(grupo('Academia'));
    expect(onde.search).toBe('');
  });
  it('grupo que não existe cai no primeiro', async () => {
    await montar('?grupo=xyz');
    expect(aceso()).toBe('Academia');
  });
  it('a busca olha todos os grupos, diz quantos achou e o Esc limpa', async () => {
    await montar();
    await buscar('etiqueta');
    expect(nomes()).toEqual(['sources']);
    expect(document.querySelector('[role="status"]').textContent).toBe('1 resultado');
    expect(grupos()).toEqual([]);
    await buscar('zzz');
    expect(document.querySelector('[role="status"]').textContent).toContain('Nada com esse nome');
    await act(async () => { campo().dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); });
    expect(campo().value).toBe('');
    expect(aceso()).toBe('Academia');
  });
  it('o que pede ação aparece no grupo e na linha', async () => {
    await montar();
    expect(grupo('Academia').textContent).toContain('para resolver');
    expect(grupo('Conexões').textContent).toBe('Conexões');
  });
  it('a linha dos Planos conta só os que estão à venda', async () => {
    planos = [{ id: 'a', name: 'Mensal', active: true }, { id: 'b', name: 'Antigo', active: false }, { id: 'c', name: 'Anual' }];
    await montar('?grupo=vendas');
    expect(document.getElementById('ir-contratos').textContent).toContain('2 planos');
  });
  it('o Ligado das conexões é o de agora, e não o do login', async () => {
    await montar('?grupo=conexoes');
    const coach = () => document.getElementById('ir-coach').textContent;
    expect(coach()).toContain('Desligado');
    fire.integrations = { coach: { keyHash: 'x', estado: 'ligado' } };
    await act(async () => { fire.avisar(); });
    expect(coach()).not.toContain('Desligado');
    expect(coach()).toContain('Ligado');
  });
  it('quem não abre Conexões não lê as ligações', async () => {
    await montar('', { ...comPerfil(['cfg.crm']), tenantId: 'acad' });
    expect(fire.lidos).toEqual([]);
  });
});

describe('ir a uma página e voltar', () => {
  it('abre a página com o foco no título, e voltar devolve o grupo e o foco à linha', async () => {
    await montar('?grupo=equipe');
    await clicar(document.getElementById('ir-perfis'));
    expect(pagina()).toBe('perfis');
    expect(document.activeElement).toBe(document.querySelector('h1'));
    expect(document.activeElement.textContent).toBe('Perfis de acesso');
    await clicar([...document.querySelectorAll('a')].find((a) => a.textContent === 'Equipe'));
    expect(aceso()).toBe('Equipe');
    expect(document.activeElement.id).toBe('ir-perfis');
  });
  it('quem chegou pelo link volta para o grupo da página', async () => {
    await montar('/catraca');
    expect(pagina()).toBe('catraca');
    const voltar = [...document.querySelectorAll('a')].find((a) => a.textContent === 'Conexões');
    expect(voltar.getAttribute('href')).toBe('/acad/configuracoes?grupo=conexoes');
    await clicar(voltar);
    expect(nomes()).toContain('catraca');
  });
  it('as Listas do cadastro trocam de aba no lugar', async () => {
    await montar('/origens');
    expect(pagina()).toBe('sources');
    const abas = [...document.querySelectorAll('[aria-label="Listas do cadastro"] button')];
    expect(abas.map((b) => b.textContent)).toEqual(['Origens', 'Objetivos', 'Etiquetas', 'Motivos']);
    await clicar(abas[2]);
    expect(pagina()).toBe('tags');
    expect(document.querySelector('h1').textContent).toBe('Listas do cadastro');
  });
  it('o visual da Gestão vale para o que abre no body, só com a tela aberta', async () => {
    await montar();
    expect(document.body.classList.contains('gestao')).toBe(true);
    await act(async () => { root.unmount(); });
    root = null;
    expect(document.body.classList.contains('gestao')).toBe(false);
  });
});

describe('cada um vê o que o perfil libera', () => {
  it('quem tem só cfg.crm vê só Funis e Listas, sem a escolha de grupos', async () => {
    await montar('', comPerfil(['cfg.crm']));
    expect(grupos()).toEqual([]);
    expect(nomes()).toEqual(['funnels', 'sources']);
    await buscar('perfis');
    expect(nomes()).toEqual([]);
  });
  it('o endereço de uma página que a pessoa não abre leva à primeira dela', async () => {
    await montar('/perfis-de-acesso', comPerfil(['cfg.conexoes']));
    expect(pagina()).toBe('zap');
  });
  it('Ritmo é de cfg.diaadia, e Faltas e risco, de quem importa os faltosos', async () => {
    await montar('', comPerfil(['faltosos.importar']));
    expect(nomes()).toEqual(['faltas']);
    await act(async () => { root.unmount(); });
    document.body.innerHTML = '';
    await montar('', comPerfil(['cfg.diaadia']));
    expect(nomes()).toContain('pace');
    expect(nomes()).not.toContain('faltas');
  });
});

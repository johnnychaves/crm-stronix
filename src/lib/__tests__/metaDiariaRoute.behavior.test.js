// @vitest-environment jsdom
// A rota da Meta diária: professor, gestor com o seletor e consultor.
import { describe, it, expect, afterEach, vi } from 'vitest';
import { createElement as h, act, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const montagens = vi.hoisted(() => ({ n: 0 }));
vi.mock('../../views/meta/MetaDoProfessorGestao.jsx', () => ({
  MetaDoProfessorGestao: (p) => {
    useState(() => { montagens.n += 1; });
    return h('div', { 'data-testid': 'prof', 'data-gestor': String(p.gestorVendo), 'data-nome': p.nomeVisto }, h('header', null, p.seletor));
  },
}));
// Na Gestão o seletor é a Escolha das listas (menu do Radix); aqui vira um select.
vi.mock('../../views/lista/filtros.jsx', () => ({
  Escolha: ({ valor, onValor, itens }) => h('select', { value: valor, onChange: (e) => onValor(e.target.value) },
    itens.map((i) => h('option', { key: i.id, value: i.id }, [i.name, i.nota].filter(Boolean).join(', ')))),
}));
vi.mock('../../views/meta/MetaGestao.jsx', async () => {
  const { DailyGoalView } = await import('../../views/DailyGoalView.jsx');
  return { MetaGestao: (p) => h('div', { 'data-gestao': '' }, h(DailyGoalView, p)) };
});
vi.mock('../../views/meta/MetaDaCoordenacao.jsx', () => ({
  MetaDaCoordenacao: (p) => h('div', { 'data-testid': 'academia', 'data-gestor': String(p.gestor), 'data-foco': p.foco || '' },
    h('header', null, p.seletor), h('button', { type: 'button', onClick: () => p.onFoco('equipe') }, 'equipe'), h('button', { type: 'button', onClick: () => p.onVerProfessor('p1') }, 'ver p1')),
}));
// O seletor vai para dentro da DailyGoalView (faixa do topo), e não antes dela.
// O botão "filtro" troca a categoria pelo endereço, como o "Foco em" da Meta.
vi.mock('../../views/DailyGoalView.jsx', async () => {
  const { useScreenParams } = await import('../../hooks/useScreenParams.js');
  const vazio = {};
  return {
    DailyGoalView: ({ seletor, vendo, paramsCtx }) => {
      const [, setParams] = useScreenParams('dailyGoal', paramsCtx || vazio);
      return h('div', { 'data-testid': 'consultor', 'data-vendo': vendo?.id || '' },
        seletor, h('button', { type: 'button', onClick: () => setParams({ cat: 'atrasado' }) }, 'filtro'));
    },
  };
});
vi.mock('../../hooks/useFaltososDoProfessor.js', () => ({ useFaltososDoProfessor: () => ({ estados: [], leadsById: new Map() }) }));
vi.mock('../../hooks/useAulasDeHojeDoProfessor.js', () => ({ useAulasDeHojeDoProfessor: () => [] }));
vi.mock('../../lib/faltosos/contatoDeFaltaWrites.js', () => ({ registrarContatoDeFalta: vi.fn(), marcarJaVoltou: vi.fn() }));

const { MetaDiariaRoute } = await import('../../views/MetaDiariaRoute.jsx');
const { GeneralConfigContext } = await import('../../contexts/GeneralConfigContext.jsx');

const professores = [{ id: 'p1', nome: 'Heloísa Dias' }, { id: 'p2', nome: 'Gilson' }];
const modulos = ['faltosos'];
const gestor = { id: 'g', role: 'admin', tenantModules: modulos };
const consultor = { id: 'c', role: 'consultant', tenantModules: modulos };
const professor = { id: 'u', role: 'professor', professorId: 'p2', name: 'Gilson Souza', tenantModules: modulos };
const usersList = [
  { id: 'g', role: 'admin', name: 'Gestora' },
  { id: 'c1', role: 'consultant', name: 'Ana Souza' },
  { id: 'c2', role: 'consultant', name: 'Bruno Lima', active: false },
  professor,
];

let root = null;
async function montar(appUser, search = '') {
  const el = document.createElement('div');
  document.body.appendChild(el);
  root = createRoot(el);
  await act(async () => {
    root.render(h(MemoryRouter, { initialEntries: [`/x/meta-diaria${search}`] },
      h(GeneralConfigContext.Provider, { value: { professores, faltosos: null } },
        h(MetaDiariaRoute, { db: {}, appUser, listenersActive: true, dailyGoalProps: { usersList } }))));
  });
}
afterEach(async () => { await act(async () => { root?.unmount(); }); document.body.innerHTML = ''; root = null; });
const q = (id) => document.querySelector(`[data-testid="${id}"]`);

describe('MetaDiariaRoute', () => {
  it('professor: a tela dele, sem seletor', async () => {
    await montar(professor);
    expect(q('prof').dataset.gestor).toBe('false');
    expect(document.querySelector('select')).toBeNull();
  });
  it('gestor com ?prof: a tela do professor escolhido e o seletor', async () => {
    await montar(gestor, '?prof=p1');
    expect(q('prof').dataset.gestor).toBe('true');
    expect(q('prof').dataset.nome).toBe('Heloísa');
    expect(document.querySelector('select').value).toBe('p:p1');
    // No mesmo lugar da Meta do consultor: dentro do cabeçalho.
    expect(document.querySelector('header select')).not.toBeNull();
  });
  it('gestor trocando de professor remonta a tela, para o estado dela recomeçar', async () => {
    montagens.n = 0;
    await montar(gestor, '?prof=p1');
    expect(montagens.n).toBe(1);
    const sel = document.querySelector('select');
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(sel, 'p:p2');
      sel.dispatchEvent(new Event('change', { bubbles: true }));
    });
    expect(q('prof').dataset.nome).toBe('Gilson');
    expect(montagens.n).toBe(2);
  });
  it('consultor com ?prof: a Meta dele, sem seletor', async () => {
    await montar(consultor, '?prof=p1');
    expect(q('consultor')).not.toBeNull();
    expect(document.querySelector('select')).toBeNull();
  });
  const botao = (texto) => [...document.querySelectorAll('button')].find((b) => b.textContent === texto);
  const clicar = (texto) => act(async () => { botao(texto).click(); });
  it('gestor: abre na academia, e troca para os leads dele e de volta', async () => {
    await montar(gestor);
    expect(q('academia').dataset.gestor).toBe('true');
    expect(document.querySelector('header select').value).toBe('');
    await clicar('Meus leads');
    expect(q('academia')).toBeNull();
    expect(q('consultor').closest('[data-gestao]')).not.toBeNull();
    expect(q('consultor').querySelector('select')).not.toBeNull();
    // O filtro dos leads não prende o gestor lá.
    await clicar('filtro');
    await clicar('Academia');
    expect(q('academia')).not.toBeNull();
  });
  it('gestor num link com filtro da Meta de vendas: os leads dele', async () => {
    await montar(gestor, '?cat=atrasado');
    expect(q('consultor').dataset.vendo).toBe('');
  });
  it('gestor: o grupo fica no endereço, e ver um professor abre a Meta dele', async () => {
    await montar(gestor, '?foco=vencidos');
    expect(q('academia').dataset.foco).toBe('vencidos');
    await clicar('equipe');
    expect(q('academia').dataset.foco).toBe('equipe');
    await clicar('ver p1');
    expect(q('prof').dataset.nome).toBe('Heloísa');
  });
  it('gestor sem o módulo: o seletor tem só os consultores ativos, e a Meta escolhida abre só para olhar', async () => {
    await montar({ id: 'g', role: 'admin', tenantModules: [] });
    const opcoes = [...document.querySelectorAll('select option')].map((o) => o.textContent);
    expect(opcoes).toEqual(['Minha meta', 'Ana Souza']);
    const sel = document.querySelector('select');
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(sel, 'c:c1');
      sel.dispatchEvent(new Event('change', { bubbles: true }));
    });
    expect(q('consultor').dataset.vendo).toBe('c1');
    expect(q('consultor').closest('[data-gestao]')).toBeNull();
  });
  it('gestor com o módulo: consultores e professores na mesma lista', async () => {
    await montar(gestor, '?consultor=c1');
    expect([...document.querySelectorAll('select option')].map((o) => o.textContent)).toEqual(['Minha meta', 'Ana Souza, Consultor', 'Gilson, Professor', 'Heloísa Dias, Professor']);
    expect(document.querySelector('select').value).toBe('c:c1');
    expect(q('consultor').dataset.vendo).toBe('c1');
  });
  it('consultor não vê o seletor nem abre a Meta de um colega pelo endereço', async () => {
    await montar(consultor, '?consultor=c1');
    expect(document.querySelector('select')).toBeNull();
    expect(q('consultor').dataset.vendo).toBe('');
  });
  it('trocar de filtro olhando a Meta de um consultor continua na Meta dele', async () => {
    await montar(gestor, '?consultor=c1');
    const filtro = [...document.querySelectorAll('button')].find((b) => b.textContent === 'filtro');
    await act(async () => { filtro.click(); });
    expect(q('consultor').dataset.vendo).toBe('c1');
    expect(document.querySelector('select').value).toBe('c:c1');
  });
  // Quem o perfil diz qual Meta segue (31/12/2026).
  describe('pelo perfil', () => {
    const comPerfil = (acesso) => ({ id: 'k', role: 'consultant', name: 'Carla', tenantModules: modulos, acesso: { atende: false, ...acesso } });
    const coordenador = comPerfil({ perfilId: 'coordenador', meta: 'coordenador', permissoes: ['meta.verOutros'] });
    it('coordenador: a Meta da coordenação, com o seletor de pessoas e sem a troca', async () => {
      await montar(coordenador, '?ver=minha');
      expect(q('academia').dataset.gestor).toBe('false');
      expect(document.querySelector('select option').textContent).toBe('Minha meta');
      expect(botao('Minha turma')).toBeUndefined();
    });
    it('coordenador que dá aula: troca entre a academia e a turma dele', async () => {
      await montar({ ...coordenador, professorId: 'p2' });
      expect(q('academia')).not.toBeNull();
      await clicar('Minha turma');
      expect(q('prof').dataset.gestor).toBe('false');
      expect(document.querySelector('header select')).not.toBeNull();
      await clicar('Academia');
      expect(q('academia')).not.toBeNull();
    });
    it('coordenador olhando um consultor: a Meta dele, só para olhar', async () => {
      await montar(coordenador, '?consultor=c1');
      expect(q('consultor').dataset.vendo).toBe('c1');
    });
    it('perfil sem Meta, sem poder ver a dos outros: só o aviso', async () => {
      await montar(comPerfil({ perfilId: 'recepcao', meta: 'nenhuma', permissoes: [] }));
      expect(document.body.textContent).toContain('O seu perfil de acesso não segue uma Meta diária.');
      expect(document.querySelector('select')).toBeNull();
      expect(q('consultor')).toBeNull();
    });
    it('perfil que segue a Meta do professor, sem professor ligado: a tela da turma', async () => {
      await montar(comPerfil({ perfilId: 'x', meta: 'professor', permissoes: [] }));
      expect(q('prof').dataset.gestor).toBe('false');
    });
  });
});

// @vitest-environment jsdom
// A aba Pessoas da trilha em Configurações → Plano de carreira (pedido do
// Johnny, 27/11/2026): quem está na trilha e quem pode entrar, o "Mudar nível",
// o "Pôr na trilha" e o "Tirar do plano", que grava a marca fora-do-plano.
import { act, createElement as h } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };

const banco = vi.hoisted(() => ({ updates: [] }));
vi.mock('../firebase.js', () => ({ appId: 'acad', db: {}, auth: {}, CONFIG_PATH: 'stronix_config', PROFESSORS_PATH: 'stronix_professores', USERS_PATH: 'stronix_users' }));
vi.mock('firebase/firestore', async (importOriginal) => ({
  ...(await importOriginal()),
  doc: (_db, ...partes) => ({ path: partes.join('/') }),
  updateDoc: async (ref, valor) => { banco.updates.push({ path: ref.path, valor }); },
}));

const { trilhasDe, FORA_DO_PLANO, foraDoPlano } = await import('../carreira/trilhas.js');
const { pessoasDaTrilha, pessoasPorNivel, SEM_NIVEL } = await import('../carreira/rascunho.js');
const { consultoresDaCarreira } = await import('../carreiraConsultor.js');
const { podeTrocarNivel } = await import('../acesso.js');
const { gravarTrilhaDaPessoa, tirarDoPlano } = await import('../carreiraWrites.js');
const { parseAppPath, hrefFor } = await import('../routes.js');
const { TrilhaPessoas } = await import('../../views/settings/carreira/TrilhaPessoas.jsx');

const [PROFESSOR, ESTAGIARIO, CONSULTOR] = trilhasDe(null);
const PROFESSORES = [
  { id: 'p1', nome: 'Bruno', nivel: 'junior' },
  { id: 'p2', nome: 'Ana', trilhaId: 'estagiario', nivel: 'estagiario1' },
  { id: 'p3', nome: 'Carla', trilhaId: FORA_DO_PLANO },
  { id: 'p4', nome: 'Zeca', ativo: false },
];
const USUARIOS = [
  { id: 'u1', name: 'Hosiel', role: 'consultant', trilhaId: 'consultor', nivel: 'pleno' },
  { id: 'u2', name: 'Vanessa', role: 'consultant' },
  { id: 'u3', name: 'Fiama', role: 'consultant', trilhaId: FORA_DO_PLANO },
  { id: 'g', name: 'Gestor', role: 'admin' },
];

describe('quem está na trilha e quem pode entrar', () => {
  it('na trilha Professor: o professor sem trilha entra, o de outra trilha e o de fora do plano podem entrar, o inativo some', () => {
    const { naTrilha, deFora } = pessoasDaTrilha(PROFESSOR, { professores: PROFESSORES });
    expect(naTrilha.map((p) => p.id)).toEqual(['p1']);
    expect(deFora.map((p) => p.id)).toEqual(['p2', 'p3']);
    expect(naTrilha[0]).toMatchObject({ tipo: 'professor', nome: 'Bruno' });
  });

  it('na trilha Consultor: só o papel consultor, e quem não tem trilha pode entrar', () => {
    const { naTrilha, deFora } = pessoasDaTrilha(CONSULTOR, { usuarios: USUARIOS });
    expect(naTrilha.map((p) => p.id)).toEqual(['u1']);
    expect(deFora.map((p) => p.id)).toEqual(['u3', 'u2']);
    expect(deFora[0]).toMatchObject({ tipo: 'consultor', nome: 'Fiama' });
  });

  // Code review de 22/12/2026: a coordenação e a recepção apareciam aqui e
  // travavam o arquivar, mas não têm linha na lista Carreira nem perfil.
  it('quem não atende leads não entra na trilha Consultor nem conta nos níveis', () => {
    const recepcao = { id: 'r1', name: 'Rita', role: 'consultant', trilhaId: 'consultor', nivel: 'pleno', acesso: { atende: false } };
    const { naTrilha, deFora } = pessoasDaTrilha(CONSULTOR, { usuarios: [...USUARIOS, recepcao] });
    expect([...naTrilha, ...deFora].map((p) => p.id)).toEqual(consultoresDaCarreira([...USUARIOS, recepcao]).sort((a, b) => (a.id === 'u1' ? -1 : b.id === 'u1' ? 1 : 0)).map((p) => p.id));
    expect(pessoasPorNivel(CONSULTOR, { usuarios: [recepcao] }).pleno).toBe(0);
  });

  it('a pessoa só conta na trilha da base dela', () => {
    expect(pessoasPorNivel(PROFESSOR, { usuarios: [{ id: 'x', role: 'consultant', trilhaId: 'professor', nivel: 'junior' }] }).junior).toBe(0);
  });

  it('quem está fora do plano não conta nos níveis', () => {
    expect(foraDoPlano(PROFESSORES[2])).toBe(true);
    const contagem = pessoasPorNivel(PROFESSOR, { professores: PROFESSORES });
    expect(contagem.junior).toBe(1);
    expect(contagem[SEM_NIVEL]).toBe(0);
    expect(pessoasDaTrilha(ESTAGIARIO, { professores: PROFESSORES }).naTrilha.map((p) => p.id)).toEqual(['p2']);
  });
});

describe('a gravação na pessoa', () => {
  beforeEach(() => { banco.updates = []; });

  it('o professor grava no cadastro de professor, e o consultor no de usuário', async () => {
    await gravarTrilhaDaPessoa({}, { id: 'p1', tipo: 'professor' }, { trilhaId: 'professor', nivel: 'pleno', desde: new Date(2026, 10, 27) });
    await gravarTrilhaDaPessoa({}, { id: 'u2', tipo: 'consultor' }, { trilhaId: 'consultor', nivel: 'junior', desde: new Date(2026, 10, 1) });
    expect(banco.updates[0].path).toBe('artifacts/acad/public/data/stronix_professores/p1');
    expect(banco.updates[0].valor.trilhaId).toBe('professor');
    expect(banco.updates[0].valor.nivel).toBe('pleno');
    expect(banco.updates[0].valor.nivelDesde.toDate()).toEqual(new Date(2026, 10, 27));
    expect(banco.updates[1].path).toBe('artifacts/acad/public/data/stronix_users/u2');
  });

  it('tirar do plano grava a marca e apaga o nível', async () => {
    await tirarDoPlano({}, { id: 'u1', tipo: 'consultor' });
    expect(banco.updates).toEqual([{ path: 'artifacts/acad/public/data/stronix_users/u1', valor: { trilhaId: FORA_DO_PLANO, nivel: null, nivelDesde: null } }]);
  });
});

describe('o endereço da aba Pessoas', () => {
  it('é /configuracoes/carreira/<id>/pessoas, ida e volta', () => {
    expect(parseAppPath('/acad/configuracoes/carreira/consultor/pessoas')).toMatchObject({ screen: 'settings', sub: 'carreira', trilhaId: 'consultor', trilhaAba: 'pessoas' });
    expect(hrefFor('acad', 'settings', { sub: 'carreira', trilhaId: 'consultor', trilhaAba: 'pessoas' })).toBe('/acad/configuracoes/carreira/consultor/pessoas');
    expect(hrefFor('acad', 'settings', { sub: 'carreira', trilhaId: 'consultor', trilhaAba: 'metas' })).toBe('/acad/configuracoes/carreira/consultor');
  });
});

describe('a aba Pessoas', () => {
  let container;
  let root;
  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });
  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    document.body.innerHTML = '';
  });
  const botao = (texto) => [...document.body.querySelectorAll('button')].find((b) => b.textContent.trim() === texto);
  const clicar = async (el) => {
    expect(el).toBeTruthy();
    await act(async () => { el.click(); });
  };

  it('lista quem está na trilha e quem pode entrar, e o Tirar do plano pede confirmação', async () => {
    const onTirar = vi.fn(async () => true);
    const equipe = pessoasDaTrilha(CONSULTOR, { usuarios: USUARIOS });
    await act(async () => {
      root.render(h(TrilhaPessoas, { trilha: CONSULTOR, trilhas: trilhasDe(null), equipe, onGravar: vi.fn(async () => true), onTirar }));
    });
    const texto = document.body.textContent;
    expect(texto).toContain('Hosiel');
    expect(texto).toContain('Pleno');
    expect(botao('Mudar nível')).toBeTruthy();
    expect(texto).toContain('Fora do plano de carreira');
    expect(texto).toContain('Sem trilha');
    expect([...document.body.querySelectorAll('button')].filter((b) => b.textContent.trim() === 'Pôr na trilha')).toHaveLength(2);

    await clicar(botao('Tirar do plano'));
    expect(document.body.querySelector('[role="alertdialog"]').textContent).toContain('Tirar Hosiel do plano de carreira?');
    expect(onTirar).not.toHaveBeenCalled();
    const confirmar = [...document.body.querySelectorAll('[role="alertdialog"] button')].find((b) => b.textContent.trim() === 'Tirar do plano');
    await clicar(confirmar);
    expect(onTirar).toHaveBeenCalledWith(expect.objectContaining({ id: 'u1', tipo: 'consultor' }));
  });

  // Bug de 22/12/2026: quem dá aula e cuida da carreira da equipe mudava o
  // próprio nível por aqui.
  it('na própria linha não há botão para quem não é gestor', async () => {
    const equipe = {
      naTrilha: [{ id: 'p1', nome: 'Ana', tipo: 'professor', nivel: null }, { id: 'p2', nome: 'Bruno', tipo: 'professor', nivel: null }],
      deFora: [],
    };
    const eu = { id: 'u9', role: 'consultant', professorId: 'p1', acesso: { permissoes: ['carreira.equipe'] } };
    const trilha = trilhasDe(null).find((t) => t.id === 'professor');
    const linha = (nome) => [...document.body.querySelectorAll('li')].find((l) => l.textContent.includes(nome));
    await act(async () => {
      root.render(h(TrilhaPessoas, { trilha, trilhas: [trilha], equipe, podeMudar: (p) => podeTrocarNivel(eu, p), onGravar: vi.fn(), onTirar: vi.fn() }));
    });
    expect(linha('Ana').querySelectorAll('button')).toHaveLength(0);
    expect(linha('Ana').textContent).toContain('É você. Só o gestor muda o seu nível.');
    expect(linha('Bruno').querySelectorAll('button')).toHaveLength(2);

    await act(async () => {
      root.render(h(TrilhaPessoas, { trilha, trilhas: [trilha], equipe: { naTrilha: [], deFora: equipe.naTrilha }, podeMudar: (p) => podeTrocarNivel(eu, p), onGravar: vi.fn(), onTirar: vi.fn() }));
    });
    expect(linha('Ana').querySelectorAll('button')).toHaveLength(0);
    expect(linha('Bruno').textContent).toContain('Pôr na trilha');
  });
});

describe('quem troca o nível de quem', () => {
  const comCarreira = { role: 'consultant', acesso: { permissoes: ['carreira.equipe'] } };
  it('o gestor troca de todos, os outros nunca o próprio', () => {
    const gestor = { id: 'g', role: 'admin', professorId: 'p1' };
    expect(podeTrocarNivel(gestor, { tipo: 'professor', id: 'p1' })).toBe(true);
    const eu = { ...comCarreira, id: 'u1', professorId: 'p1' };
    expect(podeTrocarNivel(eu, { tipo: 'professor', id: 'p1' })).toBe(false);
    expect(podeTrocarNivel(eu, { tipo: 'professor', id: 'p2' })).toBe(true);
    expect(podeTrocarNivel(eu, { tipo: 'consultor', id: 'u1' })).toBe(false);
    expect(podeTrocarNivel(eu, { tipo: 'consultor', id: 'u2' })).toBe(true);
  });
  it('sem a permissão, de ninguém', () => {
    expect(podeTrocarNivel({ id: 'u1', role: 'consultant' }, { tipo: 'consultor', id: 'u2' })).toBe(false);
    expect(podeTrocarNivel(null, { tipo: 'consultor', id: 'u2' })).toBe(false);
  });
});

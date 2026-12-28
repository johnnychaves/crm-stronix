// @vitest-environment jsdom
// O menu Pesquisas e a chave dele na Loja da Gestão (Johnny, 22/12/2026).
import { act, createElement as h, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter, useLocation } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
globalThis.ResizeObserver ||= class { observe() {} unobserve() {} disconnect() {} };

const s = vi.hoisted(() => ({ nps: null, respostas: null, dados: null, pedido: null }));
const ligarPesquisas = vi.hoisted(() => vi.fn(async () => {}));
vi.mock('../../hooks/useComunidade.js', () => ({ useConfigDaComunidade: () => ({ ligada: false, metas: {}, pronta: false, erro: false }), useResumoDaComunidade: () => ({ dados: null, erro: false, reler: () => {} }) }));
vi.mock('../firebase.js', () => ({ appId: 'acad', db: {}, auth: {} }));
vi.mock('../pesquisasLojaWrites.js', () => ({ ligarPesquisas }));
vi.mock('../npsWrites.js', () => ({ abrirPesquisa: vi.fn(), encerrarPesquisa: vi.fn(), excluirRascunho: vi.fn(), gerarLinksQueFaltam: vi.fn(), salvarRascunho: vi.fn() }));
vi.mock('../notaFiscalWrites.js', () => ({ gravarConfigNota: vi.fn() }));
vi.mock('../notaFiscalApi.js', () => ({ pedirNota: vi.fn(async () => ({ conectado: false, ambiente: null })) }));
vi.mock('../../hooks/useProfessoresDados.js', () => ({ useProfessoresDados: ({ contratosEstado }) => { s.contratosEstado = contratosEstado; return s.dados; } }));
vi.mock('../../hooks/useNpsDados.js', () => ({
  useNpsDados: () => s.nps,
  useNpsRespostas: ({ pesquisaId }) => { s.pedido = pesquisaId; return { carregando: false, erro: null, ...s.respostas, respostas: (s.respostas.respostas || []).filter((r) => r.pesquisaId === pesquisaId) }; },
}));

const { ToastContext } = await import('../../contexts/ToastContext.jsx');
const { GeneralConfigContext } = await import('../../contexts/GeneralConfigContext.jsx');
const { PesquisasView } = await import('../../views/pesquisas/PesquisasView.jsx');
const { LojaView } = await import('../../views/loja/LojaView.jsx');

const toast = { show: vi.fn(), success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn(), dismiss: vi.fn() };
const ACAD = 'acad';
const GESTOR = { id: 'g1', authUid: 'u1', role: 'admin', tenantId: ACAD, tenantModules: ['faltosos'] };
const LIBERADO = { ...GESTOR, id: 'c1', role: 'consultant', acesso: { permissoes: ['pesquisas.montar'], atende: true } };
const PERGUNTAS = [{ id: 'p1', texto: 'O atendimento?', principal: true }];
const pesq = (id, nome, inicio, fim, situacao) => ({ id, nome, inicio, fim, situacao, perguntas: PERGUNTAS, perguntaAcademia: 'E a academia?', turmas: { a: 20, b: 12 }, semProfessor: 0 });
const SET = pesq('set', 'Setembro', '2027-09-01', '2027-09-20', 'aberta');
const JUN = pesq('jun', 'Junho', '2027-06-01', '2027-06-20', 'encerrada');
const TOTAIS = [
  { pesquisaId: 'set', professorId: 'a', respostas: 12, porPergunta: { p1: { soma: 108, promotores: 8, neutros: 3, detratores: 1 } } },
  { pesquisaId: 'set', academia: true, respostas: 14, porPergunta: { academia: { soma: 126, promotores: 10, neutros: 2, detratores: 2 } } },
  { pesquisaId: 'jun', professorId: 'a', respostas: 10, porPergunta: { p1: { soma: 85, promotores: 4, neutros: 5, detratores: 1 } } },
  { pesquisaId: 'jun', academia: true, respostas: 10, porPergunta: { academia: { soma: 80, promotores: 5, neutros: 2, detratores: 3 } } },
];
const resp = (id, pesquisaId, nome, professorId, nota, notaAcademia, comentario, ms) => ({ id, pesquisaId, leadId: `l-${id}`, nome, professorId, notas: nota == null ? {} : { p1: nota }, notaAcademia, comentario, criadaEm: { toMillis: () => ms, toDate: () => new Date(ms) } });
const DIA = new Date(2027, 8, 10, 10).getTime();
const RESPOSTAS = [
  resp('1', 'set', 'Lia Prado', 'a', 10, 10, 'Adoro as aulas.', DIA),
  resp('2', 'set', 'Rui Costa', 'b', 9, 4, 'O vestiário precisa de reforma.', DIA + 1),
  resp('3', 'set', 'Sem Texto', 'a', 9, 9, '', DIA + 2),
  resp('4', 'jun', 'Bia Melo', 'a', 7, 8, 'Junho foi bom.', DIA - 9e9),
];

let root;
const nav = {};
function Olho() { const l = useLocation(); useEffect(() => { nav.location = l; }); return null; }
async function montar(el, { busca = '', pesquisas = { ligada: true, pronta: true, erro: false } } = {}) {
  root = createRoot(document.body.appendChild(document.createElement('div')));
  await act(async () => {
    root.render(h(MemoryRouter, { initialEntries: [`/${ACAD}/pesquisas${busca}`] }, h(ToastContext.Provider, { value: toast }, h(GeneralConfigContext.Provider, { value: { pesquisas } }, h(Olho), el))));
  });
}
const tela = (props = {}, opcoes) => montar(h(PesquisasView, { db: {}, appUser: GESTOR, tenantId: ACAD, aba: null, onAba: vi.fn(), listenersActive: true, ...props }), opcoes);
const texto = () => document.body.textContent;
const botao = (t) => [...document.body.querySelectorAll('button, a')].find((b) => b.textContent.trim() === t || b.getAttribute('aria-label') === t);
const clicar = async (el) => { await act(async () => { el.click(); }); };

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers({ now: new Date(2027, 8, 10, 12), toFake: ['Date'] });
  s.pedido = null;
  s.nps = { pesquisas: [SET, JUN, { ...SET, id: 'ras', nome: 'Rascunho', situacao: 'rascunho' }], totais: TOTAIS, carregando: false, erro: null };
  s.respostas = { respostas: RESPOSTAS };
  s.dados = {
    professores: [{ id: 'a', nome: 'Ana Reis', npsCode: 'k7q2mx9pza', ativo: true }, { id: 'b', nome: 'Bruno Lima', ativo: true }],
    planos: [], contratos: [], clientes: [{ id: 'l-1', name: 'Lia Prado', whatsapp: '51999990001' }, { id: 'l-2', name: 'Rui Costa', whatsapp: '51999990002' }], clientesProntos: true, erro: null,
  };
});
afterEach(async () => { await act(async () => { root?.unmount(); }); root = null; document.body.innerHTML = ''; vi.useRealTimers(); });

describe('os contratos do App', () => {
  it('sem eles, a lista espera, e ninguém abre pesquisa com a turma vazia', async () => {
    s.dados = { ...s.dados, clientesProntos: false };
    await tela({ aba: 'todas', contratosEstado: 'carregando' });
    expect(s.contratosEstado).toBe('carregando');
    expect(texto()).toContain('Carregando as pesquisas…');
    expect(botao('Abrir')).toBe(undefined);
  });
});

describe('a tela conforme a chave da Loja', () => {
  it('desligada: diz isso, leva o gestor à Loja e não mostra nota nenhuma', async () => {
    await tela({}, { pesquisas: { ligada: false, pronta: true, erro: false } });
    expect(texto()).toContain('As Pesquisas estão desligadas.');
    expect(botao('Abrir a Loja').getAttribute('href')).toBe(`/${ACAD}/loja`);
    expect(document.querySelector('[role="tab"]')).toBe(null);
  });

  it('enquanto lê e quando a leitura falha, nunca diz que está desligada', async () => {
    await tela({}, { pesquisas: { ligada: false, pronta: false, erro: false } });
    expect(texto()).toContain('Carregando as pesquisas…');
    expect(texto()).not.toContain('desligadas');
    await act(async () => { root.unmount(); });
    await tela({}, { pesquisas: { ligada: false, pronta: true, erro: true } });
    expect(document.querySelector('[role="alert"]').textContent).toContain('Não deu para carregar as pesquisas');
    expect(texto()).not.toContain('desligadas');
  });
});

describe('Resultado', () => {
  it('abre na pesquisa aberta, com a academia, a participação, os professores e os comentários', async () => {
    await tela();
    expect(s.pedido).toBe('set');
    expect(document.querySelector('[aria-label="Participação"]').textContent).toMatch(/14 de 32 alunos responderam/);
    expect(document.querySelector('[aria-label="Evolução da nota da academia"] svg').getAttribute('aria-label')).toBe('Junho: +20, Setembro: +57');
    expect(texto()).toContain('Setembro ainda está aberta e pode mudar.');
    expect(document.querySelector('[aria-labelledby="pesq-profs"]').textContent).toMatch(/Ana Reis.*9,0.*Bruno Lima/);
    expect(texto()).toContain('Adoro as aulas.');
  });

  it('a pesquisa do endereço vale; a que não existe cai na padrão', async () => {
    await tela({}, { busca: '?pesquisa=jun' });
    expect(s.pedido).toBe('jun');
    expect(texto()).toContain('Junho foi bom.');
    await act(async () => { root.unmount(); });
    await tela({}, { busca: '?pesquisa=sumiu' });
    expect(s.pedido).toBe('set');
  });

  it('sem pesquisa aberta até hoje, convida a criar; carregando e erro não viram vazio', async () => {
    s.nps = { ...s.nps, pesquisas: [], totais: [] };
    const onAba = vi.fn();
    await tela({ onAba });
    expect(texto()).toContain('Nenhuma pesquisa foi aberta ainda.');
    await clicar(botao('Criar a primeira pesquisa'));
    expect(onAba).toHaveBeenCalledWith('todas');
    for (const [estado, diz] of [[{ carregando: true }, 'Carregando as pesquisas…'], [{ erro: new Error('x') }, 'Não deu para carregar as pesquisas.']]) {
      await act(async () => { root.unmount(); });
      s.nps = { pesquisas: [], totais: [], carregando: false, erro: null, ...estado };
      await tela();
      expect(texto()).toContain(diz);
      expect(texto()).not.toContain('Nenhuma pesquisa');
    }
  });
});

describe('Comentários', () => {
  it('filtra pela nota mais baixa e guarda no endereço, com a conta em cada pílula', async () => {
    await tela({ aba: 'comentarios' });
    const grupo = document.querySelector('[role="group"][aria-label="Filtrar pela nota"]');
    const pilulas = () => [...grupo.querySelectorAll('button')];
    expect(pilulas()[0].textContent).toBe('Todos 2');
    const baixa = pilulas().find((b) => b.textContent.startsWith('Nota baixa'));
    await clicar(baixa);
    expect(nav.location.search).toBe('?nota=baixa');
    expect(texto()).toContain('O vestiário precisa de reforma.');
    expect(texto()).not.toContain('Adoro as aulas.');
  });

  it('só quem deu nota baixa ganha o Conversar', async () => {
    await tela({ aba: 'comentarios' });
    const linha = (nome) => [...document.querySelectorAll('li')].find((l) => l.textContent.includes(nome));
    expect(linha('Rui Costa').querySelector('button').textContent).toContain('Conversar');
    expect(linha('Lia Prado').querySelector('button')).toBe(null);
  });

  it('a leitura que falha avisa, e não diz que ninguém comentou', async () => {
    s.respostas = { respostas: [], erro: new Error('x') };
    await tela({ aba: 'comentarios' });
    expect(document.querySelector('[role="alert"]').textContent).toContain('Não deu para ler os comentários');
    expect(texto()).not.toContain('Ninguém comentou');
  });
});

describe('Professores', () => {
  const linha = (nome) => [...document.querySelectorAll('[aria-labelledby="pesq-profs"] li button')].find((b) => b.textContent.includes(nome));
  const gaveta = () => document.querySelector('[role="dialog"]');

  it('o endereço de antes abre o Resultado, e o toque traz a nota anterior, as faixas e o link; o perfil só para quem abre a Carreira', async () => {
    const writeText = vi.fn(async () => {});
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    await tela({ aba: 'professores' });
    expect(document.querySelector('[role="tab"][aria-selected="true"]').textContent).toBe('Resultado');
    await clicar(linha('Ana Reis'));
    expect(gaveta().textContent).toMatch(/Ana Reis.*9,00.*Responderam12 de 20 \(60%\)Junho8,50/);
    expect(gaveta().textContent).toContain('9 e 1087 e 830 a 61');
    expect(botao('Ver detalhes de Ana Reis').getAttribute('href')).toBe(`/${ACAD}/carreira/professor/a/nps`);
    await clicar(botao('Copiar o link de Ana Reis'));
    expect(writeText.mock.calls[0][0]).toContain(`/avaliar/${ACAD}/k7q2mx9pza`);
    await act(async () => { root.unmount(); });
    await tela({ appUser: LIBERADO });
    await clicar(linha('Bruno Lima'));
    expect(gaveta().textContent).toContain('Nenhuma resposta ainda');
    expect(botao('Copiar o link de Bruno Lima')).toBeUndefined();
    expect(botao('Ver detalhes de Bruno Lima')).toBeUndefined();
  });
});

describe('Todas as pesquisas', () => {
  it('traz a lista com o rascunho, sem o seletor de pesquisa', async () => {
    await tela({ aba: 'todas' });
    expect(texto()).toContain('Rascunho');
    expect(texto()).toContain('Junho');
  });

  it('espera os clientes, porque a turma da pesquisa sai deles', async () => {
    s.dados = { ...s.dados, clientes: [], clientesProntos: false };
    await tela({ aba: 'todas' });
    expect(document.querySelector('[role="tabpanel"][data-state="active"]').textContent).toBe('Carregando as pesquisas…');
  });
});

describe('a chave na Loja', () => {
  const loja = (appUser, pesquisas) => montar(h(LojaView, { db: {}, appUser, tenantId: ACAD, sub: null }), { pesquisas });
  const chave = () => document.querySelector('[role="switch"][aria-label="Pesquisas dos alunos"]');
  const janela = () => document.querySelector('[role="dialog"]');

  it('ligar e desligar confirmam antes; Agora não não grava', async () => {
    await loja(GESTOR, { ligada: false, pronta: true, erro: false });
    await clicar(chave());
    expect(janela().textContent).toContain('Ligar as Pesquisas?');
    await clicar(botao('Agora não'));
    expect(ligarPesquisas).not.toHaveBeenCalled();
    await clicar(chave());
    await clicar(botao('Ligar'));
    expect(ligarPesquisas).toHaveBeenCalledWith({ db: {}, ligar: true, appUser: GESTOR });
    expect(janela()).toBe(null);
    await act(async () => { root.unmount(); });
    await loja(GESTOR, { ligada: true, pronta: true, erro: false });
    await clicar(chave());
    expect(janela().textContent).toContain('As notas e os comentários ficam guardados');
    await clicar(botao('Desligar'));
    expect(ligarPesquisas).toHaveBeenLastCalledWith({ db: {}, ligar: false, appUser: GESTOR });
  });

  it('a falha fica na janela', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    ligarPesquisas.mockRejectedValueOnce(new Error('permission-denied'));
    await loja(GESTOR, { ligada: false, pronta: true, erro: false });
    await clicar(chave());
    await clicar(botao('Ligar'));
    expect(janela().querySelector('[role="alert"]').textContent).toBe('Não deu para salvar. Tente de novo.');
    expect(toast.success).not.toHaveBeenCalled();
  });

  it('só o gestor tem a chave, e ela espera a leitura', async () => {
    await loja({ ...LIBERADO, acesso: { permissoes: ['pesquisas.montar', 'cfg.contratos'], atende: true } }, { ligada: true, pronta: true, erro: false });
    expect(chave()).toBe(null);
    await act(async () => { root.unmount(); });
    await loja(GESTOR, { ligada: false, pronta: false, erro: false });
    expect(chave()).toBe(null);
  });
});

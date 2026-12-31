// @vitest-environment jsdom
// Os treinos, as mensagens e as avaliações do STRONIX Coach nas Metas do
// professor (MetaDoProfessorGestao) e da coordenação (MetaDaCoordenacao).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement as h, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router';
import { RESPOSTA } from './fixtures/metaDaCoordenacao.js';

const api = vi.hoisted(() => ({ ler: vi.fn(), gravar: vi.fn(), coordenacao: vi.fn() }));
vi.mock('../metaTreinosApi.js', () => ({ lerMetaDosTreinos: api.ler, gravarNaMetaDosTreinos: api.gravar }));
vi.mock('../coordenacaoApi.js', () => ({ lerMetaDaCoordenacao: api.coordenacao, registrarConversa: vi.fn(), decidirPedido: vi.fn() }));
const LEADS = new Map([
  ['l1', { id: 'l1', name: 'Carla Nunes', whatsapp: '51999990001' }],
  ['l2', { id: 'l2', name: 'Davi Prado', whatsapp: '51999990002' }],
  ['l3', { id: 'l3', name: 'Elisa Rocha', whatsapp: '51999990003' }],
]);
vi.mock('../../hooks/useLeadsPorId.js', () => ({ useLeadsPorId: ({ ids }) => new Map(ids.filter((id) => LEADS.has(id)).map((id) => [id, LEADS.get(id)])) }));

const { MetaDaCoordenacao } = await import('../../views/meta/MetaDaCoordenacao.jsx');
const { MetaDoProfessorGestao } = await import('../../views/meta/MetaDoProfessorGestao.jsx');
const { esquecerMetaDosTreinos, useMetaDosTreinos } = await import('../../hooks/useMetaDosTreinos.js');
const { esquecerMetaDaCoordenacao } = await import('../../hooks/useMetaDaCoordenacao.js');
const { GeneralConfigContext } = await import('../../contexts/GeneralConfigContext.jsx');
const { ToastProvider } = await import('../../contexts/ToastContext.jsx');
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };
Element.prototype.scrollIntoView ??= () => {};

const base = { professorId: 'p1', tom: 'warn', texto: '', resumo: '', fato: '', urgente: false, roteiro: null, abrir: '/alunos/x', vence: null, mensagem: null, combinado: null };
const TAREFAS = [
  { ...base, id: 'm1', leadId: 'l1', nome: 'Carla N.', grupo: 'mensagens', tag: 'Dor', tom: 'bad', mensagem: { tipo: 'nota', id: 'n1', visto: 'v1', texto: 'Senti o **ombro** hoje', em: '2026-12-31T10:00:00Z', dor: true, respostas: [], frases: ['Vou ajustar seu treino.'] } },
  { ...base, id: 't1', leadId: 'l2', nome: 'Davi P.', grupo: 'vencidos', tag: 'Venceu há 3 dias', tom: 'bad', texto: 'O treino **Hipertrofia** venceu.', resumo: 'Hipertrofia', roteiro: 'vencendo', vence: '2026-12-28' },
  { ...base, id: 'a1', leadId: 'l3', nome: 'Elisa R.', grupo: 'avaliacoes', tag: 'Venceu há 9 dias', texto: 'A avaliação venceu em **22/12**.', resumo: 'Venceu em 22/12', roteiro: 'avaliacaoFisica', vence: '2026-12-22' },
];
const DO_COACH = { ligado: true, tarefas: TAREFAS, feitos: [], coach: 'https://coach.exemplo', roteiros: { roteiros: { vencendo: { titulo: 'Treino vencendo', mensagens: ['Oi, {nome}! {fim}'] }, avaliacaoFisica: { titulo: 'Avaliação', mensagens: ['Oi, {nome}! Vamos marcar sua avaliação?'] } } } };
const NOW = new Date('2026-12-31T15:00:00Z');

function Professor() {
  const doCoach = useMetaDosTreinos({ db: {}, quem: 't:u', professorId: 'p1', listenersActive: true });
  return h(MetaDoProfessorGestao, {
    now: NOW, live: true, nomeVisto: 'Ana', gestorVendo: false, professorLigado: true, idDoProfessor: 'p1', ultimaImportacao: null, ultimaContaCatraca: '2026-12-31',
    marcos: [7, 14, 30], estados: [], leadsById: new Map(), aulas: [], onRegistrar: vi.fn(), onJaVoltou: vi.fn(), treinos: { ...doCoach, eu: 'Ana', academia: 'STRONIX' },
  });
}
function Coordenacao({ inicial = null }) {
  const [foco, setFoco] = useState(inicial);
  return h(MetaDaCoordenacao, { db: {}, chave: 't:u', eu: 'Lia', academia: 'STRONIX', gestor: false, listenersActive: true, professoresAtivos: [], onVerProfessor: vi.fn(), seletor: null, foco, onFoco: setFoco });
}
let root = null;
async function montar(tela, p) {
  root = createRoot(document.body.appendChild(document.createElement('div')));
  await act(async () => { root.render(h(MemoryRouter, null, h(ToastProvider, null, h(GeneralConfigContext.Provider, { value: { professores: [{ id: 'p1', nome: 'Ana Beatriz' }] } }, h(tela, p))))); });
}
beforeEach(() => {
  api.ler.mockReset().mockResolvedValue(DO_COACH);
  api.gravar.mockReset().mockResolvedValue({ ok: true });
  api.coordenacao.mockReset().mockResolvedValue(RESPOSTA);
});
afterEach(async () => {
  await act(async () => { root?.unmount(); });
  document.body.innerHTML = '';
  esquecerMetaDosTreinos();
  esquecerMetaDaCoordenacao();
});

const texto = () => document.body.textContent;
const quem = () => document.querySelector('section[aria-label^="Agora"]')?.getAttribute('aria-label').replace('Agora: ', '');
const janela = () => document.querySelector('[role=dialog]');
const achar = (t, onde = document) => [...onde.querySelectorAll('button, a, [role=radio], [role=tab]')].find((b) => (t instanceof RegExp ? t.test(b.textContent) : b.textContent.trim() === t));
async function clicar(t, onde) {
  const b = achar(t, onde);
  expect(b, String(t)).toBeTruthy();
  await act(async () => { b.click(); });
}
async function escrever(campo, valor) {
  const proto = campo.tagName === 'TEXTAREA' ? HTMLTextAreaElement : HTMLInputElement;
  await act(async () => {
    Object.getOwnPropertyDescriptor(proto.prototype, 'value').set.call(campo, valor);
    campo.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

describe('professor', () => {
  it('responde a mensagem do aluno, e ela sai da lista', async () => {
    await montar(Professor);
    await clicar(/^Mensagens/);
    expect(quem()).toBe('Carla Nunes');
    expect(texto()).toContain('Senti o ombro hoje');
    await clicar('Responder');
    await escrever(janela().querySelector('textarea'), 'Vamos trocar o exercício.');
    api.ler.mockResolvedValue({ ...DO_COACH, tarefas: TAREFAS.slice(1) });
    await clicar(/^Enviar/, janela());
    expect(api.gravar).toHaveBeenCalledWith({ leadId: 'l1', professorId: 'p1', tipo: 'nota', dados: { id: 'n1', visto: 'v1', resposta: 'Vamos trocar o exercício.' } });
    expect(janela()).toBeNull();
    expect(quem()).not.toBe('Carla Nunes');
  });
  it('"Já vi" marca sem resposta', async () => {
    await montar(Professor);
    await clicar(/^Mensagens/);
    await clicar('Já vi');
    expect(api.gravar.mock.calls[0][0].dados).toEqual({ id: 'n1', visto: 'v1' });
  });
  it('o treino vencido abre no Coach e tem a mensagem pronta com o nome e a data', async () => {
    await montar(Professor);
    await clicar(/^Treinos vencidos/);
    expect(quem()).toBe('Davi Prado');
    expect(achar('Montar o treino no Coach').getAttribute('href')).toBe('https://coach.exemplo/alunos/x');
    await clicar('Mensagem pronta');
    expect(janela().querySelector('textarea').value).toBe('Oi, Davi! Seu treino terminou em 28/12.');
  });
  it('o Coach fora do ar não esconde os faltosos: avisa e deixa tentar de novo', async () => {
    api.ler.mockRejectedValue(new Error('O STRONIX Coach não respondeu.'));
    await montar(Professor);
    expect(texto()).toContain('Não deu para ler os treinos e as mensagens do Coach.');
    expect(achar(/^Faltosos/)).toBeTruthy();
    api.ler.mockResolvedValue(DO_COACH);
    await clicar('Tentar de novo');
    expect(achar(/^Mensagens/)).toBeTruthy();
  });
  it('sem o Coach ligado, fica só o que já existia', async () => {
    api.ler.mockResolvedValue({ ligado: false, tarefas: [] });
    await montar(Professor);
    expect(achar(/^Faltosos/)).toBeTruthy();
    expect(achar(/^Mensagens/)).toBeFalsy();
  });
});

describe('coordenação', () => {
  it('registra a conversa da avaliação física, com o dia combinado', async () => {
    await montar(Coordenacao);
    await clicar(/^Avaliações/);
    expect(quem()).toBe('Elisa Rocha');
    expect(texto()).toContain('Ana Beatriz');
    await clicar('Mensagem pronta');
    expect(janela().querySelector('textarea').value).toBe('Oi, Elisa! Vamos marcar sua avaliação?');
    await act(async () => { document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); });
    await clicar('Registrar conversa');
    await clicar('Registrar', janela());
    expect(api.gravar).not.toHaveBeenCalled();
    await clicar(/^WhatsApp/, janela());
    await clicar(/^Combinou/, janela());
    expect(janela().textContent).toContain('Escolha um dia até');
    expect(janela().textContent).toContain('Elisa Rocha');
  });
  it('sem resposta grava na academia inteira', async () => {
    await montar(Coordenacao, { inicial: 'avaliacoes' });
    await clicar('Registrar conversa');
    await clicar(/^WhatsApp/, janela());
    await clicar(/^Não respondeu/, janela());
    api.ler.mockResolvedValue({ ...DO_COACH, tarefas: [] });
    await clicar('Registrar', janela());
    expect(api.gravar).toHaveBeenCalledWith({ leadId: 'l3', professorId: null, tipo: 'avaliacao', dados: { canal: 'whatsapp', resultado: 'nao_respondeu', observacao: '' } });
    expect(texto()).toContain('Nenhuma avaliação para marcar');
  });
  it('sem o Coach a aba some e o resto continua', async () => {
    api.ler.mockRejectedValue(new Error('O STRONIX Coach não respondeu.'));
    await montar(Coordenacao, { inicial: 'avaliacoes' });
    expect(achar(/^Avaliações/)).toBeFalsy();
    expect(quem()).toBe('Marina Albuquerque');
    expect(texto()).toContain('Não deu para ler as avaliações físicas.');
  });
});

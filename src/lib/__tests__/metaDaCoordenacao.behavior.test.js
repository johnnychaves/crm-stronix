// @vitest-environment jsdom
// A Meta do Coordenador e a do Gestor (src/views/meta/MetaDaCoordenacao.jsx).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement as h, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router';
import { RESPOSTA } from './fixtures/metaDaCoordenacao.js';

const api = vi.hoisted(() => ({ ler: vi.fn(), contato: vi.fn(), decidir: vi.fn() }));
vi.mock('../coordenacaoApi.js', () => ({ lerMetaDaCoordenacao: api.ler, registrarConversa: api.contato, decidirPedido: api.decidir }));
vi.mock('../metaTreinosApi.js', () => ({ lerMetaDosTreinos: async () => ({ ligado: false, tarefas: [] }), gravarNaMetaDosTreinos: vi.fn() }));

const { MetaDaCoordenacao } = await import('../../views/meta/MetaDaCoordenacao.jsx');
const { esquecerMetaDaCoordenacao } = await import('../../hooks/useMetaDaCoordenacao.js');
const { GeneralConfigContext } = await import('../../contexts/GeneralConfigContext.jsx');
const { ToastProvider } = await import('../../contexts/ToastContext.jsx');
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };
Element.prototype.scrollIntoView ??= () => {};

const PROFESSORES = [{ id: 'p1', nome: 'Ana Beatriz', ativo: true }, { id: 'p2', nome: 'Bruno Sá', ativo: true }];
const CONFIG = { professores: PROFESSORES };
const onVerProfessor = vi.fn();
function Tela({ inicial, ...p }) {
  const [foco, setFoco] = useState(inicial ?? null);
  return h(MetaDaCoordenacao, { chave: 't:u', gestor: false, listenersActive: true, professoresAtivos: PROFESSORES, onVerProfessor, seletor: null, ...p, foco, onFoco: setFoco });
}
let root = null;
async function montar(p = {}) {
  const div = document.body.appendChild(document.createElement('div'));
  root = createRoot(div);
  await act(async () => { root.render(h(MemoryRouter, null, h(ToastProvider, null, h(GeneralConfigContext.Provider, { value: CONFIG }, h(Tela, p))))); });
}
beforeEach(() => {
  api.ler.mockReset().mockResolvedValue(RESPOSTA);
  api.contato.mockReset().mockResolvedValue({ ok: true });
  api.decidir.mockReset().mockResolvedValue({ ok: true });
  onVerProfessor.mockReset();
});
afterEach(async () => {
  await act(async () => { root?.unmount(); });
  document.body.innerHTML = '';
  esquecerMetaDaCoordenacao();
});

const texto = () => document.body.textContent;
const agora = () => document.querySelector('section[aria-label^="Agora"]');
const quem = () => agora()?.getAttribute('aria-label').replace('Agora: ', '');
const janela = () => document.querySelector('[role=dialog]');
const achar = (t, onde = document) => [...onde.querySelectorAll('button, [role=radio], [role=tab]')].find((b) => (t instanceof RegExp ? t.test(b.textContent) : b.textContent.trim() === t));
async function clicar(t, onde) {
  const b = achar(t, onde);
  expect(b, String(t)).toBeTruthy();
  await act(async () => { b.click(); });
}
async function escrever(valor) {
  const c = janela().querySelector('textarea');
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(c, valor);
    c.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

describe('coordenador', () => {
  it('abre em quem quer cancelar, sem os números nem o que é do gestor', async () => {
    await montar();
    expect(quem()).toBe('Marina Albuquerque');
    expect(texto()).toContain('1 de 6 tarefas feitas na semana');
    expect(texto()).not.toContain('Precisa de você');
    expect(texto()).not.toContain('Alunos com contrato');
    expect(achar('Pedir ao gestor')).toBeTruthy();
  });
  it('Pular manda para o fim da fila', async () => {
    await montar();
    await clicar('Pular por agora');
    expect(quem()).toBe('Diego Farias');
    expect(agora().textContent).toContain('Mandei mensagem de manhã.');
  });
  it('registra a conversa: diz o que falta, pede o motivo e grava com a chave lida', async () => {
    await montar({ inicial: 'renovar' });
    expect(quem()).toBe('Otávio Lins');
    expect(texto()).toContain('Mais 1 contrato vence de 61 a 90 dias.');
    await clicar('Registrar conversa');
    await clicar('Registrar', janela());
    expect(api.contato).not.toHaveBeenCalled();
    expect(janela().textContent).toContain('Escolha como foi o contato.');
    await clicar(/^WhatsApp/, janela());
    await clicar(/^Não vai renovar|^Não quer/, janela());
    expect(janela().textContent).toContain('Escolha o motivo.');
    await clicar(/^Financeiro|^Preço|^Dinheiro/, janela());
    api.ler.mockResolvedValue({ ...RESPOSTA, itens: RESPOSTA.itens.filter((i) => i.leadId !== 'r1') });
    await clicar('Registrar', janela());
    expect(api.contato).toHaveBeenCalledWith(expect.objectContaining({ leadId: 'r1', area: 'renovacao', chave: 'r1-1', canal: 'whatsapp', resultado: 'nao_quer', motivo: expect.any(String) }));
    expect(janela()).toBeNull();
    expect(quem()).toBe('Sofia Brandão');
    expect(api.ler).toHaveBeenCalledTimes(2);
  });
  it('o pedido ao gestor vai como uma conversa em que o aluno está pensando', async () => {
    await montar();
    await clicar('Pedir ao gestor');
    await clicar(/^WhatsApp/, janela());
    await escrever(' Um mês sem cobrar ');
    await clicar('Enviar pedido', janela());
    expect(api.contato).toHaveBeenCalledWith(expect.objectContaining({ leadId: 'c1', resultado: 'pensando', pedirAoGestor: 'Um mês sem cobrar' }));
  });
  it('o aluno que mudou em outra tela: a janela diz, nada some e a lista é relida', async () => {
    api.contato.mockRejectedValue(Object.assign(new Error('Este aluno mudou em outra tela.'), { mudou: true }));
    await montar({ inicial: 'vencidos' });
    await clicar('Registrar conversa');
    await clicar(/^WhatsApp/, janela());
    await clicar(/^Vai renovar/, janela());
    await clicar('Registrar', janela());
    expect(janela().textContent).toContain('Este aluno mudou em outra tela.');
    expect(api.ler).toHaveBeenCalledTimes(2);
    expect(quem()).toBe('Caio Mendes');
  });
  it('a Equipe leva à Meta do professor', async () => {
    await montar({ inicial: 'equipe' });
    expect(texto()).toContain('6 paradas há mais de 3 dias');
    await clicar('Ver a Meta de Ana Beatriz');
    expect(onVerProfessor).toHaveBeenCalledWith('p1');
  });
  it('sem poder ver a dos outros, a Equipe não oferece o Ver', async () => {
    await montar({ inicial: 'equipe', professoresAtivos: [] });
    expect(achar('Ver a Meta de Ana Beatriz')).toBeUndefined();
  });
  it('link com o grupo do gestor abre o primeiro grupo dele', async () => {
    await montar({ inicial: 'voce' });
    expect(quem()).toBe('Marina Albuquerque');
  });
});

describe('gestor', () => {
  it('abre no que precisa dele, com os números da academia', async () => {
    await montar({ gestor: true });
    expect(quem()).toBe('Marina Albuquerque');
    expect(texto()).toContain('412');
    expect(texto()).toContain('17 de 24');
    expect(texto()).toContain('Ana tem 6 alunos parados');
    expect(texto()).toContain('1 faltoso sem professor');
  });
  it('"Ver a conversa" abre o aluno em Querem cancelar', async () => {
    await montar({ gestor: true });
    await clicar('Pular por agora');
    await clicar(/Fazer agora: Marina/);
    await clicar('Ver a conversa');
    expect(quem()).toBe('Marina Albuquerque');
    expect(achar('Registrar conversa')).toBeTruthy();
  });
  it('responde ao pedido da coordenação', async () => {
    await montar({ gestor: true });
    await clicar('Pular por agora');
    expect(quem()).toBe('Helena Prado');
    await clicar('Responder');
    await clicar('Enviar resposta', janela());
    expect(api.decidir).not.toHaveBeenCalled();
    await clicar(/A coordenação volta a conversar/, janela());
    await escrever('Pode, só um mês.');
    await clicar('Enviar resposta', janela());
    expect(api.decidir).toHaveBeenCalledWith({ leadId: 'c3', chave: 'c3-1', decisao: 'sim', resposta: 'Pode, só um mês.' });
  });
});

describe('leitura', () => {
  it('a falha diz o que houve e tenta de novo', async () => {
    api.ler.mockRejectedValueOnce(new Error('Sem conexão agora. Tente de novo.'));
    await montar();
    expect(texto()).toContain('Não deu para abrir a Meta');
    await clicar('Tentar de novo');
    expect(quem()).toBe('Marina Albuquerque');
  });
  it('a falha na releitura mantém a lista na tela', async () => {
    await montar();
    api.ler.mockRejectedValueOnce(new Error('Sem conexão agora.'));
    await clicar('Pedir ao gestor');
    await clicar(/^WhatsApp/, janela());
    await escrever('x');
    await clicar('Enviar pedido', janela());
    expect(texto()).toContain('Não deu para atualizar a lista.');
    // Quem acabou de ser gravado continua fora.
    expect(quem()).toBe('Diego Farias');
  });
  it('na pausa por inatividade não lê', async () => {
    await montar({ listenersActive: false });
    expect(api.ler).not.toHaveBeenCalled();
  });
});

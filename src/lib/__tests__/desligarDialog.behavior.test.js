// @vitest-environment jsdom
// src/lib/__tests__/desligarDialog.behavior.test.js
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createElement as h, act, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router';

const feito = vi.hoisted(() => ({
  pedidos: [], blocos: [], readmissoes: [], resposta: null, readmitirResposta: null, leads: { consultantId: [], professorId: [] }, falhaLeitura: false, desligadas: 0,
}));
vi.mock('../equipe/acessoApi.js', () => ({
  desligarPessoa: async (args) => { feito.pedidos.push(args); return feito.resposta ?? { ok: true, alunosPassados: 2 }; },
}));
vi.mock('../equipe/equipeWrites.js', () => ({
  gravarBloco: async (_db, pessoa, campos) => { feito.blocos.push({ id: pessoa.id, campos }); },
  readmitir: async (_db, pessoa, campos) => { feito.readmissoes.push({ id: pessoa.id, ...campos }); return feito.readmitirResposta; },
  JA_VOLTOU: 'equipe/ja-voltou',
}));
vi.mock('../settingsLeads.js', () => ({
  leadsWhere: async (_db, campo) => { if (feito.falhaLeitura) throw new Error('offline'); return feito.leads[campo]; },
}));
vi.mock('../../contexts/ToastContext.jsx', () => ({ useToast: () => ({ success: () => {}, error: () => {}, warning: () => {}, info: () => {} }) }));

const { DesligarDialog } = await import('../../views/settings/equipe/DesligarDialog.jsx');
const { ReadmitirDialog } = await import('../../views/settings/equipe/ReadmitirDialog.jsx');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };
let root;
afterEach(async () => {
  await act(async () => root?.unmount()); document.body.innerHTML = '';
  Object.assign(feito, { pedidos: [], blocos: [], readmissoes: [], resposta: null, readmitirResposta: null, leads: { consultantId: [], professorId: [] }, falhaLeitura: false, desligadas: 0 });
});

const AGORA = new Date(2026, 10, 26);
const professores = [
  { id: 'p-ma', nome: 'Marina', modalidadeIds: ['m-func'] },
  { id: 'p-ti', nome: 'Tiago', modalidadeIds: ['m-func'] },
];
const marina = { id: 'p-ma', nome: 'Marina Prado', funcao: 'professor', ficha: { id: 'p-ma' }, user: null, professor: professores[0], acesso: 'sem' };
const ana = { id: 'f-ana', nome: 'Ana Souza', funcao: 'consultor', ficha: { id: 'f-ana', convite: null }, user: { id: 'uid-ana', name: 'Ana' }, professor: null, acesso: 'com' };

// O diálogo abre pelo botão, como na ficha, para o foco voltar a ele.
function Casca({ Dialogo, props }) {
  const [aberto, setAberto] = useState(false);
  return h('div', null,
    h('h1', { tabIndex: -1 }, 'Ficha'),
    h('button', { type: 'button', onClick: () => setAberto(true) }, 'Abrir'),
    aberto && h(Dialogo, { open: true, onOpenChange: setAberto, db: {}, appUser: { id: 'g1', name: 'Johnny' }, agora: AGORA, ...props }));
}

const espera = () => new Promise((r) => setTimeout(r, 0));
async function montar(Dialogo, props) {
  const el = document.createElement('div');
  document.body.appendChild(el);
  root = createRoot(el);
  await act(async () => { root.render(h(MemoryRouter, null, h(Casca, { Dialogo, props }))); });
  const abrir = [...document.querySelectorAll('button')].find((b) => b.textContent === 'Abrir');
  abrir.focus();
  await act(async () => { abrir.click(); await espera(); });
  return abrir;
}
const desligar = (pessoa, extra = {}) => montar(DesligarDialog, {
  pessoa, professores, modalities: [{ id: 'm-func', name: 'Funcional' }], tenantId: 'acad', onDesligada: () => { feito.desligadas += 1; }, ...extra,
});
const dialogo = () => document.querySelector('[role="dialog"]');
const botao = (t) => [...document.querySelectorAll('button')].find((b) => b.textContent.trim().startsWith(t));
const clicar = async (el) => act(async () => { el.click(); await espera(); });
async function digitarData(valor) {
  const data = dialogo().querySelector('input[type="date"]');
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
  await act(async () => { setter.call(data, valor); data.dispatchEvent(new Event('input', { bubbles: true })); });
}
// Clica com o foco no botão e confere, durante a gravação, que ele não sai do
// alcance do foco (nem disabled nem dentro do inert). Devolve o botão.
async function clicarGravando(texto, soltar) {
  const btn = botao(texto);
  btn.focus();
  await clicar(btn);
  expect(btn.disabled).toBe(false);
  expect(btn.getAttribute('aria-disabled')).toBe('true');
  expect(btn.closest('[inert]')).toBeNull();
  await act(async () => { soltar(); await espera(); });
  return btn;
}
async function escolher(select, valor) {
  const setter = Object.getOwnPropertyDescriptor(window.HTMLSelectElement.prototype, 'value').set;
  await act(async () => { setter.call(select, valor); select.dispatchEvent(new Event('change', { bubbles: true })); });
}

describe('Desligar', () => {
  it('consultor com leads: não deixa desligar e leva a Transferir carteira', async () => {
    feito.leads.consultantId = [{ id: 'l1' }, { id: 'l2' }];
    await desligar(ana);
    expect(dialogo().textContent).toContain('2 leads');
    const link = [...dialogo().querySelectorAll('a')].find((a) => a.textContent.includes('Transferir carteira'));
    expect(link.getAttribute('href')).toBe('/acad/configuracoes/transferencia');
    expect(botao('Desligar Ana').disabled).toBe(true);
  });

  it('consultor sem leads: diz que o acesso sai e manda o pedido', async () => {
    await desligar(ana);
    expect(dialogo().textContent).toContain('O acesso de Ana ao app sai agora e as sessões abertas caem.');
    expect(dialogo().textContent).toContain('Ana não tem leads na carteira.');
    // Tipo é escolha única pelo RadioGroup: a escolha vai no pedido.
    const justa = [...dialogo().querySelectorAll('[role="radio"]')].find((r) => r.textContent === 'Justa causa');
    await clicar(justa);
    expect(justa.getAttribute('aria-checked')).toBe('true');
    await clicar(botao('Desligar Ana'));
    expect(feito.pedidos[0]).toMatchObject({ fichaId: 'f-ana', data: '2026-11-26', tipoDesligamento: 'justa_causa', substitutos: {} });
    expect(feito.desligadas).toBe(1);
    expect(dialogo()).toBeNull();
  });

  it('professor com alunos: pede o substituto, mostra para quem vão e manda o pedido', async () => {
    feito.leads.professorId = [{ id: 'a1' }, { id: 'a2' }];
    await desligar(marina);
    expect(dialogo().textContent).toContain('2 alunos na carteira');
    expect(dialogo().textContent).toContain('Marina sai da agenda das aulas experimentais');
    expect(dialogo().textContent).toContain('Marina não tem acesso ao app.');
    expect(botao('Desligar Marina').disabled).toBe(true);
    await escolher(document.querySelector('select[name="sub-m-func"]'), 'p-ti');
    expect(dialogo().textContent).toContain('Os alunos de Funcional vão para Tiago.');
    await clicar(botao('Desligar Marina'));
    expect(feito.pedidos[0]).toMatchObject({ fichaId: 'p-ma', data: '2026-11-26', tipoDesligamento: 'pedido_demissao', substitutos: { 'm-func': 'p-ti' } });
  });

  it('professor sem colega na modalidade: diz isso e não deixa desligar', async () => {
    feito.leads.professorId = [{ id: 'a1' }];
    await desligar(marina, { professores: [professores[0]] });
    expect(dialogo().textContent).toContain('Nenhum outro professor ativo dá Funcional.');
    expect(botao('Desligar Marina').disabled).toBe(true);
  });

  it('professor de duas modalidades com alunos só numa: pede só o substituto dela', async () => {
    // Ninguém mais dá pilates, e os dois alunos são de funcional pelo plano.
    const dupla = { ...professores[0], modalidadeIds: ['m-func', 'm-pil'] };
    feito.leads.professorId = [{ id: 'a1', currentContractId: 'c1' }, { id: 'a2', currentContractId: 'c1' }];
    await desligar({ ...marina, professor: dupla }, {
      professores: [dupla, professores[1]],
      modalities: [{ id: 'm-func', name: 'Funcional' }, { id: 'm-pil', name: 'Pilates' }],
      planos: [{ id: 'func', modalityIds: ['m-func'] }],
      contratos: [{ id: 'c1', planId: 'func' }],
    });
    expect(dialogo().textContent).not.toContain('Nenhum outro professor ativo dá Pilates.');
    expect(document.querySelector('select[name="sub-m-pil"]')).toBeNull();
    await escolher(document.querySelector('select[name="sub-m-func"]'), 'p-ti');
    await clicar(botao('Desligar Marina'));
    expect(feito.pedidos[0].substitutos).toEqual({ 'm-func': 'p-ti' });
  });

  it('professor sem aluno nenhum: desliga sem escolher ninguém', async () => {
    await desligar(marina, { professores: [professores[0]] });
    expect(document.querySelector('select')).toBeNull();
    await clicar(botao('Desligar Marina'));
    expect(feito.pedidos[0].substitutos).toEqual({});
  });

  it('a recusa do servidor aparece como veio', async () => {
    feito.resposta = { erro: 'Essa pessoa já está desligada.' };
    await desligar(ana);
    await clicar(botao('Desligar Ana'));
    expect(dialogo().querySelector('[role="alert"]').textContent).toBe('Essa pessoa já está desligada.');
    expect(feito.desligadas).toBe(0);
  });

  it('a falha no meio diz o que já foi feito e que desligar de novo conclui', async () => {
    feito.leads.professorId = [{ id: 'a1' }, { id: 'a2' }];
    feito.resposta = { erro: 'Erro interno ao desligar.', feito: { alunosPassados: 2, professorInativo: true, acessoExcluido: false } };
    await desligar(marina);
    await escolher(document.querySelector('select[name="sub-m-func"]'), 'p-ti');
    await clicar(botao('Desligar Marina'));
    const alerta = dialogo().querySelector('[role="alert"]').textContent;
    expect(alerta).toContain('Erro interno ao desligar.');
    expect(alerta).toContain('Já foi feito: 2 alunos passados ao substituto, Marina fora da agenda.');
    expect(alerta).toContain('Desligar de novo termina o que falta.');
    expect(botao('Desligar de novo')).toBeTruthy();
  });

  it('a recusa do servidor chega com o foco no botão, e não no body', async () => {
    let soltar;
    feito.resposta = new Promise((r) => { soltar = () => r({ erro: 'Essa pessoa já está desligada.' }); });
    await desligar(ana);
    const btn = await clicarGravando('Desligar Ana', () => soltar());
    expect(dialogo().querySelector('[role="alert"]').textContent).toBe('Essa pessoa já está desligada.');
    expect(document.activeElement).toBe(btn);
    expect(document.activeElement).not.toBe(document.body);
  });

  it('a ficha mudou no meio: diz que o acesso não saiu e que desligar de novo termina', async () => {
    feito.resposta = { erro: 'A ficha mudou durante o desligamento, e o acesso ainda não saiu.', feito: { alunosPassados: 0, professorInativo: false, acessoExcluido: false } };
    await desligar(ana);
    await clicar(botao('Desligar Ana'));
    expect(dialogo().querySelector('[role="alert"]').textContent)
      .toBe('A ficha mudou durante o desligamento, e o acesso ainda não saiu. Desligar de novo termina o que falta.');
    expect(botao('Desligar de novo')).toBeTruthy();
  });

  it('data apagada: pede a data e não deixa desligar', async () => {
    await desligar(ana);
    await digitarData('');
    expect(dialogo().textContent).toContain('Escolha a data.');
    expect(botao('Desligar Ana').disabled).toBe(true);
  });

  it('sem conseguir conferir a carteira, não deixa desligar', async () => {
    feito.falhaLeitura = true;
    await desligar(ana);
    expect(dialogo().textContent).toContain('Não deu para conferir a carteira');
    expect(botao('Desligar Ana').disabled).toBe(true);
  });

  it('pessoa sem ficha: a ficha nasce antes do pedido', async () => {
    await desligar({ ...marina, ficha: null });
    await clicar(botao('Desligar Marina'));
    expect(feito.blocos).toEqual([{ id: 'p-ma', campos: {} }]);
    expect(feito.pedidos).toHaveLength(1);
  });

  it('os rótulos ficam em frase normal e o foco volta ao botão que abriu', async () => {
    const abrir = await desligar(ana);
    expect(dialogo().textContent).toContain('Data do desligamento');
    expect(dialogo().querySelector('.uppercase')).toBeNull();
    await clicar(botao('Cancelar'));
    await act(async () => { await espera(); });
    expect(dialogo()).toBeNull();
    expect(document.activeElement).toBe(abrir);
  });
});

describe('Readmitir', () => {
  const carla = {
    id: 'f-carla', nome: 'Carla Dias', funcao: 'professor', desligada: true, professor: { id: 'p-ca' }, user: null,
    ficha: { id: 'f-carla', vinculo: '', movimentacoes: [{ tipo: 'admissao', data: '2022-02-07' }, { tipo: 'desligamento', data: '2023-12-15' }] },
  };
  const readmitir = (pessoa = carla) => montar(ReadmitirDialog, { pessoa });

  it('pede o vínculo e grava a readmissão', async () => {
    await readmitir();
    expect(botao('Readmitir').disabled).toBe(true);
    expect(dialogo().textContent).toContain('Escolha o vínculo');
    await clicar([...dialogo().querySelectorAll('[role="radio"]')].find((r) => r.textContent === 'CLT'));
    await clicar(botao('Readmitir'));
    expect(feito.readmissoes).toEqual([{ id: 'f-carla', data: '2026-11-26', vinculo: 'clt' }]);
    expect(dialogo()).toBeNull();
  });

  it('a data não pode ser antes do desligamento', async () => {
    await readmitir({ ...carla, ficha: { ...carla.ficha, vinculo: 'clt' } });
    const data = dialogo().querySelector('input[type="date"]');
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
    await act(async () => { setter.call(data, '2023-12-01'); data.dispatchEvent(new Event('input', { bubbles: true })); });
    expect(dialogo().textContent).toContain('A readmissão não pode ser antes do desligamento, em 15/12/2023');
    expect(botao('Readmitir').disabled).toBe(true);
  });

  it('o mesmo dia do desligamento vale, para desfazer um engano na hora', async () => {
    await readmitir({ ...carla, ficha: { ...carla.ficha, vinculo: 'clt' } });
    await digitarData('2023-12-15');
    expect(dialogo().textContent).not.toContain('não pode ser antes do desligamento');
    expect(botao('Readmitir').disabled).toBe(false);
  });

  it('data apagada: pede a data e não grava', async () => {
    await readmitir({ ...carla, ficha: { ...carla.ficha, vinculo: 'clt' } });
    await digitarData('');
    expect(dialogo().textContent).toContain('Escolha a data.');
    expect(botao('Readmitir').disabled).toBe(true);
    await clicar(botao('Readmitir'));
    expect(feito.readmissoes).toEqual([]);
  });

  it('já readmitida por outra aba: diz isso no diálogo, com o foco no botão', async () => {
    let soltar;
    feito.readmitirResposta = new Promise((_, rej) => {
      soltar = () => rej(Object.assign(new Error('Essa pessoa já voltou para a equipe.'), { code: 'equipe/ja-voltou' }));
    });
    await readmitir({ ...carla, ficha: { ...carla.ficha, vinculo: 'clt' } });
    const btn = await clicarGravando('Readmitir', () => soltar());
    expect(dialogo().querySelector('[role="alert"]').textContent).toBe('Essa pessoa já voltou para a equipe.');
    expect(document.activeElement).toBe(btn);
  });

  it('o foco volta ao botão que abriu', async () => {
    const abrir = await readmitir();
    await clicar(botao('Cancelar'));
    await act(async () => { await espera(); });
    expect(document.activeElement).toBe(abrir);
  });
});

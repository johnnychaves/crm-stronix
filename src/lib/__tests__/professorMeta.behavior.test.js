// @vitest-environment jsdom
// A tela da Meta diária do professor (src/views/meta/MetaDoProfessorGestao.jsx).
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createElement as h, act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router';

const { MetaDoProfessorGestao } = await import('../../views/meta/MetaDoProfessorGestao.jsx');
const { JanelaDoRegistro } = await import('../../views/meta/JanelasDaMeta.jsx');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const NOW = new Date('2026-11-27T14:40:00-03:00');
const est = (id, ultima, extra = {}) => ({
  id, leadId: id, status: 'faltando', professorId: 'p1', ultimaPresenca: ultima, inicioFalta: ultima, urgente: false,
  contratoTerminaEm: '2027-03-01',
  tarefa: { marco: 14, urgente: false, status: 'pendente', inicioFalta: ultima, criadaEm: '2026-11-23', importacaoId: 'f', feitaEm: null },
  ...extra,
});
const leads = new Map([
  ['a', { id: 'a', name: 'Marina Albuquerque', whatsapp: '51998124430' }],
  ['b', { id: 'b', name: 'Rodrigo Saldanha', whatsapp: '51993715568' }],
]);
const base = () => ({
  now: NOW, live: true, nomeVisto: 'Heloísa', gestorVendo: false, professorLigado: true,
  ultimaImportacao: { dataFaltantes: '2026-11-23', importadoEm: new Date('2026-11-23T12:00:00Z') }, marcos: [7, 14, 30, 60],
  estados: [est('a', '2026-10-14', { urgente: true, contratoTerminaEm: '2026-12-10' }), est('b', '2026-10-21')],
  leadsById: leads, aulas: [], onRegistrar: vi.fn(), onJaVoltou: vi.fn(),
});

let root = null;
async function montar(p = {}) {
  const props = { ...base(), ...p };
  const container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => { root.render(h(MemoryRouter, null, h(MetaDoProfessorGestao, props))); });
  return props;
}
afterEach(async () => {
  await act(async () => { root?.unmount(); });
  document.body.innerHTML = '';
  root = null;
});

const agoraEl = () => document.querySelector('section[aria-label^="Agora"]');
const nomeNoAgora = () => agoraEl().querySelector('h2 .truncate').textContent;
const secao = (titulo) => [...document.querySelectorAll('section')].find((s) => s.querySelector('h2, h3')?.textContent.startsWith(titulo));
const abrirSecao = async (titulo) => { await clicar(secao(titulo).querySelector('button')); return secao(titulo); };
const botao = (re) => [...document.querySelectorAll('button')].find((b) => (re instanceof RegExp ? re.test(b.textContent) : b.textContent.trim() === re));
const clicar = async (el) => { await act(async () => { el.click(); }); };

describe('Meta do professor', () => {
  it('o urgente abre no Agora, com a frase e o motivo', async () => {
    await montar();
    const agora = agoraEl();
    expect(nomeNoAgora()).toBe('Marina Albuquerque');
    expect(agora.textContent).toContain('Não vem há 44 dias, desde 14/10.');
    expect(agora.textContent).toContain('O contrato termina em 10/12.');
    expect(agora.textContent).toContain('Urgente: o contrato termina em 10/12');
  });

  it('a linha da fila traz o aluno para o Agora, com o efeito e o foco', async () => {
    await montar();
    await clicar(botao(/Rodrigo Saldanha/));
    const agora = agoraEl();
    expect(nomeNoAgora()).toBe('Rodrigo Saldanha');
    expect(agora.classList.contains('meta-entra')).toBe(true);
    expect(document.activeElement).toBe(agora);
    expect(botao(/Fazer agora: Marina Albuquerque/).closest('li').classList.contains('meta-voltou')).toBe(true);
  });

  it('Pular manda o Agora para o fim da fila', async () => {
    await montar();
    await clicar(botao('Pular por agora'));
    expect(nomeNoAgora()).toBe('Rodrigo Saldanha');
  });

  it('o Agora não muda quando a ordem muda depois (nomes que chegam)', async () => {
    const a = est('a', '2026-10-14');
    const b = est('b', '2026-10-14');
    // sem nomes, o empate cai na ordem de chegada (a); com nomes, "Bia" passaria na frente de "Zeca"
    const zeca = new Map([['a', { id: 'a', name: 'Zeca' }], ['b', { id: 'b', name: 'Bia' }]]);
    const container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    const props = { ...base(), estados: [a, b], leadsById: new Map() };
    await act(async () => { root.render(h(MemoryRouter, null, h(MetaDoProfessorGestao, props))); });
    expect(nomeNoAgora()).toBe('Aluno');
    await act(async () => { root.render(h(MemoryRouter, null, h(MetaDoProfessorGestao, { ...props, leadsById: zeca }))); });
    expect(nomeNoAgora()).toBe('Zeca');
  });

  it('sem ninguém na fila, não há Pular por agora', async () => {
    await montar({ estados: [est('a', '2026-10-14')] });
    expect(botao('Pular por agora')).toBeUndefined();
  });

  it('a linha da fila não repete o marco nem a situação', async () => {
    await montar();
    const linha = botao(/Rodrigo Saldanha/);
    expect(linha.textContent).toContain('Não vem há 37 dias');
    expect(linha.textContent).not.toMatch(/Marco|Contato dos|pendente/i);
  });

  it('Já voltou chama a gravação com o estado do Agora', async () => {
    const p = await montar();
    await clicar(botao('Já voltou'));
    expect(p.onJaVoltou).toHaveBeenCalledWith(expect.objectContaining({ id: 'a' }));
  });

  it('gestor vendo um professor vê o aviso de autoria', async () => {
    await montar({ gestorVendo: true });
    expect(document.body.textContent).toContain('Você está vendo a Meta de Heloísa. O que registrar aqui fica no seu nome.');
  });

  it('a agenda só diz Sem desfecho para aula agendada que já passou', async () => {
    const aula = (id, status) => ({ id, leadId: 'a', leadName: id, modality: 'Funcional', status, scheduledFor: new Date('2026-11-27T07:00:00-03:00') });
    await montar({ aulas: [aula('Pendente', 'agendada'), aula('Outra', 'rescheduled')] });
    const itens = [...secao('Agenda de hoje').querySelectorAll('li')];
    expect(itens.find((li) => li.textContent.includes('Pendente')).textContent).toContain('Sem desfecho');
    expect(itens.find((li) => li.textContent.includes('Outra')).textContent).not.toContain('Sem desfecho');
  });

  it('professor sem ligação vê só o aviso', async () => {
    await montar({ professorLigado: false, estados: [] });
    expect(document.body.textContent).toContain('Seu acesso ainda não está ligado a um professor. Fale com o gestor.');
    expect(agoraEl()).toBeNull();
  });

  it('a agenda é só leitura e diz quem marca', async () => {
    await montar({ aulas: [{ id: 'x', leadId: 'a', leadName: 'Ana Clara', modality: 'Funcional', status: 'attended', scheduledFor: new Date('2026-11-27T07:00:00-03:00') }] });
    const agenda = secao('Agenda de hoje');
    expect(agenda.textContent).toContain('Compareceu');
    expect(agenda.textContent).toContain('Quem marca se o aluno veio é o consultor, na Meta dele.');
    expect(agenda.querySelector('button')).toBeNull();
  });
});

describe('Meta do professor no modo catraca', () => {
  // Sexta, 27/11: a semana começou na segunda, 23/11, à meia-noite de Brasília.
  const feita = (id, quando) => est(id, '2026-10-21', {
    tarefa: { ...est(id, '2026-10-21').tarefa, status: 'feita', resultado: 'respondeu', feitaEm: new Date(quando) },
  });
  const estados = [feita('a', '2026-11-23T10:00:00Z'), feita('b', '2026-11-22T23:00:00Z')];

  it('os feitos contam desde a segunda, e a linha fala da catraca', async () => {
    await montar({ estados, ultimaImportacao: { dataFaltantes: '2026-11-25', importadoEm: new Date('2026-11-25T12:00:00Z') }, ultimaContaCatraca: '2026-11-27' });
    expect(document.body.textContent).toContain('Faltosos pela catraca, contados todo dia de manhã.');
    const sec = await abrirSecao('Feitos nesta semana');
    expect(sec.textContent).toContain('Marina Albuquerque');
    expect(sec.textContent).not.toContain('Rodrigo Saldanha');
  });

  it('fora dele, os feitos contam da última importação', async () => {
    await montar({ estados, ultimaImportacao: { dataFaltantes: '2026-11-25', importadoEm: new Date('2026-11-25T12:00:00Z') } });
    const sec = await abrirSecao('Feitos nesta semana');
    expect(sec.textContent).toContain('Nenhum ainda.');
  });
});

describe('Registrar contato', () => {
  it('a janela grava canal, resultado e observação', async () => {
    const onConfirm = vi.fn(() => Promise.resolve());
    const container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    await act(async () => {
      root.render(h(JanelaDoRegistro, { lead: { id: 'a', name: 'Marina' }, contexto: 'Urgente: o contrato termina em 10/12', onConfirm, onFechar: () => {} }));
    });
    await clicar(botao(/^Ligação/));
    await clicar(botao(/Quer cancelar/));
    await clicar(botao('Registrar contato'));
    expect(onConfirm).not.toHaveBeenCalled();
    expect(document.body.textContent).toContain('Escolha o motivo.');
    await clicar(botao(/^Falta de tempo/));
    await clicar(botao('Registrar contato'));
    expect(onConfirm).toHaveBeenCalledWith({ canal: 'ligacao', resultado: 'quer_cancelar', motivo: 'tempo', observacao: '' });
  });
});

describe('Meta do professor: Em risco', () => {
  const tarefaRisco = { tipo: 'risco', marco: null, urgente: false, status: 'pendente', inicioFalta: '2026-11-26', criadaEm: '2026-11-26', importacaoId: 'catraca-2026-11-26', feitaEm: null, feitaPor: null, feitaPorNome: null, canal: null, resultado: null };
  const emRisco = (id, extra = {}) => ({ id, leadId: id, status: 'risco', professorId: 'p1', tarefa: { ...tarefaRisco, ...extra } });
  const RISCO_C = { nivel: 'alto', tipo: 'queda', antes: 6, agora: 2, queda: 67, semanas: [3, 3, 3, 3, 1, 1], motivo: 'Vinha 6 vezes a cada 2 semanas, veio 2 nas últimas 2.' };
  const RISCO_D = { nivel: 'medio', tipo: 'novo', antes: null, agora: 1, queda: null, semanas: [0, 0, 0, 1, 0, 1], motivo: 'Matriculou há 25 dias e veio 1 vez nas últimas 2 semanas.' };
  const comRisco = () => new Map([
    ...leads,
    ['c', { id: 'c', name: 'Camila Duarte', whatsapp: '51987201409', risco: RISCO_C }],
    ['d', { id: 'd', name: 'Diego Lins', whatsapp: '51987201410', risco: RISCO_D }],
  ]);
  const aba = (re) => botao(re);

  it('a barra Foco em ganha Em risco, com a contagem', async () => {
    await montar({ estados: [...base().estados, emRisco('c'), emRisco('d')], leadsById: comRisco() });
    expect(aba(/^Faltosos/).textContent).toBe('Faltosos2');
    expect(aba(/^Em risco/).textContent).toBe('Em risco2');
  });

  it('o Agora do risco tem a frase da queda, a etiqueta e as mesmas ações', async () => {
    const p = await montar({ estados: [...base().estados, emRisco('c'), emRisco('d')], leadsById: comRisco() });
    await clicar(aba(/^Em risco/));
    const agora = agoraEl();
    expect(nomeNoAgora()).toBe('Camila Duarte');
    expect(agora.textContent).toContain('Ainda vem, mas caiu de 6 para 2 vezes a cada 2 semanas.');
    expect(agora.textContent).toContain('Risco alto · −67%');
    expect(agora.textContent).toContain('Nenhum de risco neste período');
    expect(p.onJaVoltou).not.toHaveBeenCalled();
  });

  it('a tarefa de risco não tem "Já voltou": o aluno nunca saiu', async () => {
    await montar({ estados: [emRisco('c')], leadsById: comRisco() });
    expect(nomeNoAgora()).toBe('Camila Duarte');
    expect(botao('Já voltou')).toBeUndefined();
    expect(agoraEl().textContent).not.toContain('Já voltou');
    expect(botao('Registrar contato')).toBeTruthy();
  });

  it('na fila, o motivo do risco é lido uma vez só, e o aluno novo conta os dias até hoje', async () => {
    const leadsById = comRisco();
    leadsById.set('d', { ...leadsById.get('d'), clienteSince: new Date('2026-10-20T15:00:00Z') });
    await montar({ estados: [emRisco('c'), emRisco('d')], leadsById });
    const linha = botao(/Diego Lins/);
    expect(linha.textContent.match(/Matriculou há/g)).toHaveLength(1);
    expect(linha.textContent).toContain('Matriculou há 38 dias');
    await clicar(linha);
    expect(agoraEl().textContent.match(/Matriculou há/g)).toHaveLength(1);
    expect(agoraEl().textContent).toContain('Matriculou há 38 dias');
  });

  it('no aluno novo, a frase é o motivo, e a fila leva ao Agora', async () => {
    await montar({ estados: [emRisco('c'), emRisco('d', { criadaEm: '2026-11-27' })], leadsById: comRisco() });
    await clicar(aba(/^Em risco/));
    await clicar(botao(/Diego Lins/));
    const agora = agoraEl();
    expect(nomeNoAgora()).toBe('Diego Lins');
    expect(agora.textContent).toContain('Matriculou há 25 dias e veio 1 vez nas últimas 2 semanas.');
    expect(agora.textContent).toContain('Risco médio · aluno novo');
  });

  it('Registrar contato abre o balão com o motivo do risco e grava com o estado', async () => {
    const p = await montar({ estados: [emRisco('c')], leadsById: comRisco() });
    await clicar(aba(/^Em risco/));
    await clicar(botao('Registrar contato'));
    expect(document.querySelector('[role="dialog"]').textContent).toContain('Risco alto de abandono');
    const radio = botao(/^Vai voltar/);
    await clicar(radio);
    await clicar(botao(/^Falta de tempo/));
    await clicar([...document.querySelectorAll('[role="dialog"] button')].find((b) => b.textContent.trim() === 'Registrar contato'));
    expect(p.onRegistrar).toHaveBeenCalledWith(expect.objectContaining({ id: 'c' }), { canal: 'whatsapp', resultado: 'vai_voltar', motivo: 'tempo', observacao: '' });
  });

  it('sem faltoso, a Meta abre direto em Em risco', async () => {
    await montar({ estados: [emRisco('c')], leadsById: comRisco() });
    expect(nomeNoAgora()).toBe('Camila Duarte');
  });
});

describe('Meta do professor: estados da leitura e o último contato', () => {
  it('carregando e erro de leitura não aparecem como "Tudo feito"', async () => {
    await montar({ estados: [], carregando: true });
    expect(document.body.textContent).toContain('Carregando os faltosos');
    expect(document.body.textContent).not.toContain('Tudo feito');
    await act(async () => { root.unmount(); });
    document.body.innerHTML = '';
    await montar({ estados: [], erroLeitura: true });
    expect(document.querySelector('[role="alert"]').textContent).toContain('Não deu para ler os faltosos');
    expect(document.body.textContent).not.toContain('Tudo feito');
  });

  it('o vazio diz de onde vem a próxima lista', async () => {
    await montar({ estados: [], ultimaContaCatraca: '2026-11-27' });
    expect(document.body.textContent).toContain('A catraca conta os faltosos todo dia de manhã.');
    expect(document.body.textContent).not.toContain('importação de segunda');
    await act(async () => { root.unmount(); });
    document.body.innerHTML = '';
    await montar({ estados: [], ultimaImportacao: null });
    expect(document.body.textContent).toContain('A lista aparece depois da primeira importação.');
  });

  it('o Agora mostra o contato do marco anterior do mesmo período', async () => {
    const feita = { marco: 7, urgente: false, status: 'feita', inicioFalta: '2026-10-14', criadaEm: '2026-10-21', feitaEm: new Date('2026-11-24T13:00:00Z'), feitaPorNome: 'Heloísa', canal: 'ligacao', resultado: 'vai_voltar' };
    await montar({ estados: [est('a', '2026-10-14', { urgente: true, contratoTerminaEm: '2026-12-10', ultimaFeita: feita })] });
    expect(agoraEl().textContent).toContain('Ligação em 24/11, por Heloísa: vai voltar');
    expect(agoraEl().textContent).not.toContain('Nenhum de falta');
  });

  it('sem o cadastro do aluno lido, o Registrar contato não abre', async () => {
    await montar({ leadsById: new Map() });
    const b = botao('Registrar contato');
    expect(b.getAttribute('aria-disabled')).toBe('true');
    await clicar(b);
    expect(document.querySelector('[role="dialog"]')).toBeNull();
  });

  it('sem o cadastro dos alunos, avisa', async () => {
    await montar({ erroLeads: true });
    expect(document.body.textContent).toContain('Não deu para ler o cadastro dos alunos');
  });

  it('o balão explica quando a tarefa mudou com a janela aberta', async () => {
    const err = Object.assign(new Error('mudou'), { code: 'tarefa-mudou' });
    await montar({ onRegistrar: vi.fn(() => Promise.reject(err)) });
    await clicar(botao('Registrar contato'));
    const radio = botao(/^Vai voltar/);
    await clicar(radio);
    await clicar(botao(/^Falta de tempo/));
    await clicar([...document.querySelectorAll('[role="dialog"] button')].find((x) => x.textContent.trim() === 'Registrar contato'));
    expect(document.querySelector('[role="dialog"]').textContent).toContain('A situação deste aluno mudou com a janela aberta');
  });
});

describe('Meta do professor: a fila Depois não vira lista sem fim', () => {
  it('mostra 7 e "Mostrar as outras N"; abre e fecha', async () => {
    const muitos = Array.from({ length: 12 }, (_, i) => est(`x${i}`, `2026-10-${String(10 + i).padStart(2, '0')}`));
    const leadsById = new Map(muitos.map((e, i) => [e.id, { id: e.id, name: `Aluno ${String(i).padStart(2, '0')}`, whatsapp: '51999990000' }]));
    await montar({ estados: muitos, leadsById });
    const fila = () => secao('Depois');
    // 12 pendentes: 1 no Agora e 11 na fila, 7 à vista.
    expect(fila().querySelectorAll('li')).toHaveLength(7);
    expect(fila().textContent).toContain('11');
    await clicar(botao('Mostrar as outras 4'));
    expect(fila().querySelectorAll('li')).toHaveLength(11);
    await clicar(botao('Mostrar menos'));
    expect(fila().querySelectorAll('li')).toHaveLength(7);
  });
});

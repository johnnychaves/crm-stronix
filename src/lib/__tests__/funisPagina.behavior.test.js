// @vitest-environment jsdom
// Leads e alunos → Funis e etapas, na Gestão: a gaveta da etapa. Seguram dois
// casos da revisão de 28/12/2026: a etapa excluída some da lista antes de a
// gaveta fechar, e a gaveta não pode virar a de criar; e o clique fora não
// apaga o que a pessoa escreveu.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { act, createElement as h, useState } from 'react';

const fire = vi.hoisted(() => ({ deleteDoc: vi.fn(), addDoc: vi.fn(async () => ({ id: 'n' })) }));
vi.mock('firebase/firestore', () => ({
  addDoc: fire.addDoc, collection: () => 'col', deleteDoc: fire.deleteDoc, doc: (...p) => p.slice(1).join('/'),
  serverTimestamp: () => 'agora', setDoc: vi.fn(async () => {}), writeBatch: vi.fn(),
}));
vi.mock('../firebase.js', () => ({ appId: 'app', FUNNELS_PATH: 'funis', LEADS_PATH: 'leads', STATUSES_PATH: 'etapas' }));
vi.mock('../settingsLeads.js', () => ({ leadsWhere: async () => [] }));

const { FunisPagina } = await import('../../views/configuracoes/paginas/FunisPagina.jsx');
const { montar, desmontar, botao, clicar, digitar, janela, naJanela, rotulado } = await import('./fixtures/paginaDasConfiguracoes.js');

const FUNIS = [{ id: 'f', name: 'Comercial', isDefault: true }];
const ETAPAS = [
  { id: 'e1', name: 'Novo contato', funnelId: 'f', order: 0 },
  { id: 'e2', name: 'Visita marcada', funnelId: 'f', order: 1 },
  { id: 'e3', name: 'Negociação', funnelId: 'f', order: 2, isSystem: true },
];
let tirar = null;
function Tela(props) {
  const [etapas, setEtapas] = useState(ETAPAS);
  tirar = (id) => setEtapas((x) => x.filter((e) => e.id !== id));
  return h(FunisPagina, { ...props, funnels: FUNIS, statuses: etapas, leads: [] });
}
const linha = (nome) => [...document.querySelectorAll('li button')].find((b) => b.textContent.includes(nome));

afterEach(async () => { await desmontar(); fire.deleteDoc.mockReset(); fire.addDoc.mockClear(); });

describe('a gaveta da etapa', () => {
  it('excluir: enquanto o servidor não responde, ela continua sendo a daquela etapa', async () => {
    let responder;
    fire.deleteDoc.mockImplementation(() => new Promise((ok) => { responder = ok; }));
    await montar(Tela);
    await clicar(linha('Visita marcada'));
    const gaveta = janela();
    await naJanela('Excluir');
    const pergunta = [...document.querySelectorAll('[role="dialog"]')].at(-1);
    expect(pergunta.textContent).toContain('Excluir a etapa Visita marcada?');
    await clicar([...pergunta.querySelectorAll('button')].find((b) => b.textContent === 'Excluir'));
    // A leitura ao vivo tira a etapa na hora, antes da resposta.
    await act(async () => { tirar('e2'); });
    expect(gaveta.textContent).toContain('Visita marcada');
    expect(gaveta.textContent).not.toContain('Nova etapa');
    await act(async () => { responder(); });
    expect(fire.addDoc).not.toHaveBeenCalled();
    expect(document.querySelector('[role="dialog"][data-state="open"]')).toBeNull();
  });

  it('o clique fora não fecha nem apaga o nome digitado', async () => {
    await montar(Tela);
    await clicar(rotulado('Nova etapa em Comercial') ?? botao('Nova etapa'));
    const campo = janela().querySelector('input');
    await digitar(campo, 'Retorno');
    await act(async () => { await new Promise((r) => { setTimeout(r, 0); }); });
    const fundo = document.querySelector('[data-slot="sheet-overlay"]');
    await act(async () => {
      fundo.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, cancelable: true }));
      fundo.click();
    });
    expect(janela()).not.toBeNull();
    expect(janela().querySelector('input').value).toBe('Retorno');
  });
});

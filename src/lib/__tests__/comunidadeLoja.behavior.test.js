// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement as h } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router';

const gravar = vi.hoisted(() => ({ ligarComunidade: vi.fn(async () => {}), salvarMeta: vi.fn(async () => {}) }));
const chamar = vi.hoisted(() => vi.fn(async () => ({ ok: true })));
const resumo = vi.hoisted(() => ({ atual: null }));
vi.mock('../comunidadeWrites.js', () => gravar);
vi.mock('../../hooks/useComunidade.js', () => ({ useResumoDaComunidade: () => resumo.atual, chamarComunidade: chamar }));
vi.mock('../../contexts/ToastContext.jsx', () => ({ useToast: () => ({ success: vi.fn(), error: vi.fn() }) }));
vi.mock('../firebase.js', () => ({ auth: {}, appId: 'x', CONFIG_PATH: 'stronix_config' }));

import { ComunidadePagina } from '../../views/loja/ComunidadePagina.jsx';
import { ComunidadeNomeModal } from '../../modals/ComunidadeNomeModal.jsx';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };

let raiz; let caixa;
const dados = {
  mes: '2027-01', total: 1240, alvo: 4000, sugerida: 4000, proximo: '2027-02', meses: [{ mes: '2026-12', total: 3700 }],
  semNome: [{ id: 'l1', nome: 'Ana Souza', motivo: 'pediu' }, { id: 'l2', nome: 'Beto Lima', motivo: 'menor' }],
};
const config = { ligada: false, metas: {}, pronta: true, erro: false };
const abrir = async (el) => { await act(async () => { raiz.render(h(MemoryRouter, null, el)); }); };
const pagina = (p = {}) => abrir(h(ComunidadePagina, { db: {}, appUser: { id: 'g' }, config, gestor: true, vitrineHref: '/a/loja', ...p }));
const botao = (nome) => [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === nome);
const clicar = async (el) => { await act(async () => { el.click(); }); };
const escrever = async (el, v) => {
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, v);
    el.dispatchEvent(new Event('input', { bubbles: true }));
  });
};

beforeEach(() => {
  vi.clearAllMocks();
  resumo.atual = { dados, erro: false, reler: vi.fn() };
  caixa = document.body.appendChild(document.createElement('div'));
  raiz = createRoot(caixa);
});
afterEach(async () => { await act(async () => raiz.unmount()); caixa.remove(); });

describe('a página da Comunidade na Loja', () => {
  it('mostra o total, a sugestão e quem está sem o nome', async () => {
    await pagina();
    expect(caixa.textContent).toContain('1.240');
    expect(caixa.textContent).toContain('de 4.000 treinos');
    expect(caixa.textContent).toContain('Pediu para não aparecer');
    expect(caixa.textContent).toContain('sem a autorização do responsável');
  });

  it('salva a meta com o ponto de milhar e o prêmio', async () => {
    await pagina();
    const [alvo, premio] = caixa.querySelectorAll('input');
    await escrever(alvo, '4.200');
    await escrever(premio, 'Aulão no sábado');
    await clicar(botao('Salvar a meta de janeiro'));
    expect(gravar.salvarMeta).toHaveBeenCalledWith(expect.objectContaining({ mes: '2027-01', alvo: 4200, premio: 'Aulão no sábado' }));
  });

  it('em branco, grava a sugestão; texto que não é número é recusado', async () => {
    await pagina();
    const [alvo] = caixa.querySelectorAll('input');
    await escrever(alvo, 'muitos');
    await clicar(botao('Salvar a meta de janeiro'));
    expect(gravar.salvarMeta).not.toHaveBeenCalled();
    expect(caixa.querySelector('[role="alert"]').textContent).toContain('A meta é um número');
    await escrever(alvo, '');
    await clicar(botao('Salvar a meta de janeiro'));
    expect(gravar.salvarMeta).toHaveBeenCalledWith(expect.objectContaining({ alvo: 4000 }));
  });

  it('ligar confirma antes, e quem não é gestor não tem a chave nem o Salvar', async () => {
    await pagina();
    await clicar(caixa.querySelector('[role="switch"]'));
    expect(gravar.ligarComunidade).not.toHaveBeenCalled();
    await clicar(botao('Ligar'));
    expect(gravar.ligarComunidade).toHaveBeenCalledWith(expect.objectContaining({ ligar: true }));
    await pagina({ gestor: false });
    expect(caixa.querySelector('[role="switch"]')).toBeNull();
    expect(botao('Salvar a meta de janeiro')).toBeUndefined();
  });

  it('a falha na leitura avisa e não mostra zero', async () => {
    resumo.atual = { dados: null, erro: true, reler: vi.fn() };
    await pagina();
    expect(caixa.textContent).toContain('Não deu para ler os treinos do mês');
    expect(caixa.textContent).not.toMatch(/\b0 treinos/);
  });
});

describe('o nome e a foto na Comunidade, pela ficha', () => {
  const lead = { id: 'l1', name: 'Ana Souza' };
  it.each([
    ['adulto', lead, false, 'Tirar nome e foto', 'tirar'],
    ['quem pediu', { ...lead, comunidadeSemNome: true }, false, 'Devolver nome e foto', 'devolver'],
    ['menor', lead, true, 'O responsável autorizou', 'autorizar'],
    ['menor autorizado', { ...lead, comunidadeResponsavelOk: true }, true, 'Tirar a autorização', 'desautorizar'],
    ['menor que pediu para sair', { ...lead, comunidadeSemNome: true, comunidadeResponsavelOk: true }, true, 'Devolver nome e foto', 'devolver'],
  ])('%s', async (_, l, menor, rotulo, fazer) => {
    const onClose = vi.fn();
    await abrir(h(ComunidadeNomeModal, { lead: l, menor, onClose }));
    await clicar(botao(rotulo));
    expect(chamar).toHaveBeenCalledWith('comunidade-nome', { leadId: 'l1', fazer });
    expect(onClose).toHaveBeenCalled();
  });
});

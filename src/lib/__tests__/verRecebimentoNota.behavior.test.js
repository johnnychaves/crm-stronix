// @vitest-environment jsdom
// A nota fiscal no Ver recebimento e na aba Financeiro da ficha (spec
// 2026-12-16-nota-fiscal-design, etapa 3), e o pedido de depois do Desfazer.
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { createElement as h, act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router';
import { escolherNoMenu } from './fixtures/menuDoRecebimento.js';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };

const s = vi.hoisted(() => ({ notas: [], ativo: null }));
vi.mock('../financeiro/titulosWrites.js', () => ({ desfazerRecebimento: vi.fn(async () => {}) }));
vi.mock('../financeiro/comprovantesWrites.js', () => ({ buscarComprovanteDoTitulo: vi.fn(async () => null), gerarComprovante: vi.fn() }));
vi.mock('../../components/profile/ReferrerPicker.jsx', () => ({ ReferrerPicker: () => null }));
vi.mock('../../hooks/useNotas.js', () => ({ useNotasDoLead: ({ active }) => { s.ativo = active; return { notas: active ? s.notas : null, erro: false }; } }));
vi.mock('../notaFiscalApi.js', async (orig) => ({ ...(await orig()), pedirNota: vi.fn(async () => ({ nota: { status: 'autorizada', numero: '9' } })), acertarNotasDoRecebimento: vi.fn() }));

const { pedirNota, acertarNotasDoRecebimento } = await import('../notaFiscalApi.js');
const { ToastContext } = await import('../../contexts/ToastContext.jsx');
const { LeadProfileContext } = await import('../../contexts/LeadProfileContext.jsx');
const { GeneralConfigContext } = await import('../../contexts/GeneralConfigContext.jsx');
const { configNotaFiscal } = await import('../notaFiscal/config.js');
const { VerRecebimentoModal } = await import('../../modals/VerRecebimentoModal.jsx');
const { FinanceiroTab } = await import('../../components/profile/financeiro/FinanceiroTab.jsx');

const AGORA = new Date(Date.UTC(2026, 11, 22, 15, 0));
const toast = { show: vi.fn(), success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn(), dismiss: vi.fn() };
const lead = { id: 'l1', name: 'Mariana Souza' };
const gestor = { id: 'g1', name: 'Johnny', role: 'admin', tenantId: 'acad' };
const LIGADA = configNotaFiscal({ notaFiscal: { ligada: true, desde: '2026-12-01' } });
const pago = { id: 't3', leadId: 'l1', contratoId: 'k1', rotulo: '3 de 10', ordem: 3, valorCentavos: 27390, vencimento: '2026-12-05', status: 'pago', recebimento: { valorCentavos: 27390, forma: 'Pix', data: '2026-12-10', porNome: 'Bia' } };
const aberto = { ...pago, id: 't4', rotulo: '4 de 10', ordem: 4, status: 'aberto', recebimento: undefined };
const nota = (over = {}) => ({
  id: 'n1', leadId: 'l1', nome: 'Mariana Souza', contratoId: 'k1', plano: 'Clube+ Flow', parcela: '3 de 10', comprovanteId: 'c1', tituloIds: ['t3'], parte: 1, partes: 1,
  valorCentavos: 27390, emitirEm: '2026-12-10', forma: 'Pix', status: 'autorizada', tomador: { nome: 'Mariana Souza' }, emissor: { numero: '482', pdfUrl: 'https://f/482.pdf' }, ...over,
});

let root = null;
async function montar(filho, nf = LIGADA) {
  root = createRoot(document.body.appendChild(document.createElement('div')));
  await act(async () => {
    root.render(h(MemoryRouter, null, h(ToastContext.Provider, { value: toast }, h(LeadProfileContext.Provider, { value: { leadHref: (id) => `/acad/ficha/${id}`, from: null } },
      h(GeneralConfigContext.Provider, { value: { contratos: [], financeiro: { notaFiscal: nf } } }, filho)))));
  });
  await act(async () => { await new Promise((r) => { setTimeout(r, 0); }); });
}
const janela = (nf) => montar(h(VerRecebimentoModal, { db: {}, lead, appUser: gestor, titulo: pago, titulos: [pago], contrato: { planName: 'Clube+ Flow' }, onClose: vi.fn(), onDone: vi.fn(), agora: AGORA }), nf);
const ficha = (nf, props = {}) => montar(h(FinanceiroTab, { db: {}, lead, appUser: gestor, titulos: [pago, aberto], contratos: [{ id: 'k1', planName: 'Clube+ Flow', value: 2739 }], agora: AGORA, ativo: true, ...props }), nf);
beforeEach(() => { s.notas = [nota()]; });
afterEach(async () => { await act(async () => { root?.unmount(); }); root = null; document.body.innerHTML = ''; vi.clearAllMocks(); });

const corpo = () => document.body.textContent;
const botao = (t) => [...document.querySelectorAll('button')].find((b) => b.textContent.trim().startsWith(t)) || null;
const clicar = async (el) => { await act(async () => { el.click(); }); };

describe('Ver recebimento: a nota fiscal', () => {
  it('sem a emissão ligada, nada muda e nada é lido', async () => {
    await janela(configNotaFiscal(null));
    expect(s.ativo).toBe(false);
    expect(corpo()).not.toContain('482');
  });

  it('a emitida abre a nota; cancelar troca a janela e volta', async () => {
    window.open = vi.fn();
    await janela();
    expect(corpo()).toContain('482');
    await clicar(botao('Abrir a nota'));
    expect(window.open).toHaveBeenCalledWith('https://f/482.pdf', '_blank', 'noopener,noreferrer');
    await clicar(botao('Cancelar nota'));
    expect(corpo()).toContain('Cancelar a nota nº 482');
    await clicar(botao('Voltar'));
    expect(corpo()).toContain('Abrir a nota');
  });

  it('a que não saiu tenta de novo dali mesmo', async () => {
    s.notas = [nota({ status: 'erro', emissor: null, erro: { tipo: 'prefeitura', mensagem: 'A prefeitura recusou.' } })];
    await janela();
    expect(corpo()).toContain('A prefeitura recusou.');
    await clicar(botao('Tentar de novo'));
    expect(pedirNota).toHaveBeenCalledWith('nota-emitir', { notaId: 'n1' });
  });
});

describe('Ver recebimento: as notas do cartão em 12x', () => {
  const parte = (i, over = {}) => nota({ id: `n${i}`, parte: i, partes: 12, valorCentavos: 37350, forma: 'Cartão de crédito', emitirEm: i === 1 ? '2026-12-10' : `2027-${String(i - 1).padStart(2, '0')}-20`, status: 'agendada', emissor: null, ...over });
  const quadrinhos = () => [...document.querySelectorAll('[aria-label="Notas deste recebimento"] button')];
  const detalhe = () => document.querySelector('[data-slot="nota-escolhida"]').textContent;
  beforeEach(() => {
    // Fora de ordem de propósito: a leitura não promete a ordem.
    s.notas = [parte(3), parte(1, { status: 'autorizada', emissor: { numero: '482', pdfUrl: 'https://f/482.pdf' } }), parte(2, { status: 'dispensada', cancelamento: { motivo: 'Contrato cancelado' } }), ...[4, 5, 6, 7, 8, 9, 10, 11, 12].map((i) => parte(i))];
  });

  it('cada nota é um quadrinho, na ordem dos meses, com a situação escrita', async () => {
    await janela();
    expect(quadrinhos().map((q) => q.textContent).slice(0, 4)).toEqual(['dez 202610Emitida', 'jan 202720Não vai sair', 'fev20Agendada', 'mar20Agendada']);
    expect(quadrinhos()).toHaveLength(12);
    expect(quadrinhos()[2].getAttribute('aria-label')).toBe('Nota 3 de 12, 20/02/2027, Agendada');
  });

  it('o toque no quadrinho mostra a nota e as ações dela', async () => {
    await janela();
    expect(detalhe()).toContain('Nota 3 de 12');
    expect(detalhe()).toContain('Sai sozinha em 20/02/2027.');
    await clicar(quadrinhos()[1]);
    expect(quadrinhos()[1].getAttribute('aria-pressed')).toBe('true');
    expect(detalhe()).toContain('Contrato cancelado');
    await clicar(quadrinhos()[0]);
    expect(detalhe()).toContain('482');
    expect(detalhe()).toContain('Abrir a nota');
  });

  it('a nota escolhida continua escolhida na volta do Cancelar nota', async () => {
    await janela();
    await clicar(quadrinhos()[0]);
    await clicar(botao('Cancelar nota'));
    expect(corpo()).toContain('Cancelar a nota nº 482');
    await clicar(botao('Voltar'));
    expect(quadrinhos()[0].getAttribute('aria-pressed')).toBe('true');
  });
});

describe('aba Financeiro da ficha: a nota fiscal', () => {
  const colunas = () => [...document.querySelectorAll('th')].map((t) => t.textContent.trim());
  it('sem a emissão ligada, a tabela fica como era', async () => {
    await ficha(configNotaFiscal(null));
    expect(colunas()).not.toContain('Nota fiscal');
  });
  it('ligada, a coluna mostra o número, que abre o PDF', async () => {
    window.open = vi.fn();
    await ficha();
    expect(colunas()).toContain('Nota fiscal');
    await clicar([...document.querySelectorAll('td button')].find((b) => b.textContent.includes('482')));
    expect(window.open).toHaveBeenCalledWith('https://f/482.pdf', '_blank', 'noopener,noreferrer');
  });
  it('a que não saiu ganha um aviso só, mesmo cobrindo duas parcelas, com o Tentar de novo', async () => {
    s.notas = [nota({ status: 'erro', emissor: null, tituloIds: ['t3', 't4'], erro: { tipo: 'dados', mensagem: 'CPF inválido.' } })];
    await ficha(LIGADA, { titulos: [pago, { ...pago, id: 't4', rotulo: '4 de 10', ordem: 4 }] });
    expect(corpo().split('CPF inválido.').length - 1).toBe(1);
    await clicar(botao('Tentar de novo'));
    expect(pedirNota).toHaveBeenCalledWith('nota-emitir', { notaId: 'n1' });
  });
  it('com a tela parada por ociosidade, não lê', async () => {
    await ficha(LIGADA, { ativo: false });
    expect(s.ativo).toBe(false);
  });
});

it('Desfazer avisa da nota e pede ao servidor para acertar', async () => {
  await janela();
  await escolherNoMenu('Desfazer recebimento');
  expect(corpo()).toContain('A nota fiscal emitida é cancelada junto.');
  const motivo = document.querySelector('textarea, input[type="text"]');
  await act(async () => {
    Object.getOwnPropertyDescriptor(motivo.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype, 'value').set.call(motivo, 'Lançado errado');
    motivo.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await clicar([...document.querySelectorAll('button')].filter((b) => /Desfazer/.test(b.textContent)).at(-1));
  expect(acertarNotasDoRecebimento).toHaveBeenCalledWith(LIGADA, 't3');
});

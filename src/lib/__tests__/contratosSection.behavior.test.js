// @vitest-environment jsdom
// src/lib/__tests__/contratosSection.behavior.test.js
// A tela Contratos em uso (jsdom): a tabela com os contratos e os freepass, as
// pílulas, a gaveta com o tipo travado na edição, a troca de campos entre
// contrato e freepass e a gravação dos campos novos. A gravação é um dublê; a
// do Firestore tem teste próprio (contratosWrites.test.js).
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { createElement as h, act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router';
import { ToastContext } from '../../contexts/ToastContext.jsx';

const grava = vi.hoisted(() => ({
  gravarContrato: vi.fn(async () => ({ leadsMudaram: false })),
  gravarFreepass: vi.fn(async () => {}),
  gravarAdicional: vi.fn(async () => {}),
  excluirContrato: vi.fn(async () => {}),
  motivoParaNaoExcluir: vi.fn(async () => null),
}));
vi.mock('../contratosWrites.js', () => grava);
// A gaveta lista os modelos de contrato (etapa 2); aqui não há banco.
vi.mock('../../hooks/useModelosDeContrato.js', () => ({ useModelosDeContrato: () => ({ modelos: [], erro: false }) }));
const { ContratosSection } = await import('../../views/settings/contratos/ContratosSection.jsx');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };
Element.prototype.scrollIntoView ??= function scrollIntoView() {};

const toast = { show: vi.fn(), success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn(), dismiss: vi.fn() };
const modalities = [{ id: 'm1', name: 'Musculação' }, { id: 'm2', name: 'Pilates' }];
const planos = [
  { id: 'p0', name: 'Start antigo', value: 1188, durationMonths: 12, modalityIds: ['m1'], active: false },
  { id: 'p1', name: 'Clube+ Start', value: 1308, durationMonths: 12, modalityIds: ['m1'], trancamento: { permite: true, maxDias: 90, maxVezes: 2 }, parcelasCartao: 12 },
  { id: 'p2', name: 'Flex Pilates', value: 319, durationMonths: 1, modalityIds: ['m2'], geraComissao: true, comissaoPorVendaCentavos: 3000, percentualMeta: 50 },
];
const freepassTypes = [{ id: 'f1', name: 'Pilates 2 aulas', modalidadeId: 'm2', kind: 'aulas', quantity: 2, padrao: true, ativo: true }];

let root = null;
let avisos = [];
async function montar(url = '/acad/configuracoes/contratos', props = {}) {
  const el = document.createElement('div');
  document.body.appendChild(el);
  root = createRoot(el);
  await act(async () => {
    root.render(h(MemoryRouter, { initialEntries: [url] }, h(ToastContext.Provider, { value: toast },
      h(ContratosSection, { db: {}, planos, freepassTypes, modalities, onLeadsChanged: vi.fn(), ...props }))));
  });
}
beforeEach(() => {
  avisos = [];
  vi.spyOn(console, 'error').mockImplementation((...a) => { avisos.push(a.map(String).join(' ')); });
  vi.spyOn(console, 'warn').mockImplementation((...a) => { avisos.push(`aviso: ${a.map(String).join(' ')}`); });
});
afterEach(async () => {
  await act(async () => { root?.unmount(); });
  document.body.innerHTML = '';
  root = null;
  vi.restoreAllMocks();
  vi.clearAllMocks();
  expect(avisos).toEqual([]);
});

const linhas = () => [...document.querySelectorAll('tbody tr')].map((tr) => tr.textContent);
const botao = (texto) => [...document.querySelectorAll('button')].find((b) => b.textContent.trim().startsWith(texto));
const clicar = async (el) => { await act(async () => { el.click(); }); };
const gaveta = () => document.querySelector('[data-slot="sheet-content"]');
const campo = (rotulo) => {
  const label = [...gaveta().querySelectorAll('label')].find((l) => l.textContent.trim() === rotulo && l.htmlFor);
  return label ? document.getElementById(label.htmlFor) : gaveta().querySelector(`input[aria-label="${rotulo}"]`);
};
const digitar = async (input, texto) => {
  const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
  await act(async () => { set.call(input, texto); input.dispatchEvent(new Event('input', { bubbles: true })); });
};
const status = () => gaveta().querySelector('[role="status"]').textContent;

describe('tabela de Contratos', () => {
  it('mostra os contratos, com os fora da venda no fim, e os freepass num bloco', async () => {
    await montar();
    const l = linhas();
    expect(l[0]).toContain('Clube+ Start');
    expect(l[0]).toContain('Sem recorrência');
    expect(l[0]).toContain('12 meses');
    expect(l[0]).toContain('R$ 109,00 por mês');
    expect(l[0]).toContain('Até 90 dias, 2 vezes');
    expect(l[0]).toContain('Em até 12x no cartão');
    expect(l[0]).toContain('100% na meta');
    expect(l[1]).toContain('Flex Pilates');
    expect(l[1]).toContain('50% na meta');
    expect(l[1]).not.toContain('R$ 30');
    expect(l[1]).toContain('Sem limite');
    expect(l[1]).toContain('À vista');
    expect(l[2]).toContain('Start antigo');
    expect(l[2]).toContain('Fora da venda');
    expect(l[3]).toBe('Freepass');
    expect(l[4]).toContain('Pilates 2 aulas');
    expect(l[4]).toContain('Padrão');
    expect(l[4]).toContain('Pilates');
    expect(l[4]).toContain('2 aulas');
    expect(l[4]).toContain('Grátis');
    expect([...document.querySelectorAll('thead th')].map((t) => t.textContent)).toContain('Comissão');
  });

  it('as pílulas filtram pelo tipo, com a contagem', async () => {
    await montar();
    expect(botao('Todos').textContent).toContain('4');
    expect(botao('Todos').getAttribute('aria-pressed')).toBe('true');
    await clicar(botao('Freepass'));
    expect(botao('Freepass').getAttribute('aria-pressed')).toBe('true');
    expect(linhas()).toEqual(['Freepass', expect.stringContaining('Pilates 2 aulas')]);
    await clicar(botao('Contratos'));
    expect(linhas()).toHaveLength(3);
  });

  it('o filtro de modalidade vem do endereço', async () => {
    await montar('/acad/configuracoes/contratos?mod=m2');
    expect(linhas()).toEqual([expect.stringContaining('Flex Pilates'), 'Freepass', expect.stringContaining('Pilates 2 aulas')]);
  });
});

describe('gaveta', () => {
  it('editar um contrato mostra o tipo travado e os campos dele', async () => {
    await montar();
    await clicar(botao('Clube+ Start'));
    expect(gaveta().textContent).toContain('O tipo não muda depois de criado.');
    const opcoes = [...gaveta().querySelectorAll('[role="radiogroup"][aria-label="Tipo"] [role="radio"]')];
    expect(opcoes.map((o) => o.disabled)).toEqual([true, true, true, true]);
    expect(opcoes[0].getAttribute('aria-checked')).toBe('true');
    expect(campo('Nome').value).toBe('Clube+ Start');
    expect(campo('Dias de trancamento').value).toBe('90');
    expect(campo('Número de parcelas').value).toBe('12');
    expect(gaveta().textContent).toContain('Dá R$ 109,00 por mês.');
    expect(botao('Excluir')).toBeTruthy();
  });

  it('com o STRONIX Pay ligado, o contrato com recorrência pede o valor do mês e a escolha do fim', async () => {
    await montar(undefined, { payOn: true });
    await clicar(botao('Novo contrato'));
    await clicar(botao('Com recorrência'));
    expect(campo('Duração (meses)').value).toBe('12');
    expect(gaveta().textContent).not.toContain('Parcelamento no cartão');
    await digitar(campo('Nome'), 'Clube 12 meses');
    await digitar(campo('Valor por mês (R$)'), '273,90');
    expect(gaveta().textContent).toContain('São 12 cobranças de R$ 273,90. Contrato de R$ 3.286,80.');
    await clicar(botao('Renova sozinho'));
    expect(campo('Dias de aviso antes de renovar').value).toBe('30');
    await clicar(botao('Salvar'));
    expect(grava.gravarContrato.mock.calls[0][1].payload).toMatchObject({
      tipo: 'com_recorrencia', value: 3286.8, durationMonths: 12, parcelasCartao: 1, recorrencia: { renova: true, avisoDias: 30 },
    });
  });

  it('sem o STRONIX Pay, o contrato com recorrência não se cria', async () => {
    await montar();
    await clicar(botao('Novo contrato'));
    expect(botao('Com recorrência').disabled).toBe(true);
    expect(botao('Com recorrência').textContent).toContain('Ligue o STRONIX Pay');
  });

  it('o contrato novo grava o tipo, o trancamento e o parcelamento', async () => {
    await montar();
    await clicar(botao('Novo contrato'));
    expect(botao('Excluir')).toBeUndefined();
    await digitar(campo('Nome'), 'Clube+ Move');
    await digitar(campo('Duração (meses)'), '12');
    await digitar(campo('Valor total (R$)'), '2.388,00');
    await digitar(campo('Dias de trancamento'), '90');
    await digitar(campo('Vezes de trancamento'), '2');
    await clicar(gaveta().querySelector('[role="switch"][aria-label="Permite parcelamento no cartão"]'));
    await digitar(campo('Número de parcelas'), '12');
    await clicar(botao('Salvar'));
    expect(grava.gravarContrato).toHaveBeenCalledTimes(1);
    const { plano, payload } = grava.gravarContrato.mock.calls[0][1];
    expect(plano).toBeNull();
    expect(payload).toMatchObject({
      name: 'Clube+ Move', value: 2388, durationMonths: 12, tipo: 'sem_recorrencia',
      trancamento: { permite: true, maxDias: 90, maxVezes: 2 }, parcelasCartao: 12, active: true,
      geraComissao: true, percentualMeta: 100,
    });
    expect(gaveta()).toBeNull();
  });

  // O valor por venda mora nas regras de Comissões (spec 2026-11-29-comissoes):
  // a gaveta não tem mais o campo e não grava a chave.
  it('o percentual da meta e o Gera comissão, sem o campo de comissão por venda', async () => {
    await montar();
    await clicar(botao('Novo contrato'));
    await digitar(campo('Nome'), 'Clube+ Flow');
    await digitar(campo('Duração (meses)'), '12');
    await digitar(campo('Valor total (R$)'), '2.988,00');
    expect(campo('Comissão por venda (R$)')).toBeNull();
    expect(gaveta().textContent).toContain('Quanto cada venda paga fica nas regras, em Comissões.');
    await digitar(campo('Entra para a meta (%)'), '50');
    expect(gaveta().textContent).toContain('Com 50%, uma venda de R$ 2.988,00 soma R$ 1.494,00 para a meta de faturamento.');
    await digitar(campo('Entra para a meta (%)'), '150');
    await clicar(botao('Salvar'));
    expect(status()).toBe('O percentual da meta vai de 0 a 100.');
    expect(grava.gravarContrato).not.toHaveBeenCalled();
    await digitar(campo('Entra para a meta (%)'), '50');
    await clicar(gaveta().querySelector('[role="switch"][aria-label="Gera comissão"]'));
    expect(gaveta().textContent).toContain('A venda deste contrato não conta para comissão.');
    await clicar(botao('Salvar'));
    const { payload } = grava.gravarContrato.mock.calls[0][1];
    expect(payload).toMatchObject({ geraComissao: false, percentualMeta: 50 });
    expect(payload).not.toHaveProperty('comissaoPorVendaCentavos');
  });

  it('não salva sem nome e diz o que falta', async () => {
    await montar();
    await clicar(botao('Novo contrato'));
    await clicar(botao('Salvar'));
    expect(grava.gravarContrato).not.toHaveBeenCalled();
    expect(status()).toBe('Dê um nome ao contrato.');
    expect(campo('Nome').getAttribute('aria-invalid')).toBe('true');
  });

  it('no novo, escolher Freepass troca os campos e grava na lista de freepass', async () => {
    await montar();
    await clicar(botao('Novo contrato'));
    await clicar(gaveta().querySelector('[role="radio"][value="freepass"]'));
    expect(gaveta().textContent).toContain('Vale por');
    expect(gaveta().textContent).not.toContain('Parcelamento no cartão');
    expect(gaveta().querySelector('[data-slot="sheet-title"], h2').textContent).toBe('Novo freepass');
    await clicar(botao('Salvar'));
    expect(status()).toBe('Dê um nome ao freepass.');
    await digitar(campo('Nome'), 'Musculação 7 dias');
    await clicar([...gaveta().querySelectorAll('[role="radio"]')].find((r) => r.textContent === 'Musculação'));
    await digitar(campo('Quantidade'), '7');
    await clicar(botao('Salvar'));
    expect(grava.gravarFreepass).toHaveBeenCalledTimes(1);
    const [, tipos, draft] = grava.gravarFreepass.mock.calls[0];
    expect(tipos).toBe(freepassTypes);
    expect(draft).toMatchObject({ name: 'Musculação 7 dias', modalidadeId: 'm1', kind: 'dias', quantity: '7', ativo: true });
  });

  describe('bloco Agenda', () => {
    const linhaAgenda = (nome) => gaveta().querySelector(`[role="group"][aria-label="Agenda de ${nome}"]`);
    const abrirFlow = async () => {
      planos.push({ id: 'p3', name: 'Clube+ Flow', value: 2988, durationMonths: 12, modalityIds: ['m2', 'm1'] });
      await montar();
      await clicar(botao('Clube+ Flow'));
    };
    afterEach(() => { if (planos.at(-1)?.id === 'p3') planos.pop(); });

    it('mostra uma linha por modalidade marcada, na ordem do cadastro', async () => {
      await abrirFlow();
      const nomes = [...gaveta().querySelectorAll('[role="group"][aria-label^="Agenda de "]')].map((g) => g.getAttribute('aria-label'));
      expect(nomes).toEqual(['Agenda de Musculação', 'Agenda de Pilates']);
      expect(linhaAgenda('Pilates').textContent).toContain('Em branco é livre, sem agenda.');
      expect(campo('Reposições de Pilates')).toBeNull();
    });

    it('com aulas por semana, mostra reposições e período e grava a agenda', async () => {
      await abrirFlow();
      await digitar(campo('Aulas por semana de Pilates'), '2');
      expect(campo('Reposições de Pilates')).toBeTruthy();
      expect(gaveta().querySelector('[role="radiogroup"][aria-label="Período das reposições de Pilates"]')).toBeTruthy();
      expect(gaveta().querySelector('[role="switch"][aria-label="O aluno agenda Pilates pelo app"]')).toBeTruthy();
      expect(linhaAgenda('Pilates').textContent).toContain('Vale quando o app do aluno tiver a aba Aulas.');
      await digitar(campo('Reposições de Pilates'), '3');
      await clicar([...linhaAgenda('Pilates').querySelectorAll('[role="radio"]')].find((r) => r.textContent === 'Por semana'));
      await clicar(botao('Salvar'));
      const { payload } = grava.gravarContrato.mock.calls[0][1];
      expect(payload.agenda).toEqual({
        m2: { aulasSemana: 2, noApp: true, reposicoes: { quantidade: 3, periodo: 'semana' } },
        m1: { aulasSemana: null, noApp: true, reposicoes: { quantidade: 0, periodo: 'mes' } },
      });
    });

    it('15 aulas mostra o problema na linha do pilates e não grava', async () => {
      await abrirFlow();
      await digitar(campo('Aulas por semana de Pilates'), '15');
      await clicar(botao('Salvar'));
      expect(grava.gravarContrato).not.toHaveBeenCalled();
      expect(linhaAgenda('Pilates').textContent).toContain('As aulas por semana vão de 1 a 14.');
      expect(linhaAgenda('Musculação').textContent).not.toContain('vão de 1 a 14');
      expect(campo('Aulas por semana de Pilates').getAttribute('aria-invalid')).toBe('true');
    });

    it('marcar uma modalidade cria a linha dela, e o número volta ao desmarcar e marcar', async () => {
      await montar();
      await clicar(botao('Clube+ Start'));
      expect(linhaAgenda('Pilates')).toBeNull();
      const pilates = [...gaveta().querySelectorAll('button[aria-pressed]')].find((b) => b.textContent === 'Pilates');
      await clicar(pilates);
      expect(linhaAgenda('Pilates')).toBeTruthy();
      await digitar(campo('Aulas por semana de Pilates'), '2');
      await clicar(pilates);
      expect(linhaAgenda('Pilates')).toBeNull();
      await clicar(pilates);
      expect(campo('Aulas por semana de Pilates').value).toBe('2');
    });

    it('sem modalidade marcada, pede uma', async () => {
      await montar();
      await clicar(botao('Novo contrato'));
      expect(gaveta().textContent).toContain('Marque uma modalidade para definir a agenda.');
    });

    it('o contrato gravado com agenda abre com os valores', async () => {
      planos.push({
        id: 'p3', name: 'Clube+ Flow', value: 2988, durationMonths: 12, modalityIds: ['m2'],
        agenda: { m2: { aulasSemana: 2, noApp: false, reposicoes: { quantidade: 4, periodo: 'contrato' } } },
      });
      await montar();
      await clicar(botao('Clube+ Flow'));
      expect(campo('Aulas por semana de Pilates').value).toBe('2');
      expect(campo('Reposições de Pilates').value).toBe('4');
      const marcado = linhaAgenda('Pilates').querySelector('[role="radio"][aria-checked="true"]');
      expect(marcado.textContent).toBe('No contrato inteiro');
      expect(gaveta().querySelector('[role="switch"][aria-label="O aluno agenda Pilates pelo app"]').getAttribute('aria-checked')).toBe('false');
    });
  });

  it('o contrato em uso não se exclui, e o motivo aparece na gaveta', async () => {
    grava.motivoParaNaoExcluir.mockResolvedValueOnce('"Clube+ Start" está em uso por 3 leads. Tire da venda em vez de excluir.');
    await montar();
    await clicar(botao('Clube+ Start'));
    await clicar(botao('Excluir'));
    expect(grava.excluirContrato).not.toHaveBeenCalled();
    expect(status()).toContain('Tire da venda');
  });
});

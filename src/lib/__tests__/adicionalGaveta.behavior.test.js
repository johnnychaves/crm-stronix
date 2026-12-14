// @vitest-environment jsdom
// src/lib/__tests__/adicionalGaveta.behavior.test.js
// Adicional de modalidade na tela Contratos (jsdom): o bloco no fim da tabela,
// a pílula do filtro, a gaveta do adicional (tipo só na criação, sem Excluir,
// "Aceito por" só em leitura) e "Adicionais aceitos" na gaveta do plano. A
// gravação é um dublê; a do Firestore tem teste próprio (contratosWrites.test.js).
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
const modalities = [{ id: 'm1', name: 'Musculação' }, { id: 'm2', name: 'Pilates' }, { id: 'm3', name: 'Funcional' }];
const planos = [
  { id: 'p1', name: 'Clube+ Flow', value: 2988, durationMonths: 12, modalityIds: ['m2'], adicionaisAceitos: ['a1'] },
  { id: 'p2', name: 'Clube+ Start', value: 1308, durationMonths: 12, modalityIds: ['m1'], adicionaisAceitos: ['a2', 'a4'] },
];
const adicionais = [
  { id: 'a1', name: 'Musculação', modalidadeId: 'm1', valorMensal: 9.9, ativo: true },
  { id: 'a2', name: 'Pilates', modalidadeId: 'm2', valorMensal: 20, ativo: true },
  { id: 'a3', name: 'Funcional antigo', modalidadeId: 'm3', valorMensal: 15, ativo: false },
  { id: 'a4', name: 'Funcional', modalidadeId: 'm3', valorMensal: 12.5, ativo: true },
];

let root = null;
let avisos = [];
async function montar(props = {}, url = '/acad/configuracoes/contratos') {
  const el = document.createElement('div');
  document.body.appendChild(el);
  root = createRoot(el);
  await act(async () => {
    root.render(h(MemoryRouter, { initialEntries: [url] }, h(ToastContext.Provider, { value: toast },
      h(ContratosSection, { db: {}, planos, freepassTypes: [], adicionais, modalities, onLeadsChanged: vi.fn(), ...props }))));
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
const caixas = () => [...gaveta().querySelectorAll('[role="checkbox"]')];
const caixa = (texto) => caixas().find((c) => document.querySelector(`label[for="${c.id}"]`)?.textContent.includes(texto));
const modalidade = (nome) => [...gaveta().querySelectorAll('button[aria-pressed]')].find((b) => b.textContent === nome);

describe('tabela com adicionais', () => {
  it('mostra o bloco no fim, depois dos freepass, com o fora da venda apagado', async () => {
    await montar({ freepassTypes: [{ id: 'f1', name: 'Pilates 2 aulas', modalidadeId: 'm2', kind: 'aulas', quantity: 2, ativo: true }] });
    const l = linhas();
    expect(l[0]).toContain('Clube+ Flow');
    expect(l[1]).toContain('Clube+ Start');
    expect(l[2]).toBe('Freepass');
    expect(l[3]).toContain('Pilates 2 aulas');
    expect(l[4]).toBe('Adicionais');
    expect(l[5]).toContain('Musculação');
    expect(l[5]).toContain('Adicional');
    expect(l[5]).toContain('R$ 9,90 por mês');
    expect(l[5]).toContain('Aceito por 1 plano');
    expect(l[6]).toContain('Pilates');
    expect(l[7]).toContain('Funcional');
    expect(l[7]).toContain('Aceito por 1 plano');
    expect(l[8]).toContain('Funcional antigo');
    expect(l[8]).toContain('Fora da venda');
    expect(l[8]).toContain('Aceito por 0 planos');
    const apagada = [...document.querySelectorAll('tbody tr')][8];
    expect(apagada.className).toContain('opacity-60');
  });

  it('os filtros Contratos e Freepass não mostram o bloco dos adicionais', async () => {
    await montar({}, '/acad/configuracoes/contratos?tipo=contratos');
    expect(linhas()).toHaveLength(2);
    expect(linhas().some((t) => t === 'Adicionais')).toBe(false);
    await clicar(botao('Freepass'));
    expect(linhas().some((t) => t === 'Adicionais')).toBe(false);
    expect(document.querySelectorAll('tbody tr')).toHaveLength(0);
  });

  it('a pílula Adicionais filtra e mostra a contagem', async () => {
    await montar();
    expect(botao('Todos').textContent).toContain('6');
    expect(botao('Adicionais').textContent).toContain('4');
    await clicar(botao('Adicionais'));
    expect(botao('Adicionais').getAttribute('aria-pressed')).toBe('true');
    expect(linhas()[0]).toBe('Adicionais');
    expect(linhas()).toHaveLength(5);
    await clicar(botao('Contratos'));
    expect(linhas()).toHaveLength(2);
  });

  it('o filtro de modalidade vale para os adicionais', async () => {
    await montar({}, '/acad/configuracoes/contratos?tipo=adicionais&mod=m2');
    expect(linhas()).toEqual(['Adicionais', expect.stringContaining('Pilates')]);
  });

  it('sem a lista de adicionais a tela é a de sempre', async () => {
    await montar({ adicionais: undefined });
    expect(botao('Adicionais').textContent).toContain('0');
    expect(linhas().some((t) => t === 'Adicionais')).toBe(false);
  });
});

describe('gaveta do adicional', () => {
  it('no novo, o tipo Adicional troca os campos, o rodapé diz o que falta e salva a lista inteira', async () => {
    await montar();
    await clicar(botao('Novo contrato'));
    await clicar(gaveta().querySelector('[role="radio"][value="adicional"]'));
    expect(gaveta().querySelector('[data-slot="sheet-title"], h2').textContent).toBe('Novo adicional');
    expect(gaveta().textContent).not.toContain('Parcelamento no cartão');
    expect(botao('Excluir')).toBeUndefined();
    await clicar(botao('Salvar'));
    expect(status()).toBe('Dê um nome ao adicional.');
    expect(campo('Nome').getAttribute('aria-invalid')).toBe('true');
    await digitar(campo('Nome'), 'Musculação');
    await clicar(botao('Salvar'));
    expect(status()).toBe('Já existe um adicional com esse nome.');
    expect(campo('Nome').getAttribute('aria-invalid')).toBe('true');
    await digitar(campo('Nome'), 'Pilates 2x');
    await clicar(botao('Salvar'));
    expect(status()).toBe('Escolha a modalidade.');
    await clicar([...gaveta().querySelectorAll('[role="radio"]')].find((r) => r.textContent === 'Pilates'));
    await clicar(botao('Salvar'));
    expect(status()).toBe('Informe o valor por mês.');
    expect(grava.gravarAdicional).not.toHaveBeenCalled();
    await digitar(campo('Valor de tabela por mês (R$)'), '1.234,50');
    await clicar(botao('Salvar'));
    expect(grava.gravarAdicional).toHaveBeenCalledTimes(1);
    const [, lista, draft] = grava.gravarAdicional.mock.calls[0];
    expect(lista).toBe(adicionais);
    expect(draft).toMatchObject({ name: 'Pilates 2x', modalidadeId: 'm2', valorMensal: 1234.5, ativo: true });
    expect(grava.gravarContrato).not.toHaveBeenCalled();
    expect(gaveta()).toBeNull();
  });

  it('marca o campo errado e confere o valor: vazio e negativo recusam, "9,9" vale 9.9', async () => {
    await montar();
    await clicar(botao('Novo contrato'));
    await clicar(gaveta().querySelector('[role="radio"][value="adicional"]'));
    await digitar(campo('Nome'), 'Funcional 2x');
    await clicar(botao('Salvar'));
    expect(campo('Nome').getAttribute('aria-invalid')).toBeNull();
    expect(gaveta().querySelector('[role="radiogroup"][aria-label="Modalidade"]').getAttribute('aria-invalid')).toBe('true');
    await clicar([...gaveta().querySelectorAll('[role="radio"]')].find((r) => r.textContent === 'Funcional'));
    await clicar(botao('Salvar'));
    expect(status()).toBe('Informe o valor por mês.');
    expect(campo('Valor de tabela por mês (R$)').getAttribute('aria-invalid')).toBe('true');
    await digitar(campo('Valor de tabela por mês (R$)'), '-5');
    await clicar(botao('Salvar'));
    expect(status()).toBe('Informe o valor por mês.');
    expect(grava.gravarAdicional).not.toHaveBeenCalled();
    for (const ruim of ['9,999', '1e3']) {
      await digitar(campo('Valor de tabela por mês (R$)'), ruim);
      await clicar(botao('Salvar'));
      expect(status()).toBe('Informe o valor por mês.');
    }
    expect(grava.gravarAdicional).not.toHaveBeenCalled();
    await digitar(campo('Valor de tabela por mês (R$)'), '9,9');
    await clicar(botao('Salvar'));
    expect(grava.gravarAdicional.mock.calls[0][2]).toMatchObject({ valorMensal: 9.9 });
  });

  it('editar mostra o tipo travado, "Aceito por" em leitura e nenhum Excluir', async () => {
    await montar();
    await clicar(botao('Funcional') ?? [...document.querySelectorAll('tbody button')].find((b) => b.textContent === 'Funcional'));
    const opcoes = [...gaveta().querySelectorAll('[role="radiogroup"][aria-label="Tipo"] [role="radio"]')];
    expect(opcoes.every((o) => o.disabled)).toBe(true);
    expect(campo('Nome').value).toBe('Funcional');
    expect(campo('Valor de tabela por mês (R$)').value).toBe('12,50');
    expect(gaveta().textContent).toContain('Aceito por');
    expect(gaveta().textContent).toContain('Clube+ Start');
    expect(gaveta().textContent).not.toContain('Clube+ Flow');
    expect(gaveta().querySelectorAll('[role="checkbox"]')).toHaveLength(0);
    expect(botao('Excluir')).toBeUndefined();
    await clicar(gaveta().querySelector('[role="switch"][aria-label="Disponível para venda"]'));
    await clicar(botao('Salvar'));
    const [, lista, draft] = grava.gravarAdicional.mock.calls[0];
    expect(lista).toBe(adicionais);
    expect(draft).toMatchObject({ id: 'a4', name: 'Funcional', valorMensal: 12.5, ativo: false });
  });

  it('o adicional que nenhum plano aceita diz isso', async () => {
    await montar();
    await clicar([...document.querySelectorAll('tbody button')].find((b) => b.textContent === 'Funcional antigo'));
    expect(gaveta().textContent).toContain('Nenhum plano aceita este adicional ainda.');
  });
});

describe('Adicionais aceitos na gaveta do plano', () => {
  it('lista só os ativos cuja modalidade o plano ainda não tem', async () => {
    await montar();
    await clicar([...document.querySelectorAll('tbody button')].find((b) => b.textContent === 'Clube+ Flow'));
    expect(gaveta().textContent).toContain('Adicionais aceitos');
    expect(caixas()).toHaveLength(2);
    expect(caixa('Musculação, R$ 9,90 por mês').getAttribute('aria-checked')).toBe('true');
    expect(caixa('Funcional, R$ 12,50 por mês').getAttribute('aria-checked')).toBe('false');
    expect(caixa('Pilates')).toBeUndefined();
    expect(caixa('Funcional antigo')).toBeUndefined();
  });

  it('trocar a modalidade do plano troca a lista; na gravação sai só o que o plano passou a cobrir', async () => {
    await montar();
    await clicar([...document.querySelectorAll('tbody button')].find((b) => b.textContent === 'Clube+ Flow'));
    await clicar(modalidade('Musculação'));
    expect(caixa('Musculação, R$')).toBeUndefined();
    expect(caixas()).toHaveLength(1);
    await clicar(caixa('Funcional'));
    await clicar(botao('Salvar'));
    const { payload } = grava.gravarContrato.mock.calls[0][1];
    expect(payload.adicionaisAceitos).toEqual(['a4']);
  });

  it('tirar e voltar a modalidade preserva a marca', async () => {
    await montar();
    await clicar([...document.querySelectorAll('tbody button')].find((b) => b.textContent === 'Clube+ Flow'));
    await clicar(modalidade('Musculação'));
    expect(caixa('Musculação, R$')).toBeUndefined();
    await clicar(modalidade('Musculação'));
    expect(caixa('Musculação, R$ 9,90 por mês').getAttribute('aria-checked')).toBe('true');
    await clicar(botao('Salvar'));
    expect(grava.gravarContrato.mock.calls[0][1].payload.adicionaisAceitos).toEqual(['a1']);
  });

  it('o adicional desligado e o que o catálogo não conhece ficam no plano ao salvar', async () => {
    await montar({ planos: [{ ...planos[1], adicionaisAceitos: ['a3', 'sumiu', 'a2'] }] });
    await clicar([...document.querySelectorAll('tbody button')].find((b) => b.textContent === 'Clube+ Start'));
    await clicar(botao('Salvar'));
    expect(grava.gravarContrato.mock.calls[0][1].payload.adicionaisAceitos).toEqual(['a3', 'sumiu', 'a2']);
  });

  it('o catálogo ainda vazio não apaga os aceitos de um plano salvo', async () => {
    await montar({ adicionais: [] });
    await clicar([...document.querySelectorAll('tbody button')].find((b) => b.textContent === 'Clube+ Start'));
    await clicar(botao('Salvar'));
    expect(grava.gravarContrato.mock.calls[0][1].payload.adicionaisAceitos).toEqual(['a2', 'a4']);
  });

  it('desmarcar e salvar grava sem o id', async () => {
    await montar();
    await clicar([...document.querySelectorAll('tbody button')].find((b) => b.textContent === 'Clube+ Start'));
    expect(caixa('Pilates').getAttribute('aria-checked')).toBe('true');
    expect(caixa('Funcional, R$').getAttribute('aria-checked')).toBe('true');
    await clicar(caixa('Pilates'));
    await clicar(botao('Salvar'));
    const { payload } = grava.gravarContrato.mock.calls[0][1];
    expect(payload.adicionaisAceitos).toEqual(['a4']);
  });

  it('sem adicional ativo no catálogo, diz que não há nenhum', async () => {
    await montar({ adicionais: [adicionais[2]] });
    await clicar([...document.querySelectorAll('tbody button')].find((b) => b.textContent === 'Clube+ Flow'));
    expect(caixas()).toHaveLength(0);
    expect(gaveta().textContent).toContain('Nenhum adicional cadastrado');
    await clicar(botao('Salvar'));
    expect(grava.gravarContrato.mock.calls[0][1].payload.adicionaisAceitos).toEqual(['a1']);
  });
});

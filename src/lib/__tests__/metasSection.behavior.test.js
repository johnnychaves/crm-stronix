// @vitest-environment jsdom
// Configurações → Metas da academia (spec 2026-11-29-comissao-no-contrato-e-
// metas, Parte 2), em jsdom: o mês do endereço e as setas, a lista do mês, o
// "Nova meta" do cabeçalho em três passos (a divisão igual e a soma conferida),
// o tipo Vendas de um contrato, o "Editar meta" do painel com os passos
// preenchidos e o "Copiar de outubro" do mês vazio. O diálogo abre direto no
// primeiro passo e fecha ao salvar (layout de 30/11/2026). A leitura e as gravações são dublês. Sem o módulo, a seção não
// abre: isso é o settingsRail.test.js.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createElement as h, act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router';
import { ToastContext } from '../../contexts/ToastContext.jsx';

const m = vi.hoisted(() => ({ porMes: {} }));
vi.mock('../metas/metasWrites.js', () => ({ salvarMeta: vi.fn(async () => {}), copiarMesAnterior: vi.fn(async () => {}) }));
vi.mock('../../hooks/useNiveisDaAcademia.js', () => ({ useNiveisDaAcademia: () => ({ niveis: [{ id: 'meta', nome: 'Meta' }], carregado: true, erro: false }) }));
vi.mock('../../hooks/useComissoes.js', () => ({ useComissoes: () => ({ config: null, regras: [], erro: false }) }));
vi.mock('../../hooks/useTitulosDoFit.js', () => ({ useTitulosDoFit: ({ active }) => (active ? [] : null) }));
vi.mock('../../hooks/useTitulosPagosDoMes.js', () => ({ useTitulosPagosDoMes: () => [] }));
vi.mock('../../hooks/useMetasDoMes.js', () => ({
  useMetasDoMes: ({ mes, active }) => ({ mes, metas: active ? (m.porMes[mes] ?? []) : null, erro: false }),
}));
const { salvarMeta, copiarMesAnterior } = await import('../metas/metasWrites.js');
const { MetasSection } = await import('../../views/settings/metas/MetasSection.jsx');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
// O rádio do Radix dentro de um <form> mede a caixa com o ResizeObserver, que o
// jsdom não tem.
globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };

const AGORA = new Date(2026, 10, 29, 10, 0);
const toast = { show: vi.fn(), success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn(), dismiss: vi.fn() };
const planos = [{ id: 'p1', name: 'Clube+ Start', order: 1 }, { id: 'p2', name: 'Plano antigo', active: false, order: 2 }];
const usersList = [
  { id: 'c', name: 'Carla', role: 'consultant' },
  { id: 'a', name: 'Ana', role: 'consultant' },
  { id: 'b', name: 'Bruno', role: 'consultant' },
  { id: 'p', name: 'Heloísa', role: 'professor' },
];
const fat = { id: 'm1', tipo: 'faturamento', alvo: 6000000, divisao: [{ userId: 'a', alvo: 3000000 }, { userId: 'b', alvo: 3000000 }] };

let root = null;
async function montar(busca = '', props = {}) {
  const container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => {
    root.render(h(MemoryRouter, { initialEntries: [`/acad/configuracoes/metas${busca}`] },
      h(ToastContext.Provider, { value: toast },
        h(MetasSection, { db: {}, appUser: { id: 'g1', name: 'Johnny', role: 'admin' }, planos, usersList, agora: AGORA, ...props }))));
  });
}
afterEach(async () => {
  await act(async () => { root?.unmount(); });
  root = null;
  document.body.innerHTML = '';
  m.porMes = {};
  vi.clearAllMocks();
});

const corpo = () => document.body.textContent;
const dialogo = () => document.body.querySelector('[data-slot="dialog-content"]');
const botao = (texto, dentro = document.body) => [...dentro.querySelectorAll('button')].find((b) => b.textContent.trim() === texto) || null;
const clicar = async (el) => { expect(el).toBeTruthy(); await act(async () => { el.click(); }); };
const radio = (texto) => [...document.body.querySelectorAll('[role="radio"]')].find((r) => r.textContent.includes(texto));
const status = () => dialogo().querySelector('[role="status"]').textContent;
const setValor = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
const digitar = async (input, texto) => { await act(async () => { setValor.call(input, texto); input.dispatchEvent(new Event('input', { bubbles: true })); }); };

describe('Metas da academia', () => {
  // Bug do code review de 26/12/2026: antes de os contratos chegarem, a meta
  // aparecia com zero feito.
  it('sem os contratos, a tela carrega ou avisa, e não mostra a meta zerada', async () => {
    m.porMes['2026-10'] = [fat];
    await montar('?mes=2026-10', { contratosEstado: 'carregando' });
    expect(corpo()).toContain('Carregando as metas…');
    await act(async () => { root.unmount(); });
    await montar('?mes=2026-10', { contratosEstado: 'erro' });
    expect(corpo()).toContain('Não deu para ler');
    expect(corpo()).not.toContain('Carregando as metas…');
  });

  it('o mês do endereço, as setas e a lista do mês', async () => {
    m.porMes['2026-10'] = [fat];
    await montar('?mes=2026-10');
    expect(corpo()).toContain('Outubro de 2026');
    expect(corpo()).toContain('Faturamento');
    expect(corpo()).toContain('R$ 60.000,00');
    expect(corpo()).not.toContain('Por consultor');
    await clicar([...document.querySelectorAll('li button')].find((b) => b.textContent.includes('Faturamento')));
    expect(corpo()).toContain('Por consultor');
    expect(corpo()).toContain('Ana');
    expect(corpo()).toContain('Bruno');
    await clicar(document.body.querySelector('[aria-label="Mês seguinte"]'));
    expect(corpo()).toContain('Novembro de 2026');
    expect(corpo()).toContain('Nenhuma meta em novembro de 2026.');
  });

  it('a Nova meta de Faturamento nos três passos, com a divisão igual entre quem vende', async () => {
    await montar();
    expect(botao('Configurar metas')).toBeNull();
    await clicar(botao('Nova meta'));
    expect(dialogo().textContent).toContain('Passo 1 de 3');
    expect(status()).toBe('Escolha o que medir.');
    expect(botao('Continuar', dialogo()).disabled).toBe(true);
    await clicar(radio('Faturamento'));
    await clicar(botao('Continuar', dialogo()));
    expect(dialogo().textContent).toContain('Qual a meta de faturamento em novembro?');
    await digitar(dialogo().querySelector('input[inputmode="decimal"]'), '60.000');
    await clicar(botao('Continuar', dialogo()));
    expect(dialogo().textContent).toContain('Quer dividir entre os consultores?');
    expect([...dialogo().querySelectorAll('input[aria-label^="Meta de"]')].map((i) => i.getAttribute('aria-label'))).toEqual(['Meta de Ana', 'Meta de Bruno', 'Meta de Carla']);
    await clicar(botao('Dividir igual', dialogo()));
    expect(dialogo().textContent).toContain('igual à meta');
    await clicar(botao('Salvar meta', dialogo()));
    expect(salvarMeta).toHaveBeenCalledTimes(1);
    const { mes, meta } = salvarMeta.mock.calls[0][0];
    expect(mes).toBe('2026-11');
    expect(meta).toMatchObject({ tipo: 'faturamento', alvo: 6000000, divisao: [{ userId: 'a', alvo: 2000000 }, { userId: 'b', alvo: 2000000 }, { userId: 'c', alvo: 2000000 }] });
    expect(meta.id).toMatch(/^meta-/);
    expect(dialogo()).toBeNull();
    expect(toast.success).toHaveBeenCalledWith('Meta criada.');
  });

  it('a divisão que passa da meta trava o Salvar', async () => {
    await montar();
    await clicar(botao('Nova meta'));
    await clicar(radio('Alunos ativos'));
    await clicar(botao('Continuar', dialogo()));
    expect(dialogo().textContent).toContain('Quantos alunos ativos no fim de novembro?');
    await digitar(dialogo().querySelector('input[inputmode="numeric"]'), '100');
    await clicar(botao('Continuar', dialogo()));
    await digitar(dialogo().querySelector('input[aria-label="Meta de Ana"]'), '80');
    await digitar(dialogo().querySelector('input[aria-label="Meta de Bruno"]'), '30');
    expect(dialogo().textContent).toContain('passa 10 alunos da meta');
    expect(status()).toBe('A divisão passa da meta.');
    expect(botao('Salvar meta', dialogo()).disabled).toBe(true);
    await digitar(dialogo().querySelector('input[aria-label="Meta de Bruno"]'), '10');
    expect(dialogo().textContent).toContain('faltam 10 alunos para a meta');
    expect(botao('Salvar meta', dialogo()).disabled).toBe(false);
  });

  it('Vendas de um contrato pede o contrato, só os que estão à venda', async () => {
    await montar();
    await clicar(botao('Nova meta'));
    await clicar(radio('Vendas de um contrato'));
    expect(status()).toBe('Escolha o contrato.');
    const sel = [...dialogo().querySelectorAll('label')].find((l) => l.textContent === 'Qual contrato?');
    const select = document.getElementById(sel.htmlFor);
    expect([...select.options].map((o) => o.textContent)).toEqual(['Escolha o contrato', 'Clube+ Start']);
    await act(async () => { select.value = 'p1'; select.dispatchEvent(new Event('change', { bubbles: true })); });
    await clicar(botao('Continuar', dialogo()));
    expect(dialogo().textContent).toContain('Quantas vendas do Clube+ Start em novembro?');
  });

  it('o Editar abre os passos preenchidos, e a meta repetida é recusada na Nova meta', async () => {
    m.porMes['2026-11'] = [fat];
    await montar(`?meta=${fat.id}`);
    await clicar(botao('Editar meta'));
    expect(radio('Faturamento').getAttribute('aria-checked')).toBe('true');
    await clicar(botao('Continuar', dialogo()));
    expect(dialogo().querySelector('input[inputmode="decimal"]').value).toBe('60000,00');
    await clicar(botao('Continuar', dialogo()));
    expect(dialogo().querySelector('input[aria-label="Meta de Ana"]').value).toBe('30000,00');
    await clicar(botao('Voltar', dialogo()));
    await clicar(botao('Voltar', dialogo()));
    await clicar(botao('Cancelar', dialogo()));
    expect(dialogo()).toBeNull();
    await clicar(botao('Nova meta'));
    await clicar(radio('Faturamento'));
    expect(status()).toBe('Já existe uma meta de Faturamento em novembro.');
  });

  it('o "Copiar de outubro" só aparece com o mês vazio e o anterior com metas', async () => {
    m.porMes['2026-10'] = [{ ...fat, divisao: [{ userId: 'a', alvo: 1000 }, { userId: 'saiu', alvo: 2000 }] }];
    await montar();
    await clicar(botao('Copiar de outubro'));
    expect(copiarMesAnterior).toHaveBeenCalledTimes(1);
    expect(copiarMesAnterior.mock.calls[0][0]).toMatchObject({ mes: '2026-11', metas: [{ id: 'm1', divisao: [{ userId: 'a', alvo: 1000 }] }] });
    await act(async () => { root.unmount(); });
    document.body.innerHTML = '';
    m.porMes['2026-11'] = [fat];
    await montar();
    expect(botao('Copiar de outubro')).toBeNull();
  });
});

// @vitest-environment jsdom
// Os níveis de meta nas Metas da academia (spec 2026-11-29-niveis-de-meta,
// seções 1 e 2), em jsdom: o botão Níveis com a lista (a Meta obrigatória, o
// nível em uso travado com o motivo, o nível novo, a troca de lugar com o foco,
// o nome repetido e o Excluir), o editor com o valor por nível e a grade da
// divisão (o "Proporcional à Meta", a célula trocada à mão e as somas) e o
// "Copiar de outubro" levando os níveis. As leituras e as gravações são dublês.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createElement as h, act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router';
import { ToastContext } from '../../contexts/ToastContext.jsx';

const m = vi.hoisted(() => ({ porMes: {}, niveis: [], emUso: new Set() }));
vi.mock('../metas/metasWrites.js', () => ({ salvarMeta: vi.fn(async () => {}), copiarMesAnterior: vi.fn(async () => {}) }));
vi.mock('../metas/niveisWrites.js', () => ({ lerNiveisEmUso: vi.fn(async () => m.emUso), salvarNiveis: vi.fn(async () => {}) }));
vi.mock('../../hooks/useNiveisDaAcademia.js', () => ({ useNiveisDaAcademia: () => ({ niveis: m.niveis, carregado: true, erro: false }) }));
vi.mock('../../hooks/useComissoes.js', () => ({ useComissoes: () => ({ config: null, regras: [], erro: false }) }));
vi.mock('../../hooks/useTitulosPagosDoMes.js', () => ({ useTitulosPagosDoMes: () => [] }));
vi.mock('../../hooks/useMetasDoMes.js', () => ({
  useMetasDoMes: ({ mes, active }) => ({ mes, metas: active ? (m.porMes[mes] ?? []) : null, erro: false }),
}));
const { salvarMeta, copiarMesAnterior } = await import('../metas/metasWrites.js');
const { salvarNiveis } = await import('../metas/niveisWrites.js');
const { MetasSection } = await import('../../views/settings/metas/MetasSection.jsx');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };

const AGORA = new Date(2026, 10, 29, 10, 0);
const toast = { show: vi.fn(), success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn(), dismiss: vi.fn() };
const usersList = [{ id: 'c', name: 'Carla', role: 'consultant' }, { id: 'a', name: 'Ana', role: 'consultant' }, { id: 'b', name: 'Bruno', role: 'consultant' }];
const TRES = [{ id: 'meta', nome: 'Meta' }, { id: 'super', nome: 'Supermeta' }, { id: 'hiper', nome: 'Hipermeta' }];

let root = null;
async function montar() {
  const container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => {
    root.render(h(MemoryRouter, { initialEntries: ['/acad/configuracoes/metas'] },
      h(ToastContext.Provider, { value: toast },
        h(MetasSection, { db: {}, appUser: { id: 'g1', name: 'Johnny', role: 'admin' }, planos: [], usersList, agora: AGORA }))));
  });
}
afterEach(async () => {
  await act(async () => { root?.unmount(); });
  root = null;
  document.body.innerHTML = '';
  m.porMes = {};
  m.niveis = [];
  m.emUso = new Set();
  vi.clearAllMocks();
});

const dialogo = () => document.body.querySelector('[role="dialog"]');
const botao = (texto, dentro = document.body) => [...dentro.querySelectorAll('button')].find((b) => b.textContent.trim() === texto || b.getAttribute('aria-label') === texto) || null;
const clicar = async (el) => { expect(el).toBeTruthy(); await act(async () => { el.click(); }); };
const status = () => dialogo().querySelector('[role="status"]').textContent;
const setValor = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
const digitar = async (input, texto) => { expect(input).toBeTruthy(); await act(async () => { setValor.call(input, texto); input.dispatchEvent(new Event('input', { bubbles: true })); }); };
const campo = (rotulo) => dialogo().querySelector(`input[aria-label="${rotulo}"]`);
const campoDoNivel = (nome) => {
  const label = [...dialogo().querySelectorAll('label')].find((l) => l.textContent === nome);
  return label && document.getElementById(label.htmlFor);
};
const nomes = () => [...dialogo().querySelectorAll('input[aria-label^="Nome do nível"]')].map((i) => i.value);

describe('a lista de níveis', () => {
  it('a Meta obrigatória, o nível em uso travado, o novo nível, a troca de lugar, o nome repetido e o Excluir', async () => {
    m.niveis = TRES;
    m.emUso = new Set(['super']);
    await montar();
    await clicar(botao('Níveis'));
    await act(async () => {});
    expect(dialogo().textContent).toContain('Níveis das metas');
    expect(nomes()).toEqual(['Meta', 'Supermeta', 'Hipermeta']);
    expect(dialogo().textContent).toContain('Obrigatório');
    // A Supermeta está numa meta: não sai nem muda de lugar, e diz por quê.
    expect(botao('Excluir Supermeta', dialogo()).disabled).toBe(true);
    expect(botao('Subir Supermeta', dialogo()).disabled).toBe(true);
    expect(dialogo().textContent).toContain('Usado em alguma meta ou regra de comissão. Não sai da lista nem muda de lugar.');
    expect(botao('Subir Hipermeta', dialogo()).disabled).toBe(true);
    expect(botao('Excluir Hipermeta', dialogo()).disabled).toBe(false);

    await clicar(botao('Novo nível', dialogo()));
    expect(nomes()).toEqual(['Meta', 'Supermeta', 'Hipermeta', '']);
    expect(document.activeElement.getAttribute('aria-label')).toBe('Nome do nível 4');
    expect(status()).toBe('Dê um nome a cada nível.');
    expect(botao('Salvar níveis', dialogo()).disabled).toBe(true);
    await digitar(document.activeElement, 'hipermeta');
    expect(status()).toBe('Dois níveis não podem ter o mesmo nome.');
    await digitar(campo('Nome do nível 4'), 'Ultrameta');
    expect(status()).toBe('');

    // Dois níveis fora de uso trocam de lugar, e o foco fica no botão que ainda funciona.
    await clicar(botao('Descer Hipermeta', dialogo()));
    expect(nomes()).toEqual(['Meta', 'Supermeta', 'Ultrameta', 'Hipermeta']);
    expect(document.activeElement.getAttribute('aria-label')).toBe('Subir Hipermeta');

    await clicar(botao('Excluir Hipermeta', dialogo()));
    expect(nomes()).toEqual(['Meta', 'Supermeta', 'Ultrameta']);
    expect(document.activeElement.getAttribute('aria-label')).toBe('Nome do nível 3');
    expect(dialogo().textContent).toContain('3 níveis');

    await clicar(botao('Salvar níveis', dialogo()));
    expect(salvarNiveis).toHaveBeenCalledTimes(1);
    expect(salvarNiveis.mock.calls[0][0].niveis.map((n) => n.nome)).toEqual(['Meta', 'Supermeta', 'Ultrameta']);
    expect(salvarNiveis.mock.calls[0][0].niveis[0].id).toBe('meta');
    expect(toast.success).toHaveBeenCalledWith('Níveis salvos.');
    expect(dialogo()).toBe(null);
  });

  it('o segundo e o terceiro nível novos já vêm com o nome sugerido', async () => {
    m.niveis = [{ id: 'meta', nome: 'Meta' }];
    await montar();
    await clicar(botao('Níveis'));
    await act(async () => {});
    await clicar(botao('Novo nível', dialogo()));
    await clicar(botao('Novo nível', dialogo()));
    expect(nomes()).toEqual(['Meta', 'Supermeta', 'Hipermeta']);
  });
});

describe('o valor e a divisão por nível', () => {
  it('um campo por nível, a ordem crescente, a grade com o "Proporcional à Meta", a célula à mão e as somas', async () => {
    m.niveis = TRES;
    await montar();
    await clicar(botao('Configurar metas'));
    await clicar(botao('Nova meta', dialogo()));
    await clicar([...document.body.querySelectorAll('[role="radio"]')].find((r) => r.textContent.includes('Faturamento')));
    await clicar(botao('Continuar', dialogo()));
    expect(dialogo().textContent).toContain('Qual a meta de faturamento em novembro?');
    await digitar(campoDoNivel('Meta'), '45.000');
    await digitar(campoDoNivel('Supermeta'), '40.000');
    expect(status()).toBe('A Supermeta precisa ser maior que a Meta.');
    await digitar(campoDoNivel('Supermeta'), '52.000');
    expect(dialogo().textContent).toContain('+16% da Meta');
    expect(status()).toBe('');
    await clicar(botao('Continuar', dialogo()));

    // A Hipermeta ficou em branco: a grade tem a Meta e a Supermeta.
    expect([...dialogo().querySelectorAll('thead th')].map((t) => t.textContent.replace('● ', ''))).toEqual(['Consultor', 'Meta', 'Supermeta']);
    expect(botao('Proporcional à Meta', dialogo()).disabled).toBe(true);
    for (const nome of ['Ana', 'Bruno', 'Carla']) await digitar(campo(`Meta de ${nome}`), '15.000');
    await clicar(botao('Proporcional à Meta', dialogo()));
    const somas = () => [...dialogo().querySelectorAll('tfoot td')].map((t) => t.textContent);
    expect(somas()[1]).toContain('igual à meta');
    expect(somas()[2]).toMatch(/faltam R\$\s?0,01/);
    const marcadas = () => [...dialogo().querySelectorAll('tbody td')].filter((td) => td.textContent.includes('à mão')).length;
    expect(marcadas()).toBe(0);

    await digitar(campo('Supermeta de Bruno'), '14.000');
    expect(status()).toBe('A parte de Bruno na Supermeta ficou menor que na Meta.');
    expect(botao('Salvar meta', dialogo()).disabled).toBe(true);
    await digitar(campo('Supermeta de Bruno'), '15.000');
    expect(status()).toBe('');
    const celula = campo('Supermeta de Bruno').parentElement;
    expect(celula.textContent).toContain('à mão');
    expect(campo('Supermeta de Bruno').getAttribute('aria-describedby')).toBeTruthy();
    expect(campo('Supermeta de Ana').parentElement.textContent).not.toContain('à mão');
    expect(marcadas()).toBe(1);

    await clicar(botao('Salvar meta', dialogo()));
    expect(salvarMeta).toHaveBeenCalledTimes(1);
    const { meta } = salvarMeta.mock.calls[0][0];
    expect(meta).toMatchObject({
      tipo: 'faturamento', alvo: 4500000,
      divisao: [{ userId: 'a', alvo: 1500000 }, { userId: 'b', alvo: 1500000 }, { userId: 'c', alvo: 1500000 }],
      niveis: { super: { alvo: 5200000, divisao: [{ userId: 'a', alvo: 1733333 }, { userId: 'b', alvo: 1500000 }, { userId: 'c', alvo: 1733333 }] } },
    });
    expect(meta.niveis).not.toHaveProperty('hiper');
  });

  it('o Editar abre os níveis preenchidos, e o "Dividir igual" divide cada nível', async () => {
    m.niveis = TRES;
    m.porMes['2026-11'] = [{ id: 'm1', tipo: 'alunos', alvo: 600, divisao: [], niveis: { hiper: { alvo: 660, divisao: [] } } }];
    await montar();
    await clicar(botao('Configurar metas'));
    await clicar(botao('Editar a meta Alunos ativos', dialogo()) || [...dialogo().querySelectorAll('button')].find((b) => b.textContent.startsWith('Editar')));
    await clicar(botao('Continuar', dialogo()));
    expect(campoDoNivel('Meta').value).toBe('600');
    expect(campoDoNivel('Supermeta').value).toBe('');
    expect(campoDoNivel('Hipermeta').value).toBe('660');
    await clicar(botao('Continuar', dialogo()));
    await clicar(botao('Dividir igual', dialogo()));
    expect(campo('Meta de Ana').value).toBe('200');
    expect(campo('Hipermeta de Ana').value).toBe('220');
    await clicar(botao('Salvar meta', dialogo()));
    expect(salvarMeta.mock.calls[0][0].meta.niveis).toEqual({ hiper: { alvo: 660, divisao: [{ userId: 'a', alvo: 220 }, { userId: 'b', alvo: 220 }, { userId: 'c', alvo: 220 }] } });
  });

  it('o "Copiar de outubro" leva os níveis, sem o nível que saiu da lista', async () => {
    m.niveis = TRES;
    m.porMes['2026-10'] = [{ id: 'm1', tipo: 'faturamento', alvo: 100, divisao: [{ userId: 'a', alvo: 50 }], niveis: { super: { alvo: 120, divisao: [{ userId: 'a', alvo: 60 }] }, velho: { alvo: 200, divisao: [] } } }];
    await montar();
    await clicar(botao('Configurar metas'));
    await clicar(botao('Copiar de outubro', dialogo()));
    expect(copiarMesAnterior.mock.calls[0][0].metas).toEqual([
      { id: 'm1', tipo: 'faturamento', alvo: 100, divisao: [{ userId: 'a', alvo: 50 }], niveis: { super: { alvo: 120, divisao: [{ userId: 'a', alvo: 60 }] } } },
    ]);
  });
});

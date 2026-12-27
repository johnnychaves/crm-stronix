// @vitest-environment jsdom
// src/lib/__tests__/comissoesSection.behavior.test.js
// A tela Comissões em uso (jsdom, spec 2026-11-29-comissoes): o "quando a venda
// conta", a lista com o valor e os filtros, o aviso de regras que pegam a mesma
// venda, a gaveta por venda e por meta, o aviso da meta sem divisão e a
// migração que roda uma vez. Com os níveis de meta (spec 2026-11-29-niveis-de-
// meta, seção 4): o cartão "Quem bate mais de um nível da mesma meta", o nível
// na gaveta e na lista. A gravação e a leitura são dublês; a do Firestore tem
// teste próprio (comissoesRules.test.js).
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { createElement as h, act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router';
import { ToastContext } from '../../contexts/ToastContext.jsx';
import { GeneralConfigContext } from '../../contexts/GeneralConfigContext.jsx';
import { regraLida } from '../comissoes/regras.js';

const grava = vi.hoisted(() => ({
  salvarRegra: vi.fn(async () => {}),
  excluirRegra: vi.fn(async () => {}),
  gravarConfigComissoes: vi.fn(async () => {}),
  migrarComissaoDosContratos: vi.fn(async () => 0),
}));
const leitura = vi.hoisted(() => ({ config: null, regras: null, metas: [], niveis: null, contratos: [] }));
vi.mock('../comissoes/comissoesWrites.js', () => grava);
vi.mock('../../hooks/useComissoes.js', () => ({ useComissoes: () => ({ config: leitura.config, regras: leitura.regras, erro: false }) }));
vi.mock('../../hooks/useMetasDoMes.js', () => ({ useMetasDoMes: () => ({ metas: leitura.metas, erro: false }) }));
vi.mock('../../hooks/useTitulosDoFit.js', () => ({ useTitulosDoFit: ({ active }) => (active ? [] : null) }));
vi.mock('../../hooks/useTitulosPagosDoMes.js', () => ({ useTitulosPagosDoMes: () => [] }));
vi.mock('../../hooks/useNiveisDaAcademia.js', () => ({
  useNiveisDaAcademia: () => ({ niveis: leitura.niveis || [{ id: 'meta', nome: 'Meta' }], carregado: true, erro: false }),
}));
const { ComissoesSection } = await import('../../views/settings/comissoes/ComissoesSection.jsx');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };
Element.prototype.scrollIntoView ??= function scrollIntoView() {};

const toast = { show: vi.fn(), success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn(), dismiss: vi.fn() };
const planos = [
  { id: 'p1', name: 'Clube+ Start', geraComissao: true, value: 1308 },
  { id: 'p2', name: 'Flex', geraComissao: true, value: 199 },
];
const usersList = [{ id: 'a', name: 'Ana Souza', role: 'consultant' }];
const appUser = { id: 'g1', name: 'Johnny', role: 'admin' };
const CONFIG = { quando: 'venda', canceladaDepois: 'descontar', migrado: true };
const NOVA = regraLida('n', { tipo: 'venda', nome: 'Matrícula nova', percentual: 5, tiposVenda: ['nova'] });
const START = regraLida('s', { tipo: 'venda', nome: 'Venda de Clube+ Start', fixoCentavos: 3000, contratos: ['p1'], origemPlanoId: 'p1' });
const META = regraLida('m', { tipo: 'meta', nome: 'Bateu o faturamento', metaTipo: 'faturamento', fixoCentavos: 35000 });

let root = null;
let avisos = [];
async function montar() {
  const el = document.createElement('div');
  document.body.appendChild(el);
  root = createRoot(el);
  await act(async () => {
    root.render(h(MemoryRouter, { initialEntries: ['/acad/configuracoes/comissoes'] }, h(ToastContext.Provider, { value: toast }, h(GeneralConfigContext.Provider, { value: { contratos: leitura.contratos } }, h(ComissoesSection, { db: {}, appUser, planos, usersList })))));
  });
}
const remontar = async () => { await act(async () => { root.render(h(MemoryRouter, { initialEntries: ['/acad/configuracoes/comissoes'] }, h(ToastContext.Provider, { value: toast }, h(GeneralConfigContext.Provider, { value: { contratos: leitura.contratos } }, h(ComissoesSection, { db: {}, appUser, planos, usersList }))))); }); };
beforeEach(() => {
  avisos = [];
  leitura.config = CONFIG;
  leitura.regras = [];
  leitura.metas = [];
  leitura.niveis = null;
  leitura.contratos = [];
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

const botoes = (dentro = document) => [...dentro.querySelectorAll('button')];
const botao = (texto, dentro) => botoes(dentro).find((b) => b.textContent.trim() === texto);
const clicar = async (el) => { await act(async () => { el.click(); }); };
const gaveta = () => document.querySelector('[data-slot="sheet-content"]');
const radio = (grupo, texto, dentro = document) => [...dentro.querySelectorAll(`[role="radiogroup"][aria-label="${grupo}"] [role="radio"]`)].find((r) => r.textContent.trim() === texto);
const campo = (rotulo) => {
  const label = [...gaveta().querySelectorAll('label')].find((l) => l.textContent.trim() === rotulo && l.htmlFor);
  return label ? document.getElementById(label.htmlFor) : null;
};
const digitar = async (input, texto) => {
  const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
  await act(async () => { set.call(input, texto); input.dispatchEvent(new Event('input', { bubbles: true })); });
};
const status = () => gaveta().querySelector('[role="status"]').textContent;
// As três escolhas de "Como a comissão conta" moram num diálogo, que a faixa de resumo abre.
const abrirComoConta = () => clicar(botao('Alterar'));
const faixa = () => document.querySelector('section[aria-label="Como a comissão conta"]').textContent.replace(/\s+/g, ' ');

describe('quando a venda conta', () => {
  it('grava o campo escolhido, e o "Cancelada depois do fechamento" só existe na venda', async () => {
    await montar();
    expect(faixa()).toContain('Na venda');
    expect(faixa()).toContain('Cancelada depois: desconta no mês seguinte');
    await abrirComoConta();
    expect(document.body.textContent).toContain('Cancelada depois do fechamento');
    await clicar(radio('Quando a venda conta', 'No recebimento'));
    expect(grava.gravarConfigComissoes).toHaveBeenCalledWith(expect.objectContaining({ campo: 'quando', valor: 'recebimento' }));
    await clicar(radio('Cancelada depois do fechamento', 'Manter'));
    expect(grava.gravarConfigComissoes).toHaveBeenLastCalledWith(expect.objectContaining({ campo: 'canceladaDepois', valor: 'manter' }));
    leitura.config = { ...CONFIG, quando: 'recebimento' };
    await remontar();
    expect(document.body.textContent).not.toContain('Cancelada depois do fechamento');
    expect(document.body.textContent).toContain('proporcional ao que entrou');
    expect(faixa()).toContain('No recebimento');
    expect(faixa()).not.toContain('Cancelada depois');
  });

  it('depois da troca, diz desde quando vale e o que segue pela regra de antes', async () => {
    leitura.config = { ...CONFIG, quando: 'recebimento', quandoAntes: [{ quando: 'venda', ate: '2026-11-10' }] };
    await montar();
    expect(faixa()).toContain('No recebimento desde 10/11/2026');
    // Ainda há venda "Na venda" que pode ser cancelada depois do fechamento.
    expect(faixa()).toContain('Cancelada depois: desconta no mês seguinte');
    await abrirComoConta();
    expect(document.body.textContent).toContain('Vendas até 09/11/2026: na venda');
    expect(document.body.textContent).toContain('Cancelada depois do fechamento');
  });
});

describe('lista de regras', () => {
  it('mostra o valor, os filtros e o aviso das regras que pegam a mesma venda', async () => {
    leitura.regras = [NOVA, START];
    await montar();
    const itens = [...document.querySelectorAll('li')].map((li) => li.textContent);
    expect(itens[0]).toContain('Matrícula nova');
    expect(itens[0]).toContain('5%');
    expect(itens[1]).toContain('Veio do contrato');
    expect(itens[1]).toContain('Clube+ Start');
    expect(itens[1]).toContain('R$ 30');
    // As regras vêm em grupos por tipo, com a contagem no título.
    const titulos = [...document.querySelectorAll('section[aria-label="Regras"] h3')].map((h) => h.textContent);
    expect(titulos).toEqual(['Por venda2']);
    expect(document.body.textContent).toContain('"Matrícula nova" e "Venda de Clube+ Start" pegam a mesma venda: uma matrícula nova de Clube+ Start paga R$ 30 + 5%.');
  });

  it('a regra por meta cuja meta do mês não está dividida ganha o aviso', async () => {
    leitura.regras = [META];
    leitura.metas = [{ id: 'x', tipo: 'faturamento', alvo: 100, divisao: [] }];
    await montar();
    expect(document.querySelector('li').textContent).toContain('não está dividida entre os consultores, então ninguém recebe.');
    expect(document.body.textContent).not.toContain('pegam a mesma venda');
  });
});

describe('gaveta da regra', () => {
  it('a regra por venda trava sem valor e salva com os filtros escolhidos', async () => {
    await montar();
    await clicar(botao('Nova regra'));
    await digitar(campo('Nome'), 'Renovação do Start');
    await clicar(botao('Salvar regra', gaveta()));
    expect(status()).toBe('Informe quanto a regra paga: um valor fixo, um percentual ou os dois.');
    expect(grava.salvarRegra).not.toHaveBeenCalled();
    await digitar(campo('Valor fixo (R$)'), '30');
    await digitar(campo('Do valor vendido (%)'), '2');
    await clicar(botao('Renovação', gaveta()));
    await clicar(radio('Contratos', 'Escolher contratos', gaveta()));
    await clicar(botao('Salvar regra', gaveta()));
    expect(status()).toBe('Escolha pelo menos um contrato.');
    await clicar(botao('Clube+ Start', gaveta()));
    await clicar(botao('Salvar regra', gaveta()));
    expect(grava.salvarRegra).toHaveBeenCalledTimes(1);
    const { id, regra } = grava.salvarRegra.mock.calls[0][0];
    expect(id).toMatch(/^regra-/);
    expect(regra).toEqual({
      tipo: 'venda', nome: 'Renovação do Start', fixoCentavos: 3000, percentual: 2, tiposVenda: ['renovacao'],
      contratos: ['p1'], pessoas: [], metaTipo: null, metaPlanoId: null, metaNivelId: null, rateio: null, percentualBase: null, origemPlanoId: null,
    });
    expect(gaveta()).toBeNull();
  });

  it('a regra por meta só oferece o percentual nas metas em dinheiro', async () => {
    await montar();
    await clicar(botao('Nova regra'));
    await clicar(radio('Tipo de regra', 'Por meta batida', gaveta()));
    await clicar(radio('Qual meta', 'Alunos ativos', gaveta()));
    expect(radio('Quanto paga', '% do que a pessoa fez', gaveta()).disabled).toBe(true);
    await clicar(radio('Qual meta', 'Faturamento', gaveta()));
    expect(radio('Quanto paga', '% do que a pessoa fez', gaveta()).disabled).toBe(false);
    await clicar(radio('Quanto paga', '% do que a pessoa fez', gaveta()));
    await digitar(campo('Nome'), 'Bateu o faturamento');
    await digitar(campo('Percentual (%)'), '1,5');
    await clicar(botao('Salvar regra', gaveta()));
    expect(grava.salvarRegra.mock.calls[0][0].regra).toMatchObject({ tipo: 'meta', metaTipo: 'faturamento', percentual: 1.5, fixoCentavos: null, tiposVenda: [] });
  });

  it('a regra que já existe abre com o tipo travado', async () => {
    leitura.regras = [NOVA];
    await montar();
    await clicar(botoes().find((b) => b.getAttribute('aria-label') === 'Editar Matrícula nova'));
    expect(radio('Tipo de regra', 'Por meta batida', gaveta()).disabled).toBe(true);
    expect(campo('Do valor vendido (%)').value).toBe('5');
  });
});

describe('os níveis de meta', () => {
  const NIVEIS = [{ id: 'meta', nome: 'Meta' }, { id: 'nivel-s', nome: 'Supermeta' }, { id: 'nivel-h', nome: 'Hipermeta' }];

  it('o cartão grava quem bate mais de um nível, e o exemplo muda com a escolha', async () => {
    leitura.niveis = NIVEIS;
    await montar();
    expect(faixa()).toContain('Vários níveis: só o mais alto');
    await abrirComoConta();
    expect(document.body.textContent).toContain('Quem bate mais de um nível da mesma meta');
    expect(radio('Quem bate mais de um nível da mesma meta', 'Recebe só o nível mais alto').getAttribute('aria-checked')).toBe('true');
    expect(document.body.textContent).toContain('Ela recebe R$ 300, a regra da Supermeta. A da Meta não paga, porque a Supermeta é mais alta.');
    await clicar(radio('Quem bate mais de um nível da mesma meta', 'Soma os níveis'));
    expect(grava.gravarConfigComissoes).toHaveBeenLastCalledWith(expect.objectContaining({ campo: 'niveisMeta', valor: 'soma' }));
    leitura.config = { ...CONFIG, niveisMeta: 'soma' };
    await remontar();
    expect(document.body.textContent).toContain('Ela recebe R$ 500: a Meta (R$ 200) mais a Supermeta (R$ 300).');
    expect(document.body.textContent).toContain('Duas regras do mesmo nível sempre somam.');
  });

  it('a gaveta escolhe a meta e o nível, só entre os níveis cadastrados', async () => {
    leitura.niveis = NIVEIS;
    await montar();
    await clicar(botao('Nova regra'));
    await clicar(radio('Tipo de regra', 'Por meta batida', gaveta()));
    await clicar(radio('Qual meta', 'Faturamento', gaveta()));
    expect([...gaveta().querySelectorAll('[role="radiogroup"][aria-label="Qual nível"] [role="radio"]')].map((r) => r.textContent.trim())).toEqual(['Meta', 'Supermeta', 'Hipermeta']);
    expect(radio('Qual nível', 'Meta', gaveta()).getAttribute('aria-checked')).toBe('true');
    await clicar(radio('Qual nível', 'Supermeta', gaveta()));
    expect(gaveta().textContent).toContain('Paga quem bate a própria parte na Supermeta de faturamento, em todo mês que tiver esse nível.');
    await digitar(campo('Nome'), 'Supermeta do faturamento');
    await digitar(campo('Valor (R$)'), '300');
    await clicar(botao('Salvar regra', gaveta()));
    expect(grava.salvarRegra.mock.calls[0][0].regra).toMatchObject({ tipo: 'meta', metaTipo: 'faturamento', metaNivelId: 'nivel-s', fixoCentavos: 30000 });
  });

  it('com um nível só, a gaveta não pergunta o nível e a regra fica na Meta', async () => {
    await montar();
    await clicar(botao('Nova regra'));
    await clicar(radio('Tipo de regra', 'Por meta batida', gaveta()));
    await clicar(radio('Qual meta', 'Receita', gaveta()));
    expect(gaveta().querySelector('[aria-label="Qual nível"]')).toBeNull();
    await digitar(campo('Nome'), 'Bateu a receita');
    await digitar(campo('Valor (R$)'), '100');
    await clicar(botao('Salvar regra', gaveta()));
    expect(grava.salvarRegra.mock.calls[0][0].regra).toMatchObject({ metaTipo: 'receita', metaNivelId: null });
  });

  it('a lista mostra o nível da regra e avisa quando a meta do mês não tem esse nível', async () => {
    leitura.niveis = NIVEIS;
    leitura.regras = [regraLida('sup', { tipo: 'meta', nome: 'Supermeta do faturamento', metaTipo: 'faturamento', fixoCentavos: 30000, metaNivelId: 'nivel-s' })];
    leitura.metas = [{ id: 'm1', tipo: 'faturamento', alvo: 100, divisao: [{ userId: 'a', alvo: 100 }] }];
    await montar();
    const linha = [...document.querySelectorAll('li')].find((li) => li.textContent.includes('Supermeta do faturamento'));
    expect(linha.querySelector('small').textContent).toBe('Faturamento · Supermeta · parte de cada um');
    expect(linha.textContent).toMatch(/não tem a Supermeta, então ninguém recebe\./);
  });
});

describe('o prêmio da equipe', () => {
  // O primeiro instante do mês de agora: a venda nunca fica depois de agora.
  const INICIO = () => { const x = new Date(); return new Date(x.getFullYear(), x.getMonth(), 1); };

  it('a gaveta pede a meta, o valor e como dividir, simula com o mês de hoje e grava o prêmio', async () => {
    // Neste mês: Ana vendeu R$ 300 e Bruno, R$ 100 (o Bruno fica fora da equipe do teste).
    leitura.contratos = [
      { id: 'k1', leadId: 'l1', consultantId: 'a', planId: 'p1', value: 300, status: 'ativo', createdAt: INICIO(), startsAt: INICIO(), endsAt: new Date(2099, 0, 1) },
      { id: 'k2', leadId: 'l2', consultantId: 'b', planId: 'p1', value: 100, status: 'ativo', createdAt: INICIO(), startsAt: INICIO(), endsAt: new Date(2099, 0, 1) },
    ];
    await montar();
    await clicar(botao('Nova regra'));
    await clicar(radio('Tipo de regra', 'Prêmio da equipe', gaveta()));
    expect(gaveta().textContent).toContain('Quando a academia bate a meta, um valor é dividido entre os consultores.');
    expect(gaveta().textContent).toContain('Escolha a meta para simular.');
    await clicar(radio('Qual meta', 'Faturamento', gaveta()));
    expect(gaveta().textContent).toContain('Vale o total da academia, então funciona também com a meta sem divisão.');
    expect(gaveta().textContent).toContain('Informe o valor do prêmio para simular.');
    await digitar(campo('Valor do prêmio (R$)'), '1.000');
    const simulacao = () => [...gaveta().querySelectorAll('li')].map((li) => li.textContent.replace(/\s/g, ' '));
    expect(gaveta().textContent).toMatch(/a equipe vendeu R\$\s?400,00/);
    expect(simulacao()).toEqual([expect.stringMatching(/^Ana Souza.*750,00$/), expect.stringMatching(/^Fora da equipe.*250,00$/)]);
    expect(radio('Como dividir', 'Proporcional ao que cada um fezQuem fez mais leva mais', gaveta()).getAttribute('aria-checked')).toBe('true');
    await clicar(radio('Como dividir', 'Igual entre todosTodos que fizeram levam o mesmo', gaveta()));
    expect(simulacao()).toEqual([expect.stringMatching(/500,00$/), expect.stringMatching(/500,00$/)]);
    await digitar(campo('Nome'), 'Prêmio do faturamento');
    await clicar(botao('Salvar regra', gaveta()));
    expect(grava.salvarRegra.mock.calls[0][0].regra).toMatchObject({ tipo: 'equipe', metaTipo: 'faturamento', fixoCentavos: 100000, percentual: null, rateio: 'igual', pessoas: [] });
  });

  it('sem o valor do prêmio, a gaveta não salva', async () => {
    await montar();
    await clicar(botao('Nova regra'));
    await clicar(radio('Tipo de regra', 'Prêmio da equipe', gaveta()));
    await clicar(radio('Qual meta', 'Receita', gaveta()));
    await digitar(campo('Nome'), 'Prêmio');
    await clicar(botao('Salvar regra', gaveta()));
    expect(status()).toBe('Informe o valor do prêmio, em reais.');
    expect(grava.salvarRegra).not.toHaveBeenCalled();
  });

  it('a lista mostra o prêmio com a meta, o nível e o jeito de dividir', async () => {
    leitura.niveis = [{ id: 'meta', nome: 'Meta' }, { id: 'nivel-s', nome: 'Supermeta' }];
    leitura.regras = [
      regraLida('pe', { tipo: 'equipe', nome: 'Prêmio da Supermeta', metaTipo: 'faturamento', metaNivelId: 'nivel-s', fixoCentavos: 250000, rateio: 'proporcional' }),
      regraLida('pp', { tipo: 'equipe', nome: 'Prêmio em percentual', metaTipo: 'faturamento', metaNivelId: 'nivel-s', percentual: 1.5, percentualBase: 'alvo', rateio: 'igual' }),
    ];
    leitura.metas = [{ id: 'm1', tipo: 'faturamento', alvo: 100, divisao: [], niveis: { 'nivel-s': { alvo: 120, divisao: [] } } }];
    await montar();
    const linha = [...document.querySelectorAll('li')].find((li) => li.textContent.includes('Prêmio da Supermeta'));
    expect([...document.querySelectorAll('section[aria-label="Regras"] h3')].map((h) => h.textContent)).toEqual(['Prêmio da equipe2']);
    expect(linha.querySelector('small').textContent).toBe('Faturamento · Supermeta · Proporcional ao que cada um fez');
    expect(linha.textContent).toContain('R$ 2.500');
    // O prêmio em percentual diz o percentual e o nível da base.
    const emPct = [...document.querySelectorAll('li')].find((li) => li.textContent.includes('Prêmio em percentual'));
    expect(emPct.textContent).toContain('1,5% da Supermeta');
    // A meta sem divisão vale para o prêmio: sem aviso.
    expect(linha.textContent).not.toContain('ninguém recebe');
  });
});

describe('o "Como fica" da gaveta', () => {
  const INICIO = () => { const x = new Date(); return new Date(x.getFullYear(), x.getMonth(), 1); };
  const comoFica = () => [...gaveta().querySelectorAll('section')].find((x) => x.querySelector('h3')?.textContent === 'Como fica');
  const texto = () => comoFica().textContent.replace(/\s/g, ' ');
  const linhas = () => [...comoFica().querySelectorAll('ul[aria-label="O que a regra pagaria neste mês"] li')].map((li) => li.textContent.replace(/\s/g, ' '));
  beforeEach(() => {
    // Neste mês: Ana vendeu R$ 300 e Bruno, R$ 100 (o Bruno fica fora da equipe do teste).
    leitura.contratos = [
      { id: 'k1', leadId: 'l1', consultantId: 'a', planId: 'p1', value: 300, status: 'ativo', createdAt: INICIO(), startsAt: INICIO(), endsAt: new Date(2099, 0, 1) },
      { id: 'k2', leadId: 'l2', consultantId: 'b', planId: 'p1', value: 100, status: 'ativo', createdAt: INICIO(), startsAt: INICIO(), endsAt: new Date(2099, 0, 1) },
    ];
  });

  it('na regra por venda, a frase usa um contrato do catálogo e o mês mostra o que cada um receberia', async () => {
    await montar();
    await clicar(botao('Nova regra'));
    expect(texto()).toContain('É uma simulação com o que a academia tem hoje. O valor de verdade sai no fechamento do mês.');
    expect(texto()).toContain('Informe o valor fixo ou o percentual para ver o exemplo.');
    await digitar(campo('Do valor vendido (%)'), '5');
    await digitar(campo('Valor fixo (R$)'), '30');
    expect(texto()).toContain('Uma matrícula nova do Clube+ Start, de R$ 1.308,00, paga R$ 95,40 (5% + R$ 30,00).');
    expect(texto()).toContain('Neste mês, com o que já foi feito até agora');
    // Ana: 5% de R$ 300 + R$ 30. Bruno: 5% de R$ 100 + R$ 30.
    expect(linhas()).toEqual(['Ana SouzaR$ 45,00', 'Fora da equipeR$ 35,00']);
    expect(texto()).toContain('TotalR$ 80,00');
    // Não é região viva: não repete a cada tecla.
    expect(comoFica().querySelector('[aria-live], [role="status"], [role="alert"]')).toBeNull();
  });

  it('na regra por meta com percentual, dá o exemplo de quem fez mais na divisão do mês', async () => {
    leitura.metas = [{ id: 'm1', tipo: 'faturamento', alvo: 20000, divisao: [{ userId: 'a', alvo: 20000 }] }];
    await montar();
    await clicar(botao('Nova regra'));
    await clicar(radio('Tipo de regra', 'Por meta batida', gaveta()));
    expect(texto()).toContain('Escolha a meta para ver o exemplo.');
    await clicar(radio('Qual meta', 'Faturamento', gaveta()));
    await clicar(radio('Quanto paga', '% do que a pessoa fez', gaveta()));
    await digitar(campo('Percentual (%)'), '2');
    expect(texto()).toContain('Quem bater a parte dele na Meta de faturamento recebe 2% do que fez.');
    expect(texto()).toContain('Ana Souza, com R$ 300,00, receberia R$ 6,00.');
    expect(linhas()).toEqual(['Ana SouzaR$ 6,00']);
  });

  it('na regra por meta batida, "Sobre o quê" e "Para quem vale" mudam o exemplo, a simulação e o que se grava', async () => {
    leitura.metas = [{ id: 'm1', tipo: 'faturamento', alvo: 20000, divisao: [{ userId: 'a', alvo: 20000 }, { userId: 'b', alvo: 5000 }] }];
    await montar();
    await clicar(botao('Nova regra'));
    await clicar(radio('Tipo de regra', 'Por meta batida', gaveta()));
    await clicar(radio('Qual meta', 'Faturamento', gaveta()));
    await clicar(radio('Quanto paga', '% do que a pessoa fez', gaveta()));
    await digitar(campo('Percentual (%)'), '1');
    expect(radio('Sobre o quê', 'Tudo o que a pessoa fez', gaveta()).getAttribute('aria-checked')).toBe('true');
    await clicar(radio('Sobre o quê', 'Só o que passou da meta', gaveta()));
    expect(texto()).toContain('Quem bater a parte dele na Meta de faturamento recebe 1% do que passou da meta.');
    // Ana fez R$ 300 com parte de R$ 200: 1% de R$ 100. Bruno fez R$ 100 com parte de R$ 50.
    expect(texto()).toContain('Ana Souza, com R$ 300,00 e parte de R$ 200,00, receberia R$ 1,00.');
    expect(linhas()).toEqual(['Ana SouzaR$ 1,00', 'Fora da equipeR$ 0,50']);
    await clicar(radio('Sobre o quê', 'O valor da meta', gaveta()));
    expect(texto()).toContain('Ana Souza, com parte de R$ 200,00, receberia R$ 2,00.');
    await clicar(radio('Para quem vale', 'Escolher pessoas', gaveta()));
    await clicar(botao('Ana Souza', gaveta()));
    expect(linhas()).toEqual(['Ana SouzaR$ 2,00']);
    await digitar(campo('Nome'), 'Meta individual da Ana');
    await clicar(botao('Salvar regra', gaveta()));
    expect(grava.salvarRegra.mock.calls[0][0].regra).toMatchObject({ tipo: 'meta', percentual: 1, fixoCentavos: null, percentualBase: 'alvo', pessoas: ['a'] });
  });

  it('no prêmio em percentual da meta, a gaveta pede o percentual e a base, e o "Como fica" calcula o prêmio do mês', async () => {
    leitura.metas = [{ id: 'm1', tipo: 'faturamento', alvo: 20000, divisao: [] }];
    await montar();
    await clicar(botao('Nova regra'));
    await clicar(radio('Tipo de regra', 'Prêmio da equipe', gaveta()));
    // Sem a meta, o percentual fica desligado.
    expect(radio('Valor do prêmio', 'Percentual da meta da academia', gaveta()).disabled).toBe(true);
    await clicar(radio('Qual meta', 'Faturamento', gaveta()));
    await clicar(radio('Valor do prêmio', 'Percentual da meta da academia', gaveta()));
    expect(radio('Sobre qual nível', 'Da Meta', gaveta()).getAttribute('aria-checked')).toBe('true');
    expect(radio('Sobre qual nível', 'Do próprio nível', gaveta())).toBeTruthy();
    await digitar(campo('Percentual da meta (%)'), '1,5');
    // 1,5% de R$ 200: R$ 3,00, dividido entre Ana (R$ 300) e Bruno (R$ 100).
    expect(texto()).toMatch(/1,5% da Meta de [a-zç]+ de \d{4} \(R\$ 200,00\): prêmio de R\$ 3,00\./);
    expect(linhas()).toEqual(['Ana SouzaR$ 2,25', 'Fora da equipeR$ 0,75']);
    await digitar(campo('Nome'), 'Prêmio da Meta');
    await clicar(botao('Salvar regra', gaveta()));
    expect(grava.salvarRegra.mock.calls[0][0].regra).toMatchObject({ tipo: 'equipe', fixoCentavos: null, percentual: 1.5, percentualBase: 'alvoBase' });
  });

  it('no prêmio em percentual sem a meta no mês, o "Como fica" diz quando o prêmio sai', async () => {
    await montar();
    await clicar(botao('Nova regra'));
    await clicar(radio('Tipo de regra', 'Prêmio da equipe', gaveta()));
    await clicar(radio('Qual meta', 'Faturamento', gaveta()));
    await clicar(radio('Valor do prêmio', 'Percentual da meta da academia', gaveta()));
    await digitar(campo('Percentual da meta (%)'), '2');
    expect(texto()).toMatch(/O prêmio sai quando a meta de [a-zç]+ de \d{4} for montada\./);
  });

  it('no prêmio da equipe, a simulação fica no bloco e o mês diz quando a regra não pagaria nada', async () => {
    await montar();
    await clicar(botao('Nova regra'));
    await clicar(radio('Tipo de regra', 'Prêmio da equipe', gaveta()));
    await clicar(radio('Qual meta', 'Faturamento', gaveta()));
    await digitar(campo('Valor do prêmio (R$)'), '1.000');
    expect(texto()).toContain('Simulação com o mês de hoje');
    // Sem a meta de faturamento no mês, a academia não bate o nível.
    expect(texto()).toMatch(/Até agora, esta regra não pagaria nada em [a-zç]+ de \d{4}\./);
  });
});

describe('migração da comissão por venda dos contratos', () => {
  it('roda uma vez quando a configuração chega sem a marca, e não roda com ela', async () => {
    leitura.config = { ...CONFIG, migrado: false };
    grava.migrarComissaoDosContratos.mockResolvedValueOnce(2);
    await montar();
    expect(grava.migrarComissaoDosContratos).toHaveBeenCalledTimes(1);
    expect(toast.success).toHaveBeenCalledWith('A comissão por venda de 2 contratos virou regra.');
    leitura.config = { ...CONFIG, migrado: false, quando: 'recebimento' };
    await remontar();
    expect(grava.migrarComissaoDosContratos).toHaveBeenCalledTimes(1);
  });

  it('não roda com a marca nem antes de a configuração chegar', async () => {
    leitura.config = null;
    await montar();
    leitura.config = CONFIG;
    await remontar();
    expect(grava.migrarComissaoDosContratos).not.toHaveBeenCalled();
  });
});

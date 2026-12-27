// @vitest-environment jsdom
// O fechamento do mês das Comissões em uso (jsdom, spec 2026-11-29-comissoes,
// seções 4 e 6): o desconto na tabela, o Fechar no mês que acabou (e desligado
// no mês em andamento), o mês fechado mostrando o que foi gravado, o Reabrir com
// motivo e o extrato em PDF pelo ReportPrint. As leituras e as gravações são
// dublês; a gravação de verdade tem teste próprio
// (comissoesFechamentoRules.test.js).
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { createElement as h, act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router';
import { ToastContext } from '../../contexts/ToastContext.jsx';
import { GeneralConfigContext } from '../../contexts/GeneralConfigContext.jsx';
import { regraLida } from '../comissoes/regras.js';

const AGORA = new Date(2026, 11, 2, 10);
const m = vi.hoisted(() => ({ fechamento: null, pessoas: [], anteriores: [], contas: [], erroDasContas: false, erroMetas: false, erroNiveis: false, erroDoMes: false, metas: [] }));
const grava = vi.hoisted(() => ({ fecharMes: vi.fn(async () => {}), reabrirMes: vi.fn(async () => ({ canceladas: 0 })), lancarContasDoMes: vi.fn(async () => ({ criar: [{}] })) }));
vi.mock('../comissoes/fechamentoWrites.js', () => grava);
vi.mock('../comissoes/comissoesWrites.js', () => ({
  salvarRegra: vi.fn(), excluirRegra: vi.fn(), gravarConfigComissoes: vi.fn(async () => {}), migrarComissaoDosContratos: vi.fn(async () => 0),
}));
vi.mock('../../hooks/useComissoes.js', () => ({
  useComissoes: () => ({
    config: { quando: 'venda', canceladaDepois: 'descontar', migrado: true },
    regras: [regraLida('toda', { tipo: 'venda', nome: 'Toda venda', percentual: 5 })],
    erro: false,
  }),
}));
vi.mock('../../hooks/useNiveisDaAcademia.js', () => ({ useNiveisDaAcademia: () => ({ niveis: [{ id: 'meta', nome: 'Meta' }], carregado: true, erro: m.erroNiveis }) }));
vi.mock('../../hooks/useMetasDoMes.js', () => ({ useMetasDoMes: () => ({ metas: m.metas, erro: m.erroMetas }) }));
vi.mock('../../hooks/useTitulosDoFit.js', () => ({ useTitulosDoFit: ({ active }) => (active ? [] : null) }));
vi.mock('../../hooks/useTitulosPagosDoMes.js', () => ({ useTitulosPagosDoMes: () => [] }));
vi.mock('../../hooks/useTitulosEstornadosDoMes.js', () => ({ useTitulosEstornadosDoMes: () => [] }));
vi.mock('../../hooks/useMinuteClock.js', () => ({ useMinuteClock: () => AGORA }));
vi.mock('../../hooks/useFechamentoDoMes.js', () => ({ useFechamentoDoMes: () => ({ fechamento: m.fechamento, pessoas: m.pessoas, carregado: !m.erroDoMes, erro: m.erroDoMes }) }));
vi.mock('../../hooks/useContasPagar.js', () => ({ useContasDaComissao: ({ active }) => ({ contas: active && !m.erroDasContas ? m.contas : null, erro: m.erroDasContas }) }));
vi.mock('../../hooks/usePessoasFechadas.js', () => ({ usePessoasFechadas: ({ meses }) => (meses.length ? m.anteriores : []) }));
const { ComissoesSection } = await import('../../views/settings/comissoes/ComissoesSection.jsx');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };

const D = (mes, d) => new Date(2026, mes - 1, d, 10);
// Ana vende R$ 1.200 em novembro, e a venda de outubro (congelada em R$ 60) é
// cancelada em novembro.
const contratos = [
  { id: 'k1', leadId: 'l1', leadName: 'Lucas', consultantId: 'ana', planId: 'p1', value: 1200, status: 'ativo', createdAt: D(11, 3), startsAt: D(11, 3), endsAt: D(12, 3) },
  { id: 'kc', leadId: 'lc', leadName: 'Rafael', consultantId: 'ana', planId: 'p1', value: 1200, status: 'cancelado', cancelledAt: D(11, 10), createdAt: D(10, 15), startsAt: D(10, 15), endsAt: D(12, 15) },
];
const usersList = [{ id: 'ana', name: 'Ana Souza', role: 'consultant', authUid: 'uid-ana' }, { id: 'bruno', name: 'Bruno Lima', role: 'consultant' }];
const OUTUBRO = [{ mes: '2026-10', userId: 'ana', status: 'fechado', vendas: [{ chave: 'contrato:kc', valor: 6000 }] }];
const toast = { show: vi.fn(), success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn(), dismiss: vi.fn() };

let root = null;
async function montar(url, { contratos: lista = contratos, ...props } = {}) {
  const el = document.createElement('div');
  document.body.appendChild(el);
  root = createRoot(el);
  await act(async () => {
    root.render(h(MemoryRouter, { initialEntries: [url] }, h(GeneralConfigContext.Provider, { value: { contratos: lista, planos: [] } },
      h(ToastContext.Provider, { value: toast }, h(ComissoesSection, { db: {}, appUser: { id: 'g1', name: 'Johnny', role: 'admin', tenantId: 'acad' }, planos: [], usersList, academy: 'STRONIX', ...props })))));
  });
}
beforeEach(() => {
  Object.assign(m, { fechamento: null, pessoas: [], anteriores: OUTUBRO, contas: [], erroDasContas: false, erroMetas: false, erroNiveis: false, erroDoMes: false, metas: [] });
  window.print = vi.fn();
});
afterEach(async () => {
  await act(async () => { root?.unmount(); });
  document.body.innerHTML = '';
  root = null;
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

const linhas = () => [...document.querySelectorAll('tbody tr, tfoot tr')].map((tr) => [...tr.children].map((c) => c.textContent.trim()));
const botao = (texto) => [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === texto || b.getAttribute('aria-label') === texto);
const janela = () => document.querySelector('[role="dialog"]');
const naJanela = (texto) => [...janela().querySelectorAll('button')].find((b) => b.textContent.trim() === texto || b.getAttribute('aria-label') === texto);
const clicar = async (el) => { await act(async () => { el.click(); }); };
const digitar = async (input, texto) => {
  const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
  await act(async () => { set.call(input, texto); input.dispatchEvent(new Event('input', { bubbles: true })); });
};

describe('o mês aberto', () => {
  it('mostra o desconto da venda cancelada depois do fechamento de outubro, e fecha o mês que acabou', async () => {
    await montar('/acad/configuracoes/comissoes?aba=mes&mes=2026-11');
    expect(document.body.textContent).toContain('Aberto');
    // 5% de R$ 1.200 = R$ 60, menos os R$ 60 congelados de outubro.
    expect(linhas()[0]).toEqual(['Ana Souza', '1', 'R$ 60,00', '—', '−R$ 60,00', 'R$ 0,00']);
    await clicar(botao('Fechar novembro'));
    expect(grava.fecharMes).not.toHaveBeenCalled();
    // Ninguém tem comissão a receber, então não há conta para lançar.
    expect(janela().textContent).toContain('Não há comissão nova para lançar em Contas a pagar.');
    await clicar(naJanela('Fechar novembro'));
    expect(grava.fecharMes).toHaveBeenCalledTimes(1);
    const arg = grava.fecharMes.mock.calls[0][0];
    expect(arg.mes).toBe('2026-11');
    expect(arg.contas).toBeNull();
    expect(arg.resultado.pessoas[0]).toMatchObject({ userId: 'ana', porVenda: 6000, descontoTotal: 6000, total: 0 });
    expect(arg.regras.map((r) => r.id)).toEqual(['toda']);
    expect(arg.config).toMatchObject({ quando: 'venda', canceladaDepois: 'descontar' });
    expect(arg.vendedores.map((u) => u.id)).toEqual(['ana', 'bruno']);
    expect(toast.success).toHaveBeenCalledWith('Novembro fechado.');
  });

  it('o mês em andamento não fecha', async () => {
    await montar('/acad/configuracoes/comissoes?aba=mes');
    expect(botao('Fechar dezembro').disabled).toBe(true);
    expect(document.body.textContent).toContain('O mês fecha depois que acabar.');
  });
});

describe('o mês fechado', () => {
  beforeEach(() => {
    m.fechamento = { status: 'fechado', fechadoPorNome: 'Johnny', fechadoEm: new Date(2026, 11, 1, 9), reaberturas: [] };
    m.pessoas = [{
      userId: 'ana', nome: 'Ana Souza', status: 'fechado',
      vendas: [{ chave: 'contrato:k1', cliente: 'Lucas', plano: 'Clube+ Start', tipoVenda: 'nova', regras: [{ id: 'toda', nome: 'Toda venda', valor: 9999 }], valor: 9999 }],
      metas: [{ chave: 'meta:rs:ana', nome: 'Bateu a Supermeta', metaTipo: 'faturamento', metaNome: 'Faturamento', nivelId: 'nivel-s', nivelNome: 'Supermeta', valor: 30000 }],
      premios: [{ chave: 'premio:pe:ana', nome: 'Prêmio do faturamento', metaTipo: 'faturamento', metaNome: 'Faturamento', nivelId: 'meta', nivelNome: 'Meta', premio: 100000, feito: 120000, feitoEquipe: 300000, valor: 40000 }],
      porPremio: 40000,
      descontos: [{ chave: 'desconto:kc', cliente: 'Rafael', mesDaVenda: '2026-10', valor: 6000 }],
      porVenda: 9999, porMeta: 30000, descontoTotal: 6000, total: 73999,
    }];
  });

  it('mostra o que foi gravado, e não a conta de hoje', async () => {
    await montar('/acad/configuracoes/comissoes?aba=mes&mes=2026-11');
    expect(document.body.textContent).toContain('Fechado em 01/12/2026 por Johnny');
    // O mês fechado que teve prêmio mostra a coluna do prêmio.
    expect(linhas()[0]).toEqual(['Ana Souza', '1', 'R$ 99,99', 'R$ 300,00', 'R$ 400,00', '−R$ 60,00', 'R$ 739,99', 'Extrato em PDF']);
    expect(botao('Fechar novembro')).toBeUndefined();
  });

  it('reabre com o motivo', async () => {
    await montar('/acad/configuracoes/comissoes?aba=mes&mes=2026-11');
    await clicar(botao('Reabrir novembro'));
    const dialogo = document.querySelector('[role="dialog"]');
    const enviar = [...dialogo.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Reabrir');
    expect(enviar.disabled).toBe(true);
    await digitar(dialogo.querySelector('input'), 'Venda lançada no mês errado');
    await clicar(enviar);
    expect(grava.reabrirMes).toHaveBeenCalledWith(expect.objectContaining({ mes: '2026-11', motivo: 'Venda lançada no mês errado' }));
    expect(toast.success).toHaveBeenCalledWith('Mês reaberto.');
  });

  it('o extrato em PDF sai das linhas congeladas, pela folha dos Relatórios', async () => {
    await montar('/acad/configuracoes/comissoes?aba=mes&mes=2026-11');
    await clicar(botao('Extrato em PDF de Ana Souza'));
    expect(window.print).toHaveBeenCalled();
    const folha = document.querySelector('[data-relatorio-impresso]');
    expect(folha.textContent).toContain('Extrato de comissão');
    expect(folha.textContent).toContain('Ana Souza, novembro de 2026.');
    expect(folha.textContent).toContain('STRONIX');
    expect(folha.textContent).toContain('Prêmio da equipe');
    const nomes = [...folha.querySelectorAll('tbody tr')].map((tr) => [...tr.children].map((c) => c.textContent));
    // A linha por meta diz a meta e o nível congelados; o prêmio vem primeiro.
    expect(nomes).toEqual([
      ['Prêmio do faturamento', 'Prêmio da equipe · Faturamento · Meta', '40% do que a equipe vendeu', 'R$ 400,00'],
      ['Bateu a Supermeta', 'Faturamento · Supermeta', 'Bateu a Supermeta', 'R$ 300,00'],
      ['Lucas', 'Matrícula nova · Clube+ Start', 'Toda venda', 'R$ 99,99'],
      ['Rafael', 'Cancelada, vendida em outubro de 2026', 'Desconto', '−R$ 60,00'],
    ]);
    await act(async () => { window.dispatchEvent(new Event('afterprint')); });
    expect(document.querySelector('[data-relatorio-impresso]')).toBeNull();
  });
});

describe('a comissão em Contas a pagar', () => {
  const FECHAR = '/acad/configuracoes/comissoes?aba=mes&mes=2026-11';
  const conta = (o) => ({ id: 'com-2026-11-ana-0', origem: 'comissao', competencia: '2026-11', status: 'aberto', valorCentavos: 6000, vencimento: '2026-12-05', ...o });
  const fechado = () => {
    m.fechamento = { status: 'fechado', fechadoPorNome: 'Johnny', fechadoEm: new Date(2026, 11, 1, 9), reaberturas: [] };
    m.pessoas = [{ userId: 'ana', nome: 'Ana Souza', status: 'fechado', vendas: [], metas: [], premios: [], descontos: [], porVenda: 6000, porMeta: 0, porPremio: 0, descontoTotal: 0, total: 6000 }];
  };

  it('fechar já vem com as contas ligadas, no dia 5, e o que foi lançado aparece no aviso', async () => {
    m.anteriores = [];
    grava.fecharMes.mockResolvedValueOnce({ criar: [{}], aMais: [], totalCentavos: 6000 });
    await montar(FECHAR);
    await clicar(botao('Fechar novembro'));
    expect(janela().textContent).toContain('1 conta, R$ 60,00.');
    expect(janela().querySelector('input[type="date"]').value).toBe('2026-12-05');
    await digitar(janela().querySelector('input[type="date"]'), '2026-12-10');
    await clicar(naJanela('Fechar novembro'));
    expect(grava.fecharMes.mock.calls[0][0].contas).toEqual({ vencimento: '2026-12-10' });
    expect(toast.success).toHaveBeenCalledWith('Novembro fechado. 1 conta lançada em Contas a pagar.');
    expect(janela()).toBeNull();
  });

  it('com a chave desligada, ou sem conseguir ler as contas, o mês fecha sem lançar', async () => {
    m.anteriores = [];
    await montar(FECHAR);
    await clicar(botao('Fechar novembro'));
    await clicar(naJanela('Lançar em Contas a pagar'));
    await clicar(naJanela('Fechar novembro'));
    expect(grava.fecharMes.mock.calls[0][0].contas).toBeNull();
    await act(async () => { root.unmount(); });
    m.erroDasContas = true;
    await montar(FECHAR);
    await clicar(botao('Fechar novembro'));
    expect(janela().textContent).toContain('Não deu para ler o Contas a pagar.');
    await clicar(naJanela('Fechar novembro'));
    expect(grava.fecharMes.mock.calls[1][0].contas).toBeNull();
  });

  it('a falha ao fechar mantém a janela', async () => {
    grava.fecharMes.mockRejectedValueOnce(new Error('rede'));
    vi.spyOn(console, 'error').mockImplementation(() => {});
    await montar(FECHAR);
    await clicar(botao('Fechar novembro'));
    await clicar(naJanela('Fechar novembro'));
    expect(toast.error).toHaveBeenCalledWith('Não foi possível fechar o mês.');
    expect(janela()).toBeTruthy();
  });

  it('o mês fechado diz o que foi lançado, leva ao Contas a pagar, e o Reabrir avisa das contas', async () => {
    fechado();
    m.contas = [conta()];
    await montar(FECHAR);
    expect(document.body.textContent).toContain('1 conta em Contas a pagar, R$ 60,00: 1 em aberto.');
    const link = [...document.querySelectorAll('a')].find((a) => a.textContent.includes('Ver contas'));
    expect(link.getAttribute('href')).toBe('/acad/financeiro/contas-a-pagar?mes=2026-12&cat=pessoal');
    await clicar(botao('Reabrir novembro'));
    expect(janela().textContent).toContain('1 conta a pagar em aberto deste mês é cancelada junto. Ao fechar de novo, só entra o que faltar.');
    grava.reabrirMes.mockResolvedValueOnce({ canceladas: 1 });
    await digitar(janela().querySelector('input'), 'Venda errada');
    await clicar(naJanela('Reabrir'));
    expect(grava.reabrirMes).toHaveBeenCalledWith(expect.objectContaining({ cancelarContas: true }));
    expect(toast.success).toHaveBeenCalledWith('Mês reaberto. 1 conta a pagar cancelada.');
  });

  it('o mês que fechou sem as contas oferece lançar', async () => {
    fechado();
    await montar(FECHAR);
    expect(document.body.textContent).toContain('A comissão deste mês ainda não está em Contas a pagar: 1 conta, R$ 60,00.');
    await clicar(botao('Lançar em Contas a pagar'));
    await clicar(naJanela('Lançar'));
    expect(grava.lancarContasDoMes).toHaveBeenCalledWith(expect.objectContaining({ mes: '2026-11', vencimento: '2026-12-05' }));
    expect(toast.success).toHaveBeenCalledWith('1 conta lançada em Contas a pagar.');
  });
});

// Bugs do code review de 26/12/2026: o fechamento congela a conta, e estas
// leituras que faltavam (ou falhavam) davam uma conta menor, com o botão ligado.
describe('a conta que não leu tudo não fecha', () => {
  const URL_DO_MES = '/acad/configuracoes/comissoes?aba=mes&mes=2026-11';
  const NAO_LEU = 'Não deu para ler tudo o que entra nesta conta. Recarregue a página.';

  it('espera os contratos, e avisa quando a leitura deles falhou', async () => {
    await montar(URL_DO_MES, { contratosEstado: 'carregando', contratos: [] });
    expect(document.body.textContent).toContain('Fazendo a conta do mês…');
    expect(botao('Fechar novembro').disabled).toBe(true);
    await act(async () => { root.unmount(); });
    await montar(URL_DO_MES, { contratosEstado: 'erro', contratos: [] });
    expect(document.body.textContent).toContain(NAO_LEU);
    expect(botao('Fechar novembro').disabled).toBe(true);
  });

  it.each([['as metas', { erroMetas: true }], ['os níveis', { erroNiveis: true }], ['os descontos', { anteriores: undefined }], ['o fechamento', { erroDoMes: true }]])('avisa quando não leu %s', async (_, estado) => {
    Object.assign(m, estado);
    await montar(URL_DO_MES);
    expect(document.body.textContent).toContain(NAO_LEU);
    expect(botao('Fechar novembro').disabled).toBe(true);
  });

  it('quem só lê as próprias parcelas não fecha a conta que precisa de todas', async () => {
    m.metas = [{ id: 'm1', tipo: 'receita', alvo: 100000, divisao: [] }];
    const perfil = { id: 'c1', name: 'Rui', role: 'consultant', tenantId: 'acad', authUid: 'uid-rui', acesso: { alcance: { financeiro: 'meu' }, permissoes: {} } };
    await montar(URL_DO_MES, { appUser: perfil });
    expect(document.body.textContent).toContain('esta conta não está completa');
    expect(botao('Fechar novembro').disabled).toBe(true);
  });
});

describe('quem saiu da equipe', () => {
  it('aparece com o nome do contrato, e o fechamento leva o nome e o login', async () => {
    const doZeca = contratos.map((c) => ({ ...c, consultantId: 'zeca', consultantName: 'Zeca Dias', consultantAuthUid: 'uid-zeca' }));
    await montar('/acad/configuracoes/comissoes?aba=mes&mes=2026-11', { contratos: doZeca });
    expect(linhas().some((l) => l[0] === 'Zeca Dias')).toBe(true);
    await clicar(botao('Fechar novembro'));
    await clicar(naJanela('Fechar novembro'));
    expect(grava.fecharMes.mock.calls[0][0].usersList).toContainEqual({ id: 'zeca', name: 'Zeca Dias', authUid: 'uid-zeca' });
  });
});

// @vitest-environment jsdom
// O menu Financeiro em grupo (Johnny, 25/12/2026: "o financeiro vai ser um
// menu, onde clicando vai ter um slide para baixo"): que submenu cada aba do
// endereço tem, o que aparece em cada academia e o número de cada item.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createElement as h, act } from 'react';
import { createRoot } from 'react-dom/client';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const s = vi.hoisted(() => ({ notas: null, contas: null }));
vi.mock('../../hooks/useNotas.js', () => ({ useNotasPendentes: vi.fn(() => ({ notas: s.notas, erro: false })) }));
vi.mock('../../hooks/useContasPagar.js', () => ({
  useContasAbertas: vi.fn(() => ({ contas: s.contas, erro: false })),
  useCategoriasDoPagar: () => ({ categorias: [], pronta: true, erro: false }),
}));

const { useContasAbertas } = await import('../../hooks/useContasPagar.js');
const { useNotasPendentes } = await import('../../hooks/useNotas.js');
const { useMenuFinanceiro } = await import('../../hooks/useMenuFinanceiro.js');
const { SECOES_DO_FINANCEIRO, abaDoFinanceiro, itensEmAtraso, ligadosDoFinanceiro, secaoDaAba, secoesDoFinanceiro } = await import('../financeiro/menuFinanceiro.js');
const { itensDaFila } = await import('../financeiro/cobranca.js');
const { parcelasVencidas } = await import('../inicio/avisosNovos.js');
const { FINANCEIRO_SUBS, SCREENS, hrefFor, parseAppPath } = await import('../routes.js');

const TUDO = { pagar: true, pay: true, conta: true, fit: true, notas: true };

describe('as seções do Financeiro', () => {
  it('toda aba do endereço tem um submenu só, e o clique no submenu abre uma aba dele', () => {
    const abas = SECOES_DO_FINANCEIRO.flatMap((x) => x.abas);
    expect([...abas].sort()).toEqual(Object.keys(FINANCEIRO_SUBS).sort());
    expect(new Set(abas).size).toBe(abas.length);
    for (const x of SECOES_DO_FINANCEIRO) {
      expect(x.abas, x.id).toContain(x.sub ?? SCREENS.financeiro.subPadrao);
      if (x.daConta) expect(x.daConta, x.id).toContain(x.subDaConta);
      for (const a of x.daConta || []) expect(x.abas, x.id).toContain(a);
    }
  });

  it('os endereços de antes abrem no submenu certo', () => {
    const abre = (caminho, ligados = TUDO) => secaoDaAba(abaDoFinanceiro(parseAppPath(caminho).sub, ligados), ligados).label;
    expect(abre('/acad/financeiro')).toBe('Contas a receber');
    expect(abre('/acad/financeiro/a-receber')).toBe('Contas a receber');
    expect(abre('/acad/financeiro/caixa')).toBe('Caixa do dia');
    expect(abre('/acad/financeiro/vendas')).toBe('Vendas');
    expect(abre('/acad/financeiro/links')).toBe('STRONIX Pay');
    expect(abre('/acad/financeiro/recorrentes')).toBe('STRONIX Pay');
    // O Fit mora no Pay (Johnny, 25/12/2026); a academia sem o Pay o tem no menu.
    expect(abre('/acad/financeiro/stronix-fit')).toBe('STRONIX Pay');
    expect(abre('/acad/financeiro/stronix-fit', { fit: true })).toBe('STRONIX Fit');
    expect(abre('/acad/financeiro/notas-fiscais')).toBe('Notas fiscais');
  });

  it('sem o Pay, o Fit e a nota fiscal, os submenus somem e o endereço deles cai na Cobrar', () => {
    expect(secoesDoFinanceiro().map((x) => x.id)).toEqual(['receber', 'caixa', 'vendas']);
    for (const aba of ['links', 'recorrentes', 'fit', 'notas', 'xyz', null]) expect(abaDoFinanceiro(aba), String(aba)).toBe('cobrar');
    expect(abaDoFinanceiro('links', TUDO)).toBe('links');
    for (const aba of ['pay', 'pagamentos', 'repasses']) expect(abaDoFinanceiro(aba), aba).toBe('cobrar');
  });

  it('a conta do STRONIX Pay é só do gestor: para os outros, o endereço dela abre os Links', () => {
    expect(ligadosDoFinanceiro(GESTOR, null)).toEqual({ pagar: true, pay: true, conta: true, fit: false, notas: false });
    expect(ligadosDoFinanceiro(CONSULTOR, null)).toMatchObject({ pay: true, conta: false });
    expect(ligadosDoFinanceiro({ ...GESTOR, tenantPay: null }, null)).toMatchObject({ pay: false, conta: false });
    for (const aba of ['pay', 'pagamentos', 'repasses']) {
      expect(abaDoFinanceiro(aba, { pay: true, conta: false }), aba).toBe('links');
      expect(abaDoFinanceiro(aba, TUDO), aba).toBe(aba);
    }
  });
});

const HOJE = '2026-12-25';
const GESTOR = { id: 'g', role: 'admin', tenantId: 'acad', tenantModules: ['faltosos'], tenantPay: { ligado: true } };
const CONSULTOR = { id: 'c', role: 'consultant', authUid: 'uc', tenantId: 'acad', tenantModules: ['faltosos'], tenantPay: { ligado: true } };
const CONTRATOS = [
  { id: 'k1', leadId: 'l1', leadName: 'Carla', consultantId: 'c', status: 'ativo', recorrenciaRegra: { renova: true } },
  { id: 'k2', leadId: 'l2', leadName: 'Diego', consultantId: 'x', status: 'ativo' },
];
const titulo = (id, leadId, contratoId, vencimento) => ({ id, leadId, contratoId, vencimento, valorCentavos: 1000, status: 'aberto' });
// Duas do mesmo contrato, uma avulsa da mesma pessoa e uma de outra pessoa.
const TITULOS = [titulo('t1', 'l1', 'k1', '2026-11-01'), titulo('t2', 'l1', 'k1', '2026-12-01'), titulo('t3', 'l1', null, '2026-12-02'), titulo('t4', 'l2', 'k2', '2026-12-03')];
const vencidas = (appUser) => parcelasVencidas({ titulos: TITULOS, contratos: CONTRATOS, appUser, hoje: HOJE });

let root = null;
let itens = null;
function Menu(props) { itens = useMenuFinanceiro(props); return null; }
async function montar(props) {
  root = createRoot(document.createElement('div'));
  await act(async () => { root.render(h(Menu, { db: {}, appUser: GESTOR, abre: true, contratos: CONTRATOS, parcelas: vencidas(props?.appUser || GESTOR), notaFiscal: null, hoje: HOJE, ...props })); });
}
afterEach(async () => { await act(async () => { root?.unmount(); }); root = null; itens = null; s.notas = null; s.contas = null; vi.clearAllMocks(); });
const numeros = () => Object.fromEntries(itens.map((i) => [i.id, i.badge]));

describe('useMenuFinanceiro', () => {
  it('o número de Contas a receber é o da fila da Cobrar: um por cliente e contrato', async () => {
    await montar();
    expect(itens.map((i) => i.label)).toEqual(['Contas a receber', 'Contas a pagar', 'Caixa do dia', 'Vendas', 'STRONIX Pay']);
    const fila = itensDaFila(TITULOS, { hoje: HOJE, contratosById: new Map(CONTRATOS.map((c) => [c.id, c])) });
    expect(numeros().receber).toBe(fila.length);
    expect(itensEmAtraso(vencidas(GESTOR))).toBe(3);
    expect(itens.map((i) => hrefFor('acad', 'financeiro', { sub: i.sub }))).toEqual(['/acad/financeiro', '/acad/financeiro/contas-a-pagar', '/acad/financeiro/caixa', '/acad/financeiro/vendas', '/acad/financeiro/stronix-pay']);
  });

  it('o STRONIX Pay conta quem pede atenção no recorrente', async () => {
    await montar();
    expect(itens.find((i) => i.id === 'pay')).toMatchObject({ badge: 1, badgeTexto: 'pede atenção' });
  });

  it('o consultor que vê a academia toda não ganha um número diferente do da tela', async () => {
    await montar({ appUser: CONSULTOR });
    expect(vencidas(CONSULTOR).length).toBeGreaterThan(0);
    expect(numeros().receber).toBe(0);
    expect(itens.find((i) => i.id === 'pay').sub).toBe('links');
  });

  it('o STRONIX Fit é só do gestor, e só com o Coach ligado', async () => {
    const semPay = { tenantPay: null };
    for (const [appUser, noMenu, aceso] of [
      // Com o Pay, é uma aba dele, e o menu não ganha outro item.
      [{ ...GESTOR, tenantCoach: true }, false, 'pay'], [GESTOR, false, 'receber'], [{ ...CONSULTOR, tenantCoach: true }, false, 'receber'],
      [{ ...GESTOR, ...semPay, tenantCoach: true }, true, 'fit'], [{ ...CONSULTOR, ...semPay, tenantCoach: true }, false, 'receber'],
    ]) {
      await montar({ appUser, naTela: true, aba: 'fit' });
      expect(itens.some((i) => i.id === 'fit'), appUser.role).toBe(noMenu);
      expect(itens.find((i) => i.ativo).id).toBe(aceso);
      await act(async () => { root.unmount(); });
    }
  });

  it('acende só o submenu da aba aberta, e nenhum fora do Financeiro', async () => {
    const acesos = () => itens.filter((i) => i.ativo).map((i) => i.id);
    for (const [props, esperado] of [
      [{ naTela: true, aba: null }, ['receber']], [{ naTela: true, aba: 'a-receber' }, ['receber']],
      [{ naTela: true, aba: 'recorrentes' }, ['pay']], [{ naTela: true, aba: 'notas' }, ['receber']], [{ naTela: false, aba: 'vendas' }, []],
    ]) {
      await montar(props);
      expect(acesos(), JSON.stringify(props)).toEqual(esperado);
      await act(async () => { root.unmount(); });
    }
  });

  it('Contas a pagar é de quem vê as contas, e o número junta as atrasadas e as de hoje', async () => {
    const conta = (id, vencimento) => ({ id, vencimento, status: 'aberto', valorCentavos: 1000 });
    s.contas = [conta('a', '2026-12-20'), conta('b', HOJE), conta('c', '2026-12-26')];
    await montar();
    expect(numeros().pagar).toBe(2);
    expect(useContasAbertas.mock.lastCall[0].active).toBe(true);
    await act(async () => { root.unmount(); });
    // O consultor de fábrica não vê, e o endereço cai na Cobrar.
    await montar({ appUser: CONSULTOR, naTela: true, aba: 'pagar' });
    expect(itens.some((i) => i.id === 'pagar')).toBe(false);
    expect(itens.find((i) => i.ativo).id).toBe('receber');
    expect(useContasAbertas.mock.lastCall[0].active).toBe(false);
  });

  it('sem a tela Financeiro, nada aparece e nada é lido', async () => {
    await montar({ abre: false, notaFiscal: { desde: '2026-12-01' } });
    expect(itens).toEqual([]);
    expect(useNotasPendentes.mock.calls.some(([p]) => p.active)).toBe(false);
  });

  it('as notas só são lidas com a emissão ligada alguma vez, e dão o número do submenu', async () => {
    await montar();
    expect(useNotasPendentes.mock.lastCall[0].active).toBe(false);
    await act(async () => { root.unmount(); });
    s.notas = [{ id: 'n1', status: 'erro', emitirEm: '2026-12-20', erro: { tipo: 'cadastro' } }];
    await montar({ notaFiscal: { ligada: true, desde: '2026-12-01' } });
    expect(useNotasPendentes.mock.lastCall[0].active).toBe(true);
    expect(numeros().notas).toBe(1);
  });
});

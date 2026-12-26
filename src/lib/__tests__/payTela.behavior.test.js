// @vitest-environment jsdom
// A tela do STRONIX Pay montada (Johnny, 25/12/2026): o Resumo, os Pagamentos e
// os Repasses do gestor, os Recorrentes mês a mês e o que o consultor vê. A
// leitura do Firestore e o pedido ao servidor são dublês.
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { createElement as h, act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };

const s = vi.hoisted(() => ({ responder: null, doCartao: [], links: [], baixado: null }));
vi.mock('../pay/chamarPay.js', () => ({ chamarPay: vi.fn((acao, corpo) => s.responder(acao, corpo)), cancelarLinksDasParcelas: vi.fn() }));
vi.mock('../../hooks/useContasPagar.js', () => ({
  useContasPagasNoDia: vi.fn(() => ({ contas: [], erro: false })), useCategoriasDoPagar: () => ({ categorias: [], pronta: true, erro: false }),
}));
vi.mock('../../hooks/useTitulosFinanceiro.js', () => {
  const nada = () => ({ titulos: [], erro: false });
  return {
    useTitulosVencidos: vi.fn(nada), useTitulosAbertosEntre: vi.fn(nada), useTitulosPagosNoDia: vi.fn(nada), useTotaisAReceber: vi.fn(() => null), useTitulosCriadosEntre: vi.fn(nada),
    useTitulosComLink: vi.fn(() => ({ titulos: s.links, erro: false })), useTitulosDosContratos: vi.fn(() => ({ titulos: s.doCartao, erro: false })),
  };
});
vi.mock('../../hooks/useLeadsPorId.js', () => ({ useLeadsPorId: vi.fn(() => new Map([['l2', { id: 'l2', name: 'Diego Ramos' }]])) }));
vi.mock('../../hooks/useMinuteClock.js', () => ({ useMinuteClock: () => new Date(Date.UTC(2027, 0, 20, 15, 0)), useFrozenWhileIdle: (n) => n }));
vi.mock('../csvExport.js', async (orig) => ({ ...(await orig()), downloadCsv: (nome, csv) => { s.baixado = { nome, csv }; } }));
vi.mock('../../modals/CartaoDoAlunoModal.jsx', () => ({ CartaoDoAlunoModal: () => null }));

const { chamarPay } = await import('../pay/chamarPay.js');
const hooks = await import('../../hooks/useTitulosFinanceiro.js');
const { useLeadsPorId } = await import('../../hooks/useLeadsPorId.js');
const { ToastContext } = await import('../../contexts/ToastContext.jsx');
const { LeadProfileContext } = await import('../../contexts/LeadProfileContext.jsx');
const { GeneralConfigContext } = await import('../../contexts/GeneralConfigContext.jsx');
const { FinanceiroView } = await import('../../views/financeiro/FinanceiroView.jsx');

const toast = { show: vi.fn(), success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn(), dismiss: vi.fn() };
const GESTOR = { id: 'g', name: 'Johnny', role: 'admin', tenantId: 'acad', tenantModules: ['faltosos'], tenantPay: { ligado: true } };
const CONSULTOR = { ...GESTOR, id: 'c', role: 'consultant', authUid: 'uc' };
const rec = (extra = {}) => ({ status: 'ativa', cartaoId: 'c', cartao: { bandeira: 'Visa', final: '4417', venceEm: '2029-09' }, ...extra });
const CONTRATOS = [
  { id: 'k1', leadId: 'l1', leadName: 'Carla Menezes', planName: 'Clube', status: 'ativo', consultantId: 'c', recorrenciaRegra: { renova: true }, recorrencia: rec(), endsAt: new Date('2027-04-10T12:00:00Z') },
  { id: 'k3', leadId: 'l3', leadName: 'Paula Teixeira', planName: 'Clube', status: 'ativo', consultantId: 'x', recorrenciaRegra: { renova: true }, recorrencia: { status: 'aguardando' } },
];
const pag = (extra) => ({ id: 'ch_1', tipo: 'pagamento', dia: '2027-01-18', hora: '09:11', via: 'recorrente', forma: 'Cartão', descricao: '', valorCentavos: 14900, taxaCentavos: 634, liquidoCentavos: 14266, libera: '2027-02-17', aCaminho: true, recusado: false, motivo: null, devolvidoCentavos: 0, contestado: false, tituloId: 't1', leadId: 'l1', contratoId: 'k1', rotulo: '1 de 3', ...extra });
const pix = pag({ id: 'py_2', dia: '2027-01-15', via: 'link', forma: 'Pix', valorCentavos: 9000, taxaCentavos: 107, liquidoCentavos: 8893, libera: '2027-01-19', aCaminho: false, leadId: 'l2', contratoId: null, rotulo: 'Avaliação física' });
const recusa = pag({ id: 'ch_3', dia: '2027-01-10', recusado: true, motivo: 'insufficient_funds', liquidoCentavos: 0, taxaCentavos: 0, libera: null, aCaminho: false });
const CONTA = {
  mes: '2027-01', hoje: '2027-01-20', atual: true, ambiente: 'producao', lidoEm: '2027-01-20T14:50:00.000Z', cortado: false, saldo: { livreCentavos: 0, aCaminhoCentavos: 14266 },
  pagamentos: [pag(), pix, recusa], movimentos: [], aCaminho: [pag()],
  repasses: [{ id: 'po_Um', dia: '2027-01-20', valorCentavos: 8893, status: 'paid', motivo: null, banco: 'Banco X', final: '4821' }],
};

let root = null;
const onAba = vi.fn();
const arvore = (props) => h(MemoryRouter, { initialEntries: [props.url || '/acad/financeiro/stronix-pay'] },
  h(ToastContext.Provider, { value: toast }, h(LeadProfileContext.Provider, { value: { openProfile: () => {}, leadHref: (id) => `/acad/ficha/${id}`, from: 'financeiro' } },
    h(GeneralConfigContext.Provider, { value: { contratos: CONTRATOS } }, h(FinanceiroView, { db: {}, appUser: GESTOR, usersList: [], listenersActive: true, onAba, ...props })))));
async function montar(props) {
  root = createRoot(document.body.appendChild(document.createElement('div')));
  await act(async () => { root.render(arvore(props)); });
  return (novas) => act(async () => { root.render(arvore({ ...props, ...novas })); });
}
beforeEach(() => { Object.assign(s, { responder: async () => CONTA, doCartao: [], links: [], baixado: null }); });
afterEach(async () => { await act(async () => { root?.unmount(); }); root = null; document.body.innerHTML = ''; vi.clearAllMocks(); });
const texto = () => document.body.textContent.replace(/\u00a0/g, ' ');
const botao = (t, dentro = document.body) => [...dentro.querySelectorAll('button')].find((b) => b.textContent.trim().startsWith(t)) || null;
const clicar = async (el) => { await act(async () => { el.click(); }); };
const linhas = () => [...document.querySelectorAll('tbody tr')].map((r) => r.textContent.replace(/\u00a0/g, ' '));

describe('STRONIX Pay do gestor', () => {
  it('com o Coach ligado, o STRONIX Fit é uma aba, com o mês no cabeçalho e sem o filtro de consultor', async () => {
    const abas = () => [...document.querySelectorAll('[role="tab"]')].map((t) => t.textContent.replace(/\d.*/, ''));
    const rerender = await montar({ aba: 'fit', appUser: { ...GESTOR, tenantCoach: true } });
    expect(document.querySelector('h2').textContent).toBe('STRONIX Pay');
    expect(abas()).toEqual(['Resumo', 'Pagamentos', 'Links', 'Recorrentes', 'STRONIX Fit', 'Repasses']);
    expect(texto()).toContain('Janeiro de 2027');
    expect(botao('Consultor')).toBeNull();
    expect(chamarPay).not.toHaveBeenCalled();
    const painel = [...document.querySelectorAll('[role="tabpanel"]:not([hidden])')];
    expect(document.getElementById(painel[0].getAttribute('aria-labelledby')).textContent).toBe('STRONIX Fit');
    // Sem o Coach, o endereço do Fit cai na Cobrar e a aba não existe.
    await rerender({ aba: 'pay', appUser: GESTOR });
    expect(abas()).not.toContain('STRONIX Fit');
  });

  it('o Resumo lê a conta uma vez e mostra os números, o que vai cair e quem pede atenção', async () => {
    s.links = [{ id: 't9', leadId: 'l1', status: 'pago', pagamentoLink: { id: 'plink_1', status: 'conferir', criadoEm: '2027-01-19T10:00:00Z' } }];
    await montar({ aba: 'pay' });
    expect(chamarPay.mock.calls).toEqual([['pay-conta', { mes: '2027-01' }]]);
    for (const t of ['R$ 239,00', '2 pagamentos, R$ 7,41 de taxa', 'R$ 88,93', '1 repasse, já sem a taxa', 'O próximo, R$ 142,66, em 17/02', 'Carla Menezes', 'Recorrente, no cartão todo mês', 'Paula Teixeira', '1 pagamento para conferir']) expect(texto(), t).toContain(t);
    await clicar(botao('Ver em Links'));
    expect(onAba).toHaveBeenLastCalledWith('links', '');
  });

  it('trocar de aba não pede de novo; trocar de mês e Atualizar pedem', async () => {
    const rerender = await montar({ aba: 'pay' });
    await rerender({ aba: 'pagamentos' });
    await rerender({ aba: 'repasses' });
    expect(chamarPay).toHaveBeenCalledTimes(1);
    await clicar(botao('Atualizado às 11:50'));
    expect(chamarPay).toHaveBeenCalledTimes(2);
    await clicar(document.querySelector('[aria-label="Mês anterior"]'));
    expect(chamarPay).toHaveBeenLastCalledWith('pay-conta', { mes: '2026-12' });
    // Antes de dezembro de 2026 não há o que ler.
    expect(document.querySelector('[aria-label="Mês anterior"]').getAttribute('aria-disabled')).toBe('true');
  });

  it('Pagamentos: a recusa aparece com o motivo e não soma, o filtro corta e a planilha leva o nome', async () => {
    await montar({ aba: 'pagamentos' });
    expect(linhas()).toHaveLength(3);
    expect(linhas()[0]).toContain('Carla Menezes');
    expect(linhas()[1]).toContain('Diego Ramos');
    expect(linhas()[2]).toContain('Sem limite no cartão');
    expect(document.querySelector('tfoot').textContent.replace(/\u00a0/g, ' ')).toContain('R$ 239,00R$ 7,41R$ 231,59');
    await clicar(botao('Recusados'));
    expect(linhas()).toHaveLength(1);
    expect(document.querySelector('tfoot')).toBeNull();
    await clicar(botao('Exportar'));
    expect(s.baixado.nome).toBe('stronix-pay-2027-01.csv');
    expect(s.baixado.csv).toContain('Diego Ramos;');
    // Só lê o cadastro de quem o contrato não diz o nome.
    expect(useLeadsPorId.mock.lastCall[0].ids).toEqual(['l2']);
  });

  it('Repasses: o de dentro é lido no clique, uma vez, e a falha deixa tentar de novo', async () => {
    let falhar = true;
    s.responder = async (acao) => {
      if (acao === 'pay-conta') return CONTA;
      if (falhar) throw new Error('A Stripe não respondeu.');
      return { repasseId: 'po_Um', itens: [pix], cortado: false };
    };
    await montar({ aba: 'repasses' });
    expect(texto()).toContain('na conta final 4821, do Banco X');
    expect(chamarPay).toHaveBeenCalledTimes(1);
    const hojeNoBanco = botao('Hoje');
    await clicar(hojeNoBanco);
    expect(document.querySelector('[role="alert"]').textContent).toContain('A Stripe não respondeu.');
    falhar = false;
    await clicar(botao('Tentar de novo'));
    expect(texto()).toContain('1 movimento: R$ 90,00 menos R$ 1,07 de taxa.');
    await clicar(hojeNoBanco);
    await clicar(hojeNoBanco);
    expect(chamarPay.mock.calls.filter(([a]) => a === 'pay-conta-repasse')).toHaveLength(2);
  });

  it('a falha da leitura diz o motivo, sem zeros no lugar', async () => {
    s.responder = async () => { throw new Error('A chave da Stripe não deixa ler os pagamentos e os repasses.'); };
    await montar({ aba: 'pay' });
    expect(document.querySelector('[role="alert"]').textContent).toContain('A chave da Stripe não deixa ler');
    expect(texto()).not.toContain('R$ 0,00');
    expect(chamarPay).toHaveBeenCalledTimes(1);
  });

  it('com o portão de ociosidade fechado, nada é pedido', async () => {
    await montar({ aba: 'pay', listenersActive: false });
    expect(chamarPay).not.toHaveBeenCalled();
  });
});

describe('Devolver ao aluno', () => {
  const janela = () => document.querySelector('[role="dialog"]');
  const contaCom = (extra) => ({ ...CONTA, pagamentos: [pag({ tituloId: 't1', deixouPaga: true, ...extra }), { ...pix, tituloId: null }, recusa] });

  it('pede o motivo, avisa o que acontece, devolve e relê a conta', async () => {
    s.responder = async (acao) => (acao === 'pay-devolver' ? { reabriu: true, tituloId: 't1', valorCentavos: 14900 } : contaCom());
    await montar({ aba: 'pagamentos' });
    // A recusa e o pagamento sem parcela daqui não têm o botão.
    expect([...document.querySelectorAll('tbody button')].filter((b) => b.textContent.trim() === 'Devolver')).toHaveLength(1);
    await clicar(botao('Devolver', document.querySelector('tbody')));
    expect(janela().textContent).toContain('Carla Menezes');
    expect(janela().textContent.replace(/\u00a0/g, ' ')).toMatch(/volta a ficar em aberto.*R\$ 0,00 livres.*taxa de R\$ 6,34 não volta/);
    expect(botao('Devolver R$', janela()).disabled || botao('Devolver R$', janela()).getAttribute('aria-disabled') === 'true').toBe(true);
    await clicar([...janela().querySelectorAll('button,[role="radio"]')].find((b) => b.textContent.trim() === 'Cobrança errada'));
    const antes = chamarPay.mock.calls.filter(([a]) => a === 'pay-conta').length;
    await clicar(botao('Devolver R$', janela()));
    expect(chamarPay).toHaveBeenCalledWith('pay-devolver', { cobrancaId: 'ch_1', motivo: 'Cobrança errada' });
    expect(janela()).toBeNull();
    expect(toast.success.mock.lastCall[0].replace(/\u00a0/g, ' ')).toBe('R$ 149,00 devolvidos ao aluno. A parcela voltou para em aberto.');
    expect(chamarPay.mock.calls.filter(([a]) => a === 'pay-conta').length).toBe(antes + 1);
  });

  it('a recusa fica escrita na janela, que continua aberta', async () => {
    s.responder = async (acao) => { if (acao === 'pay-devolver') throw new Error('Sem saldo livre na Stripe.'); return contaCom(); };
    await montar({ aba: 'pagamentos' });
    await clicar(botao('Devolver', document.querySelector('tbody')));
    await clicar([...janela().querySelectorAll('button,[role="radio"]')].find((b) => b.textContent.trim() === 'Aluno desistiu'));
    await clicar(botao('Devolver R$', janela()));
    expect(janela().textContent).toContain('Sem saldo livre na Stripe.');
    expect(toast.success).not.toHaveBeenCalled();
  });

  it('devolvido pelo painel da Stripe: só acerta a parcela', async () => {
    s.responder = async () => contaCom({ devolvidoCentavos: 14900 });
    await montar({ aba: 'pagamentos' });
    await clicar(botao('Acertar parcela'));
    expect(janela().textContent).toContain('já voltou para o aluno');
    expect(botao('Acertar a parcela', janela())).not.toBeNull();
  });
});

describe('STRONIX Pay do consultor', () => {
  it('só Links e Recorrentes: o endereço da conta abre os Links, e nada é pedido à Stripe', async () => {
    for (const aba of ['pay', 'pagamentos', 'repasses']) {
      await montar({ aba, appUser: CONSULTOR });
      expect([...document.querySelectorAll('[role="tab"]')].map((t) => t.textContent.replace(/\d.*/, '')), aba).toEqual(['Links', 'Recorrentes']);
      expect(document.querySelector('[role="tab"][aria-selected="true"]').textContent, aba).toBe('Links');
      await act(async () => { root.unmount(); });
      document.body.innerHTML = '';
    }
    expect(chamarPay).not.toHaveBeenCalled();
  });
});

describe('Recorrentes', () => {
  const parcela = (id, contratoId, vencimento, extra = {}) => ({ id, contratoId, leadId: 'l1', vencimento, rotulo: '2 de 3', status: 'aberto', valorCentavos: 18900, ...extra });
  it('mostra o mês escolhido, o que só vem com a renovação e a lista, lendo só esses contratos', async () => {
    s.doCartao = [parcela('p1', 'k1', '2027-01-10', { status: 'pago' }), parcela('p2', 'k1', '2027-02-10'), parcela('p3', 'k1', '2027-03-10')];
    await montar({ aba: 'recorrentes', url: '/acad/financeiro/recorrentes' });
    expect(hooks.useTitulosDosContratos.mock.lastCall[0]).toMatchObject({ ids: ['k1', 'k3'], active: true });
    expect(hooks.useTitulosVencidos.mock.lastCall[0].active).toBe(false);
    for (const t of ['Vai sair do cartão em fevereiro', 'Já contratado daqui para a frente', 'R$ 378,00', '10/02', 'Clube, 2 de 3', '1 de 3', 'Renova em 10/04/2027']) expect(texto(), t).toContain(t);
    await clicar(document.querySelector('[aria-label^="maio de 2027"]'));
    expect(texto()).toContain('Clube, se renovar');
    await clicar(botao('Pedem atenção'));
    expect(linhas()).toHaveLength(1);
    expect(linhas()[0]).toContain('Paula Teixeira');
  });
});

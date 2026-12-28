// @vitest-environment jsdom
// A tela Financeiro montada (spec 2026-12-01, "A tela"): a faixa, a pílula
// Consultor recortando listas e números, as abas no endereço, as janelas
// abertas com as parcelas do cliente, a soma relida depois de gravar e o item
// que sai da fila. Os hooks de leitura e as janelas são dublês.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createElement as h, act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };

const s = vi.hoisted(() => ({ vencidas: [], periodo: [], pagos: {}, totais: null, leads: new Map(), titulosDoLead: null, erroTitulos: false, erro: false, modal: null, getDoc: null, criados: [], doCartao: [] }));
vi.mock('../../hooks/useContasPagar.js', () => ({
  useContasPagasNoDia: vi.fn(() => ({ contas: [], erro: false })), useCategoriasDoPagar: () => ({ categorias: [], pronta: true, erro: false }),
}));
vi.mock('../../hooks/useTitulosFinanceiro.js', () => ({
  useTitulosVencidos: vi.fn(() => ({ titulos: s.vencidas, erro: s.erro })),
  useTitulosAbertosEntre: vi.fn(() => ({ titulos: s.periodo, erro: false })),
  useTitulosPagosNoDia: vi.fn(({ dia }) => ({ titulos: s.pagos[dia] ?? [], erro: false })),
  useTotaisAReceber: vi.fn(() => s.totais),
  useTitulosCriadosEntre: vi.fn(() => ({ titulos: s.criados, erro: false })),
  useTitulosComLink: vi.fn(() => ({ titulos: null, erro: false })),
  useTitulosDosContratos: vi.fn(() => ({ titulos: s.doCartao, erro: false })),
}));
// Só o getDoc do lead que a tela ainda não leu (AcoesFinanceiro) é dublê.
vi.mock('firebase/firestore', async (orig) => ({ ...(await orig()), doc: vi.fn(() => ({})), getDoc: vi.fn(() => s.getDoc()) }));
vi.mock('../../hooks/useFitDaAcademia.js', () => ({ useFitDaAcademia: ({ active }) => ({ fit: active ? { ligada: true, casa: false, assinantes: [] } : null, erro: '', tentar: () => {} }) }));
vi.mock('../../hooks/useLeadsPorId.js', () => ({ useLeadsPorId: () => s.leads }));
vi.mock('../../hooks/useLeadTitulos.js', () => ({ useLeadTitulos: () => ({ titulos: s.titulosDoLead, erro: s.erroTitulos }) }));
vi.mock('../../hooks/useMinuteClock.js', () => ({ useMinuteClock: () => new Date(Date.UTC(2026, 11, 1, 15, 0)), useFrozenWhileIdle: (n) => n }));
// O dublê de cada janela, no vi.hoisted: o vi.mock sobe para o topo do arquivo
// e só enxerga o que também subiu.
const { janela } = vi.hoisted(() => ({
  janela: (nome) => async () => {
    const { createElement } = await import('react');
    return (p) => {
      s.modal = { nome, props: p };
      return createElement('div', { role: 'dialog', 'data-modal': nome },
        createElement('button', { type: 'button', onClick: p.onDone }, 'gravou'),
        createElement('button', { type: 'button', onClick: p.onClose }, 'fechar'));
    };
  },
}));
vi.mock('../../modals/ReceberTitulosModal.jsx', async () => ({ ReceberTitulosModal: await janela('receber')() }));
vi.mock('../../modals/CancelarTituloModal.jsx', async () => ({ CancelarTituloModal: await janela('cancelar')() }));
vi.mock('../../modals/TrocarVencimentoModal.jsx', async () => ({ TrocarVencimentoModal: await janela('trocar')() }));
vi.mock('../../modals/RenegociarModal.jsx', async () => ({ RenegociarModal: await janela('renegociar')() }));
vi.mock('../../modals/CartaoDoAlunoModal.jsx', async () => ({ CartaoDoAlunoModal: await janela('cartao')() }));
vi.mock('../../modals/NovaCobrancaModal.jsx', async () => ({ NovaCobrancaModal: await janela('nova')() }));

const { useContasPagasNoDia } = await import('../../hooks/useContasPagar.js');
const hooks = await import('../../hooks/useTitulosFinanceiro.js');
const { ToastContext } = await import('../../contexts/ToastContext.jsx');
const { LeadProfileContext } = await import('../../contexts/LeadProfileContext.jsx');
const { GeneralConfigContext } = await import('../../contexts/GeneralConfigContext.jsx');
const { FinanceiroView } = await import('../../views/financeiro/FinanceiroView.jsx');

const HOJE = '2026-12-01';
const toast = { show: vi.fn(), success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn(), dismiss: vi.fn() };
const PERFIL = { openProfile: () => {}, leadHref: (id) => `/acad/ficha/${id}`, from: 'financeiro' };
const CONTRATOS = [
  { id: 'k1', leadId: 'l1', planName: 'Clube+ Flow', consultantId: 'u1', consultantName: 'Ana Souza' },
  { id: 'k2', leadId: 'l2', planName: 'Clube+ Start', consultantId: 'u2', consultantName: 'Bruno Lima' },
];
const USERS = [{ id: 'u1', name: 'Ana Souza', role: 'consultant' }, { id: 'u2', name: 'Bruno Lima', role: 'consultant' }];
const GESTOR = { id: 'g', name: 'Johnny', role: 'admin', tenantId: 'acad', tenantModules: ['faltosos'] };
const t1 = { id: 't1', leadId: 'l1', contratoId: 'k1', rotulo: '3 de 10', ordem: 3, valorCentavos: 27390, vencimento: '2026-11-10', status: 'aberto' };
const t2 = { id: 't2', leadId: 'l2', contratoId: 'k2', rotulo: '5 de 10', ordem: 5, valorCentavos: 12088, vencimento: '2026-11-15', status: 'aberto' };
const t3 = { id: 't3', leadId: 'l3', contratoId: null, rotulo: 'Avulsa', ordem: 1, descricao: 'Reavaliação física', criadoPorId: 'u1', criadoPorNome: 'Ana Souza', valorCentavos: 6900, vencimento: '2026-11-20', status: 'aberto' };
const a1 = { id: 'a1', leadId: 'l1', contratoId: 'k1', rotulo: '4 de 10', ordem: 4, valorCentavos: 27390, vencimento: '2026-12-10', status: 'aberto' };
const a2 = { id: 'a2', leadId: 'l2', contratoId: 'k2', rotulo: '6 de 10', ordem: 6, valorCentavos: 12088, vencimento: '2026-12-03', status: 'aberto' };
const pago = { id: 'p1', leadId: 'l1', contratoId: 'k1', rotulo: '2 de 10', status: 'pago', valorCentavos: 27390, recebimento: { valorCentavos: 27390, forma: 'Pix', data: HOJE, porNome: 'Ana Souza' } };

let root = null;
const onAba = vi.fn();
const arvore = (url, { cfg = { contratos: CONTRATOS }, ...props }) => h(MemoryRouter, { initialEntries: [url] },
  h(ToastContext.Provider, { value: toast }, h(LeadProfileContext.Provider, { value: PERFIL }, h(GeneralConfigContext.Provider, { value: cfg },
    h(FinanceiroView, { db: {}, appUser: GESTOR, usersList: USERS, listenersActive: true, aba: null, onAba, ...props })))));
async function montar(url = '/acad/financeiro', props = {}) {
  root = createRoot(document.body.appendChild(document.createElement('div')));
  await act(async () => { root.render(arvore(url, props)); });
  return (novas = {}) => act(async () => { root.render(arvore(url, { ...props, ...novas })); });
}
afterEach(async () => {
  await act(async () => { root?.unmount(); });
  root = null; document.body.innerHTML = ''; vi.clearAllMocks();
  Object.assign(s, { vencidas: [t1, t2, t3], periodo: [a1, a2], pagos: { [HOJE]: [pago] }, totais: { centavos: 489205, qtd: 412 }, titulosDoLead: null, erroTitulos: false, erro: false, modal: null, getDoc: null, criados: [] });
});
Object.assign(s, { vencidas: [t1, t2, t3], periodo: [a1, a2], pagos: { [HOJE]: [pago] }, totais: { centavos: 489205, qtd: 412 } });
s.leads = new Map([['l1', { id: 'l1', name: 'Carla Menezes', whatsapp: '51999990001' }], ['l2', { id: 'l2', name: 'Diego Ramos' }], ['l3', { id: 'l3', name: 'Paula Teixeira' }]]);

const texto = () => document.body.textContent;
const agora = () => document.body.querySelector('section[aria-label^="Agora"]');
const botao = (inicio, dentro = document.body) => [...dentro.querySelectorAll('button')].find((b) => b.textContent.trim().startsWith(inicio)) || null;
const clicar = async (el) => { await act(async () => { el.click(); }); };
const esperar = async () => { await act(async () => { await new Promise((r) => setTimeout(r, 20)); }); };
const aba = (nome) => [...document.body.querySelectorAll('[role="tab"]')].find((t) => t.textContent.startsWith(nome));
const mousedown = async (el) => { await act(async () => { el.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0 })); }); };

describe('tela Financeiro', () => {
  it('Recorrentes: só com o Pay, com o número de quem pede atenção, e o Mandar o link abre a janela do cartão', async () => {
    const recorrente = { id: 'k9', leadId: 'l1', leadName: 'Carla Menezes', planName: 'Flow Recorrente', status: 'ativo', consultantId: 'u1', recorrenciaRegra: { renova: true } };
    const cfg = { contratos: [...CONTRATOS, recorrente] };
    const aba = () => [...document.querySelectorAll('[role="tab"]')].find((x) => x.textContent.startsWith('Recorrentes'));
    await montar();
    expect(aba()).toBeUndefined();
    await act(async () => { root.unmount(); });
    const comPay = { appUser: { ...GESTOR, tenantPay: { ligado: true } }, aba: 'recorrentes', cfg };
    s.titulosDoLead = [];
    await montar('/acad/financeiro/recorrentes', comPay);
    expect(aba().textContent).toContain('1 aluno pede atenção');
    expect(texto()).toContain('Falta o cartão');
    await act(async () => { [...document.querySelectorAll('button')].find((b) => b.textContent.startsWith('Mandar o link')).click(); });
    expect(s.modal.nome).toBe('cartao');
    expect(s.modal.props).toMatchObject({ contratoId: 'k9', plano: 'Flow Recorrente' });
  });

  it('STRONIX Fit: só o gestor, e só com o Coach ligado; para os outros o endereço abre o Cobrar', async () => {
    const abrir = async (appUser) => {
      await montar('/acad/financeiro/stronix-fit', { aba: 'fit', appUser });
      const tem = document.querySelector('h1, h2')?.textContent === 'STRONIX Fit';
      const cobrar = aba('Cobrar')?.getAttribute('aria-selected') === 'true';
      const t = texto();
      await act(async () => { root.unmount(); });
      return { tem, cobrar, vazia: t.includes('Ninguém assina ainda') };
    };
    expect(await abrir({ ...GESTOR, tenantCoach: true })).toEqual({ tem: true, cobrar: false, vazia: true });
    expect(await abrir(GESTOR)).toEqual({ tem: false, cobrar: true, vazia: false });
    const consultor = { ...GESTOR, id: 'u1', role: 'consultant', tenantCoach: true };
    expect(await abrir(consultor)).toEqual({ tem: false, cobrar: true, vazia: false });
  });

  it('mostra o cabeçalho, a faixa da academia e a fila', async () => {
    await montar();
    expect(document.body.querySelector('h1').textContent).toBe('Contas a receber');
    expect(texto()).toContain('Quem está devendo e o que ainda vai vencer.');
    // O vencido (R$ 463,78 em 3) tem número próprio e sai do A receber.
    expect(texto()).toContain('R$ 4.428,27');
    expect(texto()).toContain('409 parcelas no prazo');
    expect(texto()).toContain('R$ 463,78');
    expect(texto()).toContain('3 clientes');
    expect(texto()).toContain('R$ 273,90');
    expect(agora().textContent).toContain('Carla Menezes');
    expect(hooks.useTotaisAReceber.mock.lastCall[0]).toMatchObject({ active: true, versao: 0 });
  });

  it('com "Só os dele" no Financeiro, as consultas pedem só as parcelas da pessoa e não há Consultor (PR 5)', async () => {
    const meu = { id: 'c', name: 'Bia', role: 'consultant', authUid: 'u-bia', tenantId: 'acad', tenantModules: ['faltosos'],
      acesso: { perfilId: 'x', permissoes: ['tela.financeiro', 'fin.receber'], alcance: { financeiro: 'meu' }, versao: 1 } };
    await montar('/acad/financeiro', { appUser: meu });
    expect(texto()).toContain('Suas parcelas: quem está devendo e o que ainda vai vencer.');
    expect(hooks.useTitulosVencidos.mock.lastCall[0]).toMatchObject({ dono: 'u-bia' });
    expect(hooks.useTotaisAReceber.mock.lastCall[0]).toMatchObject({ dono: 'u-bia' });
    expect([...document.querySelectorAll('button')].some((b) => b.textContent.includes('Consultor'))).toBe(false);
  });

  it('a soma que falhou mostra traço, e a lista que falhou avisa', async () => {
    s.totais = { erro: true };
    s.erro = true;
    await montar();
    expect(texto()).toContain('—');
    expect(document.body.querySelector('[role="alert"]').textContent).toContain('Não deu para ler as parcelas.');
  });

  it('com o Consultor escolhido, fila e números são só dele, e a soma do servidor não é pedida', async () => {
    await montar('/acad/financeiro?resp=u2');
    expect(agora().textContent).toContain('Diego Ramos');
    expect(texto()).not.toContain('Carla Menezes');
    expect(texto()).toContain('R$ 120,88');
    expect(texto()).toContain('1 parcela, esta semana');
    expect(hooks.useTotaisAReceber.mock.lastCall[0]).toMatchObject({ active: false });
  });

  it('com o Consultor escolhido e os contratos ainda chegando, a fila espera em vez de sumir', async () => {
    const rerender = await montar('/acad/financeiro?resp=u2', { contratosProntos: false });
    expect(texto()).toContain('Carregando a fila…');
    expect(texto()).not.toContain('Ninguém em atraso.');
    await rerender({ contratosProntos: true });
    expect(agora().textContent).toContain('Diego Ramos');
  });

  it('sem Consultor escolhido, a fila não espera os contratos', async () => {
    await montar('/acad/financeiro', { contratosProntos: false });
    expect(agora().textContent).toContain('Carla Menezes');
  });

  it('a avulsa conta para quem a criou', async () => {
    await montar('/acad/financeiro?resp=u1');
    expect(texto()).toContain('Paula Teixeira');
    expect(texto()).not.toContain('Diego Ramos');
  });

  it('trocar de aba leva a query, e a Cobrar é o endereço curto', async () => {
    await montar('/acad/financeiro?resp=u2');
    await mousedown(aba('A vencer'));
    expect(onAba).toHaveBeenLastCalledWith('a-receber', '?resp=u2');
    await act(async () => { root.unmount(); });
    await montar('/acad/financeiro/a-receber', { aba: 'a-receber' });
    await mousedown(aba('Cobrar'));
    expect(onAba).toHaveBeenLastCalledWith(null, '');
  });

  it('o Agora escolhido pelo Pular continua depois de ir a A receber e voltar', async () => {
    const rerender = await montar();
    await clicar(botao('Pular', agora()));
    expect(agora().textContent).toContain('Diego Ramos');
    await rerender({ aba: 'a-receber' });
    expect(agora().closest('[role="tabpanel"]').hidden).toBe(true);
    await rerender({ aba: null });
    expect(agora().textContent).toContain('Diego Ramos');
  });

  it('o Receber do Agora abre com as em aberto do contrato, e gravar relê a soma', async () => {
    const outra = { ...a1 };
    s.titulosDoLead = [t1, outra, pago, { ...t3, leadId: 'l1' }];
    await montar();
    await clicar(botao('Receber', agora()));
    expect(s.modal.nome).toBe('receber');
    expect(s.modal.props.titulo.id).toBe('t1');
    expect(s.modal.props.marcados).toEqual(['t1']);
    expect(s.modal.props.titulos.map((t) => t.id)).toEqual(['t1', 'a1']);
    expect(s.modal.props.contrato.id).toBe('k1');
    await clicar(botao('gravou'));
    expect(document.body.querySelector('[data-modal]')).toBeNull();
    expect(hooks.useTotaisAReceber.mock.lastCall[0]).toMatchObject({ versao: 1 });
  });

  it('a parcela da ação que não existe mais fecha a ação e avisa', async () => {
    s.titulosDoLead = [a1];
    await montar();
    await clicar(botao('Receber', agora()));
    expect(document.body.querySelector('[data-modal]')).toBeNull();
    expect(toast.info).toHaveBeenCalledWith('Essa parcela mudou. A lista já foi atualizada.');
    expect(toast.info).toHaveBeenCalledTimes(1);
    s.titulosDoLead = [t1, a1];
    await clicar(botao('Receber', agora()));
    expect(s.modal.nome).toBe('receber');
  });

  it('depois de recebido, o item sai da fila e o próximo vira o Agora', async () => {
    const rerender = await montar();
    s.vencidas = [t2, t3];
    await rerender();
    expect(agora().textContent).toContain('Diego Ramos');
  });

  it('Nova cobrança abre a janela sem cliente, com os contratos', async () => {
    await montar();
    // No jsdom o click não leva o foco ao botão; quem usa o mouse ou o teclado leva.
    botao('Nova cobrança').focus();
    await clicar(botao('Nova cobrança'));
    expect(s.modal.nome).toBe('nova');
    expect(s.modal.props.lead).toBeNull();
    expect(s.modal.props.contratos).toBe(CONTRATOS);
    await clicar(botao('fechar'));
    await esperar();
    expect(document.activeElement).toBe(botao('Nova cobrança'));
    expect(hooks.useTotaisAReceber.mock.lastCall[0]).toMatchObject({ versao: 0 });
  });

  it('o Caixa de outro dia lê aquele dia', async () => {
    s.pagos['2026-11-30'] = [{ ...pago, id: 'p9', recebimento: { ...pago.recebimento, data: '2026-11-30' } }];
    await montar('/acad/financeiro/caixa?dia=2026-11-30', { aba: 'caixa' });
    const chamadas = hooks.useTitulosPagosNoDia.mock.calls.map((c) => c[0]);
    expect(chamadas.some((c) => c.dia === '2026-11-30' && c.active === true)).toBe(true);
    expect(texto()).toContain('30/11/2026');
    // O gestor vê o Contas a pagar, então o que saiu é lido no mesmo dia.
    expect(useContasPagasNoDia.mock.calls.at(-1)[0]).toMatchObject({ dia: '2026-11-30', active: true });
    expect(texto()).toContain('Saldo das contas lançadas');
  });

  it('sem ver o Contas a pagar, o Caixa é só dos recebimentos e nada do que saiu é lido', async () => {
    await montar('/acad/financeiro/caixa', { aba: 'caixa', appUser: { ...GESTOR, id: 'c', role: 'consultant', authUid: 'uc' } });
    expect(useContasPagasNoDia.mock.calls.every((c) => !c[0].active)).toBe(true);
    expect(texto()).not.toContain('Saídas');
    expect(texto()).not.toContain('Saldo');
  });

  it('a linha da A receber que some depois de gravar leva o foco ao painel da aba, e não ao body', async () => {
    s.titulosDoLead = [a2];
    const rerender = await montar('/acad/financeiro/a-receber', { aba: 'a-receber' });
    const painel = document.body.querySelector('[role="tabpanel"]:not([hidden])');
    const receber = botao('Receber', painel);
    receber.focus();
    await clicar(receber);
    expect(s.modal.nome).toBe('receber');
    await clicar(botao('gravou'));
    await esperar();
    expect(document.activeElement).toBe(receber);
    s.periodo = [a1];
    await rerender();
    expect(receber.isConnected).toBe(false);
    expect(document.activeElement).toBe(document.body.querySelector('[role="tabpanel"]:not([hidden])'));
  });

  it('a leitura das parcelas do cliente que falha não diz que a parcela mudou', async () => {
    s.erroTitulos = true;
    await montar();
    await clicar(botao('Receber', agora()));
    expect(document.body.querySelector('[data-modal]')).toBeNull();
    expect(toast.error).toHaveBeenCalledWith('Não deu para ler as parcelas. Tente de novo.');
    expect(toast.info).not.toHaveBeenCalled();
  });

  it('a soma do servidor é relida quando as listas ao vivo mudam, e não a cada render', async () => {
    const rerender = await montar();
    const assinatura = () => hooks.useTotaisAReceber.mock.lastCall[0].assinatura;
    const antes = assinatura();
    expect(antes).toBeTruthy();
    await rerender();
    expect(assinatura()).toBe(antes);
    s.vencidas = [t2, t3];
    await rerender();
    expect(assinatura()).not.toBe(antes);
  });

  it('o lead que a tela ainda não leu é lido antes de abrir a janela', async () => {
    const t9 = { ...t1, id: 't9', leadId: 'l9', vencimento: '2026-10-01' };
    s.vencidas = [t9, t1];
    s.titulosDoLead = [t9];
    let resolver;
    s.getDoc = () => new Promise((r) => { resolver = r; });
    await montar();
    await clicar(botao('Receber', agora()));
    expect(document.body.querySelector('[data-modal]')).toBeNull();
    expect(document.body.querySelector('[role="status"]').textContent).toBe('Carregando…');
    await act(async () => { resolver({ id: 'l9', exists: () => true, data: () => ({ name: 'Nina Prado', consultantId: 'u2' }) }); });
    expect(s.modal.nome).toBe('receber');
    expect(s.modal.props.lead).toMatchObject({ id: 'l9', name: 'Nina Prado', consultantId: 'u2' });
  });

  it('o lead que não deu para ler não abre a janela e avisa', async () => {
    const t9 = { ...t1, id: 't9', leadId: 'l9', vencimento: '2026-10-01' };
    s.vencidas = [t9, t1];
    s.titulosDoLead = [t9];
    s.getDoc = () => Promise.reject(new Error('fora'));
    const erro = vi.spyOn(console, 'error').mockImplementation(() => {});
    await montar();
    await clicar(botao('Receber', agora()));
    await esperar();
    expect(document.body.querySelector('[data-modal]')).toBeNull();
    expect(toast.error).toHaveBeenCalledWith('Não deu para ler o cliente. Tente de novo.');
    erro.mockRestore();
  });

  it('a aba Vendas abre no dia: lê as parcelas criadas hoje e mostra a lista', async () => {
    s.criados = [{ id: 'av1', leadId: 'l3', contratoId: null, origem: 'cobranca', descricao: 'Reavaliação física', status: 'pago', valorCentavos: 6900, criadoEm: new Date(Date.UTC(2026, 11, 1, 13, 0)), criadoPorId: 'u1', criadoPorNome: 'Ana Souza' }];
    await montar('/acad/financeiro/vendas', { aba: 'vendas' });
    expect(hooks.useTitulosCriadosEntre).toHaveBeenLastCalledWith(expect.objectContaining({ de: '2026-12-01', ate: '2026-12-01', active: true }));
    expect(document.body.textContent).toContain('Reavaliação física');
    expect(document.body.textContent).toContain('Vendido no período');
    expect(document.body.textContent).toContain('Hoje, 01/12');
    expect(document.body.textContent).not.toContain('01/12 a');
  });

  // O menu em grupo (Johnny, 25/12/2026): cada submenu é uma seção, com o
  // próprio título, só as abas dela e só as leituras do que mostra.
  it('cada submenu tem o título e as abas dele, e a faixa e o Nova cobrança são de Contas a receber', async () => {
    const abas = () => [...document.body.querySelectorAll('[role="tab"]')].map((t) => t.textContent.replace(/\d.*/, ''));
    const titulo = () => document.body.querySelector('h1').textContent;
    const comPay = { ...GESTOR, tenantPay: { ligado: true } };
    const DO_PAY = ['Resumo', 'Pagamentos', 'Links', 'Recorrentes', 'Repasses'];
    const rerender = await montar('/acad/financeiro', { appUser: comPay });
    expect([titulo(), abas()]).toEqual(['Contas a receber', ['Cobrar', 'A vencer']]);
    expect(botao('Nova cobrança')).not.toBeNull();
    for (const [sub, nome, lista] of [['caixa', 'Caixa do dia', []], ['vendas', 'Vendas', []], ['links', 'STRONIX Pay', DO_PAY], ['recorrentes', 'STRONIX Pay', DO_PAY]]) {
      await rerender({ aba: sub });
      expect([titulo(), abas()], sub).toEqual([nome, lista]);
      expect(botao('Nova cobrança'), sub).toBeNull();
      expect(texto(), sub).not.toContain('Entrou hoje');
      // Sem lista de abas, o painel não se diz painel de uma aba que não existe.
      const visiveis = [...document.body.querySelectorAll('[role="tabpanel"]:not([hidden])')];
      expect(visiveis.length, sub).toBe(lista.length ? 1 : 0);
      for (const p of visiveis) expect(document.getElementById(p.getAttribute('aria-labelledby')), sub).not.toBeNull();
    }
  });

  it('fora de Contas a receber, a fila, a semana e a soma da academia não são lidas', async () => {
    await montar('/acad/financeiro/vendas', { aba: 'vendas' });
    for (const nome of ['useTitulosVencidos', 'useTitulosAbertosEntre', 'useTitulosPagosNoDia', 'useTotaisAReceber']) {
      expect(hooks[nome].mock.calls.some(([p]) => p.active), nome).toBe(false);
    }
    await act(async () => { root.unmount(); });
    vi.clearAllMocks();
    await montar('/acad/financeiro/caixa', { aba: 'caixa' });
    expect(hooks.useTitulosPagosNoDia.mock.calls.some(([p]) => p.dia === HOJE && p.active)).toBe(true);
    expect(hooks.useTitulosVencidos.mock.lastCall[0].active).toBe(false);
  });

  it('o Agora escolhido pelo Pular também volta depois de ir a outro submenu', async () => {
    const rerender = await montar();
    await clicar(botao('Pular', agora()));
    await rerender({ aba: 'vendas' });
    await rerender({ aba: null });
    expect(agora().textContent).toContain('Diego Ramos');
  });

  it('o endereço do STRONIX Pay desligado abre Contas a receber, e não uma tela vazia', async () => {
    await montar('/acad/financeiro/links', { aba: 'links' });
    expect(document.body.querySelector('h1').textContent).toBe('Contas a receber');
    expect(agora().textContent).toContain('Carla Menezes');
  });

  it('fora da aba Vendas, a leitura das parcelas criadas fica parada', async () => {
    await montar('/acad/financeiro', {});
    expect(hooks.useTitulosCriadosEntre).toHaveBeenLastCalledWith(expect.objectContaining({ active: false }));
  });
});

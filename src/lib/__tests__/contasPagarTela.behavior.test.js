// @vitest-environment jsdom
// A tela do Contas a pagar montada (spec 2026-12-03, calendário escolhido pelo
// Johnny): o dia, o pagamento de uma e de várias, a parcelada, o cancelamento,
// o desfazer, as permissões e a leitura que falhou. As leituras do Firestore e
// as gravações são dublês; as gravações de verdade são do contasPagarRules.
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { createElement as h, act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };
Element.prototype.scrollIntoView ??= () => {};

const s = vi.hoisted(() => ({ contas: [], modelos: [], fornecedores: [], erro: false, entrou: [] }));
vi.mock('../../hooks/useContasPagar.js', async () => {
  const { categoriasDe } = await import('../contasPagar/contas.js');
  const categorias = { categorias: categoriasDe(null), pronta: true, erro: false };
  const ler = (serve) => (s.erro ? { contas: null, erro: true } : { contas: s.contas.filter(serve), erro: false });
  return {
    useContasDoMes: vi.fn(({ mes }) => ler((c) => c.vencimento.startsWith(mes))),
    useContasAbertas: vi.fn(() => ler((c) => c.status === 'aberto')),
    useContasPagasNoMes: vi.fn(({ mes }) => ler((c) => c.pagamento?.data.startsWith(mes))),
    useContasPagasNoDia: vi.fn(({ dia: d }) => ler((c) => c.pagamento?.data === d)),
    useCategoriasDoPagar: () => categorias,
    useFornecedores: () => ({ fornecedores: s.fornecedores, erro: false }),
    useRecorrentes: () => ({ modelos: s.modelos, erro: false }),
  };
});
vi.mock('../contasPagar/contasWrites.js', () => ({
  lancarConta: vi.fn(), editarConta: vi.fn(), pagarContas: vi.fn(), desfazerPagamento: vi.fn(), cancelarContas: vi.fn(),
}));
vi.mock('../contasPagar/anexosWrites.js', () => ({ anexarNaConta: vi.fn(), anexarOuAvisar: vi.fn(), tirarAnexo: vi.fn(), abrirAnexo: vi.fn() }));
vi.mock('../contasPagar/cadastrosWrites.js', async (original) => ({
  ...(await original()),
  editarModelo: vi.fn(), ligarModelo: vi.fn(), salvarFornecedor: vi.fn(), ligarFornecedor: vi.fn(), salvarCategorias: vi.fn(),
}));
vi.mock('../../hooks/useTitulosFinanceiro.js', () => {
  const nada = () => ({ titulos: [], erro: false });
  return {
    useTitulosVencidos: vi.fn(nada), useTitulosAbertosEntre: vi.fn(nada), useTitulosPagosNoDia: vi.fn(nada), useTotaisAReceber: vi.fn(() => null),
    useTitulosCriadosEntre: vi.fn(nada), useTitulosComLink: vi.fn(nada), useTitulosDosContratos: vi.fn(nada),
  };
});
vi.mock('../../hooks/useTitulosPagosDoMes.js', () => ({ useTitulosPagosDoMes: vi.fn(({ active }) => (active ? s.entrou : null)) }));
vi.mock('../../hooks/useLeadsPorId.js', () => ({ useLeadsPorId: vi.fn(() => new Map()) }));
vi.mock('../../hooks/useMinuteClock.js', () => ({ useMinuteClock: () => new Date(Date.UTC(2027, 0, 12, 15, 0)), useFrozenWhileIdle: (n) => n }));
vi.mock('../../modals/CartaoDoAlunoModal.jsx', () => ({ CartaoDoAlunoModal: () => null }));

const w = await import('../contasPagar/contasWrites.js');
const arq = await import('../contasPagar/anexosWrites.js');
const cad = await import('../contasPagar/cadastrosWrites.js');
const { ACTIONS } = await import('../acesso.js');
const { ToastContext } = await import('../../contexts/ToastContext.jsx');
const { LeadProfileContext } = await import('../../contexts/LeadProfileContext.jsx');
const { GeneralConfigContext } = await import('../../contexts/GeneralConfigContext.jsx');
const { FinanceiroView } = await import('../../views/financeiro/FinanceiroView.jsx');

const HOJE = '2027-01-12';
const GESTOR = { id: 'g', name: 'Johnny', role: 'admin', tenantId: 'acad', tenantModules: ['faltosos'] };
const comPerfil = (...permissoes) => ({ ...GESTOR, id: 'c', role: 'consultant', authUid: 'uc', acesso: { perfilId: 'p', atende: true, permissoes: [ACTIONS.TELA_FINANCEIRO, ...permissoes] } });
const conta = (id, descricao, vencimento, valorCentavos, extra = {}) => ({
  id, descricao, vencimento, valorCentavos, categoriaId: 'ocupacao', competencia: vencimento.slice(0, 7), status: 'aberto', fornecedorNome: '', criadoPorNome: 'Ana Souza', ...extra,
});
const LUZ = conta('luz', 'Luz', '2027-01-05', 84000, { categoriaId: 'utilidades' });
const ALUGUEL = conta('aluguel', 'Aluguel', HOJE, 1200000);
const parcela = (n, vencimento) => conta(`e${n}`, 'Esteira', vencimento, 50000, { categoriaId: 'equipamentos', grupoId: 'e1', parcela: { n, de: 3 } });
const PAGA = conta('agua', 'Água', '2027-01-08', 30000, { categoriaId: 'utilidades', status: 'pago', pagamento: { valorCentavos: 31000, jurosCentavos: 1000, descontoCentavos: 0, forma: 'Pix', data: '2027-01-10', porNome: 'Ana Souza' } });
const MENSAL = { id: 'm1', descricao: 'Aluguel', categoriaId: 'ocupacao', valorCentavos: 1200000, estimado: false, dia: 12, inicio: '2026-11', fim: null, ativo: true, geradoAte: '2027-02' };
const CIA = { id: 'f1', nome: 'Companhia de Luz', ativo: true, categoriaId: 'utilidades', pix: 'luz@exemplo.com' };

const toast = { show: vi.fn(), success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn(), dismiss: vi.fn() };
let root = null;
let desenhar = null;
async function montar({ url = '', appUser = GESTOR } = {}) {
  root = createRoot(document.body.appendChild(document.createElement('div')));
  desenhar = () => act(async () => {
    root.render(h(MemoryRouter, { initialEntries: [`/acad/financeiro/contas-a-pagar${url}`] },
      h(ToastContext.Provider, { value: toast }, h(LeadProfileContext.Provider, { value: { openProfile: () => {}, leadHref: () => '/', from: 'financeiro' } },
        h(GeneralConfigContext.Provider, { value: { contratos: [] } }, h(FinanceiroView, { db: {}, appUser, usersList: [], listenersActive: true, onAba: vi.fn(), aba: 'pagar' }))))));
  });
  await desenhar();
}
beforeEach(() => {
  Object.assign(s, { contas: [LUZ, ALUGUEL, parcela(1, '2027-01-15'), parcela(2, '2027-02-15'), parcela(3, '2027-03-15'), PAGA], modelos: [MENSAL], fornecedores: [CIA], erro: false, entrou: [] });
  w.lancarConta.mockImplementation(async ({ rascunho }) => [conta('nova', rascunho.descricao, rascunho.vencimento, 15000)]);
});
afterEach(async () => { await act(async () => { root?.unmount(); }); root = null; document.body.innerHTML = ''; vi.clearAllMocks(); });

const limpo = (el) => el.textContent.replace(/\u00a0/g, ' ');
const texto = () => limpo(document.body);
const janela = () => [...document.querySelectorAll('[role="dialog"]')].pop() || null;
const nome = (b) => b.getAttribute('aria-label') || b.textContent.trim();
const botao = (t, dentro = document.body) => [...dentro.querySelectorAll('button')].find((b) => nome(b).startsWith(t)) || null;
const clicar = (el) => act(async () => { el.click(); });
const digitar = (el, v) => act(async () => {
  const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, v);
  el.dispatchEvent(new Event('input', { bubbles: true }));
});
const dia = (d) => document.querySelector(`[data-dia="${d}"]`);
// A aba Cobrar fica montada escondida; os títulos são só os da tela aberta.
const titulos = () => [...document.querySelectorAll('h3')].filter((x) => !x.closest('[hidden]')).map((x) => x.textContent);
const marcar = (descricao) => clicar(document.querySelector(`[role="checkbox"][aria-label="Marcar ${descricao}"]`));
const escolha = (t) => [...janela().querySelectorAll('[role="radio"], button')].find((b) => nome(b) === t || b.textContent.trim() === t);

const BOLETO = { id: 'a1', tipo: 'boleto', nome: 'aluguel.pdf', path: 'tenants/acad/pagar/aluguel/a1.pdf', contentType: 'application/pdf' };
const pdf = (nomeDoPdf = 'conta.pdf', tipo = 'application/pdf') => new File(['%PDF'], nomeDoPdf, { type: tipo });
const escolherArquivo = (arquivo) => act(async () => {
  const campo = janela().querySelector('input[type="file"]');
  Object.defineProperty(campo, 'files', { value: [arquivo], configurable: true });
  campo.dispatchEvent(new Event('change', { bubbles: true }));
});

describe('Contas a pagar', () => {
  it('abre nos números, no calendário do mês e no que pede atenção', async () => {
    await montar();
    expect(document.querySelector('h1').textContent).toBe('Contas a pagar');
    // 7 dias contando hoje: o aluguel e a primeira parcela da esteira.
    for (const t of ['R$ 12.500,00', 'R$ 840,00', 'R$ 310,00']) expect(texto()).toContain(t);
    expect(titulos()).toEqual(['Atrasadas', 'Próximos 7 dias', 'janeiro em resumo']);
    expect(document.querySelectorAll('[data-dia]')).toHaveLength(31);
    expect(dia(HOJE).getAttribute('aria-label')).toContain('hoje');
    expect(botao('Consultor')).toBeNull();
  });

  it('o dia escolhido mostra as contas dele, e Fechar devolve o foco ao calendário', async () => {
    await montar();
    await clicar(dia('2027-01-08'));
    expect(titulos()[0]).toContain('8 de janeiro');
    expect(texto()).toContain('Nova conta neste dia');
    await clicar(botao('Fechar o dia'));
    expect(titulos()[0]).toBe('Atrasadas');
    expect(document.activeElement).toBe(dia('2027-01-08'));
  });

  it('paga uma conta com juros, só depois de dizer como foi pago', async () => {
    await montar();
    await clicar(botao('Pagar Luz'));
    expect(botao('Confirmar', janela()).getAttribute('aria-disabled')).toBe('true');
    await digitar(janela().querySelector('input[inputmode="numeric"]'), '85000');
    expect(limpo(janela())).toContain('R$ 10,00');
    await clicar(escolha('Pix'));
    await clicar(botao('Confirmar R$', janela()));
    expect(w.pagarContas).toHaveBeenCalledTimes(1);
    expect(w.pagarContas.mock.calls[0][0]).toMatchObject({ contas: [{ id: 'luz' }], pagoCentavos: 85000, forma: 'Pix', data: HOJE });
    expect(janela()).toBeNull();
  });

  it('várias de uma vez: fechar a janela mantém as marcas, e pagar tira só as pagas', async () => {
    await montar();
    await marcar('Luz');
    await marcar('Aluguel');
    expect(texto()).toContain('2 contas marcadas · R$ 12.840,00');
    const abrir = () => clicar([...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Pagar' && !b.getAttribute('aria-label')));
    await abrir();
    await clicar(botao('Voltar', janela()));
    expect(texto()).toContain('2 contas marcadas');
    // Pagar uma pela linha não desmarca a outra.
    await clicar(botao('Pagar Luz'));
    await clicar(escolha('Boleto'));
    await clicar(botao('Confirmar R$', janela()));
    expect(texto()).toContain('1 conta marcada · R$ 12.000,00');
    await abrir();
    await clicar(escolha('Pix'));
    await clicar(botao('Confirmar R$', janela()));
    expect(texto()).not.toContain('marcada');
  });

  it('a falha ao gravar fica na janela, com o que a pessoa escolheu', async () => {
    w.pagarContas.mockRejectedValueOnce(Object.assign(new Error('Essa conta mudou. Feche e abra de novo.'), { code: 'mudou' }));
    await montar();
    await clicar(botao('Pagar Luz'));
    await clicar(escolha('Pix'));
    await clicar(botao('Confirmar R$', janela()));
    expect(limpo(janela())).toContain('Essa conta mudou.');
    expect(toast.success).not.toHaveBeenCalled();
  });

  it('a conta nova diz o que falta, e Lançar e pagar abre o pagamento dela', async () => {
    await montar();
    await clicar(botao('Nova conta'));
    // Um passo por vez: o Continuar só anda com o passo preenchido.
    await clicar(botao('Continuar', janela()));
    expect(janela().querySelector('[data-campo="valor"]')).toBeNull();
    expect(limpo(janela())).toContain('Diga o que é a conta.');
    await digitar(janela().querySelector('[data-campo="descricao"]'), 'Contador');
    await clicar(escolha('Administrativo'));
    await clicar(botao('Continuar', janela()));
    await digitar(janela().querySelector('[data-campo="valor"]'), '15000');
    await digitar(janela().querySelector('input[type="date"]'), '2027-01-20');
    await clicar(botao('Continuar', janela()));
    expect(w.lancarConta).not.toHaveBeenCalled();
    await clicar(botao('Lançar e pagar', janela()));
    expect(w.lancarConta.mock.calls[0][0].rascunho).toMatchObject({ descricao: 'Contador', categoriaId: 'administrativo', vencimento: '2027-01-20', repete: 'uma' });
    expect(limpo(janela())).toContain('Marcar como paga');
    expect(limpo(janela())).toContain('Contador');
  });

  it('a parcela em aberto cancela só ela ou as próximas junto, com motivo', async () => {
    w.cancelarContas.mockResolvedValue(3);
    await montar();
    await clicar([...document.querySelectorAll('button[aria-expanded]')].find((b) => b.textContent.includes('Esteira')));
    await clicar(botao('Cancelar conta'));
    await clicar(botao('Esta e 2 próximas', janela()));
    expect(botao('Cancelar 3 parcelas', janela()).getAttribute('aria-disabled')).toBe('true');
    await digitar(janela().querySelector('[data-campo="motivo"]'), 'Compra desfeita');
    await clicar(botao('Cancelar 3 parcelas', janela()));
    const pedido = w.cancelarContas.mock.calls[0][0];
    expect(pedido).toMatchObject({ conta: { id: 'e1' }, motivo: 'Compra desfeita' });
    expect(pedido.proximas.map((c) => c.id)).toEqual(['e2', 'e3']);
  });

  it('o pagamento se desfaz com motivo, pela conta paga', async () => {
    await montar({ url: '?sit=pagas' });
    await clicar([...document.querySelectorAll('button[aria-expanded]')].find((b) => b.textContent.includes('Água')));
    expect(texto()).toContain('10/01/2027, Pix, por Ana');
    await clicar(botao('Desfazer pagamento'));
    await digitar(janela().querySelector('[data-campo="motivo"]'), 'Marquei a errada');
    await clicar(botao('Desfazer pagamento', janela()));
    expect(w.desfazerPagamento.mock.calls[0][0]).toMatchObject({ conta: { id: 'agua' }, motivo: 'Marquei a errada' });
  });

  it('quem só vê não lança, não paga e não cancela', async () => {
    await montar({ appUser: comPerfil(ACTIONS.PAGAR_VER) });
    expect(texto()).toContain('Aluguel');
    await clicar([...document.querySelectorAll('button[aria-expanded]')].find((b) => b.textContent.includes('Aluguel')));
    for (const t of ['Nova conta', 'Cadastros', 'Pagar', 'Editar', 'Cancelar conta']) expect(botao(t), t).toBeNull();
    expect(document.querySelector('[role="checkbox"]')).toBeNull();
  });

  it('a conta de todo mês leva o fornecedor sugerido, com a categoria e o Pix dele', async () => {
    await montar();
    await clicar(botao('Nova conta'));
    await digitar(janela().querySelector('[data-campo="descricao"]'), 'Luz da unidade nova');
    const paraQuem = janela().querySelector('input[placeholder^="Imobiliária"]');
    await act(async () => { paraQuem.focus(); });
    await digitar(paraQuem, 'comp');
    await clicar(botao('Companhia de Luz', janela()));
    await clicar(botao('Continuar', janela()));
    await clicar(escolha('Todo mês'));
    await digitar(janela().querySelector('[data-campo="valor"]'), '90000');
    await digitar(janela().querySelector('input[type="date"]'), '2027-01-20');
    await clicar(botao('Continuar', janela()));
    await clicar(botao('Lançar todo mês', janela()));
    expect(w.lancarConta.mock.calls[0][0].rascunho).toMatchObject({ repete: 'mensal', fornecedorId: 'f1', categoriaId: 'utilidades', pix: 'luz@exemplo.com' });
  });

  it('a estimada pede o valor da conta que chegou, e a confirmação tira a estimativa', async () => {
    s.contas = [{ ...LUZ, valorEstimado: true, recorrenciaId: 'm2' }];
    await montar();
    await clicar([...document.querySelectorAll('button[aria-expanded]')].find((b) => b.textContent.includes('Luz')));
    await clicar(botao('Confirmar o valor'));
    expect(limpo(janela())).toContain('A estimativa era R$ 840,00.');
    expect(botao('Confirmar', janela()).getAttribute('aria-disabled')).toBe('true');
    await digitar(janela().querySelector('input[inputmode="numeric"]'), '91234');
    await clicar(botao('Confirmar', janela()));
    expect(w.editarConta.mock.calls[0][0]).toMatchObject({ conta: { id: 'luz' }, rascunho: { valor: '912,34', estimado: false } });
  });

  it('os cadastros desligam a conta de todo mês e mudam o nome da categoria', async () => {
    await montar();
    await clicar(botao('Cadastros'));
    expect(limpo(janela())).toContain('Ligadas, somam R$ 12.000,00 por mês.');
    await clicar(janela().querySelector('[role="switch"][aria-label="Aluguel: ligado"]'));
    expect(cad.ligarModelo.mock.calls[0][0]).toMatchObject({ modelo: { id: 'm1' }, ativo: false, hoje: HOJE });
    const aba = [...janela().querySelectorAll('[role="tab"]')].find((a) => a.textContent === 'Categorias');
    await act(async () => { aba.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0 })); });
    await clicar(botao('Editar Pessoal', janela()));
    // O nome repetido não grava.
    await digitar(janela().querySelector('form input'), 'Ocupação');
    await clicar(botao('Salvar', janela()));
    expect(cad.salvarCategorias).not.toHaveBeenCalled();
    await digitar(janela().querySelector('form input'), 'Equipe');
    await clicar(botao('Salvar', janela()));
    expect(cad.salvarCategorias.mock.calls[0][0].categorias).toContainEqual(expect.objectContaining({ id: 'pessoal', nome: 'Equipe', ativa: true }));
  });

  it('quem lança sem mexer nas categorias não vê a aba delas', async () => {
    await montar({ appUser: comPerfil(ACTIONS.PAGAR_VER, ACTIONS.PAGAR_LANCAR) });
    await clicar(botao('Cadastros'));
    expect([...janela().querySelectorAll('[role="tab"]')].map((a) => a.textContent)).toEqual(['Todo mês', 'Fornecedores']);
  });

  it('o arquivo se anexa, abre e se tira pela conta', async () => {
    s.contas = [{ ...ALUGUEL, anexos: [BOLETO] }];
    await montar();
    await clicar([...document.querySelectorAll('button[aria-expanded]')].find((b) => b.textContent.includes('Aluguel')));
    await clicar(botao('Boleto ou contaaluguel.pdf'));
    expect(arq.abrirAnexo.mock.calls[0][0]).toMatchObject({ conta: { id: 'aluguel' }, anexo: { id: 'a1' } });
    await clicar(botao('Anexar arquivo'));
    expect(botao('Anexar', janela()).disabled || botao('Anexar', janela()).getAttribute('aria-disabled') === 'true').toBe(true);
    await escolherArquivo(pdf('planilha.xls', 'application/vnd.ms-excel'));
    expect(limpo(janela())).toContain('PDF');
    expect(limpo(janela())).not.toContain('planilha.xls');
    await escolherArquivo(pdf());
    await clicar(escolha('Nota fiscal'));
    await clicar(botao('Anexar', janela()));
    expect(arq.anexarNaConta.mock.calls[0][0]).toMatchObject({ conta: { id: 'aluguel' }, tipo: 'nota', arquivo: { name: 'conta.pdf' } });
    await clicar(botao('Tirar Boleto ou conta'));
    await clicar(botao('Tirar arquivo', janela()));
    expect(arq.tirarAnexo.mock.calls[0][0]).toMatchObject({ conta: { id: 'aluguel' }, anexo: { id: 'a1' } });
  });

  it('quem só vê abre o arquivo, e não anexa nem tira', async () => {
    s.contas = [{ ...ALUGUEL, anexos: [BOLETO] }];
    await montar({ appUser: comPerfil(ACTIONS.PAGAR_VER) });
    await clicar([...document.querySelectorAll('button[aria-expanded]')].find((b) => b.textContent.includes('Aluguel')));
    expect(botao('Boleto ou contaaluguel.pdf')).not.toBeNull();
    expect(botao('Anexar arquivo')).toBeNull();
    expect(botao('Tirar Boleto ou conta')).toBeNull();
  });

  it('o comprovante escolhido no pagamento sobe depois de a conta ser paga', async () => {
    await montar();
    await clicar(botao('Pagar Luz'));
    await clicar(escolha('Pix'));
    await escolherArquivo(pdf('pix.pdf'));
    await clicar(botao('Confirmar R$', janela()));
    expect(arq.anexarOuAvisar.mock.calls[0][0]).toMatchObject({ conta: { id: 'luz' }, tipo: 'comprovante', arquivo: { name: 'pix.pdf' } });
    expect(w.pagarContas.mock.invocationCallOrder[0]).toBeLessThan(arq.anexarOuAvisar.mock.invocationCallOrder[0]);
  });

  it('a leitura que falhou avisa, e nunca mostra zero', async () => {
    s.erro = true;
    s.entrou = null;
    await montar();
    expect(document.querySelector('[role="alert"]').textContent).toContain('Não deu para ler as contas a pagar');
    expect(texto()).not.toContain('R$ 0,00');
    expect(texto()).not.toContain('Nenhuma conta lançada');
  });

  const resumo = () => document.querySelector('[aria-label="O mês em resumo"]');
  const recebida = (id, valorCentavos, extra) => ({ id, leadId: 'l', status: 'pago', valorCentavos, recebimento: { valorCentavos, forma: 'Pix', data: '2027-01-10', taxaCentavos: 0, ...extra } });

  it('o resumo do mês desconta a taxa do que entrou e as contas pagas', async () => {
    s.entrou = [recebida('t1', 100000, { taxaCentavos: 3000, forma: 'Cartão de crédito' }), recebida('t2', 50000)];
    await montar();
    const t = limpo(resumo());
    expect(t).toContain('janeiro em resumo');
    expect(t).toContain('já sem a taxa do cartãoR$ 1.470,00');
    expect(t).toContain('contas pagasR$ 310,00');
    expect(t).toContain('Saldo das contas lançadasR$ 1.160,00');
    expect(t).toContain('Não é o lucro nem o saldo do banco');
  });

  it('sem uma das pontas o saldo é um traço, nunca zero', async () => {
    s.entrou = null;
    await montar();
    expect(limpo(resumo())).toContain('Saldo das contas lançadas—');
    expect(limpo(resumo())).not.toContain('R$ 0,00');
  });

  it('quem vê só os seus recebimentos, e o mês que não começou, não têm resumo', async () => {
    const so = comPerfil(ACTIONS.PAGAR_VER);
    await montar({ appUser: { ...so, acesso: { ...so.acesso, alcance: { financeiro: 'meu' } } } });
    expect(resumo()).toBeNull();
    await act(async () => { root.unmount(); });
    document.body.innerHTML = '';
    await montar({ url: '?mes=2027-02' });
    expect(resumo()).toBeNull();
  });
});

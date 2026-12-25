// @vitest-environment jsdom
// O STRONIX Fit nas telas do Financeiro (Johnny, 25/12/2026): a aba da STRONIX
// Academia e a das outras academias, a ficha do aluno e o recebimento, que só se
// olha. Quem assina e as mensalidades são dublês.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createElement as h, act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };

const s = vi.hoisted(() => ({ fit: null, erro: '', titulos: [], perguntou: null, tentar: null }));
vi.mock('../../hooks/useFitDaAcademia.js', () => ({ useFitDaAcademia: ({ active }) => { s.perguntou = active; return active ? { fit: s.fit, erro: s.erro, tentar: s.tentar } : { fit: null, erro: '', tentar: s.tentar }; } }));
vi.mock('../../hooks/useTitulosDoFit.js', () => ({ useTitulosDoFit: ({ active }) => (active ? s.titulos : null) }));
vi.mock('../../hooks/useLeadsPorId.js', () => ({ useLeadsPorId: ({ ids }) => new Map(ids.map((id) => [id, { id, name: 'Camila Ribeiro', whatsapp: '51999990001' }])) }));
vi.mock('../financeiro/comprovantesWrites.js', () => ({ buscarComprovanteDoTitulo: vi.fn(async () => null), gerarComprovante: vi.fn() }));
vi.mock('../../components/profile/ReferrerPicker.jsx', () => ({ ReferrerPicker: () => null }));
vi.mock('../../hooks/useNotas.js', () => ({ useNotasDoLead: () => ({ notas: null, erro: false }) }));

const { ToastContext } = await import('../../contexts/ToastContext.jsx');
const { LeadProfileContext } = await import('../../contexts/LeadProfileContext.jsx');
const { GeneralConfigContext } = await import('../../contexts/GeneralConfigContext.jsx');
const { FitAba } = await import('../../views/financeiro/FitAba.jsx');
const { FinanceiroTab } = await import('../../components/profile/financeiro/FinanceiroTab.jsx');
const { VerRecebimentoModal } = await import('../../modals/VerRecebimentoModal.jsx');

const GESTOR = { id: 'g', name: 'Johnny', role: 'admin', tenantId: 'acad', tenantCoach: true };
const toast = { show: vi.fn(), success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn(), dismiss: vi.fn() };
const assinante = (leadId, nome, situacao, over = {}) => ({ leadId, nome, situacao, desde: '2026-12-01', saiuEm: null, ate: '2027-01-08', ...over });
const LISTA = [
  assinante('l2', 'Fernanda Nunes', 'pagando'),
  assinante('l1', 'Camila Ribeiro', 'recusado', { ate: null }),
  assinante('l3', 'Gustavo Rocha', 'teste', { ate: '2026-12-27' }),
  assinante('l4', 'Caio Schmidt', 'cancelou', { saiuEm: '2026-12-08', ate: '2026-12-08' }),
];
const mensalidade = { id: 'fit-ch_1', leadId: 'l2', contratoId: null, origem: 'fit', rotulo: 'STRONIX Fit', descricao: 'Mensalidade do aplicativo', ordem: 202612, status: 'pago', valorCentavos: 3990, vencimento: '2026-12-08', recebimento: { valorCentavos: 3990, forma: 'Cartão de crédito', vezesCartao: 1, data: '2026-12-08', porNome: 'STRONIX Fit', taxaCentavos: 226 } };

let root = null;
async function montar(filho) {
  root = createRoot(document.body.appendChild(document.createElement('div')));
  await act(async () => {
    root.render(h(MemoryRouter, null, h(ToastContext.Provider, { value: toast }, h(LeadProfileContext.Provider, { value: { leadHref: (id) => `/acad/ficha/${id}`, openProfile: () => {}, from: null } },
      h(GeneralConfigContext.Provider, { value: { contratos: [] } }, filho)))));
  });
}
afterEach(async () => {
  await act(async () => { root?.unmount(); });
  root = null; document.body.innerHTML = '';
  Object.assign(s, { fit: null, erro: '', titulos: [], perguntou: null, tentar: null });
});
const texto = () => document.body.textContent;
const botao = (inicio) => [...document.body.querySelectorAll('button')].find((b) => b.textContent.trim().startsWith(inicio) || b.getAttribute('aria-label') === inicio);
const clicar = async (el) => { await act(async () => { el.click(); }); };
const aba = (over = {}) => montar(h(FitAba, { db: {}, appUser: GESTOR, active: true, hoje: '2026-12-20', mes: '2026-12', onMes: vi.fn(), filtro: 'todos', onFiltro: vi.fn(), contratos: [], ...over }));

describe('a aba na STRONIX Academia', () => {
  it('mostra o que entrou, quem assina e o que cada um já pagou, com o recusado primeiro', async () => {
    Object.assign(s, { fit: { ligada: true, casa: true, assinantes: LISTA }, titulos: [mensalidade] });
    await aba();
    expect(texto()).toContain('Entrou em dezembro');
    expect(texto()).toContain('1 mensalidade · líquido R$ 37,64');
    expect(texto()).toContain('1 pagando, 1 no teste e 1 com o cartão recusado');
    expect(texto()).toContain('sem pagar nada, ainda no teste');
    const linhas = [...document.querySelectorAll('tbody tr')].map((l) => l.textContent);
    expect(linhas[0]).toContain('Camila Ribeiro');
    expect(linhas[1]).toContain('R$ 39,90');
    expect(linhas[3]).toContain('Usou só o teste');
  });

  it('só quem teve o cartão recusado tem o Conversar', async () => {
    s.fit = { ligada: true, casa: true, assinantes: LISTA };
    await aba();
    const comBotao = [...document.querySelectorAll('tbody tr')].filter((l) => l.querySelector('button'));
    expect(comBotao.map((l) => l.textContent.includes('Camila'))).toEqual([true]);
  });

  it('o filtro vai ao endereço, e o mês não passa de hoje nem de antes do Fit', async () => {
    s.fit = { ligada: true, casa: true, assinantes: LISTA };
    const onFiltro = vi.fn(); const onMes = vi.fn();
    await aba({ onFiltro, onMes, filtro: 'teste', mes: '2027-05' });
    expect(document.querySelectorAll('tbody tr')).toHaveLength(1);
    await clicar(botao('Cancelou'));
    expect(onFiltro).toHaveBeenCalledWith('cancelou');
    expect(texto()).toContain('Dezembro de 2026');
    await clicar(botao('Próximo mês')); await clicar(botao('Mês anterior'));
    expect(onMes).not.toHaveBeenCalled();
  });

  it('com as mensalidades por ler, não diz que ninguém pagou', async () => {
    Object.assign(s, { fit: { ligada: true, casa: true, assinantes: LISTA }, titulos: null });
    await aba();
    expect(texto()).toContain('Lendo…');
    expect(texto()).not.toContain('sem pagar nada');
    expect(texto()).not.toContain('Usou só o teste');
  });
});

describe('a aba nas outras academias', () => {
  it('só quem assina: nenhum valor, nenhum cartão recusado, e o aviso de que o dinheiro não é da academia', async () => {
    s.fit = { ligada: true, casa: false, assinantes: LISTA.filter((a) => a.situacao !== 'recusado') };
    await aba();
    expect(texto()).toContain('Alunos assinando');
    expect(texto()).toContain('Esse valor não entra no faturamento, na meta nem no caixa da academia.');
    expect(texto()).not.toContain('Cartão recusado');
    expect(texto()).not.toContain('Já pagou');
    expect(texto()).not.toContain('Entrou em');
  });
});

describe('sem lista para mostrar', () => {
  it('carregando, falha com Tentar de novo, e ninguém assinando', async () => {
    await aba();
    expect(texto()).toContain('Vendo quem assina…');
    await act(async () => { root.unmount(); });
    Object.assign(s, { erro: 'O STRONIX Coach não respondeu.', tentar: vi.fn() });
    await aba();
    await clicar(botao('Tentar de novo'));
    expect(s.tentar).toHaveBeenCalled();
    await act(async () => { root.unmount(); });
    Object.assign(s, { erro: '', fit: { ligada: false, casa: true, assinantes: [] } });
    await aba();
    expect(texto()).toContain('A venda do STRONIX Fit ainda não abriu');
  });
});

describe('na ficha e no recebimento', () => {
  const ficha = (over = {}) => montar(h(FinanceiroTab, { db: {}, lead: { id: 'l2', name: 'Fernanda Nunes' }, appUser: GESTOR, titulos: [mensalidade], contratos: [], agora: new Date(Date.UTC(2026, 11, 20, 15)), ativo: true, ...over }));

  it('o gestor vê a assinatura e a mensalidade, fora das avulsas', async () => {
    s.fit = { ligada: true, casa: true, assinantes: LISTA };
    await ficha();
    expect(texto()).toContain('STRONIX Fit · R$ 39,90 por mês');
    expect(texto()).toContain('Próxima cobrança em 08/01');
    expect(texto()).toContain('Mensalidade');
    expect(texto()).toContain('Dezembro');
    expect(texto()).not.toContain('Avulsas');
  });

  it('o consultor não pergunta quem assina, mas vê a mensalidade que o aluno pagou', async () => {
    s.fit = { ligada: true, casa: true, assinantes: LISTA };
    await ficha({ appUser: { ...GESTOR, id: 'c', role: 'consultant' } });
    expect(s.perguntou).toBe(false);
    expect(texto()).toContain('STRONIX Fit · R$ 39,90 por mês');
    expect(texto()).not.toContain('Próxima cobrança');
  });

  it('aluno sem parcela nenhuma que assina o Fit em outra academia: o aviso, sem valor recebido', async () => {
    s.fit = { ligada: true, casa: false, assinantes: LISTA };
    await ficha({ titulos: [] });
    expect(texto()).toContain('Assinando');
    expect(texto()).toContain('Esse valor não entra nas contas da academia.');
  });

  it('o recebimento da mensalidade só se olha: não desfaz nem emite comprovante', async () => {
    await montar(h(VerRecebimentoModal, { db: {}, lead: { id: 'l2', name: 'Fernanda Nunes' }, appUser: GESTOR, titulo: mensalidade, titulos: [mensalidade], contrato: null, onClose: vi.fn(), onDone: vi.fn(), agora: new Date(Date.UTC(2026, 11, 20, 15)) }));
    expect(texto()).toContain('Quem cobra e devolve é o aplicativo, pela Stripe.');
    expect(texto()).not.toContain('Gerar comprovante');
    expect(texto()).not.toContain('Preencher');
    expect(document.querySelector('[aria-haspopup="menu"]')).toBeNull();
  });
});

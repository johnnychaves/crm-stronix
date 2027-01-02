// @vitest-environment jsdom
// A aba Notas fiscais montada no Financeiro (spec 2026-12-16-nota-fiscal-design,
// etapa 3): só existe com a emissão ligada alguma vez, mostra o que precisa de
// alguém com o número na aba, e cada botão pede a ação certa ao servidor. As
// leituras, as janelas e o servidor são dublês.
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { createElement as h, act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };

const s = vi.hoisted(() => ({ doMes: [], pendentes: [], erro: false, pagos: [], responder: null }));
vi.mock('../../hooks/useContasPagar.js', () => ({
  useContasPagasNoDia: vi.fn(() => ({ contas: [], erro: false })), useCategoriasDoPagar: () => ({ categorias: [], pronta: true, erro: false }),
}));
vi.mock('../../hooks/useTitulosFinanceiro.js', () => {
  const vazio = () => ({ titulos: [], erro: false });
  return { useTitulosVencidos: vazio, useTitulosAbertosEntre: vazio, useTitulosPagosNoDia: vazio, useTitulosCriadosEntre: vazio, useTitulosComLink: vazio, useTitulosDosContratos: vazio, useTotaisAReceber: () => ({ centavos: 0, qtd: 0 }) };
});
vi.mock('../../hooks/useTitulosPagosDoMes.js', () => ({ useTitulosPagosDoMes: vi.fn(() => s.pagos) }));
vi.mock('../../hooks/useNotas.js', () => ({
  useNotasDoMes: vi.fn(({ active }) => ({ notas: active && !s.erro ? s.doMes : null, erro: s.erro })),
  useNotasPendentes: vi.fn(({ active }) => ({ notas: active ? s.pendentes : null, erro: false })),
  useNotasDoLead: () => ({ notas: null, erro: false }),
}));
vi.mock('../../hooks/useLeadsPorId.js', () => ({ useLeadsPorId: () => new Map([['l1', { id: 'l1', name: 'Carla Menezes' }], ['l2', { id: 'l2', name: 'Diego Ramos' }]]) }));
vi.mock('../../hooks/useLeadTitulos.js', () => ({ useLeadTitulos: () => ({ titulos: null, erro: false }) }));
vi.mock('../../hooks/useMinuteClock.js', () => ({ useMinuteClock: () => new Date(Date.UTC(2026, 11, 22, 15, 0)), useFrozenWhileIdle: (n) => n }));
vi.mock('../../modals/NovaCobrancaModal.jsx', () => ({ NovaCobrancaModal: () => null }));
vi.mock('../csvExport.js', async (orig) => ({ ...(await orig()), baixarArquivo: vi.fn() }));
vi.mock('../notaFiscalApi.js', async (orig) => ({ ...(await orig()), pedirNota: vi.fn(async (...a) => s.responder(...a)) }));

const { pedirNota } = await import('../notaFiscalApi.js');
const { baixarArquivo } = await import('../csvExport.js');
const hooks = await import('../../hooks/useNotas.js');
const { ToastContext } = await import('../../contexts/ToastContext.jsx');
const { LeadProfileContext } = await import('../../contexts/LeadProfileContext.jsx');
const { GeneralConfigContext } = await import('../../contexts/GeneralConfigContext.jsx');
const { configNotaFiscal } = await import('../notaFiscal/config.js');
const { FinanceiroView } = await import('../../views/financeiro/FinanceiroView.jsx');

const toast = { show: vi.fn(), success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn(), dismiss: vi.fn() };
const PERFIL = { openProfile: () => {}, leadHref: (id) => `/acad/ficha/${id}`, from: 'financeiro' };
const CONTRATOS = [{ id: 'k1', leadId: 'l1', planName: 'Clube+ Flow', consultantId: 'u1' }, { id: 'k2', leadId: 'l2', planName: 'Clube+ Start', consultantId: 'u2' }];
const USERS = [{ id: 'u1', name: 'Ana Souza', role: 'consultant', authUid: 'uid1' }, { id: 'u2', name: 'Bruno Lima', role: 'consultant', authUid: 'uid2' }];
const GESTOR = { id: 'g', name: 'Johnny', role: 'admin', tenantId: 'acad', tenantModules: ['faltosos'] };
const LIGADA = configNotaFiscal({ notaFiscal: { ligada: true, desde: '2026-12-01', cnpj: '11222333000181', codigoTributacao: '060401', formas: { Dinheiro: 'nao' } } });
const nota = (id, over = {}) => ({
  id, leadId: 'l1', nome: 'Carla Menezes', contratoId: 'k1', plano: 'Clube+ Flow', parcela: '3 de 10', comprovanteId: `c-${id}`, tituloIds: [`t-${id}`], parte: 1, partes: 1,
  valorCentavos: 27390, emitirEm: '2026-12-22', forma: 'Pix', status: 'autorizada', donoAuthUid: 'uid1', tomador: { nome: 'Carla Menezes', cpfFinal: '09', papel: 'aluno' },
  emissor: { numero: '482', pdfUrl: 'https://f/482.pdf', xmlUrl: 'https://f/482.xml' }, ...over,
});
const erroCpf = nota('e1', { status: 'erro', emissor: null, erro: { tipo: 'cadastro', mensagem: 'Falta o CPF do aluno.' } });
const espera1 = nota('w1', { leadId: 'l2', nome: 'Diego Ramos', contratoId: 'k2', status: 'aguardando', emissor: null, forma: 'Dinheiro' });
const espera2 = nota('w2', { leadId: 'l2', nome: 'Diego Ramos', contratoId: 'k2', status: 'aguardando', emissor: null, forma: 'Dinheiro', emitirEm: '2026-11-30' });

let root = null;
const onAba = vi.fn();
async function montar({ url = '/acad/financeiro/notas-fiscais', nf = LIGADA, ...props } = {}) {
  root = createRoot(document.body.appendChild(document.createElement('div')));
  await act(async () => {
    root.render(h(MemoryRouter, { initialEntries: [url] }, h(ToastContext.Provider, { value: toast }, h(LeadProfileContext.Provider, { value: PERFIL },
      h(GeneralConfigContext.Provider, { value: { contratos: CONTRATOS, financeiro: { notaFiscal: nf } } },
        h(FinanceiroView, { db: {}, appUser: GESTOR, usersList: USERS, listenersActive: true, aba: 'notas', onAba, ...props }))))));
  });
}
beforeEach(() => { Object.assign(s, { doMes: [nota('n1'), erroCpf, espera1], pendentes: [erroCpf, espera1, espera2], erro: false, pagos: [], responder: async () => ({ nota: { status: 'autorizada', numero: '500' } }) }); });
afterEach(async () => { await act(async () => { root?.unmount(); }); root = null; document.body.innerHTML = ''; vi.clearAllMocks(); });

const texto = () => document.body.textContent;
const aba = (nome) => [...document.querySelectorAll('[role="tab"]')].find((t) => t.textContent.startsWith(nome)) || null;
const precisam = () => document.querySelector('section[aria-labelledby="notas-voce"]');
const linha = (nome, i = 0) => [...precisam().querySelectorAll('li')].filter((l) => l.textContent.includes(nome))[i];
const botao = (inicio, dentro = document.body) => [...dentro.querySelectorAll('button, a')].find((b) => b.textContent.trim().startsWith(inicio)) || null;
const clicar = async (el) => { await act(async () => { el.click(); }); };
const abrirMenu = async (el) => { await act(async () => { el.focus(); el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); }); };
const item = (t) => [...document.querySelectorAll('[role="menuitem"]')].find((i) => i.textContent.trim() === t) || null;
const esperar = async () => { await act(async () => { await new Promise((r) => { setTimeout(r, 20); }); }); };

describe('aba Notas fiscais', () => {
  it('sem a emissão nunca ligada, a aba não existe, nada é lido e o endereço cai na Cobrar', async () => {
    await montar({ nf: configNotaFiscal(null) });
    expect(aba('Notas fiscais')).toBe(null);
    expect(aba('Cobrar').getAttribute('aria-selected')).toBe('true');
    expect(hooks.useNotasDoMes.mock.lastCall[0].active).toBe(false);
    expect(hooks.useNotasPendentes.mock.lastCall[0].active).toBe(false);
  });

  it('desligada depois de usada, a aba continua com o que saiu', async () => {
    await montar({ nf: { ...LIGADA, ligada: false } });
    expect(document.body.querySelector('h1').textContent).toBe('Notas fiscais');
    expect(texto()).toContain('Nº 482');
  });

  it('mostra o mês e as que precisam de alguém, também de outro mês', async () => {
    await montar();
    expect(precisam().querySelectorAll('li').length).toBe(3);
    expect(texto()).toContain('Dezembro de 2026');
    expect(linha('Carla').textContent).toContain('Falta o CPF do aluno.');
    expect(botao('Completar cadastro', linha('Carla')).getAttribute('href')).toBe('/acad/ficha/l1/cadastro');
    // A de novembro vem antes e diz o ano, porque a lista de baixo é a de dezembro.
    expect(linha('Diego', 0).textContent).toContain('30/11/2026');
  });

  it('Emitir e Tentar de novo pedem a nota ao servidor e dizem o resultado', async () => {
    await montar();
    await clicar(botao('Tentar de novo', linha('Carla')));
    expect(pedirNota).toHaveBeenCalledWith('nota-emitir', { notaId: 'e1' });
    expect(toast.success).toHaveBeenCalledWith('Nota nº 500 emitida.');
    s.responder = async () => ({ nota: { status: 'erro', erro: 'CPF inválido.' } });
    await clicar(botao('Emitir', linha('Diego', 1)));
    expect(toast.error).toHaveBeenCalledWith('A nota não saiu. CPF inválido.');
  });

  it('dois cliques seguidos mandam um pedido só', async () => {
    let soltar;
    s.responder = () => new Promise((r) => { soltar = () => r({ nota: { status: 'autorizada' } }); });
    await montar();
    await clicar(botao('Tentar de novo', linha('Carla')));
    await clicar(botao('Emitindo', linha('Carla')));
    expect(pedirNota).toHaveBeenCalledTimes(1);
    await act(async () => { soltar(); });
  });

  it('Emitir as que esperam vai uma por vez, pula a que outra pessoa já emitiu e para na recusa', async () => {
    await montar();
    s.responder = vi.fn().mockRejectedValueOnce(Object.assign(new Error('mudou'), { codigo: 'mudou' })).mockResolvedValueOnce({ nota: { status: 'processando' } });
    await clicar(botao('Emitir as 2 que esperam'));
    await esperar();
    expect(pedirNota.mock.calls.map(([, d]) => d.notaId)).toEqual(['w2', 'w1']);
    expect(toast.success).toHaveBeenCalledWith('1 nota foi para a prefeitura.');
    pedirNota.mockClear();
    s.responder = async () => { throw Object.assign(new Error('O emissor não aceitou a chave.'), { codigo: 'credencial' }); };
    await clicar(botao('Emitir as 2 que esperam'));
    await esperar();
    expect(pedirNota).toHaveBeenCalledTimes(1);
    expect(toast.error).toHaveBeenCalledWith('O emissor não aceitou a chave.');
  });

  it('o menu da emitida abre o PDF, envia ao aluno e cancela com motivo', async () => {
    window.open = vi.fn();
    s.pendentes = [];
    s.doMes = [nota('n1')];
    await montar();
    const menu = () => document.querySelector('[aria-label="Mais ações da nota de Carla Menezes"]');
    await abrirMenu(menu());
    await clicar(item('Abrir a nota (PDF)'));
    await esperar();
    expect(window.open).toHaveBeenCalledWith('https://f/482.pdf', '_blank', 'noopener,noreferrer');
    await abrirMenu(menu());
    await clicar(item('Enviar ao aluno'));
    await esperar();
    expect(pedirNota).toHaveBeenCalledWith('nota-email', { notaId: 'n1' });
    await abrirMenu(menu());
    await clicar(item('Cancelar nota'));
    await esperar();
    const janela = document.querySelector('[role="dialog"]');
    expect(janela.textContent).toContain('Cancelar a nota nº 482');
    await clicar([...janela.querySelectorAll('button, [role="radio"]')].find((b) => b.textContent.trim() === 'Dados errados'));
    s.responder = async () => ({ nota: { status: 'cancelada' } });
    await clicar(botao('Cancelar nota', janela));
    expect(pedirNota).toHaveBeenLastCalledWith('nota-cancelar', { notaId: 'n1', motivo: 'Dados errados' });
    expect(toast.success).toHaveBeenCalledWith('Nota cancelada.');
  });

  it('a recusa da prefeitura ao cancelamento aparece na janela', async () => {
    s.doMes = [nota('n1')]; s.pendentes = [];
    await montar();
    await abrirMenu(document.querySelector('[aria-label="Mais ações da nota de Carla Menezes"]'));
    await clicar(item('Cancelar nota'));
    await esperar();
    const janela = document.querySelector('[role="dialog"]');
    await clicar([...janela.querySelectorAll('button, [role="radio"]')].find((b) => b.textContent.trim() === 'Dados errados'));
    s.responder = async () => { throw new Error('O prazo para cancelar acabou.'); };
    await clicar(botao('Cancelar nota', janela));
    expect(document.querySelector('[role="dialog"]').textContent).toContain('O prazo para cancelar acabou.');
  });

  it('com Consultor escolhido, o bloco mostra só as dele', async () => {
    await montar({ url: '/acad/financeiro/notas-fiscais?resp=u1' });
    expect(precisam().querySelectorAll('li').length).toBe(1);
    expect(precisam().textContent).not.toContain('Diego');
  });

  it('Notas para o contador junta os XML num ZIP, com um pedido por vez', async () => {
    let soltar;
    s.responder = () => new Promise((ok) => { soltar = () => ok({ arquivos: [{ nome: 'nfse-482.xml', xml: '<x/>' }], faltaram: 0, total: 1, acabou: true, proximo: null, espera: false }); });
    await montar();
    await clicar(botao('Notas para o contador'));
    await clicar(botao('Juntando as notas'));
    expect(pedirNota.mock.calls).toEqual([['nota-xmls', { mes: '2026-12', depois: null }]]);
    await act(async () => { soltar(); });
    await esperar();
    expect(baixarArquivo.mock.calls.map((c) => [c[0], c[1].type])).toEqual([['notas-fiscais-2026-12.zip', 'application/zip']]);
    expect(toast.success).toHaveBeenCalledWith('A planilha e 1 XML foram no arquivo.');
    expect(botao('Notas para o contador')).not.toBe(null);
  });

  it('sem os XML, o contador leva a planilha e a tela diz por quê', async () => {
    s.responder = async () => { throw new Error('O emissor de notas não está conectado.'); };
    await montar();
    await clicar(botao('Notas para o contador'));
    await esperar();
    expect(baixarArquivo).toHaveBeenCalledTimes(1);
    expect(toast.error).toHaveBeenCalledWith('Só a planilha foi no arquivo, sem os XML. O emissor de notas não está conectado.');
  });

  it('com "Só os dele", a leitura pede só as da pessoa; sem Desfazer, não há Cancelar', async () => {
    const meu = { id: 'u1', name: 'Ana Souza', role: 'consultant', authUid: 'uid1', tenantId: 'acad', tenantModules: ['faltosos'],
      acesso: { perfilId: 'x', permissoes: ['tela.financeiro', 'fin.receber'], alcance: { financeiro: 'meu' }, versao: 1 } };
    s.doMes = [nota('n1')]; s.pendentes = [];
    await montar({ appUser: meu });
    expect(hooks.useNotasDoMes.mock.lastCall[0].dono).toBe('uid1');
    expect(hooks.useNotasPendentes.mock.lastCall[0].dono).toBe('uid1');
    await abrirMenu(document.querySelector('[aria-label="Mais ações da nota de Carla Menezes"]'));
    expect(item('Enviar ao aluno')).not.toBe(null);
    expect(item('Cancelar nota')).toBe(null);
  });

  it('diz quanto entrou sem nota pelo sistema', async () => {
    s.pagos = [{ id: 'p1', leadId: 'l1', contratoId: 'k1', status: 'pago', valorCentavos: 9000, recebimento: { valorCentavos: 9000, forma: 'Dinheiro', data: '2026-12-10' } }];
    await montar();
    expect(texto()).toContain('Outros R$ 90,00 entraram sem nota pelo sistema: dinheiro R$ 90,00.');
  });

  it('no meio da frase, a forma perde a maiúscula e a marca STRONIX Fit não', async () => {
    const pago = (id, forma, x) => ({ id, leadId: 'l1', contratoId: 'k1', status: 'pago', valorCentavos: 3990, recebimento: { valorCentavos: 3990, forma, data: '2026-12-10' }, ...x });
    s.pagos = [pago('p1', 'Dinheiro'), pago('fit-1', 'Cartão', { contratoId: null, origem: 'fit' })];
    await montar();
    expect(texto()).toContain('dinheiro R$ 39,90');
    expect(texto()).toContain('STRONIX Fit R$ 39,90');
  });

  it('a leitura que falha diz isso, sem fingir um mês vazio', async () => {
    s.erro = true;
    await montar();
    expect(texto()).toContain('Não deu para');
    expect(texto()).not.toContain('Nenhuma nota aqui');
  });
});

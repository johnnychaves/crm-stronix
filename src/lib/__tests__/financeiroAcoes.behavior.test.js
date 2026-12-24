// @vitest-environment jsdom
// As ações da aba Financeiro (spec 2026-11-29-financeiro-do-cliente, seção
// 4), em jsdom: o Receber abre o pop-up, o gestor desfaz o recebimento com o
// motivo (e é barrado com o restante já pago) e cancela a parcela pelo menu
// da linha, e o foco volta à célula da linha quando o pop-up fecha. As
// gravações são dublês.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createElement as h, act } from 'react';
import { createRoot } from 'react-dom/client';
import { ToastContext } from '../../contexts/ToastContext.jsx';
import { desligado } from './fixtures/desligado.js';
import { abrirMenu as abrirMenuDoRecebimento, escolherNoMenu, gatilhoDoMenu } from './fixtures/menuDoRecebimento.js';

vi.mock('../financeiro/titulosWrites.js', () => ({
  receberTitulos: vi.fn(async () => {}),
  desfazerRecebimento: vi.fn(async () => {}),
  cancelarTitulo: vi.fn(async () => {}),
  trocarVencimento: vi.fn(async () => {}),
  renegociar: vi.fn(async () => ({})),
  lancarCobranca: vi.fn(async () => ({})),
  completarCartao: vi.fn(async () => ({ mudou: true })),
}));
vi.mock('../financeiro/comprovantesWrites.js', () => ({ buscarComprovanteDoTitulo: vi.fn(async () => null), gerarComprovante: vi.fn(async () => null) }));
// O relógio da aba (useMinuteClock) só vale sem o `agora` dos outros testes.
const relogio = vi.hoisted(() => ({ agora: new Date(Date.UTC(2031, 2, 10, 15, 0)) }));
vi.mock('../../hooks/useMinuteClock.js', () => ({ useMinuteClock: () => relogio.agora }));
vi.mock('../../components/profile/ReferrerPicker.jsx', () => ({ ReferrerPicker: () => null }));
const { desfazerRecebimento, cancelarTitulo, completarCartao } = await import('../financeiro/titulosWrites.js');
const { FinanceiroTab } = await import('../../components/profile/financeiro/FinanceiroTab.jsx');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const AGORA = new Date(Date.UTC(2026, 10, 29, 18, 0));
const toast = { show: vi.fn(), success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn(), dismiss: vi.fn() };
const lead = { id: 'l1', name: 'Mariana Souza' };
const gestor = { id: 'g1', name: 'Johnny', role: 'admin' };
const consultor = { id: 'c1', name: 'Bia', role: 'consultant' };
const contratos = [{ id: 'k1', planName: 'Clube+ Flow', value: 2988, parcelasRegra: 10, createdAt: new Date(2026, 8, 5) }];
const pago = { id: 't1', contratoId: 'k1', ordem: 0, rotulo: 'Entrada', valorCentavos: 24900, vencimento: '2026-09-05', status: 'pago', recebimento: { valorCentavos: 15000, forma: 'Pix', vezesCartao: null, data: '2026-09-05', porNome: 'Bia', restanteId: 't9' } };
const restante = { id: 't9', contratoId: 'k1', ordem: 0, rotulo: 'Restante', valorCentavos: 9900, vencimento: '2026-12-05', status: 'aberto', restanteDe: 't1' };
const aberta = { id: 't2', contratoId: 'k1', ordem: 1, rotulo: '1 de 10', valorCentavos: 27390, vencimento: '2026-12-10', status: 'aberto' };

let root = null;
async function montar(appUser, titulos = [pago, restante, aberta]) {
  const container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => {
    root.render(h(ToastContext.Provider, { value: toast }, h(FinanceiroTab, { titulos, contratos, db: {}, lead, appUser, agora: AGORA })));
  });
}
afterEach(async () => {
  await act(async () => { root?.unmount(); });
  root = null;
  document.body.innerHTML = '';
  vi.clearAllMocks();
});

const dialogo = () => document.body.querySelector('[role="dialog"]');
const botao = (texto, dentro = document.body) => [...dentro.querySelectorAll('button')].find((b) => b.textContent.trim() === texto) || null;
const clicar = async (el) => { await act(async () => { el.click(); }); };
const esperar = async () => { await act(async () => { await new Promise((r) => setTimeout(r, 20)); }); };
const setTexto = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set;
const escrever = async (texto) => {
  const area = dialogo().querySelector('textarea');
  await act(async () => { setTexto.call(area, texto); area.dispatchEvent(new Event('input', { bubbles: true })); });
};

describe('ações da aba Financeiro', () => {
  it('o Receber abre o pop-up novo com a parcela marcada e as outras em aberto do contrato na lista', async () => {
    await montar(consultor, [pago, restante, aberta, { ...aberta, id: 't3', contratoId: 'k2', rotulo: 'Outro' }]);
    await clicar(botao('Receber a parcela 1 de 10'));
    const t = dialogo().textContent;
    expect(t).toContain('Clube+ Flow');
    const caixa = (rotulo) => {
      const l = [...dialogo().querySelectorAll('label')].find((x) => x.textContent.trim().startsWith(rotulo));
      return l ? document.getElementById(l.htmlFor) : null;
    };
    expect(caixa('Parcela 1 de 10').getAttribute('aria-checked')).toBe('true');
    expect(caixa('Restante').getAttribute('aria-checked')).toBe('false');
    expect(caixa('Outro')).toBeNull();
    expect(caixa('Entrada')).toBeNull();
  });

  it('o consultor vê o recebimento, sem o Desfazer', async () => {
    await montar(consultor);
    await clicar(botao('Ver recebimento da parcela Entrada'));
    const t = dialogo().textContent;
    expect(t).toContain('R$ 150,00 de R$ 249,00');
    expect(t).toContain('Recebido porBia');
    expect(botao('Desfazer recebimento', dialogo())).toBeNull();
  });

  it('mostra os dados novos do recebimento e o CPF do titular só pelo final', async () => {
    const cartao = { ...pago, recebimento: { ...pago.recebimento, forma: 'Cartão de crédito', vezesCartao: 3, bandeira: 'Visa', autorizacao: '123456', nsu: '987654', obs: 'Pago no balcão', titularNome: 'Carlos Souza', titularCpf: '52998224725' } };
    await montar(consultor, [cartao, restante, aberta]);
    await clicar(botao('Ver recebimento da parcela Entrada'));
    const t = dialogo().textContent;
    expect(t).toContain('bandeira Visa');
    expect(t).toContain('Autorização e NSU123456 e 987654');
    expect(t).toContain('Pago no balcão');
    expect(t).toContain('Carlos Souza, CPF ***.***.***-25');
    expect(document.body.innerHTML).not.toContain('52998224725');
    expect(document.body.innerHTML).not.toContain('529.982.247');
  });

  it('recebimento antigo não ganha linhas vazias', async () => {
    await montar(consultor);
    await clicar(botao('Ver recebimento da parcela Entrada'));
    const t = dialogo().textContent;
    for (const r of ['Bandeira', 'Autorização', 'NSU', 'Detalhe', 'Cartão de', 'Observação']) expect(t).not.toContain(r);
  });

  it('no cartão sem autorização e NSU, avisa e deixa o consultor completar, para todas as parcelas do comprovante', async () => {
    const { buscarComprovanteDoTitulo } = await import('../financeiro/comprovantesWrites.js');
    buscarComprovanteDoTitulo.mockResolvedValueOnce({ id: 'cp1', codigo: 'REC-20260905-ABCD', tenantId: 'acad', tituloIds: ['t1', 't7'] });
    const cartao = { ...pago, recebimento: { ...pago.recebimento, forma: 'Cartão de débito', vezesCartao: 1, bandeira: 'Elo', autorizacao: null, nsu: null } };
    await montar({ ...consultor, authUid: 'u1' }, [cartao, restante, aberta]);
    await clicar(botao('Ver recebimento da parcela Entrada'));
    await esperar();
    const t = dialogo().textContent;
    expect(t).toContain('Autorização e NSUPreencher');
    await clicar(botao('Preencher autorização e NSU', dialogo()));
    expect(dialogo().textContent).toContain('Vale para todas as parcelas deste recebimento e para o comprovante.');
    const campo = (rotulo) => {
      const l = [...dialogo().querySelectorAll('label')].find((x) => x.textContent.trim() === rotulo);
      return document.getElementById(l.htmlFor);
    };
    const setInput = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
    for (const [rotulo, v] of [['Código de autorização', 'ab-12'], ['NSU', '7721 045']]) {
      const el = campo(rotulo);
      await act(async () => { setInput.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })); });
    }
    expect(campo('Código de autorização').value).toBe('AB12');
    expect(campo('NSU').value).toBe('7721045');
    await clicar(botao('Salvar', dialogo()));
    expect(completarCartao).toHaveBeenCalledWith(expect.objectContaining({ tituloIds: ['t1', 't7'], comprovanteId: 'cp1', autorizacao: 'AB12', nsu: '7721045' }));
  });

  it('sem conseguir ler o comprovante, o Salvar da autorização e do NSU fica travado e diz por quê', async () => {
    const { buscarComprovanteDoTitulo } = await import('../financeiro/comprovantesWrites.js');
    buscarComprovanteDoTitulo.mockRejectedValueOnce(new Error('unavailable'));
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const cartao = { ...pago, recebimento: { ...pago.recebimento, forma: 'Cartão de crédito', vezesCartao: 1, bandeira: 'Visa', autorizacao: null, nsu: null } };
    await montar({ ...consultor, authUid: 'u1' }, [cartao, restante, aberta]);
    await clicar(botao('Ver recebimento da parcela Entrada'));
    await esperar();
    await clicar(botao('Preencher autorização e NSU', dialogo()));
    const l = [...dialogo().querySelectorAll('label')].find((x) => x.textContent.trim() === 'NSU');
    const el = document.getElementById(l.htmlFor);
    const setInput = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
    await act(async () => { setInput.call(el, '123'); el.dispatchEvent(new Event('input', { bubbles: true })); });
    expect(dialogo().textContent).toContain('Não deu para ler o comprovante. Feche e abra de novo para salvar.');
    await clicar(botao('Salvar', dialogo()));
    expect(completarCartao).not.toHaveBeenCalled();
  });

  it('com os dois preenchidos, só o gestor tem o Corrigir', async () => {
    const cartao = { ...pago, recebimento: { ...pago.recebimento, forma: 'Cartão de crédito', bandeira: 'Visa', autorizacao: '123456', nsu: '987654' } };
    await montar(consultor, [cartao, restante, aberta]);
    await clicar(botao('Ver recebimento da parcela Entrada'));
    expect(gatilhoDoMenu()).toBeNull();
    await act(async () => { root.unmount(); });
    document.body.innerHTML = '';
    await montar(gestor, [cartao, restante, aberta]);
    await clicar(botao('Ver recebimento da parcela Entrada'));
    expect(await abrirMenuDoRecebimento()).toEqual(['Corrigir autorização e NSU', 'Desfazer recebimento']);
  });

  it('com só um dos dois preenchido, a janela mostra o que tem e oferece preencher o que falta', async () => {
    const cartao = { ...pago, recebimento: { ...pago.recebimento, forma: 'Cartão de crédito', vezesCartao: 1, bandeira: 'Visa', autorizacao: '123456', nsu: null } };
    await montar({ ...consultor, authUid: 'u1' }, [cartao, restante, aberta]);
    await clicar(botao('Ver recebimento da parcela Entrada'));
    expect(dialogo().textContent).toContain('Autorização123456');
    expect(dialogo().textContent).toContain('NSUPreencher');
  });

  it('o gestor desfaz o recebimento com o motivo, e o restante em aberto é cancelado junto', async () => {
    await montar(gestor);
    await clicar(botao('Ver recebimento da parcela Entrada'));
    await escolherNoMenu('Desfazer recebimento');
    expect(dialogo().textContent).toContain('O restante de R$ 99,00, ainda em aberto, é cancelado junto.');
    const confirmar = botao('Desfazer recebimento', dialogo());
    expect(desligado(confirmar)).toBe(true);
    await escrever('Pix devolvido');
    await clicar(botao('Desfazer recebimento', dialogo()));
    expect(desfazerRecebimento).toHaveBeenCalledTimes(1);
    expect(desfazerRecebimento.mock.calls[0][0]).toMatchObject({ titulo: { id: 't1' }, motivo: 'Pix devolvido' });
    await esperar();
    expect(dialogo()).toBeNull();
    expect(document.activeElement?.dataset?.acaoTitulo).toBe('t1');
  });

  it('com o restante já pago, o Desfazer fica desligado e diz o que fazer antes', async () => {
    await montar(gestor, [pago, { ...restante, status: 'pago', recebimento: { valorCentavos: 9900, forma: 'Pix', data: '2026-11-20' } }, aberta]);
    await clicar(botao('Ver recebimento da parcela Entrada'));
    await escolherNoMenu('Desfazer recebimento');
    expect(desligado(botao('Desfazer recebimento', dialogo()))).toBe(true);
    expect(dialogo().querySelector('[role="status"]').textContent).toBe('Desfaça antes o recebimento do restante.');
  });

  it('o gestor cancela a parcela pelo menu da linha, com o motivo', async () => {
    await montar(gestor);
    const gatilho = document.body.querySelector('[aria-label="Mais ações da parcela 1 de 10"]');
    await act(async () => { gatilho.focus(); gatilho.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); });
    const item = [...document.body.querySelectorAll('[role="menuitem"]')].find((x) => x.textContent.includes('Cancelar parcela'));
    await clicar(item);
    await esperar();
    expect(dialogo().textContent).toContain('Cancelar parcela');
    expect(desligado(botao('Cancelar parcela', dialogo()))).toBe(true);
    await escrever('Lançada por engano');
    await clicar(botao('Cancelar parcela', dialogo()));
    expect(cancelarTitulo.mock.calls[0][0]).toMatchObject({ titulo: { id: 't2' }, motivo: 'Lançada por engano' });
  });

  const abrirMenu = async (rotulo) => {
    const gatilho = document.body.querySelector(`[aria-label="Mais ações da parcela ${rotulo}"]`);
    await act(async () => { gatilho.focus(); gatilho.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); });
  };
  const itens = () => [...document.body.querySelectorAll('[role="menuitem"]')].map((x) => x.textContent.trim());
  const item = (texto) => [...document.body.querySelectorAll('[role="menuitem"]')].find((x) => x.textContent.trim() === texto);

  it('o consultor tem Trocar vencimento e Renegociar, e o gestor também o Cancelar parcela', async () => {
    await montar(consultor);
    await abrirMenu('1 de 10');
    expect(itens()).toEqual(['Trocar vencimento', 'Renegociar']);
    await act(async () => { root?.unmount(); });
    document.body.innerHTML = '';
    await montar(gestor);
    await abrirMenu('1 de 10');
    expect(itens()).toEqual(['Trocar vencimento', 'Renegociar', 'Cancelar parcela']);
  });

  it('Trocar vencimento abre a janela da parcela', async () => {
    await montar(consultor);
    await abrirMenu('1 de 10');
    await clicar(item('Trocar vencimento'));
    await esperar();
    expect(dialogo().textContent).toContain('Trocar vencimento');
    expect(dialogo().textContent).toContain('10/12/2026');
  });

  it('Renegociar abre com a parcela clicada marcada e as outras em aberto do contrato', async () => {
    await montar(consultor);
    await abrirMenu('1 de 10');
    await clicar(item('Renegociar'));
    await esperar();
    expect(dialogo().textContent).toContain('Clube+ Flow');
    const caixa = (rotulo) => {
      const l = [...dialogo().querySelectorAll('label')].find((x) => x.textContent.trim().startsWith(rotulo));
      return l ? document.getElementById(l.htmlFor) : null;
    };
    expect(caixa('Parcela 1 de 10').getAttribute('aria-checked')).toBe('true');
    expect(caixa('Restante').getAttribute('aria-checked')).toBe('false');
  });

  it('a avulsa não tem Renegociar', async () => {
    const avulsa = { id: 'a1', contratoId: null, ordem: 1, rotulo: 'Avulsa', descricao: 'Reavaliação física', valorCentavos: 6900, vencimento: '2026-12-01', status: 'aberto' };
    await montar(consultor, [pago, restante, aberta, avulsa]);
    expect(document.body.textContent).toContain('Avulsas');
    await abrirMenu('Reavaliação física');
    expect(itens()).toEqual(['Trocar vencimento']);
  });

  it('o Ver recebimento e o Cancelar parcela da avulsa mostram a descrição, e não "Avulsa"', async () => {
    const paga = { id: 'a2', contratoId: null, ordem: 1, rotulo: 'Avulsa', descricao: 'Camiseta', valorCentavos: 5000, vencimento: '2026-11-20', status: 'pago', recebimento: { valorCentavos: 5000, forma: 'Pix', data: '2026-11-20', porNome: 'Bia' } };
    const avulsa = { id: 'a1', contratoId: null, ordem: 1, rotulo: 'Avulsa', descricao: 'Reavaliação física', valorCentavos: 6900, vencimento: '2026-12-01', status: 'aberto' };
    await montar(gestor, [paga, avulsa]);
    await clicar(botao('Ver recebimento da parcela Camiseta'));
    expect(dialogo().textContent).toContain('Camiseta');
    expect(dialogo().textContent).not.toContain('Avulsa');
    await clicar(botao('Fechar', dialogo()));
    await esperar();
    await abrirMenu('Reavaliação física');
    await clicar(item('Cancelar parcela'));
    await esperar();
    expect(dialogo().textContent).toContain('Reavaliação física');
    expect(dialogo().textContent).not.toContain('Avulsa');
  });

  it('Nova cobrança abre a janela com o cliente da ficha e devolve o foco ao botão', async () => {
    await montar(consultor);
    await clicar(botao('Nova cobrança'));
    expect(dialogo().textContent).toContain('Nova cobrança');
    expect(dialogo().textContent).toContain('Mariana Souza');
    await clicar(botao('Cancelar', dialogo()));
    await esperar();
    expect(document.activeElement?.textContent.trim()).toBe('Nova cobrança');
  });

  it('a janela aberta sobrevive à chegada da primeira parcela do cliente', async () => {
    // Sem parcela, a aba desenha o aviso vazio; o "Lançar e receber" grava a
    // primeira, a lista chega e a aba passa a desenhar a tabela. A janela não
    // pode ser montada de novo nessa troca, senão perde o Receber e o que foi digitado.
    await montar(consultor, []);
    await clicar(botao('Nova cobrança'));
    const campo = dialogo().querySelector('input[inputmode="numeric"]');
    const setInput = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
    await act(async () => { setInput.call(campo, '5000'); campo.dispatchEvent(new Event('input', { bubbles: true })); });
    await act(async () => {
      root.render(h(ToastContext.Provider, { value: toast }, h(FinanceiroTab, { titulos: [aberta], contratos, db: {}, lead, appUser: consultor, agora: AGORA })));
    });
    expect(dialogo()).not.toBeNull();
    expect(campo.isConnected).toBe(true);
    expect(campo.value).toBe('50,00');
  });

  it('o duplo clique no Desfazer grava uma vez só', async () => {
    await montar(gestor);
    await clicar(botao('Ver recebimento da parcela Entrada'));
    await escolherNoMenu('Desfazer recebimento');
    await escrever('Pix devolvido');
    const b = botao('Desfazer recebimento', dialogo());
    await act(async () => { b.click(); b.click(); });
    expect(desfazerRecebimento).toHaveBeenCalledTimes(1);
  });

  it('o Voltar do Desfazer leva o foco ao botão que abriu o motivo, e não ao body', async () => {
    await montar(gestor);
    await clicar(botao('Ver recebimento da parcela Entrada'));
    await escolherNoMenu('Desfazer recebimento');
    const area = dialogo().querySelector('textarea');
    expect(document.activeElement).toBe(area);
    await clicar(botao('Voltar', dialogo()));
    expect(area.isConnected).toBe(false);
    expect(document.activeElement).toBe(gatilhoDoMenu());
    await escolherNoMenu('Desfazer recebimento');
    expect(document.activeElement).toBe(dialogo().querySelector('textarea'));
  });

  it('o duplo clique no Cancelar parcela grava uma vez só', async () => {
    await montar(gestor);
    const gatilho = document.body.querySelector('[aria-label="Mais ações da parcela 1 de 10"]');
    await act(async () => { gatilho.focus(); gatilho.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); });
    await clicar([...document.body.querySelectorAll('[role="menuitem"]')].find((x) => x.textContent.includes('Cancelar parcela')));
    await esperar();
    await escrever('Lançada por engano');
    const b = botao('Cancelar parcela', dialogo());
    await act(async () => { b.click(); b.click(); });
    expect(cancelarTitulo).toHaveBeenCalledTimes(1);
  });

  it('a leitura que falhou diz isso, e não "Nenhuma parcela lançada"', async () => {
    const container = document.body.appendChild(document.createElement('div'));
    root = createRoot(container);
    await act(async () => { root.render(h(ToastContext.Provider, { value: toast }, h(FinanceiroTab, { titulos: null, erro: true, contratos, db: {}, lead, appUser: gestor }))); });
    expect(document.body.textContent).toContain('Não deu para ler as parcelas. Recarregue a página.');
    expect(document.body.textContent).not.toContain('Nenhuma parcela lançada');
    expect(document.body.textContent).not.toContain('Carregando');
  });

  it('a parcela vira vencida com o relógio, sem precisar de outra mudança', async () => {
    const vence = { ...aberta, vencimento: '2031-03-10' };
    const arvore = () => h(ToastContext.Provider, { value: toast }, h(FinanceiroTab, { titulos: [vence], contratos, db: {}, lead, appUser: gestor }));
    root = createRoot(document.body.appendChild(document.createElement('div')));
    relogio.agora = new Date(Date.UTC(2031, 2, 10, 15, 0));
    await act(async () => { root.render(arvore()); });
    expect(document.body.querySelector('tr[data-situacao]').dataset.situacao).toBe('aberto');
    relogio.agora = new Date(Date.UTC(2031, 2, 11, 15, 0));
    await act(async () => { root.render(arvore()); });
    expect(document.body.querySelector('tr[data-situacao]').dataset.situacao).toBe('vencido');
  });
});

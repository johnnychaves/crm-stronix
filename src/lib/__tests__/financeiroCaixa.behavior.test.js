// @vitest-environment jsdom
// A aba Caixa do dia (spec 2026-12-01, "Aba Caixa do dia"): a barra e as
// linhas por forma, o total, quanto cada pessoa recebeu e a lista dos
// recebimentos, com o dia nas setas, que nunca passam de hoje.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createElement as h, act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router';
import { LeadProfileContext } from '../../contexts/LeadProfileContext.jsx';
import { caixaDoDia } from '../financeiro/cobranca.js';
import { saidasDoDia } from '../contasPagar/caixa.js';
import { CaixaAba } from '../../views/financeiro/CaixaAba.jsx';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const HOJE = '2026-12-01';
const PERFIL = { openProfile: () => {}, leadHref: (id) => `/acad/ficha/${id}`, from: 'financeiro' };
const contratosById = new Map([['k1', { id: 'k1', planName: 'Clube+ Flow', consultantId: 'u1', consultantName: 'Ana Souza' }]]);
const leadsById = new Map([['l1', { id: 'l1', name: 'Carla Menezes' }], ['l2', { id: 'l2', name: 'Diego Ramos' }]]);
const p1 = { id: 'p1', leadId: 'l1', contratoId: 'k1', rotulo: '3 de 10', status: 'pago', valorCentavos: 27390, recebimento: { valorCentavos: 27390, forma: 'Pix', data: HOJE, porId: 'u1', porNome: 'Ana Souza', registradoEm: new Date(Date.UTC(2026, 11, 1, 13, 5)) } };
const p2 = { id: 'p2', leadId: 'l2', contratoId: null, descricao: 'Camiseta', rotulo: 'Avulsa', status: 'pago', valorCentavos: 6000, recebimento: { valorCentavos: 6000, forma: 'Cartão de crédito', data: HOJE, porId: 'u2', porNome: 'Bruno Lima', registradoEm: new Date(Date.UTC(2026, 11, 1, 14, 30)) } };

let root = null;
const onDia = vi.fn();
async function montar(props) {
  root = createRoot(document.body.appendChild(document.createElement('div')));
  await act(async () => {
    root.render(h(MemoryRouter, null, h(LeadProfileContext.Provider, { value: PERFIL },
      h(CaixaAba, { caixa: caixaDoDia([p1, p2]), dia: HOJE, hoje: HOJE, onDia, leadsById, contratosById, ...props }))));
  });
}
afterEach(async () => { await act(async () => { root?.unmount(); }); root = null; document.body.innerHTML = ''; vi.clearAllMocks(); });
const botao = (rotulo) => document.body.querySelector(`[aria-label="${rotulo}"]`);

const paga = (id, forma, valorCentavos, extra = {}) => ({
  id, descricao: 'Conta', status: 'pago', fornecedorNome: '', valorCentavos,
  pagamento: { valorCentavos, forma, data: HOJE, porNome: 'Rita Alves', registradoEm: new Date('2026-12-01T15:30:00-03:00') }, ...extra,
});
const saidas = (contas) => ({ resumo: contas && saidasDoDia(contas), erro: false });
const cartao = (titulo) => document.body.querySelector(`section[aria-label="${titulo}"]`)?.textContent.replace(/\u00a0/g, ' ');

describe('o que saiu, para quem vê o Contas a pagar', () => {
  it('mostra as saídas, o saldo por forma e as duas pontas na mesma lista', async () => {
    await montar({ saidas: saidas([paga('luz', 'Pix', 30000, { fornecedorNome: 'Companhia de Luz', descricao: 'Luz' }), paga('cafe', 'Dinheiro do caixa', 1500, { descricao: 'Café' })]) });
    expect(cartao('Entradas')).toContain('R$ 333,90');
    expect(cartao('Saídas')).toContain('R$ 315,00');
    const saldo = cartao('Saldo das contas lançadas');
    expect(saldo).toContain('R$ 18,90');
    // O dinheiro do caixa sai da mesma linha do dinheiro que entra.
    expect(saldo).toContain('Pix− R$ 26,10');
    expect(saldo).toContain('Dinheiro− R$ 15,00');
    const linhas = [...document.body.querySelectorAll('tbody tr')].map((l) => l.textContent.replace(/\u00a0/g, ' '));
    expect(linhas).toHaveLength(4);
    expect(linhas[0]).toMatch(/^15:30Companhia de Luz15:30 · PixLuzPix− R\$ 300,00—Rita Alves$/);
    expect(linhas.some((l) => l.includes('+ R$ 273,90'))).toBe(true);
  });

  it('sem as duas pontas não há saldo, nunca um número pela metade', async () => {
    await montar({ saidas: { resumo: null, erro: true } });
    expect(cartao('Saídas')).toContain('Não deu para ler as contas pagas');
    expect(document.body.querySelector('[data-slot="saldo"]')).toBeNull();
  });

  it('com só parte dos recebimentos à vista, o saldo diz por que não aparece', async () => {
    await montar({ saidas: saidas([paga('luz', 'Pix', 30000)]), porque: 'Tire o filtro de consultor para ver o saldo do dia.' });
    expect(cartao('Saldo das contas lançadas')).toContain('Tire o filtro');
    expect(document.body.querySelector('[data-slot="saldo"]')).toBeNull();
  });
});

describe('Caixa do dia', () => {
  it('mostra as formas, o total, as pessoas e os recebimentos', async () => {
    await montar();
    const t = document.body.textContent;
    expect(t).toContain('Pix');
    expect(t).toContain('Cartão de crédito');
    expect(t).toContain('R$ 273,90');
    expect(t).toContain('Total');
    expect(t).toContain('R$ 333,90');
    expect(t).toContain('Ana Souza R$ 273,90');
    expect(t).toContain('Bruno Lima R$ 60,00');
    expect(t).toContain('Clube+ Flow · 3 de 10');
    expect(t).toContain('Camiseta (avulsa)');
    expect(t).toContain('10:05');
    expect(document.body.querySelector('a[href="/acad/ficha/l1"]').textContent).toBe('Carla Menezes');
  });

  it('no cartão mostra a bandeira, a autorização e o NSU, e avisa o que falta', async () => {
    const p3 = { ...p2, id: 'p3', recebimento: { ...p2.recebimento, bandeira: 'Visa', autorizacao: 'AB12', nsu: '7721045' } };
    const p4 = { ...p2, id: 'p4', recebimento: { ...p2.recebimento, bandeira: 'Elo', autorizacao: 'X9', nsu: null } };
    await montar({ caixa: caixaDoDia([p1, p2, p3, p4]) });
    const linhas = [...document.body.querySelectorAll('[data-slot="codigos-cartao"]')].map((e) => e.textContent);
    // O Pix não ganha a linha; os três no cartão, na ordem da hora.
    expect(linhas).toHaveLength(3);
    expect(linhas).toContain('Sem autorização e NSU');
    expect(linhas).toContain('Visa · Aut. AB12 · NSU 7721045');
    expect(linhas).toContain('Elo · Aut. X9Sem NSU');
  });

  it('o próximo dia fica travado em hoje; o anterior volta um dia', async () => {
    await montar();
    expect(botao('Próximo dia').getAttribute('aria-disabled')).toBe('true');
    await act(async () => { botao('Próximo dia').click(); });
    expect(onDia).not.toHaveBeenCalled();
    await act(async () => { botao('Dia anterior').click(); });
    expect(onDia).toHaveBeenCalledWith('2026-11-30');
  });

  it('num dia passado, o próximo anda um dia', async () => {
    await montar({ dia: '2026-11-30' });
    await act(async () => { botao('Próximo dia').click(); });
    expect(onDia).toHaveBeenCalledWith('2026-12-01');
  });

  it('sem nada no dia diz isso, e carregando também', async () => {
    await montar({ caixa: caixaDoDia([]) });
    expect(document.body.textContent).toContain('Nenhum recebimento neste dia.');
    await act(async () => { root.unmount(); });
    await montar({ caixa: null });
    expect(document.body.textContent).toContain('Carregando o caixa…');
  });

  it('mostra o bruto, a taxa e o líquido, no total e por forma (Financeiro C, PR 3)', async () => {
    const comTaxa = [
      { ...p1, recebimento: { ...p1.recebimento, taxaCentavos: 274 } },
      { ...p2, recebimento: { ...p2.recebimento, taxaCentavos: 192 } },
    ];
    await montar({ caixa: caixaDoDia(comTaxa) });
    const t = document.body.textContent;
    expect(t).toContain('Taxas do cartão');
    expect(t).toContain('R$ 4,66');
    expect(t).toContain('Líquido');
    expect(t).toContain('R$ 329,24');
    expect(t).toContain('Taxa R$ 2,74 · líquido R$ 271,16');
    expect(t).toContain('Taxa R$ 1,92 · líquido R$ 58,08');
    expect(t).not.toContain('sem taxa registrada');
  });

  it('marca o recebimento de antes da taxa (Financeiro C, PR 3)', async () => {
    await montar({ caixa: caixaDoDia([p1, { ...p2, recebimento: { ...p2.recebimento, taxaCentavos: 0 } }]) });
    const t = document.body.textContent;
    expect(t).toContain('1 sem taxa registrada');
    expect(document.body.querySelectorAll('[data-slot="sem-taxa"]')).toHaveLength(1);
    expect(t).not.toContain('Líquido');
  });

  it('com recebimento sem taxa no dia, o líquido é parcial e o aviso fica junto dele', async () => {
    await montar({ caixa: caixaDoDia([p1, { ...p2, recebimento: { ...p2.recebimento, taxaCentavos: 192 } }]) });
    const liquido = document.body.querySelector('[data-slot="liquido"]');
    expect(liquido.textContent).toContain('Líquido (parcial)');
    expect(liquido.textContent).toContain('R$ 331,98');
    expect(liquido.textContent).toContain('1 sem taxa registrada');
    // O aviso não se repete no resumo de baixo (a lista marca a linha sem o número).
    expect(document.body.textContent.match(/\d+ sem taxa registrada/g)).toHaveLength(1);
    // Com todos os recebimentos com taxa, o líquido não é parcial.
    await act(async () => { root.unmount(); });
    await montar({ caixa: caixaDoDia([{ ...p1, recebimento: { ...p1.recebimento, taxaCentavos: 274 } }, { ...p2, recebimento: { ...p2.recebimento, taxaCentavos: 192 } }]) });
    expect(document.body.querySelector('[data-slot="liquido"]').textContent).not.toContain('parcial');
  });
});

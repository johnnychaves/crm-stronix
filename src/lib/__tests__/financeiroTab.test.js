// src/lib/__tests__/financeiroTab.test.js
// A aba Financeiro da ficha, só de leitura (spec
// 2026-11-29-financeiro-do-cliente, seção 4, lista A do mockup): os totais,
// uma tabela por contrato, do mais novo para o mais antigo, as cores e notas de
// cada situação, e o aviso quando não há parcela.
import { describe, it, expect } from 'vitest';
import { createElement as h } from 'react';
import { renderToString } from 'react-dom/server';
import { FinanceiroTab } from '../../components/profile/financeiro/FinanceiroTab.jsx';

// 29/11/2026 às 15h de Brasília.
const AGORA = new Date(Date.UTC(2026, 10, 29, 18, 0));
const contratos = [
  { id: 'k1', planName: 'Clube+ Flow', value: 2988, createdAt: new Date(2026, 8, 5) },
  { id: 'k2', planName: 'Flex', value: 199, createdAt: new Date(2026, 10, 20) },
];
const titulos = [
  { id: 't1', contratoId: 'k1', ordem: 0, rotulo: 'Entrada', valorCentavos: 24900, vencimento: '2026-09-05', status: 'pago', recebimento: { valorCentavos: 24900, forma: 'Pix', data: '2026-09-05' } },
  { id: 't2', contratoId: 'k1', ordem: 1, rotulo: '1 de 10', valorCentavos: 27390, vencimento: '2026-11-10', status: 'aberto' },
  { id: 't3', contratoId: 'k1', ordem: 2, rotulo: '2 de 10', valorCentavos: 27390, vencimento: '2026-12-10', status: 'aberto' },
  { id: 't4', contratoId: 'k1', ordem: 3, rotulo: 'Restante', valorCentavos: 5000, vencimento: '2026-09-05', status: 'cancelado', restanteDe: 't1', cancelamento: { motivo: 'Lançada por engano', em: new Date(2026, 8, 6) } },
  { id: 't5', contratoId: 'k2', ordem: 0, rotulo: 'Parcela única', valorCentavos: 19900, vencimento: '2026-11-20', status: 'pago', recebimento: { valorCentavos: 19900, forma: 'Dinheiro', data: '2026-11-20' } },
];
const render = (props) => renderToString(h(FinanceiroTab, { contratos, agora: AGORA, ...props }));
const texto = (html) => html.replace(/<!-- -->/g, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

describe('aba Financeiro', () => {
  it('os totais contam o vencido no em aberto, e o pago soma o recebido', () => {
    const t = texto(render({ titulos }));
    expect(t).toContain('Em aberto R$ 547,80 2 parcelas');
    expect(t).toContain('Vencido R$ 273,90 1 parcela vencida, desde 10/11');
    expect(t).toContain('Pago R$ 448,00 2 parcelas');
  });

  it('uma tabela por contrato, do mais novo para o mais antigo', () => {
    const t = texto(render({ titulos }));
    const flex = t.indexOf('Flex · R$ 199,00 em 1 parcela');
    const flow = t.indexOf('Clube+ Flow · R$ 2.988,00 em 3 parcelas');
    expect(flex).toBeGreaterThan(-1);
    expect(flow).toBeGreaterThan(flex);
  });

  it('cada situação tem a cor e a nota dela', () => {
    const html = render({ titulos });
    const linha = (id) => html.match(new RegExp(`<tr data-situacao="([a-z]+)"[^>]*>(?:(?!</tr>).)*${id}`))?.[1];
    expect(linha('Entrada')).toBe('pago');
    expect(linha('1 de 10')).toBe('vencido');
    expect(linha('2 de 10')).toBe('aberto');
    expect(linha('Restante')).toBe('cancelado');
    const t = texto(html);
    expect(t).toContain('Paga Paga em 05/09 · Pix');
    expect(t).toContain('Vencida Venceu há 19 dias');
    expect(t).toContain('Cancelada Cancelada em 06/09 · Lançada por engano');
    expect(html).toContain('bg-yellow-500/15');
    expect(html).toContain('bg-rose-500/[0.04]');
  });

  it('sem parcela, diz que as vendas antigas não aparecem, e carregando diz que carrega', () => {
    expect(texto(render({ titulos: [] }))).toContain('Nenhuma parcela lançada. As vendas feitas antes do Financeiro não aparecem aqui.');
    expect(texto(render({ titulos: null }))).toContain('Carregando as parcelas');
  });
});

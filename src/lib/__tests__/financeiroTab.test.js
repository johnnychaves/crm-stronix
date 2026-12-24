// src/lib/__tests__/financeiroTab.test.js
// A aba Financeiro da ficha, só de leitura (spec
// 2026-11-29-financeiro-do-cliente, seção 4, lista A do mockup): os totais,
// uma tabela por contrato, do mais novo para o mais antigo, as cores e notas de
// cada situação, e o aviso quando não há parcela.
import { describe, it, expect, vi } from 'vitest';

// A Nova cobrança importa a busca de cliente, que lê o Firestore.
vi.mock('../../components/profile/ReferrerPicker.jsx', () => ({ ReferrerPicker: () => null }));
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

  // Bug de 24/12/2026: a parcela cobrada sozinha no cartão cadastrado dizia "pelo link".
  it('a paga pela Stripe diz se foi o link ou a cobrança automática', () => {
    const paga = (id, ordem, pagamentoLink) => ({ id, contratoId: 'k1', ordem, rotulo: id, valorCentavos: 14900, vencimento: '2026-11-10', status: 'pago', recebimento: { valorCentavos: 14900, forma: 'Cartão de crédito', data: '2026-11-10', porId: 'stripe' }, pagamentoLink });
    const t = texto(render({ titulos: [paga('auto', 0, { via: 'cartao', status: 'ativo' }), paga('mandado', 1, { url: 'https://x', status: 'ativo' })] }));
    expect(t).toMatch(/auto (?:(?!mandado).)*Cartão de crédito · cobrança automática/);
    expect(t).toMatch(/mandado .*Cartão de crédito · pelo link/);
    expect(t.match(/pelo link/g)).toHaveLength(1);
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

  describe('as ações de cada parcela (PR 2)', () => {
    const lead = { id: 'l1', name: 'Mariana Souza' };
    const consultor = { id: 'c1', name: 'Bia', role: 'consultant' };
    const linha = (html, rotulo) => html.match(new RegExp(`<tr data-situacao="[a-z]+"[^>]*>(?:(?!</tr>).)*?>${rotulo}</td>(?:(?!</tr>).)*</tr>`))?.[0] || '';

    it('sem a ficha, a aba continua só de leitura', () => {
      expect(render({ titulos })).not.toContain('Receber');
    });

    it('Receber cheio na vencida e contornado na aberta, Ver recebimento na paga, nada na cancelada', () => {
      const html = render({ titulos, db: {}, lead, appUser: consultor });
      expect(linha(html, '1 de 10')).toMatch(/class="[^"]*bg-brand-600[^"]*">Receber/);
      expect(linha(html, '2 de 10')).toMatch(/class="[^"]*border border-border[^"]*">Receber/);
      expect(linha(html, 'Entrada')).toContain('Ver recebimento');
      expect(linha(html, 'Entrada')).not.toContain('>Receber');
      expect(linha(html, 'Restante')).not.toContain('Receber');
      expect(linha(html, 'Restante')).not.toContain('Ver recebimento');
    });

    it('o menu da parcela é de quem vende, só na parcela em aberto', () => {
      const html = render({ titulos, db: {}, lead, appUser: consultor });
      expect(linha(html, '2 de 10')).toContain('Mais ações da parcela 2 de 10');
      expect(linha(html, 'Entrada')).not.toContain('Mais ações');
      expect(render({ titulos })).not.toContain('Mais ações da parcela');
    });

    it('as avulsas ficam num bloco depois dos contratos, pela descrição', () => {
      const avulsa = { id: 'a1', contratoId: null, ordem: 1, rotulo: 'Avulsa', descricao: 'Reavaliação física', valorCentavos: 6900, vencimento: '2026-12-05', status: 'aberto' };
      const html = render({ titulos: [...titulos, avulsa], db: {}, lead, appUser: consultor });
      const t = texto(html);
      expect(t.indexOf('Avulsas')).toBeGreaterThan(t.indexOf('Clube+ Flow'));
      expect(linha(html, 'Reavaliação física')).toContain('Mais ações da parcela Reavaliação física');
    });

    it('Nova cobrança aparece com a ficha, também sem parcela', () => {
      expect(render({ titulos, db: {}, lead, appUser: consultor })).toContain('Nova cobrança');
      expect(render({ titulos: [], db: {}, lead, appUser: consultor })).toContain('Nova cobrança');
      expect(render({ titulos })).not.toContain('Nova cobrança');
    });

    it('a paga em parte diz quanto entrou, e o restante vem logo depois da origem', () => {
      const parcial = [
        { id: 'a1', contratoId: 'k1', ordem: 0, rotulo: 'Entrada', valorCentavos: 24900, vencimento: '2026-09-05', status: 'pago', recebimento: { valorCentavos: 15000, forma: 'Pix', data: '2026-09-05', restanteId: 'a9' } },
        { id: 'a2', contratoId: 'k1', ordem: 1, rotulo: '1 de 10', valorCentavos: 27390, vencimento: '2026-12-10', status: 'aberto' },
        { id: 'a9', contratoId: 'k1', ordem: 0, rotulo: 'Restante', valorCentavos: 9900, vencimento: '2026-12-05', status: 'aberto', restanteDe: 'a1' },
      ];
      const t = texto(render({ titulos: parcial, db: {}, lead, appUser: consultor }));
      expect(t).toContain('Paga em 05/09 · Pix · R$ 150,00 de R$ 249,00');
      expect(t.indexOf('Restante')).toBeGreaterThan(t.indexOf('Entrada'));
      expect(t.indexOf('Restante')).toBeLessThan(t.indexOf('1 de 10'));
      expect(t).toContain('Clube+ Flow · R$ 2.988,00 em 2 parcelas');
    });
  });
});

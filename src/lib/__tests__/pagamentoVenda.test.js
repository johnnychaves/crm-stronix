// src/lib/__tests__/pagamentoVenda.test.js
// O estado da parte Pagamento da venda: sem parcelar, um título só; parcelando,
// as vezes até o limite, a entrada que redistribui, a troca de uma parcela que
// desfaz a soma, e as edições que caem quando o total, as vezes ou o primeiro
// vencimento mudam.
import { describe, it, expect } from 'vitest';
import { PAGAMENTO_INICIAL, pagamentoDaVenda, editarParcela, refazerParcelas } from '../financeiro/pagamentoVenda.js';

const base = { totalCentavos: 298800, inicio: '2026-09-05', limite: 12 };

describe('pagamento da venda', () => {
  it('sem parcelar, um título com o valor inteiro vencendo no início', () => {
    const d = pagamentoDaVenda({ ...base });
    expect(d.podeParcelar).toBe(true);
    expect(d.titulos).toEqual([{ ordem: 0, rotulo: 'Parcela única', valorCentavos: 298800, vencimento: '2026-09-05' }]);
    expect(d.problema).toBeNull();
  });

  it('à vista não parcela, e sem valor não gera título', () => {
    expect(pagamentoDaVenda({ ...base, limite: 1, estado: { ...PAGAMENTO_INICIAL, parcelar: true } })).toMatchObject({ podeParcelar: false, parcelar: false });
    expect(pagamentoDaVenda({ ...base, totalCentavos: 0 }).titulos).toEqual([]);
  });

  it('parcelando, as vezes vão de 2 até o limite, e o padrão é o limite', () => {
    const on = { ...PAGAMENTO_INICIAL, parcelar: true };
    expect(pagamentoDaVenda({ ...base, estado: on }).vezes).toBe(12);
    expect(pagamentoDaVenda({ ...base, estado: { ...on, vezes: 30 } }).vezes).toBe(12);
    expect(pagamentoDaVenda({ ...base, estado: { ...on, vezes: 1 } }).vezes).toBe(2);
    const d = pagamentoDaVenda({ ...base, estado: { ...on, vezes: 11 } });
    expect(d.parcelas).toHaveLength(11);
    expect(d.soma.bate).toBe(true);
    expect(d.titulos[0].rotulo).toBe('1 de 11');
  });

  it('a entrada redistribui as outras e vira o rótulo Entrada', () => {
    const on = { ...PAGAMENTO_INICIAL, parcelar: true, vezes: 11 };
    const d = pagamentoDaVenda({ ...base, estado: on });
    const e = editarParcela(on, d, 0, { valorCentavos: 24900 });
    const d2 = pagamentoDaVenda({ ...base, estado: e });
    expect(d2.titulos.map((t) => t.rotulo).slice(0, 3)).toEqual(['Entrada', '1 de 10', '2 de 10']);
    expect(d2.parcelas.slice(1).every((p) => p.valorCentavos === 27390)).toBe(true);
    expect(d2.problema).toBeNull();
  });

  it('trocar outra parcela desfaz a soma, e trocar a data só muda a data', () => {
    const on = { ...PAGAMENTO_INICIAL, parcelar: true, vezes: 3 };
    const d = pagamentoDaVenda({ ...base, estado: on });
    const v = pagamentoDaVenda({ ...base, estado: editarParcela(on, d, 2, { valorCentavos: 100 }) });
    expect(v.problema).toBe('A soma das parcelas não bate com o valor do contrato.');
    const dt = pagamentoDaVenda({ ...base, estado: editarParcela(on, d, 1, { vencimento: '2026-10-10' }) });
    expect(dt.parcelas[1].vencimento).toBe('2026-10-10');
    expect(dt.problema).toBeNull();
  });

  it('mudar as vezes, o primeiro vencimento ou o total faz as edições caírem', () => {
    const on = { ...PAGAMENTO_INICIAL, parcelar: true, vezes: 3 };
    const d = pagamentoDaVenda({ ...base, estado: on });
    const editado = editarParcela(on, d, 2, { valorCentavos: 100 });
    expect(pagamentoDaVenda({ ...base, estado: { ...editado, vezes: 4 } }).problema).toBeNull();
    expect(pagamentoDaVenda({ ...base, estado: { ...editado, primeiro: '2026-09-10' } }).problema).toBeNull();
    expect(pagamentoDaVenda({ ...base, totalCentavos: 100000, estado: editado }).problema).toBeNull();
  });

  it('voltar às mesmas vezes depois de trocar não traz de volta a edição antiga', () => {
    const on = { ...PAGAMENTO_INICIAL, parcelar: true, vezes: 3 };
    const d = pagamentoDaVenda({ ...base, estado: on });
    const editado = editarParcela(on, d, 2, { valorCentavos: 100 });
    const outras = refazerParcelas(editado, { vezes: 4 });
    const volta = pagamentoDaVenda({ ...base, estado: refazerParcelas(outras, { vezes: 3 }) });
    expect(volta.problema).toBeNull();
    expect(volta.parcelas[2].valorCentavos).toBe(99600);
    // a troca simples de vezes deixava a chave de antes valer de novo
    expect(pagamentoDaVenda({ ...base, estado: { ...editado, vezes: 3 } }).parcelas[2].valorCentavos).toBe(100);
  });
});

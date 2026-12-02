import { describe, it, expect } from 'vitest';
import { acoesDoFinanceiro } from '../financeiro/permissoes.js';

describe('acoesDoFinanceiro', () => {
  it('sem perfil gravado, como hoje: quem vende recebe, troca, renegocia e lança; só o gestor cancela e desfaz', () => {
    expect(acoesDoFinanceiro({ id: 'c', role: 'consultant' })).toEqual({
      receber: true, vencimento: true, renegociar: true, cobranca: true, cancelar: false, desfazer: false,
    });
    expect(acoesDoFinanceiro({ id: 'g', role: 'admin' })).toEqual({
      receber: true, vencimento: true, renegociar: true, cobranca: true, cancelar: true, desfazer: true,
    });
  });

  it('com perfil gravado, cada ação pela sua permissão', () => {
    const u = { id: 'e', role: 'consultant', acesso: { permissoes: ['fin.receber', 'fin.cancelar'] } };
    expect(acoesDoFinanceiro(u)).toEqual({
      receber: true, vencimento: false, renegociar: false, cobranca: false, cancelar: true, desfazer: false,
    });
  });
});

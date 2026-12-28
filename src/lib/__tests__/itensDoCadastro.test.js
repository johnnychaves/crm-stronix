// A Gestão chama a lista de dores de objetivos: é a mesma lista e o mesmo campo
// do lead, só o nome na tela muda ("Novo objetivo", e não "Nova dor").
import { describe, it, expect, vi } from 'vitest';

vi.mock('../firebase.js', () => ({
  DORES_PATH: 'dores', LOSS_REASONS_PATH: 'l', MODALITIES_PATH: 'm', SOURCES_PATH: 's', TAGS_PATH: 't', UNITS_PATH: 'u',
}));
const { ITENS_DO_CADASTRO, oItem, textoDoFeito } = await import('../itensDoCadastro.js');

describe('objetivo e dor', () => {
  it('são a mesma lista, com nome diferente', () => {
    const { objetivo, dores } = ITENS_DO_CADASTRO;
    expect([objetivo.path, objetivo.leadField]).toEqual([dores.path, dores.leadField]);
    expect(oItem(objetivo)).toBe('o objetivo');
    expect(textoDoFeito.criado(objetivo)).toBe('Objetivo criado.');
    expect(oItem(dores)).toBe('a dor');
  });
  it('trocar o nome troca nos leads', () => {
    expect(ITENS_DO_CADASTRO.objetivo.troca({}, 'Emagrecer', 'Perder peso')).toEqual({ dor: 'Perder peso' });
    expect(ITENS_DO_CADASTRO.tags.troca({ tags: ['a', 'b'] }, 'a', 'c')).toEqual({ tags: ['c', 'b'] });
  });
});

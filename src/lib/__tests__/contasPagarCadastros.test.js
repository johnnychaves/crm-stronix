import { describe, expect, it } from 'vitest';
import { CATEGORIAS, categoriasDe, contaVazia } from '../contasPagar/contas.js';
import { acharFornecedor, aoEscolher, problemaDoFornecedor, sugerirFornecedores } from '../contasPagar/fornecedores.js';
import { contaDoModelo, fraseDoModelo, geradoAoLigar, mesesParaCriar, problemaDoModelo, somaPorMes, valeAPartirDe, vencimentoNoMes } from '../contasPagar/recorrentes.js';

// Os cadastros do Contas a pagar: o que se repete todo mês, para quem se paga e
// as categorias. Hoje é 12/01/2027.
const HOJE = '2027-01-12';
const modelo = (extra = {}) => ({
  descricao: 'Aluguel', fornecedorNome: null, categoriaId: 'ocupacao', valorCentavos: 980000, estimado: false,
  dia: 5, inicio: '2026-11', fim: null, ativo: true, geradoAte: '2027-02', ...extra,
});

describe('os meses que nascem', () => {
  it('são o atual e o seguinte, a partir do que já nasceu', () => {
    expect(mesesParaCriar(modelo(), HOJE)).toEqual([]);
    expect(mesesParaCriar(modelo({ geradoAte: '2027-01' }), HOJE)).toEqual(['2027-02']);
    expect(mesesParaCriar(modelo({ inicio: '2027-01', geradoAte: null }), HOJE)).toEqual(['2027-01', '2027-02']);
  });
  it('a que começa mais para a frente já mostra o primeiro mês, e só ele', () => {
    const m = modelo({ inicio: '2027-06', geradoAte: null });
    expect(mesesParaCriar(m, HOJE)).toEqual(['2027-06']);
    expect(mesesParaCriar({ ...m, geradoAte: '2027-06' }, HOJE)).toEqual([]);
  });
  it('param no último mês e na desligada', () => {
    expect(mesesParaCriar(modelo({ geradoAte: '2027-01', fim: '2027-01' }), HOJE)).toEqual([]);
    expect(mesesParaCriar(modelo({ geradoAte: '2027-01', ativo: false }), HOJE)).toEqual([]);
  });
  it('atravessa o ano, e o dia 31 cai no último dia do mês curto', () => {
    expect(mesesParaCriar(modelo({ geradoAte: '2026-12' }), '2026-12-28')).toEqual(['2027-01']);
    expect([vencimentoNoMes('2027-02', 31), vencimentoNoMes('2028-02', 31), vencimentoNoMes('2027-03', 31)]).toEqual(['2027-02-28', '2028-02-29', '2027-03-31']);
  });
  it('ligar de novo pula os meses parados e o vencimento que já passou', () => {
    const parado = { geradoAte: '2026-08' };
    expect(geradoAoLigar(modelo({ ...parado, dia: 5 }), HOJE)).toBe('2027-01');
    expect(geradoAoLigar(modelo({ ...parado, dia: 12 }), HOJE)).toBe('2026-12');
    expect(geradoAoLigar(modelo({ geradoAte: '2027-02' }), HOJE)).toBe('2027-02');
  });
  it('a conta do mês leva o que se repete e nasce em aberto', () => {
    expect(contaDoModelo(modelo({ estimado: true }), 'm1', '2027-02', { tenantId: 'acad' })).toMatchObject({
      vencimento: '2027-02-05', competencia: '2027-02', status: 'aberto', valorEstimado: true, recorrenciaId: 'm1', origem: 'recorrencia',
    });
  });
});

describe('a lista das contas de todo mês', () => {
  it('diz o dia, o valor e até quando', () => {
    const frase = (m) => fraseDoModelo(m, HOJE).replace(/\u00a0/g, ' ');
    expect(frase(modelo({ estimado: true, fim: '2027-06' }))).toBe('Todo dia 5 · cerca de R$ 9.800,00 · até junho de 2027');
    expect(frase(modelo({ fim: '2026-12' }))).toBe('Terminou em dezembro de 2026 · R$ 9.800,00');
    expect(valeAPartirDe(modelo())).toBe('março de 2027');
  });
  it('soma só as ligadas que não terminaram', () => {
    expect(somaPorMes([modelo(), modelo({ ativo: false }), modelo({ fim: '2026-12' })], HOJE)).toBe(980000);
  });
  it('o dia do vencimento vai de 1 a 31', () => {
    const r = { ...contaVazia(), descricao: 'Aluguel', categoriaId: 'ocupacao', valor: '9.800,00', inicio: '2026-11', vencimento: '2026-11-05', fim: '' };
    expect(problemaDoModelo({ ...r, dia: '32' }).campo).toBe('dia');
    expect(problemaDoModelo({ ...r, dia: '31' })).toBeFalsy();
  });
});

describe('fornecedores', () => {
  const lista = [{ id: 'f1', nome: 'Companhia de Água', ativo: true, categoriaId: 'utilidades', pix: 'agua@ex.com' }, { id: 'f2', nome: 'Água Mineral', ativo: false }];
  it('acha sem olhar acento nem caixa, e não sugere o desligado', () => {
    expect(sugerirFornecedores(lista, 'agua').map((f) => f.id)).toEqual(['f1']);
    expect(acharFornecedor(lista, { fornecedorNome: ' companhia  de agua ' }).id).toBe('f1');
    expect(acharFornecedor(lista, { fornecedorNome: '' })).toBeNull();
  });
  it('o escolhido preenche só o que está vazio', () => {
    expect(aoEscolher(lista[0], { categoriaId: 'outros', pix: '' })).toMatchObject({ categoriaId: 'outros', pix: 'agua@ex.com' });
  });
  it('não aceita dois com o mesmo nome', () => {
    expect(problemaDoFornecedor({ nome: 'agua mineral' }, lista)).toContain('Já existe');
    expect(problemaDoFornecedor({ nome: 'Água Mineral' }, lista, 'f2')).toBe('');
  });
});

describe('categorias', () => {
  it('sem nada gravado são as padrão, e o gravado muda o nome, desliga ou acrescenta', () => {
    expect(categoriasDe(null).map((c) => c.id)).toEqual(CATEGORIAS.map((c) => c.id));
    const c = categoriasDe([{ id: 'pessoal', nome: 'Equipe', ativa: false }, { id: 'cat-1', nome: 'Eventos', ativa: true }]);
    expect(c.find((x) => x.id === 'pessoal')).toMatchObject({ nome: 'Equipe', ativa: false });
    expect(c.at(-1)).toMatchObject({ id: 'cat-1', nome: 'Eventos', ativa: true });
    expect(c).toHaveLength(CATEGORIAS.length + 1);
  });
});

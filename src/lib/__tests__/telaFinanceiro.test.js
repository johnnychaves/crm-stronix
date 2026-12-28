// As contas puras da tela Financeiro (spec 2026-12-01-financeiro-contas-a-
// receber, "A tela"): o período da aba A receber, o recorte por consultor, a
// fila com o Pular e os três números da faixa.
import { describe, it, expect } from 'vitest';
import {
  acaoDoTitulo, agoraDe, comPulados, descricaoDoItem, descricaoDoTitulo, doRecorte, donoDoTitulo,
  janelaAReceber, numerosDaFaixa, recusaDoIntervalo, somarDias,
  assinaturaDasListas, cortarGrupos, diaCurto,
} from '../financeiro/telaFinanceiro.js';

const HOJE = '2026-12-01'; // terça-feira
const contratosById = new Map([
  ['k1', { id: 'k1', planName: 'Clube+ Flow', consultantId: 'u1', consultantName: 'Ana Souza' }],
  ['k2', { id: 'k2', planName: 'Clube+ Start', consultantId: 'u2', consultantName: 'Bruno Lima' }],
]);
const t1 = { id: 't1', leadId: 'l1', contratoId: 'k1', rotulo: '3 de 10', valorCentavos: 27390, vencimento: '2026-11-10' };
const t2 = { id: 't2', leadId: 'l2', contratoId: 'k2', rotulo: '5 de 10', valorCentavos: 12088, vencimento: '2026-11-15' };
const av = { id: 't3', leadId: 'l3', contratoId: null, rotulo: 'Avulsa', descricao: 'Reavaliação física', criadoPorId: 'u1', criadoPorNome: 'Ana Souza', valorCentavos: 6900, vencimento: '2026-11-20' };

describe('janelaAReceber', () => {
  it('Esta semana é o padrão e vai de hoje até domingo', () => {
    expect(janelaAReceber({}, HOJE)).toEqual({ tipo: 'semana', de: '2026-12-01', ate: '2026-12-06', rotulo: 'Esta semana' });
  });
  it('no domingo, a semana é só o dia', () => {
    expect(janelaAReceber({ periodo: 'semana' }, '2026-12-06')).toMatchObject({ de: '2026-12-06', ate: '2026-12-06' });
  });
  it('Hoje e Este mês começam hoje', () => {
    expect(janelaAReceber({ periodo: 'hoje' }, HOJE)).toMatchObject({ tipo: 'hoje', de: HOJE, ate: HOJE, rotulo: 'Hoje' });
    expect(janelaAReceber({ periodo: 'mes' }, '2026-02-10')).toMatchObject({ tipo: 'mes', de: '2026-02-10', ate: '2026-02-28', rotulo: 'Este mês' });
  });
  it('o intervalo que vale ganha do atalho; o que não vale cai no atalho', () => {
    expect(janelaAReceber({ periodo: 'hoje', de: '2026-11-20', ate: '2026-12-31' }, HOJE)).toEqual({ tipo: 'intervalo', de: '2026-11-20', ate: '2026-12-31', rotulo: '20/11 a 31/12' });
    expect(janelaAReceber({ periodo: 'hoje', de: '2026-12-31', ate: '2026-12-01' }, HOJE)).toMatchObject({ tipo: 'hoje' });
  });
});

describe('recusaDoIntervalo', () => {
  it('pede as duas datas, recusa data que não existe, fim antes do início e mais de 92 dias', () => {
    expect(recusaDoIntervalo('2026-12-01', '')).toBe('Escolha as duas datas.');
    expect(recusaDoIntervalo('2026-02-30', '2026-03-01')).toBe('Essa data não existe.');
    expect(recusaDoIntervalo('2026-12-10', '2026-12-01')).toBe('A data final vem antes da inicial.');
    expect(recusaDoIntervalo('2026-12-01', '2027-03-02')).toBeNull(); // 92 dias contando os dois
    expect(recusaDoIntervalo('2026-12-01', '2027-03-03')).toBe('O período vai até 92 dias.');
  });
});

describe('somarDias', () => {
  it('atravessa mês e ano', () => {
    expect(somarDias('2026-12-31', 1)).toBe('2027-01-01');
    expect(somarDias('2026-03-01', -1)).toBe('2026-02-28');
  });
});

describe('dono, recorte e textos do título', () => {
  it('o dono é o consultor do contrato, e na avulsa quem a criou', () => {
    expect(donoDoTitulo(t1, contratosById)).toEqual({ id: 'u1', nome: 'Ana Souza' });
    expect(donoDoTitulo(av, contratosById)).toEqual({ id: 'u1', nome: 'Ana Souza' });
    expect(donoDoTitulo({ ...t1, contratoId: 'sumiu' }, contratosById)).toEqual({ id: null, nome: null });
  });
  it('o recorte sem pessoa devolve tudo, com pessoa só os dela, e null segue null', () => {
    expect(doRecorte([t1, t2, av], [], contratosById)).toEqual([t1, t2, av]);
    expect(doRecorte([t1, t2, av], ['u1'], contratosById)).toEqual([t1, av]);
    expect(doRecorte([t1, t2, av], ['u2'], contratosById)).toEqual([t2]);
    expect(doRecorte(null, ['u1'], contratosById)).toBeNull();
  });
  it('descreve o título e o item', () => {
    expect(descricaoDoTitulo(t1, contratosById)).toBe('Clube+ Flow · 3 de 10');
    expect(descricaoDoTitulo(av, contratosById)).toBe('Reavaliação física (avulsa)');
    expect(descricaoDoItem({ contratoId: 'k1', titulos: [t1] }, contratosById)).toBe('Clube+ Flow · 3 de 10');
    expect(descricaoDoItem({ contratoId: 'k1', titulos: [t1, { ...t1, id: 'x' }] }, contratosById)).toBe('Clube+ Flow · 2 parcelas');
    expect(descricaoDoItem({ contratoId: null, titulos: [av, { ...av, id: 'y', descricao: 'Camiseta' }] }, contratosById)).toBe('Reavaliação física, Camiseta (avulsa)');
  });
  it('a ação de uma linha leva o título e marca só ele', () => {
    expect(acaoDoTitulo('trocar', av)).toEqual({ tipo: 'trocar', leadId: 'l3', contratoId: null, tituloId: 't3', marcados: ['t3'] });
  });
});

describe('fila com Pular', () => {
  const fila = [{ chave: 'a' }, { chave: 'b' }, { chave: 'c' }];
  it('o pulado vai para o fim, na ordem em que foi pulado', () => {
    expect(comPulados(fila, ['a']).map((i) => i.chave)).toEqual(['b', 'c', 'a']);
    expect(comPulados(fila, ['b', 'a']).map((i) => i.chave)).toEqual(['c', 'b', 'a']);
    expect(comPulados(fila, ['sumiu']).map((i) => i.chave)).toEqual(['a', 'b', 'c']);
  });
  it('o Agora é o escolhido enquanto existe, senão o primeiro', () => {
    expect(agoraDe(fila, 'b').chave).toBe('b');
    expect(agoraDe(fila, 'sumiu').chave).toBe('a');
    expect(agoraDe([], 'a')).toBeNull();
  });
});

describe('numerosDaFaixa', () => {
  const base = { totais: { centavos: 489205, qtd: 412 }, vencidas: [t1, t2, av], periodo: [t1], pagosHoje: [{ recebimento: { valorCentavos: 27390 } }], filtrado: false, rotuloPeriodo: 'Esta semana' };
  it('sem filtro, A receber vem da soma do servidor, sem o vencido, que tem número próprio', () => {
    const [receber, vencido, hoje] = numerosDaFaixa(base);
    expect(receber).toMatchObject({ key: 'receber', label: 'A receber', valor: 'R$ 4.428,27', sub: '409 parcelas no prazo', tom: 'aberto' });
    expect(vencido).toMatchObject({ label: 'Vencido', valor: 'R$ 463,78', sub: '3 clientes', tom: 'ruim' });
    expect(hoje).toMatchObject({ label: 'Entrou hoje', valor: 'R$ 273,90', sub: '1 recebimento', tom: 'bom' });
  });
  it('com filtro, A receber soma a lista do período e diz qual', () => {
    expect(numerosDaFaixa({ ...base, filtrado: true })[0]).toMatchObject({ valor: 'R$ 273,90', sub: '1 parcela, esta semana' });
  });
  it('carregando mostra reticências; soma que falhou mostra traço', () => {
    expect(numerosDaFaixa({ ...base, totais: null })[0].valor).toBe('…');
    expect(numerosDaFaixa({ ...base, totais: { erro: true } })[0]).toMatchObject({ valor: '—', sub: 'Não deu para somar agora' });
    // Sem as vencidas lidas, o A receber espera: a soma do servidor as inclui.
    expect(numerosDaFaixa({ ...base, vencidas: null }).slice(0, 2).map((n) => n.valor)).toEqual(['…', '…']);
    expect(numerosDaFaixa({ ...base, vencidas: [] })[1]).toMatchObject({ valor: 'R$ 0,00', sub: 'Nada vencido', tom: null });
  });
});

describe('diaCurto', () => {
  it('leva o ano só quando não é o de hoje', () => {
    expect(diaCurto('2026-11-10', HOJE)).toBe('10/11');
    expect(diaCurto('2025-11-10', HOJE)).toBe('10/11/2025');
    expect(diaCurto('', HOJE)).toBe('');
  });
});

describe('assinaturaDasListas', () => {
  it('null enquanto alguma lista não chegou, e muda quando um título muda', () => {
    const a = { id: 'a', status: 'aberto', valorCentavos: 100 };
    expect(assinaturaDasListas([a], null)).toBeNull();
    const base = assinaturaDasListas([a], []);
    expect(assinaturaDasListas([{ ...a }], [])).toBe(base);
    expect(assinaturaDasListas([], [])).not.toBe(base);
    expect(assinaturaDasListas([{ ...a, valorCentavos: 50 }], [])).not.toBe(base);
  });
});

describe('cortarGrupos', () => {
  const g = (dia, n) => ({ dia, totalCentavos: n * 10, titulos: Array.from({ length: n }, (_, i) => ({ id: `${dia}-${i}` })) });
  it('corta nas primeiras parcelas na ordem dos grupos, e diz quantas ficaram de fora', () => {
    const { grupos, ocultos } = cortarGrupos([g('d1', 3), g('d2', 4), g('d3', 2)], 5);
    expect(grupos.map((x) => x.titulos.length)).toEqual([3, 2]);
    expect(grupos[1].totalCentavos).toBe(40);
    expect(ocultos).toBe(4);
    expect(cortarGrupos([g('d1', 2)], 50)).toEqual({ grupos: [g('d1', 2)], ocultos: 0 });
  });
});

// src/lib/__tests__/cobranca.test.js
// As contas do Financeiro da academia (spec 2026-12-01-financeiro-contas-a-receber):
// a fila de cobrança, a frase e a mensagem do Conversar, o A receber por dia, o
// caixa do dia, a renegociação, a validação das três janelas e os textos da
// linha do tempo.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { textoDoRecebimento, textoDoEstorno, tituloLegivel } from '../financeiro/titulos.js';
import { agruparPorVencimento, caixaDoDia, fraseDoItem, itensDaFila, mensagemDeCobranca } from '../financeiro/cobranca.js';

describe('o nome do título na frase', () => {
  it('só o rótulo numerado ganha "parcela"', () => {
    expect(tituloLegivel('2 de 10')).toBe('Parcela 2 de 10');
    expect(tituloLegivel('Entrada')).toBe('Entrada');
    expect(tituloLegivel('Restante')).toBe('Restante');
    expect(tituloLegivel('Parcela única')).toBe('Parcela única');
    expect(tituloLegivel('Renegociação 1 de 3')).toBe('Renegociação 1 de 3');
    expect(tituloLegivel('Diferença')).toBe('Diferença');
  });

  it('o recebimento e o estorno de antes não mudam, e a avulsa fala pela descrição', () => {
    expect(textoDoRecebimento({ rotulo: '2 de 10', valorCentavos: 27390, forma: 'Pix' })).toBe('Parcela 2 de 10 recebida: R$ 273,90 no Pix.');
    expect(textoDoRecebimento({ rotulo: 'Reavaliação física', valorCentavos: 6900, forma: 'Pix' })).toBe('Reavaliação física recebida: R$ 69,00 no Pix.');
    expect(textoDoEstorno({ rotulo: '2 de 10', valorCentavos: 27390, motivo: 'engano' })).toBe('Recebimento desfeito: parcela 2 de 10, R$ 273,90. Motivo: engano.');
  });
});

describe('cobranca.js', () => {
  it('não importa pacote nem firebase', () => {
    const src = readFileSync(new URL('../financeiro/cobranca.js', import.meta.url), 'utf8');
    expect(src).not.toMatch(/import\s*\(|^\s*import\s+['"]/m);
    const imports = [...src.matchAll(/from\s+['"]([^'"]+)['"]/g)].map((m) => m[1]);
    expect(imports.filter((p) => !p.startsWith('.'))).toEqual([]);
  });
});

const HOJE = '2026-12-01';
const titulosDaFila = [
  { id: 'a1', leadId: 'l1', contratoId: 'k1', ordem: 3, valorCentavos: 27390, vencimento: '2026-11-10', status: 'aberto' },
  { id: 'a2', leadId: 'l1', contratoId: 'k1', ordem: 4, valorCentavos: 27390, vencimento: '2026-11-25', status: 'aberto' },
  // Vence depois de hoje: não está vencida.
  { id: 'a3', leadId: 'l1', contratoId: 'k1', ordem: 5, valorCentavos: 27390, vencimento: '2026-12-10', status: 'aberto' },
  { id: 'b1', leadId: 'l2', contratoId: 'k2', ordem: 0, valorCentavos: 12088, vencimento: '2026-11-10', status: 'aberto' },
  { id: 'c1', leadId: 'l1', contratoId: null, ordem: 1, rotulo: 'Avulsa', descricao: 'Reavaliação física', valorCentavos: 6900, vencimento: '2026-11-20', status: 'aberto' },
  // Paga e vencendo hoje: ficam fora.
  { id: 'd1', leadId: 'l3', contratoId: 'k3', ordem: 0, valorCentavos: 50000, vencimento: '2026-11-01', status: 'pago' },
  { id: 'e1', leadId: 'l4', contratoId: 'k4', ordem: 0, valorCentavos: 9900, vencimento: HOJE, status: 'aberto' },
];
const contratosById = new Map([['k1', { id: 'k1', planName: 'Clube+ Flow' }], ['k2', { id: 'k2', planName: 'Clube+ Start' }]]);

describe('a fila de cobrança', () => {
  it('um item por cliente e contrato, as avulsas à parte, do mais antigo para o mais novo e, no empate, o maior valor', () => {
    const fila = itensDaFila(titulosDaFila, { hoje: HOJE, contratosById });
    expect(fila.map((i) => i.chave)).toEqual(['l1:k1', 'l2:k2', 'l1:avulsa']);
    expect(fila[0]).toMatchObject({
      leadId: 'l1', contratoId: 'k1', totalCentavos: 54780, maisAntigo: '2026-11-10', diasAtraso: 21,
      contrato: { planName: 'Clube+ Flow' }, descricao: null,
    });
    expect(fila[0].titulos.map((t) => t.id)).toEqual(['a1', 'a2']);
    expect(fila[2]).toMatchObject({ contratoId: null, descricao: 'Reavaliação física', totalCentavos: 6900, diasAtraso: 11, contrato: null });
  });

  it('sem nada vencido, a fila é vazia', () => {
    expect(itensDaFila([titulosDaFila[2], titulosDaFila[6]], { hoje: HOJE, contratosById })).toEqual([]);
  });

  it('a frase do Agora', () => {
    const fila = itensDaFila(titulosDaFila, { hoje: HOJE, contratosById });
    expect(fraseDoItem(fila[0])).toBe('2 parcelas vencidas, a mais antiga há 21 dias, R$ 547,80.');
    expect(fraseDoItem(fila[1])).toBe('A parcela venceu há 21 dias, R$ 120,88.');
    expect(fraseDoItem(fila[2])).toBe('A cobrança venceu há 11 dias, R$ 69,00.');
    expect(fraseDoItem({ contratoId: 'k', titulos: [{}], diasAtraso: 1, totalCentavos: 100 })).toBe('A parcela venceu há 1 dia, R$ 1,00.');
    expect(fraseDoItem({ contratoId: null, titulos: [{}, {}], diasAtraso: 3, totalCentavos: 100 })).toBe('2 cobranças vencidas, a mais antiga há 3 dias, R$ 1,00.');
  });
});

describe('a mensagem do Conversar', () => {
  const uma = { contratoId: 'k1', titulos: [{}], totalCentavos: 27390, maisAntigo: '2026-11-10' };
  const tres = { contratoId: 'k1', titulos: [{}, {}, {}], totalCentavos: 82170, maisAntigo: '2026-11-10' };
  const avulsa = { contratoId: null, descricao: 'Reavaliação física', titulos: [{}], totalCentavos: 6900, maisAntigo: '2026-11-20' };

  it('uma parcela e várias, como na spec', () => {
    expect(mensagemDeCobranca(uma, { primeiroNome: 'Carla', planoNome: 'Clube+ Flow' }))
      .toBe('Oi, Carla! Tudo bem? Passando para lembrar da parcela de R$ 273,90 do seu Clube+ Flow, que venceu em 10/11. Posso te ajudar a acertar?');
    expect(mensagemDeCobranca(tres, { primeiroNome: 'Carla', planoNome: 'Clube+ Flow' }))
      .toBe('Oi, Carla! Tudo bem? Passando para lembrar das 3 parcelas do seu Clube+ Flow, que somam R$ 821,70. A mais antiga venceu em 10/11. Posso te ajudar a acertar?');
  });

  it('na avulsa, a descrição no lugar do plano', () => {
    expect(mensagemDeCobranca(avulsa, { primeiroNome: 'Paula' }))
      .toBe('Oi, Paula! Tudo bem? Passando para lembrar da cobrança de R$ 69,00 (Reavaliação física), que venceu em 20/11. Posso te ajudar a acertar?');
    expect(mensagemDeCobranca({ ...avulsa, titulos: [{}, {}], totalCentavos: 13800 }, { primeiroNome: 'Paula' }))
      .toBe('Oi, Paula! Tudo bem? Passando para lembrar das 2 cobranças (Reavaliação física), que somam R$ 138,00. A mais antiga venceu em 20/11. Posso te ajudar a acertar?');
  });

  it('sem nome e sem plano, a frase continua inteira', () => {
    expect(mensagemDeCobranca(uma)).toBe('Oi! Tudo bem? Passando para lembrar da parcela de R$ 273,90, que venceu em 10/11. Posso te ajudar a acertar?');
  });
});

describe('o A receber por dia', () => {
  const lista = [
    { id: 'x1', status: 'aberto', valorCentavos: 10000, vencimento: '2026-12-01' },
    { id: 'x2', status: 'aberto', valorCentavos: 5000, vencimento: '2026-12-02' },
    { id: 'x3', status: 'aberto', valorCentavos: 20000, vencimento: '2026-12-01' },
    { id: 'x4', status: 'aberto', valorCentavos: 3000, vencimento: '2026-12-05' },
    { id: 'x5', status: 'pago', valorCentavos: 9000, vencimento: '2026-12-01' },
  ];

  it('agrupa por dia, com o total, e diz Hoje e Amanhã', () => {
    const dias = agruparPorVencimento(lista, '2026-12-01');
    expect(dias.map((d) => [d.dia, d.rotulo, d.totalCentavos])).toEqual([
      ['2026-12-01', 'Hoje, 01/12', 30000],
      ['2026-12-02', 'Amanhã, 02/12', 5000],
      ['2026-12-05', '05/12', 3000],
    ]);
    expect(dias[0].titulos.map((t) => t.id)).toEqual(['x3', 'x1']);
  });

  it('o amanhã vira o mês e o ano', () => {
    expect(agruparPorVencimento([{ id: 'y', status: 'aberto', valorCentavos: 1, vencimento: '2027-01-01' }], '2026-12-31')[0].rotulo).toBe('Amanhã, 01/01');
  });
});

describe('o caixa do dia', () => {
  const pagos = [
    { id: 'p1', status: 'pago', recebimento: { valorCentavos: 27390, forma: 'Pix', porId: 'c1', porNome: 'Bia', registradoEm: new Date(2026, 11, 1, 9, 0) } },
    { id: 'p2', status: 'pago', recebimento: { valorCentavos: 10000, forma: 'Dinheiro', porId: 'g1', porNome: 'Johnny', registradoEm: { toMillis: () => new Date(2026, 11, 1, 10, 30).getTime() } } },
    { id: 'p3', status: 'pago', recebimento: { valorCentavos: 5000, forma: 'Pix', porId: 'g1', porNome: 'Johnny', registradoEm: new Date(2026, 11, 1, 11, 0) } },
    // Desfeito: volta a aberto e sai do caixa.
    { id: 'p4', status: 'aberto' },
  ];

  it('soma o total, por forma e por pessoa, e lista os recebimentos do mais novo para o mais antigo', () => {
    const c = caixaDoDia(pagos);
    expect(c.totalCentavos).toBe(42390);
    expect(c.porForma).toEqual([{ forma: 'Pix', totalCentavos: 32390 }, { forma: 'Dinheiro', totalCentavos: 10000 }]);
    expect(c.porPessoa).toEqual([
      { porId: 'c1', porNome: 'Bia', totalCentavos: 27390 },
      { porId: 'g1', porNome: 'Johnny', totalCentavos: 15000 },
    ]);
    expect(c.recebimentos.map((t) => t.id)).toEqual(['p3', 'p2', 'p1']);
  });

  it('dia vazio', () => {
    expect(caixaDoDia([])).toEqual({ totalCentavos: 0, porForma: [], porPessoa: [], recebimentos: [] });
  });
});

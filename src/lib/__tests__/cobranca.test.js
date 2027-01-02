// src/lib/__tests__/cobranca.test.js
// As contas do Financeiro da academia (spec 2026-12-01-financeiro-contas-a-receber):
// a fila de cobrança, a frase e a mensagem do Conversar, o A receber por dia, o
// caixa do dia, a renegociação, a validação das três janelas e os textos da
// linha do tempo.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { textoDoRecebimento, textoDoEstorno, tituloLegivel } from '../financeiro/titulos.js';
import {
  agruparPorVencimento, caixaDoDia, comNomeNaTela, descontoDaRenegociacao, fraseDoItem, itensDaFila, mensagemDeCobranca,
  ORIGENS_MISTURADAS, parcelasDaRenegociacao, problemaNovaCobranca, problemaRenegociacao, problemaTrocaVencimento, textoDaCobranca,
  textoDaRenegociacao, textoDaTrocaDeVencimento, vezesTexto,
} from '../financeiro/cobranca.js';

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

  it('avulsas de descrições diferentes saem sem descrição', () => {
    const duas = { ...avulsa, titulos: [{ descricao: 'Reavaliação física' }, { descricao: 'Camiseta' }], totalCentavos: 12900 };
    expect(mensagemDeCobranca(duas, { primeiroNome: 'Paula' }))
      .toBe('Oi, Paula! Tudo bem? Passando para lembrar das 2 cobranças, que somam R$ 129,00. A mais antiga venceu em 20/11. Posso te ajudar a acertar?');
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
    expect(c.porForma).toEqual([
      { forma: 'Pix', totalCentavos: 32390, taxaCentavos: 0, liquidoCentavos: 32390 },
      { forma: 'Dinheiro', totalCentavos: 10000, taxaCentavos: 0, liquidoCentavos: 10000 },
    ]);
    expect(c).toMatchObject({ taxaCentavos: 0, liquidoCentavos: 42390, semTaxa: 3 });
    expect(c.porPessoa).toEqual([
      { porId: 'c1', porNome: 'Bia', totalCentavos: 27390 },
      { porId: 'g1', porNome: 'Johnny', totalCentavos: 15000 },
    ]);
    expect(c.recebimentos.map((t) => t.id)).toEqual(['p3', 'p2', 'p1']);
  });

  it('dia vazio', () => {
    expect(caixaDoDia([])).toEqual({ totalCentavos: 0, taxaCentavos: 0, liquidoCentavos: 0, semTaxa: 0, porForma: [], porPessoa: [], recebimentos: [] });
  });

  it('o caixa soma a multa e os juros (Financeiro C)', () => {
    const c = caixaDoDia([{ id: 'a', status: 'pago', recebimento: { valorCentavos: 13080, multaCentavos: 262, jurosCentavos: 48, forma: 'Pix', porId: 'c1', porNome: 'Bia', registradoEm: new Date(2026, 11, 1, 9) } }]);
    expect(c.totalCentavos).toBe(13390);
    expect(c.porForma).toEqual([{ forma: 'Pix', totalCentavos: 13390, taxaCentavos: 0, liquidoCentavos: 13390 }]);
    expect(c.porPessoa[0].totalCentavos).toBe(13390);
  });

  it('o caixa mostra a taxa e o líquido, no total e por forma (Financeiro C, PR 3)', () => {
    const r = (id, valorCentavos, forma, taxaCentavos) => ({ id, status: 'pago', recebimento: { valorCentavos, forma, porId: 'c1', porNome: 'Bia', registradoEm: new Date(2026, 11, 1, 9), ...(taxaCentavos == null ? {} : { taxaCentavos }) } });
    const c = caixaDoDia([r('a', 13390, 'Cartão de crédito', 428), r('b', 10000, 'Pix', 0), r('c', 5000, 'Cartão de crédito', 160), r('d', 2000, 'Dinheiro')]);
    expect(c).toMatchObject({ totalCentavos: 30390, taxaCentavos: 588, liquidoCentavos: 29802, semTaxa: 1 });
    expect(c.porForma).toEqual([
      { forma: 'Cartão de crédito', totalCentavos: 18390, taxaCentavos: 588, liquidoCentavos: 17802 },
      { forma: 'Pix', totalCentavos: 10000, taxaCentavos: 0, liquidoCentavos: 10000 },
      { forma: 'Dinheiro', totalCentavos: 2000, taxaCentavos: 0, liquidoCentavos: 2000 },
    ]);
  });
});

describe('trocar vencimento', () => {
  const titulo = { status: 'aberto', vencimento: '2026-11-10' };
  const ok = { titulo, para: '2026-12-10', motivo: 'Recebe dia 10', hoje: HOJE };

  it('o que falta, na ordem', () => {
    expect(problemaTrocaVencimento({ ...ok, titulo: { ...titulo, status: 'pago' } })).toBe('Essa parcela não está mais em aberto.');
    expect(problemaTrocaVencimento({ ...ok, para: '' })).toBe('Escolha o novo vencimento.');
    expect(problemaTrocaVencimento({ ...ok, para: '2026-11-30' })).toBe('O novo vencimento é hoje ou depois.');
    expect(problemaTrocaVencimento({ ...ok, titulo: { ...titulo, vencimento: '2026-12-10' } })).toBe('O novo vencimento é igual ao atual.');
    expect(problemaTrocaVencimento({ ...ok, motivo: '  ' })).toBe('Escreva o motivo.');
    expect(problemaTrocaVencimento({ ...ok, motivo: 'x'.repeat(201) })).toBe('O motivo vai até 200 caracteres.');
    expect(problemaTrocaVencimento(ok)).toBe('');
    expect(problemaTrocaVencimento({ ...ok, para: HOJE })).toBe('');
  });

  it('o texto da linha do tempo', () => {
    expect(textoDaTrocaDeVencimento({ titulo: { contratoId: 'k1', rotulo: '3 de 10' }, de: '2026-11-10', para: '2026-12-10', motivo: 'Cliente recebe o salário dia 10.' }))
      .toBe('Vencimento da parcela 3 de 10 trocado de 10/11 para 10/12. Motivo: Cliente recebe o salário dia 10.');
    expect(textoDaTrocaDeVencimento({ titulo: { contratoId: null, rotulo: 'Avulsa', descricao: 'Reavaliação física' }, de: '2026-11-20', para: '2026-12-05', motivo: 'Pediu' }))
      .toBe('Vencimento de Reavaliação física trocado de 20/11 para 05/12. Motivo: Pediu.');
    expect(textoDaTrocaDeVencimento({ titulo: { contratoId: 'k1', rotulo: 'Entrada' }, de: '2026-09-05', para: '2026-12-10', motivo: 'x' }))
      .toBe('Vencimento de Entrada trocado de 05/09 para 10/12. Motivo: x.');
  });
});

describe('renegociar', () => {
  const r5 = { id: 'r5', contratoId: 'k1', status: 'aberto', valorCentavos: 12088, vencimento: '2026-11-15' };
  const r6 = { id: 'r6', contratoId: 'k1', status: 'aberto', valorCentavos: 12088, vencimento: '2026-12-15' };
  const ok = { titulos: [r5, r6], totalCentavos: 24176, vezes: 3, primeiroVencimento: '2026-12-05', motivo: 'Desemprego', hoje: HOJE };

  it('o que falta, na ordem', () => {
    expect(problemaRenegociacao({ ...ok, titulos: [] })).toBe('Marque ao menos uma parcela.');
    expect(problemaRenegociacao({ ...ok, titulos: [r5, r5] })).toBe('Uma parcela foi marcada duas vezes.');
    expect(problemaRenegociacao({ ...ok, titulos: [r5, { ...r6, status: 'pago' }] })).toBe('Só parcelas em aberto entram na renegociação.');
    expect(problemaRenegociacao({ ...ok, titulos: [r5, { ...r6, contratoId: 'k2' }] })).toBe('As parcelas precisam ser do mesmo contrato.');
    expect(problemaRenegociacao({ ...ok, titulos: [{ ...r5, contratoId: null }] })).toBe('As parcelas precisam ser do mesmo contrato.');
    // Venda, cobrança à mão e Next Fit contam diferente na comissão: uma origem só.
    expect(problemaRenegociacao({ ...ok, titulos: [r5, { ...r6, origem: 'cobranca' }] })).toBe(ORIGENS_MISTURADAS);
    expect(problemaRenegociacao({ ...ok, titulos: [{ ...r5, origem: 'nextfit' }, { ...r6, origem: 'cobranca' }] })).toBe(ORIGENS_MISTURADAS);
    expect(problemaRenegociacao({ ...ok, titulos: [{ ...r5, origem: 'cobranca' }, { ...r6, origem: 'cobranca' }] })).toBe('');
    const muitas = Array.from({ length: 25 }, (_, i) => ({ ...r5, id: `m${i}` }));
    expect(problemaRenegociacao({ ...ok, titulos: muitas })).toBe('Marque no máximo 24 parcelas.');
    expect(problemaRenegociacao({ ...ok, totalCentavos: null })).toBe('Informe o novo total.');
    expect(problemaRenegociacao({ ...ok, totalCentavos: 0 })).toBe('Informe o novo total.');
    expect(problemaRenegociacao({ ...ok, vezes: 25 })).toBe('Escolha de 1 a 24 parcelas.');
    expect(problemaRenegociacao({ ...ok, totalCentavos: 2, vezes: 3 })).toBe('Cada parcela precisa de pelo menos R$ 0,01.');
    expect(problemaRenegociacao({ ...ok, primeiroVencimento: '' })).toBe('Escolha o primeiro vencimento.');
    expect(problemaRenegociacao({ ...ok, primeiroVencimento: '2026-11-30' })).toBe('O primeiro vencimento é hoje ou depois.');
    expect(problemaRenegociacao({ ...ok, motivo: '' })).toBe('Escreva o motivo.');
    expect(problemaRenegociacao({ ...ok, motivo: 'x'.repeat(201) })).toBe('O motivo vai até 200 caracteres.');
    expect(problemaRenegociacao(ok)).toBe('');
    // Juros e desconto valem: o total é livre.
    expect(problemaRenegociacao({ ...ok, totalCentavos: 99999 })).toBe('');
    // Sem a permissão de cancelar parcela (quem vende), o desconto é recusado; os juros não.
    expect(problemaRenegociacao({ ...ok, totalCentavos: 24175, podeDesconto: false })).toBe('Só o gestor dá desconto na renegociação.');
    expect(problemaRenegociacao({ ...ok, totalCentavos: 24176, podeDesconto: false })).toBe('');
    expect(problemaRenegociacao({ ...ok, totalCentavos: 99999, podeDesconto: false })).toBe('');
  });

  it('as parcelas novas dividem como a venda, com o rótulo da renegociação', () => {
    expect(parcelasDaRenegociacao({ totalCentavos: 24176, vezes: 3, primeiroVencimento: '2026-12-05' })).toEqual([
      { ordem: 0, valorCentavos: 8060, vencimento: '2026-12-05', rotulo: 'Renegociação 1 de 3' },
      { ordem: 1, valorCentavos: 8058, vencimento: '2027-01-05', rotulo: 'Renegociação 2 de 3' },
      { ordem: 2, valorCentavos: 8058, vencimento: '2027-02-05', rotulo: 'Renegociação 3 de 3' },
    ]);
  });

  it('o texto das vezes e o desconto', () => {
    expect(vezesTexto(24000, 3)).toBe('3x de R$ 80,00');
    expect(vezesTexto(24176, 3)).toBe('3x (R$ 80,60 e 2x de R$ 80,58)');
    expect(vezesTexto(10000, 1)).toBe('1x de R$ 100,00');
    expect(descontoDaRenegociacao([r5, r6], 20000)).toBe(4176);
    expect(descontoDaRenegociacao([r5, r6], 30000)).toBe(0);
  });

  it('o texto da linha do tempo', () => {
    expect(textoDaRenegociacao({ titulos: [r5, r6], totalCentavos: 24176, vezes: 3, primeiroVencimento: '2026-12-05', motivo: 'Ficou desempregado em novembro' }))
      .toBe('Renegociação de 2 parcelas (R$ 241,76) em 3x (R$ 80,60 e 2x de R$ 80,58), a primeira em 05/12. Motivo: Ficou desempregado em novembro.');
    expect(textoDaRenegociacao({ titulos: [r5], totalCentavos: 10000, vezes: 1, primeiroVencimento: '2026-12-05', motivo: 'Acordo.' }))
      .toBe('Renegociação de 1 parcela (R$ 120,88) em 1x de R$ 100,00, vencendo em 05/12. Motivo: Acordo.');
  });
});

describe('nova cobrança', () => {
  const ok = { leadId: 'l1', contratoId: null, descricao: 'Reavaliação física', rotulo: '', valorCentavos: 6900, vencimento: HOJE };

  it('o que falta, na ordem', () => {
    expect(problemaNovaCobranca({ ...ok, leadId: null })).toBe('Escolha o cliente.');
    expect(problemaNovaCobranca({ ...ok, contratoId: undefined })).toBe('Escolha de qual contrato é a cobrança.');
    expect(problemaNovaCobranca({ ...ok, descricao: ' ' })).toBe('Diga do que é a cobrança.');
    expect(problemaNovaCobranca({ ...ok, descricao: 'x'.repeat(81) })).toBe('A descrição vai até 80 caracteres.');
    expect(problemaNovaCobranca({ ...ok, contratoId: 'k1', descricao: '', rotulo: '' })).toBe('Diga do que é a cobrança.');
    expect(problemaNovaCobranca({ ...ok, contratoId: 'k1', descricao: '', rotulo: 'x'.repeat(41) })).toBe('Num contrato, o nome da cobrança vai até 40 letras.');
    expect(problemaNovaCobranca({ ...ok, contratoId: 'k1', descricao: 'x'.repeat(81), rotulo: 'Diferença' })).toBe('A descrição vai até 80 caracteres.');
    expect(problemaNovaCobranca({ ...ok, valorCentavos: null })).toBe('Informe o valor.');
    expect(problemaNovaCobranca({ ...ok, valorCentavos: 0 })).toBe('Informe o valor.');
    expect(problemaNovaCobranca({ ...ok, vencimento: '' })).toBe('Escolha o vencimento.');
    expect(problemaNovaCobranca(ok)).toBe('');
    expect(problemaNovaCobranca({ ...ok, contratoId: 'k1', descricao: '', rotulo: 'Diferença' })).toBe('');
  });

  it('o texto da linha do tempo', () => {
    expect(textoDaCobranca({ contratoId: null, descricao: 'Reavaliação física', rotulo: 'Avulsa', valorCentavos: 6900, vencimento: '2026-12-01' }))
      .toBe('Cobrança lançada: Reavaliação física, R$ 69,00, vence 01/12.');
    expect(textoDaCobranca({ contratoId: 'k1', rotulo: 'Diferença', valorCentavos: 5000, vencimento: '2026-12-10' }))
      .toBe('Cobrança lançada: Diferença, R$ 50,00, vence 10/12.');
    expect(textoDaCobranca({ contratoId: 'k1', rotulo: 'Diferença', descricao: 'Ajuste do plano', valorCentavos: 5000, vencimento: '2026-12-10' }))
      .toBe('Cobrança lançada: Diferença (Ajuste do plano), R$ 50,00, vence 10/12.');
  });

  it('na tela, a avulsa mostra a descrição no lugar do rótulo', () => {
    expect(comNomeNaTela({ id: 'a', contratoId: null, rotulo: 'Avulsa', descricao: 'Camiseta' }).rotulo).toBe('Camiseta');
    const doContrato = { id: 'b', contratoId: 'k1', rotulo: '2 de 10' };
    expect(comNomeNaTela(doContrato)).toBe(doContrato);
  });
});

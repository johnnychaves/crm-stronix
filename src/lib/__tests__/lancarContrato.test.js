import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  passosDe, maisVendidos, totalDoContrato, valorPorMes, parcelasDoLancamento,
  chaveDoLancamento, datasPadrao, faltaParaContinuar, maskPercentual, valoresDoLancamento, resumoDasParcelas,
} from '../lancarContrato.js';

const soma = (ps) => ps.reduce((s, p) => s + p.valorCentavos, 0);
const base = { totalCentavos: 24900, inicio: '2026-12-10', limite: 12 };

describe('passosDe', () => {
  it('consultor: plano, início, valor, parcelas', () => {
    expect(passosDe({ mode: 'matricula', gestor: false })).toEqual(['plano', 'inicio', 'valor', 'parcelas']);
  });
  it('gestor ganha o responsável antes das parcelas, na renovação também', () => {
    const ids = ['plano', 'inicio', 'valor', 'responsavel', 'parcelas'];
    expect(passosDe({ mode: 'matricula', gestor: true })).toEqual(ids);
    expect(passosDe({ mode: 'renovacao', gestor: true })).toEqual(ids);
    expect(passosDe({ mode: 'renovacao', gestor: false })).toEqual(['plano', 'inicio', 'valor', 'parcelas']);
  });
});

describe('maisVendidos', () => {
  const planos = [
    { id: 'a', name: 'A', order: 1 }, { id: 'b', name: 'B', order: 2 }, { id: 'c', name: 'C', order: 3 },
    { id: 'd', name: 'D', order: 4 }, { id: 'x', name: 'X', order: 0, active: false },
  ];
  it('três mais contratados, sem inativo', () => {
    const contratos = [{ planId: 'd' }, { planId: 'd' }, { planId: 'c' }, { planId: 'x' }, { planId: 'x' }, { planId: 'x' }];
    expect(maisVendidos(planos, contratos).map((p) => p.id)).toEqual(['d', 'c', 'a']);
  });
  it('sem venda, cai na ordem do catálogo', () => {
    expect(maisVendidos(planos, []).map((p) => p.id)).toEqual(['a', 'b', 'c']);
  });
});

describe('total e valor por mês', () => {
  it('plano mais adicionais, arredondado a centavos', () => {
    expect(totalDoContrato({ valorPlano: 1308, adicionaisTotal: 180 })).toBe(1488);
    expect(totalDoContrato({ valorPlano: 0.1, adicionaisTotal: 0.2 })).toBe(0.3);
    expect(totalDoContrato({ valorPlano: 0, adicionaisTotal: 0 })).toBe(0);
  });
  it('valorPorMes divide e devolve 0 sem duração', () => {
    expect(valorPorMes({ total: 1308, meses: 12 })).toBe(109);
    expect(valorPorMes({ total: 100, meses: 3 })).toBe(33.33);
    expect(valorPorMes({ total: 100, meses: 0 })).toBe(0);
  });
});

describe('datasPadrao', () => {
  it('todo mês no mesmo dia, último dia do mês curto', () => {
    expect(datasPadrao('2027-01-31', 3)).toEqual(['2027-01-31', '2027-02-28', '2027-03-31']);
  });
});

describe('parcelasDoLancamento', () => {
  it('à vista é um título só', () => {
    const r = parcelasDoLancamento({ ...base, jeito: 'avista' });
    expect(r.problema).toBeNull();
    expect(r.parcelas).toEqual([{ rotulo: 'Parcela única', valorCentavos: 24900, vencimento: '2026-12-10', editada: false }]);
  });
  it('parcelado divide igual: 12.000,00 em 5x', () => {
    const r = parcelasDoLancamento({ ...base, jeito: 'parcelado', totalCentavos: 1200000, vezes: 5 });
    expect(r.parcelas.map((p) => p.valorCentavos)).toEqual(Array(5).fill(240000));
    expect(r.parcelas.map((p) => p.rotulo)).toEqual(['1 de 5', '2 de 5', '3 de 5', '4 de 5', '5 de 5']);
    expect(r.parcelas.map((p) => p.vencimento)).toEqual(['2026-12-10', '2027-01-10', '2027-02-10', '2027-03-10', '2027-04-10']);
  });
  it('o resto dos centavos fica na primeira: 100,00 em 3x', () => {
    const r = parcelasDoLancamento({ ...base, jeito: 'parcelado', totalCentavos: 10000, vezes: 3 });
    expect(r.parcelas.map((p) => p.valorCentavos)).toEqual([3334, 3333, 3333]);
  });
  it('entrada primeiro, restante dividido', () => {
    const r = parcelasDoLancamento({ ...base, jeito: 'entrada', entradaCentavos: 5000, vezes: 2 });
    expect(r.problema).toBeNull();
    expect(r.parcelas.map((p) => p.valorCentavos)).toEqual([5000, 9950, 9950]);
    expect(r.parcelas.map((p) => p.rotulo)).toEqual(['Entrada', '1 de 2', '2 de 2']);
    expect(r.parcelas.map((p) => p.vencimento)).toEqual(['2026-12-10', '2027-01-10', '2027-02-10']);
  });
  it('entrada com restante em uma parcela', () => {
    const r = parcelasDoLancamento({ ...base, jeito: 'entrada', entradaCentavos: 5000, vezes: 1 });
    expect(r.parcelas.map((p) => p.valorCentavos)).toEqual([5000, 19900]);
  });
  it('a soma bate sempre', () => {
    for (const [jeito, vezes, entradaCentavos] of [['avista', 1, 0], ['parcelado', 7, 0], ['entrada', 3, 3333]]) {
      const r = parcelasDoLancamento({ ...base, totalCentavos: 99999, jeito, vezes, entradaCentavos });
      expect(soma(r.parcelas)).toBe(99999);
    }
  });
  it('entrada vazia, zero ou não menor que o total é problema', () => {
    for (const entradaCentavos of [undefined, 0, 24900, 30000]) {
      const r = parcelasDoLancamento({ ...base, jeito: 'entrada', vezes: 2, entradaCentavos });
      expect(r.problema).toBe('A entrada precisa ser menor que o total.');
    }
  });
  it('número de parcelas fora do limite', () => {
    expect(parcelasDoLancamento({ ...base, jeito: 'parcelado', vezes: 1 }).problema).toBe('Escolha de 2 a 12 parcelas.');
    expect(parcelasDoLancamento({ ...base, jeito: 'parcelado', vezes: 13 }).problema).toBe('Escolha de 2 a 12 parcelas.');
    expect(parcelasDoLancamento({ ...base, jeito: 'parcelado', vezes: 7, limite: 6 }).problema).toBe('Escolha de 2 a 6 parcelas.');
    expect(parcelasDoLancamento({ ...base, jeito: 'parcelado', vezes: 6, limite: 6 }).problema).toBeNull();
    expect(parcelasDoLancamento({ ...base, jeito: 'entrada', entradaCentavos: 5000, vezes: 0 }).problema).toBe('Escolha de 1 a 12 parcelas.');
  });
  it('data editada fica na parcela e marca editada', () => {
    const r = parcelasDoLancamento({ ...base, jeito: 'parcelado', vezes: 3, datasEditadas: { 1: '2027-01-20' } });
    expect(r.problema).toBeNull();
    expect(r.parcelas.map((p) => p.vencimento)).toEqual(['2026-12-10', '2027-01-20', '2027-02-10']);
    expect(r.parcelas.map((p) => p.editada)).toEqual([false, true, false]);
  });
  it('data anterior à da parcela de antes dá problema', () => {
    const r = parcelasDoLancamento({ ...base, jeito: 'parcelado', vezes: 3, datasEditadas: { 2: '2026-12-20' } });
    expect(r.problema).toBe('As datas precisam seguir a ordem das parcelas.');
    expect(r.parcelas).toHaveLength(3);
  });
  it('data editada vazia pede a data', () => {
    const r = parcelasDoLancamento({ ...base, jeito: 'parcelado', vezes: 2, datasEditadas: { 0: '' } });
    expect(r.problema).toBe('Toda parcela precisa de uma data de vencimento.');
  });
  it('total zero não tem o que receber', () => {
    expect(parcelasDoLancamento({ ...base, totalCentavos: 0, jeito: 'parcelado', vezes: 3 })).toEqual({ parcelas: [], problema: null });
  });
});

describe('chaveDoLancamento', () => {
  it('muda com jeito, vezes, entrada, início e total, para as datas editadas saírem', () => {
    const k = chaveDoLancamento({ ...base, jeito: 'parcelado', vezes: 3 });
    expect(chaveDoLancamento({ ...base, jeito: 'parcelado', vezes: 3 })).toBe(k);
    for (const mudou of [{ vezes: 4 }, { jeito: 'avista' }, { entradaCentavos: 100 }, { inicio: '2026-12-11' }, { totalCentavos: 1 }]) {
      expect(chaveDoLancamento({ ...base, jeito: 'parcelado', vezes: 3, ...mudou })).not.toBe(k);
    }
  });
});

describe('faltaParaContinuar', () => {
  const ok = {
    plano: { id: 'p' }, inicioProblema: null, descontoLigado: false, descontoValor: '', pedeMotivo: false,
    motivo: null, motivoDe: null, adicionalInvalido: false, parcelas: { parcelas: [], problema: null }, responsavel: { troca: false, motivo: '' },
  };
  const falta = (passo, estado) => faltaParaContinuar({ passo, estado: { ...ok, ...estado } });
  it('tudo certo devolve null', () => {
    for (const p of ['plano', 'inicio', 'valor', 'responsavel', 'parcelas']) expect(falta(p, {})).toBeNull();
  });
  it('sem plano', () => {
    expect(falta('plano', { plano: null })).toBe('Escolha um plano para continuar.');
  });
  it('início com problema devolve a frase dele', () => {
    expect(falta('inicio', { inicioProblema: 'A renovação precisa começar depois.' })).toBe('A renovação precisa começar depois.');
  });
  it('desconto ligado sem valor', () => {
    expect(falta('valor', { descontoLigado: true, descontoValor: '' })).toBe('Informe o desconto.');
    expect(falta('valor', { descontoLigado: true, descontoValor: '10' })).toBeNull();
  });
  it('adicional com valor inválido', () => {
    expect(falta('valor', { adicionalInvalido: true })).toBe('Informe o valor por mês do adicional.');
  });
  it('motivo pedido: diz qual dos dois', () => {
    expect(falta('valor', { pedeMotivo: true, motivoDe: 'desconto' })).toBe('Escolha o motivo do desconto.');
    expect(falta('valor', { pedeMotivo: true, motivoDe: 'adicional' })).toBe('Escolha o motivo do preço do adicional.');
    expect(falta('valor', { pedeMotivo: true, motivoDe: 'desconto', motivo: 'Campanha' })).toBeNull();
    expect(falta('valor', { pedeMotivo: false, motivoDe: 'desconto' })).toBeNull();
  });
  it('troca de responsável sem motivo', () => {
    expect(falta('responsavel', { responsavel: { troca: true, motivo: '  ' } })).toBe('Escreva o motivo da troca do responsável.');
    expect(falta('responsavel', { responsavel: { troca: true, motivo: 'Atendeu o cliente' } })).toBeNull();
    expect(falta('responsavel', { responsavel: { troca: false, motivo: '' } })).toBeNull();
  });
  it('parcelas com problema devolve a frase', () => {
    expect(falta('parcelas', { parcelas: { parcelas: [], problema: 'A entrada precisa ser menor que o total.' } })).toBe('A entrada precisa ser menor que o total.');
  });
});

describe('lancarContrato.js continua puro', () => {
  const IMPORT_RE = /\b(?:import|export)\b[^'"`;]*?\bfrom\s*['"]([^'"]+)['"]/g;
  const REPO = fileURLToPath(new URL('../../../', import.meta.url));
  const visitados = new Set();
  const pacotes = new Set();
  const visitar = (arq) => {
    if (visitados.has(arq)) return;
    visitados.add(arq);
    const texto = readFileSync(arq, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
    for (const m of texto.matchAll(IMPORT_RE)) {
      if (m[1].startsWith('.')) visitar(path.resolve(path.dirname(arq), m[1]));
      else pacotes.add(m[1]);
    }
  };
  it('não chega a pacote nem a módulo do navegador', () => {
    visitar(path.join(REPO, 'src/lib/lancarContrato.js'));
    expect([...pacotes]).toEqual([]);
    const nomes = [...visitados].map((f) => path.relative(REPO, f));
    expect(nomes.filter((f) => /firebase\.js|dailyGoal\.js|funnels\.js|\.jsx$/.test(f))).toEqual([]);
  });
});

describe('maskPercentual e valoresDoLancamento', () => {
  it('a porcentagem aceita só dígitos e uma vírgula, uma casa, até 100', () => {
    expect(maskPercentual('1a0')).toBe('10');
    expect(maskPercentual('12,55')).toBe('12,5');
    expect(maskPercentual('100')).toBe('100');
    expect(maskPercentual('10.5')).toBe('10,5');
    expect(maskPercentual('1,2,3')).toBe('1,2');
    expect(maskPercentual(',5')).toBe('0,5');
    expect(maskPercentual('')).toBe('');
  });
  it('o que passa de 100 é recusado e fica o valor anterior', () => {
    expect(maskPercentual('150', '15')).toBe('15');
    expect(maskPercentual('150')).toBe('');
    expect(maskPercentual('100,1', '100')).toBe('100');
    expect(maskPercentual('1000', '100')).toBe('100');
  });
  it('valor final que não serve trava o passo Valor com a frase dele', () => {
    expect(faltaParaContinuar({ passo: 'valor', estado: { plano: {}, descontoLigado: true, descontoValor: '3.000,00', foraDoFinal: 'Não serve.' } }))
      .toBe('Não serve.');
  });
  const plano = { id: 'p', value: 1200, durationMonths: 12, modalityIds: ['m1'], adicionaisAceitos: ['a1'] };
  const catalogo = [{ id: 'a1', name: 'Pilates', modalidadeId: 'm2', valorMensal: 10, ativo: true }];
  it('desconto só no plano, adicional somado por fora, motivo do desconto ou do preço', () => {
    const base = { descontoLigado: true, descontoModo: 'percent', descontoValor: '10', adicionais: { a1: '10,00' } };
    const v = valoresDoLancamento({ plano, catalogo, est: base });
    expect(v.total).toBe(1200 * 0.9 + 120);
    expect(v.motivoDe).toBe('desconto');
    const fora = valoresDoLancamento({ plano, catalogo, est: { adicionais: { a1: '8' } } });
    expect(fora.total).toBe(1200 + 96);
    expect(fora.motivoDe).toBe('adicional');
    expect(valoresDoLancamento({ plano, catalogo, est: { adicionais: { a1: '10,00' } } }).pedeMotivo).toBe(false);
  });
  it('valor final acima da tabela não dá desconto e o contrato sai pela tabela', () => {
    const v = valoresDoLancamento({ plano, catalogo, est: { descontoLigado: true, descontoModo: 'final', descontoValor: '1.500,00' } });
    expect(v.foraDoFinal.replace(/\s/g, ' ')).toBe('O valor final não pode passar de R$ 1.200,00, o contrato sem desconto.');
    expect(v.hasDiscount).toBe(false);
    expect(v.total).toBe(1200);
  });
  // O bug: com adicional, digitar o total combinado passava da tabela do plano e o contrato
  // ficava parado no valor cheio (plano 2.988,00, adicional 118,80, combinado 3.001,50).
  it('valor final é o total do contrato, com o adicional dentro', () => {
    const conta = (descontoValor) => valoresDoLancamento({
      plano: { ...plano, value: 2988 }, catalogo, est: { descontoLigado: true, descontoModo: 'final', descontoValor, adicionais: { a1: '9,90' } },
    });
    const v = conta('3.001,50');
    expect(v).toMatchObject({ total: 3001.5, finalValue: 2882.7, discountValue: 105.3, foraDoFinal: null });
    expect(conta('3.106,80')).toMatchObject({ total: 3106.8, hasDiscount: false, foraDoFinal: null });
    expect(conta('3.106,81').foraDoFinal.replace(/\s/g, ' ')).toContain('não pode passar de R$ 3.106,80');
    expect(conta('118,80')).toMatchObject({ total: 118.8, finalValue: 0, foraDoFinal: null });
    expect(conta('100,00').foraDoFinal.replace(/\s/g, ' ')).toContain('não pode ser menor que R$ 118,80');
    expect(conta('100,00').total).toBe(3106.8);
    expect(conta('')).toMatchObject({ total: 3106.8, foraDoFinal: null });
  });
});

// Bug de 14/12/2026: com o passo "Contrato para assinar" depois das Parcelas,
// o resumo das Parcelas caía no do Valor e dizia "Sem desconto".
describe('resumoDasParcelas', () => {
  const nbsp = (t) => t.replace(/\u00a0/g, ' ');
  it('à vista diz o valor e o vencimento', () => {
    const { parcelas } = parcelasDoLancamento({ ...base, totalCentavos: 298800, jeito: 'avista' });
    expect(nbsp(resumoDasParcelas({ jeito: 'avista', parcelas }))).toBe('À vista, R$ 2.988,00, vence 10/12/2026');
  });
  it('parcelado diz quantas e o valor das outras', () => {
    const { parcelas } = parcelasDoLancamento({ ...base, totalCentavos: 298800, jeito: 'parcelado', vezes: 12 });
    expect(nbsp(resumoDasParcelas({ jeito: 'parcelado', parcelas }))).toBe('12x de R$ 249,00');
  });
  it('com entrada diz a entrada e o restante', () => {
    const { parcelas } = parcelasDoLancamento({ ...base, totalCentavos: 100000, jeito: 'entrada', vezes: 3, entradaCentavos: 40000 });
    expect(nbsp(resumoDasParcelas({ jeito: 'entrada', parcelas }))).toBe('Entrada de R$ 400,00 e 3x de R$ 200,00');
  });
  it('nunca fala de desconto', () => {
    expect(resumoDasParcelas({ jeito: 'avista', parcelas: [] })).not.toMatch(/desconto/i);
  });
});

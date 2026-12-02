import { describe, expect, it } from 'vitest';
import {
  COLUNAS_CONTAS_RECEBER, faltamColunas, isoDeData, lerLinha, motivoFora,
  contratoDaLinha, rotuloNextFit, tituloDaLinha, chavesComOcorrencia,
  ordensNoContrato, notaDoCasamento,
} from '../nextFitTitulos.js';
import { normalizeName } from '../clientImport.js';

const linhaCrua = (extra = {}) => ({
  Cliente: 'Maria Teste da Silva', Descrição: 'Clube + Start (12 meses)', 'Data de emissão': '10/04/2026',
  'Data de vencimento': '10/05/2026', DDD: '51', Telefone: '99999-0001', Valor: 109.9, Situação: 'Aberto', ...extra,
});

describe('cabeçalho e datas', () => {
  it('confere as colunas que a importação usa', () => {
    expect(faltamColunas(Object.keys(linhaCrua()))).toEqual([]);
    expect(faltamColunas(['Cliente', 'Valor'])).toEqual(COLUNAS_CONTAS_RECEBER.filter((c) => !['Cliente', 'Valor'].includes(c)));
  });
  it('lê dd/mm/aaaa e recusa o resto', () => {
    expect(isoDeData('05/02/2026')).toBe('2026-02-05');
    expect(isoDeData(' 05/02/2026 ')).toBe('2026-02-05');
    expect(isoDeData('2026-02-05')).toBe(null);
    expect(isoDeData('')).toBe(null);
  });
  it('recusa data que não existe no calendário', () => {
    expect(isoDeData('31/02/2026')).toBe(null);
    expect(isoDeData('99/99/2026')).toBe(null);
    expect(isoDeData('29/02/2028')).toBe('2028-02-29');
    expect(isoDeData('29/02/2026')).toBe(null);
  });
});

describe('lerLinha', () => {
  it('monta a linha com o valor em centavos, o nome e a chave do telefone', () => {
    expect(lerLinha(linhaCrua())).toMatchObject({
      descricao: 'Clube + Start (12 meses)', emissao: '2026-04-10', vencimento: '2026-05-10', valorCentavos: 10990,
      situacao: 'Aberto', nameLower: normalizeName('Maria Teste da Silva'), phoneKey: '5199990001',
    });
  });
  it('a chave da linha é estável, não depende do Valor e muda com cliente, descrição e datas', () => {
    const base = lerLinha(linhaCrua()).chave;
    expect(lerLinha(linhaCrua()).chave).toBe(base);
    expect(lerLinha(linhaCrua({ Valor: 115.4 })).chave).toBe(base);
    expect(lerLinha(linhaCrua({ 'Data de vencimento': '10/06/2026' })).chave).not.toBe(base);
    expect(lerLinha(linhaCrua({ Descrição: 'Outra' })).chave).not.toBe(base);
  });
  it('valor com ponto flutuante vira centavo inteiro', () => {
    expect(lerLinha(linhaCrua({ Valor: 0.1 + 0.2 })).valorCentavos).toBe(30);
  });
});

describe('chavesComOcorrencia', () => {
  it('numera as linhas iguais dentro do arquivo, na ordem em que aparecem', () => {
    const a = lerLinha(linhaCrua());
    const b = lerLinha(linhaCrua({ 'Data de vencimento': '10/06/2026' }));
    const a2 = lerLinha(linhaCrua({ Valor: 50 }));
    expect(chavesComOcorrencia([a, b, a2])).toEqual([`${a.chave}#1`, `${b.chave}#1`, `${a.chave}#2`]);
  });
});

describe('motivoFora', () => {
  it('só entra Aberto, e nunca o No Limit', () => {
    expect(motivoFora(lerLinha(linhaCrua()))).toBe(null);
    expect(motivoFora(lerLinha(linhaCrua({ Situação: 'Em andamento' })))).toBe('Em andamento (recorrência na Next Fit)');
    expect(motivoFora(lerLinha(linhaCrua({ Situação: 'Recebido' })))).toBe('Situação Recebido');
    expect(motivoFora(lerLinha(linhaCrua({ Descrição: 'Plano No Limit I Musculação, Taxa de matrícula' })))).toBe('No Limit (recorrência na Next Fit)');
    expect(motivoFora(lerLinha(linhaCrua({ Valor: 0 })))).toBe('Valor inválido');
    expect(motivoFora(lerLinha(linhaCrua({ 'Data de vencimento': 'x' })))).toBe('Vencimento inválido');
  });
  it('sem descrição a linha fica de fora: viraria avulsa sem descrição', () => {
    expect(motivoFora(lerLinha(linhaCrua({ Descrição: '  ' })))).toBe('Sem descrição');
  });
});

describe('contratoDaLinha', () => {
  const planMap = { [normalizeName('Clube + Start (12 meses)')]: 'start', [normalizeName('Taxa de matrícula')]: '__skip__' };
  const k = (id, extra = {}) => ({ id, planId: 'start', status: 'ativo', startsAt: new Date(2026, 3, 1), endsAt: new Date(2027, 3, 1), ...extra });
  const l = lerLinha(linhaCrua());

  it('um contrato do plano, não cancelado, com a emissão na vigência: é ele', () => {
    expect(contratoDaLinha(l, [k('a'), k('b', { status: 'cancelado' }), k('c', { planId: 'outro' })], planMap)?.id).toBe('a');
  });
  it('um contrato só, mas a emissão fora da vigência: avulsa', () => {
    const de2025 = lerLinha(linhaCrua({ 'Data de emissão': '10/04/2025', 'Data de vencimento': '10/05/2025' }));
    expect(contratoDaLinha(de2025, [k('a')], planMap)).toBe(null);
    expect(contratoDaLinha(lerLinha(linhaCrua({ 'Data de emissão': '' })), [k('a')], planMap)).toBe(null);
  });
  it('a emissão no último dia do contrato ainda é dele (o fim é a meia-noite desse dia)', () => {
    const noFim = lerLinha(linhaCrua({ 'Data de emissão': '01/04/2027', 'Data de vencimento': '01/05/2027' }));
    expect(contratoDaLinha(noFim, [k('a')], planMap)?.id).toBe('a');
    const noInicio = lerLinha(linhaCrua({ 'Data de emissão': '01/04/2026' }));
    expect(contratoDaLinha(noInicio, [k('a', { startsAt: new Date(2026, 3, 1, 15) })], planMap)?.id).toBe('a');
    const depois = lerLinha(linhaCrua({ 'Data de emissão': '02/04/2027', 'Data de vencimento': '02/05/2027' }));
    expect(contratoDaLinha(depois, [k('a')], planMap)).toBe(null);
  });
  it('dois do plano: vale o único cuja vigência contém a emissão', () => {
    expect(contratoDaLinha(l, [k('a'), k('b', { startsAt: new Date(2025, 3, 1), endsAt: new Date(2026, 2, 1) })], planMap)?.id).toBe('a');
  });
  it('sem contrato único, sem plano na tabela ou com plano marcado para pular: avulsa', () => {
    expect(contratoDaLinha(l, [k('a'), k('b')], planMap)).toBe(null);
    expect(contratoDaLinha(l, [], planMap)).toBe(null);
    expect(contratoDaLinha(lerLinha(linhaCrua({ Descrição: 'Barrinha I Protwins' })), [k('a')], planMap)).toBe(null);
    expect(contratoDaLinha(lerLinha(linhaCrua({ Descrição: 'Taxa de matrícula' })), [k('a')], planMap)).toBe(null);
  });
});

describe('tituloDaLinha', () => {
  const l = lerLinha(linhaCrua());
  it('no contrato: rótulo da Next Fit e a ordem pedida', () => {
    expect(tituloDaLinha({ linha: l, leadId: 'l1', contratoId: 'k1', ordem: 3, tenantId: 'acad' })).toEqual({
      tenantId: 'acad', leadId: 'l1', contratoId: 'k1', rotulo: 'Next Fit, venc. 05/2026', ordem: 3,
      valorCentavos: 10990, vencimento: '2026-05-10', status: 'aberto', donoAuthUid: null,
      criadoPorId: null, criadoPorNome: 'Importação Next Fit', descricao: 'Clube + Start (12 meses)', origem: 'nextfit',
    });
  });
  it('avulsa: sem contrato, rótulo Avulsa, ordem 1 e a descrição cortada em 80', () => {
    const t = tituloDaLinha({ linha: lerLinha(linhaCrua({ Descrição: 'x'.repeat(100) })), leadId: 'l1', contratoId: null, ordem: 99, tenantId: 'acad' });
    expect(t).toMatchObject({ contratoId: null, rotulo: 'Avulsa', ordem: 1 });
    expect(t.descricao).toHaveLength(80);
  });
  it('rotuloNextFit', () => {
    expect(rotuloNextFit('2026-12-05')).toBe('Next Fit, venc. 12/2026');
  });
});

describe('ordensNoContrato', () => {
  it('numera as parcelas de cada contrato pela data de vencimento, depois da maior que já existe', () => {
    const e = (id, contratoId, vencimento) => ({ id, contratoId, linha: { vencimento } });
    const entradas = [e('x', 'k1', '2026-07-10'), e('y', 'k1', '2026-05-10'), e('z', 'k2', '2026-06-10'), e('w', null, '2026-01-10'), e('v', 'k1', '2026-06-10')];
    expect(ordensNoContrato(entradas, new Map([['k1', 2]]))).toEqual(new Map([['y', 3], ['v', 4], ['x', 5], ['z', 1], ['w', 1]]));
  });
});

describe('notaDoCasamento', () => {
  it('avisa só quando o casamento foi pelo telefone', () => {
    expect(notaDoCasamento('phone')).toBe(' (casado pelo telefone, conferir)');
    expect(notaDoCasamento('name')).toBe('');
  });
});

import { describe, expect, it } from 'vitest';
import {
  COLUNAS_CONTAS_RECEBER, faltamColunas, isoDeData, lerLinha, motivoFora,
  contratoDaLinha, rotuloNextFit, tituloDaLinha,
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
});

describe('lerLinha', () => {
  it('monta a linha com o valor em centavos, o nome e a chave do telefone', () => {
    expect(lerLinha(linhaCrua())).toMatchObject({
      descricao: 'Clube + Start (12 meses)', emissao: '2026-04-10', vencimento: '2026-05-10', valorCentavos: 10990,
      situacao: 'Aberto', nameLower: normalizeName('Maria Teste da Silva'), phoneKey: '5199990001',
    });
  });
  it('a chave da linha é estável e muda com qualquer campo dela', () => {
    expect(lerLinha(linhaCrua()).chave).toBe(lerLinha(linhaCrua()).chave);
    expect(lerLinha(linhaCrua({ Valor: 110 })).chave).not.toBe(lerLinha(linhaCrua()).chave);
  });
  it('valor com ponto flutuante vira centavo inteiro', () => {
    expect(lerLinha(linhaCrua({ Valor: 0.1 + 0.2 })).valorCentavos).toBe(30);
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
});

describe('contratoDaLinha', () => {
  const planMap = { [normalizeName('Clube + Start (12 meses)')]: 'start', [normalizeName('Taxa de matrícula')]: '__skip__' };
  const k = (id, extra = {}) => ({ id, planId: 'start', status: 'ativo', startsAt: new Date(2026, 3, 1), endsAt: new Date(2027, 3, 1), ...extra });
  const l = lerLinha(linhaCrua());

  it('um contrato do plano, não cancelado: é ele', () => {
    expect(contratoDaLinha(l, [k('a'), k('b', { status: 'cancelado' }), k('c', { planId: 'outro' })], planMap)?.id).toBe('a');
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
      valorCentavos: 10990, vencimento: '2026-05-10', status: 'aberto',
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

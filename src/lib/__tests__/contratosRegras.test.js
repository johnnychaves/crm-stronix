// src/lib/__tests__/contratosRegras.test.js
// As regras da tela Contratos (spec 2026-11-28-contratos-e-configuracoes,
// seção 3): a leitura dos campos novos, os textos da tabela, o rascunho do
// editor, a validação, o que vai para stronix_planos e as linhas da tabela.
import { describe, it, expect } from 'vitest';
import {
  TIPOS_CONTRATO, tipoDoPlano, regraDeTrancamento, parcelasNoCartao, trancamentoTexto, parcelamentoTexto,
  duracaoTexto, rascunhoDoPlano, problemaDoContrato, planoDoRascunho, linhasDeContratos,
} from '../contratosRegras.js';

const planoNovo = (over = {}) => ({ ...rascunhoDoPlano(null), name: 'Clube+ Start', value: '1.308,00', durationMonths: '12', ...over });

describe('leitura dos campos do contrato', () => {
  it('sem os campos novos, o contrato é o de antes: sem recorrência, tranca sem limite, à vista', () => {
    expect(tipoDoPlano({})).toBe(TIPOS_CONTRATO.SEM_RECORRENCIA);
    expect(tipoDoPlano(null)).toBe(TIPOS_CONTRATO.SEM_RECORRENCIA);
    expect(regraDeTrancamento({})).toEqual({ permite: true, maxDias: null, maxVezes: null });
    expect(parcelasNoCartao({})).toBe(1);
  });

  it('lê os campos gravados e descarta número fora da faixa', () => {
    expect(tipoDoPlano({ tipo: 'com_recorrencia' })).toBe(TIPOS_CONTRATO.COM_RECORRENCIA);
    expect(tipoDoPlano({ tipo: 'outro' })).toBe(TIPOS_CONTRATO.SEM_RECORRENCIA);
    expect(regraDeTrancamento({ trancamento: { permite: true, maxDias: 90, maxVezes: 2 } })).toEqual({ permite: true, maxDias: 90, maxVezes: 2 });
    expect(regraDeTrancamento({ trancamento: { permite: true, maxDias: 0, maxVezes: 'x' } })).toEqual({ permite: true, maxDias: null, maxVezes: null });
    expect(regraDeTrancamento({ trancamento: { permite: false, maxDias: 90 } })).toEqual({ permite: false, maxDias: null, maxVezes: null });
    expect(parcelasNoCartao({ parcelasCartao: 12 })).toBe(12);
    expect(parcelasNoCartao({ parcelasCartao: 1 })).toBe(1);
    expect(parcelasNoCartao({ parcelasCartao: 30 })).toBe(1);
  });
});

describe('textos da tabela', () => {
  it('trancamento', () => {
    expect(trancamentoTexto({ permite: false })).toBe('Não tranca');
    expect(trancamentoTexto({ permite: true, maxDias: null, maxVezes: null })).toBe('Sem limite');
    expect(trancamentoTexto({ permite: true, maxDias: 90, maxVezes: 2 })).toBe('Até 90 dias, 2 vezes');
    expect(trancamentoTexto({ permite: true, maxDias: 1, maxVezes: null })).toBe('Até 1 dia');
    expect(trancamentoTexto({ permite: true, maxDias: null, maxVezes: 1 })).toBe('Até 1 vez');
  });

  it('parcelamento e duração', () => {
    expect(parcelamentoTexto(1)).toBe('À vista');
    expect(parcelamentoTexto(12)).toBe('Em até 12x no cartão');
    expect(duracaoTexto(1)).toBe('1 mês');
    expect(duracaoTexto(12)).toBe('12 meses');
  });
});

describe('rascunho, validação e gravação', () => {
  it('o rascunho de um plano gravado traz os campos para o editor', () => {
    const d = rascunhoDoPlano({ id: 'p1', name: 'Flow', value: 2988, durationMonths: 12, modalityIds: ['m1'], active: false, trancamento: { permite: true, maxDias: 90, maxVezes: null }, parcelasCartao: 10 });
    expect(d).toMatchObject({ id: 'p1', name: 'Flow', durationMonths: '12', modalityIds: ['m1'], active: false, trancaPermite: true, trancaDias: '90', trancaVezes: '', parcelaPermite: true, parcelas: '10' });
    expect(d.value).not.toBe('');
  });

  it('o contrato novo nasce como o ausente', () => {
    expect(rascunhoDoPlano(null)).toEqual({
      id: null, name: '', value: '', durationMonths: '1', modalityIds: [], active: true,
      trancaPermite: true, trancaDias: '', trancaVezes: '', parcelaPermite: false, parcelas: '',
    });
  });

  it('diz o primeiro problema, na ordem dos campos', () => {
    const planos = [{ id: 'p1', name: 'Clube+ Start' }];
    expect(problemaDoContrato(planoNovo({ name: ' ' }), planos)).toMatchObject({ field: 'name' });
    expect(problemaDoContrato(planoNovo({ name: 'clube+ start ' }), planos)).toMatchObject({ field: 'name', message: 'Já existe um contrato com esse nome.' });
    expect(problemaDoContrato(planoNovo({ id: 'p1' }), planos)).toBeNull();
    expect(problemaDoContrato(planoNovo({ durationMonths: '0' }), [])).toMatchObject({ field: 'durationMonths' });
    expect(problemaDoContrato(planoNovo({ value: 'abc' }), [])).toMatchObject({ field: 'value' });
    expect(problemaDoContrato(planoNovo({ trancaDias: '400' }), [])).toMatchObject({ field: 'trancaDias' });
    expect(problemaDoContrato(planoNovo({ trancaVezes: '0' }), [])).toMatchObject({ field: 'trancaVezes' });
    expect(problemaDoContrato(planoNovo({ trancaPermite: false, trancaDias: '400' }), [])).toBeNull();
    expect(problemaDoContrato(planoNovo({ parcelaPermite: true, parcelas: '1' }), [])).toMatchObject({ field: 'parcelas' });
    expect(problemaDoContrato(planoNovo({ parcelaPermite: true, parcelas: '12' }), [])).toBeNull();
  });

  it('grava o tipo, a regra de trancamento e o parcelamento', () => {
    expect(planoDoRascunho(planoNovo({ modalityIds: ['m1'], trancaDias: '90', trancaVezes: '2', parcelaPermite: true, parcelas: '12' }))).toEqual({
      name: 'Clube+ Start', value: 1308, durationMonths: 12, modalityIds: ['m1'], active: true,
      tipo: 'sem_recorrencia', trancamento: { permite: true, maxDias: 90, maxVezes: 2 }, parcelasCartao: 12,
    });
    expect(planoDoRascunho(planoNovo({ trancaPermite: false, trancaDias: '90' }))).toMatchObject({
      trancamento: { permite: false, maxDias: null, maxVezes: null }, parcelasCartao: 1,
    });
    expect(planoDoRascunho(planoNovo())).toMatchObject({ trancamento: { permite: true, maxDias: null, maxVezes: null } });
  });
});

describe('linhas da tabela', () => {
  const planos = [
    { id: 'a', name: 'Antigo', active: false, modalityIds: ['m1'] },
    { id: 'b', name: 'Start', modalityIds: ['m1'] },
    { id: 'c', name: 'Flow', modalityIds: ['m2', 'm1'] },
  ];
  const tipos = [
    { id: 'f1', name: 'Pilates 2 aulas', modalidadeId: 'm2', ativo: false },
    { id: 'f2', name: 'Musculação 7 dias', modalidadeId: 'm1', ativo: true },
  ];

  it('os inativos vão para o fim, e a contagem é a de cada tipo', () => {
    const r = linhasDeContratos(planos, tipos, {});
    expect(r.contratos.map((p) => p.id)).toEqual(['b', 'c', 'a']);
    expect(r.freepass.map((t) => t.id)).toEqual(['f2', 'f1']);
    expect(r.contagem).toEqual({ todos: 5, contratos: 3, freepass: 2 });
  });

  it('o tipo esconde o outro bloco, e a contagem segue a modalidade', () => {
    expect(linhasDeContratos(planos, tipos, { tipo: 'freepass' }).contratos).toEqual([]);
    expect(linhasDeContratos(planos, tipos, { tipo: 'contratos' }).freepass).toEqual([]);
    const r = linhasDeContratos(planos, tipos, { modalidade: 'm2' });
    expect(r.contratos.map((p) => p.id)).toEqual(['c']);
    expect(r.freepass.map((t) => t.id)).toEqual(['f1']);
    expect(r.contagem).toEqual({ todos: 2, contratos: 1, freepass: 1 });
  });
});

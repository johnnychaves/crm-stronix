// src/lib/__tests__/planoRecorrente.test.js
// O plano com recorrência (24/12/2026): o valor de cada mês, a duração e o que
// acontece no fim, do rascunho até o que vai para stronix_planos e de volta.
import { describe, it, expect } from 'vitest';
import {
  ehRecorrente, mensalidadeCentavos, parcelasNoCartao, planoDoRascunho, problemaDoContrato, rascunhoDoPlano,
  recorrenciaTexto, regraDeRecorrencia,
} from '../contratosRegras.js';

const rascunho = (over = {}) => ({
  ...rascunhoDoPlano(null), tipo: 'com_recorrencia', name: 'Clube 12 meses', valorMensal: '273,90', durationMonths: '12', ...over,
});

describe('o plano com recorrência', () => {
  it('grava o total, o tipo e a escolha do fim, e volta igual para o editor', () => {
    const plano = planoDoRascunho(rascunho({ renova: true, avisoDias: '30' }));
    expect(plano).toMatchObject({
      tipo: 'com_recorrencia', value: 3286.8, durationMonths: 12, parcelasCartao: 1, recorrencia: { renova: true, avisoDias: 30 },
    });
    expect(ehRecorrente(plano)).toBe(true);
    expect(mensalidadeCentavos(plano)).toBe(27390);
    expect(rascunhoDoPlano(plano)).toMatchObject({ tipo: 'com_recorrencia', valorMensal: '273,90', renova: true, avisoDias: '30' });
    expect(recorrenciaTexto(plano)).toBe('12x no cartão, renova sozinho');
  });

  it('sem a escolha gravada, não renova, e o aviso fora da faixa vira 30 dias', () => {
    expect(regraDeRecorrencia({ tipo: 'com_recorrencia' })).toEqual({ renova: false, avisoDias: 30 });
    expect(regraDeRecorrencia({ tipo: 'com_recorrencia', recorrencia: { renova: 'sim', avisoDias: 400 } })).toEqual({ renova: false, avisoDias: 30 });
    expect(regraDeRecorrencia({ recorrencia: { renova: true } })).toBeNull();
  });

  it('o parcelamento que sobrou no rascunho não vai para o plano recorrente', () => {
    expect(parcelasNoCartao(planoDoRascunho(rascunho({ parcelaPermite: true, parcelas: '12' })))).toBe(1);
  });

  it('o plano sem recorrência não ganha o campo novo', () => {
    expect(planoDoRascunho({ ...rascunhoDoPlano(null), name: 'A', value: '100', durationMonths: '1' })).not.toHaveProperty('recorrencia');
  });

  it.each([
    [{ durationMonths: '1' }, 'durationMonths'],
    [{ durationMonths: '36' }, 'durationMonths'],
    [{ valorMensal: '' }, 'valorMensal'],
    [{ valorMensal: '2,00' }, 'valorMensal'],
    [{ renova: true, avisoDias: '' }, 'avisoDias'],
    [{ renova: true, avisoDias: '3' }, 'avisoDias'],
  ])('barra %o no campo %s', (over, field) => {
    expect(problemaDoContrato(rascunho(over), [])).toMatchObject({ field });
  });

  it('sem renovar, o aviso não é conferido, e o valor total do outro tipo não é pedido', () => {
    expect(problemaDoContrato(rascunho({ avisoDias: '' }), [])).toBeNull();
  });
});

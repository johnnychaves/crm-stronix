// O contrato grava o adicional de modalidade (spec 2026-11-30): um value e um
// listValue só, com a soma do plano e dos adicionais.
import { describe, it, expect } from 'vitest';
import { planPartOf, buildContractActivate, buildContractEdit, buildMatriculaWrites, contractDiscountOf, correctionNeedsReason, editListValueOf } from '../contracts.js';
import { adicionalLinha } from '../adicionais.js';
import { contractEventOf } from '../timeline.js';

const D = (y, m, d) => new Date(y, m - 1, d);
const AGORA = new Date(2026, 10, 30, 10);
const flow = { id: 'flow', name: 'Flow', value: 2760, durationMonths: 12 };
const musc = { id: 'ad1', name: 'Musculação', modalidadeId: 'm1', valorMensal: 9.9 };
const lead = { id: 'l1', name: 'Ana', consultantId: 'c1', consultantName: 'Bia', consultantAuthUid: 'u1' };
const venda = (extra = {}) => buildMatriculaWrites({ lead, plan: flow, value: 2484, startsAt: D(2026, 12, 1), appUser: {}, now: AGORA, ...extra });
const linha = (valorMensal, meses = 12) => adicionalLinha({ adicional: musc, meses, valorMensal });

describe('buildMatriculaWrites com adicional', () => {
  it('sem adicionais não grava a chave', () => {
    const { contract } = venda();
    expect('adicionais' in contract).toBe(false);
    expect(contract.value).toBe(2484);
    expect(contract.listValue).toBe(2760);
    expect('adicionais' in venda({ adicionais: [] }).contract).toBe(false);
  });

  it('soma o adicional na tabela', () => {
    const w = venda({ adicionais: [linha(9.9)] });
    expect(w.contract.value).toBe(2602.8);
    expect(w.contract.listValue).toBe(2878.8);
    expect(w.contract.adicionais).toHaveLength(1);
    expect(w.contract.adicionais[0]).toMatchObject({ total: 118.8, totalTabela: 118.8, meses: 12 });
    expect(w.leadPatch.currentContractValue).toBe(2602.8);
  });

  it('preço trocado: o desconto do adicional aparece no desconto do contrato', () => {
    const w = venda({ adicionais: [linha(5)] });
    expect(w.contract.value).toBe(2544);
    expect(w.contract.listValue).toBe(2878.8);
    expect(contractDiscountOf(w.contract)).toBe(276 + 58.8);
  });

  it('acima da tabela: desconto do adicional zero, valor soma', () => {
    const w = venda({ adicionais: [linha(12)] });
    expect(w.contract.adicionais[0].valorMensalTabela).toBe(9.9);
    expect(w.contract.value).toBe(2628);
    expect(w.contract.listValue).toBe(2878.8);
    expect(contractDiscountOf(w.contract)).toBe(250.8);
  });

  it('recalcula os meses pela duração do plano', () => {
    const w = venda({ adicionais: [linha(9.9, 6)] });
    expect(w.contract.adicionais[0]).toMatchObject({ meses: 12, total: 118.8 });
    expect(w.contract.value).toBe(2602.8);
  });

  it('o texto termina com a frase depois da vigência e o plano segue legível', () => {
    const { interactionText } = venda({ adicionais: [linha(9.9)] });
    expect(interactionText).toMatch(/Vigência até \d{2}\/\d{2}\/\d{4}\. Inclui o adicional Musculação \(R\$ 9,90 por mês\)\.$/);
    expect(contractEventOf(interactionText)).toMatchObject({ kind: 'matricula', planName: 'Flow', value: 2602.8 });
  });

  it('renovação e matrícula marcada para depois gravam o mesmo', () => {
    const ren = venda({ adicionais: [linha(9.9)], mode: 'renovacao', renewedFromId: 'k0' });
    expect(ren.contract.value).toBe(2602.8);
    expect(ren.contract.adicionais).toHaveLength(1);
    expect(ren.interactionText).toMatch(/^Renovação registrada/);
    expect(ren.interactionText).toMatch(/Inclui o adicional Musculação/);
    const depois = venda({ adicionais: [linha(9.9)], startsAt: D(2027, 2, 1) });
    expect(depois.contract.value).toBe(2602.8);
    expect(depois.leadPatch.currentContractValue).toBe(2602.8);
  });
});

describe('buildContractEdit com adicional', () => {
  const comAd = venda({ adicionais: [linha(9.9)] }).contract;
  const edit = (extra) => buildContractEdit({ contract: comAd, plan: flow, value: 2484, startsAt: D(2026, 12, 1), now: AGORA, ...extra });

  it('sem adicionais mantém valor e tabela', () => {
    const r = edit();
    expect(r.contractPatch.value).toBe(2602.8);
    expect(r.contractPatch.listValue).toBe(2878.8);
    expect(r.contractPatch.adicionais).toHaveLength(1);
    expect(r.leadPatch.currentContractValue).toBe(2602.8);
    expect(r.interactionText).toMatch(/Inclui o adicional Musculação \(R\$ 9,90 por mês\)\.$/);
  });

  it('sem value, o plano fica como estava', () => {
    expect(edit({ value: undefined }).contractPatch.value).toBe(2602.8);
  });

  it('lista nova recalcula meses e total', () => {
    const r = edit({ adicionais: [{ ...linha(5), meses: 1, total: 5 }] });
    expect(r.contractPatch.adicionais[0]).toMatchObject({ meses: 12, total: 60, totalTabela: 118.8 });
    expect(r.contractPatch.value).toBe(2544);
    expect(r.contractPatch.listValue).toBe(2878.8);
    expect(r.contractPatch.discountValue).toBe(334.8);
  });

  it('plano que muda de duração muda os meses', () => {
    const semestral = { id: 'sem', name: 'Semestral', value: 1500, durationMonths: 6 };
    const r = edit({ plan: semestral, value: 1400 });
    expect(r.contractPatch.adicionais[0]).toMatchObject({ meses: 6, total: 59.4, totalTabela: 59.4 });
    expect(r.contractPatch.value).toBe(1459.4);
    expect(r.contractPatch.listValue).toBe(1559.4);
  });

  it('tirar todos grava lista vazia e volta ao plano', () => {
    const r = edit({ adicionais: [] });
    expect(r.contractPatch.adicionais).toEqual([]);
    expect(r.contractPatch.value).toBe(2484);
    expect(r.contractPatch.listValue).toBe(2760);
    expect(r.interactionText).not.toMatch(/Inclui/);
  });

  it('contrato sem adicional não ganha a chave', () => {
    const plano = venda().contract;
    const r = buildContractEdit({ contract: plano, plan: flow, value: 2484, startsAt: D(2026, 12, 1), now: AGORA });
    expect('adicionais' in r.contractPatch).toBe(false);
    expect(r.contractPatch.value).toBe(2484);
  });

  it('ativar agora não soma o adicional duas vezes', () => {
    const r = buildContractActivate({ contract: comAd, now: AGORA });
    expect(r.contractPatch.value).toBe(2602.8);
  });

  it('editListValueOf devolve só a tabela do plano com adicionais mantidos', () => {
    expect(editListValueOf(comAd, flow)).toBe(2760);
    expect(editListValueOf(comAd, { id: 'outro', value: 3000 })).toBe(3000);
  });

  it('correctionNeedsReason: preço de adicional trocado pede o motivo mesmo sem desconto', () => {
    const base = { contract: comAd, plan: flow, value: 2484, hasDiscount: false };
    expect(correctionNeedsReason(base)).toBe(false);
    expect(correctionNeedsReason({ ...base, adicionais: [linha(9.9)] })).toBe(false);
    expect(correctionNeedsReason({ ...base, adicionais: [linha(5)] })).toBe(true);
    expect(correctionNeedsReason({ ...base, adicionais: [linha(9.9), { ...linha(7), id: 'ad2' }] })).toBe(true);
  });
});

describe('bordas dos adicionais', () => {
  const comAd = venda({ adicionais: [linha(9.9)] }).contract;
  const base = { contract: comAd, plan: flow, value: 2484, startsAt: D(2026, 12, 1), now: AGORA };
  const semNaN = (o) => Object.values(o).every((v) => typeof v !== 'number' || !Number.isNaN(v));

  it('contrato sem adicional: a correção é idêntica à chamada sem o campo', () => {
    const plano = venda().contract;
    const ref = buildContractEdit({ contract: plano, plan: flow, value: 2484, startsAt: D(2026, 12, 1), now: AGORA });
    for (const adicionais of [undefined, null, []]) {
      const r = buildContractEdit({ contract: plano, plan: flow, value: 2484, startsAt: D(2026, 12, 1), now: AGORA, adicionais });
      expect(r.contractPatch).toEqual(ref.contractPatch);
      expect(r.leadPatch).toEqual(ref.leadPatch);
      expect(r.interactionText).toBe(ref.interactionText);
    }
    expect('adicionais' in ref.contractPatch).toBe(false);
  });

  it('a correção com adicional segue classificada como correção, com o mesmo plano', () => {
    const { interactionText } = buildContractEdit(base);
    expect(interactionText).toMatch(/Inclui o adicional Musculação/);
    expect(contractEventOf(interactionText)).toEqual({ kind: 'correcao', planName: 'Flow', value: 2602.8 });
  });

  it('plano sem duração: sem NaN e sem adicionais gravados', () => {
    const w = venda({ plan: { ...flow, durationMonths: undefined }, adicionais: [linha(9.9)] });
    expect('adicionais' in w.contract).toBe(false);
    expect(w.contract.value).toBe(2484);
    expect(w.contract.listValue).toBe(2760);
    expect(semNaN(w.contract) && semNaN(w.leadPatch)).toBe(true);
    const semDur = { id: 'x', name: 'X', value: 100 };
    const r = buildContractEdit({ contract: { ...comAd, durationMonths: 0 }, plan: semDur, value: 100, startsAt: D(2026, 12, 1), now: AGORA, adicionais: [linha(9.9)] });
    expect(r.contractPatch.value).toBe(100);
    expect(semNaN(r.contractPatch)).toBe(true);
  });

  it('adicionais: null mantém os do contrato', () => {
    const r = buildContractEdit({ ...base, adicionais: null });
    expect(r.contractPatch.value).toBe(2602.8);
    expect(r.contractPatch.adicionais).toHaveLength(1);
  });

  it('item inválido é descartado, sem NaN', () => {
    const ruins = [{ ...linha(9.9), valorMensal: undefined }, { ...linha(9.9), id: '' }, { ...linha(9.9), valorMensal: 'x' }, null];
    const w = venda({ adicionais: [...ruins, linha(9.9)] });
    expect(w.contract.adicionais).toHaveLength(1);
    expect(w.contract.value).toBe(2602.8);
    const r = buildContractEdit({ ...base, adicionais: ruins });
    expect(r.contractPatch.adicionais).toEqual([]);
    expect(r.contractPatch.value).toBe(2484);
    expect(semNaN(r.contractPatch)).toBe(true);
  });

  it('planPartOf devolve o valor sem os adicionais', () => {
    expect(planPartOf(comAd)).toBe(2484);
    expect(planPartOf({ value: 100 })).toBe(100);
    expect(planPartOf({ value: null })).toBeNull();
  });
});

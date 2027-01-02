import { describe, it, expect } from 'vitest';
import {
  RELOGIO_DE_BRASILIA, avisoDoProximo, fimPrevistoDoTrancado, moverProximo, proximoDoContrato,
} from '../proximoDoTrancado.js';
import {
  VOLTA, iniciarMarcado, montarDesfazer, montarDesmarcar, montarReativacao, montarTrancamento, montarVoltaMudada,
  planoDaVolta, planoDoTrancamento,
} from '../trancamento.js';

// O contrato agendado acompanha o trancamento do contrato em uso (Johnny,
// 28/12/2026: "As parcelas não, mas a data de início sim"). Antes, ele começava
// na data marcada e os dois corriam juntos.
const D = (a, m, d) => new Date(a, m - 1, d);
const AGORA = new Date(2026, 11, 10, 9, 0); // 10/12/2026
const HOJE = '2026-12-10';
const uso = (extra = {}) => ({
  id: 'k1', leadId: 'l1', planName: 'Start', status: 'ativo', value: 1200, durationMonths: 12,
  startsAt: D(2026, 1, 1), endsAt: D(2026, 12, 31), ...extra,
});
const prox = (extra = {}) => ({
  id: 'k2', leadId: 'l1', planName: 'Flow', status: 'ativo', value: 2400, durationMonths: 12, renewedFromId: 'k1', seamless: true,
  startsAt: D(2027, 1, 1), endsAt: D(2028, 1, 1), ...extra,
});
const lead = { id: 'l1', name: 'Ana', currentContractId: 'k2', inUseContractId: 'k1', currentPlanName: 'Flow' };
const trancar = (contrato, proximo, voltaDia, extra = {}) => {
  const base = { contrato, trancaDia: HOJE, voltaTipo: voltaDia ? VOLTA.DATA : VOLTA.LIMITE, voltaDia, hojeDia: HOJE, agora: AGORA, titulos: null, podePassar: true, ...extra };
  const plano = planoDoTrancamento(base);
  expect(plano.problema).toBeFalsy();
  const [a, m, d] = base.trancaDia.split('-').map(Number);
  return montarTrancamento({ contrato, lead, plano, trancaDia: base.trancaDia, quando: D(a, m, d), motivo: 'Viagem', role: 'inUse', proximo, agora: AGORA });
};
const comPatch = (c, p) => ({ ...c, ...p });

describe('proximoDoContrato', () => {
  const achar = (contratos, contrato = uso()) => proximoDoContrato({ contratos, contrato, agora: AGORA })?.id ?? null;
  it('acha a renovação ligada e, sem ligação, o primeiro que começa depois do fim', () => {
    expect(achar([uso(), prox()])).toBe('k2');
    expect(achar([uso(), prox({ renewedFromId: null }), prox({ id: 'k3', renewedFromId: null, startsAt: D(2027, 6, 1) })])).toBe('k2');
  });
  it('não pega o cancelado, o que já começou, o paralelo nem o de outro aluno', () => {
    expect(achar([prox({ status: 'cancelado', cancelledAt: D(2026, 12, 1) })])).toBeNull();
    expect(achar([prox({ startsAt: D(2026, 12, 1) })])).toBeNull();
    expect(achar([prox({ renewedFromId: null, startsAt: D(2026, 12, 20) })])).toBeNull();
    expect(achar([prox({ leadId: 'l2' })])).toBeNull();
    expect(achar(null)).toBeNull();
  });
  it('o que o trancamento já moveu vem primeiro', () => {
    const c = uso({ proximoMovido: { id: 'k3', inicioDia: '2027-02-01', paraDia: '2027-03-01' } });
    expect(achar([prox(), prox({ id: 'k3', renewedFromId: null, startsAt: D(2027, 3, 1) })], c)).toBe('k3');
  });
});

describe('trancar com um plano agendado', () => {
  it('com data de volta, o próximo passa para o dia seguinte ao fim novo, com a duração inteira', () => {
    const b = trancar(uso(), prox(), '2026-12-30'); // 20 dias
    expect(b.nextId).toBe('k2');
    expect(b.nextPatch).toEqual({ startsAt: D(2027, 1, 21), endsAt: D(2028, 1, 21), seamless: true });
    expect(b.contractPatch.proximoMovido).toEqual({ id: 'k2', inicioDia: '2027-01-01', paraDia: '2027-01-21' });
    expect(b.leadPatch).toMatchObject({ currentContractStartsAt: D(2027, 1, 21), currentContractEndsAt: D(2028, 1, 21), inUseContractStatus: 'trancado' });
    expect(b.interactionText).toContain('O próximo contrato (Plano Flow) passa a começar em 21/01/2027, em vez de 01/01/2027.');
  });

  it('as parcelas do próximo nunca entram na conta', () => {
    const b = trancar(uso(), prox(), '2026-12-30');
    expect(b.titulosAdiados || []).toEqual([]);
    expect(Object.keys(b.nextPatch).sort()).toEqual(['endsAt', 'seamless', 'startsAt']);
  });

  it('o intervalo entre os dois contratos é aproveitado antes de empurrar', () => {
    const longe = prox({ startsAt: D(2027, 1, 11), endsAt: D(2028, 1, 11), seamless: false });
    expect(trancar(uso(), longe, '2026-12-15').nextPatch).toBeNull(); // fim 05/01
    expect(trancar(uso(), longe, '2026-12-30').nextPatch.startsAt).toEqual(D(2027, 1, 21));
  });

  it('sem data de volta e sem limite, nada muda na hora: a tarefa da manhã acerta', () => {
    const b = trancar(uso(), prox(), null);
    expect(b.nextPatch).toBeNull();
    expect(b.contractPatch).not.toHaveProperty('proximoMovido');
  });

  it('sem data, com limite no contrato, vale o último dia do limite', () => {
    const b = trancar(uso({ trancamentoRegra: { permite: true, maxDias: 30, maxVezes: null } }), prox(), null);
    expect(b.nextPatch.startsAt).toEqual(D(2027, 1, 31));
  });

  it('sem próximo contrato, tudo como antes', () => {
    const b = trancar(uso(), null, '2026-12-30');
    expect(b).toMatchObject({ nextId: null, nextPatch: null });
    expect(b.contractPatch).not.toHaveProperty('proximoMovido');
  });
});

describe('o que vem depois do trancamento', () => {
  const b0 = trancar(uso(), prox(), '2026-12-30');
  const trancado = comPatch(uso(), b0.contractPatch);
  const movido = comPatch(prox(), b0.nextPatch);

  it('mudar a volta refaz a data a partir da original', () => {
    const mudar = (voltaDia) => montarVoltaMudada({
      contrato: trancado, lead, proximo: movido, agora: AGORA,
      plano: planoDaVolta({ contrato: trancado, voltaTipo: VOLTA.DATA, voltaDia, hojeDia: HOJE, podePassar: true }),
    });
    const mais = mudar('2027-01-09'); // 30 dias
    expect(mais.nextPatch.startsAt).toEqual(D(2027, 1, 31));
    expect(mais.contractPatch.proximoMovido).toEqual({ id: 'k2', inicioDia: '2027-01-01', paraDia: '2027-01-31' });
    expect(mudar('2026-12-15').nextPatch.startsAt).toEqual(D(2027, 1, 6));
  });

  it('voltar antes devolve os dias, e o contrato esquece o que moveu', () => {
    const r = montarReativacao({ contrato: trancado, lead, quando: D(2026, 12, 15), role: 'inUse', proximo: movido, agora: new Date(2026, 11, 15, 9) });
    expect(r.nextPatch).toEqual({ startsAt: D(2027, 1, 6), endsAt: D(2028, 1, 6), seamless: true });
    expect(r.contractPatch.proximoMovido).toBeNull();
  });

  it('voltar no dia marcado não mexe de novo na data', () => {
    const r = montarReativacao({ contrato: trancado, lead, quando: D(2026, 12, 30), role: 'inUse', proximo: movido, agora: new Date(2026, 11, 30, 9) });
    expect(r.nextPatch).toBeNull();
    expect(r.interactionText).not.toContain('próximo contrato');
  });

  it('desfazer volta à data de antes', () => {
    const r = montarDesfazer({ contrato: trancado, lead, motivo: 'Engano', role: 'inUse', proximo: movido, agora: AGORA });
    expect(r.nextPatch).toEqual({ startsAt: D(2027, 1, 1), endsAt: D(2028, 1, 1), seamless: true });
    expect(r.contractPatch.proximoMovido).toBeNull();
    expect(r.interactionText).toContain('volta a começar em 01/01/2027.');
  });

  it('a data corrigida à mão no meio passa a ser a de antes', () => {
    const corrigido = prox({ startsAt: D(2027, 2, 10), endsAt: D(2028, 2, 10), seamless: false });
    const r = montarDesfazer({ contrato: trancado, lead, motivo: 'Engano', role: 'inUse', proximo: corrigido, agora: AGORA });
    expect(r.nextPatch).toBeNull();
    expect(r.contractPatch.proximoMovido).toBeNull();
  });

  it('desfeito depois do dia de antes, o próximo vira o contrato em uso', () => {
    const r = montarDesfazer({ contrato: trancado, lead, motivo: 'Engano', role: 'inUse', proximo: movido, agora: new Date(2027, 0, 5, 9) });
    expect(r.nextPatch.startsAt).toEqual(D(2027, 1, 1));
    expect(r.leadPatch).toMatchObject({ inUseContractId: null, inUseContractStatus: null, inUseContractEndsAt: null });
  });

  it('marcado para depois já move; começar não mexe de novo; desmarcar devolve', () => {
    const b = trancar(uso(), prox(), '2026-12-30', { trancaDia: '2026-12-20' }); // 10 dias
    expect(b.marcado).toBe(true);
    expect(b.nextPatch.startsAt).toEqual(D(2027, 1, 11));
    const marcado = comPatch(uso(), b.contractPatch);
    const p = comPatch(prox(), b.nextPatch);
    const ini = iniciarMarcado({ contrato: marcado, lead, quando: D(2026, 12, 20), role: 'inUse', proximo: p, agora: new Date(2026, 11, 20, 6) });
    expect(ini.nextPatch).toBeNull();
    expect(comPatch(marcado, ini.contractPatch).proximoMovido).toEqual({ id: 'k2', inicioDia: '2027-01-01', paraDia: '2027-01-11' });
    expect(montarDesmarcar({ contrato: marcado, lead, proximo: p, agora: AGORA }).nextPatch.startsAt).toEqual(D(2027, 1, 1));
  });
});

describe('moverProximo, casos de borda', () => {
  const mover = (p, fimPrevistoDia) => moverProximo({ contrato: uso(), proximo: p, lead, fimPrevistoDia, agora: AGORA });
  it('os dias dados ao próximo continuam no fim', () => {
    const p = prox({ diasAjustados: 15, endsAt: D(2028, 1, 16) });
    expect(mover(p, '2027-01-31').patch).toMatchObject({ startsAt: D(2027, 2, 1), endsAt: D(2028, 2, 16) });
  });
  it('o fim corrigido à mão anda o mesmo tanto de dias que o início', () => {
    expect(mover(prox({ endsAt: D(2027, 12, 20) }), '2027-01-10').patch.endsAt).toEqual(D(2027, 12, 30));
  });
  it('sem fim previsto ou sem próximo, null', () => {
    expect(mover(prox(), null)).toBeNull();
    expect(mover(null, '2027-01-10')).toBeNull();
  });
  it('fim previsto sem data de volta: os dias parados até hoje', () => {
    const c = uso({ status: 'trancado', pausedAt: D(2026, 12, 1) });
    expect(fimPrevistoDoTrancado(c, { hojeDia: HOJE })).toBe('2027-01-09');
    expect(fimPrevistoDoTrancado({ ...c, voltaDia: '2026-12-21' }, { hojeDia: HOJE })).toBe('2027-01-20');
  });
  it('no servidor, o dia é o de Brasília', () => {
    const p = prox({ startsAt: new Date('2027-01-01T03:00:00Z'), endsAt: new Date('2028-01-01T03:00:00Z') });
    const m = moverProximo({ contrato: uso(), proximo: p, lead, fimPrevistoDia: '2027-01-20', agora: AGORA, relogio: RELOGIO_DE_BRASILIA });
    expect(m.patch.startsAt.toISOString()).toBe('2027-01-21T03:00:00.000Z');
    expect(m.patch.endsAt.toISOString()).toBe('2028-01-21T03:00:00.000Z');
  });
  it('o aviso da janela diz que as parcelas não mudam', () => {
    expect(avisoDoProximo(mover(prox(), '2027-01-20'))).toContain('As parcelas dele não mudam.');
    expect(avisoDoProximo(null, { semData: true })).toBe('');
    expect(avisoDoProximo(null)).toBe('');
  });
});

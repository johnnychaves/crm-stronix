// @vitest-environment jsdom
// A leitura da tela Financeiro (spec 2026-12-01, "Leitura"): as vencidas, os
// abertos de uma janela e os pagos de um dia, ao vivo, e a soma do que está em
// aberto pelo getAggregateFromServer. Nada é lido com o portão fechado, a
// resposta de uma janela antiga não aparece na nova e a falha é dita.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createElement as h, act } from 'react';
import { createRoot } from 'react-dom/client';

const { listeners, agg, docsQ } = vi.hoisted(() => ({ listeners: [], agg: { fn: null }, docsQ: { fn: null } }));
vi.mock('../firebase.js', () => ({ appId: 'acad', TITULOS_PATH: 'stronix_titulos' }));
vi.mock('firebase/firestore', () => ({
  collection: (db, ...path) => ({ path: path.join('/') }),
  where: (field, op, value) => ({ field, op, value }),
  query: (ref, ...wheres) => ({ ref, wheres }),
  onSnapshot: (q, next, err) => { const unsub = vi.fn(); listeners.push({ q, next, err, unsub }); return unsub; },
  sum: (campo) => ({ sum: campo }),
  count: () => ({ count: true }),
  getAggregateFromServer: (...args) => agg.fn(...args),
  getDocs: (...args) => docsQ.fn(...args),
}));

const { useTitulosVencidos, useTitulosAbertosEntre, useTitulosPagosNoDia, useTotaisAReceber, useTitulosCriadosEntre, useTitulosDosContratos } = await import('../../hooks/useTitulosFinanceiro.js');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const db = {};
let root = null;
let result = null;
const Probe = ({ hook, props }) => { result = hook(props); return null; };
async function montar(hook, props) {
  root = createRoot(document.body.appendChild(document.createElement('div')));
  await act(async () => { root.render(h(Probe, { hook, props })); });
}
const renderizar = (hook, props) => act(async () => { root.render(h(Probe, { hook, props })); });
const snap = (docs) => ({ docs: docs.map((d) => ({ id: d.id, data: () => ({ ...d, id: undefined }) })) });
afterEach(async () => {
  await act(async () => { root?.unmount(); });
  root = null; result = null; listeners.length = 0; agg.fn = null; docsQ.fn = null;
  document.body.innerHTML = '';
});

describe('listas ao vivo', () => {
  it('as vencidas são as em aberto com vencimento antes de hoje', async () => {
    await montar(useTitulosVencidos, { db, hoje: '2026-12-01', active: true });
    expect(listeners).toHaveLength(1);
    expect(listeners[0].q.ref.path).toBe('artifacts/acad/public/data/stronix_titulos');
    expect(listeners[0].q.wheres).toEqual([
      { field: 'status', op: '==', value: 'aberto' },
      { field: 'vencimento', op: '<', value: '2026-12-01' },
    ]);
    expect(result).toEqual({ titulos: null, erro: false });
    await act(async () => { listeners[0].next(snap([{ id: 't1', valorCentavos: 100 }])); });
    expect(result.titulos).toEqual([{ id: 't1', valorCentavos: 100 }]);
  });

  it('com o portão fechado não assina', async () => {
    await montar(useTitulosVencidos, { db, hoje: '2026-12-01', active: false });
    expect(listeners).toHaveLength(0);
    expect(result).toEqual({ titulos: null, erro: false });
  });

  it('a janela nova não mostra a resposta da antiga', async () => {
    await montar(useTitulosAbertosEntre, { db, de: '2026-12-01', ate: '2026-12-06', active: true });
    expect(listeners[0].q.wheres).toEqual([
      { field: 'status', op: '==', value: 'aberto' },
      { field: 'vencimento', op: '>=', value: '2026-12-01' },
      { field: 'vencimento', op: '<=', value: '2026-12-06' },
    ]);
    await act(async () => { listeners[0].next(snap([{ id: 'a' }])); });
    await renderizar(useTitulosAbertosEntre, { db, de: '2026-12-01', ate: '2026-12-31', active: true });
    expect(listeners[0].unsub).toHaveBeenCalled();
    expect(result.titulos).toBeNull();
  });

  it('os pagos do dia são lidos pela data do recebimento, e a falha é dita', async () => {
    await montar(useTitulosPagosNoDia, { db, dia: '2026-11-30', active: true });
    expect(listeners[0].q.wheres).toEqual([{ field: 'recebimento.data', op: '==', value: '2026-11-30' }]);
    const erro = vi.spyOn(console, 'error').mockImplementation(() => {});
    await act(async () => { listeners[0].err(new Error('negado')); });
    expect(result).toEqual({ titulos: null, erro: true });
    erro.mockRestore();
  });
});

describe('soma do que está em aberto', () => {
  it('pede soma e contagem das em aberto e relê a cada versão', async () => {
    agg.fn = vi.fn(async () => ({ data: () => ({ centavos: 489205, qtd: 412 }) }));
    await montar(useTotaisAReceber, { db, active: true, versao: 0 });
    expect(agg.fn).toHaveBeenCalledTimes(1);
    const [q, spec] = agg.fn.mock.calls[0];
    expect(q.wheres).toEqual([{ field: 'status', op: '==', value: 'aberto' }]);
    expect(spec).toEqual({ centavos: { sum: 'valorCentavos' }, qtd: { count: true } });
    expect(result).toEqual({ centavos: 489205, qtd: 412 });
    await renderizar(useTotaisAReceber, { db, active: true, versao: 1 });
    expect(agg.fn).toHaveBeenCalledTimes(2);
  });

  it('com o portão fechado não pede; a falha vira { erro: true }', async () => {
    agg.fn = vi.fn(async () => { throw new Error('fora'); });
    await montar(useTotaisAReceber, { db, active: false, versao: 0 });
    expect(agg.fn).not.toHaveBeenCalled();
    const erro = vi.spyOn(console, 'error').mockImplementation(() => {});
    await renderizar(useTotaisAReceber, { db, active: true, versao: 0 });
    expect(result).toEqual({ erro: true });
    erro.mockRestore();
  });

  it('tira da soma as parcelas em aberto do cliente de teste, lidas pelo lead', async () => {
    agg.fn = vi.fn(async () => ({ data: () => ({ centavos: 50000, qtd: 5 }) }));
    docsQ.fn = vi.fn(async () => snap([
      { id: 't1', leadId: 'j', status: 'aberto', valorCentavos: 10000 },
      { id: 't2', leadId: 'j', status: 'pago', valorCentavos: 9000 },
    ]));
    await montar(useTotaisAReceber, { db, dono: 'u1', active: true, leadsDeTeste: 'j' });
    expect(docsQ.fn).toHaveBeenCalledTimes(1);
    expect(docsQ.fn.mock.calls[0][0].wheres).toEqual([
      { field: 'leadId', op: 'in', value: ['j'] },
      { field: 'donoAuthUid', op: '==', value: 'u1' },
    ]);
    expect(result).toEqual({ centavos: 40000, qtd: 4 });
  });

  it('sem cliente de teste não lê parcela nenhuma a mais', async () => {
    agg.fn = vi.fn(async () => ({ data: () => ({ centavos: 100, qtd: 1 }) }));
    docsQ.fn = vi.fn();
    await montar(useTotaisAReceber, { db, active: true });
    expect(docsQ.fn).not.toHaveBeenCalled();
    expect(result).toEqual({ centavos: 100, qtd: 1 });
  });

  it('relê quando a assinatura das listas muda, e não a cada render', async () => {
    agg.fn = vi.fn(async () => ({ data: () => ({ centavos: 100, qtd: 1 }) }));
    await montar(useTotaisAReceber, { db, active: true, versao: 0, assinatura: 'a' });
    await renderizar(useTotaisAReceber, { db, active: true, versao: 0, assinatura: 'a' });
    expect(agg.fn).toHaveBeenCalledTimes(1);
    await renderizar(useTotaisAReceber, { db, active: true, versao: 0, assinatura: 'b' });
    expect(agg.fn).toHaveBeenCalledTimes(2);
  });
});

describe('"Só os dele" no Financeiro (perfis de acesso, PR 5)', () => {
  it('com dono, as listas pedem só as parcelas da pessoa, na frente', async () => {
    await montar(useTitulosVencidos, { db, hoje: '2026-12-01', dono: 'u1', active: true });
    expect(listeners[0].q.wheres[0]).toEqual({ field: 'donoAuthUid', op: '==', value: 'u1' });
    await act(async () => { root.unmount(); });
    listeners.length = 0;
    await montar(useTitulosPagosNoDia, { db, dia: '2026-12-01', dono: 'u1', active: true });
    expect(listeners[0].q.wheres).toEqual([
      { field: 'donoAuthUid', op: '==', value: 'u1' },
      { field: 'recebimento.data', op: '==', value: '2026-12-01' },
    ]);
  });

  it('com dono, a soma do que está em aberto é só da pessoa', async () => {
    agg.fn = vi.fn(async () => ({ data: () => ({ centavos: 100, qtd: 1 }) }));
    await montar(useTotaisAReceber, { db, dono: 'u1', active: true });
    expect(agg.fn.mock.calls[0][0].wheres[0]).toEqual({ field: 'donoAuthUid', op: '==', value: 'u1' });
  });
});

describe('parcelas criadas no período (aba Vendas)', () => {
  it('consulta o criadoEm do começo do primeiro dia ao começo do dia seguinte ao último, em Brasília', async () => {
    await montar(useTitulosCriadosEntre, { db, de: '2026-11-30', ate: '2026-12-03', active: true });
    expect(listeners).toHaveLength(1);
    expect(listeners[0].q.wheres).toEqual([
      { field: 'criadoEm', op: '>=', value: new Date('2026-11-30T03:00:00Z') },
      { field: 'criadoEm', op: '<', value: new Date('2026-12-04T03:00:00Z') },
    ]);
    await act(async () => { listeners[0].next(snap([{ id: 'av1', origem: 'cobranca' }])); });
    expect(result).toEqual({ titulos: [{ id: 'av1', origem: 'cobranca' }], erro: false });
  });

  it('com "Só os dele", a consulta pede o dono primeiro', async () => {
    await montar(useTitulosCriadosEntre, { db, de: '2026-12-01', ate: '2026-12-01', dono: 'auth-u1', active: true });
    expect(listeners[0].q.wheres[0]).toEqual({ field: 'donoAuthUid', op: '==', value: 'auth-u1' });
  });

  it('não assina com o portão fechado nem sem período, e a falha é dita', async () => {
    await montar(useTitulosCriadosEntre, { db, de: '2026-12-01', ate: '2026-12-01', active: false });
    expect(listeners).toHaveLength(0);
    await renderizar(useTitulosCriadosEntre, { db, de: null, ate: null, active: true });
    expect(listeners).toHaveLength(0);
    await renderizar(useTitulosCriadosEntre, { db, de: '2026-12-01', ate: '2026-12-01', active: true });
    await act(async () => { listeners[0].err(new Error('x')); });
    expect(result).toEqual({ titulos: null, erro: true });
  });
});

describe('as parcelas dos contratos no cartão todo mês', () => {
  const ids = Array.from({ length: 31 }, (_, i) => `k${String(i).padStart(2, '0')}`);
  it('lê em grupos de 30, só mostra com todos chegados e não refaz com a mesma lista', async () => {
    await montar(useTitulosDosContratos, { db, ids, active: true });
    expect(listeners.map((l) => l.q.wheres)).toEqual([[{ field: 'contratoId', op: 'in', value: ids.slice(0, 30) }], [{ field: 'contratoId', op: 'in', value: ['k30'] }]]);
    await act(async () => { listeners[0].next(snap([{ id: 't1' }])); });
    expect(result).toEqual({ titulos: null, erro: false });
    await act(async () => { listeners[1].next(snap([{ id: 't2' }])); });
    expect(result.titulos.map((t) => t.id)).toEqual(['t1', 't2']);
    await renderizar(useTitulosDosContratos, { db, ids: [...ids].reverse(), active: true });
    expect(listeners).toHaveLength(2);
  });
  it('com "Só os dele" pede o dono, a falha é dita, e sem contrato não assina', async () => {
    await montar(useTitulosDosContratos, { db, ids: ['k1'], dono: 'uid1', active: true });
    expect(listeners[0].q.wheres[0]).toEqual({ field: 'donoAuthUid', op: '==', value: 'uid1' });
    const erro = vi.spyOn(console, 'error').mockImplementation(() => {});
    await act(async () => { listeners[0].err(new Error('fora')); });
    expect(result).toEqual({ titulos: null, erro: true });
    erro.mockRestore();
    await renderizar(useTitulosDosContratos, { db, ids: [], active: true });
    expect(result).toEqual({ titulos: [], erro: false });
    await renderizar(useTitulosDosContratos, { db, ids: ['k1'], active: false });
    expect(result).toEqual({ titulos: null, erro: false });
    expect(listeners).toHaveLength(1);
  });
});

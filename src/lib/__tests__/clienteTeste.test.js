// O cliente de teste (src/lib/clienteTeste.js): a marca `teste` tira o lead, o
// contrato e as parcelas das contas da academia, e a venda a copia do lead
// para o contrato.
import { describe, it, expect } from 'vitest';
import { descontarAbertosDeTeste, ehTeste, leadsDeTeste, semTitulosDeTeste } from '../clienteTeste.js';
import { normalizeContracts } from '../operacional/base.js';
import { makeScope } from '../crm/scope.js';
import { buildMatriculaWrites } from '../contracts.js';
import { prospectionSummary } from '../operacional/routine.js';

describe('clienteTeste', () => {
  it('só a marca true conta', () => {
    expect(ehTeste({ teste: true })).toBe(true);
    expect(ehTeste({ teste: 'sim' })).toBe(false);
    expect(ehTeste(null)).toBe(false);
  });

  it('acha os leads de teste pelos contratos e tira as parcelas deles', () => {
    const ids = leadsDeTeste([{ leadId: 'j', teste: true }, { leadId: 'a' }, { teste: true }]);
    expect([...ids]).toEqual(['j']);
    const titulos = [{ id: 1, leadId: 'j' }, { id: 2, leadId: 'a' }];
    expect(semTitulosDeTeste(titulos, ids)).toEqual([{ id: 2, leadId: 'a' }]);
    expect(semTitulosDeTeste(null, ids)).toBe(null);
    expect(semTitulosDeTeste(titulos, new Set())).toBe(titulos);
  });

  it('normalizeContracts deixa o contrato de teste de fora', () => {
    const lista = normalizeContracts([
      { id: 'c1', leadId: 'a', startsAt: new Date(2026, 0, 1), endsAt: new Date(2026, 11, 31), status: 'ativo' },
      { id: 'c2', leadId: 'j', startsAt: new Date(2026, 0, 1), endsAt: new Date(2026, 11, 31), status: 'ativo', teste: true },
    ]);
    expect(lista.map((c) => c.id)).toEqual(['c1']);
  });

  it('o recorte do CRM recusa o lead de teste, com ou sem pessoa', () => {
    const scope = makeScope({ users: [{ id: 'u1' }], funnels: [] });
    expect(scope.inScope({ id: 'a', consultantId: 'u1' })).toBe(true);
    expect(scope.inScope({ id: 'j', consultantId: 'u1', teste: true })).toBe(false);
    expect(makeScope({ users: [{ id: 'u1' }], funnels: [], userId: 'u1' }).ownerOk({ consultantId: 'u1', teste: true })).toBe(false);
  });

  it('a prospecção não conta o lead de teste', () => {
    const dia = new Date(2026, 11, 10, 10);
    const r = prospectionSummary({
      users: [{ id: 'u1' }],
      interactions: [],
      leadsCreated: [{ id: 'a', consultantId: 'u1', createdAt: dia }, { id: 'j', consultantId: 'u1', createdAt: dia, teste: true }],
      metaDays: [{ key: '2026-12-10', state: 'past' }],
    });
    expect(r.byUser.get('u1').perDay).toEqual([1]);
  });

  it('a venda copia a marca do lead para o contrato, e só ela', () => {
    const base = { plan: { id: 'p', name: 'Plano', price: 100, durationMonths: 1 }, value: 100, startsAt: new Date(2026, 11, 12), appUser: { id: 'u1', name: 'U' } };
    expect(buildMatriculaWrites({ ...base, lead: { id: 'j', name: 'J', teste: true } }).contract.teste).toBe(true);
    expect('teste' in buildMatriculaWrites({ ...base, lead: { id: 'a', name: 'A' } }).contract).toBe(false);
  });

  it('a soma do "A receber" desconta só as parcelas em aberto do cliente de teste', () => {
    const totais = { centavos: 50000, qtd: 5 };
    const deTeste = [
      { leadId: 'j', status: 'aberto', valorCentavos: 10000 },
      { leadId: 'j', status: 'aberto', valorCentavos: 5000 },
      { leadId: 'j', status: 'pago', valorCentavos: 7000 },
    ];
    expect(descontarAbertosDeTeste(totais, deTeste)).toEqual({ centavos: 35000, qtd: 3 });
    expect(descontarAbertosDeTeste(totais, [])).toBe(totais);
    expect(descontarAbertosDeTeste(null, deTeste)).toBe(null);
    expect(descontarAbertosDeTeste({ erro: true }, deTeste)).toEqual({ erro: true });
    expect(descontarAbertosDeTeste({ centavos: 100, qtd: 1 }, deTeste)).toEqual({ centavos: 0, qtd: 0 });
  });
});

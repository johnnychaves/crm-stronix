import { describe, it, expect } from 'vitest';
import { pendenciasDaExclusao } from '../exclusaoDoLead.js';

const agora = new Date('2026-12-07T15:00:00Z');
const hoje = '2026-12-07';
const base = { leadId: 'L1', titulos: [], contratos: [], freepassesCorrendo: [], aulas: [], fixos: [], agenda: true, financeiro: true, hoje, agora };

describe('o que impede excluir um lead ou cliente', () => {
  it('sem nada em aberto, pode excluir', () => {
    expect(pendenciasDaExclusao(base)).toEqual([]);
  });

  it('parcela em aberto barra; paga e cancelada não', () => {
    const titulos = [{ status: 'aberto' }, { status: 'aberto' }, { status: 'pago' }, { status: 'cancelado' }];
    expect(pendenciasDaExclusao({ ...base, titulos })).toEqual(['2 parcelas em aberto']);
  });

  it('contrato que ainda vale barra; vencido e cancelado não', () => {
    const contratos = [
      { status: 'ativo', startsAt: new Date('2026-11-01'), endsAt: new Date('2027-05-01') },
      { status: 'trancado', endsAt: new Date('2026-01-01') },
      { status: 'ativo', startsAt: new Date('2026-01-01'), endsAt: new Date('2026-06-01') },
      { status: 'cancelado', endsAt: new Date('2027-05-01') },
    ];
    expect(pendenciasDaExclusao({ ...base, contratos })).toEqual(['2 contratos que ainda valem']);
  });

  it('agendado também barra', () => {
    const contratos = [{ status: 'ativo', startsAt: new Date('2027-01-10'), endsAt: new Date('2027-07-10') }];
    expect(pendenciasDaExclusao({ ...base, contratos })).toEqual(['1 contrato que ainda vale']);
  });

  it('freepass em andamento barra', () => {
    expect(pendenciasDaExclusao({ ...base, freepassesCorrendo: [{ id: 'f' }] })).toEqual(['Freepass em andamento']);
  });

  it('aula marcada de hoje em diante, fila e fixo barram; passada, cancelada e de outro não', () => {
    const aulas = [
      { status: 'aberta', dia: '2026-12-07', reservas: [{ leadId: 'L1', status: 'marcada' }] },
      { status: 'aberta', dia: '2026-12-06', reservas: [{ leadId: 'L1', status: 'marcada' }] },
      { status: 'aberta', dia: '2026-12-09', reservas: [{ leadId: 'L1', status: 'cancelada' }] },
      { status: 'cancelada', dia: '2026-12-10', reservas: [{ leadId: 'L1', status: 'marcada' }] },
      { status: 'aberta', dia: '2026-12-11', reservas: [{ leadId: 'L2', status: 'marcada' }], fila: [{ leadId: 'L1' }] },
    ];
    const fixos = [
      { alunos: [{ leadId: 'L1', desde: '2026-11-01' }] },
      { alunos: [{ leadId: 'L1', desde: '2026-10-01', ate: '2026-11-01' }] },
    ];
    expect(pendenciasDaExclusao({ ...base, aulas, fixos })).toEqual(['1 aula marcada', 'Na fila de 1 aula', '1 horário fixo']);
  });

  it('sem o Stronix 2.0, só contratos e freepass contam', () => {
    const r = pendenciasDaExclusao({ ...base, agenda: false, financeiro: false, titulos: [{ status: 'aberto' }],
      aulas: [{ status: 'aberta', dia: '2026-12-08', reservas: [{ leadId: 'L1', status: 'marcada' }] }] });
    expect(r).toEqual([]);
  });
});

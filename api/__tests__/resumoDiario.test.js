import { describe, it, expect } from 'vitest';
import {
  baldeDaSituacao, contarConversas, vendasDoDia, experimentaisMarcadasNoDia, experimentaisDos7Dias,
} from '../_resumoDiario.js';

describe('baldeDaSituacao', () => {
  it('agrupa os estados do lead nos cinco baldes do resumo', () => {
    expect(baldeDaSituacao('lead')).toBe('leads');
    for (const k of ['cliente_ativo', 'a_vencer', 'agendado', 'trancado']) expect(baldeDaSituacao(k)).toBe('clientesAtivos');
    for (const k of ['inativo', 'cancelado']) expect(baldeDaSituacao(k)).toBe('exClientes');
    expect(baldeDaSituacao('perdido')).toBe('perdidos');
    expect(baldeDaSituacao(undefined)).toBe('semCadastro');
  });
});

describe('contarConversas', () => {
  const estadoPorLead = { a: 'lead', b: 'cliente_ativo', c: 'perdido', menor: 'cliente_ativo' };
  const leads = [
    { id: 'a', zapMatchKey: '5199990001' },
    { id: 'b', zapMatchKey: '5199990002' },
    { id: 'c', zapMatchKey: '5199990003' },
    { id: 'menor', zapMatchKey: null, guardianZapMatchKey: '5199990009' },
  ];
  const estadoDe = (lead) => estadoPorLead[lead.id];
  const userIdPorEmail = new Map([['ana@x.com', 'u-ana']]);

  it('conta o total e por pessoa, com a situação de cada telefone', () => {
    const r = contarConversas({
      conversas: [
        { telefone: '5551999990001', email: 'ana@x.com' },   // com 55 e nono dígito: casa com 'a'
        { telefone: '519999990002', email: 'ANA@x.com' },    // sem 55: casa com 'b', e-mail sem caixa
        { telefone: '5551988887777', email: null },          // sem cadastro e sem consultor
        { telefone: '5551999990009', email: 'outro@x.com' }, // responsável: conta pelo menor
      ],
      leads, estadoDe, userIdPorEmail,
    });
    expect(r.total).toEqual({ total: 4, leads: 1, clientesAtivos: 2, exClientes: 0, perdidos: 0, semCadastro: 1 });
    expect(r.porUserId.get('u-ana')).toEqual({ total: 2, leads: 1, clientesAtivos: 1, exClientes: 0, perdidos: 0, semCadastro: 0 });
    expect([...r.porUserId.keys()]).toEqual(['u-ana']);
  });

  it('com dono do número e responsável no mesmo número, o mais avançado ganha', () => {
    const r = contarConversas({
      conversas: [{ telefone: '5551999990001', email: null }],
      leads: [{ id: 'a', zapMatchKey: '5199990001' }, { id: 'menor', guardianZapMatchKey: '5199990001' }],
      estadoDe, userIdPorEmail,
    });
    expect(r.total.clientesAtivos).toBe(1);
    expect(r.total.leads).toBe(0);
  });
});

const janelaDoDia = { start: new Date('2026-11-30T03:00:00Z'), end: new Date('2026-12-01T03:00:00Z') };

describe('vendasDoDia', () => {
  it('conta pela data da venda, fora os importados, por consultor do contrato', () => {
    const contratos = [
      { id: '1', createdAt: new Date('2026-11-30T12:00:00Z'), consultantId: 'u-ana', imported: false },
      { id: '2', createdAt: new Date('2026-11-30T23:00:00Z'), consultantId: 'u-ana', imported: false },
      { id: '3', createdAt: new Date('2026-11-29T12:00:00Z'), consultantId: 'u-ana', imported: false },
      { id: '4', createdAt: new Date('2026-11-30T12:00:00Z'), consultantId: 'u-bia', imported: true },
    ];
    const r = vendasDoDia(contratos, janelaDoDia);
    expect(r.total).toBe(2);
    expect(r.porUserId.get('u-ana')).toBe(2);
    expect(r.porUserId.has('u-bia')).toBe(false);
  });
});

describe('experimentaisMarcadasNoDia', () => {
  it('conta os registros criados no dia, de quem agendou, sem os cancelados', () => {
    const aulas = [
      { createdAt: new Date('2026-11-30T13:00:00Z'), consultantId: 'u-ana', status: 'agendada' },
      { createdAt: new Date('2026-11-30T14:00:00Z'), consultantId: 'u-ana', status: 'cancelled' },
      { createdAt: new Date('2026-11-29T14:00:00Z'), consultantId: 'u-ana', status: 'agendada' },
      { createdAt: new Date('2026-11-30T15:00:00Z'), consultantId: 'u-bia', status: 'attended' },
    ];
    const r = experimentaisMarcadasNoDia(aulas, janelaDoDia);
    expect(r.total).toBe(2);
    expect(r.porUserId.get('u-ana')).toBe(1);
    expect(r.porUserId.get('u-bia')).toBe(1);
  });
});

describe('experimentaisDos7Dias', () => {
  it('vieram, aguardando e faltaram somam o total, e conta quem virou aluno entre os que vieram', () => {
    const fim = new Date('2026-12-01T03:00:00Z');
    const leads = new Map([['l1', { id: 'l1' }], ['l2', { id: 'l2' }], ['l3', { id: 'l3' }]]);
    const aulas = [
      { id: 'r1', type: 'aula', leadId: 'l1', scheduledFor: new Date('2026-11-28T13:00:00Z'), status: 'attended', converted: true },
      { id: 'r2', type: 'aula', leadId: 'l2', scheduledFor: new Date('2026-11-29T13:00:00Z'), status: 'no_show' },
      { id: 'r3', type: 'visita', leadId: 'l3', scheduledFor: new Date('2026-11-30T20:00:00Z'), status: 'agendada' },
      { id: 'r4', type: 'aula', leadId: 'l1', scheduledFor: new Date('2026-11-20T13:00:00Z'), status: 'attended', converted: true }, // fora dos 7 dias
    ];
    const r = experimentaisDos7Dias(aulas, { fim, leadOf: (id) => leads.get(id) });
    expect(r.marcadas).toBe(r.vieram + r.aguardando + r.faltaram);
    expect(r).toMatchObject({ vieram: 1, faltaram: 1, aguardando: 1, viraramAlunos: 1, comparecimento: 50 });
  });
});

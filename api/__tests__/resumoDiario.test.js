import { describe, it, expect } from 'vitest';
import { baldeDaSituacao, contarConversas } from '../_resumoDiario.js';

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

import { describe, it, expect } from 'vitest';
import {
  baldeDaSituacao, contarConversas, vendasDoDia, experimentaisMarcadasNoDia, experimentaisDos7Dias,
  pessoasDoResumo, metasDoResumo, montarResumo, contagemVazia,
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

describe('experimentaisMarcadasNoDia com freepass', () => {
  it('as aulas 2..N do freepass não contam e o ponto é de quem agendou a primeira', () => {
    const criado = new Date('2026-11-30T13:00:00Z');
    const aulas = [
      { id: 'e1', freepassId: 'fp', createdAt: criado, scheduledFor: new Date('2026-12-04T13:00:00Z'), consultantId: 'u-dono', status: 'agendada' },
      { id: 'p1', freepassId: 'fp', createdAt: criado, scheduledFor: new Date('2026-12-02T13:00:00Z'), consultantId: 'u-ana', status: 'agendada' },
      { id: 'e2', freepassId: 'fp', createdAt: criado, scheduledFor: new Date('2026-12-03T13:00:00Z'), consultantId: 'u-dono', status: 'agendada' },
    ];
    const r = experimentaisMarcadasNoDia(aulas, janelaDoDia);
    expect(r.total).toBe(1);
    expect(r.porUserId.get('u-ana')).toBe(1);
    expect(r.porUserId.has('u-dono')).toBe(false);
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

  it('quem já era aluno antes da aula não conta como virou aluno, e nunca passa dos que vieram', () => {
    const fim = new Date('2026-12-01T03:00:00Z');
    const leads = new Map([
      ['l1', { id: 'l1' }],
      ['l2', { id: 'l2', lifecycleStage: 'cliente', clienteSince: new Date('2026-11-01T12:00:00Z') }],
    ]);
    const aulas = [
      { id: 'r1', type: 'aula', leadId: 'l1', scheduledFor: new Date('2026-11-28T13:00:00Z'), status: 'attended', converted: true },
      { id: 'r1', type: 'aula', leadId: 'l1', scheduledFor: new Date('2026-11-28T13:00:00Z'), status: 'attended', converted: true }, // repetido
      { id: 'r2', type: 'aula', leadId: 'l2', scheduledFor: new Date('2026-11-29T13:00:00Z'), status: 'attended', converted: true }, // já aluno
    ];
    const r = experimentaisDos7Dias(aulas, { fim, leadOf: (id) => leads.get(id) });
    expect(r.vieram).toBe(1);
    expect(r.viraramAlunos).toBe(1);
    expect(r.viraramAlunos).toBeLessThanOrEqual(r.vieram);
  });
});

describe('pessoasDoResumo', () => {
  it('traz gestor e consultor ativos, com o celular da ficha com 55, e deixa o professor de fora', () => {
    const users = [
      { id: 'u-g', name: 'Johnny Bittencourt', email: 'G@x.com', role: 'admin', active: true },
      { id: 'u-c', name: 'Ana Souza', email: 'ana@x.com', role: 'consultant', active: true },
      { id: 'u-s', name: 'Sem Ficha', email: 's@x.com', role: 'consultant', active: true },
      { id: 'u-p', name: 'Prof', email: 'p@x.com', role: 'professor', active: true },
      { id: 'u-x', name: 'Saiu', email: 'x@x.com', role: 'consultant', active: false },
      { id: 'u-n', name: 'Sem Papel', email: 'n@x.com', active: true },
      { id: 'u-l', name: 'Legado', email: 'l@x.com', role: 'consultor', active: true },
    ];
    const fichas = [{ userId: 'u-g', celular: '51999990000' }, { userId: 'u-c', celular: '5133334444' }];
    const r = pessoasDoResumo(users, fichas);
    expect(r.map((p) => p.userId)).toEqual(['u-g', 'u-c', 'u-s', 'u-n', 'u-l']);
    expect(r.slice(1).every((p) => p.papel === 'consultor')).toBe(true);
    expect(r[0]).toMatchObject({ papel: 'gestor', telefone: '5551999990000', primeiroNome: 'Johnny', email: 'g@x.com' });
    expect(r[1].telefone).toBe('555133334444');
    expect(r[2].telefone).toBeNull();
  });
});

describe('metasDoResumo', () => {
  it('formata a meta da academia e a parte da pessoa', () => {
    const medidas = [{ tipo: 'faturamento', titulo: 'Faturamento', alvo: 6000000, feito: 4230000,
      pessoas: [{ userId: 'u-c', alvo: 1200000, feito: 820000 }, { userId: 'u-z', alvo: 0, feito: 0 }] }];
    const r = metasDoResumo(medidas, (m) => m.titulo);
    expect(r.academia[0]).toMatchObject({ titulo: 'Faturamento', percentual: 70 });
    expect(r.academia[0].textoAtual).toMatch(/42\.300/);
    expect(r.porUserId.get('u-c')[0]).toMatchObject({ percentual: 68 });
    expect(r.porUserId.has('u-z')).toBe(false);
  });
});

describe('montarResumo', () => {
  it('junta tudo, dá o bloco vazio a quem não fez nada e tira o e-mail', () => {
    const r = montarResumo({
      dia: '2026-11-30',
      academia: { nome: 'STRONIX', slug: 'stronix-crm-app', modulos: { modules: ['faltosos'] } },
      pessoas: [{ userId: 'u-c', nome: 'Ana Souza', primeiroNome: 'Ana', email: 'ana@x.com', papel: 'consultor', telefone: '5551999990000' }],
      conversas: { total: contagemVazia(), porUserId: new Map() },
      vendas: { total: 0, porUserId: new Map() },
      experimentais: { total: 0, porUserId: new Map() },
      experimentais7d: { marcadas: 0, vieram: 0, aguardando: 0, faltaram: 0, viraramAlunos: 0, comparecimento: null },
      metas: { academia: [], porUserId: new Map() },
    });
    // A academia da Gestão abre no endereço dela, com o apelido; o slug segue o id.
    expect(r.academia.linkDashboard).toBe('https://gestaostronix.com.br/stronix-academia/visao-geral/crm');
    expect(r.academia.slug).toBe('stronix-crm-app');
    expect(r.pessoas[0].bloco).toEqual({ conversas: contagemVazia(), experimentais: 0, vendas: 0 });
    expect(r.pessoas[0].metas).toEqual([]);
    expect(r.pessoas[0]).not.toHaveProperty('email');
  });
});

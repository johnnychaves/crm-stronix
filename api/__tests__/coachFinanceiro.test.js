import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// O financeiro do aluno pelo app do STRONIX Coach (coach-financeiro e
// coach-financeiro-contrato), com o Firestore trocado pelo banco em memória da
// catraca (ver _catracaBanco.js).
const ctx = vi.hoisted(() => ({ banco: null, limite: { ok: true, chamadas: [] } }));

vi.mock('../_firebaseAdmin.js', async () => {
  const { criarBanco } = await import('./_catracaBanco.js');
  ctx.banco = criarBanco();
  return {
    adminDb: ctx.banco.adminDb,
    admin: ctx.banco.admin,
    adminAuth: { getUser: async () => ({ email: 'gestor@academia.com' }) },
    verifyRequest: async () => null,
  };
});
vi.mock('../_sentry.js', () => ({ captureError: async () => {} }));
vi.mock('../_auth.js', () => ({ isTenantAdmin: async () => false }));
vi.mock('../_perfis.js', () => ({ podeNoServidor: async () => ({ pode: false, gestor: false, membro: null }) }));
vi.mock('../_rateLimit.js', () => ({
  checkRateLimit: async (chave) => {
    ctx.limite.chamadas.push(chave);
    return ctx.limite.ok ? { ok: true } : { ok: false, retryAfterMs: 1000 };
  },
}));

const { handleCoach } = await import('../_coach.js');
const { generateCoachKey } = await import('../_coachKey.js');
const { financeiroDoAluno, nomeDaParcela, assinaturaDoContrato } = await import('../_coachFinanceiroRegras.js');
const { termosDoContrato } = await import('../../src/lib/contratoModelos/assinatura.js');

const ACAD = 'acad';
const A = (nome, id) => `artifacts/${ACAD}/public/data/${nome}/${id}`;
const { key: CHAVE, keyHash } = generateCoachKey();
const br = (dia, hora = '00:00') => new Date(`${dia}T${hora}:00-03:00`);
// Sexta, 18/12/2026, 10:00 em Brasília.
const AGORA = br('2026-12-18', '10:00');

async function chamar(corpo = {}, { chave = CHAVE } = {}) {
  const req = { method: 'POST', headers: chave ? { 'x-coach-key': chave } : {}, body: { action: 'coach-financeiro', tenant: ACAD, leadId: 'ana', ...corpo } };
  const saida = { status: null, corpo: null };
  const res = { status(c) { saida.status = c; return this; }, json(b) { saida.corpo = b; return this; } };
  await handleCoach(req, res);
  return saida;
}

const titulo = (id, extra) => ({ tenantId: ACAD, leadId: 'ana', contratoId: 'c1', status: 'aberto', ordem: 1, valorCentavos: 27390, ...extra });
const recebimento = (data, extra = {}) => ({
  valorCentavos: 27390, forma: 'Pix', vezesCartao: null, data, porId: 'u1', porNome: 'Marina da recepção',
  taxaCentavos: 120, autorizacao: 'ABC', nsu: '123', titularCpf: '12345678901', ...extra,
});

beforeEach(() => {
  ctx.banco.limpar();
  ctx.limite = { ok: true, chamadas: [] };
  ctx.banco.semear('tenants/acad', {
    status: 'active', modules: ['faltosos'], integrations: { coach: { keyHash, keyPrefix: CHAVE.slice(0, 12), revokedAt: null } },
  });
  ctx.banco.semear(A('stronix_modalities', 'musc'), { name: 'Musculação' });
  ctx.banco.semear(A('stronix_modalities', 'func'), { name: 'Funcional' });
  ctx.banco.semear(A('stronix_planos', 'anual'), { name: 'Anual Musculação', modalityIds: ['musc'] });
  ctx.banco.semear(A('stronix_leads', 'ana'), {
    name: 'Ana Souza', cpfDigits: '12345678901', whatsapp: '51999990000',
    currentContractId: 'c1', currentContractStartsAt: br('2026-03-01'), currentContractEndsAt: br('2027-02-28', '23:59'),
  });
  ctx.banco.semear(A('stronix_contratos', 'c1'), {
    leadId: 'ana', planId: 'anual', planName: 'Anual Musculação', status: 'ativo', value: 3286.8, durationMonths: 12,
    startsAt: br('2026-03-01'), endsAt: br('2027-02-28', '23:59'),
    adicionais: [{ id: 'ad1', nome: 'Funcional', modalidadeId: 'func', valorMensal: 39.9, meses: 12, total: 478.8 }],
    trancamentoRegra: { permite: true, maxDias: 60, maxVezes: 2 }, pausedDaysTotal: 10, pauseHistory: [{}],
    assinatura: { ultimoId: 'ass1', ultimoStatus: 'assinado', assinadoId: 'ass1', assinadoEm: br('2026-03-01', '18:20') },
  });
  ctx.banco.semear(A('stronix_config', 'financeiro'), { multaPercent: 2, jurosMesPercent: 1, toleranciaDias: 0 });
  // Vencida há 10 dias, a próxima, uma avulsa, uma cancelada e uma de outro aluno.
  ctx.banco.semear(A('stronix_titulos', 't10'), titulo('t10', { rotulo: '10 de 12', ordem: 10, vencimento: '2026-12-08' }));
  ctx.banco.semear(A('stronix_titulos', 't11'), titulo('t11', { rotulo: '11 de 12', ordem: 11, vencimento: '2027-01-08' }));
  ctx.banco.semear(A('stronix_titulos', 'av1'), titulo('av1', { contratoId: null, rotulo: 'Avulsa', descricao: 'Camiseta', valorCentavos: 5000, vencimento: '2026-12-20' }));
  ctx.banco.semear(A('stronix_titulos', 'tc'), titulo('tc', { rotulo: '12 de 12', ordem: 12, status: 'cancelado', vencimento: '2027-02-08' }));
  ctx.banco.semear(A('stronix_titulos', 'outro'), titulo('outro', { leadId: 'bia', vencimento: '2026-12-01' }));
  // Pagas: duas no ano, uma de mais de 12 meses.
  ctx.banco.semear(A('stronix_titulos', 't9'), titulo('t9', { rotulo: '9 de 12', ordem: 9, status: 'pago', vencimento: '2026-11-08', recebimento: recebimento('2026-11-10', { multaCentavos: 548, jurosCentavos: 18 }) }));
  ctx.banco.semear(A('stronix_titulos', 't8'), titulo('t8', { rotulo: '8 de 12', ordem: 8, status: 'pago', vencimento: '2026-10-08', recebimento: recebimento('2026-10-08', { forma: 'Cartão de crédito', vezesCartao: 1 }) }));
  ctx.banco.semear(A('stronix_titulos', 'velha'), titulo('velha', { rotulo: '1 de 12', status: 'pago', vencimento: '2025-11-08', recebimento: recebimento('2025-11-08') }));
  ctx.banco.semear(A('stronix_comprovantes', 'compA0000000000000001'), { leadId: 'ana', status: 'valido', codigo: 'REC-20261110-COMP', data: '2026-11-10', tituloIds: ['t9'] });
  ctx.banco.semear(A('stronix_comprovantes', 'compB0000000000000001'), { leadId: 'ana', status: 'cancelado', codigo: 'REC-20261008-VELH', data: '2026-10-08', tituloIds: ['t8'] });
  ctx.banco.semear(A('stronix_assinaturas', 'ass1'), {
    tenantId: ACAD, leadId: 'ana', contratoId: 'c1', codigo: 'CTR-1', planoNome: 'Anual Musculação', status: 'assinado',
    blocos: [{ t: 'h1', c: [{ x: 'Contrato' }] }, { t: 'p', c: [{ x: 'Aluna: Ana Souza' }] }],
    assinatura: { nome: 'Ana Souza', cpfFinal: '01', papel: 'aluno', em: br('2026-03-01', '18:20'), ip: '1.2.3.4', aparelho: 'x', desenho: 'data:...', hash: 'h' },
  });
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(AGORA);
});
afterEach(() => {
  vi.useRealTimers();
});

describe('coach-financeiro', () => {
  // Johnny, 24/12/2026: o cartão do plano se cadastra e se troca só pela Gestão.
  it('o app não consegue pedir o link do cartão', async () => {
    const r = await chamar({ action: 'coach-cartao', contratoId: 'k1' });
    expect(r.status).toBe(400);
    expect(JSON.stringify(r)).not.toMatch(/cartao\//);
  });

  it('chave errada responde como as outras ações da ponte', async () => {
    const r = await chamar({}, { chave: generateCoachKey().key });
    expect(r.status).toBe(401);
    expect(r.corpo.error).toBe('credencial_invalida');
  });

  it('leadId inválido é recusado antes de ler', async () => {
    const r = await chamar({ leadId: '../x' });
    expect(r.status).toBe(400);
    expect(r.corpo.field).toBe('leadId');
    expect(ctx.limite.chamadas).toEqual([]);
  });

  it('aluno que não existe é 404', async () => {
    const r = await chamar({ leadId: 'zeca' });
    expect(r.status).toBe(404);
  });

  it('limite por aluno e por academia', async () => {
    ctx.limite.ok = false;
    const r = await chamar();
    expect(r.status).toBe(429);
    expect(ctx.limite.chamadas).toEqual(['coach-financeiro:acad', 'coach-financeiro:acad:ana']);
  });

  it('devolve o contrato que vale, com adicional, trancamento e assinatura', async () => {
    const { status, corpo } = await chamar();
    expect(status).toBe(200);
    expect(corpo.hoje).toBe('2026-12-18');
    expect(corpo.contrato).toEqual({
      id: 'c1', plano: 'Anual Musculação', modalidades: ['Musculação', 'Funcional'], status: 'ativo',
      inicio: '2026-03-01', fim: '2027-02-28', valorCentavos: 328680, duracaoMeses: 12,
      adicionais: [{ nome: 'Funcional', valorMensalCentavos: 3990 }],
      trancamento: { diasRestantes: 50, vezesRestantes: 1 }, volta: null,
      assinatura: { assinada: true, em: br('2026-03-01', '18:20').toISOString() },
    });
    expect(corpo.renovacao).toBeNull();
  });

  it('em aberto: de qualquer contrato e avulsas, com a multa e os juros do dia na vencida', async () => {
    const { corpo } = await chamar();
    expect(corpo.abertas.map((p) => [p.id, p.nome])).toEqual([['t10', 'Parcela 10 de 12'], ['av1', 'Camiseta'], ['t11', 'Parcela 11 de 12']]);
    const vencida = corpo.abertas[0];
    // 2% de multa e 1% ao mês por 10 dias sobre R$ 273,90.
    expect(vencida).toMatchObject({ vencida: true, diasDeAtraso: 10, multaCentavos: 548, jurosCentavos: 91, pagar: null });
    expect(corpo.abertas[1]).toMatchObject({ vencida: false, multaCentavos: 0, jurosCentavos: 0 });
    expect(corpo.totais).toEqual({ abertoCentavos: 27390 + 5000 + 27390, vencidas: 1, vencidoHojeCentavos: 27390 + 548 + 91 });
  });

  it('pagas dos últimos 12 meses, da mais nova, com o comprovante válido', async () => {
    const { corpo } = await chamar();
    expect(corpo.pagas.map((p) => p.id)).toEqual(['t9', 't8']);
    expect(corpo.pagas[0]).toEqual({
      id: 't9', nome: 'Parcela 9 de 12', vencimento: '2026-11-08', pagoEm: '2026-11-10', valorCentavos: 27390 + 548 + 18,
      forma: 'Pix', vezesCartao: null,
      comprovante: { codigo: 'REC-20261110-COMP', link: 'https://gestaostronix.com.br/c/acad/compA0000000000000001' },
    });
    expect(corpo.pagas[1]).toMatchObject({ forma: 'Cartão de crédito', vezesCartao: 1, comprovante: null });
  });

  it('nunca manda quem recebeu, taxa, cartão nem dado pessoal', async () => {
    const { corpo } = await chamar();
    const json = JSON.stringify(corpo);
    for (const proibido of ['Marina', 'porNome', 'taxa', 'nsu', 'autorizacao', '12345678901', '51999990000', 'cpf', 'bia']) {
      expect(json).not.toContain(proibido);
    }
  });

  it('o link do STRONIX Pay só vale ativo e dentro do prazo', async () => {
    ctx.banco.semear(A('stronix_titulos', 't10'), titulo('t10', {
      rotulo: '10 de 12', ordem: 10, vencimento: '2026-12-08',
      pagamentoLink: { id: 'pl_1', url: 'https://pay.exemplo/pl_1', status: 'ativo', expiraEm: '2026-12-21T23:59:59-03:00' },
    }));
    ctx.banco.semear(A('stronix_titulos', 't11'), titulo('t11', {
      rotulo: '11 de 12', ordem: 11, vencimento: '2027-01-08',
      pagamentoLink: { id: 'pl_2', url: 'https://pay.exemplo/pl_2', status: 'ativo', expiraEm: '2026-12-17T23:59:59-03:00' },
    }));
    const { corpo } = await chamar();
    expect(corpo.abertas.find((p) => p.id === 't10').pagar).toBe('https://pay.exemplo/pl_1');
    expect(corpo.abertas.find((p) => p.id === 't11').pagar).toBeNull();
  });
});

describe('a mensalidade do STRONIX Fit', () => {
  it('não volta para o app pela ponte: ele já mostra a assinatura', async () => {
    const antes = (await chamar()).corpo;
    ctx.banco.semear(A('stronix_titulos', 'fit-ch_1'), titulo('fit-ch_1', { contratoId: null, origem: 'fit', rotulo: 'STRONIX Fit', status: 'pago', valorCentavos: 3990, vencimento: '2026-12-10', recebimento: recebimento('2026-12-10', { valorCentavos: 3990 }) }));
    expect((await chamar()).corpo).toEqual(antes);
  });
});

describe('montagem do financeiro', () => {
  const base = () => ({
    lead: { id: 'ana', currentContractId: 'c2', currentContractStartsAt: br('2027-03-01'), inUseContractId: 'c1', inUseContractEndsAt: br('2027-02-28', '23:59') },
    contratos: [
      { id: 'c1', leadId: 'ana', planName: 'Anual', status: 'trancado', voltaDia: '2027-01-10', startsAt: br('2026-03-01'), endsAt: br('2027-02-28', '23:59') },
      { id: 'c2', leadId: 'ana', planName: 'Anual 2027', status: 'ativo', startsAt: br('2027-03-01'), endsAt: br('2028-02-28', '23:59') },
    ],
    planos: new Map(), modalidades: new Map(), titulos: [], comprovantes: [], config: null,
    agora: AGORA, tenantId: 'acad', tenant: { modules: ['faltosos'] },
  });

  it('com renovação marcada, mostra o contrato em uso e diz a renovação', () => {
    const r = financeiroDoAluno(base());
    expect(r.contrato).toMatchObject({ id: 'c1', status: 'trancado', volta: '2027-01-10', assinatura: null });
    // Sem regra no contrato, tranca sem limite.
    expect(r.contrato.trancamento).toEqual({ diasRestantes: null, vezesRestantes: null });
    expect(r.renovacao).toEqual({ plano: 'Anual 2027', inicio: '2027-03-01' });
  });

  it('sem contrato, contrato null e listas vazias', () => {
    const r = financeiroDoAluno({ ...base(), lead: { id: 'ana' }, contratos: [] });
    expect(r.contrato).toBeNull();
    expect(r.renovacao).toBeNull();
    expect(r.totais).toEqual({ abertoCentavos: 0, vencidas: 0, vencidoHojeCentavos: 0 });
  });

  it('contrato de outra pessoa nunca entra', () => {
    const b = base();
    b.contratos = b.contratos.map((c) => ({ ...c, leadId: 'bia' }));
    expect(financeiroDoAluno(b).contrato).toBeNull();
  });

  it('nome da parcela', () => {
    expect(nomeDaParcela({ contratoId: 'c1', rotulo: '2 de 10' })).toBe('Parcela 2 de 10');
    expect(nomeDaParcela({ contratoId: 'c1', rotulo: 'Entrada' })).toBe('Entrada');
    expect(nomeDaParcela({ contratoId: null, rotulo: 'Avulsa', descricao: 'Taxa de transferência' })).toBe('Taxa de transferência');
  });

  it('assinatura esperando o aluno leva o link só enquanto vale', () => {
    const tenant = { modules: ['faltosos'] };
    const enviado = { assinatura: { ultimoId: 'abc', ultimoStatus: 'enviado', enviadoEm: br('2026-12-15') } };
    expect(assinaturaDoContrato(enviado, { tenantId: 'acad', tenant, agora: AGORA }))
      .toEqual({ assinada: false, link: 'https://gestaostronix.com.br/assinar/acad/abc' });
    const velho = { assinatura: { ...enviado.assinatura, enviadoEm: br('2026-12-01') } };
    expect(assinaturaDoContrato(velho, { tenantId: 'acad', tenant, agora: AGORA })).toEqual({ assinada: false, link: null });
    expect(assinaturaDoContrato({}, { tenantId: 'acad', tenant, agora: AGORA })).toBeNull();
  });

  // Code review de 24/12/2026: o app oferecia um link que a página recusa.
  it('contrato corrigido depois do envio não leva o link antigo', () => {
    const tenant = { modules: ['faltosos'] };
    const contrato = { planId: 'p1', value: 100, listValue: 100, durationMonths: 12, startsAt: br('2026-12-15') };
    const enviado = { ...contrato, assinatura: { ultimoId: 'abc', ultimoStatus: 'enviado', enviadoEm: br('2026-12-15'), ultimosTermos: termosDoContrato(contrato) } };
    expect(assinaturaDoContrato(enviado, { tenantId: 'acad', tenant, agora: AGORA }).link).toContain('/assinar/acad/abc');
    expect(assinaturaDoContrato({ ...enviado, value: 90 }, { tenantId: 'acad', tenant, agora: AGORA })).toEqual({ assinada: false, link: null });
  });
});

describe('a cobrança no cartão (plano recorrente)', () => {
  const HOJE = br('2026-12-18', '10:00');
  const lead = { id: 'ana', currentContractId: 'k1', currentContractStartsAt: br('2026-11-10'), currentContractEndsAt: br('2027-11-09', '23:59') };
  const parcela = (id, extra) => ({ id, ...titulo(id, extra) });
  const montar = (recorrencia, { contrato = {}, titulos } = {}) => financeiroDoAluno({
    lead, planos: new Map(), modalidades: new Map(), comprovantes: [], config: { multaPercent: 2, jurosMesPercent: 1, toleranciaDias: 0 }, agora: HOJE, tenantId: ACAD, tenant: {},
    contratos: [{
      id: 'k1', leadId: 'ana', planName: 'Flow Recorrente', status: 'ativo', value: 3286.8, durationMonths: 12, startsAt: br('2026-11-10'), endsAt: br('2027-11-09', '23:59'),
      recorrenciaRegra: { renova: true, avisoDias: 30 }, recorrencia, ...contrato,
    }],
    titulos: titulos || [
      parcela('t1', { contratoId: 'k1', status: 'pago', vencimento: '2026-11-10', recebimento: recebimento('2026-11-10') }),
      parcela('t2', { contratoId: 'k1', rotulo: '2/12', ordem: 2, vencimento: '2026-12-10' }),
      parcela('t3', { contratoId: 'k1', rotulo: '3/12', ordem: 3, vencimento: '2027-01-10' }),
    ],
  });
  const ATIVA = { status: 'ativa', renova: true, avisoDias: 30, cartaoId: 'x', linkId: 'segredo', cartao: { bandeira: 'Visa', final: '4242', venceEm: '2030-12', titular: { nome: 'Pai da Ana' } } };

  it('recusado: diz quando tenta de novo, sem multa na parcela do cartão', () => {
    const r = montar({ ...ATIVA, status: 'recusada', tentativa: { tituloId: 't2', n: 1, em: '2026-12-16', proximaEm: '2026-12-19', motivo: 'Sem limite no cartão' } });
    expect(r.cobranca).toMatchObject({
      situacao: 'recusado', cartao: { bandeira: 'Visa', final: '4242' }, proxima: null,
      recusada: { tituloId: 't2', em: '2026-12-16', proximaEm: '2026-12-19', acabou: false, valorCentavos: 27390 },
      fim: { tipo: 'renova', dia: '2027-11-09' }, avisoDias: 30, dia: 10,
    });
    expect(r.abertas.map((p) => [p.id, p.multaCentavos, p.noCartao])).toEqual([['t2', 0, true], ['t3', 0, true]]);
    expect(JSON.stringify(r.cobranca)).not.toMatch(/segredo|Pai da Ana|Sem limite/);
  });
  it('em dia: a próxima cobrança, e o cartão no último mês de validade', () => {
    const titulos = [parcela('t3', { contratoId: 'k1', rotulo: '3/12', ordem: 3, vencimento: '2027-01-10' })];
    const r = montar({ ...ATIVA, cartao: { ...ATIVA.cartao, venceEm: '2027-01' } }, { titulos });
    expect(r.cobranca).toMatchObject({ situacao: 'em_dia', cartaoAcaba: '2027-01', proxima: { tituloId: 't3', dia: '2027-01-10', valorCentavos: 27390 }, recusada: null });
  });
  it('sem cartão, trancado, de saída, sem renovar e encerrado', () => {
    const semCartao = montar({ status: 'aguardando', renova: true });
    expect(semCartao.cobranca).toMatchObject({ situacao: 'falta_cartao', cartao: null, proxima: null });
    expect(semCartao.abertas[0]).toMatchObject({ noCartao: false });
    expect(semCartao.abertas[0].multaCentavos).toBeGreaterThan(0);
    expect(montar(ATIVA, { contrato: { status: 'trancado' } }).cobranca).toMatchObject({ situacao: 'pausa', proxima: null });
    const saindo = montar({ ...ATIVA, saida: { ate: '2027-01-05', motivo: 'Mudança', porNome: 'Marina' } });
    expect(saindo.cobranca).toMatchObject({ fim: { tipo: 'sai', dia: '2027-01-05' }, avisoDias: null });
    expect(saindo.abertas.map((p) => p.noCartao)).toEqual([true, false]);
    expect(JSON.stringify(saindo.cobranca)).not.toMatch(/Mudança|Marina/);
    expect(montar({ ...ATIVA, renova: false }).cobranca.fim).toEqual({ tipo: 'termina', dia: '2027-11-09' });
    expect(montar({ ...ATIVA, status: 'encerrada' }).cobranca).toBeNull();
    expect(montar(undefined, { contrato: { recorrenciaRegra: null } }).cobranca).toBeNull();
  });
});

describe('o que o aluno paga pelo app', () => {
  const REC = { status: 'ativa', renova: true, cartaoId: 'x', cartao: { bandeira: 'Visa', final: '4242', venceEm: '2030-12' } };
  const montar = ({ ligado = true, rec = REC, outro = {} } = {}) => financeiroDoAluno({
    lead: { id: 'ana', currentContractId: 'k2', currentContractStartsAt: br('2026-11-10'), currentContractEndsAt: br('2027-11-09', '23:59') },
    planos: new Map(), modalidades: new Map(), comprovantes: [], config: null, agora: AGORA, tenantId: ACAD,
    tenant: { integrations: { pay: { ligado } } },
    contratos: [
      { id: 'k1', leadId: 'ana', planName: 'Recorrente', status: 'ativo', startsAt: br('2026-11-10'), endsAt: br('2027-11-09', '23:59'), recorrenciaRegra: { renova: true }, recorrencia: rec, ...outro },
      { id: 'k2', leadId: 'ana', planName: 'Funcional', status: 'ativo', startsAt: br('2026-11-10'), endsAt: br('2027-11-09', '23:59') },
    ],
    titulos: [
      { id: 'r1', ...titulo('r1', { contratoId: 'k1', vencimento: '2027-01-10' }) },
      { id: 'n1', ...titulo('n1', { contratoId: 'k2', vencimento: '2026-12-08' }) },
      { id: 'av', ...titulo('av', { contratoId: null, rotulo: 'Avulsa', descricao: 'Camiseta', vencimento: '2027-01-20' }) },
    ],
  }).abertas.map((p) => [p.id, p.podePagar]);

  it('com o Pay ligado, toda parcela em aberto, menos a que vai no cartão cadastrado', () => {
    expect(montar()).toEqual([['n1', true], ['r1', false], ['av', true]]);
    expect(montar({ rec: { status: 'aguardando', renova: true } })).toEqual([['n1', true], ['r1', true], ['av', true]]);
    expect(montar({ outro: { recorrencia: { ...REC, saida: { ate: '2027-01-05' } } } })[1]).toEqual(['r1', true]);
  });
  it('com o Pay desligado, nenhuma', () => {
    expect(montar({ ligado: false }).map(([, pode]) => pode)).toEqual([false, false, false]);
  });
});

describe('coach-financeiro-contrato', () => {
  const ver = (corpo) => chamar({ action: 'coach-financeiro-contrato', contratoId: 'c1', ...corpo });

  it('devolve o texto como o aluno assinou, sem IP, aparelho nem desenho', async () => {
    const { status, corpo } = await ver();
    expect(status).toBe(200);
    expect(corpo).toEqual({
      codigo: 'CTR-1', plano: 'Anual Musculação',
      assinatura: { nome: 'Ana Souza', papel: 'aluno', em: br('2026-03-01', '18:20').toISOString() },
      blocos: [{ t: 'h1', c: [{ x: 'Contrato' }] }, { t: 'p', c: [{ x: 'Aluna: Ana Souza' }] }],
    });
  });

  it('o contrato de outro aluno responde igual ao que não existe', async () => {
    const outro = await ver({ leadId: 'bia' });
    const nenhum = await ver({ contratoId: 'nao-existe' });
    expect(outro.status).toBe(404);
    expect(outro.corpo).toEqual(nenhum.corpo);
  });

  it('contrato sem assinatura valendo é 404', async () => {
    ctx.banco.semear(A('stronix_assinaturas', 'ass1'), { leadId: 'ana', contratoId: 'c1', status: 'substituido' });
    expect((await ver()).status).toBe(404);
  });

  it('contratoId inválido é 400', async () => {
    expect((await ver({ contratoId: 'a/b' })).status).toBe(400);
  });
});

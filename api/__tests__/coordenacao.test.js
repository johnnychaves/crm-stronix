import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// A Meta do coordenador e do gestor no STRONIX Coach (coach-coordenacao*) e o
// "Quer cancelar" da ficha, com o Firestore trocado pelo banco em memória.
const ctx = vi.hoisted(() => ({ banco: null, membro: null, auth: null }));

vi.mock('../_firebaseAdmin.js', async () => {
  const { criarBanco } = await import('./_catracaBanco.js');
  ctx.banco = criarBanco();
  return { adminDb: ctx.banco.adminDb, admin: ctx.banco.admin, adminAuth: {}, verifyRequest: async () => ctx.auth };
});
vi.mock('../_sentry.js', () => ({ captureError: async () => {} }));
vi.mock('../_auth.js', () => ({ isTenantAdmin: async () => false }));
vi.mock('../_perfis.js', () => ({ podeNoServidor: async () => ({ pode: false, gestor: false, membro: ctx.membro }) }));
vi.mock('../_rateLimit.js', () => ({ checkRateLimit: async () => ({ ok: true }) }));

const { handleCoach } = await import('../_coach.js');
const { handleCancelamento, handleMetaDaCoordenacao } = await import('../_coordenacao.js');
const { generateCoachKey } = await import('../_coachKey.js');

const DATA = 'artifacts/acad/public/data';
const LEAD = (id) => `${DATA}/stronix_leads/${id}`;
const { key: CHAVE, keyHash } = generateCoachKey();
const dia = (d, h = '12:00') => new Date(`${d}T${h}:00-03:00`);
const cliente = (extra = {}) => ({
  name: 'Bia Lima', whatsapp: '51999990000', lifecycleBucket: 'cliente', lifecycleStage: 'cliente', professorId: 'prof-a',
  consultantId: 'm-c', consultantName: 'Caio Consultor', consultantAuthUid: 'u-c', currentPlanName: 'Anual',
  currentContractId: 'k1', currentContractStatus: 'ativo', currentContractStartsAt: dia('2026-01-10'), currentContractEndsAt: dia('2027-01-20'),
  presenca: { ultimoDia: '2026-12-22', dias: ['2026-12-22'] }, ...extra,
});

function resposta() {
  const saida = {};
  return { saida, res: { status(c) { saida.status = c; return this; }, json(b) { saida.corpo = b; return this; } } };
}
async function pedir(action, corpo = {}) {
  const { saida, res } = resposta();
  await handleCoach({ method: 'POST', headers: { 'x-coach-key': CHAVE }, body: { action, tenant: 'acad', ...corpo } }, res);
  return saida;
}
const RENATA = { pessoa: { uid: 'u-r' } };
const DONO = { pessoa: { uid: null, nome: 'Johnny', papel: 'dono' } };
const lista = async (extra) => (await pedir('coach-coordenacao', extra)).corpo;
const itemDe = async (leadId) => (await lista()).itens.find((i) => i.leadId === leadId);
async function contato(leadId, extra) {
  const item = await itemDe(leadId);
  return pedir('coach-coordenacao-contato', { ...RENATA, leadId, area: item.area, chave: item.chave, canal: 'whatsapp', ...extra });
}
const marcar = (leadId = 'l1') => pedir('coach-coordenacao-marcar', { ...RENATA, leadId, motivo: 'financeiro', observacao: 'Achou caro.' });
const lead = (id = 'l1') => ctx.banco.ler(LEAD(id));
const interacoes = () => ctx.banco.listar(`${DATA}/stronix_interactions`).map((c) => ctx.banco.ler(c));
const irPara = (d) => vi.setSystemTime(dia(d, '10:00'));

beforeEach(() => {
  vi.useFakeTimers({ now: dia('2026-12-23', '10:00'), toFake: ['Date'] });
  ctx.auth = { tenantId: 'acad', uid: 'u-c' };
  ctx.membro = { id: 'm-c', name: 'Caio Consultor', role: 'consultant' };
  ctx.banco.limpar();
  ctx.banco.semear('tenants/acad', {
    status: 'active', modules: ['faltosos'], integrations: { coach: { keyHash, keyPrefix: CHAVE.slice(0, 12), revokedAt: null } },
  });
  ctx.banco.semear(`${DATA}/stronix_config/faltosos`, { ultimaContaCatraca: '2026-12-23' });
  ctx.banco.semear(`${DATA}/stronix_users/m-r`, { authUid: 'u-r', name: 'Renata', role: 'consultant', acesso: { permissoes: [], coach: 'coordenacao' } });
  ctx.banco.semear(`${DATA}/stronix_users/m-a`, { authUid: 'u-a', name: 'Ana', role: 'professor', professorId: 'prof-a' });
  ctx.banco.semear(LEAD('l1'), cliente());
});
afterEach(() => vi.useRealTimers());

describe('renovações e vencidos', () => {
  it('entra até 60 dias do fim, de 61 a 90 é só acompanhar, e o vencido até a tolerância', async () => {
    ctx.banco.semear(LEAD('l2'), cliente({ name: 'Longe', currentContractEndsAt: dia('2027-03-10') }));
    ctx.banco.semear(LEAD('l3'), cliente({ name: 'Muito longe', currentContractEndsAt: dia('2027-06-10') }));
    ctx.banco.semear(LEAD('l4'), cliente({ name: 'Venceu', currentContractEndsAt: dia('2026-12-13') }));
    ctx.banco.semear(LEAD('l5'), cliente({ name: 'Venceu faz tempo', currentContractEndsAt: dia('2026-11-13') }));
    ctx.banco.semear(LEAD('l6'), cliente({ name: 'Teste', teste: true }));
    const r = await lista();
    expect(r.itens.map((i) => [i.nome, i.area, i.faltam])).toEqual([['Bia Lima', 'renovacao', 28], ['Venceu', 'vencido', -10]]);
    expect(r.depois.map((i) => i.nome)).toEqual(['Longe']);
    expect(r.resumo).toBe(null);
  });

  it('quem já renovou, trancou, cancelou ou disse não à renovação na ficha fica fora', async () => {
    ctx.banco.semear(LEAD('l1'), cliente({ inUseContractId: 'k0', inUseContractStatus: 'ativo', inUseContractEndsAt: dia('2027-01-05'), currentContractStartsAt: dia('2027-01-05') }));
    ctx.banco.semear(LEAD('l2'), cliente({ currentContractStatus: 'trancado' }));
    ctx.banco.semear(LEAD('l3'), cliente({ currentContractStatus: 'cancelado' }));
    ctx.banco.semear(LEAD('l4'), cliente({ renewalDeclined: true }));
    expect((await lista()).itens).toEqual([]);
  });

  it('"Vai renovar" tira da lista, avisa o consultor e fica na ficha e na semana do time', async () => {
    const r = await contato('l1', { resultado: 'vai_renovar', observacao: 'Quer o anual.' });
    expect(r).toMatchObject({ status: 200, corpo: { ok: true, voltaEm: null, consultor: 'Caio Consultor' } });
    expect(lead().nextFollowUpType).toBe('Mensagem');
    expect(lead().nextFollowUpNote).toMatch(/Vai renovar.*Renata, 23\/12/);
    const [i] = interacoes();
    expect(i).toMatchObject({ type: 'coordination_contact', area: 'renovacao', consultantName: 'Renata', timeSemana: '2026-12-21', text: 'Renovação, WhatsApp: vai renovar. Quer o anual.' });
    const depois = await lista();
    expect(depois.itens).toEqual([]);
    expect(depois.time).toMatchObject([{ por: 'Renata', nome: 'Bia Lima', tarefa: 'renovacao', resultado: 'Vai renovar', observacao: 'Quer o anual.' }]);
  });

  it('sem resposta volta em 7 dias, e o contrato que vence sem renovar vira Vencido', async () => {
    expect((await contato('l1', { resultado: 'nao_respondeu' })).corpo.voltaEm).toBe('2026-12-30');
    expect(await itemDe('l1')).toBeUndefined();
    irPara('2026-12-30');
    expect(await itemDe('l1')).toMatchObject({ area: 'renovacao', ultimo: { resultado: 'Não respondeu', por: 'Renata' } });
    irPara('2027-01-22');
    expect(await itemDe('l1')).toMatchObject({ area: 'vencido', ultimo: null });
  });

  it('quem disse que não quer renovar não é chamado de novo quando vence', async () => {
    await contato('l1', { resultado: 'nao_quer' });
    irPara('2027-01-22');
    expect(await itemDe('l1')).toBeUndefined();
  });

  it('o consultor que já tem contato marcado para hoje fica com o dele', async () => {
    ctx.banco.semear(LEAD('l1'), cliente({ nextFollowUp: dia('2026-12-23', '09:00'), nextFollowUpType: 'Ligação', nextFollowUpNote: 'minha' }));
    await contato('l1', { resultado: 'vai_renovar' });
    expect(lead().nextFollowUpNote).toBe('minha');
  });
});

describe('quer cancelar', () => {
  it('sai das outras listas e entra na conversa, com o prazo do próximo dia útil', async () => {
    expect((await marcar()).status).toBe(200);
    expect(await itemDe('l1')).toMatchObject({
      area: 'cancelamento', situacao: 'conversar', pedido: { motivo: 'Preço', por: 'Renata', prazo: '2026-12-24', passouDoPrazo: false },
    });
    expect((await lista()).itens).toHaveLength(1);
    expect((await marcar()).corpo.error).toBe('ja_aberto');
    irPara('2026-12-25');
    expect((await itemDe('l1')).pedido.passouDoPrazo).toBe(true);
  });

  it('3 tentativas sem resposta passam para o gestor, que devolve ou encerra', async () => {
    await marcar();
    for (const d of ['2026-12-23', '2026-12-25', '2026-12-27']) { irPara(d); expect((await contato('l1', { resultado: 'nao_respondeu' })).status).toBe(200); }
    const item = await itemDe('l1');
    expect(item).toMatchObject({ situacao: 'gestor', pedido: { tentativas: 3 } });
    expect((await pedir('coach-coordenacao-decidir', { ...RENATA, leadId: 'l1', chave: item.chave, decisao: 'tentar' })).corpo.error).toBe('so_gestor');
    expect((await pedir('coach-coordenacao-decidir', { ...DONO, leadId: 'l1', chave: item.chave, decisao: 'sim' })).status).toBe(400);
    expect((await pedir('coach-coordenacao-decidir', { ...DONO, leadId: 'l1', chave: item.chave, decisao: 'tentar', resposta: 'Ligue à noite.' })).status).toBe(200);
    expect(await itemDe('l1')).toMatchObject({ situacao: 'conversar', pedido: { tentativas: 0, gestor: { resposta: { decisao: 'tentar', texto: 'Ligue à noite.' } } } });
  });

  it('o pedido que só o gestor decide espera a resposta dele', async () => {
    await marcar();
    await contato('l1', { resultado: 'pensando', pedirAoGestor: 'Fica com 10% de desconto.' });
    const item = await itemDe('l1');
    expect(item).toMatchObject({ situacao: 'gestor', pedido: { gestor: { texto: 'Fica com 10% de desconto.', por: 'Renata', resposta: null } } });
    await pedir('coach-coordenacao-decidir', { ...DONO, leadId: 'l1', chave: item.chave, decisao: 'sim' });
    expect(await itemDe('l1')).toMatchObject({ situacao: 'conversar', pedido: { gestor: { resposta: { decisao: 'sim', por: 'Johnny' } } } });
  });

  it('"Vai ficar" confere em 15 dias: vindo, acabou; sumido, volta', async () => {
    await marcar();
    expect((await contato('l1', { resultado: 'ficou' })).corpo.voltaEm).toBe('2027-01-07');
    // A conversa acabou, e a renovação dele volta para a lista.
    expect(await itemDe('l1')).toMatchObject({ area: 'renovacao' });
    irPara('2027-01-07');
    expect(await itemDe('l1')).toMatchObject({ area: 'cancelamento', pedido: { sumiuDeNovo: true } });
    ctx.banco.semear(LEAD('l1'), { ...lead(), presenca: { ultimoDia: '2027-01-05', dias: ['2027-01-05'] } });
    expect(await itemDe('l1')).toMatchObject({ area: 'renovacao' });
  });

  it('"Vai cancelar mesmo" espera o consultor encerrar, e o contrato vencido não vira chamada de renovação', async () => {
    await marcar();
    await contato('l1', { resultado: 'encerrar' });
    expect(lead().nextFollowUpNote).toMatch(/Encerre o contrato/);
    expect((await lista()).esperando).toMatchObject([{ leadId: 'l1', situacao: 'consultor' }]);
    irPara('2027-01-22');
    const r = await lista();
    expect([...r.itens, ...r.esperando]).toEqual([]);
  });

  it('o professor que registra pela Meta dele abre a conversa, e o faltoso sai da lista dele', async () => {
    const estado = {
      leadId: 'l1', status: 'faltando', professorId: 'prof-a', ultimaPresenca: '2026-12-07', inicioFalta: '2026-12-07', urgente: false,
      tarefa: { status: 'pendente', marco: 14, urgente: false, inicioFalta: '2026-12-07', criadaEm: '2026-12-21' },
    };
    ctx.banco.semear(`${DATA}/stronix_faltosos/l1`, estado);
    const [f] = (await pedir('coach-meta', { professorId: 'prof-a' })).corpo.itens;
    expect(f.desde).toBe('2026-12-21');
    expect((await pedir('coach-meta-contato', { pessoa: { uid: 'u-a' }, leadId: 'l1', chave: f.chave, canal: 'ligacao', resultado: 'quer_cancelar', motivo: 'tempo' })).status).toBe(200);
    expect(await itemDe('l1')).toMatchObject({ area: 'cancelamento', pedido: { motivo: 'Falta de tempo', origem: 'professor', por: 'Ana' } });
    expect((await lista()).time).toMatchObject([{ por: 'Ana', professorId: 'prof-a', tarefa: 'falta', resultado: 'Quer cancelar', detalhe: 'Falta de tempo' }]);
    // A conta da manhã abriu a falta de novo: continua com a coordenação.
    ctx.banco.semear(`${DATA}/stronix_faltosos/l1`, estado);
    expect((await pedir('coach-meta', { professorId: 'prof-a' })).corpo.itens).toEqual([]);
  });

  it('o consultor marca pela ficha', async () => {
    const { saida, res } = resposta();
    await handleCancelamento({ method: 'POST', headers: {}, body: { action: 'cancelamento-marcar', leadId: 'l1', motivo: 'longe' } }, res);
    expect(saida.status).toBe(200);
    expect(await itemDe('l1')).toMatchObject({ pedido: { origem: 'gestao', por: 'Caio Consultor', motivo: 'Ficou longe' } });
  });
});

describe('quem grava', () => {
  it('o professor não registra na lista da coordenação, e a tela velha não grava', async () => {
    const item = await itemDe('l1');
    const corpo = { leadId: 'l1', area: 'renovacao', chave: item.chave, canal: 'whatsapp', resultado: 'pensando' };
    expect((await pedir('coach-coordenacao-contato', { pessoa: { uid: 'u-a' }, ...corpo })).status).toBe(403);
    expect((await pedir('coach-coordenacao-contato', { ...RENATA, ...corpo })).status).toBe(200);
    expect((await pedir('coach-coordenacao-contato', { ...RENATA, ...corpo })).status).toBe(409);
    expect((await pedir('coach-coordenacao-contato', { ...RENATA, ...corpo, resultado: 'ficou' })).status).toBe(400);
  });
});

describe('gestor', () => {
  it('os quatro números', async () => {
    ctx.banco.semear(LEAD('l2'), cliente({ presenca: { ultimoDia: '2026-12-01', dias: [] } }));
    ctx.banco.semear(`${DATA}/stronix_faltosos/l2`, { leadId: 'l2', status: 'faltando', inicioFalta: '2026-12-01', tarefa: { status: 'feita' } });
    const contrato = (leadId, de, ate, extra = {}) => ({ leadId, status: 'ativo', createdAt: dia(de), startsAt: dia(de), endsAt: dia(ate), durationMonths: 12, value: 100, ...extra });
    ctx.banco.semear(`${DATA}/stronix_contratos/a`, contrato('l1', '2025-12-10', '2026-12-10'));
    ctx.banco.semear(`${DATA}/stronix_contratos/b`, contrato('l1', '2026-12-10', '2027-12-10', { renewedFromId: 'a' }));
    ctx.banco.semear(`${DATA}/stronix_contratos/c`, contrato('l2', '2025-12-20', '2026-12-20'));
    expect((await lista({ resumo: true })).resumo).toEqual({ comContrato: 2, vieram7: 1, faltosos: 1, emRisco: 0, venceram: 2, renovaram: 1 });
  });

  it('a semana passada do time e os últimos contatos do aluno', async () => {
    await contato('l1', { resultado: 'pensando' });
    irPara('2026-12-30');
    expect((await lista()).time).toEqual([]);
    expect((await pedir('coach-coordenacao-time', { semana: '2026-12-23' })).corpo).toMatchObject({ semana: '2026-12-21', time: [{ nome: 'Bia Lima' }] });
    expect((await pedir('coach-coordenacao-time', { semana: '2027-02-01' })).status).toBe(400);
    expect((await pedir('coach-coordenacao-aluno', { leadId: 'l1' })).corpo.contatos).toMatchObject([{ por: 'Renata', texto: 'Renovação, WhatsApp: está pensando.' }]);
  });

  it('o que a equipe registrou na ficha vai para a linha do tempo do Coach, sem dinheiro nem mensagem do aluno', async () => {
    const semear = (id, hora, extra) => ctx.banco.semear(`${DATA}/stronix_interactions/${id}`, { leadId: 'l1', consultantName: 'Caio Consultor', createdAt: dia('2026-12-22', hora), ...extra });
    semear('nota', '09:00', { type: 'note', text: 'Prefere treinar cedo.' });
    semear('zap', '09:10', { type: 'note', text: '📲 Mensagem WhatsApp enviada: Oi, Bia, tudo certo?' });
    semear('lig', '09:20', { type: 'note', text: '📞 Ligação: pediu para falar amanhã.' });
    semear('dono', '09:30', { type: 'status_change', text: 'Responsável alterado de [Ana] para [Caio].' });
    semear('motivo', '09:40', { type: 'note', text: 'Motivo do reagendamento: estava viajando.', batchSeq: 0 });
    semear('motivo-marca', '09:40', { type: 'daily_goal_done', text: '✅ Contato — Meta Diária concluída (contato feito).', batchSeq: 1 });
    semear('marca', '09:50', { type: 'daily_goal_done', text: '✅ Contato — Meta Diária concluída (contato feito).' });
    semear('contrato', '10:00', { type: 'status_change', text: 'Renovação registrada — Plano Anual (R$ 2.388,00). Vigência de 10/01/2027 a 10/01/2028.' });
    semear('trancou', '10:05', { type: 'status_change', text: 'Contrato trancado a partir de 22/12/2026 — Plano Anual, motivo viagem.' });
    semear('dinheiro', '10:10', { type: 'financeiro', text: 'Recebido R$ 199,00 no Pix.' });
    semear('aluno', '10:20', { type: 'zap_signal', signal: 'lead_escreveu', text: 'Lead escreveu: estou sem dinheiro' });
    semear('equipe', '10:30', { type: 'zap_signal', signal: 'pessoa_enviou', text: 'Resposta de Caio' });
    semear('robo', '10:40', { type: 'zap_signal', signal: 'automacao_enviou', text: 'Feliz aniversário!' });
    semear('sem-autor', '10:50', { type: 'note', text: 'Do sistema.', consultantName: '' });
    const { registros, cortado } = (await pedir('coach-coordenacao-aluno', { leadId: 'l1' })).corpo;
    expect(cortado).toBe(false);
    expect(registros.map((r) => [r.id, r.tipo, r.texto])).toEqual([
      ['equipe', 'WhatsApp', 'Conversou com o aluno pelo WhatsApp.'],
      ['trancou', 'Contrato', 'Contrato trancado a partir de 22/12/2026 — Plano Anual, motivo viagem.'],
      ['contrato', 'Contrato', 'Renovação, plano Anual.'],
      ['marca', 'Contato', 'Fez o contato da Meta diária.'],
      ['motivo', 'Anotação', 'Motivo do reagendamento: estava viajando.'],
      ['dono', 'Responsável', 'Responsável alterado de Ana para Caio.'],
      ['lig', 'Ligação', 'pediu para falar amanhã.'],
      ['zap', 'WhatsApp', 'Oi, Bia, tudo certo?'],
      ['nota', 'Anotação', 'Prefere treinar cedo.'],
    ]);
    expect(registros[0]).toEqual({ id: 'equipe', em: '2026-12-22T13:30:00.000Z', tipo: 'WhatsApp', por: 'Caio Consultor', texto: 'Conversou com o aluno pelo WhatsApp.' });
    expect(JSON.stringify(registros)).not.toMatch(/R\$|sem dinheiro/);
  });
});

describe('na Meta diária da Gestão', () => {
  const RENATA_AQUI = { id: 'm-r', name: 'Renata', role: 'consultant', acesso: { permissoes: [], atende: false, meta: 'coordenador', coach: 'coordenacao' } };
  const GESTOR = { id: 'm-g', name: 'Johnny', role: 'admin' };
  const daqui = async (membro, action, corpo = {}) => {
    ctx.membro = membro;
    const { saida, res } = resposta();
    await handleMetaDaCoordenacao({ method: 'POST', headers: {}, body: { action, ...corpo } }, res);
    return saida;
  };

  it('abre para o coordenador e o gestor, e para mais ninguém', async () => {
    expect((await daqui(RENATA_AQUI, 'meta-coordenacao')).corpo).toMatchObject({ resumo: null, itens: [{ nome: 'Bia Lima', area: 'renovacao' }] });
    expect((await daqui(GESTOR, 'meta-coordenacao')).corpo.resumo).toMatchObject({ comContrato: 1 });
    expect((await daqui({ id: 'm-c', name: 'Caio', role: 'consultant' }, 'meta-coordenacao')).status).toBe(403);
    expect((await daqui({ id: 'm-a', name: 'Ana', role: 'professor', professorId: 'prof-a' }, 'meta-coordenacao')).status).toBe(403);
    expect((await daqui(null, 'meta-coordenacao')).status).toBe(403);
    ctx.auth = null;
    expect((await daqui(GESTOR, 'meta-coordenacao')).status).toBe(401);
  });

  it('traz as tarefas dos professores sem telefone nem presença', async () => {
    ctx.banco.semear(LEAD('l9'), cliente({ name: 'Leo', currentContractEndsAt: dia('2027-10-10') }));
    ctx.banco.semear(`${DATA}/stronix_faltosos/l9`, {
      status: 'faltando', professorId: 'prof-a', inicioFalta: '2026-12-10', ultimaPresenca: '2026-12-09',
      tarefa: { status: 'pendente', marco: 7, inicioFalta: '2026-12-10', criadaEm: '2026-12-17' },
    });
    const { turma } = (await daqui(RENATA_AQUI, 'meta-coordenacao')).corpo;
    expect(turma).toEqual({ itens: [{ leadId: 'l9', nome: 'Leo', professorId: 'prof-a', grupo: 'falta', desde: '2026-12-17' }], feitos: [] });
  });

  it('registra o contato no nome de quem está logado, com o motivo de quem não quer renovar', async () => {
    const [item] = (await daqui(RENATA_AQUI, 'meta-coordenacao')).corpo.itens;
    const pedido = { leadId: 'l1', area: 'renovacao', chave: item.chave, canal: 'ligacao', resultado: 'nao_quer' };
    expect((await daqui(RENATA_AQUI, 'meta-coordenacao-contato', { ...pedido, motivo: 'inventado' })).corpo.message).toBe('Escolha o motivo.');
    expect((await daqui(RENATA_AQUI, 'meta-coordenacao-contato', { ...pedido, motivo: 'financeiro' })).status).toBe(200);
    expect(interacoes()).toMatchObject([{ via: null, actorAuthUid: 'u-c', motivo: 'financeiro', resultado: 'nao_quer', timeSemana: '2026-12-21' }]);
    expect(interacoes()[0].text).toMatch(/^Renovação, Ligação: não quer renovar\. Motivo: /);
    expect((await daqui(RENATA_AQUI, 'meta-coordenacao-contato', { ...pedido, motivo: 'financeiro' })).status).toBe(409);
  });

  it('só o gestor decide', async () => {
    await marcar();
    const [item] = (await daqui(RENATA_AQUI, 'meta-coordenacao')).corpo.itens;
    await daqui(RENATA_AQUI, 'meta-coordenacao-contato', { leadId: 'l1', area: 'cancelamento', chave: item.chave, canal: 'whatsapp', resultado: 'pensando', pedirAoGestor: 'Posso dar um mês?' });
    const [depois] = (await daqui(GESTOR, 'meta-coordenacao')).corpo.itens;
    expect(depois.situacao).toBe('gestor');
    const decidir = { leadId: 'l1', chave: depois.chave, decisao: 'sim', resposta: 'Pode.' };
    expect((await daqui(RENATA_AQUI, 'meta-coordenacao-decidir', decidir)).corpo.error).toBe('so_gestor');
    expect((await daqui(GESTOR, 'meta-coordenacao-decidir', decidir)).status).toBe(200);
    expect(lead().pedidoCancelar.gestor.resposta).toMatchObject({ decisao: 'sim' });
    expect(interacoes().at(-1).via).toBe(null);
  });
});

// O envio das réguas dos leads dentro da rodada de hora em hora
// (api/_mensagensReguas.js), com um banco de memória no formato do bancoReal:
// quem entra, a mensagem que vai pela conversa do lead no Stronizap (sem
// número escolhido), rodar de novo não manda duas vezes, o que falta segura a
// mensagem e o que para.
import { describe, expect, it, vi } from 'vitest';

vi.mock('../_firebaseAdmin.js', () => ({ adminDb: {}, verifyRequest: vi.fn() }));
vi.mock('../_sentry.js', () => ({ captureError: vi.fn() }));
vi.mock('../_loja.js', () => ({ chamarStronizap: vi.fn() }));
vi.mock('../_mail.js', () => ({ sendMail: vi.fn(), mailStatus: () => 'on' }));

process.env.FIREBASE_ADMIN_PRIVATE_KEY = 'segredo-de-teste';

const { rodarAcademia } = await import('../_mensagens.js');
const { reguaDoModelo } = await import('../../src/lib/mensagens/reguas.js');

const em = (iso) => new Date(`${iso}-03:00`);
const AJUSTES = { horaInicio: '08:00', horaFim: '20:00', dias: [1, 2, 3, 4, 5, 6], maxPorAluno: 2, zapCanalId: '0f8e2c1a-1b2c-4d5e-8f90-123456789abc' };
// A Grade, lida a cada rodada como o balão do Stronizap: hoje às 18:00 e
// amanhã às 07:00, a partir do dia da rodada.
const dia = (agora, n) => new Date(agora.getTime() - 3 * 3600e3 + n * 864e5).toISOString().slice(0, 10);
const aulaDaPonte = (agora) => [{
  modality: 'Funcional',
  days: [
    { date: dia(agora, 0), label: 'Hoje', times: [{ time: '18:00', livres: 2 }] },
    { date: dia(agora, 1), label: 'Amanhã', times: [{ time: '07:00', livres: 3 }] },
  ],
}];
const bruna = () => ({
  id: 'bruna', name: 'Bruna Costa', whatsapp: '51988887777', status: 'Agendado', lifecycleBucket: 'ativo',
  modalidade: 'Funcional', consultantName: 'Ana Souza', appointmentType: 'aula_experimental',
  appointmentScheduledFor: em('2026-12-21T07:00:00'), appointmentOutcome: 'no_show',
  appointmentOutcomeAt: em('2026-12-21T08:10:00'), lastInteractionAt: em('2026-12-21T08:10:00'),
});

function banco({ reguas = [{ ...reguaDoModelo('faltou'), ligada: true }], leads = [bruna()], linhas = [], ponte, precos = { m1: 10900 }, aula = aulaDaPonte } = {}) {
  const fila = new Map();
  const estados = new Map();
  const pedidos = [];
  let estadoAcademia = {};
  const leadsMap = new Map(leads.map((l) => [l.id, l]));
  const desde = (campo, d) => [...leadsMap.values()].filter((l) => l[campo] && new Date(l[campo]).getTime() >= d.getTime());
  return {
    fila, estados, pedidos, leadsMap,
    get estadoAcademia() { return estadoAcademia; },
    agora: () => new Date(),
    automacoesLigadas: async () => [],
    ajustes: async () => AJUSTES,
    estado: async () => estadoAcademia,
    gravarEstado: async (_t, patch) => { estadoAcademia = { ...estadoAcademia, ...patch }; },
    filaDosDias: async () => [],
    filaPorStatus: async (_t, status) => [...fila.values()].filter((i) => i.status === status),
    criarItem: async (_t, item) => { if (fila.has(item.id)) return false; fila.set(item.id, { ...item }); return true; },
    atualizarItem: async (_t, id, patch) => { fila.set(id, { ...fila.get(id), ...patch }); },
    saidas: async () => ({}),
    gravarSaida: async () => {},
    leadsPorChave: async () => [],
    reguasLigadas: async () => reguas.filter((r) => r.ligada),
    configReguas: async () => ({ precos, passesSemana: 10 }),
    estadosAtivos: async () => [...estados.values()].filter((e) => e.status === 'ativa'),
    estadosPorIds: async (_t, ids) => ids.map((id) => estados.get(id)).filter(Boolean),
    gravarRegua: async (_t, leadId, dados, { novo = false } = {}) => {
      const antes = novo ? {} : estados.get(leadId) || {};
      estados.set(leadId, { ...antes, leadId, ...dados, feitas: { ...(antes.feitas || {}), ...(dados.feitas || {}) } });
    },
    leadsPorIds: async (_t, ids) => ids.map((id) => leadsMap.get(id)).filter(Boolean),
    leadsComDesfechoDesde: async (_t, d) => desde('appointmentOutcomeAt', d),
    leadsComSinalDesde: async (_t, d) => desde('zapSignalAt', d),
    linhasDaEquipeDesde: async (_t, d) => linhas.filter((l) => l.em >= d.getTime()),
    linhasPorIds: async () => [],
    funis: async () => [{ id: 'comercial', isDefault: true }],
    catalogoDasReguas: async (_t, agora) => ({ modalidades: [{ id: 'm1', name: 'Funcional' }], aula: aula(agora) }),
    ponte: async (acao, corpo) => {
      pedidos.push({ acao, corpo });
      if (ponte) return ponte(acao, corpo);
      if (acao === 'agendar-textos') return { ok: true, status: 200, dados: { itens: corpo.itens.map((i) => ({ refId: i.refId, aceito: true })) } };
      return { ok: true, status: 200, dados: { itens: [], saidas: [] } };
    },
  };
}

const rodar = (db, agora) => rodarAcademia(db, { tenantId: 'acad', tenant: { displayName: 'STRONIX' }, agora, ate: Date.now() + 10_000 });
const agendados = (db) => db.pedidos.filter((p) => p.acao === 'agendar-textos');

describe('réguas na rodada de hora em hora', () => {
  it('quem faltou entra na rodada e, 2 horas depois da aula, recebe a mensagem pela conversa dele', async () => {
    const db = banco();
    const r = await rodar(db, em('2026-12-21T09:05:00'));
    expect(r.reguas).toMatchObject({ entraram: 1, mandadas: 1 });
    expect(db.estados.get('bruna')).toMatchObject({ reguaId: 'faltou', status: 'ativa', feitas: { f1: 'enviada' }, ultimaMsgDia: '2026-12-21' });
    const item = [...db.fila.values()][0];
    expect(item).toMatchObject({ automacaoNome: 'Régua: Faltou à aula experimental', gatilho: 'regua', canal: 'zap', status: 'no_whatsapp', leadId: 'bruna' });
    expect(item.texto).toContain('Tenho hoje às 18:00 ou amanhã às 07:00');
    expect(item.texto).not.toContain('SAIR');
    const pedido = agendados(db)[0].corpo;
    // Sem o número das automações dos alunos: o Stronizap manda pela conversa do lead.
    expect('canalId' in pedido).toBe(false);
    expect(pedido.itens[0]).toMatchObject({ telefone: '51988887777', relacionamento: true, ate: '2026-12-21T20:00:00-03:00' });
    expect(db.estadoAcademia.reguasDesde).toBe(em('2026-12-21T09:05:00').toISOString());
  });

  it('rodar de novo não manda outra vez, e no mesmo dia não sai outra mensagem', async () => {
    const db = banco();
    await rodar(db, em('2026-12-21T09:05:00'));
    await rodar(db, em('2026-12-21T10:05:00'));
    expect(agendados(db)).toHaveLength(1);
    expect(db.fila.size).toBe(1);
  });

  it('dois dias depois, às 10:00, sai a segunda; na segunda-feira seguinte, a ligação e o passe ficam para depois', async () => {
    const db = banco();
    await rodar(db, em('2026-12-21T09:05:00'));
    await rodar(db, em('2026-12-23T10:05:00'));
    expect(db.estados.get('bruna').feitas).toEqual({ f1: 'enviada', f2: 'enviada' });
    await rodar(db, em('2026-12-28T10:05:00'));
    expect(db.estados.get('bruna').feitas).toMatchObject({ f3: 'adiada', f4: 'adiada' });
    expect(agendados(db)).toHaveLength(2);
  });

  it('sem horário livre na Grade, a mensagem não sai pela metade: vira "Não vai sair" com o que faltou', async () => {
    const db = banco({ aula: () => [] });
    await rodar(db, em('2026-12-21T09:05:00'));
    expect([...db.fila.values()][0]).toMatchObject({ status: 'pulada', motivo: 'sem_dado', detalhe: 'horario_1, horario_2', texto: null });
    expect(db.estados.get('bruna').feitas).toEqual({ f1: 'sem_dado' });
    expect(agendados(db)).toHaveLength(0);
  });

  it('fora da janela entra, mas não manda; o lead que respondeu para a régua', async () => {
    const db = banco();
    await rodar(db, em('2026-12-21T07:30:00'));
    expect(db.estados.get('bruna')).toMatchObject({ status: 'ativa', feitas: {} });
    expect(agendados(db)).toHaveLength(0);
    db.leadsMap.get('bruna').awaitingReplySince = em('2026-12-21T08:40:00');
    const r = await rodar(db, em('2026-12-21T09:05:00'));
    expect(r.reguas.pararam).toBe(1);
    expect(db.estados.get('bruna')).toMatchObject({ status: 'parou', motivo: 'respondeu' });
    expect(agendados(db)).toHaveLength(0);
  });

  it('régua desligada: quem estava nela para', async () => {
    const regua = { ...reguaDoModelo('faltou'), ligada: true };
    const db = banco({ reguas: [regua] });
    await rodar(db, em('2026-12-21T09:05:00'));
    regua.ligada = false;
    await rodar(db, em('2026-12-22T10:05:00'));
    expect(db.estados.get('bruna')).toMatchObject({ status: 'parou', motivo: 'desligada' });
  });

  it('Stronizap fora: a mensagem fica na fila e sai na próxima hora, ainda pela conversa do lead', async () => {
    let fora = true;
    const db = banco({
      ponte: async (acao, corpo) => {
        if (acao === 'agendar-textos') return fora ? { ok: false, status: 0, dados: {} } : { ok: true, status: 200, dados: { itens: corpo.itens.map((i) => ({ refId: i.refId, aceito: true })) } };
        return { ok: true, status: 200, dados: { itens: [], saidas: [] } };
      },
    });
    await rodar(db, em('2026-12-21T09:05:00'));
    expect([...db.fila.values()][0]).toMatchObject({ status: 'agendada', motivo: 'stronizap_fora' });
    fora = false;
    await rodar(db, em('2026-12-21T10:05:00'));
    expect([...db.fila.values()][0]).toMatchObject({ status: 'no_whatsapp' });
    expect(agendados(db).every((p) => !('canalId' in p.corpo))).toBe(true);
  });

  it('Cadastrou e não agendou: a mensagem da equipe sem resposta põe o lead na régua; um dia depois, às 10:00, sai a primeira', async () => {
    const caio = { id: 'caio', name: 'Caio Reis', whatsapp: '51977776666', status: 'Novo', modalidade: 'Funcional', consultantName: 'Ana Souza' };
    const db = banco({
      reguas: [{ ...reguaDoModelo('cadastro'), ligada: true }],
      leads: [caio],
      linhas: [{ leadId: 'caio', em: em('2026-12-21T11:00:00').getTime() }],
    });
    await rodar(db, em('2026-12-21T12:05:00'));
    expect(db.estados.get('caio')).toMatchObject({ reguaId: 'cadastro', status: 'ativa', base: em('2026-12-21T11:00:00').getTime() });
    expect(agendados(db)).toHaveLength(0);
    await rodar(db, em('2026-12-22T10:05:00'));
    expect([...db.fila.values()][0].texto).toContain('Vi que você tinha interesse em Funcional');
  });
});

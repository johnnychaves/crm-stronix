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

const TIPOS = [{ id: 't1', name: 'Passe livre 7 dias', modalidadeId: 'm1', kind: 'dias', quantity: 7, padrao: true, ativo: true }];

function banco({
  reguas = [{ ...reguaDoModelo('faltou'), ligada: true }], leads = [bruna()], linhas = [], ponte, precos = { m1: 10900 }, aula = aulaDaPonte,
  tipos = TIPOS, freepasses = [], passeEsgotado = 'pular', estadoInicial = {}, passes = {}, zapCanal = null,
} = {}) {
  const fila = new Map();
  const estados = new Map();
  const pedidos = [];
  let estadoAcademia = { ...estadoInicial };
  const leadsGravados = [];
  const linhasCriadas = new Map();
  const leadsMap = new Map(leads.map((l) => [l.id, l]));
  const desde = (campo, d) => [...leadsMap.values()].filter((l) => l[campo] && new Date(l[campo]).getTime() >= d.getTime());
  return {
    fila, estados, pedidos, leadsMap, leadsGravados, linhasCriadas,
    gravarLinha: async (_t, id, doc) => { linhasCriadas.set(id, doc); },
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
    configReguas: async () => ({ precos, passesSemana: 10, passeEsgotado, passes, ...(zapCanal || {}) }),
    freepassTypes: async () => tipos,
    freepassesDoLead: async (_t, leadId) => freepasses.filter((f) => f.leadId === leadId),
    gravarLead: async (_t, leadId, patch) => { leadsGravados.push({ leadId, patch }); Object.assign(leadsMap.get(leadId), patch); },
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

  it('o desfecho marcado à noite, depois da última rodada, entra na das 6h', async () => {
    // A aula das 20h teve o desfecho às 21:40: a rodada das 21:05 já tinha
    // passado, e a das 6h olhava só 2 horas para trás e perdia o lead.
    const noite = {
      ...bruna(), appointmentScheduledFor: em('2026-12-21T20:00:00'),
      appointmentOutcomeAt: em('2026-12-21T21:40:00'), lastInteractionAt: em('2026-12-21T21:40:00'),
    };
    const db = banco({ leads: [noite], estadoInicial: { reguasDesde: em('2026-12-21T21:05:00').toISOString() } });
    const r = await rodar(db, em('2026-12-22T06:05:00'));
    expect(r.reguas).toMatchObject({ entraram: 1, mandadas: 0 });
    // A das horas ficou no dia da aula; a de 2 dias depois sai na hora dela.
    await rodar(db, em('2026-12-23T10:05:00'));
    expect(db.estados.get('bruna').feitas).toEqual({ f1: 'atrasou', f2: 'enviada' });
  });

  it('a mensagem da equipe sem resposta mandada à noite também entra na rodada das 6h', async () => {
    const caio = { id: 'caio', name: 'Caio Reis', whatsapp: '51977776666', status: 'Novo Lead', lifecycleBucket: 'ativo', modalidade: 'Funcional' };
    const db = banco({
      reguas: [{ ...reguaDoModelo('cadastro'), ligada: true }], leads: [caio],
      linhas: [{ leadId: 'caio', em: em('2026-12-21T22:00:00').getTime() }],
      estadoInicial: { reguasDesde: em('2026-12-21T21:05:00').toISOString() },
    });
    expect((await rodar(db, em('2026-12-22T06:05:00'))).reguas.entraram).toBe(1);
  });

  it('a primeira rodada não puxa desfecho de mais de 2 horas atrás, e depois de parada longa olha no máximo 24 horas', async () => {
    const primeira = banco();
    expect((await rodar(primeira, em('2026-12-21T12:05:00'))).reguas.entraram).toBe(0);
    const parada = banco({ estadoInicial: { reguasDesde: em('2026-12-19T09:05:00').toISOString() } });
    expect((await rodar(parada, em('2026-12-22T09:05:00'))).reguas.entraram).toBe(0);
  });

  it('dois dias depois, às 10:00, sai a segunda; na segunda-feira seguinte, a ligação que ficou para trás não entra e sai a oferta de passe', async () => {
    const db = banco();
    await rodar(db, em('2026-12-21T09:05:00'));
    await rodar(db, em('2026-12-23T10:05:00'));
    expect(db.estados.get('bruna').feitas).toEqual({ f1: 'enviada', f2: 'enviada' });
    await rodar(db, em('2026-12-28T10:05:00'));
    expect(db.estados.get('bruna').feitas).toMatchObject({ f3: 'atrasou', f4: 'enviada' });
    expect(db.leadsGravados).toHaveLength(0);
    expect(db.estados.get('bruna').passe).toMatchObject({ ate: '2026-12-31', tipoId: 't1', tamanho: '7 dias' });
    const oferta = [...db.fila.values()].find((i) => i.id.includes('f4'));
    expect(oferta.texto).toContain('liberou só 10 passes livres de 7 dias');
    expect(oferta.texto).toContain('Vale até quinta');
    expect(agendados(db)).toHaveLength(3);
  });

  describe('a ficha do lead', () => {
    it('a mensagem entra na Linha do tempo quando vai para o WhatsApp, e a rodada seguinte confirma a hora na mesma linha', async () => {
      const db = banco({
        ponte: (acao, corpo) => {
          if (acao === 'situacao-textos') return { ok: true, status: 200, dados: { itens: corpo.refIds.map((refId) => ({ refId, status: 'SAIU', saiuEm: '2026-12-21T12:06:00.000Z' })) } };
          if (acao === 'agendar-textos') return { ok: true, status: 200, dados: { itens: corpo.itens.map((i) => ({ refId: i.refId, aceito: true })) } };
          return { ok: true, status: 200, dados: { itens: [], saidas: [] } };
        },
      });
      await rodar(db, em('2026-12-21T09:05:00'));
      const item = [...db.fila.values()][0];
      expect(item).toMatchObject({ etapaN: 1, etapaTotal: 5 });
      // Regressão (22/12/2026): a linha só nascia na rodada seguinte, uma hora depois.
      expect(db.linhasCriadas.get('zap-bruna-2026-12-21-regua')).toMatchObject({ entrega: 'saindo', canal: 'zap', dia: '2026-12-21' });
      await rodar(db, em('2026-12-21T10:05:00'));
      expect(db.fila.get(item.id).status).toBe('enviada');
      expect([...db.linhasCriadas.keys()]).toEqual(['zap-bruna-2026-12-21-regua']);
      const linha = db.linhasCriadas.get('zap-bruna-2026-12-21-regua');
      expect(linha).toMatchObject({
        leadId: 'bruna', type: 'zap_signal', signal: 'regua_enviou', via: 'stronizap', reguaId: 'faltou',
        reguaNome: 'Faltou à aula experimental', etapaN: 1, etapaTotal: 5, actorId: null, consultantName: null,
        entrega: 'enviada', motivo: null,
      });
      expect(linha.createdAt.toISOString()).toBe('2026-12-21T12:06:00.000Z');
      expect(linha.text).toContain('Tenho hoje às 18:00');
      // Sem nada que conte como contato da equipe.
      expect('lastInteractionAt' in linha || 'volumeKind' in linha).toBe(false);
      await rodar(db, em('2026-12-21T11:05:00'));
      expect(db.linhasCriadas.size).toBe(1);
    });
  });

  describe('a ligação', () => {
    it('no dia dela vira tarefa "Ligação" na Meta do dono do lead, com a régua na nota', async () => {
      const db = banco();
      await rodar(db, em('2026-12-21T09:05:00'));
      await rodar(db, em('2026-12-23T10:05:00'));
      await rodar(db, em('2026-12-25T08:05:00'));
      expect(db.estados.get('bruna').feitas.f3).toBe('ligacao');
      expect(db.leadsGravados).toHaveLength(1);
      expect(db.leadsGravados[0].patch).toMatchObject({ nextFollowUpType: 'Ligação', nextFollowUpOwnerId: null });
      expect(db.leadsGravados[0].patch.nextFollowUpNote).toBe('Régua Faltou à aula experimental: Faltou à aula. Ligar para remarcar.');
      // Rodar de novo no mesmo dia não grava outra.
      await rodar(db, em('2026-12-25T09:05:00'));
      expect(db.leadsGravados).toHaveLength(1);
    });

    it('com outra tarefa para hoje, fica a que já estava e a etapa vira `ja_tinha`', async () => {
      const db = banco();
      await rodar(db, em('2026-12-21T09:05:00'));
      await rodar(db, em('2026-12-23T10:05:00'));
      Object.assign(db.leadsMap.get('bruna'), { nextFollowUp: em('2026-12-25T07:00:00'), nextFollowUpType: 'Mensagem' });
      await rodar(db, em('2026-12-25T08:05:00'));
      expect(db.estados.get('bruna').feitas.f3).toBe('ja_tinha');
      expect(db.leadsGravados).toHaveLength(0);
    });
  });

  describe('a oferta de passe livre', () => {
    // A Bruna está no dia 7 da régua, com tudo antes da oferta feito.
    const naOferta = async (opcoes = {}) => {
      const db = banco(opcoes);
      await rodar(db, em('2026-12-21T09:05:00'));
      await rodar(db, em('2026-12-23T10:05:00'));
      await rodar(db, em('2026-12-28T10:05:00'));
      return db;
    };

    it('QUERO dentro do prazo: conta o passe na semana e deixa a tarefa de liberar na Meta do dono do lead', async () => {
      const db = await naOferta();
      Object.assign(db.leadsMap.get('bruna'), { awaitingReplySince: em('2026-12-28T11:00:00'), awaitingReplyPreview: 'QUERO!' });
      await rodar(db, em('2026-12-28T11:05:00'));
      expect(db.estados.get('bruna')).toMatchObject({ status: 'parou', motivo: 'quis_passe' });
      expect(db.estadoAcademia.passesReguas).toEqual({ semana: '2026-12-28', aceitos: 1 });
      expect(db.leadsGravados).toHaveLength(1);
      expect(db.leadsGravados[0].patch).toMatchObject({ nextFollowUpType: 'Mensagem', nextFollowUpOwnerId: null });
      expect(db.leadsGravados[0].patch.nextFollowUpNote).toContain('Liberar o passe livre (Passe livre 7 dias, 7 dias)');
    });

    it('o QUERO além do limite ainda vira tarefa, dizendo que os passes acabaram', async () => {
      const db = await naOferta();
      await db.gravarEstado('acad', { passesReguas: { semana: '2026-12-28', aceitos: 10 } });
      Object.assign(db.leadsMap.get('bruna'), { awaitingReplySince: em('2026-12-28T11:00:00'), awaitingReplyPreview: 'quero' });
      await rodar(db, em('2026-12-28T11:05:00'));
      expect(db.estadoAcademia.passesReguas.aceitos).toBe(11);
      expect(db.leadsGravados[0].patch.nextFollowUpNote).toContain('os passes da semana já acabaram');
    });

    it('oferece o freepass escolhido em "Preços e passes", no lugar do padrão', async () => {
      const tipos = [...TIPOS, { id: 't15', name: 'Passe livre 15 dias', modalidadeId: 'm1', kind: 'dias', quantity: 15, padrao: false, ativo: true }];
      const db = await naOferta({ tipos, passes: { m1: 't15' } });
      expect(db.estados.get('bruna').passe).toMatchObject({ tipoId: 't15', tamanho: '15 dias' });
      const oferta = [...db.fila.values()].find((i) => i.id.includes('f4'));
      expect(oferta.texto).toContain('passes livres de 15 dias');
    });

    it('semana sem passe: a oferta pula e aparece na aba Enviadas com o motivo', async () => {
      const db = await naOferta({ estadoInicial: { passesReguas: { semana: '2026-12-28', aceitos: 10 } } });
      expect(db.estados.get('bruna').feitas.f4).toBe('pulou');
      const item = [...db.fila.values()].find((i) => i.id.includes('f4'));
      expect(item).toMatchObject({ status: 'pulada', motivo: 'sem_passe', detalhe: 'Os passes da semana acabaram.', texto: null });
      expect(agendados(db)).toHaveLength(2);
    });

    it('semana sem passe com "esperar": a régua para na oferta e manda na segunda seguinte', async () => {
      const db = await naOferta({ passeEsgotado: 'esperar', estadoInicial: { passesReguas: { semana: '2026-12-28', aceitos: 10 } } });
      expect(db.estados.get('bruna')).toMatchObject({ segurouPasse: true });
      expect(db.estados.get('bruna').feitas.f4).toBeUndefined();
      await rodar(db, em('2027-01-04T10:05:00'));
      expect(db.estados.get('bruna').feitas).toMatchObject({ f4: 'enviada' });
      expect(db.estados.get('bruna').feitas.f5).toBeUndefined();
    });

    it('quem já teve passe na modalidade não recebe a oferta', async () => {
      const db = await naOferta({ freepasses: [{ id: 'fp0', leadId: 'bruna', modalidadeId: 'm1', status: 'encerrado' }] });
      const item = [...db.fila.values()].find((i) => i.id.includes('f4'));
      expect(item).toMatchObject({ status: 'pulada', detalhe: 'O lead já teve passe livre nessa modalidade.' });
    });
  });

  it('o Visitante: a Veio espera o passe acabar, liga na véspera e depois manda a primeira mensagem', async () => {
    const vini = {
      ...bruna(), id: 'vini', appointmentOutcome: 'attended', freepassId: 'fp1', freepassStatus: 'correndo', freepassKind: 'dias',
      freepassEndsAt: em('2026-12-25T00:00:00'), freepassContractAtStart: null,
    };
    const db = banco({ reguas: [{ ...reguaDoModelo('veio'), ligada: true }], leads: [vini] });
    await rodar(db, em('2026-12-21T10:05:00'));
    expect(db.estados.get('vini')).toMatchObject({ rodada: 'veio-p-fp1', status: 'ativa' });
    expect(agendados(db)).toHaveLength(0);
    await rodar(db, em('2026-12-24T09:05:00'));
    expect(db.leadsGravados[0].patch).toMatchObject({ nextFollowUpType: 'Ligação', nextFollowUpNote: 'O passe livre termina amanhã. Ligar para fechar a matrícula.' });
    await rodar(db, em('2026-12-26T08:05:00'));
    expect([...db.fila.values()][0].texto).toContain('Seu passe livre na STRONIX terminou');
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

  it('com o WhatsApp escolhido em "Preços e passes", a régua sai só por ele (o Pré-vendas)', async () => {
    const ID = '0f8e2c1a-1b2c-4d5e-8f90-123456789abc';
    const db = banco({ zapCanal: { zapCanalId: ID, zapCanalNome: 'Pré-vendas' } });
    await rodar(db, em('2026-12-21T09:05:00'));
    expect(agendados(db)).toHaveLength(1);
    expect(agendados(db)[0].corpo.canalId).toBe(ID);
  });

  it('o número das automações dos alunos (Ajustes) não vale para as réguas', async () => {
    const db = banco();
    db.ajustes = async () => ({ ...AJUSTES, zapCanalId: '11111111-2222-4333-8444-555555555555', zapCanalNome: 'Pós-vendas' });
    await rodar(db, em('2026-12-21T09:05:00'));
    expect('canalId' in agendados(db)[0].corpo).toBe(false);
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

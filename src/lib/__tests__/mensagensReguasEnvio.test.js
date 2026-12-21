// O envio das réguas dos leads (src/lib/mensagens/reguasEnvio.js): quem entra
// em cada régua, qual etapa sai em cada rodada, quando a régua espera e quando
// para, e o texto com os horários da Grade e o preço.
import { describe, expect, it } from 'vitest';
import {
  PAUSA_DA_EQUIPE_MS, chaveDaFila, compromissoPendente, entradaDoCadastro, entradaPorDesfecho, escolherHorarios,
  funilPermitido, momentoDaEtapa, passoDaRegua, terminouCom, textoDaEtapa, valoresDoLead,
} from '../mensagens/reguasEnvio.js';
import { reguaDoModelo } from '../mensagens/reguas.js';

const AJUSTES = { horaInicio: '08:00', horaFim: '20:00', dias: [1, 2, 3, 4, 5, 6] };
const em = (iso) => new Date(`${iso}-03:00`);
const HORA = 60 * 60 * 1000;
const ligada = (id) => ({ ...reguaDoModelo(id), ligada: true });
const FUNIS = [{ id: 'comercial', isDefault: true }, { id: 'renov', systemKind: 'renewal' }, { id: 'indic', systemKind: 'referral' }];

// A Bruna faltou à aula de segunda às 07:00; a equipe marcou às 08:10.
const aula = em('2026-12-21T07:00:00');
const bruna = {
  id: 'bruna', name: 'Bruna Costa', whatsapp: '51988887777', status: 'Agendado', lifecycleBucket: 'ativo',
  modalidade: 'Funcional', consultantName: 'Ana Souza', appointmentType: 'aula_experimental',
  appointmentScheduledFor: aula, appointmentOutcome: 'no_show', appointmentOutcomeAt: em('2026-12-21T08:10:00'),
  lastInteractionAt: em('2026-12-21T08:10:00'),
};
const ctx = (agora) => ({ agora, saidas: {}, funis: FUNIS });

describe('quem entra', () => {
  it('Faltou entra pelo "Não compareceu", com a base no horário da aula', () => {
    const e = entradaPorDesfecho(ligada('faltou'), bruna, ctx(em('2026-12-21T09:00:00')));
    expect(e).toMatchObject({ reguaId: 'faltou', status: 'ativa', base: aula.getTime(), aulaEm: aula.getTime(), tipoAula: 'aula_experimental', feitas: {} });
    expect(entradaPorDesfecho(ligada('veio'), bruna, ctx(em('2026-12-21T09:00:00')))).toBeNull();
  });

  it('a mesma aula não entra duas vezes; a visita só entra com a visita marcada na régua', () => {
    const agora = em('2026-12-21T09:00:00');
    const e = entradaPorDesfecho(ligada('faltou'), bruna, ctx(agora));
    expect(entradaPorDesfecho(ligada('faltou'), bruna, ctx(agora), e)).toBeNull();
    const visita = { ...bruna, appointmentOutcome: 'attended', appointmentType: 'visita' };
    expect(entradaPorDesfecho(ligada('veio'), visita, ctx(agora))).toBeNull();
    expect(entradaPorDesfecho({ ...ligada('veio'), entrada: { aula: true, visita: true, funis: [] } }, visita, ctx(agora))).not.toBeNull();
  });

  it('cliente, Perda, SAIR, teste, sem WhatsApp e funil de clientes ficam de fora', () => {
    const agora = em('2026-12-21T09:00:00');
    const r = ligada('faltou');
    expect(entradaPorDesfecho(r, { ...bruna, lifecycleStage: 'cliente' }, ctx(agora))).toBeNull();
    expect(entradaPorDesfecho(r, { ...bruna, status: 'Perda' }, ctx(agora))).toBeNull();
    expect(entradaPorDesfecho(r, bruna, { ...ctx(agora), saidas: { bruna: { zap: '2026-12-01' } } })).toBeNull();
    expect(entradaPorDesfecho(r, { ...bruna, teste: true }, ctx(agora))).toBeNull();
    expect(entradaPorDesfecho(r, { ...bruna, whatsapp: '' }, ctx(agora))).toBeNull();
    expect(entradaPorDesfecho(r, { ...bruna, funnelId: 'renov' }, ctx(agora))).toBeNull();
  });

  it('sem funil escolhido valem os de leads (o lead sem funil é do padrão); com funil, só ele', () => {
    const r = ligada('cadastro');
    expect(funilPermitido(r, { funnelId: 'indic' }, FUNIS)).toBe(true);
    expect(funilPermitido(r, {}, FUNIS)).toBe(true);
    expect(funilPermitido(r, { funnelId: 'renov' }, FUNIS)).toBe(false);
    const soComercial = { ...r, entrada: { ...r.entrada, funis: ['comercial'] } };
    expect(funilPermitido(soComercial, {}, FUNIS)).toBe(true);
    expect(funilPermitido(soComercial, { funnelId: 'indic' }, FUNIS)).toBe(false);
  });

  describe('Cadastrou e não agendou', () => {
    const agora = em('2026-12-21T15:00:00');
    const lead = { id: 'caio', name: 'Caio', whatsapp: '51977776666', status: 'Novo', modalidade: 'Funcional' };
    const msg = em('2026-12-21T10:30:00').getTime();

    it('entra com a mensagem da equipe sem resposta; a base é essa mensagem', () => {
      const r = entradaDoCadastro(ligada('cadastro'), lead, { ...ctx(agora), linhas: [msg] });
      expect(r.novo).toMatchObject({ reguaId: 'cadastro', base: msg, status: 'ativa' });
    });

    it('não entra com o lead esperando a equipe, com aula marcada, depois de vir à aula ou em outra régua', () => {
      const r = ligada('cadastro');
      const c = { ...ctx(agora), linhas: [msg] };
      expect(entradaDoCadastro(r, { ...lead, awaitingReplySince: em('2026-12-21T11:00:00') }, c)).toBeNull();
      expect(entradaDoCadastro(r, { ...lead, appointmentScheduledFor: em('2026-12-23T07:00:00') }, c)).toBeNull();
      expect(entradaDoCadastro(r, { ...lead, appointmentOutcome: 'attended', appointmentScheduledFor: em('2026-12-10T07:00:00') }, c)).toBeNull();
      expect(entradaDoCadastro(r, lead, c, { status: 'ativa', reguaId: 'faltou', base: 1 })).toBeNull();
    });

    it('mensagem nova sem resposta faz a base andar; resposta da equipe a uma mensagem do lead começa de novo', () => {
      const r = ligada('cadastro');
      const estado = { status: 'ativa', reguaId: 'cadastro', base: msg, rodada: 'x', feitas: { c1: 'enviada' } };
      const depois = em('2026-12-22T09:00:00').getTime();
      const anda = entradaDoCadastro(r, lead, { ...ctx(em('2026-12-22T10:00:00')), linhas: [depois] }, estado);
      expect(anda).toEqual({ base: depois });
      const deNovo = entradaDoCadastro(r, { ...lead, zapSignalAt: new Date(depois) }, ctx(em('2026-12-22T10:00:00')), estado);
      expect(deNovo.novo).toMatchObject({ base: depois, feitas: {} });
      // A régua que terminou só volta com mensagem nova.
      expect(entradaDoCadastro(r, lead, { ...ctx(agora), linhas: [msg] }, { status: 'terminou', base: msg })).toBeNull();
    });
  });

  it('compromisso pendente: marcado, sem desfecho, a partir de ontem', () => {
    const agora = em('2026-12-21T12:00:00').getTime();
    expect(compromissoPendente({ appointmentScheduledFor: em('2026-12-22T07:00:00') }, agora)).toBe(true);
    expect(compromissoPendente({ appointmentScheduledFor: em('2026-12-20T18:00:00') }, agora)).toBe(true);
    expect(compromissoPendente({ appointmentScheduledFor: em('2026-12-18T18:00:00') }, agora)).toBe(false);
    expect(compromissoPendente({ appointmentScheduledFor: em('2026-12-22T07:00:00'), appointmentOutcome: 'no_show' }, agora)).toBe(false);
  });
});

describe('a etapa de cada rodada', () => {
  const regua = ligada('faltou');
  const entrada = (agora) => entradaPorDesfecho(regua, bruna, ctx(agora));
  const passo = (estado, agora, extra = {}) => passoDaRegua({ estado, regua, lead: bruna, agora, ajustes: AJUSTES, ...extra });

  it('as horas contam da aula e só saem na janela do mesmo dia; os dias, no horário da etapa', () => {
    const base = aula.getTime();
    expect(momentoDaEtapa(regua.etapas[0], base, AJUSTES)).toEqual({ de: base + 2 * HORA, ate: em('2026-12-21T20:00:00').getTime() });
    expect(momentoDaEtapa(regua.etapas[1], base, AJUSTES)).toEqual({ de: em('2026-12-23T10:00:00').getTime(), ate: null });
    expect(momentoDaEtapa(regua.etapas[2], base, AJUSTES).de).toBe(em('2026-12-25T00:00:00').getTime());
  });

  it('2 horas depois da aula sai a primeira mensagem; antes, nada', () => {
    const e = entrada(em('2026-12-21T08:30:00'));
    expect(passo(e, em('2026-12-21T08:30:00')).etapa).toBeNull();
    expect(passo(e, em('2026-12-21T09:05:00')).etapa.id).toBe('f1');
  });

  it('só uma mensagem por dia; no dia seguinte, a próxima que chegou', () => {
    const e = { ...entrada(em('2026-12-21T09:00:00')), feitas: { f1: 'enviada' }, ultimaMsgDia: '2026-12-21' };
    expect(passo(e, em('2026-12-21T19:00:00')).etapa).toBeNull();
    expect(passo(e, em('2026-12-23T10:10:00')).etapa.id).toBe('f2');
  });

  it('a etapa que ficou para trás não sai atrasada: sai só a mais nova', () => {
    // O desfecho foi marcado 3 dias depois: a mensagem das horas e a do dia 2 passaram.
    const lead = { ...bruna, appointmentOutcomeAt: em('2026-12-24T09:00:00'), lastInteractionAt: em('2026-12-24T09:00:00') };
    const e = entradaPorDesfecho(regua, lead, ctx(em('2026-12-24T09:30:00')));
    const p = passoDaRegua({ estado: e, regua, lead, agora: em('2026-12-24T09:30:00'), ajustes: AJUSTES });
    expect(p.etapa.id).toBe('f2');
    expect(p.marcar).toEqual({ f1: 'atrasou' });
  });

  it('a mensagem das horas que caiu depois da janela não sai no dia seguinte', () => {
    const tarde = { ...bruna, appointmentScheduledFor: em('2026-12-21T19:00:00'), appointmentOutcomeAt: em('2026-12-21T19:30:00'), lastInteractionAt: em('2026-12-21T19:30:00') };
    const e = entradaPorDesfecho(regua, tarde, ctx(em('2026-12-21T19:40:00')));
    const p = passoDaRegua({ estado: e, regua, lead: tarde, agora: em('2026-12-22T08:10:00'), ajustes: AJUSTES });
    expect(p.etapa).toBeNull();
    expect(p.marcar).toEqual({ f1: 'atrasou' });
  });

  it('a ligação e o passe ficam para as próximas partes; no fim, a régua termina', () => {
    const e = { ...entrada(em('2026-12-21T09:00:00')), feitas: { f1: 'enviada', f2: 'enviada' } };
    const p = passo(e, em('2026-12-27T11:00:00'));
    expect(p.marcar).toEqual({ f3: 'adiada', f4: 'adiada' });
    expect(p.etapa).toBeNull();
    const fim = passo({ ...e, feitas: { f1: 'enviada', f2: 'enviada', f3: 'adiada', f4: 'adiada' } }, em('2026-12-31T10:30:00'));
    expect(fim.etapa.id).toBe('f5');
    expect(terminouCom(e, regua, { f3: 'adiada', f4: 'adiada', f5: 'enviada' })).toBe(true);
  });

  it('para quando o lead responde, remarca, matricula, vai para Perda, pede SAIR ou a régua desliga', () => {
    const agora = em('2026-12-22T10:00:00');
    const e = entrada(em('2026-12-21T09:00:00'));
    const motivo = (extra) => passo(e, agora, extra).patch.motivo;
    expect(motivo({ lead: { ...bruna, awaitingReplySince: em('2026-12-21T12:00:00') } })).toBe('respondeu');
    expect(motivo({ lead: { ...bruna, appointmentScheduledFor: em('2026-12-23T07:00:00'), appointmentOutcome: null } })).toBe('marcou');
    expect(motivo({ lead: { ...bruna, lifecycleStage: 'cliente' } })).toBe('matriculou');
    expect(motivo({ lead: { ...bruna, status: 'Perda' } })).toBe('perda');
    expect(motivo({ saidas: { bruna: { zap: '2026-12-22' } } })).toBe('saiu');
    expect(motivo({ regua: { ...regua, ligada: false } })).toBe('desligada');
    expect(motivo({ lead: null })).toBe('sumiu');
    expect(passo(e, agora, { lead: { ...bruna, awaitingReplySince: em('2026-12-21T12:00:00') } }).patch.status).toBe('parou');
  });

  it('o lead que já esperava a equipe antes da régua: a régua espera; a equipe respondeu, pausa de 2 dias', () => {
    const esperando = { ...bruna, awaitingReplySince: em('2026-12-20T21:00:00') };
    const e = entradaPorDesfecho(regua, esperando, ctx(em('2026-12-21T09:00:00')));
    const p1 = passoDaRegua({ estado: e, regua, lead: esperando, agora: em('2026-12-21T09:05:00'), ajustes: AJUSTES });
    expect(p1).toMatchObject({ etapa: null, patch: { esperava: true } });
    const respondida = { ...bruna, zapSignalAt: em('2026-12-21T09:30:00') };
    const p2 = passoDaRegua({ estado: { ...e, esperava: true }, regua, lead: respondida, agora: em('2026-12-21T10:00:00'), ajustes: AJUSTES });
    expect(p2).toMatchObject({ etapa: null, patch: { esperava: false, zapVisto: em('2026-12-21T09:30:00').getTime(), ultimoToque: em('2026-12-21T09:30:00').getTime() } });
    // Sem esperar antes, a resposta da equipe quer dizer que o lead escreveu.
    expect(passoDaRegua({ estado: e, regua, lead: respondida, agora: em('2026-12-21T10:00:00'), ajustes: AJUSTES }).patch.motivo).toBe('respondeu');
  });

  it('a equipe falou com o lead (anotação, ligação ou mensagem): espera 2 dias; o próprio desfecho não conta', () => {
    const e = entrada(em('2026-12-21T09:00:00'));
    const falou = em('2026-12-22T11:00:00').getTime();
    const lead = { ...bruna, lastInteractionAt: new Date(falou) };
    const p = passoDaRegua({ estado: e, regua, lead, agora: em('2026-12-23T10:30:00'), ajustes: AJUSTES });
    expect(p).toMatchObject({ etapa: null, patch: { ultimoToque: falou } });
    const depois = passoDaRegua({ estado: { ...e, ultimoToque: falou }, regua, lead, agora: new Date(falou + PAUSA_DA_EQUIPE_MS + HORA), ajustes: AJUSTES });
    expect(depois.etapa.id).toBe('f2');
    const linha = passoDaRegua({ estado: e, regua, lead: bruna, agora: em('2026-12-23T10:30:00'), ajustes: AJUSTES, linhasDaEquipe: [em('2026-12-23T09:00:00').getTime()] });
    expect(linha.etapa).toBeNull();
    expect(passo(e, em('2026-12-21T09:05:00')).etapa.id).toBe('f1');
    const semPausa = { ...regua, paradas: { ...regua.paradas, pausaEquipe: false } };
    expect(passoDaRegua({ estado: e, regua: semPausa, lead, agora: em('2026-12-23T10:30:00'), ajustes: AJUSTES }).etapa.id).toBe('f2');
  });
});

describe('o texto', () => {
  const aulaDaPonte = [{
    modality: 'Funcional',
    days: [
      { date: '2026-12-21', label: 'Hoje', times: [{ time: '10:00', livres: 2 }, { time: '18:00', livres: 1 }] },
      { date: '2026-12-22', label: 'Amanhã', times: [{ time: '07:00', livres: 0 }, { time: '18:30', livres: 3 }] },
      { date: '2026-12-24', label: 'Quinta', times: [{ time: '07:00', livres: 4 }] },
    ],
  }];

  it('dois horários livres em dias diferentes, a partir de 2 horas depois', () => {
    expect(escolherHorarios(aulaDaPonte, 'funcional', em('2026-12-21T09:00:00'))).toEqual(['hoje às 18:00', 'amanhã às 18:30']);
    expect(escolherHorarios(aulaDaPonte, 'Funcional', em('2026-12-21T17:00:00'))).toEqual(['amanhã às 18:30', 'quinta às 07:00']);
    expect(escolherHorarios(aulaDaPonte, 'Pilates', em('2026-12-21T09:00:00'))).toEqual([]);
  });

  it('preenche com o lead, o preço da modalidade e os horários; o que falta segura a mensagem', () => {
    const valores = valoresDoLead({
      lead: bruna, config: { precos: { m1: 10900 } }, modalidades: [{ id: 'm1', name: 'Funcional' }],
      aula: aulaDaPonte, academia: 'STRONIX', agora: em('2026-12-21T09:00:00'),
    });
    expect(valores).toMatchObject({ primeiro_nome: 'Bruna', consultor: 'Ana', preco_a_partir: 'R$ 109 por mês', horario_1: 'hoje às 18:00' });
    const ok = textoDaEtapa(ligada('faltou').etapas[0], valores);
    expect(ok.faltam).toEqual([]);
    expect(ok.texto).toContain('Tenho hoje às 18:00 ou amanhã às 18:30');
    const semGrade = textoDaEtapa(ligada('faltou').etapas[0], { ...valores, horario_1: '', horario_2: '' });
    expect(semGrade.faltam).toEqual(['horario_1', 'horario_2']);
  });

  it('a chave da fila leva régua, lead, rodada e etapa', () => {
    expect(chaveDaFila({ reguaId: 'faltou', rodada: 'faltou-abc' }, 'bruna', 'f1')).toBe('regua:faltou:bruna:faltou-abc:f1');
  });
});

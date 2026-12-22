// O envio das réguas dos leads (src/lib/mensagens/reguasEnvio.js): quem entra
// em cada régua, qual etapa sai em cada rodada, quando a régua espera e quando
// para, e o texto com os horários da Grade e o preço.
import { describe, expect, it } from 'vitest';
import {
  NOTA_DA_VESPERA, PAUSA_DA_EQUIPE_MS, TEXTO_FIM_DO_PASSE, chaveDaFila, compromissoPendente, ehQuero, entradaDoCadastro,
  entradaPorDesfecho, escolherHorarios, funilPermitido, momentoDaEtapa, motivoSemPasse, passeDoLead, passePendente,
  notaDaLigacao, passesDaSemana, passoDaRegua, semanaDe, tarefaNoLead, terminouCom, textoDaEtapa, valoresDoLead,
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

  // O desfecho pode ser marcado dias depois (Johnny, 22/12/2026).
  it('o desfecho marcado até uma semana depois da aula entra; depois disso, não', () => {
    const marcado = (iso) => ({ ...bruna, appointmentOutcomeAt: em(iso) });
    expect(entradaPorDesfecho(ligada('faltou'), marcado('2026-12-28T07:00:00'), ctx(em('2026-12-28T09:00:00')))).toMatchObject({ base: aula.getTime() });
    expect(entradaPorDesfecho(ligada('faltou'), marcado('2026-12-28T07:01:00'), ctx(em('2026-12-28T09:00:00')))).toBeNull();
    expect(entradaPorDesfecho(ligada('veio'), { ...marcado('2026-12-30T09:00:00'), appointmentOutcome: 'attended' }, ctx(em('2026-12-30T09:30:00')))).toBeNull();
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

  it('a ligação chega no dia dela: vira `ligacao`, sem mensagem junto', () => {
    const e = { ...entrada(em('2026-12-21T09:00:00')), feitas: { f1: 'enviada', f2: 'enviada' } };
    const p = passo(e, em('2026-12-25T08:30:00'));
    expect(p.ligacao.id).toBe('f3');
    expect(p.marcar).toEqual({ f3: 'ligacao' });
    expect(p.etapa).toBeNull();
    expect(p.patch.status).toBeUndefined();
    expect(notaDaLigacao(regua, p.ligacao)).toBe('Régua Faltou à aula experimental: Faltou à aula. Ligar para remarcar.');
    // Ainda antes do dia dela, nada.
    expect(passo(e, em('2026-12-24T19:00:00')).ligacao).toBeUndefined();
  });

  it('a ligação que ficou para trás (uma etapa de outro dia já chegou) não liga atrasado', () => {
    const e = { ...entrada(em('2026-12-21T09:00:00')), feitas: { f1: 'enviada', f2: 'enviada' } };
    const p = passo(e, em('2026-12-27T11:00:00'), { passe: { motivo: null, esperar: false } });
    expect(p.ligacao).toBeUndefined();
    expect(p.marcar).toEqual({ f3: 'atrasou' });
    expect(p.etapa.id).toBe('f4');
  });

  it('uma mensagem no mesmo dia não atrasa a ligação', () => {
    const r = { ...regua, etapas: regua.etapas.map((x) => (x.id === 'f3' ? { ...x, quando: { unidade: 'dias', n: 2, hora: null } } : x)) };
    const e = { ...entradaPorDesfecho(r, bruna, ctx(em('2026-12-21T09:00:00'))), feitas: { f1: 'enviada' } };
    const p = passoDaRegua({ estado: e, regua: r, lead: bruna, agora: em('2026-12-23T10:30:00'), ajustes: AJUSTES });
    expect(p.ligacao.id).toBe('f3');
    expect(p.etapa.id).toBe('f2');
  });

  it('a oferta de passe sai quando o lead pode receber, senão pula; no fim, a régua termina', () => {
    const e = { ...entrada(em('2026-12-21T09:00:00')), feitas: { f1: 'enviada', f2: 'enviada', f3: 'ligacao' } };
    const p = passo(e, em('2026-12-27T11:00:00'), { passe: { motivo: null, esperar: false } });
    expect(p.marcar).toEqual({});
    expect(p.etapa.id).toBe('f4');
    const semPasse = passo(e, em('2026-12-27T11:00:00'));
    expect(semPasse.marcar).toEqual({ f4: 'pulou' });
    expect(semPasse).toMatchObject({ etapa: null, patch: { passeMotivo: 'sem_tipo' } });
    const fim = passo({ ...e, feitas: { f1: 'enviada', f2: 'enviada', f3: 'adiada', f4: 'pulou' } }, em('2026-12-31T10:30:00'));
    expect(fim.etapa.id).toBe('f5');
    expect(terminouCom(e, regua, { f3: 'adiada', f4: 'pulou', f5: 'enviada' })).toBe(true);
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

describe('a oferta de passe livre', () => {
  const regua = ligada('faltou');
  const base = { ...entradaPorDesfecho(regua, bruna, ctx(em('2026-12-21T09:00:00'))), feitas: { f1: 'enviada', f2: 'enviada', f3: 'adiada' } };
  const passo = (estado, agora, extra = {}) => passoDaRegua({ estado, regua, lead: bruna, agora, ajustes: AJUSTES, ...extra });
  const TIPO = { id: 't1', name: 'Passe livre 7 dias', modalidadeId: 'm1', kind: 'dias', quantity: 7, padrao: true, ativo: true };

  it('quem pode receber: modalidade com freepass padrão, sem passe correndo, sem passe na modalidade, semana com passe', () => {
    const agoraMs = em('2026-12-27T10:00:00').getTime();
    const ok = { lead: bruna, tipo: TIPO, freepasses: [], agoraMs, aceitos: 3, limite: 10 };
    expect(motivoSemPasse(ok)).toBeNull();
    expect(motivoSemPasse({ ...ok, tipo: null })).toBe('sem_tipo');
    const visitante = { ...bruna, freepassId: 'fp1', freepassStatus: 'correndo', freepassKind: 'dias', freepassEndsAt: em('2026-12-30T00:00:00') };
    expect(motivoSemPasse({ ...ok, lead: visitante })).toBe('correndo');
    expect(motivoSemPasse({ ...ok, freepasses: [{ modalidadeId: 'm2' }] })).toBeNull();
    expect(motivoSemPasse({ ...ok, freepasses: [{ modalidadeId: 'm1', status: 'encerrado' }] })).toBe('ja_teve');
    expect(motivoSemPasse({ ...ok, aceitos: 10 })).toBe('esgotou');
  });

  it('a semana vai de segunda a domingo; o contador de outra semana vale zero', () => {
    expect(semanaDe('2026-12-27')).toBe('2026-12-21');
    expect(semanaDe('2026-12-28')).toBe('2026-12-28');
    expect(semanaDe('2027-01-03')).toBe('2026-12-28');
    expect(passesDaSemana({ semana: '2026-12-21', aceitos: 7 }, '2026-12-26')).toBe(7);
    expect(passesDaSemana({ semana: '2026-12-21', aceitos: 7 }, '2026-12-28')).toBe(0);
    expect(passesDaSemana(null, '2026-12-28')).toBe(0);
  });

  it('a rodada só lê o freepass com a oferta na hora e ainda não feita', () => {
    expect(passePendente(base, regua, em('2026-12-26T10:00:00').getTime(), AJUSTES)).toBeNull();
    expect(passePendente(base, regua, em('2026-12-27T10:00:00').getTime(), AJUSTES).id).toBe('f4');
    expect(passePendente({ ...base, feitas: { ...base.feitas, f4: 'enviada' } }, regua, em('2026-12-27T10:00:00').getTime(), AJUSTES)).toBeNull();
  });

  it('semana sem passe: pula a oferta, ou espera a semana seguinte e aí a oferta sai antes da despedida', () => {
    const pulou = passo(base, em('2026-12-27T10:30:00'), { passe: { motivo: 'esgotou', esperar: false } });
    expect(pulou).toMatchObject({ etapa: null, marcar: { f4: 'pulou' }, patch: { passeMotivo: 'esgotou' } });
    const segura = passo(base, em('2026-12-27T10:30:00'), { passe: { motivo: 'esgotou', esperar: true } });
    expect(segura).toEqual({ patch: { segurouPasse: true }, etapa: null, marcar: {} });
    // Na quinta da semana seguinte a despedida também chegou: sai a oferta, e a despedida fica.
    const volta = passo({ ...base, segurouPasse: true }, em('2026-12-31T10:30:00'), { passe: { motivo: null, esperar: true } });
    expect(volta.etapa.id).toBe('f4');
    expect(volta.marcar).toEqual({});
    expect(volta.patch.segurouPasse).toBe(false);
  });

  it('QUERO dentro do prazo para a régua com o sim; "não quero" e a resposta depois do prazo são resposta comum', () => {
    const oferta = { ...base, feitas: { ...base.feitas, f4: 'enviada' }, passe: { oferecidoEm: em('2026-12-28T10:05:00').getTime(), ate: '2026-12-31' } };
    const responde = (texto, quando) => passo(oferta, em('2026-12-29T09:00:00'), {
      lead: { ...bruna, awaitingReplySince: em(quando), awaitingReplyPreview: texto },
    });
    expect(responde('Quero!!', '2026-12-28T12:00:00')).toMatchObject({ quis: true, patch: { status: 'parou', motivo: 'quis_passe' } });
    expect(responde('não quero, obrigada', '2026-12-28T12:00:00')).toMatchObject({ patch: { motivo: 'respondeu' } });
    expect(responde('quero', '2027-01-01T08:00:00').quis).toBeUndefined();
    // Sem oferta enviada, QUERO é só resposta.
    expect(passo(base, em('2026-12-29T09:00:00'), { lead: { ...bruna, awaitingReplySince: em('2026-12-28T12:00:00'), awaitingReplyPreview: 'quero' } }).quis).toBeUndefined();
  });

  it('a régua não termina com a oferta valendo', () => {
    const todas = { ...base, feitas: { f1: 'enviada', f2: 'enviada', f3: 'adiada', f4: 'enviada', f5: 'enviada' }, passe: { oferecidoEm: 1, ate: '2027-01-02' } };
    expect(passo(todas, em('2027-01-02T10:00:00')).patch.status).toBeUndefined();
    expect(passo(todas, em('2027-01-04T10:00:00')).patch.status).toBe('terminou');
  });

  it('o sim do lead', () => {
    for (const t of ['QUERO', 'quero!', 'Queroooo', 'Sim', 'aceito sim', 'bora', 'Quero sim, obrigada']) expect(ehQuero(t), t).toBe(true);
    for (const t of ['', 'não quero', 'Nao', 'agora não', 'quanto custa?', 'ok', null]) expect(ehQuero(t), String(t)).toBe(false);
  });

  it('preenche os passes da semana, o tamanho do passe e o dia em que a oferta vence', () => {
    const v = valoresDoLead({
      lead: bruna, config: { precos: {}, passesSemana: 10 }, modalidades: [{ id: 'm1', name: 'Funcional' }], academia: 'STRONIX',
      agora: em('2026-12-28T10:05:00'), passe: { tipo: TIPO, validadeDias: 3 },
    });
    expect(v).toMatchObject({ passes_semana: '10', tamanho_passe: '7 dias', validade_oferta: 'quinta' });
    const { texto, faltam } = textoDaEtapa(regua.etapas.find((e) => e.id === 'f4'), v);
    expect(faltam).toEqual([]);
    expect(texto).toContain('liberou só 10 passes livres de 7 dias');
    expect(texto).toContain('Vale até quinta');
  });

  it('a tarefa na Meta: só sem próximo contato, ou por cima de um contato futuro', () => {
    const agora = em('2026-12-28T11:05:00');
    const t = tarefaNoLead({}, { tipo: 'Mensagem', nota: 'Liberar', agora });
    expect(t).toMatchObject({ nextFollowUp: agora, nextFollowUpType: 'Mensagem', nextFollowUpNote: 'Liberar', nextFollowUpOwnerId: null });
    expect(tarefaNoLead({ nextFollowUp: em('2027-01-05T10:00:00'), nextFollowUpType: 'Ligação' }, { tipo: 'Mensagem', nota: 'x', agora })).not.toBeNull();
    expect(tarefaNoLead({ nextFollowUp: em('2027-01-05T10:00:00'), nextFollowUpType: 'Aula experimental' }, { tipo: 'Mensagem', nota: 'x', agora })).toBeNull();
    expect(tarefaNoLead({ nextFollowUp: em('2026-12-28T09:00:00'), nextFollowUpType: 'Mensagem' }, { tipo: 'Mensagem', nota: 'x', agora })).toBeNull();
  });
});

describe('o Visitante (veio à aula com o passe livre correndo)', () => {
  const regua = ligada('veio');
  const fim = em('2026-12-27T00:00:00');
  const vini = {
    ...bruna, id: 'vini', appointmentOutcome: 'attended', freepassId: 'fp1', freepassStatus: 'correndo', freepassKind: 'dias',
    freepassEndsAt: fim, freepassContractAtStart: null,
  };
  const passo = (estado, agora, lead = vini) => passoDaRegua({ estado, regua, lead, agora, ajustes: AJUSTES });
  const entrada = entradaPorDesfecho(regua, vini, ctx(em('2026-12-21T09:00:00')));

  it('o passe que corre, pelos dias de Brasília', () => {
    expect(passeDoLead(vini, em('2026-12-27T23:00:00').getTime())).toEqual({ id: 'fp1', fimDia: '2026-12-27', kind: 'dias' });
    expect(passeDoLead(vini, em('2026-12-28T00:30:00').getTime())).toBeNull();
    expect(passeDoLead({ ...vini, status: 'Perda' }, em('2026-12-22T10:00:00').getTime())).toBeNull();
    expect(passeDoLead({ ...vini, currentContractId: 'c9' }, em('2026-12-22T10:00:00').getTime())).toBeNull();
    expect(passeDoLead({ ...vini, freepassStatus: 'encerrado' }, em('2026-12-22T10:00:00').getTime())).toBeNull();
  });

  it('entra uma vez por passe, com a base no dia seguinte ao fim', () => {
    expect(entrada).toMatchObject({ rodada: 'veio-p-fp1', base: em('2026-12-28T00:00:00').getTime(), passeDoVisitante: { freepassId: 'fp1', fimDia: '2026-12-27' } });
    const outraAula = { ...vini, appointmentScheduledFor: em('2026-12-23T07:00:00'), appointmentOutcomeAt: em('2026-12-23T08:00:00') };
    expect(entradaPorDesfecho(regua, outraAula, ctx(em('2026-12-23T09:00:00')), entrada)).toBeNull();
  });

  it('enquanto o passe corre a régua espera: aula marcada e conversa não param nada; na véspera, a ligação uma vez', () => {
    const marcado = { ...vini, appointmentScheduledFor: em('2026-12-24T07:00:00'), appointmentOutcome: null, awaitingReplySince: em('2026-12-22T09:00:00') };
    expect(passo(entrada, em('2026-12-22T10:00:00'), marcado)).toEqual({ patch: {}, etapa: null, marcar: {} });
    const vespera = passo(entrada, em('2026-12-26T09:00:00'));
    expect(vespera).toMatchObject({ tarefa: 'vespera', patch: { vesperaFeita: true }, etapa: null });
    expect(passo({ ...entrada, vesperaFeita: true }, em('2026-12-26T15:00:00')).tarefa).toBeUndefined();
    expect(NOTA_DA_VESPERA).toContain('termina amanhã');
  });

  it('depois do passe sai a primeira mensagem, falando do passe; a oferta de passe pula', () => {
    const p = passo({ ...entrada, vesperaFeita: true }, em('2026-12-28T08:05:00'));
    expect(p.etapa.id).toBe('v1');
    expect(p.etapa.texto).toBe(TEXTO_FIM_DO_PASSE);
    const oferta = passo({ ...entrada, vesperaFeita: true, feitas: { v1: 'enviada', v2: 'enviada', v3: 'adiada' } }, em('2027-01-04T10:30:00'));
    expect(oferta.marcar.v4).toBe('pulou');
    expect(oferta.patch.passeMotivo).toBe('ja_teve');
    // Depois do passe, marcar outra aula para a régua.
    const marcou = { ...vini, appointmentScheduledFor: em('2026-12-30T07:00:00'), appointmentOutcome: null };
    expect(passo({ ...entrada, vesperaFeita: true }, em('2026-12-28T10:00:00'), marcou).patch.motivo).toBe('marcou');
  });

  it('o passe encerrado antes do fim solta a régua a partir de hoje; o fim que mudou move a base', () => {
    const encerrado = passo(entrada, em('2026-12-24T10:00:00'), { ...vini, freepassStatus: 'encerrado' });
    expect(encerrado.patch.base).toBe(em('2026-12-24T00:00:00').getTime());
    const maisLongo = passo(entrada, em('2026-12-24T10:00:00'), { ...vini, freepassEndsAt: em('2026-12-29T00:00:00') });
    expect(maisLongo.patch).toMatchObject({ base: em('2026-12-30T00:00:00').getTime(), passeDoVisitante: { fimDia: '2026-12-29' } });
  });

  it('sem passe, a Veio é a de sempre; a Faltou vale dentro do passe', () => {
    expect(entradaPorDesfecho(regua, { ...vini, freepassId: null }, ctx(em('2026-12-21T09:00:00'))).rodada).not.toContain('veio-p');
    const faltou = entradaPorDesfecho(ligada('faltou'), { ...vini, appointmentOutcome: 'no_show' }, ctx(em('2026-12-21T09:00:00')));
    expect(faltou).toMatchObject({ reguaId: 'faltou', base: aula.getTime(), passeDoVisitante: null });
  });
});

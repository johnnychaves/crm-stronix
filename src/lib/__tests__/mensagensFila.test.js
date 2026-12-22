// A fila das mensagens automáticas (parte 2): quem entra na fila desta hora,
// a janela, o limite por aluno, a saída (SAIR) e o que o Stronizap devolve.
import { describe, expect, it } from 'vitest';
import {
  RODAPE_ZAP, agoraEmBrasilia, chegouAHora, fimDaJanela, idDaFila, naJanela, planejarHora, recusaDaPonte,
  recusaDoStronizap, situacaoDoStronizap, venceuODia,
} from '../mensagens/fila.js';
import { diaTexto, horaDoItem, ordenarDoDia, resumoDoDia } from '../mensagens/enviadas.js';
import { sairRouteOf } from '../sairRoute.js';
import { scrubLeadPath } from '../sentryScrub.js';

const fim = (dia) => new Date(`${dia}T00:00:00-03:00`);
const ana = { id: 'ana', name: 'Ana Souza', whatsapp: '51999990000', email: 'ana@x.com', currentPlanName: 'Clube', currentContractEndsAt: fim('2026-12-31'), currentContractStatus: 'ativo', birthMonthDay: '12-16', currentContractStartsAt: fim('2026-01-01') };
const bia = { id: 'bia', name: 'Bia Lima', whatsapp: '', email: 'bia@x.com', currentPlanName: 'Flow', currentContractEndsAt: fim('2027-06-01'), currentContractStatus: 'ativo', currentContractStartsAt: fim('2026-06-01'), birthMonthDay: '12-16' };
const titulo = (id, leadId, vencimento) => ({ id, leadId, vencimento, status: 'aberto', valorCentavos: 18990, rotulo: 'Parcela 3 de 12', contratoId: 'c1' });
const dados = { leads: [ana, bia], titulos: [titulo('t1', 'ana', '2026-12-19'), titulo('t2', 'bia', '2026-12-19')], contratos: [], academia: 'STRONIX' };
const AJUSTES = { horaInicio: '08:00', horaFim: '20:00', dias: [1, 2, 3, 4, 5, 6], maxPorAluno: 2 };
// Quarta, 16/12/2026, 10h de Brasília.
const agora = new Date('2026-12-16T10:00:00-03:00');

const parcela = {
  id: 'a1', ligada: true, nome: 'Parcela em 3 dias', gatilho: 'parcela_vencimento', tipo: 'servico',
  quando: { referencia: 'antes', dias: [3], hora: '09:00' }, publico: {}, canais: ['zap', 'email', 'app'],
  textos: { zap: 'Oi, [primeiro_nome]! Sua parcela de [valor] vence [quando].', email: 'Oi, [primeiro_nome]!', assunto: 'Parcela da [academia]', app: 'x' },
};
const aniver = {
  id: 'a2', ligada: true, nome: 'Aniversário', gatilho: 'aniversario', tipo: 'relacionamento',
  quando: { referencia: 'no_dia', dias: [0], hora: '08:30' }, publico: {}, canais: ['zap', 'email'],
  textos: { zap: 'Parabéns, [primeiro_nome]!', email: 'Parabéns!', assunto: 'Feliz aniversário' },
};

describe('relógio e janela', () => {
  it('o dia, a hora e a semana de Brasília', () => {
    expect(agoraEmBrasilia(new Date('2026-12-17T02:30:00Z'))).toEqual({ dia: '2026-12-16', hhmm: '23:30', semana: 3 });
  });
  it('sai só dentro do horário e nos dias marcados', () => {
    expect(naJanela(AJUSTES, agora)).toBe(true);
    expect(naJanela(AJUSTES, new Date('2026-12-16T07:59:00-03:00'))).toBe(false);
    expect(naJanela(AJUSTES, new Date('2026-12-16T20:00:00-03:00'))).toBe(false);
    expect(naJanela(AJUSTES, new Date('2026-12-20T10:00:00-03:00'))).toBe(false); // domingo
    expect(fimDaJanela(AJUSTES, '2026-12-16')).toBe('2026-12-16T20:00:00-03:00');
  });
  it('a de data espera a hora marcada; a do fato sai a qualquer hora', () => {
    expect(chegouAHora(parcela, '08:59')).toBe(false);
    expect(chegouAHora(parcela, '09:00')).toBe(true);
    expect(chegouAHora({ quando: { referencia: 'fato' } }, '08:00')).toBe(true);
  });
  it('o id não leva barra', () => {
    expect(idDaFila('a1:x/y', 'zap')).toBe('a1:x_y:zap');
  });
});

describe('planejarHora', () => {
  it('um item por aluno e canal, o app junto; quem não tem WhatsApp fica pulado com o motivo', () => {
    const itens = planejarHora({ automacoes: [parcela], dados, agora, ajustes: AJUSTES });
    expect(itens.map((i) => [i.leadId, i.canal, i.status, i.motivo])).toEqual([
      ['ana', 'app', 'agendada', null], ['ana', 'zap', 'agendada', null], ['ana', 'email', 'agendada', null],
      ['bia', 'app', 'agendada', null], ['bia', 'zap', 'pulada', 'sem_contato'], ['bia', 'email', 'agendada', null],
    ]);
    // O app sai sem o rodapé do SAIR: quem não quer desliga a notificação no celular.
    expect(itens[0]).toMatchObject({ id: 'a1:t1:antes:3:app', texto: 'x' });
    const zap = itens[1];
    expect(zap).toMatchObject({ id: 'a1:t1:antes:3:zap', automacaoId: 'a1', dia: '2026-12-16', tipo: 'servico', nome: 'Ana Souza' });
    expect(zap.texto).toBe('Oi, Ana! Sua parcela de R$ 189,90 vence no sábado.');
    expect(itens[2].assunto).toBe('Parcela da STRONIX');
  });

  it('fora da janela, desligada ou antes da hora: nada', () => {
    expect(planejarHora({ automacoes: [parcela], dados, agora: new Date('2026-12-16T21:00:00-03:00'), ajustes: AJUSTES })).toEqual([]);
    expect(planejarHora({ automacoes: [{ ...parcela, ligada: false }], dados, agora, ajustes: AJUSTES })).toEqual([]);
    expect(planejarHora({ automacoes: [parcela], dados, agora: new Date('2026-12-16T08:30:00-03:00'), ajustes: AJUSTES })).toEqual([]);
  });

  it('rodar de novo não repete o que já está na fila', () => {
    const primeira = planejarHora({ automacoes: [parcela], dados, agora, ajustes: AJUSTES });
    expect(planejarHora({ automacoes: [parcela], dados, agora, ajustes: AJUSTES, existentes: primeira })).toEqual([]);
  });

  it('relacionamento leva o rodapé do SAIR no WhatsApp; quem saiu fica pulado só naquele canal', () => {
    const itens = planejarHora({ automacoes: [aniver], dados, agora, ajustes: AJUSTES, saidas: { ana: { zap: '2026-12-01T10:00:00Z' } } });
    const daAna = itens.filter((i) => i.leadId === 'ana');
    expect(daAna.map((i) => [i.canal, i.status, i.motivo])).toEqual([['zap', 'pulada', 'saiu'], ['email', 'agendada', null]]);
    const zapBia = itens.find((i) => i.leadId === 'bia' && i.canal === 'zap');
    expect(zapBia.motivo).toBe('sem_contato');
    const semSaida = planejarHora({ automacoes: [aniver], dados, agora, ajustes: AJUSTES });
    expect(semSaida[0].texto).toBe(`Parabéns, Ana!\n\n${RODAPE_ZAP}`);
  });

  it('a saída não vale para mensagem de serviço', () => {
    const itens = planejarHora({ automacoes: [parcela], dados, agora, ajustes: AJUSTES, saidas: { ana: { zap: 'x', email: 'x' } } });
    expect(itens.filter((i) => i.leadId === 'ana').every((i) => i.status === 'agendada')).toBe(true);
  });

  it('limite por aluno: passou, fica a mais importante (serviço antes de relacionamento)', () => {
    const itens = planejarHora({ automacoes: [aniver, parcela], dados, agora, ajustes: { ...AJUSTES, maxPorAluno: 1 } });
    const daAna = itens.filter((i) => i.leadId === 'ana');
    expect(daAna.filter((i) => i.automacaoId === 'a1').every((i) => i.status === 'agendada')).toBe(true);
    expect(daAna.filter((i) => i.automacaoId === 'a2').map((i) => i.motivo)).toEqual(['limite_do_dia', 'limite_do_dia']);
  });

  it('o limite conta o que já saiu hoje, não o de ontem nem o pulado', () => {
    const existentes = [
      { id: 'x1', leadId: 'ana', automacaoId: 'outra', status: 'enviada', dia: '2026-12-16' },
      { id: 'x2', leadId: 'ana', automacaoId: 'ontem', status: 'enviada', dia: '2026-12-15' },
      { id: 'x3', leadId: 'ana', automacaoId: 'pulada', status: 'pulada', dia: '2026-12-16' },
    ];
    const itens = planejarHora({ automacoes: [parcela], dados, agora, ajustes: { ...AJUSTES, maxPorAluno: 1 }, existentes });
    expect(itens.filter((i) => i.leadId === 'ana').map((i) => i.motivo)).toEqual(['limite_do_dia', 'limite_do_dia', 'limite_do_dia']);
    const com2 = planejarHora({ automacoes: [parcela], dados, agora, ajustes: { ...AJUSTES, maxPorAluno: 2 }, existentes });
    expect(com2.filter((i) => i.leadId === 'ana').map((i) => i.status)).toEqual(['agendada', 'agendada', 'agendada']);
  });

  it('variável obrigatória sem valor: pula com o que faltou', () => {
    const semNome = { ...dados, leads: [{ ...ana, name: '' }] };
    const itens = planejarHora({ automacoes: [parcela], dados: semNome, agora, ajustes: AJUSTES });
    expect(itens.find((i) => i.canal === 'zap')).toMatchObject({ status: 'pulada', motivo: 'falta', detalhe: 'primeiro_nome' });
  });
});

describe('o que volta do Stronizap', () => {
  it('situação de cada texto', () => {
    expect(situacaoDoStronizap({ status: 'SAIU', saiuEm: 'T' })).toEqual({ status: 'enviada', motivo: null, enviadaEm: 'T' });
    expect(situacaoDoStronizap({ status: 'EXPIROU', erro: 'sem_canal' }).motivo).toBe('whatsapp_caiu');
    expect(situacaoDoStronizap({ status: 'FALHOU', erro: 'sem_whatsapp' }).motivo).toBe('sem_whatsapp');
    expect(situacaoDoStronizap({ status: 'FILA' })).toBeNull();
  });
  it('recusas do item e do pedido', () => {
    expect(recusaDoStronizap('repetido')).toEqual({ status: 'no_whatsapp', motivo: null });
    expect(recusaDoStronizap('limite_do_dia').motivo).toBe('limite_whatsapp');
    expect(recusaDaPonte(404, 'sem_conta').motivo).toBe('sem_stronizap');
    expect(recusaDaPonte(409, 'conta_desligada').motivo).toBe('stronizap_desligado');
    expect(recusaDaPonte(0, undefined)).toBeNull();
    expect(recusaDaPonte(502, undefined)).toBeNull();
  });
  it('o que esperava de outro dia vence', () => {
    expect(venceuODia({ status: 'agendada', dia: '2026-12-15' }, '2026-12-16')).toBe(true);
    expect(venceuODia({ status: 'no_whatsapp', dia: '2026-12-15' }, '2026-12-16')).toBe(false);
  });
});

describe('aba Enviadas e página do Sair', () => {
  it('dia em texto, ordem e números', () => {
    expect(diaTexto('2026-12-16', '2026-12-16')).toBe('Hoje, 16/12');
    expect(diaTexto('2026-12-15', '2026-12-16')).toBe('Ontem, 15/12');
    expect(diaTexto('2026-12-01', '2026-12-16')).toBe('01/12/2026');
    const itens = [
      { id: '1', status: 'enviada', enviadaEm: '2026-12-16T13:00:00Z', criadoEm: new Date('2026-12-16T12:00:00Z') },
      { id: '2', status: 'agendada', criadoEm: { toDate: () => new Date('2026-12-16T14:00:00Z') } },
      { id: '3', status: 'pulada', criadoEm: new Date('2026-12-16T11:00:00Z') },
      { id: '4', status: 'no_whatsapp', criadoEm: new Date('2026-12-16T10:00:00Z') },
    ];
    expect(horaDoItem(itens[0]).toISOString()).toBe('2026-12-16T13:00:00.000Z');
    expect(ordenarDoDia(itens).map((i) => i.id)).toEqual(['2', '1', '3', '4']);
    expect(resumoDoDia(itens)).toEqual({ enviada: 1, esperando: 2, naoSaiu: 1 });
  });
  it('o endereço do Sair e o token fora do Sentry', () => {
    expect(sairRouteOf('/sair/stronix-academia/abc.def')).toEqual({ slug: 'stronix-academia', token: 'abc.def' });
    expect(sairRouteOf('/sair/teste')).toEqual({ slug: 'teste', token: '' });
    expect(sairRouteOf('/sair')).toBeNull();
    expect(sairRouteOf('/stronix/sair')).toBeNull();
    expect(scrubLeadPath('https://gestaostronix.com.br/sair/acad/YW5h.xyz')).toBe('https://gestaostronix.com.br/sair/acad/:token');
  });
});

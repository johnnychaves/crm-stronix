// Os números e a lista da aba Leads das réguas (parte 4): quem entrou nos
// últimos 30 dias, quem respondeu, marcou e matriculou, e "Na régua agora".
import { describe, expect, it } from 'vitest';
import { reguaDoModelo } from '../mensagens/reguas.js';
import {
  historicoCom, naReguaAgora, pctDe, quandoTexto, resultadosDasReguas, resumoDaRodada, situacaoDoLead,
} from '../mensagens/reguasTela.js';

const em = (iso) => new Date(`${iso}-03:00`).getTime();
const AGORA = em('2026-12-21T09:00:00');
const AJUSTES = { horaInicio: '08:00', horaFim: '20:00', dias: [1, 2, 3, 4, 5, 6] };
const faltou = { ...reguaDoModelo('faltou'), ligada: true };
const cadastro = { ...reguaDoModelo('cadastro'), ligada: true };

describe('o histórico de quem entra em outra régua', () => {
  it('guarda a vez de antes, e a que ainda corria para com outra_regua', () => {
    const prev = { reguaId: 'cadastro', entrouEm: em('2026-12-10T10:00:00'), status: 'ativa', motivo: null, anteriores: [] };
    expect(resumoDaRodada(prev)).toEqual({ reguaId: 'cadastro', entrouEm: em('2026-12-10T10:00:00'), aulaEm: null, motivo: 'outra_regua' });
    const h = historicoCom({ ...prev, status: 'parou', motivo: 'marcou' }, AGORA);
    expect(h).toEqual([{ reguaId: 'cadastro', entrouEm: em('2026-12-10T10:00:00'), aulaEm: null, motivo: 'marcou' }]);
  });

  it('só os últimos 60 dias e no máximo 6; sem estado, nada', () => {
    expect(historicoCom(null, AGORA)).toEqual([]);
    const velho = { reguaId: 'veio', entrouEm: AGORA - 70 * 864e5, motivo: 'respondeu' };
    const muitos = Array.from({ length: 8 }, (_, i) => ({ reguaId: 'faltou', entrouEm: AGORA - (i + 1) * 864e5, motivo: 'respondeu' }));
    const prev = { reguaId: 'cadastro', entrouEm: AGORA - 864e5, status: 'terminou', anteriores: [velho, ...muitos] };
    const h = historicoCom(prev, AGORA);
    expect(h).toHaveLength(6);
    expect(h.some((r) => r === velho)).toBe(false);
  });
});

describe('os números de 30 dias', () => {
  it('entraram, responderam (QUERO incluído), marcaram e matricularam, por régua', () => {
    const estados = [
      { leadId: 'a', reguaId: 'faltou', entrouEm: em('2026-12-15T10:00:00'), aulaEm: em('2026-12-15T07:00:00'), status: 'parou', motivo: 'marcou' },
      { leadId: 'b', reguaId: 'faltou', entrouEm: em('2026-12-16T10:00:00'), aulaEm: em('2026-12-16T07:00:00'), status: 'parou', motivo: 'respondeu' },
      { leadId: 'c', reguaId: 'faltou', entrouEm: em('2026-12-17T10:00:00'), status: 'parou', motivo: 'quis_passe' },
      { leadId: 'd', reguaId: 'faltou', entrouEm: em('2026-12-18T10:00:00'), status: 'ativa' },
      // Fora dos 30 dias.
      { leadId: 'e', reguaId: 'faltou', entrouEm: em('2026-11-01T10:00:00'), status: 'terminou' },
    ];
    const leads = new Map([
      ['b', { id: 'b', appointmentScheduledFor: em('2026-12-19T18:00:00'), clienteSince: em('2026-12-20T10:00:00') }],
      ['c', { id: 'c' }],
    ]);
    const r = resultadosDasReguas({ estados, leads, agoraMs: AGORA });
    expect(r.faltou).toEqual({ entraram: 4, responderam: 2, marcaram: 2, matricularam: 1, quero: 1 });
    expect(r.veio.entraram).toBe(0);
  });

  it('a vez anterior conta: saiu do Cadastro porque marcou, depois faltou à aula', () => {
    const estados = [{
      leadId: 'a', reguaId: 'faltou', entrouEm: em('2026-12-19T10:00:00'), aulaEm: em('2026-12-19T07:00:00'), status: 'ativa',
      anteriores: [{ reguaId: 'cadastro', entrouEm: em('2026-12-12T10:00:00'), aulaEm: null, motivo: 'outra_regua' }],
    }];
    const r = resultadosDasReguas({ estados, leads: new Map([['a', { id: 'a' }]]), agoraMs: AGORA });
    expect(r.cadastro).toMatchObject({ entraram: 1, marcaram: 1 });
    expect(r.faltou).toMatchObject({ entraram: 1, marcaram: 0 });
  });

  it('pctDe arredonda e não divide por zero', () => {
    expect(pctDe(1, 3)).toBe(33);
    expect(pctDe(0, 0)).toBeNull();
  });
});

describe('quandoTexto', () => {
  it.each([
    [em('2026-12-21T10:00:00'), {}, 'Hoje, 10:00'],
    [em('2026-12-22T10:00:00'), {}, 'Amanhã, 10:00'],
    [em('2026-12-24T10:00:00'), {}, 'Qui, 10:00'],
    [em('2026-12-25T00:00:00'), { comHora: false }, 'Sex'],
    [em('2027-01-05T10:00:00'), {}, '05/01, 10:00'],
    [em('2026-12-20T10:00:00'), {}, 'Agora'],
  ])('%s', (quando, op, esperado) => {
    expect(quandoTexto(quando, AGORA, op)).toBe(esperado);
  });
});

describe('Na régua agora', () => {
  const ana = { id: 'a', name: 'Bruna Costa', consultantName: 'Ana Souza' };
  const leo = { id: 'l', name: 'Léo Martins', consultantName: 'Carlos' };
  const leads = new Map([['a', ana], ['l', leo]]);

  it('a etapa da vez, quando e o que é, a mais cedo primeiro; a ligação diz de quem é', () => {
    const estados = [
      { leadId: 'a', reguaId: 'faltou', status: 'ativa', base: em('2026-12-17T07:00:00'), feitas: { f1: 'enviada', f2: 'enviada' } },
      { leadId: 'l', reguaId: 'cadastro', status: 'ativa', base: em('2026-12-20T15:00:00'), feitas: {} },
      { leadId: 'x', reguaId: 'faltou', status: 'ativa', base: AGORA, feitas: {} },
      { leadId: 'a', reguaId: 'faltou', status: 'parou', base: AGORA },
    ];
    const { linhas, total } = naReguaAgora({ estados, reguas: [faltou, cadastro], leads, ajustes: AJUSTES, agoraMs: AGORA });
    expect(total).toBe(2);
    expect(linhas.map((l) => l.leadId)).toEqual(['a', 'l']);
    expect(linhas[0]).toMatchObject({
      nome: 'Bruna Costa', reguaNome: 'Faltou à aula experimental', etapaN: 3, etapaTotal: 5,
      proxima: { tipo: 'tarefa', nome: 'Ligação de Ana', quando: 'Hoje' }, situacao: null,
    });
    expect(linhas[1].proxima.quando).toBe('Hoje, 10:00');
  });

  it('o que segura o lead: passe livre, esperando a equipe, pausa, passe da semana', () => {
    expect(situacaoDoLead({ passeDoVisitante: { fimDia: '2026-12-26' }, base: em('2026-12-27T00:00:00') }, AGORA)).toBe('Com passe livre até 26/12');
    expect(situacaoDoLead({ esperava: true }, AGORA)).toBe('Esperando a equipe responder');
    expect(situacaoDoLead({ ultimoToque: AGORA - 3600e3 }, AGORA)).toBe('Pausa de 2 dias: a equipe falou com o lead');
    expect(situacaoDoLead({ ultimoToque: AGORA - 3 * 864e5 }, AGORA)).toBeNull();
    expect(situacaoDoLead({ segurouPasse: true }, AGORA)).toBe('Esperando passe livre na semana');
  });
});

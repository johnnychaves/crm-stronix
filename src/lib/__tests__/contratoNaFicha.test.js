// Os textos do contrato na aba Contratos (desenho B, 24/12/2026).
import { describe, it, expect } from 'vitest';
import {
  comoTerminou, fimDoAnterior, fraseDaVigencia, modalidadesNaFicha, origemDoContrato, pagamentoDoContrato, trancamentoDoContrato,
} from '../contratoNaFicha.js';
import { contractFactsOf } from '../contractsTab.js';
import { trancamentoDisponivel } from '../contratosRegras.js';

const D = (y, m, d) => new Date(y, m - 1, d);
const HOJE = new Date(2026, 11, 24, 10, 0);
const contrato = { id: 'k1', planName: 'Start', status: 'ativo', value: 1200, durationMonths: 12, startsAt: D(2026, 7, 10), endsAt: D(2027, 7, 10), createdAt: D(2026, 7, 8) };
const facts = (c, todos = [c]) => contractFactsOf(c, todos, HOJE, 30);

describe('fraseDaVigencia', () => {
  const frase = (c, status, countdown, pct = 46) => fraseDaVigencia({ contrato: c, status, facts: facts(c), countdown, pct, now: HOJE });

  it('em uso: quanto falta e quanto já passou, com um dia no singular e o último dia', () => {
    expect(frase(contrato, 'ativo', { label: 'Restam', days: 198, note: 'vence 10/07/2027' })).toEqual({ frase: 'Faltam 198 dias', apoio: '46% do contrato já passou' });
    expect(frase(contrato, 'a_vencer', { label: 'Restam', days: 1, note: 'vence 25/12/2026' }).frase).toBe('Falta 1 dia');
    expect(frase(contrato, 'a_vencer', { label: 'Restam', days: 1, note: 'vence hoje' }).frase).toBe('Vence hoje');
  });

  it('trancado, com e sem volta marcada, e agendado', () => {
    expect(frase(contrato, 'trancado', { label: 'Volta em', days: 12, note: '05/01/2027 · trancado desde 10/12/2026' })).toEqual({ frase: 'Volta em 12 dias', apoio: '05/01/2027, trancado desde 10/12/2026' });
    expect(frase(contrato, 'trancado', { label: 'Volta hoje', days: 0, note: 'x' }).frase).toBe('Volta hoje');
    expect(frase(contrato, 'trancado', { label: 'Trancado há', days: 14, note: 'desde 10/12/2026' })).toEqual({ frase: 'Trancado há 14 dias', apoio: 'desde 10/12/2026' });
    expect(frase(contrato, 'agendado', { label: 'Começa em', days: 3, note: '' }).frase).toBe('Começa em 3 dias');
  });

  it('fechado: há quanto venceu, ou quando e por que foi cancelado ou transferido', () => {
    expect(frase({ ...contrato, endsAt: D(2026, 11, 20) }, 'vencido')).toEqual({ frase: 'Venceu há 34 dias', apoio: 'em 20/11/2026' });
    const cancelado = { ...contrato, status: 'cancelado', cancelledAt: D(2026, 12, 1), cancelReason: 'Mudança de cidade' };
    expect(frase(cancelado, 'cancelado')).toEqual({ frase: 'Cancelado', apoio: 'em 01/12/2026, mudança de cidade' });
    expect(frase({ ...cancelado, transferidoPara: { leadNome: 'Bia', dias: 40 } }, 'cancelado')).toEqual({ frase: 'Transferido', apoio: 'para Bia, em 01/12/2026, 40 dias' });
  });
});

describe('modalidadesNaFicha', () => {
  const catalogo = { modalities: [{ id: 'm1', name: 'Musculação' }, { id: 'm2', name: 'Funcional' }], planos: [{ id: 'p1', modalityIds: ['m2'] }, { id: 'p2', modalityIds: ['m2', 'm1'] }] };

  it('junta o plano com o adicional e diz as aulas por semana só com a agenda', () => {
    const c = { planId: 'p1', adicionais: [{ modalidadeId: 'm1' }], agendaRegra: { m2: { aulasSemana: 3 } } };
    expect(modalidadesNaFicha(c, { ...catalogo, comAgenda: true })).toEqual({ nomes: 'Funcional e Musculação', semana: 'Funcional, 3 vezes por semana' });
    expect(modalidadesNaFicha(c, catalogo).semana).toBeNull();
  });
  it('com uma modalidade só, o nome não se repete', () => {
    expect(modalidadesNaFicha({ planId: 'p1', agendaRegra: { m2: { aulasSemana: 1 } } }, { ...catalogo, comAgenda: true })).toEqual({ nomes: 'Funcional', semana: '1 vez por semana' });
  });
  it('contrato sem plano no catálogo não inventa modalidade', () => {
    expect(modalidadesNaFicha({ planId: null }, catalogo)).toBeNull();
    expect(modalidadesNaFicha({ planId: 'sumiu' }, {})).toBeNull();
  });
});

describe('pagamentoDoContrato', () => {
  const hoje = '2026-12-24';
  const t = (id, status, vencimento, x = {}) => ({ id, contratoId: 'k1', status, vencimento, ...x });

  it('conta as pagas e diz a próxima, sem as canceladas nem as de outro contrato', () => {
    const lista = [t('a', 'pago', '2026-11-10'), t('b', 'aberto', '2027-02-10'), t('c', 'aberto', '2027-01-10'), t('d', 'cancelado', '2026-10-10'), { ...t('e', 'aberto', '2026-12-30'), contratoId: 'k2' }];
    expect(pagamentoDoContrato(lista, 'k1', hoje)).toEqual({ texto: '1 de 3 parcelas pagas', apoio: 'próxima em 10/01/2027', alerta: false });
  });
  it('a vencida acende o alerta', () => {
    expect(pagamentoDoContrato([t('a', 'aberto', '2026-12-10'), t('b', 'aberto', '2027-01-10')], 'k1', hoje)).toEqual({ texto: '0 de 2 parcelas pagas', apoio: '1 parcela vencida', alerta: true });
  });
  it('a parcela paga em parte só conta quando o restante do restante também entrou', () => {
    const parte = [t('a', 'pago', '2026-11-10'), t('a2', 'pago', '2026-12-10', { restanteDe: 'a' }), t('a3', 'aberto', '2027-01-05', { restanteDe: 'a2' }), t('b', 'pago', '2026-12-10')];
    expect(pagamentoDoContrato(parte, 'k1', hoje).texto).toBe('1 de 2 parcelas pagas');
    expect(pagamentoDoContrato(parte.map((x) => ({ ...x, status: 'pago' })), 'k1', hoje)).toEqual({ texto: 'As 2 parcelas pagas', apoio: null, alerta: false });
  });
  it('parcela única, e sem parcela ou sem o Financeiro não aparece', () => {
    expect(pagamentoDoContrato([t('a', 'pago', '2026-07-10')], 'k1', hoje).texto).toBe('Pago');
    expect(pagamentoDoContrato([t('a', 'aberto', '2027-01-10')], 'k1', hoje)).toEqual({ texto: 'Em aberto', apoio: 'vence em 10/01/2027', alerta: false });
    expect(pagamentoDoContrato([], 'k1', hoje)).toBeNull();
    expect(pagamentoDoContrato(null, 'k1', hoje)).toBeNull();
    expect(pagamentoDoContrato([t('a', 'pago', '2026-07-10', { contratoId: null })], null, hoje)).toBeNull();
  });
});

describe('trancamentoDoContrato', () => {
  const de = (x, op) => trancamentoDoContrato(trancamentoDisponivel({ status: 'ativo', ...x }, HOJE), op);
  const regra = { trancamentoRegra: { permite: true, maxDias: 30, maxVezes: 2 } };
  const usado = { pausedDaysTotal: 20, pauseHistory: [{}] };

  it('o que resta e o que já usou', () => {
    expect(de(regra)).toEqual({ texto: 'Restam 30 dias e 2 vezes', apoio: null });
    expect(de({ ...regra, ...usado })).toEqual({ texto: 'Restam 10 dias e 1 vez', apoio: 'já usou 20 dias, 1 vez' });
    expect(de({ ...regra, pausedDaysTotal: 30, pauseHistory: [{}] }).texto).toBe('Já usou tudo');
    expect(de({}).texto).toBe('Sem limite');
    expect(de({ trancamentoRegra: { permite: false } }).texto).toBe('Não permite');
  });
  it('no contrato fechado, só o que foi usado', () => {
    expect(de({ ...regra, ...usado }, { fechado: true })).toEqual({ texto: '20 dias, 1 vez', apoio: null });
    expect(de(regra, { fechado: true }).texto).toBe('Nunca trancou');
  });
});

describe('os contratos anteriores', () => {
  it('quando acabou, em cada situação', () => {
    const cancelado = { ...contrato, status: 'cancelado', cancelledAt: D(2026, 12, 1), cancelReason: 'Financeiro' };
    expect(fimDoAnterior(facts({ ...contrato, endsAt: D(2026, 11, 20) }))).toBe('Terminou em 20/11/2026');
    expect(fimDoAnterior(facts(cancelado))).toBe('Cancelado em 01/12/2026');
    expect(fimDoAnterior(facts({ ...cancelado, transferidoPara: { leadNome: 'Bia' } }))).toBe('Transferido em 01/12/2026');
    expect(fimDoAnterior(facts({ ...cancelado, cancelledAt: D(2026, 7, 1) }))).toBe('Nunca começou');
    expect(fimDoAnterior(facts(contrato))).toBe('Em uso até 10/07/2027');
    expect(comoTerminou(facts(cancelado))).toEqual({ texto: 'Cancelado', apoio: 'Financeiro' });
    expect(comoTerminou(facts(contrato))).toBeNull();
  });
  it('a origem diz o contrato de antes, e a transferência, de quem veio', () => {
    expect(origemDoContrato({ kind: 'renovacao', ordinal: 2, previous: { planName: 'Mensal' } })).toEqual({ texto: '2ª renovação', apoio: 'veio de Mensal' });
    expect(origemDoContrato({ kind: 'primeira', previous: null })).toEqual({ texto: 'Primeira matrícula', apoio: null });
    expect(origemDoContrato({ kind: 'transferencia', de: 'Bia', dias: 40, deContratoId: 'abcdefghij' })).toEqual({ texto: 'Transferido de Bia', apoio: '40 dias, contrato ABCDEFGH' });
  });
});

import { describe, expect, it } from 'vitest';
import { situacaoNaFicha, quadroDoContrato, totaisEmCores, quadroFinanceiro, quadroDaFrequencia, quadroDoProximo, quadroDaEtapa, quadroDoContato } from '../fichaTopo.js';
import { totaisDoCliente } from '../financeiro/titulos.js';
import { CONTRACT_STATUS } from '../contracts.js';

const agora = new Date(2026, 11, 28, 10, 0);
const hojeDia = '2026-12-28';
const dia = (y, m, d) => new Date(y, m - 1, d, 12, 0);
const contrato = (extra = {}) => ({ id: 'c1', planName: 'Anual', status: 'ativo', startsAt: dia(2026, 2, 8), endsAt: dia(2027, 2, 8), durationMonths: 12, ...extra });
const lead = { id: 'l1', name: 'Ana Exemplo', currentContractId: 'c1' };
const doContrato = (extra) => quadroDoContrato({ lead, contracts: [contrato(extra)], thresholdDays: 30, now: agora, hojeDia });

describe('situação ao lado do nome', () => {
  it('diz as quatro situações do cliente, com o bloqueio na frente', () => {
    expect(situacaoNaFicha({ estado: 'cliente_ativo' })).toMatchObject({ nome: 'Ativo', assunto: 'tranquilo' });
    expect(situacaoNaFicha({ estado: 'a_vencer' }).nome).toBe('Ativo');
    expect(situacaoNaFicha({ estado: 'trancado' })).toMatchObject({ nome: 'Suspenso', assunto: 'atencao' });
    expect(situacaoNaFicha({ estado: 'inativo' })).toMatchObject({ nome: 'Inativo', assunto: 'neutro' });
    expect(situacaoNaFicha({ estado: 'cancelado' }).nome).toBe('Inativo');
    expect(situacaoNaFicha({ estado: 'cliente_ativo', bloqueio: { bloqueado: true } })).toMatchObject({ nome: 'Bloqueado', assunto: 'grave' });
  });
  it('quem foi liberado por alguns dias não aparece como bloqueado', () => {
    expect(situacaoNaFicha({ estado: 'cliente_ativo', bloqueio: { bloqueado: false, liberadoAte: '2026-12-30' } }).nome).toBe('Ativo');
  });
  it('o passe livre só muda a etiqueta de quem ainda é lead', () => {
    expect(situacaoNaFicha({ estado: 'lead', visitante: true }).nome).toBe('Visitante');
    expect(situacaoNaFicha({ estado: 'cliente_ativo', visitante: true }).nome).toBe('Ativo');
  });
});

describe('quadro do contrato', () => {
  it('conta os dias que faltam e enche o anel com o que resta', () => {
    const q = doContrato();
    expect(q).toMatchObject({ numero: 42, unidade: 'dias', nota: 'para vencer, em 08/02/2027', assunto: 'azul' });
    expect(q.desenho).toEqual({ tipo: 'anel', pct: 12 });
  });
  it('o que está para vencer muda de cor, e o de hoje diz isso', () => {
    expect(doContrato({ endsAt: dia(2027, 1, 7) }).assunto).toBe('laranja');
    expect(doContrato({ endsAt: dia(2026, 12, 28) }).numero).toBe('Vence hoje');
  });
  it('suspenso com volta marcada conta até a volta', () => {
    const q = doContrato({ status: CONTRACT_STATUS.TRANCADO, pausedAt: dia(2026, 12, 10), voltaDia: '2027-01-09', voltaTipo: 'data' });
    expect(q).toMatchObject({ numero: 12, nota: 'para voltar, em 09/01/2027', assunto: 'atencao' });
  });
  it('vencido conta desde quando, e sem contrato não inventa número', () => {
    expect(doContrato({ endsAt: dia(2026, 12, 8) })).toMatchObject({ numero: 20, assunto: 'neutro' });
    expect(quadroDoContrato({ lead: { id: 'x' }, contracts: [], now: agora, hojeDia }).numero).toBe('Sem contrato');
  });
});

const aberto = (vencimento, valorCentavos = 10000) => ({ status: 'aberto', vencimento, valorCentavos });
const pago = { status: 'pago', vencimento: '2026-12-01', valorCentavos: 10000, recebimento: { valorCentavos: 10000, multaCentavos: 200 } };

describe('financeiro em três cores', () => {
  it('o em aberto não conta o vencido, e os três fecham com a conta da aba', () => {
    const titulos = [pago, aberto('2026-12-10', 13235), aberto('2027-01-09')];
    const t = totaisEmCores(titulos, hojeDia);
    expect(t.recebido.centavos).toBe(10200);
    expect(t.aberto).toEqual({ centavos: 10000, qtd: 1 });
    expect(t.vencido).toMatchObject({ centavos: 13235, qtd: 1, desde: '2026-12-10' });
    expect(t.aberto.centavos + t.vencido.centavos).toBe(totaisDoCliente(titulos, hojeDia).aberto.centavos);
  });
  it('vermelho com o valor e há quantos dias', () => {
    const q = quadroFinanceiro({ titulos: [aberto('2026-12-10', 13235), aberto('2027-01-09')], hojeDia });
    expect(q.assunto).toBe('grave');
    expect(q.numero).toMatch(/132,35/);
    expect(q.nota).toBe('vencido há 18 dias');
  });
  it('em dia, quitado, sem parcelas, lendo e falha são coisas diferentes', () => {
    expect(quadroFinanceiro({ titulos: [pago, aberto('2027-01-09')], hojeDia })).toMatchObject({ numero: 'Em dia', nota: 'Próxima em 09/01/2027' });
    expect(quadroFinanceiro({ titulos: [pago], hojeDia }).numero).toBe('Quitado');
    expect(quadroFinanceiro({ titulos: [], hojeDia }).numero).toBe('Sem parcelas');
    expect(quadroFinanceiro({ titulos: null, hojeDia }).nota).toBe('Lendo as parcelas…');
    expect(quadroFinanceiro({ titulos: null, erro: true, hojeDia }).nota).toBe('Não deu para ler as parcelas');
  });
});

describe('quadro da frequência', () => {
  const dias = ['2026-12-27', '2026-12-25', '2026-12-23', '2026-12-20', '2026-12-18', '2026-12-16', '2026-12-13', '2026-12-11', '2026-12-09', '2026-12-06', '2026-12-04', '2026-12-02'];
  it('quem vem fica verde, com as vezes por semana', () => {
    const q = quadroDaFrequencia({ lead: { presenca: { ultimoDia: '2026-12-27', dias } }, situacao: CONTRACT_STATUS.ATIVO, hojeDia });
    expect(q).toMatchObject({ numero: 3, unidade: 'por semana', nota: 'Veio ontem, risco baixo', assunto: 'tranquilo' });
    expect(q.desenho.semanas).toHaveLength(6);
  });
  it('quem sumiu fica vermelho, com os dias', () => {
    const q = quadroDaFrequencia({ lead: { presenca: { ultimoDia: '2026-12-11', dias: ['2026-12-11'] } }, situacao: CONTRACT_STATUS.ATIVO, hojeDia });
    expect(q).toMatchObject({ numero: 17, unidade: 'dias', nota: 'sem vir, desde 11/12', assunto: 'grave' });
  });
  it('sem catraca não há cor nem risco inventado', () => {
    expect(quadroDaFrequencia({ lead: {}, situacao: CONTRACT_STATUS.ATIVO, hojeDia })).toMatchObject({ assunto: 'neutro', numero: '—' });
    expect(quadroDaFrequencia({ lead: { presenca: { ultimoDia: '2026-12-01', dias } }, situacao: CONTRACT_STATUS.ATIVO, hojeDia, parada: true })).toMatchObject({ assunto: 'neutro', numero: '—' });
    expect(quadroDaFrequencia({ lead: {}, situacao: CONTRACT_STATUS.TRANCADO, hojeDia }).numero).toBe('Em pausa');
  });
  it('quem nunca passou e está na lista de faltosos conta do começo da falta', () => {
    const q = quadroDaFrequencia({ lead: {}, situacao: CONTRACT_STATUS.ATIVO, hojeDia, faltoso: { status: 'faltando', inicioFalta: '2026-12-08', ultimaPresenca: null } });
    expect(q).toMatchObject({ numero: 20, nota: 'sem nenhuma presença', assunto: 'grave' });
  });
});

describe('próximo passo, etapa e contato', () => {
  const item = (when) => ({ title: 'Mensagem', when });
  it('mostra a hora e o dia do que está agendado', () => {
    expect(quadroDoProximo({ item: item(new Date(2026, 11, 29, 10, 0)) }, agora)).toMatchObject({ numero: '10:00', unidade: 'amanhã', assunto: 'roxo', desenho: { tipo: 'folha', dia: 29 } });
    expect(quadroDoProximo({ item: item(new Date(2026, 11, 28, 15, 0)) }, agora)).toMatchObject({ unidade: 'hoje', assunto: 'atencao' });
    expect(quadroDoProximo({ item: item(new Date(2026, 11, 20, 9, 0)), overdue: true }, agora)).toMatchObject({ unidade: '20/12', assunto: 'grave', nota: 'Mensagem, atrasado' });
    expect(quadroDoProximo({ item: null, detail: 'Defina.' }, agora)).toMatchObject({ numero: 'Sem data', nota: 'Defina.' });
  });
  it('a etapa e o silêncio do lead', () => {
    const etapa = { name: 'Contato', index: 1, total: 5, days: 3, silence: 8, silent: true };
    expect(quadroDaEtapa(etapa, 'Contato')).toMatchObject({ numero: 'Contato', nota: '3 dias nesta etapa' });
    expect(quadroDaEtapa(etapa, 'Perda').numero).toBe('Perdido');
    expect(quadroDoContato(etapa)).toMatchObject({ numero: 8, unidade: 'dias', assunto: 'atencao' });
    expect(quadroDoContato({ silence: 0 }).numero).toBe('Hoje');
    expect(quadroDoContato({ silence: null }).numero).toBe('Nenhum');
  });
});

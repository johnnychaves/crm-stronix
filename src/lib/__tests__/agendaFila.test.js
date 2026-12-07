// A fila de espera da Agenda (src/lib/agenda/fila.js). Plano do PR 3, Tarefa 5 e
// decisões 7, 17 e 18. Hora de Brasília, com o processo em UTC.

/* global process -- o lint de src/ é o do navegador, e este teste troca o fuso do processo do Node */
import { describe, it, expect, vi, afterAll } from 'vitest';

const fusoDaMaquina = vi.hoisted(() => {
  const antes = process.env.TZ;
  process.env.TZ = 'UTC';
  return antes;
});

import { filaFechaEm, filaAberta, cabeNaAula, situacaoParaFila, filaComSituacao, quemSobe } from '../agenda/fila.js';
import { instanteDaAula } from '../agenda/semana.js';

afterAll(() => {
  if (fusoDaMaquina === undefined) delete process.env.TZ;
  else process.env.TZ = fusoDaMaquina;
});

const br = (dia, hora = '00:00') => instanteDaAula(dia, hora);
const MODS = [{ id: 'func', name: 'Funcional' }];
const planos = [{ id: 'move', modalityIds: ['func'], agenda: { func: { aulasSemana: 3 } } }];
const contrato = (leadId, extra = {}) => ({
  id: `c-${leadId}`, leadId, planId: 'move', status: 'ativo', startsAt: br('2026-11-01'), endsAt: br('2027-11-01'), ...extra,
});
const reserva = (leadId, status = 'marcada') => ({ leadId, nome: `Aluno ${leadId}`, contractId: null, origem: 'checkin', status });
// A aula lotada de quinta, 10/12 às 19:00, com a fila.
const aula = (extra = {}) => ({
  chave: 'g1_2026-12-10_1900', gradeId: 'g1', horarioId: 'h1', modalidadeId: 'func', dia: '2026-12-10', inicio: '19:00',
  vagas: 2, ocupadas: 2, status: 'aberta', reservas: [reserva('x1'), reserva('x2')], fila: [], prazos: { filaFechaMin: 30 }, ...extra,
});
// `n` aulas do aluno na mesma semana, fora a da fila.
const usadas = (leadId, n) => Array.from({ length: n }, (_, i) => ({
  chave: `k-${leadId}-${i}`, modalidadeId: 'func', dia: '2026-12-08', inicio: '07:00', status: 'aberta', reservas: [reserva(leadId)],
}));
const ANTES = br('2026-12-10', '12:00');
const comCredito = (proximo = 'aluno') => ({ proximo, motivo: null, total: 1, usadasNoPeriodo: 0, quantidade: 2, periodo: 'mes', dia: '2026-12-10' });
const semCredito = { proximo: null, motivo: 'sem-credito', total: 0, usadasNoPeriodo: 0, quantidade: 2, periodo: 'mes', dia: '2026-12-10' };

describe('filaFechaEm e filaAberta', () => {
  it('fecha filaFechaMin antes do início, ou 30 pelo padrão', () => {
    expect(filaFechaEm({ aula: aula() }).toISOString()).toBe(br('2026-12-10', '18:30').toISOString());
    expect(filaFechaEm({ aula: aula({ prazos: null }) }).toISOString()).toBe(br('2026-12-10', '18:30').toISOString());
    expect(filaFechaEm({ aula: aula(), prazos: { filaFechaMin: 60 } }).toISOString()).toBe(br('2026-12-10', '18:00').toISOString());
    expect(filaFechaEm({ aula: { dia: 'x' } })).toBeNull();
  });

  it('aberta até o instante em que fecha', () => {
    expect(filaAberta({ aula: aula(), agora: br('2026-12-10', '18:29') })).toBe(true);
    expect(filaAberta({ aula: aula(), agora: br('2026-12-10', '18:30') })).toBe(false);
  });
});

describe('situacaoParaFila', () => {
  const base = (extra = {}) => ({
    aula: aula(), aluno: { leadId: 'a1' }, contratos: [contrato('a1')], planos, aulas: usadas('a1', 1), modalities: MODS, agora: ANTES, ...extra,
  });

  it('aula lotada, aluno em 1 de 3: entra, sem reposição', () => {
    const s = situacaoParaFila(base());
    expect(s).toMatchObject({ pode: true, comoReposicao: false, texto: '1 de 3 nesta semana' });
    expect(s.contrato.id).toBe('c-a1');
  });

  it('aula lotada, 3 de 3 com crédito: entra como reposição', () => {
    const s = situacaoParaFila(base({ aulas: usadas('a1', 3), saldo: comCredito() }));
    expect(s).toMatchObject({ pode: true, comoReposicao: true, texto: 'Entra na fila como reposição. O crédito só é gasto se a vaga abrir.' });
  });

  it('aula lotada, 3 de 3 sem crédito ou com as reposições usadas: barrado, sem exceção', () => {
    expect(situacaoParaFila(base({ aulas: usadas('a1', 3), saldo: semCredito }))).toMatchObject({ pode: false, motivo: 'sem-credito', podeExcecao: false });
    const usou = { ...semCredito, motivo: 'reposicoes-usadas', total: 1, usadasNoPeriodo: 2 };
    expect(situacaoParaFila(base({ aulas: usadas('a1', 3), saldo: usou }))).toMatchObject({ pode: false, motivo: 'reposicoes-usadas', podeExcecao: false });
  });

  it('aula lotada, 3 de 3 com o saldo não lido: limite, sem decidir', () => {
    expect(situacaoParaFila(base({ aulas: usadas('a1', 3) }))).toMatchObject({ pode: false, motivo: 'limite', podeExcecao: false });
  });

  it('aula com vaga: marque direto', () => {
    expect(situacaoParaFila(base({ aula: aula({ ocupadas: 1 }) }))).toMatchObject({ pode: false, motivo: 'tem-vaga', texto: 'A aula tem vaga. Marque direto.' });
  });

  it('já na fila vem primeiro', () => {
    expect(situacaoParaFila(base({ aula: aula({ fila: [{ leadId: 'a1' }] }) }))).toMatchObject({ pode: false, motivo: 'na-fila', texto: 'Já está na fila' });
  });

  it('contrato trancado: o motivo do contrato', () => {
    const s = situacaoParaFila(base({ contratos: [contrato('a1', { status: 'trancado', pausedAt: br('2026-12-01') })] }));
    expect(s).toMatchObject({ pode: false, motivo: 'trancado', texto: 'Contrato trancado' });
  });

  it('29 minutos antes do início com filaFechaMin 30: a fila fechou, na hora de Brasília', () => {
    const s = situacaoParaFila(base({ agora: br('2026-12-10', '18:31') }));
    expect(s).toMatchObject({ pode: false, motivo: 'fila-fechada', texto: 'A fila desta aula fechou às 18:30.' });
  });
});

describe('cabeNaAula', () => {
  it('vê a aula como se tivesse vaga e nunca oferece exceção', () => {
    const args = { aula: aula(), aluno: { leadId: 'a1' }, contratos: [contrato('a1')], planos, aulas: usadas('a1', 1), modalities: MODS };
    expect(cabeNaAula(args)).toMatchObject({ pode: true, origem: 'checkin' });
    expect(cabeNaAula({ ...args, aulas: usadas('a1', 3), saldo: comCredito('academia') })).toMatchObject({ pode: true, origem: 'reposicao', creditoUsado: 'academia' });
    expect(cabeNaAula({ ...args, aulas: usadas('a1', 3), saldo: semCredito })).toMatchObject({ pode: false, podeExcecao: false });
  });
});

describe('filaComSituacao', () => {
  it('mantém a ordem e diz quem cabe', () => {
    const fila = [{ leadId: 'abaixo', nome: 'Caio' }, { leadId: 'limite', nome: 'Bia' }, { leadId: 'sem', nome: 'Dani' }];
    const r = filaComSituacao({
      aula: aula({ fila }), contratos: [contrato('abaixo'), contrato('limite')], planos,
      aulas: [...usadas('abaixo', 1), ...usadas('limite', 3)], modalities: MODS,
    });
    expect(r.map((e) => e.leadId)).toEqual(['abaixo', 'limite', 'sem']);
    expect(r[0]).toMatchObject({ nome: 'Caio', cabe: true, texto: '1 de 3 nesta semana', contractId: 'c-abaixo' });
    expect(r[1]).toMatchObject({ cabe: null, texto: 'Está em 3 de 3. Entra como reposição se tiver crédito quando a vaga abrir.', contractId: 'c-limite' });
    expect(r[2]).toMatchObject({ cabe: false, texto: 'Sem contrato valendo em 10/12, é pulado se a vaga abrir', contractId: null });
  });
});

describe('quemSobe', () => {
  const sobe = async (fila, extra = {}) => (await quemSobeTudo(fila, extra)).promover;
  const quemSobeTudo = (fila, extra = {}) => quemSobe({
    aula: aula({ fila: fila.map((leadId) => ({ leadId })) }),
    contratos: [contrato('bia'), contrato('caio')], planos,
    aulas: [...usadas('bia', 3), ...usadas('caio', 1)], modalities: MODS, sai: 'x1', ...extra,
  });

  it('a Bia no limite com crédito da academia sobe como reposição, com uma leitura, e o Caio vem atrás sem leitura', async () => {
    const lerSaldo = vi.fn(async () => comCredito('academia'));
    expect(await sobe(['bia', 'caio'], { lerSaldo })).toEqual([
      { leadId: 'bia', contractId: 'c-bia', origem: 'reposicao', creditoUsado: 'academia' },
      { leadId: 'caio', contractId: 'c-caio', origem: 'checkin', creditoUsado: null },
    ]);
    expect(lerSaldo).toHaveBeenCalledTimes(1);
    expect(lerSaldo).toHaveBeenCalledWith('bia');
  });

  it('a Bia sem crédito é pulada e sobe o Caio', async () => {
    const lerSaldo = vi.fn(async () => semCredito);
    expect(await sobe(['bia', 'caio'], { lerSaldo })).toEqual([{ leadId: 'caio', contractId: 'c-caio', origem: 'checkin', creditoUsado: null }]);
  });

  it('o Caio primeiro sobe sem ler saldo, e a Bia no limite atrás dele não é lida', async () => {
    const lerSaldo = vi.fn(async () => comCredito());
    expect(await sobe(['caio', 'bia'], { lerSaldo })).toEqual([{ leadId: 'caio', contractId: 'c-caio', origem: 'checkin', creditoUsado: null }]);
    expect(lerSaldo).not.toHaveBeenCalled();
  });

  it('quem cabe abaixo do limite vem na lista, na ordem da fila, para a transação achar o próximo', async () => {
    const r = await quemSobeTudo(['caio', 'dani', 'edu'], {
      contratos: [contrato('caio'), contrato('edu')], aulas: usadas('caio', 1),
    });
    expect(r).toEqual({ falhou: false, promover: [
      { leadId: 'caio', contractId: 'c-caio', origem: 'checkin', creditoUsado: null },
      { leadId: 'edu', contractId: 'c-edu', origem: 'checkin', creditoUsado: null },
    ] });
  });

  it('a leitura que falha não promove ninguém dali para trás e avisa', async () => {
    const lerSaldo = vi.fn(async () => { throw new Error('rede'); });
    expect(await quemSobeTudo(['bia', 'caio'], { lerSaldo })).toEqual({ promover: [], falhou: true });
  });

  it('não devolve quem está cancelando nem quem está sem contrato; ninguém cabe é []', async () => {
    const lerSaldo = vi.fn(async () => semCredito);
    expect(await sobe(['caio'], { sai: 'caio', lerSaldo })).toEqual([]);
    expect(await sobe(['dani', 'bia'], { lerSaldo })).toEqual([]);
  });
});

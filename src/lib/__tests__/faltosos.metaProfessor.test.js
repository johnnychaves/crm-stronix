// A regra da Meta diária do professor (src/lib/faltosos/metaProfessor.js).
import { describe, it, expect } from 'vitest';
import {
  pendentesDe, pendentesDeRisco, ehPendente, ehPendenteDeRisco, feitosDaSemana, inicioDosFeitos, gruposDaSemana, diasSemVir, motivoDe, fraseDe, resultadoTexto,
  RESULTADOS, CANAIS, ultimoContatoDe,
} from '../faltosos/metaProfessor.js';

const HOJE = '2026-11-27';
const est = (id, extra = {}) => ({
  id, leadId: id, status: 'faltando', professorId: 'p1', ultimaPresenca: '2026-11-06', inicioFalta: '2026-11-06',
  urgente: false, contratoTerminaEm: '2027-06-11',
  tarefa: { marco: 14, urgente: false, status: 'pendente', inicioFalta: '2026-11-06', criadaEm: '2026-11-23', importacaoId: 'f2026-11-23', feitaEm: null },
  ...extra,
});
const ts = (iso) => ({ toMillis: () => Date.parse(iso) });

describe('pendentes', () => {
  it('só faltando, com tarefa pendente do período atual', () => {
    const docs = [
      est('a'),
      est('b', { status: 'voltou' }),
      est('c', { tarefa: { ...est('c').tarefa, status: 'feita' } }),
      est('d', { tarefa: { ...est('d').tarefa, inicioFalta: '2026-09-01' } }),
      est('e', { tarefa: null }),
    ];
    expect(pendentesDe(docs, HOJE).map((d) => d.id)).toEqual(['a']);
  });

  it('urgentes primeiro, depois mais dias sem vir, depois o nome', () => {
    const docs = [
      est('x', { ultimaPresenca: '2026-11-16' }),
      est('y', { ultimaPresenca: '2026-10-21' }),
      est('z', { ultimaPresenca: '2026-11-20', urgente: true }),
      est('w', { ultimaPresenca: '2026-10-21' }),
    ];
    const nomes = { x: 'Xavier', y: 'Yara', z: 'Zeca', w: 'Wagner' };
    expect(pendentesDe(docs, HOJE, (id) => nomes[id]).map((d) => d.id)).toEqual(['z', 'w', 'y', 'x']);
  });
});

// A tarefa de risco de abandono (conta diária pela catraca): estado `risco`,
// tarefa do tipo `risco`, no mesmo documento dos faltosos.
const risco = (id, extra = {}) => ({
  id, leadId: id, status: 'risco', professorId: 'p1', urgente: false,
  tarefa: { tipo: 'risco', marco: null, urgente: false, status: 'pendente', inicioFalta: '2026-11-25', criadaEm: '2026-11-25', feitaEm: null },
  ...extra,
});

describe('faltando e risco ficam separados', () => {
  it('o pendente de falta não pega o risco, e o de risco não pega a falta', () => {
    expect(ehPendente(risco('r'))).toBe(false);
    expect(ehPendenteDeRisco(risco('r'))).toBe(true);
    expect(ehPendenteDeRisco(est('a'))).toBe(false);
    expect(pendentesDe([est('a'), risco('r')], HOJE).map((d) => d.id)).toEqual(['a']);
  });

  it('risco pendente: só estado risco com a tarefa de risco aberta', () => {
    const docs = [
      risco('a'),
      risco('b', { status: 'ok', tarefa: { ...risco('b').tarefa, status: 'voltou' } }),
      risco('c', { tarefa: { ...risco('c').tarefa, status: 'feita' } }),
      risco('d', { tarefa: { ...risco('d').tarefa, tipo: undefined } }),
      risco('e', { tarefa: null }),
    ];
    expect(pendentesDeRisco(docs).map((d) => d.id)).toEqual(['a']);
  });

  it('risco: a tarefa mais antiga primeiro, depois o nome', () => {
    const docs = [
      risco('x', { tarefa: { ...risco('x').tarefa, criadaEm: '2026-11-26' } }),
      risco('y'),
      risco('w'),
    ];
    const nomes = { x: 'Xavier', y: 'Yara', w: 'Wagner' };
    expect(pendentesDeRisco(docs, (id) => nomes[id]).map((d) => d.id)).toEqual(['w', 'y', 'x']);
  });

  it('os feitos contam a falta e o risco', () => {
    const desde = new Date('2026-11-23T12:00:00Z');
    const docs = [
      est('a', { tarefa: { ...est('a').tarefa, status: 'feita', feitaEm: ts('2026-11-24T10:00:00Z') } }),
      risco('r', { tarefa: { ...risco('r').tarefa, status: 'feita', feitaEm: ts('2026-11-25T10:00:00Z') } }),
    ];
    expect(feitosDaSemana(docs, desde).map((d) => d.id)).toEqual(['r', 'a']);
  });
});

describe('feitos da semana', () => {
  it('feita ou voltou com feitaEm a partir da última importação', () => {
    const desde = new Date('2026-11-23T12:00:00Z');
    const docs = [
      est('a', { tarefa: { ...est('a').tarefa, status: 'feita', feitaEm: ts('2026-11-24T10:00:00Z') } }),
      est('b', { status: 'voltou', tarefa: { ...est('b').tarefa, status: 'voltou', feitaEm: ts('2026-11-25T10:00:00Z') } }),
      est('c', { tarefa: { ...est('c').tarefa, status: 'feita', feitaEm: ts('2026-11-20T10:00:00Z') } }),
      est('d', { status: 'voltou', tarefa: { ...est('d').tarefa, status: 'voltou', feitaEm: null } }),
    ];
    expect(feitosDaSemana(docs, desde).map((d) => d.id)).toEqual(['b', 'a']);
  });

  it('no modo catraca, a semana começa na segunda à meia-noite de Brasília', () => {
    const imp = { importadoEm: new Date('2026-11-20T12:00:00Z') };
    // Quarta, 02/12: a segunda é 30/11, 00:00 de Brasília (03:00 UTC).
    expect(inicioDosFeitos({ ultimaImportacao: imp, ultimaContaCatraca: '2026-12-02' }, '2026-12-02'))
      .toEqual(new Date('2026-11-30T03:00:00Z'));
    // Na própria segunda e no domingo.
    expect(inicioDosFeitos({ ultimaContaCatraca: '2026-11-30' }, '2026-11-30')).toEqual(new Date('2026-11-30T03:00:00Z'));
    expect(inicioDosFeitos({ ultimaContaCatraca: '2026-12-06' }, '2026-12-06')).toEqual(new Date('2026-11-30T03:00:00Z'));
    // Fora dele, a última importação, como antes.
    expect(inicioDosFeitos({ ultimaImportacao: imp, ultimaContaCatraca: null }, '2026-12-02')).toBe(imp.importadoEm);
    expect(inicioDosFeitos({}, '2026-12-02')).toBeNull();

    const docs = [
      est('a', { tarefa: { ...est('a').tarefa, status: 'feita', feitaEm: ts('2026-11-30T10:00:00Z') } }),
      est('b', { tarefa: { ...est('b').tarefa, status: 'feita', feitaEm: ts('2026-11-29T23:00:00Z') } }),
    ];
    expect(feitosDaSemana(docs, inicioDosFeitos({ ultimaContaCatraca: '2026-12-02' }, '2026-12-02')).map((d) => d.id)).toEqual(['a']);
  });

  it('sem importação, nada conta como da semana', () => {
    expect(feitosDaSemana([est('a', { tarefa: { ...est('a').tarefa, status: 'feita', feitaEm: ts('2026-11-24T10:00:00Z') } })], null)).toEqual([]);
  });
});

describe('grupos e textos', () => {
  it('conta urgentes e cada marco', () => {
    const docs = [est('a', { urgente: true }), est('b'), est('c', { tarefa: { ...est('c').tarefa, marco: 30 } })];
    expect(gruposDaSemana(docs, [7, 14, 30, 60])).toEqual([
      { id: 'urgentes', nome: 'Urgentes', total: 1 },
      { id: '60', nome: '60 dias sem vir', total: 0 },
      { id: '30', nome: '30 dias sem vir', total: 1 },
      { id: '14', nome: '14 dias sem vir', total: 1 },
      { id: '7', nome: '7 dias sem vir', total: 0 },
    ]);
  });

  it('dias sem vir até hoje, em Brasília', () => {
    expect(diasSemVir(est('a'), HOJE)).toBe(21);
    expect(diasSemVir(est('a', { ultimaPresenca: null }), HOJE)).toBeNull();
  });

  it('motivo e frase', () => {
    expect(motivoDe(est('a'))).toBe('Marco dos 14 dias sem vir');
    expect(motivoDe(est('a', { urgente: true, contratoTerminaEm: '2026-12-10' }))).toBe('Urgente: o contrato termina em 10/12');
    expect(fraseDe(est('a'), HOJE)).toEqual({ dias: 21, desde: '06/11', termina: null });
    expect(fraseDe(est('a', { urgente: true, contratoTerminaEm: '2026-12-10' }), HOJE)).toEqual({ dias: 21, desde: '06/11', termina: '10/12' });
  });

  it('listas e texto do resultado', () => {
    expect(RESULTADOS.map((r) => r.id)).toEqual(['vai_voltar', 'respondeu', 'nao_respondeu', 'quer_cancelar']);
    expect(CANAIS.map((c) => c.id)).toEqual(['whatsapp', 'ligacao', 'pessoalmente']);
    expect(resultadoTexto('quer_cancelar')).toBe('Quer cancelar');
    expect(resultadoTexto(null)).toBe('');
  });
});

describe('a tarefa feita que deu lugar a outra (ultimaFeita)', () => {
  const feita7 = { marco: 7, urgente: false, status: 'feita', inicioFalta: '2026-11-06', criadaEm: '2026-11-13', feitaEm: ts('2026-11-24T10:00:00Z'), feitaPorNome: 'Heloísa', canal: 'whatsapp', resultado: 'vai_voltar' };

  it('conta em Feitos nesta semana, com a tarefa feita no lugar da atual e chave única', () => {
    const d = est('a', { ultimaFeita: feita7 });
    const feitos = feitosDaSemana([d], ts('2026-11-23T03:00:00Z'));
    expect(feitos).toHaveLength(1);
    expect(feitos[0]).toMatchObject({ id: 'a', tarefa: feita7 });
    // As duas feitas na semana (a anterior e a atual) contam as duas.
    const duas = feitosDaSemana([{ ...d, tarefa: { ...d.tarefa, status: 'feita', feitaEm: ts('2026-11-25T10:00:00Z') } }], ts('2026-11-23T03:00:00Z'));
    expect(duas.map((x) => x.tarefa.marco)).toEqual([14, 7]);
    expect(new Set(duas.map((x) => x.chaveFeito)).size).toBe(2);
  });

  it('o último contato do período é o da feita anterior; de outro período ou de outro tipo, não', () => {
    expect(ultimoContatoDe(est('a'))).toBeNull();
    expect(ultimoContatoDe(est('a', { ultimaFeita: feita7 }))).toEqual(feita7);
    expect(ultimoContatoDe(est('a', { ultimaFeita: { ...feita7, inicioFalta: '2026-09-01' } }))).toBeNull();
    expect(ultimoContatoDe(est('a', { ultimaFeita: { ...feita7, tipo: 'risco' } }))).toBeNull();
  });
});

// A conta da Ocupação (src/lib/agenda/ocupacao.js).
import { describe, it, expect } from 'vitest';
import { ocupacaoDaSemana } from '../agenda/ocupacao.js';

const MODS = [{ id: 'func', name: 'Funcional' }, { id: 'pil', name: 'Pilates' }, { id: 'mus', name: 'Musculação' }];

const res = (origem, status = 'marcada', leadId = Math.random().toString(36)) => ({ leadId, origem, status });
const aula = (extra = {}) => {
  const reservas = extra.reservas ?? [];
  const { reservas: _r, ...resto } = extra;
  return {
    chave: `c-${Math.random()}`, modalidadeId: 'func', dia: '2026-12-07', diaSemana: 1, inicio: '18:00',
    vagas: 10, status: 'aberta', reservas, ocupadas: reservas.filter((r) => ['marcada', 'presente', 'faltou'].includes(r.status)).length,
    ...resto,
  };
};
// n reservas avulsas marcadas.
const n = (q) => Array.from({ length: q }, () => res('checkin'));
const so = (aulas, id = 'func') => ocupacaoDaSemana({ aulas, modalities: MODS }).find((e) => e.modalidadeId === id);

describe('ocupacaoDaSemana', () => {
  it('soma vagas e tomadas de uma modalidade', () => {
    const e = so([aula({ vagas: 10, reservas: n(4) }), aula({ vagas: 5, reservas: n(5) })]);
    expect(e).toMatchObject({ vagas: 15, tomadas: 9, pct: 60 });
  });

  it('separa fixas e avulsas; cancelada não entra em nenhuma', () => {
    const e = so([aula({ reservas: [res('fixo'), res('fixo', 'presente'), res('checkin'), res('reposicao', 'faltou'), res('fixo', 'cancelada'), res('checkin', 'cancelada')] })]);
    expect(e).toMatchObject({ fixas: 2, avulsas: 2, tomadas: 4 });
  });

  it('quem está fora (trancado ou vencido) não conta em fixas nem em avulsas, como nas tomadas', () => {
    const reservas = [res('fixo'), { ...res('fixo'), fora: 'trancado' }, res('checkin'), { ...res('checkin'), fora: 'sem-contrato' }];
    const e = so([aula({ reservas, ocupadas: 2 })]);
    expect(e).toMatchObject({ tomadas: 2, fixas: 1, avulsas: 1 });
  });

  it('níveis nas bordas', () => {
    const nivel = (t) => so([aula({ vagas: 100, reservas: n(t) })]).celulas[0].nivel;
    expect(nivel(69)).toBe('livre');
    expect(nivel(70)).toBe('quase');
    expect(nivel(99)).toBe('quase');
    expect(nivel(100)).toBe('lotada');
  });

  it('duas aulas na mesma hora cheia somam, com a chave da primeira', () => {
    const a = aula({ chave: 'a', inicio: '18:00', vagas: 5, reservas: n(5) });
    const b = aula({ chave: 'b', inicio: '18:30', vagas: 5, reservas: n(1) });
    const e = so([b, a]);
    expect(e.celulas).toEqual([{ diaSemana: 1, hora: '18', vagas: 10, tomadas: 6, nivel: 'livre', chave: 'a' }]);
  });

  it('modalidade sem aula não aparece; fora da lista vem no fim', () => {
    const lista = ocupacaoDaSemana({ aulas: [aula({ modalidadeId: 'xx' }), aula({ modalidadeId: 'mus' })], modalities: MODS });
    expect(lista.map((e) => e.modalidadeId)).toEqual(['mus', 'xx']);
  });

  it('aula cancelada fica fora de tudo', () => {
    const e = so([aula({ vagas: 10, reservas: n(2) }), aula({ status: 'cancelada', vagas: 50, reservas: n(50) })]);
    expect(e).toMatchObject({ vagas: 10, tomadas: 2 });
    expect(e.celulas).toHaveLength(1);
    expect(ocupacaoDaSemana({ aulas: [aula({ status: 'cancelada' })], modalities: MODS })).toEqual([]);
  });

  it('maisCheios e comMaisVaga: limite de 3, empates e exclusões', () => {
    const aulas = [
      aula({ chave: 'a', dia: '2026-12-07', inicio: '08:00', vagas: 10, reservas: n(5) }),
      aula({ chave: 'b', dia: '2026-12-07', inicio: '09:00', vagas: 10, reservas: n(9) }),
      aula({ chave: 'c', dia: '2026-12-08', inicio: '08:00', vagas: 20, reservas: n(18) }),
      aula({ chave: 'd', dia: '2026-12-08', inicio: '09:00', vagas: 10, reservas: n(10) }),
      aula({ chave: 'e', dia: '2026-12-09', inicio: '09:00', vagas: 10, reservas: [] }),
      aula({ chave: 'f', dia: '2026-12-09', inicio: '10:00', vagas: 10, reservas: n(9) }),
    ];
    const e = so(aulas);
    // d 100%, depois b e c a 90% e f 90%: empate por mais tomadas (c 18), depois dia e hora (b, f).
    expect(e.maisCheios.map((x) => x.chave)).toEqual(['d', 'c', 'b']);
    // vagas livres: c 2, b 1, f 1, a 5, e 10; lotada (d) fora; empate por dia e hora.
    expect(e.comMaisVaga.map((x) => x.chave)).toEqual(['e', 'a', 'c']);
    expect(e.maisCheios[0]).toEqual({ chave: 'd', dia: '2026-12-08', diaSemana: 1, inicio: '09:00', vagas: 10, tomadas: 10, pct: 100 });
  });

  it('com agora, comMaisVaga deixa de fora a aula que já terminou; sem nenhuma pela frente, fica vazio', () => {
    const cedo = aula({ inicio: '07:00', duracaoMin: 50, vagas: 10, reservas: n(1) });
    const noite = aula({ inicio: '19:00', duracaoMin: 60, vagas: 10, reservas: n(2) });
    const entre = (agora) => ocupacaoDaSemana({ aulas: [cedo, noite], modalities: MODS, agora }).find((e) => e.modalidadeId === 'func').comMaisVaga.map((a) => a.inicio);
    expect(entre(null)).toEqual(['07:00', '19:00']);
    // 07:50 em Brasília é o fim da aula das 07:00 (duração de 50 min).
    expect(entre(new Date('2026-12-07T10:50:00Z'))).toEqual(['19:00']);
    // Em andamento ainda tem vaga.
    expect(entre(new Date('2026-12-07T22:30:00Z'))).toEqual(['19:00']);
    expect(entre(new Date('2026-12-07T23:00:00Z'))).toEqual([]);
  });

  it('aula sem tomadas não entra em maisCheios; pct 0 sem vagas', () => {
    const e = so([aula({ vagas: 10 }), aula({ vagas: 0 })]);
    expect(e.maisCheios).toEqual([]);
    expect(so([aula({ vagas: 0 })]).pct).toBe(0);
  });
});

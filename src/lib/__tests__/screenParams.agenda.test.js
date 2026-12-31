// Agenda e Ocupação no endereço (spec 2026-12-03-agendas).
import { describe, it, expect } from 'vitest';
import { readScreenParams, screenParamsQuery, SCREEN_PARAM_NAMES } from '../screenParams.js';

const ctx = {
  hoje: '2026-12-03', // quinta-feira; a semana começa em 2026-11-30
  modalidades: [{ id: 'm1' }], grades: [{ id: 'g1' }], professores: [{ id: 'p1' }],
};
const ler = (q, c = ctx) => readScreenParams('agenda', q, c);

describe('Agenda no endereço', () => {
  it('os nomes, na ordem', () => {
    expect(SCREEN_PARAM_NAMES.agenda).toEqual(['semana', 'mod', 'grade', 'prof', 'aula', 'vista', 'turmas', 'bloco']);
    expect(SCREEN_PARAM_NAMES.ocupacao).toEqual(['semana', 'mod']);
  });

  it('sem nada, é a semana de hoje e o padrão não é escrito', () => {
    const v = ler('');
    expect(v.semana).toBe('2026-11-30');
    expect(screenParamsQuery('agenda', v, ctx)).toBe('');
  });

  it('semana que não é segunda, que não existe ou está longe cai no padrão', () => {
    for (const q of ['?semana=2026-12-03', '?semana=2026-02-30', '?semana=lixo', '?semana=2024-01-01', '?semana=2028-01-03']) {
      expect(ler(q).semana, q).toBe('2026-11-30');
    }
    expect(ler('?semana=2026-12-07').semana).toBe('2026-12-07');
    expect(screenParamsQuery('agenda', ler('?semana=2026-12-07'), ctx)).toBe('?semana=2026-12-07');
  });

  it('sem ctx.hoje, vale qualquer segunda e o padrão é null', () => {
    expect(ler('', {}).semana).toBe(null);
    expect(ler('?semana=2024-01-01', {}).semana).toBe('2024-01-01');
  });

  it('mod, grade e prof só valem se existirem', () => {
    const v = ler('?mod=m1&grade=g1&prof=p1');
    expect([v.mod, v.grade, v.prof]).toEqual(['m1', 'g1', 'p1']);
    const f = ler('?mod=x&grade=x&prof=x');
    expect([f.mod, f.grade, f.prof]).toEqual([null, null, null]);
  });

  it('aula só vale com o dia dentro da semana escolhida', () => {
    expect(ler('?aula=g1_2026-12-02_0700').aula).toBe('g1_2026-12-02_0700');
    expect(ler('?aula=g1_2026-12-07_0700').aula).toBe(null);
    expect(ler('?semana=2026-12-07&aula=g1_2026-12-07_0700').aula).toBe('g1_2026-12-07_0700');
    expect(ler('?aula=lixo').aula).toBe(null);
    // O id da grade não pode ter "_": a chave é partida por ele.
    expect(ler('?aula=g_1_2026-12-02_0700').aula).toBe(null);
    // O id automático do Firestore (20 letras e números) vale.
    expect(ler('?aula=AbCdEfGhIjKlMnOpQr12_2026-12-02_0700').aula).toBe('AbCdEfGhIjKlMnOpQr12_2026-12-02_0700');
    const v = ler('?aula=g1_2026-12-02_0700');
    expect(screenParamsQuery('agenda', v, ctx)).toBe('?aula=g1_2026-12-02_0700');
    expect(screenParamsQuery('agenda', { ...v, semana: '2026-12-07' }, ctx)).toBe('?semana=2026-12-07');
  });

  it('a vista dos horários de experimental e o bloco aberto nela', () => {
    expect(ler('?vista=exp').vista).toBe('exp');
    expect(ler('?vista=outra').vista).toBe(null);
    expect(ler('?vista=exp&bloco=he_abcd1234').bloco).toBe('he_abcd1234');
    expect(ler('?vista=exp&bloco=r_AbC123').bloco).toBe('r_AbC123');
    // O id do horário da grade (h_ mais 8): sem ele, o clique no bloco não abria nada.
    expect(ler('?vista=exp&bloco=h_k3j9x0aa').bloco).toBe('h_k3j9x0aa');
    expect(ler('?vista=exp&bloco=h_k3j9x0').bloco).toBe('h_k3j9x0');
    // Sem a vista, ou com lixo, o bloco cai.
    expect(ler('?bloco=he_abcd1234').bloco).toBe(null);
    expect(ler('?vista=exp&bloco=../x').bloco).toBe(null);
    expect(screenParamsQuery('agenda', ler('?vista=exp&bloco=hv_abcd1234'), ctx)).toBe('?vista=exp&bloco=hv_abcd1234');
  });
});

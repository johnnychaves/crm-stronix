// O risco de abandono como a tela mostra: o motivo do aluno novo com os dias
// de hoje e quando o risco foi medido.
import { describe, expect, it } from 'vitest';
import { medidoTexto, motivoNaTela } from '../faltosos/risco.js';

describe('o risco na tela', () => {
  const NOVO = { nivel: 'medio', tipo: 'novo', motivo: 'Matriculou há 25 dias e veio 1 vez nas últimas 2 semanas.', calculadoEm: '2026-11-20' };

  it('o aluno novo conta os dias da matrícula até hoje, e não do dia gravado', () => {
    expect(motivoNaTela(NOVO, new Date(2026, 9, 26, 12), '2026-12-02')).toBe('Matriculou há 37 dias e veio 1 vez nas últimas 2 semanas.');
    // Sem clienteSince fica o gravado; a queda não muda.
    expect(motivoNaTela(NOVO, null, '2026-12-02')).toBe(NOVO.motivo);
    const QUEDA = { tipo: 'queda', motivo: 'Vinha 6 vezes a cada 2 semanas, veio 2 nas últimas 2.' };
    expect(motivoNaTela(QUEDA, new Date(2026, 9, 26, 12), '2026-12-02')).toBe(QUEDA.motivo);
    expect(motivoNaTela(null, null, '2026-12-02')).toBe('');
  });

  it('diz quando o risco foi medido', () => {
    expect(medidoTexto('2026-12-02', '2026-12-02')).toBe('Medido hoje de manhã');
    expect(medidoTexto('2026-11-28', '2026-12-02')).toBe('Medido em 28/11');
    expect(medidoTexto(null, '2026-12-02')).toBe('');
  });
});

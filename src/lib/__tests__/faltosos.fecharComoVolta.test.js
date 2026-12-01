import { describe, it, expect } from 'vitest';
import { fecharComoVolta } from '../faltosos/planoImportacao.js';

const estado = (tarefa) => ({
  status: 'faltando', ultimaPresenca: '2026-11-13', inicioFalta: '2026-11-14', urgente: true, tarefa,
});

describe('fecharComoVolta', () => {
  it('fecha o estado como voltou, com o dia exato, e a tarefa pendente também', () => {
    const novo = fecharComoVolta(
      estado({ status: 'pendente', inicioFalta: '2026-11-14', marco: 14 }),
      { voltouEm: '2026-11-20', voltouEntre: null }, '2026-11-20', null,
    );
    expect(novo).toMatchObject({
      status: 'voltou', voltouEm: '2026-11-20', voltouEntre: null, ultimaPresenca: '2026-11-20', urgente: false, atualizadoNaImportacao: null,
    });
    expect(novo.tarefa.status).toBe('voltou');
  });

  it('a tarefa já feita continua como estava', () => {
    const novo = fecharComoVolta(
      estado({ status: 'feita', inicioFalta: '2026-11-14', marco: 14 }),
      { voltouEm: '2026-11-20', voltouEntre: null }, '2026-11-20', null,
    );
    expect(novo.tarefa.status).toBe('feita');
  });
});

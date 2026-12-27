import { describe, it, expect } from 'vitest';
import { catracaParada, riscoNaLista } from '../riscoNaLista.js';
import { somarDias } from '../faltosos/dias.js';

const HOJE = '2026-12-27';
const ha = (n) => somarDias(HOJE, -n);
const lead = (dias, extra = {}) => ({ presenca: { ultimoDia: dias.at(-1), dias }, ...extra });
const ALTO = { nivel: 'alto', tipo: 'queda', motivo: 'Vinha 3, veio 1.', queda: 66, semanas: [3, 3, 2, 3, 1, 1] };

describe('riscoNaLista', () => {
  it('sem vir vale a partir do oitavo dia e vence o risco gravado de manhã', () => {
    expect(riscoNaLista(lead([ha(7)]), 'ativo', HOJE).id).toBe('baixo');
    expect(riscoNaLista(lead([ha(8)], { risco: ALTO }), 'ativo', HOJE)).toMatchObject({ id: 'sem_vir', detalhe: 'há 8 dias' });
  });

  it('o risco gravado leva o que aconteceu e as semanas da conta diária', () => {
    expect(riscoNaLista(lead([ha(2)], { risco: ALTO }), 'a_vencer', HOJE)).toMatchObject({ id: 'alto', detalhe: 'Caiu 66%', semanas: ALTO.semanas });
    const novo = { nivel: 'medio', tipo: 'novo', motivo: 'x', queda: null, semanas: [0, 0, 0, 1, 1, 0] };
    expect(riscoNaLista(lead([ha(2)], { risco: novo }), 'ativo', HOJE)).toMatchObject({ id: 'medio', detalhe: 'Aluno novo' });
  });

  it('o baixo conta as 6 semanas, que terminam ontem', () => {
    const r = riscoNaLista(lead([ha(42), ha(8), ha(7), ha(1), HOJE]), 'ativo', HOJE);
    expect(r).toMatchObject({ id: 'baixo', detalhe: null, semanas: [1, 0, 0, 0, 1, 2] });
  });

  it('sem leitura da catraca, ou com o contrato parado, não diz nada', () => {
    expect(riscoNaLista({}, 'ativo', HOJE)).toBeNull();
    for (const st of ['trancado', 'vencido', 'cancelado', 'agendado', 'sem_contrato']) {
      expect(riscoNaLista(lead([ha(20)], { risco: ALTO }), st, HOJE), st).toBeNull();
    }
  });

  // Revisão de 27/12/2026: o motivo do aluno novo é gravado só quando o risco
  // muda, então o "há 14 dias" ficava velho nesta tela.
  it('o motivo do aluno novo anda com o dia, e diz quando foi medido', () => {
    const novo = { nivel: 'alto', tipo: 'novo', motivo: 'Matriculou há 14 dias e não veio.', calculadoEm: ha(6), semanas: [0, 0, 0, 0, 0, 0] };
    const r = riscoNaLista({ clienteSince: new Date(`${ha(20)}T12:00:00-03:00`), risco: novo }, 'ativo', HOJE);
    expect(r.motivo).toBe('Matriculou há 20 dias e não veio. Medido em 21/12.');
  });
});

describe('catracaParada', () => {
  it('avisa com a última conta há mais de 2 dias, e nunca antes disso nem sem conta nenhuma', () => {
    expect(catracaParada({ ultimaContaCatraca: ha(3) }, HOJE)).toContain('Última conta em 24/12.');
    expect(catracaParada({ ultimaContaCatraca: ha(2) }, HOJE)).toBeNull();
    expect(catracaParada({ ultimaContaCatraca: null }, HOJE)).toBeNull();
    expect(catracaParada(undefined, HOJE)).toBeNull();
  });
});

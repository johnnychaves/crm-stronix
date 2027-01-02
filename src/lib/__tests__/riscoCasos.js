// Os casos do risco de abandono (src/lib/faltosos/risco.js), rodados em dois
// fusos: o da máquina (Brasília) e o UTC (o da Vercel). Cada arquivo de teste
// põe o fuso no processo antes de importar e chama casosRisco. Não é arquivo
// de teste.
import { describe, it, expect } from 'vitest';
import { RISCO_PADRAO, normalizarRisco, riscoDe } from '../faltosos/risco.js';
import { somarDias } from '../faltosos/dias.js';

const brt = (s) => new Date(`${s}:00-03:00`);
const fim = (dia) => brt(`${dia}T00:00`);

const HOJE = '2026-12-02';
const AGORA = brt('2026-12-02T06:10');

// Dias de presença `n` dias antes de hoje.
const ha = (...ns) => ns.map((n) => somarDias(HOJE, -n));
// As 6 semanas terminam ontem (a conta roda de manhã, e hoje ainda está
// vazio). Antes: `a` vezes repartidas nas 4 semanas anteriores (15 a 42 dias
// atrás, uma semana por vez); agora: `b` vezes nas últimas 2 (de ontem para trás).
const padrao = (a, b) => [
  ...ha(...Array.from({ length: a }, (_, i) => 15 + (i % 4) * 7 + Math.floor(i / 4))),
  ...ha(...Array.from({ length: b }, (_, i) => 1 + i)),
];

const cliente = (dias = [], extra = {}) => ({
  id: 'l1',
  lifecycleBucket: 'cliente',
  currentContractId: 'c1',
  currentContractStatus: 'ativo',
  currentContractStartsAt: fim('2026-01-01'),
  currentContractEndsAt: fim('2027-06-01'),
  presenca: { ultimoDia: dias.slice().sort().at(-1) || null, ultimaHora: '07:00', dias },
  ...extra,
});

const rodar = (lead, over = {}) => riscoDe({ lead, estado: null, hojeDia: HOJE, agora: AGORA, config: null, ...over });

export function casosRisco(fuso) {
  describe(`riscoDe (${fuso})`, () => {
    describe('frequência caindo', () => {
      // As 6 semanas por extenso, da mais antiga à que terminou ontem.
      const semanas = (...ns) => ns.flatMap((n, i) => ha(...Array.from({ length: n }, (_, k) => (5 - i) * 7 + 1 + k)));

      it('vinha 3 por semana e veio 2: risco alto', () => {
        const r = rodar(cliente(padrao(12, 2)));
        expect(r).toEqual({
          nivel: 'alto', tipo: 'queda', motivo: 'Vinha 3 vezes por semana, veio só 2 nas últimas 2 semanas.',
          antes: 6, agora: 2, queda: 66, semanas: [3, 3, 3, 3, 0, 2], desde: null,
        });
      });

      it('caiu para 2 por semana, 2 semanas seguidas: entra, mesmo com queda pequena', () => {
        expect(rodar(cliente(semanas(3, 3, 3, 3, 2, 2)))).toMatchObject({ nivel: 'alto', tipo: 'queda', antes: 6, agora: 4, queda: 33 });
        expect(rodar(cliente(semanas(5, 5, 5, 5, 2, 1)))).toMatchObject({ nivel: 'alto', motivo: 'Vinha 5 vezes por semana, veio só 3 nas últimas 2 semanas.' });
      });

      // Bug do code review de 23/12/2026: a semana fraca puxava a média, e o texto
      // dizia "Vinha 2 vezes por semana, veio só 4 nas últimas 2 semanas".
      it('a semana fraca do meio não entra no "vinha" do motivo, e a queda nunca é negativa', () => {
        expect(rodar(cliente(semanas(3, 0, 3, 3, 2, 2)))).toMatchObject({ motivo: 'Vinha 3 vezes por semana, veio só 4 nas últimas 2 semanas.', antes: 4.5, agora: 4, queda: 11 });
        expect(rodar(cliente(semanas(7, 0, 7, 7, 6, 6)), { config: { vinhaSemana: 7, caiuSemana: 6 } })).toMatchObject({ tipo: 'queda', queda: 0 });
      });

      it('só uma das 2 semanas fraca: ainda não', () => {
        expect(rodar(cliente(semanas(3, 3, 3, 3, 3, 2)))).toBeNull();
        expect(rodar(cliente(semanas(5, 5, 5, 5, 1, 3)))).toBeNull();
      });

      it('quem sempre veio 2 fica de fora, e uma semana fraca antes não tira ninguém', () => {
        expect(rodar(cliente(semanas(2, 2, 2, 2, 1, 1)))).toBeNull();
        expect(rodar(cliente(semanas(3, 3, 2, 2, 1, 1)))).toBeNull();
        expect(rodar(cliente(semanas(3, 1, 3, 3, 2, 2)))).toMatchObject({ nivel: 'alto' });
      });

      it('não veio nas últimas 2: o motivo diz que não veio', () => {
        expect(rodar(cliente(padrao(16, 0)))).toMatchObject({
          nivel: 'alto', queda: 100, agora: 0, motivo: 'Vinha 4 vezes por semana, não veio nas últimas 2 semanas.',
        });
      });

      it('base 0, sem presença nenhuma: não entra', () => {
        expect(rodar(cliente([]))).toBeNull();
        expect(rodar(cliente([], { presenca: undefined }))).toBeNull();
      });

      it('as semanas vão da mais antiga à atual, 7 dias cada, terminando ontem: hoje não conta', () => {
        const r = rodar(cliente([...padrao(12, 0), ...ha(0, 42)]));
        expect(r.semanas).toEqual([4, 3, 3, 3, 0, 0]);
        expect(r.agora).toBe(0);
        expect(rodar(cliente([...padrao(12, 0), ...ha(1)])).semanas).toEqual([3, 3, 3, 3, 0, 1]);
        expect(rodar(cliente([...padrao(12, 0), ...ha(14)])).semanas).toEqual([3, 3, 3, 3, 1, 0]);
      });

      it('dia repetido, inválido ou de fora da janela não conta', () => {
        const dias = [...padrao(12, 2), ...ha(1), 'lixo', '2026-02-31', ...ha(43, 60)];
        expect(rodar(cliente(dias))).toMatchObject({ antes: 6, agora: 2 });
      });
    });

    describe('aluno novo sem ritmo', () => {
      const novo = (diasDesde, dias = []) => cliente(dias, { clienteSince: brt(`${somarDias(HOJE, -diasDesde)}T10:00`) });

      it('alto: matriculou há 25 dias e não veio nas últimas 2 semanas', () => {
        expect(rodar(novo(25))).toEqual({
          nivel: 'alto', tipo: 'novo', motivo: 'Matriculou há 25 dias e não veio nas últimas 2 semanas.',
          antes: null, agora: 0, queda: null, semanas: [0, 0, 0, 0, 0, 0], desde: null,
        });
      });

      it('médio: veio 1 vez', () => {
        expect(rodar(novo(25, ha(3)))).toMatchObject({
          nivel: 'medio', tipo: 'novo', agora: 1, motivo: 'Matriculou há 25 dias e veio 1 vez nas últimas 2 semanas.',
        });
      });

      it('veio 2 vezes: sem risco', () => {
        expect(rodar(novo(25, ha(3, 5)))).toBeNull();
      });

      it('antes de 14 dias não há 2 semanas para medir', () => {
        expect(rodar(novo(13))).toBeNull();
        expect(rodar(novo(14))).toMatchObject({ tipo: 'novo', nivel: 'alto' });
      });

      it('depois dos 60 dias deixa de ser aluno novo', () => {
        expect(rodar(novo(60))).toMatchObject({ tipo: 'novo' });
        expect(rodar(novo(61))).toBeNull();
      });

      it('com o histórico da catraca mais curto que 2 semanas, não mede', () => {
        expect(rodar(novo(25), { inicioHistorico: somarDias(HOJE, -13) })).toBeNull();
        expect(rodar(novo(25), { inicioHistorico: somarDias(HOJE, -14) })).toMatchObject({ tipo: 'novo' });
      });

      it('aceita o clienteSince como Timestamp do Firestore', () => {
        const ts = { toDate: () => brt(`${somarDias(HOJE, -25)}T10:00`) };
        expect(rodar(cliente([], { clienteSince: ts }))).toMatchObject({ tipo: 'novo', motivo: expect.stringContaining('há 25 dias') });
      });
    });

    describe('os dois sinais juntos', () => {
      const ambos = (antes, agora) => cliente(padrao(antes, agora), { clienteSince: fim(somarDias(HOJE, -50)) });

      it('vence o nível mais alto', () => {
        // Queda alta (veio 1 de 6) com aluno novo médio (1 vez): fica a queda.
        expect(rodar(ambos(12, 1))).toMatchObject({ nivel: 'alto', tipo: 'queda' });
      });

      it('no empate, o aluno novo', () => {
        expect(rodar(ambos(12, 0))).toMatchObject({ nivel: 'alto', tipo: 'novo', antes: null, queda: null });
        expect(rodar(ambos(12, 1), { config: { novoAlto: 1, novoMedio: 2 } })).toMatchObject({ nivel: 'alto', tipo: 'novo' });
      });
    });

    describe('trancamento dentro das 6 semanas', () => {
      // Trancado de `de` dias atrás até a reativação `ate` dias atrás.
      const pausa = (de, ate) => ({ pausedAt: brt(`${somarDias(HOJE, -de)}T10:00`), resumedAt: fim(somarDias(HOJE, -ate)) });

      it('a queda não é medida quando a janela pega um trancamento do contrato atual', () => {
        const lead = cliente(padrao(12, 2));
        expect(rodar(lead, { contratos: [{ id: 'c1', pauseHistory: [pausa(20, 10)] }] })).toBeNull();
        // Trancado até o primeiro dia da janela (42 dias atrás) também conta.
        expect(rodar(lead, { contratos: [{ id: 'c1', pauseHistory: [pausa(50, 41)] }] })).toBeNull();
      });

      it('trancamento todo antes da janela não muda nada', () => {
        const lead = cliente(padrao(12, 2));
        expect(rodar(lead, { contratos: [{ id: 'c1', pauseHistory: [pausa(60, 43)] }] })).toMatchObject({ nivel: 'alto', tipo: 'queda' });
        expect(rodar(lead, { contratos: [] })).toMatchObject({ tipo: 'queda' });
      });

      it('vale a pausa refeita do contrato antigo (resumedAt e pausedDaysTotal) e a pausa ainda aberta', () => {
        const lead = cliente(padrao(12, 2));
        expect(rodar(lead, { contratos: [{ id: 'c1', resumedAt: fim(somarDias(HOJE, -10)), pausedDaysTotal: 15 }] })).toBeNull();
        expect(rodar(lead, { contratos: [{ id: 'c1', pausedAt: brt(`${somarDias(HOJE, -5)}T10:00`) }] })).toBeNull();
      });

      it('o sinal de aluno novo continua valendo', () => {
        const lead = cliente([], { clienteSince: fim(somarDias(HOJE, -25)) });
        expect(rodar(lead, { contratos: [{ id: 'c1', pauseHistory: [pausa(20, 10)] }] })).toMatchObject({ tipo: 'novo', nivel: 'alto' });
      });
    });

    describe('quem fica de fora', () => {
      it('o faltoso (estado faltando)', () => {
        expect(rodar(cliente(padrao(12, 2)), { estado: { status: 'faltando' } })).toBeNull();
        expect(rodar(cliente(padrao(12, 2)), { estado: { status: 'risco' } })).toMatchObject({ nivel: 'alto' });
      });

      it('contrato trancado, vencido, cancelado ou sem contrato', () => {
        const dias = padrao(12, 2);
        expect(rodar(cliente(dias, { currentContractStatus: 'trancado' }))).toBeNull();
        expect(rodar(cliente(dias, { currentContractEndsAt: fim('2026-12-01') }))).toBeNull();
        expect(rodar(cliente(dias, { currentContractStatus: 'cancelado' }))).toBeNull();
        expect(rodar({ id: 'l1', lifecycleBucket: 'cliente', presenca: { dias } })).toBeNull();
        expect(rodar(null)).toBeNull();
      });

      it('contrato a vencer conta', () => {
        expect(rodar(cliente(padrao(12, 2), { currentContractEndsAt: fim('2026-12-20') }))).toMatchObject({ nivel: 'alto' });
      });
    });

    describe('configuração', () => {
      it('os limites da academia valem', () => {
        expect(rodar(cliente(padrao(8, 2)), { config: { vinhaSemana: 2, caiuSemana: 1 } })).toBeNull(); // veio 2 na última
        expect(rodar(cliente(padrao(8, 1)), { config: { vinhaSemana: 2, caiuSemana: 1 } })).toMatchObject({ nivel: 'alto' });
        expect(rodar(cliente(padrao(12, 1)), { config: { vinhaSemana: 4 } })).toBeNull();
      });

      it('campo inválido volta ao padrão', () => {
        expect(rodar(cliente(padrao(12, 2)), { config: { vinhaSemana: 50, caiuSemana: 'x' } })).toMatchObject({ nivel: 'alto' });
      });
    });
  });

  describe(`normalizarRisco (${fuso})`, () => {
    it('sem nada, os padrões de fábrica', () => {
      expect(RISCO_PADRAO).toEqual({ vinhaSemana: 3, caiuSemana: 2, diasNovo: 60, novoAlto: 0, novoMedio: 1, tarefaMedio: false });
      for (const raw of [null, undefined, 'lixo', 7, []]) expect(normalizarRisco(raw)).toEqual(RISCO_PADRAO);
    });

    it('campo a campo, dentro dos limites', () => {
      expect(normalizarRisco({ vinhaSemana: 5, caiuSemana: 3, diasNovo: 90, novoAlto: 1, novoMedio: 3, tarefaMedio: true }))
        .toEqual({ vinhaSemana: 5, caiuSemana: 3, diasNovo: 90, novoAlto: 1, novoMedio: 3, tarefaMedio: true });
      expect(normalizarRisco({ vinhaSemana: 7, caiuSemana: 0, diasNovo: 180, novoMedio: 10 }))
        .toMatchObject({ vinhaSemana: 7, caiuSemana: 0, diasNovo: 180, novoMedio: 10 });
      expect(normalizarRisco({ caiuSemana: 1, diasNovo: 14 })).toMatchObject({ caiuSemana: 1, diasNovo: 14 });
    });

    it('fora do limite, quebrado ou de outro tipo: o padrão daquele campo', () => {
      const r = normalizarRisco({ vinhaSemana: 8, caiuSemana: -1, diasNovo: 181, novoAlto: -1, novoMedio: 11, tarefaMedio: 'sim' });
      expect(r).toEqual(RISCO_PADRAO);
      expect(normalizarRisco({ vinhaSemana: 4.5, caiuSemana: ' ', diasNovo: 13 })).toMatchObject({ vinhaSemana: 3, caiuSemana: 2, diasNovo: 60 });
      // Número em texto vale, como a janela do urgente.
      expect(normalizarRisco({ vinhaSemana: '6', diasNovo: '90' })).toMatchObject({ vinhaSemana: 6, diasNovo: 90 });
    });

    it('ordem quebrada: os dois do par voltam ao padrão', () => {
      expect(normalizarRisco({ vinhaSemana: 4, caiuSemana: 4 })).toMatchObject({ vinhaSemana: 3, caiuSemana: 2 });
      expect(normalizarRisco({ vinhaSemana: 2 })).toMatchObject({ vinhaSemana: 3, caiuSemana: 2 });
      expect(normalizarRisco({ novoAlto: 2, novoMedio: 2 })).toMatchObject({ novoAlto: 0, novoMedio: 1 });
      expect(normalizarRisco({ novoAlto: 1 })).toMatchObject({ novoAlto: 0, novoMedio: 1 });
    });
  });
}

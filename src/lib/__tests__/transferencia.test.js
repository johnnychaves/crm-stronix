// Transferência de carteira em lote (src/lib/carteira/transferencia.js): os
// três modos só marcam a lista, e o servidor confere o pedido com as mesmas
// recusas.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  TIPO, TRANSFERENCIA_MAX, DESFAZER_MS, turnosDoAluno, marcarPorTurno, alvosDasFatias,
  marcarPorPorcentagem, problemaDasFatias, problemaDoPedido, resumoDaTransferencia, podeDesfazer, desfazerAte,
} from '../carteira/transferencia.js';
import { horarioQueCostuma } from '../faltosos/fichaPresencas.js';

const HOJE = '2026-12-11';
const dias = (pares) => new Map(pares.map(([d, hora]) => [d, { hora }]));

describe('turno', () => {
  it('não importa nada: a api/ lê o arquivo', () => {
    const src = readFileSync(fileURLToPath(new URL('../carteira/transferencia.js', import.meta.url)), 'utf8');
    expect(src).not.toMatch(/^\s*import\s/m);
  });

  it('menos de 4 presenças com hora dá null', () => {
    expect(turnosDoAluno(dias([['2026-12-10', '07:00'], ['2026-12-09', '07:10'], ['2026-12-08', '07:20']]), HOJE)).toBeNull();
  });

  it('noite é das 18h em diante, e a presença de mais de 90 dias fica fora', () => {
    const d = dias([['2026-12-10', '18:00'], ['2026-12-09', '19:30'], ['2026-12-08', '20:00'], ['2026-12-07', '11:59'], ['2026-08-01', '07:00']]);
    expect(turnosDoAluno(d, HOJE)).toEqual({ turnos: ['noite'], vezes: 4 });
  });

  it('dois turnos fortes entram os dois', () => {
    const d = dias([['2026-12-10', '07:00'], ['2026-12-09', '07:30'], ['2026-12-08', '19:00'], ['2026-12-07', '19:30'], ['2026-12-06', '14:00']]);
    expect(turnosDoAluno(d, HOJE).turnos).toEqual(['manha', 'noite']);
  });

  // A mesma régua da ficha: o turno que a ficha diz é o que a transferência acha.
  it('bate com o "Horário que costuma vir" da ficha', () => {
    const casos = [
      [['2026-12-10', '06:40'], ['2026-12-09', '06:50'], ['2026-12-08', '07:00'], ['2026-12-07', '12:00']],
      [['2026-12-10', '17:59'], ['2026-12-09', '12:00'], ['2026-12-08', '13:00'], ['2026-12-07', '18:00']],
      [['2026-12-10', '07:00'], ['2026-12-09', '13:00'], ['2026-12-08', '19:00'], ['2026-12-07', '22:00'], ['2026-12-06', '09:00']],
      [['2026-12-10', '20:00'], ['2026-12-09', '21:00'], ['2026-12-08', '19:00'], ['2026-12-07', '18:30'], ['2026-09-12', '07:00']],
    ];
    const nome = { manha: 'manhã', tarde: 'tarde', noite: 'noite' };
    for (const c of casos) {
      const ficha = horarioQueCostuma(dias(c), HOJE);
      const t = turnosDoAluno(dias(c), HOJE);
      if (!t.turnos.length) expect(ficha).toBe('Sem um padrão');
      else for (const id of t.turnos) expect(ficha.toLowerCase(), JSON.stringify(c)).toContain(t.turnos.length > 1 ? nome[id] : '');
      if (t.turnos.length === 1) expect(ficha).toMatch(/por volta das/);
    }
  });

  it('marcarPorTurno separa quem costuma vir e quem não tem horário', () => {
    const turno = { a: { turnos: ['noite'] }, b: { turnos: ['manha'] }, c: null };
    const r = marcarPorTurno([{ id: 'a' }, { id: 'b' }, { id: 'c' }], 'noite', (x) => turno[x.id]);
    expect([...r.marcados]).toEqual(['a']);
    expect([...r.semDados]).toEqual(['c']);
  });
});

describe('porcentagem', () => {
  it('o alvo é o inteiro mais perto e nunca passa do total', () => {
    expect(alvosDasFatias(25, [60])).toEqual([15]);
    expect(alvosDasFatias(10, [33, 33])).toEqual([3, 3]);
    expect(alvosDasFatias(3, [50, 50])).toEqual([2, 1]);
    expect(alvosDasFatias(7, [100])).toEqual([7]);
  });

  it('60% de 10 leva 6 e mistura as situações', () => {
    const alunos = Array.from({ length: 10 }, (_, i) => ({ id: `l${i}`, nome: `Aluno ${i}`, sit: i < 5 ? 'em-dia' : 'faltando' }));
    const m = marcarPorPorcentagem(alunos, [{ id: 'bruno', pct: 60 }], (a) => a.sit);
    expect(m.size).toBe(6);
    const faltando = [...m.keys()].filter((id) => Number(id.slice(1)) >= 5).length;
    expect(faltando).toBe(3);
  });

  it('dividida entre duas pessoas e sempre a mesma resposta', () => {
    const alunos = Array.from({ length: 20 }, (_, i) => ({ id: `l${i}`, nome: `N${String(i).padStart(2, '0')}` }));
    const fatias = [{ id: 'b', pct: 50 }, { id: 'c', pct: 30 }];
    const m1 = marcarPorPorcentagem(alunos, fatias);
    const m2 = marcarPorPorcentagem([...alunos].reverse(), fatias);
    expect([...m1.values()].filter((v) => v === 'b')).toHaveLength(10);
    expect([...m1.values()].filter((v) => v === 'c')).toHaveLength(6);
    expect([...m1.entries()]).toEqual([...m2.entries()]);
  });

  it('recusa soma acima de 100%, porcentagem fora da faixa e gente demais', () => {
    expect(problemaDasFatias([])).toBe('Escolha quem recebe.');
    expect(problemaDasFatias([{ pct: 70 }, { pct: 40 }])).toMatch(/passa de 100%/);
    expect(problemaDasFatias([{ pct: 0 }])).toMatch(/de 1% a 100%/);
    expect(problemaDasFatias(Array.from({ length: 6 }, () => ({ pct: 10 })))).toMatch(/no máximo 5/);
    expect(problemaDasFatias([{ pct: 60 }, { pct: 40 }])).toBeNull();
  });
});

describe('o pedido', () => {
  const ok = { tipo: TIPO.PROFESSOR, de: 'p1', itens: [{ leadId: 'l1', para: 'p2' }] };
  it('aceita o pedido certo e recusa o resto', () => {
    expect(problemaDoPedido(ok)).toBeNull();
    expect(problemaDoPedido({ ...ok, tipo: 'x' })).toMatch(/Tipo/);
    expect(problemaDoPedido({ ...ok, de: 'a/b' })).toMatch(/de quem sai/);
    expect(problemaDoPedido({ ...ok, itens: [] })).toMatch(/ao menos um/);
    expect(problemaDoPedido({ ...ok, itens: [{ leadId: 'l1', para: 'p1' }] })).toMatch(/não pode ser quem sai/);
    expect(problemaDoPedido({ ...ok, itens: [{ leadId: 'l1', para: 'p2' }, { leadId: 'l1', para: 'p3' }] })).toMatch(/duas vezes/);
    expect(problemaDoPedido({ ...ok, itens: Array.from({ length: TRANSFERENCIA_MAX + 1 }, (_, i) => ({ leadId: `l${i}`, para: 'p2' })) })).toMatch(/no máximo/);
  });
});

describe('textos e Desfazer', () => {
  it('o resumo diz quantos e para quem, pelo primeiro nome', () => {
    expect(resumoDaTransferencia({ tipo: TIPO.PROFESSOR, deNome: 'Ana Souza', porPessoa: new Map([['Bruno Lima', 25]]) })).toBe('25 alunos de Ana vão para Bruno');
    expect(resumoDaTransferencia({ tipo: TIPO.CONSULTOR, deNome: 'Ana', porPessoa: new Map([['Bruno', 15], ['Carla', 10]]) })).toBe('25 leads de Ana: 15 para Bruno e 10 para Carla');
    expect(resumoDaTransferencia({ tipo: TIPO.PROFESSOR, deNome: 'Ana', porPessoa: new Map([['Bruno', 1]]) })).toBe('1 aluno de Ana vai para Bruno');
  });

  it('desfaz por 24 horas, uma vez só', () => {
    const em = Date.UTC(2026, 11, 11, 12);
    expect(desfazerAte({ em })).toBe(em + DESFAZER_MS);
    expect(podeDesfazer({ em }, em + DESFAZER_MS - 1)).toBe(true);
    expect(podeDesfazer({ em }, em + DESFAZER_MS)).toBe(false);
    expect(podeDesfazer({ em, desfeitaEm: em + 1 }, em + 2)).toBe(false);
    expect(podeDesfazer({ em: { toMillis: () => em } }, em + 1)).toBe(true);
  });
});

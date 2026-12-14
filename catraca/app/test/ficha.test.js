import { describe, expect, it } from 'vitest';
import { lerFicha, montarFichaHtml, treinosParaImprimir } from '../main/ficha.js';

const FICHA = {
  aluno: 'Mariana Souza', professor: 'Lucas Andrade', programa: 'Hipertrofia', inicio: '2026-12-01', atualizadoEm: '2026-12-09T12:00:00Z',
  proximo: 'b', obs: 'Subir a carga da puxada <logo>',
  treinos: [
    { id: 'a', nome: 'Treino A · Pernas', exercicios: [{ nome: 'Agachamento livre', series: '4', reps: '10', carga: '40 kg', descanso: '90 s' }] },
    { id: 'b', nome: 'Treino B · Costas', exercicios: [{ nome: 'Puxada frontal', series: '4', reps: '10-12', carga: '45 kg', descanso: '60 s' }, { nome: '', series: '1', reps: '1' }] },
    { id: 'c', nome: 'Vazio', exercicios: [] },
  ],
};

describe('ficha de treino', () => {
  it('confere a ficha e tira o que está vazio', () => {
    const f = lerFicha(FICHA);
    expect(f.treinos.map((t) => t.id)).toEqual(['a', 'b']);
    expect(f.treinos[1].exercicios).toHaveLength(1);
    expect(lerFicha({ treinos: [] })).toBeNull();
    expect(lerFicha({ ...FICHA, proximo: 'zz' }).proximo).toBe('a');
  });

  it('o cupom leva só o próximo treino, com o texto escapado', () => {
    const html = montarFichaHtml({ ficha: lerFicha(FICHA), academia: 'STRONIX Academia', formato: 'cupom', oQue: 'tudo', impressoEm: new Date('2026-12-14T10:43:00Z') });
    expect(html).toContain('TREINO B · COSTAS');
    expect(html).not.toContain('Agachamento');
    expect(html).toContain('14/12/2026 às 07:43');
    expect(html).toContain('&lt;logo&gt;');
    expect(html).toContain('size: 80mm auto');
  });

  it('a folha A4 leva o programa inteiro quando pedido', () => {
    const f = lerFicha(FICHA);
    expect(treinosParaImprimir(f, 'proximo').map((t) => t.id)).toEqual(['b']);
    const html = montarFichaHtml({ ficha: f, academia: 'X', formato: 'a4', oQue: 'tudo' });
    expect(html).toContain('Agachamento livre');
    expect(html).toContain('PRÓXIMO');
    expect(html).toContain('size: A4');
  });
});

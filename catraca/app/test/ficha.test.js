import { describe, expect, it } from 'vitest';
import { lerFicha, montarFichaHtml, treinoEscolhido, treinoQueConta, treinosParaImprimir } from '../main/ficha.js';
import { opcoesDeImpressao } from '../main/impressao.js';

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

  it('o cupom leva um treino só (o programa inteiro volta ao da vez), com o texto escapado', () => {
    const html = montarFichaHtml({ ficha: lerFicha(FICHA), academia: 'STRONIX Academia', formato: 'cupom', treino: 'tudo', impressoEm: new Date('2026-12-14T10:43:00Z') });
    expect(html).toContain('TREINO B · COSTAS');
    expect(html).not.toContain('Agachamento');
    expect(html).toContain('14/12/2026 às 07:43');
    expect(html).toContain('&lt;logo&gt;');
    // Bug de 14/12/2026: o tamanho de papel pedido no cupom fazia a Epson imprimir metade em branco.
    expect(html).not.toMatch(/size:\s*80mm/);
  });

  it('quem imprime escolhe outro treino; o que a ficha não tem volta ao da vez', () => {
    const f = lerFicha(FICHA);
    const cupom = montarFichaHtml({ ficha: f, academia: 'X', formato: 'cupom', treino: 'a' });
    expect(cupom).toContain('Agachamento livre');
    expect(cupom).not.toContain('Puxada frontal');
    expect(treinoEscolhido(f, 'zz', 'cupom')).toBe('b');
    expect(treinoEscolhido(f, undefined, 'a4')).toBe('b');
    expect(treinoEscolhido(f, 'tudo', 'cupom')).toBe('b');
    expect(treinoEscolhido(f, 'tudo', 'a4')).toBe('tudo');
  });

  it('a folha A4 leva o programa inteiro quando pedido', () => {
    const f = lerFicha(FICHA);
    expect(treinosParaImprimir(f, undefined, 'a4').map((t) => t.id)).toEqual(['b']);
    const html = montarFichaHtml({ ficha: f, academia: 'X', formato: 'a4', treino: 'tudo' });
    expect(html).toContain('Agachamento livre');
    expect(html).toContain('DA VEZ');
    expect(html).toContain('size: A4');
  });

  it('só um treino impresso conta como feito, com a semana e o programa da ficha', () => {
    const PROG = '3F2C8D4E-1A2B-4C3D-8E9F-0A1B2C3D4E5F';
    const base = { ...FICHA, proximo: 't2', semana: 3, programaId: PROG, treinos: [{ ...FICHA.treinos[0], id: 't1' }, { ...FICHA.treinos[1], id: 't2' }] };
    const f = lerFicha(base);
    expect(f.semana).toBe(3);
    expect(f.programaId).toBe(PROG.toLowerCase());
    expect(treinoQueConta(f, 't1', 'cupom')).toEqual({ programaId: PROG.toLowerCase(), semana: 3, dia: 1 });
    expect(treinoQueConta(f, undefined, 'a4')).toEqual({ programaId: PROG.toLowerCase(), semana: 3, dia: 2 });
    expect(treinoQueConta(f, 'tudo', 'a4')).toBeNull();
    // No cupom o programa inteiro vira o treino da vez, e esse conta.
    expect(treinoQueConta(f, 'tudo', 'cupom')?.dia).toBe(2);
    // Ficha guardada antes da semana e do programa existirem não conta.
    expect(treinoQueConta(lerFicha({ ...base, semana: undefined }), 't1', 'cupom')).toBeNull();
    expect(lerFicha({ ...base, programaId: 'x', semana: 0 })).toMatchObject({ programaId: null, semana: null });
  });

  it('o cupom vai para a impressora sem tamanho de papel; a folha vai em A4', () => {
    // Bug de 14/12/2026: com o pageSize sob medida, o driver da Epson punha a ficha no meio do papel.
    expect(opcoesDeImpressao({ formato: 'cupom', impressora: 'EPSON TM-T20X' })).toEqual({
      silent: true, printBackground: true, deviceName: 'EPSON TM-T20X', margins: { marginType: 'none' },
    });
    expect(opcoesDeImpressao({ formato: 'a4', impressora: '' })).toMatchObject({ pageSize: 'A4', deviceName: undefined });
  });
});

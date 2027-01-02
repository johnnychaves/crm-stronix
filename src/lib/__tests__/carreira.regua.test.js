// Os rótulos da régua do placar (src/lib/carreira/regua.js). Bug de 22/12/2026:
// com a mesma meta no Júnior e no Pleno (nota 9,00), os dois nomes saíam um em
// cima do outro.
import { describe, expect, it } from 'vitest';
import { rotulosDaRegua } from '../carreira/regua.js';

const atual = (v, rotulo) => ({ v, texto: 'Júnior', rotulo, tipo: 'atual' });
const proxima = (v, rotulo) => ({ v, texto: 'Pleno', rotulo, tipo: 'proxima' });

describe('os rótulos da régua', () => {
  it('a mesma meta nos dois níveis vira um rótulo só', () => {
    const r = rotulosDaRegua({ marcas: [atual(9, '9,00'), proxima(9, '9,00')], lo: 8, hi: 10, pontas: ['8', '10'] });
    expect(r.rotulos).toEqual([{ texto: 'Júnior e Pleno', rotulo: '9,00', tipo: 'atual', pos: 50, linha: 0 }]);
    expect(r.linhas).toBe(1);
    expect(r.pontas).toEqual(['8', '10']);
  });

  it('metas longe uma da outra ficam na mesma linha', () => {
    const r = rotulosDaRegua({ marcas: [atual(30, '30%'), proxima(70, '70%')], lo: 0, hi: 100 });
    expect(r.rotulos.map((m) => m.linha)).toEqual([0, 0]);
    expect(r.linhas).toBe(1);
  });

  it('metas próximas descem uma linha, a de agora em cima', () => {
    const r = rotulosDaRegua({ marcas: [{ v: 40, texto: 'academia', rotulo: '40%', tipo: 'ref' }, atual(37, '37%'), proxima(43, '43%')], lo: 0, hi: 100 });
    expect(r.rotulos.map((m) => [m.texto, m.linha])).toEqual([['Júnior', 0], ['Pleno', 1], ['academia', 2]]);
    expect(r.linhas).toBe(3);
  });

  it('a ponta sai quando o rótulo ocupa o lugar dela', () => {
    expect(rotulosDaRegua({ marcas: [atual(9.9, '9,90')], lo: 8, hi: 10, pontas: ['8', '10'] }).pontas).toEqual(['8', null]);
    expect(rotulosDaRegua({ marcas: [], lo: 8, hi: 10, pontas: ['8', '10'] })).toEqual({ rotulos: [], linhas: 1, pontas: ['8', '10'] });
  });
});

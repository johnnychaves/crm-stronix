import { describe, it, expect, vi } from 'vitest';
import { crc32, montarZip } from '../zip.js';
import { buscarXmls, resultadoDoZip, zipDoContador } from '../notasDoContador.js';

// Lê de volta um ZIP sem compressão, pelo índice do fim, conferindo cada CRC.
function abrir(bytes) {
  const v = new DataView(bytes.buffer);
  const dec = new TextDecoder('utf-8', { ignoreBOM: true });
  const fim = bytes.length - 22;
  expect(v.getUint32(fim, true)).toBe(0x06054b50);
  let em = v.getUint32(fim + 16, true);
  return Array.from({ length: v.getUint16(fim + 10, true) }, () => {
    expect(v.getUint32(em, true)).toBe(0x02014b50);
    const [crc, tamanho, nomeLen, local] = [v.getUint32(em + 16, true), v.getUint32(em + 24, true), v.getUint16(em + 28, true), v.getUint32(em + 42, true)];
    const nome = dec.decode(bytes.subarray(em + 46, em + 46 + nomeLen));
    expect(v.getUint32(local, true)).toBe(0x04034b50);
    const inicio = local + 30 + v.getUint16(local + 26, true);
    const dados = bytes.subarray(inicio, inicio + tamanho);
    expect(crc32(dados)).toBe(crc);
    em += 46 + nomeLen;
    return [nome, dec.decode(dados)];
  });
}

describe('o ZIP', () => {
  it('a conta do CRC é a do padrão', () => {
    expect(crc32(new TextEncoder().encode('123456789'))).toBe(0xcbf43926);
  });
  it('guarda os textos com acento, e o nome repetido não apaga o outro', () => {
    expect(abrir(montarZip([{ nome: 'ação.xml', texto: '<a>é</a>' }, { nome: 'n.xml', texto: '1' }, { nome: 'n.xml', texto: '2' }])))
      .toEqual([['ação.xml', '<a>é</a>'], ['n.xml', '1'], ['n-2.xml', '2']]);
    expect(abrir(montarZip([]))).toEqual([]);
  });
  it('leva a planilha na frente e os XML na pasta', () => {
    const nota = { status: 'autorizada', valorCentavos: 100, emitirEm: '2026-12-22', emissor: { numero: '9' } };
    const [planilha, xml] = abrir(zipDoContador('2026-12', [nota], [{ nome: 'nfse-9.xml', xml: '<x/>' }]));
    expect(planilha[0]).toBe('notas-fiscais-2026-12.csv');
    expect(planilha[1].startsWith('\uFEFF')).toBe(true);
    expect(planilha[1]).toContain('1,00');
    expect(xml).toEqual(['xml/nfse-9.xml', '<x/>']);
  });
});

describe('buscar os XML do mês', () => {
  const lote = (nomes, extra) => ({ arquivos: nomes.map((nome) => ({ nome, xml: '<x/>' })), faltaram: 0, total: 3, espera: false, acabou: false, ...extra });
  it('segue de lote em lote, espera quando o emissor pede e conta o que faltou', async () => {
    const respostas = [lote(['1'], { proximo: 'a', espera: true }), lote(['2'], { faltaram: 1, proximo: null, acabou: true })];
    const pedir = vi.fn(async () => respostas.shift());
    const esperar = vi.fn(async () => {});
    const andou = [];
    const r = await buscarXmls('2026-12', { pedir, esperar, aoAndar: (f, t) => andou.push([f, t]) });
    expect(pedir.mock.calls).toEqual([['nota-xmls', { mes: '2026-12', depois: null }], ['nota-xmls', { mes: '2026-12', depois: 'a' }]]);
    expect(esperar).toHaveBeenCalledTimes(1);
    expect(andou).toEqual([[1, 3], [3, 3]]);
    expect(r).toMatchObject({ faltaram: 1, arquivos: [{ nome: '1' }, { nome: '2' }] });
  });
  it('desiste quando o emissor não anda', async () => {
    const pedir = vi.fn(async () => lote([], { proximo: null, espera: true }));
    await expect(buscarXmls('2026-12', { pedir, esperar: async () => {} })).rejects.toThrow(/não está respondendo/);
    expect(pedir).toHaveBeenCalledTimes(4);
  });
  it('a frase diz quantos foram e quantos faltaram', () => {
    expect(resultadoDoZip({ arquivos: [1, 2], faltaram: 0 })).toEqual({ ok: true, texto: 'A planilha e 2 XML foram no arquivo.' });
    expect(resultadoDoZip({ arquivos: [1], faltaram: 1 })).toEqual({ ok: false, texto: 'A planilha e 1 XML foram no arquivo. Faltou 1 XML que o emissor não entregou. Baixe de novo mais tarde.' });
    expect(resultadoDoZip({ arquivos: [], faltaram: 3 }).texto).toMatch(/^Só a planilha foi no arquivo\. Faltaram 3/);
  });
});

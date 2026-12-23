// Um ZIP de textos, montado no navegador (as notas do contador). Guarda sem
// comprimir: são arquivos pequenos, e assim não entra pacote novo. Os nomes vão
// em UTF-8. Puro.

const TABELA = Uint32Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let i = 0; i < 8; i += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c;
});
export function crc32(bytes) {
  let c = 0xffffffff;
  for (const b of bytes) c = TABELA[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

const UTF8 = 0x0800;
const VERSAO = 20;

// Os números do cabeçalho, em little-endian: [valor, bytes].
function campos(lista) {
  const v = new DataView(new ArrayBuffer(lista.reduce((s, [, n]) => s + n, 0)));
  let em = 0;
  for (const [valor, n] of lista) {
    if (n === 2) v.setUint16(em, valor, true);
    else v.setUint32(em, valor, true);
    em += n;
  }
  return new Uint8Array(v.buffer);
}

function juntar(partes) {
  const saida = new Uint8Array(partes.reduce((s, p) => s + p.length, 0));
  let em = 0;
  for (const p of partes) {
    saida.set(p, em);
    em += p.length;
  }
  return saida;
}

// `arquivos` é [{ nome, texto }]. Nome repetido ganha "-2", "-3"... antes da
// extensão, para um arquivo não apagar o outro na hora de abrir.
export function montarZip(arquivos, quando = new Date()) {
  const enc = new TextEncoder();
  const hora = (quando.getHours() << 11) | (quando.getMinutes() << 5) | (quando.getSeconds() >> 1);
  const dia = ((quando.getFullYear() - 1980) << 9) | ((quando.getMonth() + 1) << 5) | quando.getDate();
  const usados = new Set();
  const nomeUnico = (nome) => {
    const [, base, ext] = /^(.*?)(\.[^.]*)?$/s.exec(nome);
    let final = nome;
    for (let n = 2; usados.has(final); n += 1) final = `${base}-${n}${ext || ''}`;
    usados.add(final);
    return final;
  };
  const corpo = [];
  const indice = [];
  let posicao = 0;
  for (const a of arquivos) {
    const nome = enc.encode(nomeUnico(a.nome));
    const dados = enc.encode(a.texto);
    // Versão, opções, sem compressão, hora, dia, CRC, tamanhos e o tamanho do nome.
    const comum = [[VERSAO, 2], [UTF8, 2], [0, 2], [hora, 2], [dia, 2], [crc32(dados), 4], [dados.length, 4], [dados.length, 4], [nome.length, 2], [0, 2]];
    const local = juntar([campos([[0x04034b50, 4], ...comum]), nome, dados]);
    corpo.push(local);
    indice.push(campos([[0x02014b50, 4], [VERSAO, 2], ...comum, [0, 2], [0, 2], [0, 2], [0, 4], [posicao, 4]]), nome);
    posicao += local.length;
  }
  const central = juntar(indice);
  return juntar([...corpo, central, campos([[0x06054b50, 4], [0, 2], [0, 2], [arquivos.length, 2], [arquivos.length, 2], [central.length, 4], [posicao, 4], [0, 2]])]);
}

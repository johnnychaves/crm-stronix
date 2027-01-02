// @vitest-environment jsdom
// Importar do Word: o zip lido à mão e o document.xml virando blocos. O .docx
// do teste é montado aqui, com o deflate do Node, como o Word grava.
import { describe, expect, it } from 'vitest';
import { Buffer } from 'node:buffer';
import { deflateRawSync } from 'node:zlib';
import { docxParaBlocos, lerArquivosDoZip, lerDocx } from '../contratoModelos/docx.js';

// Um zip mínimo: cabeçalho local, dado e diretório central de cada arquivo.
function zip(arquivos) {
  const locais = [];
  const centrais = [];
  let offset = 0;
  for (const [nome, texto, comprimir = true] of arquivos) {
    const nomeB = Buffer.from(nome);
    const cru = Buffer.from(texto);
    const dado = comprimir ? deflateRawSync(cru) : cru;
    const metodo = comprimir ? 8 : 0;
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(metodo, 8);
    local.writeUInt32LE(dado.length, 18); local.writeUInt32LE(cru.length, 22); local.writeUInt16LE(nomeB.length, 26);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0); central.writeUInt16LE(metodo, 10);
    central.writeUInt32LE(dado.length, 20); central.writeUInt32LE(cru.length, 24); central.writeUInt16LE(nomeB.length, 28);
    central.writeUInt32LE(offset, 42);
    locais.push(local, nomeB, dado);
    centrais.push(central, nomeB);
    offset += 30 + nomeB.length + dado.length;
  }
  const dir = Buffer.concat(centrais);
  const fim = Buffer.alloc(22);
  fim.writeUInt32LE(0x06054b50, 0); fim.writeUInt16LE(arquivos.length, 8); fim.writeUInt16LE(arquivos.length, 10);
  fim.writeUInt32LE(dir.length, 12); fim.writeUInt32LE(offset, 16);
  const tudo = Buffer.concat([...locais, dir, fim]);
  return tudo.buffer.slice(tudo.byteOffset, tudo.byteOffset + tudo.byteLength);
}

const NS = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';
const DOC = `<?xml version="1.0" encoding="UTF-8"?><w:document ${NS}><w:body>
  <w:p><w:pPr><w:pStyle w:val="Ttulo1"/><w:jc w:val="center"/></w:pPr><w:r><w:t>Contrato de prestação de serviços</w:t></w:r></w:p>
  <w:p><w:pPr><w:jc w:val="both"/></w:pPr>
    <w:r><w:rPr><w:b/></w:rPr><w:t xml:space="preserve">Cláusula 1ª. </w:t></w:r>
    <w:r><w:rPr><w:b w:val="0"/><w:i/></w:rPr><w:t>Do</w:t></w:r><w:r><w:tab/><w:t>objeto</w:t></w:r>
    <w:del><w:r><w:t>apagado</w:t></w:r></w:del>
    <w:ins><w:r><w:rPr><w:u w:val="single"/></w:rPr><w:t xml:space="preserve"> inserido</w:t></w:r></w:ins>
  </w:p>
  <w:p><w:pPr><w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr></w:pPr><w:r><w:t>Musculação</w:t></w:r></w:p>
  <w:p><w:pPr><w:numPr><w:ilvl w:val="0"/><w:numId w:val="2"/></w:numPr></w:pPr><w:r><w:t>Primeiro</w:t></w:r></w:p>
  <w:tbl><w:tr><w:tc><w:p><w:r><w:t>Na tabela</w:t></w:r></w:p></w:tc></w:tr></w:tbl>
  <w:sectPr/>
</w:body></w:document>`;
const NUM = `<?xml version="1.0" encoding="UTF-8"?><w:numbering ${NS}>
  <w:abstractNum w:abstractNumId="10"><w:lvl w:ilvl="0"><w:numFmt w:val="bullet"/></w:lvl></w:abstractNum>
  <w:abstractNum w:abstractNumId="11"><w:lvl w:ilvl="0"><w:numFmt w:val="decimal"/></w:lvl></w:abstractNum>
  <w:num w:numId="1"><w:abstractNumId w:val="10"/></w:num>
  <w:num w:numId="2"><w:abstractNumId w:val="11"/></w:num>
</w:numbering>`;

const ESPERADO = [
  { t: 'h1', a: 'center', c: [{ x: 'Contrato de prestação de serviços' }] },
  { t: 'p', a: 'justify', c: [{ x: 'Cláusula 1ª. ', b: true }, { x: 'Do', i: true }, { x: ' objeto' }, { x: ' inserido', u: true }] },
  { t: 'li', c: [{ x: 'Musculação' }] },
  { t: 'ol', c: [{ x: 'Primeiro' }] },
  { t: 'p', c: [{ x: 'Na tabela' }] },
];

describe('importar do Word', () => {
  it('o document.xml vira blocos com título, marcas, alinhamento, listas e tabela; o texto apagado fica de fora', () => {
    expect(docxParaBlocos(DOC, NUM)).toEqual(ESPERADO);
  });

  it('lê o zip com arquivo comprimido e guardado', async () => {
    const buf = zip([['word/document.xml', DOC], ['word/numbering.xml', NUM, false], ['outro.xml', '<x/>']]);
    const achados = await lerArquivosDoZip(buf, ['word/document.xml', 'word/numbering.xml']);
    expect([...achados.keys()].sort()).toEqual(['word/document.xml', 'word/numbering.xml']);
    expect(await lerDocx(buf)).toEqual(ESPERADO);
  });

  it('arquivo que não é .docx avisa', async () => {
    await expect(lerDocx(new TextEncoder().encode('não sou zip').buffer)).rejects.toMatchObject({ code: 'nao-e-docx' });
    await expect(lerDocx(zip([['outro.xml', '<x/>']]))).rejects.toMatchObject({ code: 'nao-e-docx' });
  });
});

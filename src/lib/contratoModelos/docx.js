// Importar um contrato do Word (.docx) sem biblioteca: o .docx é um zip, e o
// texto mora em word/document.xml. Daqui sai a lista de blocos do modelo
// (documento.js), com título, negrito, itálico, sublinhado, alinhamento e
// listas. Imagem, tabela de estilo, cabeçalho e rodapé do Word ficam de fora.
//
// O zip é lido à mão (diretório central + DecompressionStream 'deflate-raw',
// que o navegador e o Node 22 têm), e o XML pelo DOMParser.
import { normalizarBlocos } from './documento.js';

export const DOCX_MAX_BYTES = 10 * 1024 * 1024;

const u16 = (v, o) => v.getUint16(o, true);
const u32 = (v, o) => v.getUint32(o, true);

async function inflar(bytes) {
  const fluxo = new ReadableStream({ start(c) { c.enqueue(bytes); c.close(); } })
    .pipeThrough(new DecompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(fluxo).arrayBuffer());
}

// Lê do zip só os arquivos pedidos. Devolve um Map nome → texto (UTF-8).
export async function lerArquivosDoZip(buffer, nomes) {
  const bytes = new Uint8Array(buffer);
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let fimDir = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65557); i -= 1) {
    if (u32(v, i) === 0x06054b50) { fimDir = i; break; }
  }
  if (fimDir < 0) throw Object.assign(new Error('Não é um arquivo .docx.'), { code: 'nao-e-docx' });
  const total = u16(v, fimDir + 10);
  let o = u32(v, fimDir + 16);
  const achados = new Map();
  const dec = new TextDecoder('utf-8');
  for (let i = 0; i < total && o + 46 <= bytes.length; i += 1) {
    if (u32(v, o) !== 0x02014b50) break;
    const metodo = u16(v, o + 10);
    const tamanho = u32(v, o + 20);
    const nLen = u16(v, o + 28);
    const eLen = u16(v, o + 30);
    const cLen = u16(v, o + 32);
    const local = u32(v, o + 42);
    const nome = dec.decode(bytes.subarray(o + 46, o + 46 + nLen));
    o += 46 + nLen + eLen + cLen;
    if (!nomes.includes(nome)) continue;
    if (u32(v, local) !== 0x04034b50) continue;
    const inicio = local + 30 + u16(v, local + 26) + u16(v, local + 28);
    const dado = bytes.subarray(inicio, inicio + tamanho);
    if (metodo === 0) achados.set(nome, dec.decode(dado));
    else if (metodo === 8) achados.set(nome, dec.decode(await inflar(dado)));
  }
  return achados;
}

const W = 'w:';
const filhos = (el, nome) => Array.from(el?.childNodes || []).filter((n) => n.nodeName === nome);
const filho = (el, nome) => filhos(el, nome)[0] || null;
const val = (el) => el?.getAttribute(`${W}val`) ?? el?.getAttribute('val') ?? null;
// <w:b/> liga; <w:b w:val="0"/> ou "false" desliga.
const ligado = (el) => Boolean(el) && !['0', 'false', 'none'].includes(String(val(el) ?? '').toLowerCase());

// numbering.xml: numId → formato do primeiro nível ('bullet', 'decimal'...).
export function formatosDasListas(xml) {
  const out = new Map();
  if (!xml) return out;
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  const abstratos = new Map();
  for (const a of Array.from(doc.getElementsByTagName(`${W}abstractNum`))) {
    const nivel0 = filhos(a, `${W}lvl`).find((l) => l.getAttribute(`${W}ilvl`) === '0') || filho(a, `${W}lvl`);
    abstratos.set(a.getAttribute(`${W}abstractNumId`), val(filho(nivel0, `${W}numFmt`)) || 'decimal');
  }
  for (const n of Array.from(doc.getElementsByTagName(`${W}num`))) {
    out.set(n.getAttribute(`${W}numId`), abstratos.get(val(filho(n, `${W}abstractNumId`))) || 'decimal');
  }
  return out;
}

const ESTILO_H1 = /^(title|t[ií]?tulo|heading\s*1|ttulo1|titulo1|t[ií]tulo\s*1)$/i;
const ESTILO_H2 = /^(subtitle|subt[ií]?tulo|heading\s*[2-6]|ttulo[2-6]|titulo[2-6]|t[ií]tulo\s*[2-6])$/i;
const ALINHA = { center: 'center', right: 'right', end: 'right', both: 'justify', distribute: 'justify' };

// As peças de um parágrafo: percorre os runs (também dentro de link, campo,
// inserção controlada e bloco de conteúdo), pulando o texto apagado.
function pecasDoParagrafo(p) {
  const c = [];
  const andar = (el) => {
    for (const n of Array.from(el.childNodes || [])) {
      if (n.nodeType !== 1) continue;
      const nome = n.nodeName;
      if (nome === `${W}del` || nome === `${W}pPr` || nome === `${W}moveFrom`) continue;
      if (nome === `${W}r`) { pecasDoRun(n, c); continue; }
      andar(n);
    }
  };
  andar(p);
  return c;
}

function pecasDoRun(r, c) {
  const rPr = filho(r, `${W}rPr`);
  const marcas = {};
  if (ligado(filho(rPr, `${W}b`))) marcas.b = true;
  if (ligado(filho(rPr, `${W}i`))) marcas.i = true;
  if (ligado(filho(rPr, `${W}u`))) marcas.u = true;
  const caixaAlta = ligado(filho(rPr, `${W}caps`));
  let x = '';
  for (const n of Array.from(r.childNodes || [])) {
    if (n.nodeName === `${W}t`) x += n.textContent || '';
    else if (n.nodeName === `${W}tab`) x += ' ';
    else if (n.nodeName === `${W}br` || n.nodeName === `${W}cr`) x += ' ';
    else if (n.nodeName === `${W}noBreakHyphen`) x += '-';
  }
  if (x) c.push({ x: caixaAlta ? x.toUpperCase() : x, ...marcas });
}

function blocoDoParagrafo(p, listas) {
  const pPr = filho(p, `${W}pPr`);
  const estilo = val(filho(pPr, `${W}pStyle`)) || '';
  const numPr = filho(pPr, `${W}numPr`);
  const alinha = ALINHA[val(filho(pPr, `${W}jc`))];
  let t = 'p';
  if (ESTILO_H1.test(estilo)) t = 'h1';
  else if (ESTILO_H2.test(estilo)) t = 'h2';
  else if (numPr || /^(list\s*paragraph|par[aá]grafo\s*da\s*lista|pargrafodalista)$/i.test(estilo)) {
    const numId = val(filho(numPr, `${W}numId`));
    if (numId && numId !== '0') t = listas.get(numId) === 'bullet' ? 'li' : 'ol';
  }
  const bloco = { t, c: pecasDoParagrafo(p) };
  if (alinha) bloco.a = alinha;
  return bloco;
}

// document.xml (e numbering.xml, opcional) → blocos do modelo.
export function docxParaBlocos(documentXml, numberingXml = null) {
  const doc = new DOMParser().parseFromString(documentXml, 'application/xml');
  if (doc.getElementsByTagName('parsererror').length) {
    throw Object.assign(new Error('O arquivo do Word está corrompido.'), { code: 'docx-invalido' });
  }
  const corpo = doc.getElementsByTagName(`${W}body`)[0];
  if (!corpo) throw Object.assign(new Error('O arquivo do Word está vazio.'), { code: 'docx-vazio' });
  const listas = formatosDasListas(numberingXml);
  const blocos = [];
  const andar = (el) => {
    for (const n of Array.from(el.childNodes || [])) {
      if (n.nodeType !== 1) continue;
      if (n.nodeName === `${W}p`) blocos.push(blocoDoParagrafo(n, listas));
      else if (n.nodeName === `${W}tbl` || n.nodeName === `${W}tr` || n.nodeName === `${W}tc` || n.nodeName === `${W}sdt` || n.nodeName === `${W}sdtContent`) andar(n);
    }
  };
  andar(corpo);
  return normalizarBlocos(blocos);
}

// O arquivo inteiro: lê o zip e monta os blocos.
export async function lerDocx(buffer) {
  if (buffer.byteLength > DOCX_MAX_BYTES) throw Object.assign(new Error('O arquivo passa de 10 MB.'), { code: 'grande' });
  const arquivos = await lerArquivosDoZip(buffer, ['word/document.xml', 'word/numbering.xml']);
  const xml = arquivos.get('word/document.xml');
  if (!xml) throw Object.assign(new Error('Não achamos o texto dentro do arquivo. Ele é mesmo um .docx?'), { code: 'nao-e-docx' });
  return docxParaBlocos(xml, arquivos.get('word/numbering.xml') || null);
}

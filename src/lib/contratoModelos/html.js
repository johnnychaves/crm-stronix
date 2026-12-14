// A ponte entre os blocos do modelo (documento.js) e o texto editável do
// editor (contentEditable). O editor desenha os blocos com tags simples e
// volta a ler o que a pessoa escreveu; tudo o que não é parágrafo, título,
// lista, negrito, itálico, sublinhado, alinhamento ou campo se perde na volta,
// de propósito.
import { nomeDoCampo } from './campos.js';
import { normalizarBlocos } from './documento.js';

// A classe da etiqueta do campo no editor (a mesma da prévia sem dados).
export const CLASSE_DO_CAMPO = 'modelo-campo';

export function etiquetaDoCampo(doc, id) {
  const span = doc.createElement('span');
  span.setAttribute('data-campo', id);
  span.setAttribute('contenteditable', 'false');
  span.className = CLASSE_DO_CAMPO;
  span.textContent = nomeDoCampo(id);
  return span;
}

function comMarcas(doc, peca, no) {
  let atual = no;
  if (peca.u) { const e = doc.createElement('u'); e.appendChild(atual); atual = e; }
  if (peca.i) { const e = doc.createElement('em'); e.appendChild(atual); atual = e; }
  if (peca.b) { const e = doc.createElement('strong'); e.appendChild(atual); atual = e; }
  return atual;
}

function preencherBloco(doc, el, bloco) {
  if (bloco.a) el.style.textAlign = bloco.a;
  for (const p of bloco.c) {
    const no = p.k ? etiquetaDoCampo(doc, p.k) : doc.createTextNode(p.x);
    el.appendChild(comMarcas(doc, p, no));
  }
  // Bloco vazio precisa de um <br> para o cursor caber nele.
  if (!bloco.c.length) el.appendChild(doc.createElement('br'));
}

// Troca o conteúdo do contêiner pelos blocos.
export function desenharBlocos(container, blocos) {
  const doc = container.ownerDocument;
  container.replaceChildren();
  let lista = null;
  for (const b of blocos.length ? blocos : [{ t: 'p', c: [] }]) {
    if (b.t === 'li' || b.t === 'ol') {
      const tag = b.t === 'li' ? 'UL' : 'OL';
      if (!lista || lista.tagName !== tag) { lista = doc.createElement(tag); container.appendChild(lista); }
      const li = doc.createElement('li');
      preencherBloco(doc, li, b);
      lista.appendChild(li);
      continue;
    }
    lista = null;
    const el = doc.createElement(b.t === 'h1' ? 'h1' : b.t === 'h2' ? 'h2' : 'p');
    preencherBloco(doc, el, b);
    container.appendChild(el);
  }
}

const BLOCO = new Set(['P', 'DIV', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'LI', 'BLOCKQUOTE', 'SECTION', 'ARTICLE', 'HEADER', 'FOOTER', 'PRE']);
// O que nunca é texto do contrato.
const IGNORAR = new Set(['SCRIPT', 'STYLE', 'TEMPLATE', 'NOSCRIPT', 'IFRAME', 'OBJECT', 'SVG', 'svg', 'HEAD', 'TITLE', 'META', 'LINK']);
const tipoDaTag = (tag, pai) => {
  if (tag === 'H1') return 'h1';
  if (/^H[2-6]$/.test(tag)) return 'h2';
  if (tag === 'LI') return pai === 'OL' ? 'ol' : 'li';
  return 'p';
};
const alinhamento = (el) => {
  const a = (el.style?.textAlign || el.getAttribute?.('align') || '').toLowerCase();
  if (a === 'center' || a === 'right' || a === 'justify') return a;
  return undefined;
};

function marcasDoElemento(el, herdadas) {
  const m = { ...herdadas };
  const tag = el.tagName;
  if (tag === 'B' || tag === 'STRONG') m.b = true;
  if (tag === 'I' || tag === 'EM') m.i = true;
  if (tag === 'U') m.u = true;
  const s = el.style;
  if (s) {
    const peso = s.fontWeight;
    if (peso === 'bold' || Number(peso) >= 600) m.b = true;
    if (peso === 'normal' || (Number(peso) && Number(peso) < 600)) delete m.b;
    if (s.fontStyle === 'italic') m.i = true;
    if (/underline/.test(s.textDecoration || s.textDecorationLine || '')) m.u = true;
  }
  return m;
}

// Lê o contêiner de volta como blocos.
export function lerBlocos(container) {
  const blocos = [];
  let atual = null;
  const novo = (t, a) => { atual = { t, c: [] }; if (a) atual.a = a; blocos.push(atual); return atual; };
  const garantir = () => atual || novo('p');

  const inline = (no, marcas) => {
    if (no.nodeType === 3) { if (no.nodeValue) garantir().c.push({ x: no.nodeValue, ...marcas }); return; }
    if (no.nodeType !== 1) return;
    const el = no;
    if (IGNORAR.has(el.tagName)) return;
    const campo = el.getAttribute('data-campo');
    if (campo) { garantir().c.push({ k: campo, ...marcas }); return; }
    if (el.tagName === 'BR') {
      // Quebra de linha dentro de um bloco abre outro do mesmo tipo.
      const anterior = garantir();
      novo(anterior.t === 'h1' || anterior.t === 'h2' ? 'p' : anterior.t, anterior.a);
      return;
    }
    if (BLOCO.has(el.tagName) || el.tagName === 'UL' || el.tagName === 'OL') { bloco(el, marcas, null); return; }
    const m = marcasDoElemento(el, marcas);
    for (const f of Array.from(el.childNodes)) inline(f, m);
  };

  const bloco = (el, marcas, pai) => {
    if (el.tagName === 'UL' || el.tagName === 'OL') {
      for (const f of Array.from(el.childNodes)) {
        if (f.nodeType === 1 && f.tagName === 'LI') bloco(f, marcas, el.tagName);
        else if (f.nodeType === 1 && (f.tagName === 'UL' || f.tagName === 'OL')) bloco(f, marcas, null);
      }
      atual = null;
      return;
    }
    novo(tipoDaTag(el.tagName, pai), alinhamento(el) || (pai ? alinhamento(el.parentElement) : undefined));
    const m = marcasDoElemento(el, marcas);
    for (const f of Array.from(el.childNodes)) inline(f, m);
    // Um <br> no fim do bloco é só o lugar do cursor: não abre linha nova.
    const ultimo = blocos[blocos.length - 1];
    if (ultimo !== undefined && ultimo.c.length === 0 && blocos.length > 1 && el.lastChild?.nodeName === 'BR') blocos.pop();
    atual = null;
  };

  for (const f of Array.from(container.childNodes)) {
    if (f.nodeType === 1 && (BLOCO.has(f.tagName) || f.tagName === 'UL' || f.tagName === 'OL')) bloco(f, {}, null);
    else inline(f, {});
  }
  return normalizarBlocos(blocos);
}

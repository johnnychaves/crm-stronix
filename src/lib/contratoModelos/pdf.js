// Importar um contrato em PDF: o pdf.js (carregado só quando a pessoa escolhe
// um PDF) devolve os pedaços de texto de cada página com a posição; aqui eles
// viram linhas e parágrafos, e o textoParaBlocos faz o resto. PDF não guarda
// parágrafo nem negrito de um jeito confiável, então o resultado pede uma
// conferida (a tela avisa). PDF escaneado (só imagem) não tem texto.
import { textoParaBlocos } from './documento.js';

export const PDF_MAX_BYTES = 15 * 1024 * 1024;

// itens: [{ str, transform: [a, b, c, d, x, y], height }] de uma página.
// Junta os pedaços da mesma altura numa linha e separa parágrafo quando o
// espaço entre duas linhas passa de 1,6 vez a altura da letra. Número de
// página sozinho na linha sai.
export function textoDaPagina(itens) {
  const pedacos = (itens || [])
    .filter((it) => typeof it?.str === 'string' && Array.isArray(it.transform))
    .map((it) => ({ s: it.str, x: it.transform[4], y: it.transform[5], w: Number(it.width) || 0, h: Math.abs(it.height || it.transform[3] || 10) }));
  const linhas = [];
  for (const p of pedacos.sort((a, b) => b.y - a.y || a.x - b.x)) {
    const atual = linhas[linhas.length - 1];
    if (atual && Math.abs(atual.y - p.y) <= Math.max(2, p.h * 0.4)) atual.itens.push(p);
    else linhas.push({ y: p.y, h: p.h, itens: [p] });
  }
  const out = [];
  let anterior = null;
  for (const l of linhas) {
    // Dois pedaços com um vão entre eles levam um espaço (o pdf.js nem sempre
    // manda o espaço como pedaço próprio).
    let texto = '';
    let fimAnterior = null;
    for (const p of l.itens.sort((a, b) => a.x - b.x)) {
      if (fimAnterior != null && p.x - fimAnterior > p.h * 0.15 && !/\s$/.test(texto) && !/^\s/.test(p.s)) texto += ' ';
      texto += p.s;
      fimAnterior = p.w ? p.x + p.w : null;
    }
    texto = texto.replace(/\s+/g, ' ').trim();
    if (!texto || /^(p[áa]gina\s+)?\d+(\s*(de|\/)\s*\d+)?$/i.test(texto)) continue;
    if (anterior && anterior.y - l.y > Math.max(anterior.h, l.h) * 1.6) out.push('');
    out.push(texto);
    anterior = l;
  }
  return out.join('\n');
}

export async function lerPdf(buffer) {
  if (buffer.byteLength > PDF_MAX_BYTES) throw Object.assign(new Error('O arquivo passa de 15 MB.'), { code: 'grande' });
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  if (!pdfjs.GlobalWorkerOptions.workerSrc) {
    pdfjs.GlobalWorkerOptions.workerSrc = (await import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url')).default;
  }
  const pdf = await pdfjs.getDocument({ data: new Uint8Array(buffer), isEvalSupported: false }).promise;
  const paginas = [];
  for (let i = 1; i <= pdf.numPages; i += 1) {
    const pagina = await pdf.getPage(i);
    const conteudo = await pagina.getTextContent();
    paginas.push(textoDaPagina(conteudo.items));
  }
  await pdf.destroy();
  const texto = paginas.join('\n\n').trim();
  if (!texto) throw Object.assign(new Error('Esse PDF não tem texto para copiar (deve ser uma imagem escaneada). Use o arquivo do Word ou cole o texto.'), { code: 'pdf-sem-texto' });
  return textoParaBlocos(texto);
}

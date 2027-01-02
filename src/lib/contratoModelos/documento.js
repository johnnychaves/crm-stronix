// O texto de um modelo de contrato, gravado como uma lista de blocos e não
// como HTML: o que vai para o banco é só o que o editor sabe desenhar, então
// nada colado de fora (script, estilo, imagem) chega à página de assinatura.
//
//   bloco = { t, a?, c }
//     t: 'p' (parágrafo), 'h1' (título), 'h2' (subtítulo), 'li' (item com
//        marcador) ou 'ol' (item numerado; os 'ol' seguidos são uma lista)
//     a: 'center', 'right' ou 'justify' (ausente é à esquerda)
//     c: as peças, na ordem
//   peça = { x: texto, b?, i?, u? } ou { k: id do campo, b?, i?, u? }
//
// Puro e sem pacote (a etapa 2 monta o documento no servidor).
import { CAMPOS_EM_REAIS, ehCampo, faltaTexto, nomeDoCampo } from './campos.js';

export const TIPOS_DE_BLOCO = Object.freeze(['p', 'h1', 'h2', 'li', 'ol']);
export const ALINHAMENTOS = Object.freeze(['center', 'right', 'justify']);
export const BLOCOS_MAX = 1500;
export const PECA_MAX = 4000;
export const NOME_MAX = 120;

const MARCAS = ['b', 'i', 'u'];
const marcasDe = (p) => Object.fromEntries(MARCAS.filter((m) => p?.[m] === true).map((m) => [m, true]));
const mesmasMarcas = (a, b) => MARCAS.every((m) => Boolean(a[m]) === Boolean(b[m]));

export const blocoVazio = () => ({ t: 'p', c: [] });

// Limpa o que chega do editor, da importação ou do banco: tipo e alinhamento
// conhecidos, campo conhecido (o desconhecido vira o texto do id, para não
// sumir sem aviso), texto sem caractere de controle, peças vizinhas iguais
// juntas, no máximo uma linha vazia seguida e nada vazio nas pontas.
export function normalizarBlocos(raw) {
  const lista = Array.isArray(raw) ? raw : [];
  const out = [];
  for (const b of lista) {
    if (out.length >= BLOCOS_MAX) break;
    if (!b || typeof b !== 'object') continue;
    const t = TIPOS_DE_BLOCO.includes(b.t) ? b.t : 'p';
    const c = [];
    for (const p of Array.isArray(b.c) ? b.c : []) {
      if (!p || typeof p !== 'object') continue;
      const marcas = marcasDe(p);
      if (typeof p.k === 'string') {
        if (ehCampo(p.k)) { c.push({ k: p.k, ...marcas }); continue; }
        juntar(c, `[${p.k.slice(0, 60)}]`, marcas);
        continue;
      }
      if (typeof p.x === 'string') juntar(c, limpar(p.x), marcas);
    }
    const bloco = { t, c };
    if (ALINHAMENTOS.includes(b.a)) bloco.a = b.a;
    const vazio = c.length === 0;
    if (vazio && (out.length === 0 || ehVazio(out[out.length - 1]))) continue;
    out.push(bloco);
  }
  while (out.length && ehVazio(out[out.length - 1])) out.pop();
  return out;
}

function limpar(s) {
  // eslint-disable-next-line no-control-regex
  return s.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').replace(/[\r\n\t]+/g, ' ').replace(/\u00a0/g, ' ');
}

function juntar(c, x, marcas) {
  if (!x) return;
  const ultima = c[c.length - 1];
  if (ultima && typeof ultima.x === 'string' && mesmasMarcas(ultima, marcas) && ultima.x.length + x.length <= PECA_MAX) {
    ultima.x += x;
    return;
  }
  for (let i = 0; i < x.length; i += PECA_MAX) c.push({ x: x.slice(i, i + PECA_MAX), ...marcas });
}

const ehVazio = (b) => !b.c.length || b.c.every((p) => typeof p.x === 'string' && !p.x.trim());

// O documento sem nenhum texto de verdade (só linhas vazias).
export const documentoVazio = (blocos) => !(blocos || []).some((b) => !ehVazio(b));

// Os campos que o documento usa, na ordem em que aparecem, sem repetir.
export function camposUsados(blocos) {
  const vistos = [];
  for (const b of blocos || []) for (const p of b.c || []) if (p.k && !vistos.includes(p.k)) vistos.push(p.k);
  return vistos;
}

// Os campos usados que não têm valor (null) para esse aluno e esse contrato.
export const camposQueFaltam = (blocos, valores) => camposUsados(blocos).filter((k) => valores?.[k] == null);

// O documento com os campos trocados pelos valores. Cada peça de campo vira
// { x, k, falta } para quem desenha poder marcar o dado e o que falta.
export function preencherBlocos(blocos, valores) {
  return (blocos || []).map((b) => ({
    ...b,
    c: (b.c || []).map((p) => {
      if (!p.k) return p;
      const v = valores?.[p.k];
      return v == null ? { ...p, x: faltaTexto(p.k), falta: true } : { ...p, x: v };
    }),
  }));
}

// O texto corrido, para a contagem e para quem copia. Sem valores, o campo
// sai como [Nome do aluno].
export function blocosParaTexto(blocos, valores = null) {
  let n = 0;
  return (blocos || []).map((b) => {
    n = b.t === 'ol' ? n + 1 : 0;
    const corpo = (b.c || []).map((p) => {
      if (!p.k) return p.x;
      if (!valores) return `[${nomeDoCampo(p.k)}]`;
      return valores[p.k] ?? faltaTexto(p.k);
    }).join('');
    if (b.t === 'li') return `• ${corpo}`;
    if (b.t === 'ol') return `${n}. ${corpo}`;
    return corpo;
  }).join('\n');
}

export const contarPalavras = (blocos) => (blocosParaTexto(blocos).match(/\S+/g) || []).length;

// ---------- Texto colado (e o texto tirado do PDF) ----------

const LISTA_RE = /^\s*[•●▪◦\-–*]\s+/;
const CLAUSULA_RE = /^((?:CL[ÁA]USULA|Cl[áa]usula)\s+[^.:]{1,24}[.:–-](?:\s*[^.:]{1,70}[.:])?)/;

// Uma linha só em maiúsculas, curta e sem ponto no fim é um título.
function ehTitulo(linha) {
  const s = linha.trim();
  if (s.length < 4 || s.length > 90 || /[.;,]$/.test(s)) return false;
  const letras = s.replace(/[^A-Za-zÀ-ÿ]/g, '');
  return letras.length >= 4 && letras === letras.toUpperCase() && /[A-ZÀ-Þ]/.test(letras);
}

// O texto vira blocos: linha em branco separa parágrafos; dentro de um
// parágrafo as quebras de linha viram espaço (o texto do PDF quebra no fim de
// cada linha), menos antes de item de lista, título ou cláusula. O começo
// "Cláusula 1ª. Do objeto." fica em negrito.
export function textoParaBlocos(texto) {
  const linhas = String(texto ?? '').replace(/\r\n?/g, '\n').split('\n');
  const blocos = [];
  let atual = null;
  const fechar = () => { if (atual) blocos.push(atual); atual = null; };
  for (const bruta of linhas) {
    const linha = bruta.replace(/\t/g, ' ').replace(/ {2,}/g, ' ').trim();
    if (!linha) { fechar(); continue; }
    if (LISTA_RE.test(linha)) {
      fechar();
      atual = { t: 'li', c: [{ x: linha.replace(LISTA_RE, '') }] };
      continue;
    }
    if (ehTitulo(linha)) {
      fechar();
      blocos.push({ t: blocos.length === 0 ? 'h1' : 'h2', ...(blocos.length === 0 ? { a: 'center' } : {}), c: [{ x: linha }] });
      continue;
    }
    if (CLAUSULA_RE.test(linha) || /^\d+(\.\d+)*[.)]\s+\S/.test(linha)) fechar();
    if (atual) {
      const ultima = atual.c[atual.c.length - 1];
      // Palavra partida com hífen no fim da linha do PDF: junta sem espaço.
      if (/[a-zà-ÿ]-$/.test(ultima.x) && /^[a-zà-ÿ]/.test(linha)) ultima.x = ultima.x.slice(0, -1) + linha;
      else ultima.x += ` ${linha}`;
    } else {
      atual = { t: 'p', c: [{ x: linha }] };
    }
  }
  fechar();
  return normalizarBlocos(blocos.map(negritoDaClausula));
}

function negritoDaClausula(b) {
  if (b.t !== 'p' || b.c.length !== 1 || typeof b.c[0].x !== 'string') return b;
  const m = b.c[0].x.match(CLAUSULA_RE);
  if (!m) return b;
  const resto = b.c[0].x.slice(m[1].length);
  return { ...b, c: [{ x: m[1], b: true }, ...(resto ? [{ x: resto }] : [])] };
}

// ---------- Linhas para preencher ("______") ----------

// "______", "........", "___/___/_____", "___.___.___-__" e "…………". O traço curto ("__") fica.
// A data por extenso em branco ("____ de ________ de ____") é uma lacuna só.
const DATA_POR_EXTENSO_RE = /_{2,}\s+de\s+_{2,}(?:\s+de\s+_{2,})?/;
const LACUNA_RE = /_{2,}\s+de\s+_{2,}(?:\s+de\s+_{2,})?|_{3,}(?:\s*[./-]\s*_{2,}){0,3}|\.{5,}|…{2,}/g;

// Palavras antes da linha e o campo que ela pede. Vale a palavra mais perto da
// linha: em "CPF ______, residente em ______" a primeira é CPF e a segunda é
// endereço.
const PISTAS = [
  [/cnpj/, 'academia.cnpj'],
  [/raz[aã]o social|contratada/, 'academia.razaoSocial'],
  [/cpf/, 'aluno.cpf'],
  [/\brg\b|identidade/, 'aluno.rg'],
  [/nascid|nascimento/, 'aluno.nascimento'],
  [/e-?mail/, 'aluno.email'],
  [/telefone|celular|whats/, 'aluno.whatsapp'],
  [/residente|domiciliad|endere[cç]o|\brua\b/, 'aluno.endereco'],
  [/valor total|valor de|valor do contrato|r\$/, 'contrato.valorTotal'],
  [/mensal|por m[eê]s/, 'contrato.valorMes'],
  [/\bplano\b/, 'contrato.plano'],
  [/modalidade/, 'contrato.modalidades'],
  [/in[ií]cio|a partir de|vig[eê]ncia de/, 'contrato.inicio'],
  [/t[eé]rmino|\bfim\b|encerra/, 'contrato.fim'],
  [/prazo|per[ií]odo|dura[cç][aã]o/, 'contrato.duracao'],
  [/respons[aá]vel/, 'responsavel.nome'],
  [/contratante|aluno|aluna|\bnome\b|\bsr\.?|\bsra\.?|\beu\b/, 'aluno.nome'],
  [/cidade|munic[ií]pio/, 'academia.cidade'],
  [/\bdata\b/, 'data.hoje'],
];

export function sugestaoDaLacuna(antes) {
  const s = String(antes ?? '').toLowerCase().slice(-48);
  let melhor = null;
  let fim = -1;
  for (const [re, campo] of PISTAS) {
    const g = new RegExp(re.source, 'g');
    let m;
    while ((m = g.exec(s))) {
      const f = m.index + m[0].length;
      if (f > fim) { fim = f; melhor = campo; }
      if (m[0].length === 0) g.lastIndex += 1;
    }
  }
  return melhor;
}

// Acha as linhas para preencher nos blocos importados. Devolve os blocos com
// cada linha numa peça { lac: n, x: a linha } e a lista { n, antes, sugestao }
// para a pessoa conferir antes de criar o modelo.
export function marcarLacunas(blocos) {
  const lacunas = [];
  const out = (blocos || []).map((b) => {
    const c = [];
    let antes = '';
    for (const p of b.c || []) {
      if (typeof p.x !== 'string') { c.push(p); antes = ''; continue; }
      let ultimo = 0;
      for (const m of p.x.matchAll(LACUNA_RE)) {
        const trecho = p.x.slice(ultimo, m.index);
        if (trecho) c.push({ ...p, x: trecho });
        antes = (antes + trecho).slice(-60);
        const n = lacunas.length;
        lacunas.push({ n, antes: antes.trim(), sugestao: DATA_POR_EXTENSO_RE.test(m[0]) ? 'data.hoje' : sugestaoDaLacuna(antes) });
        c.push({ lac: n, x: m[0], ...marcasDe(p) });
        antes = '';
        ultimo = m.index + m[0].length;
      }
      const resto = p.x.slice(ultimo);
      if (resto) { c.push({ ...p, x: resto }); antes = (antes + resto).slice(-60); }
    }
    return { ...b, c };
  });
  return { blocos: out, lacunas };
}

// Troca cada linha marcada pelo campo escolhido (escolhas[n] é o id do campo
// ou null para deixar a linha como está). O "R$ " antes de um campo em reais
// sai, porque o valor já vem com ele.
export function aplicarLacunas(blocos, escolhas = {}) {
  return normalizarBlocos((blocos || []).map((b) => {
    const c = [];
    for (const p of b.c || []) {
      if (p.lac === undefined) { c.push({ ...p }); continue; }
      const campo = escolhas[p.lac];
      if (!ehCampo(campo)) { c.push({ ...marcasDe(p), x: p.x }); continue; }
      const anterior = c[c.length - 1];
      if (CAMPOS_EM_REAIS.includes(campo) && anterior && typeof anterior.x === 'string') {
        anterior.x = anterior.x.replace(/R\$\s*$/, '');
      }
      c.push({ k: campo, ...marcasDe(p) });
    }
    return { ...b, c };
  }));
}

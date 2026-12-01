// As fotos da catraca: o endereço que o servidor aceita baixar, o download com
// limites e a decisão de gravar. Sem Firestore nem Storage: o handler
// (_catracaFotos.js) lê e grava.
//
// O servidor só baixa do armazenamento da Next Fit (Oracle Cloud em São Paulo,
// bucket nextfitprod), com https, sem seguir redirecionamento, em até 5 s e até
// 2 MB, e só se o arquivo começar como JPEG. Assim uma chave vazada não consegue
// apontar o servidor para um endereço interno nem fazê-lo baixar qualquer coisa.
import { invalidData } from './_zapLead.js';
import { CATRACA_MENSAGENS as MSG, MAXIMOS } from './_catracaMensagens.js';

export const MAX_FOTO_BYTES = 2 * 1024 * 1024;
export const TEMPO_FOTO_MS = 5000;
// O prazo do pedido inteiro: a função da Vercel morre aos 30 s, e um download
// que começa antes do prazo leva no máximo os 5 s dele.
export const PRAZO_LOTE_MS = 20000;
const MAX_URL = 2048;
const HOST_RE = /^[a-z0-9]{6,40}\.compat\.objectstorage\.sa-saopaulo-\d\.oraclecloud\.com$/;

export const ORIGEM_DA_FOTO = Object.freeze({ perfil: 'nextfit-perfil', facial: 'nextfit-facial' });

export function enderecoPermitido(texto) {
  if (typeof texto !== 'string' || texto.length > MAX_URL) return false;
  let url;
  try {
    url = new URL(texto);
  } catch {
    return false;
  }
  return url.protocol === 'https:' && !url.username && !url.password && url.port === ''
    && HOST_RE.test(url.hostname) && url.pathname.startsWith('/nextfitprod/');
}

export const ehJpeg = (bytes) => bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;

// Devolve { ok: true, bytes } ou { ok: false, motivo }, sem lançar.
export async function baixarJpeg(url, { fetch = globalThis.fetch } = {}) {
  let res;
  try {
    res = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(TEMPO_FOTO_MS) });
  } catch {
    return { ok: false, motivo: 'rede' };
  }
  if (res.status !== 200 || !res.body) return { ok: false, motivo: 'resposta' };
  if (Number(res.headers.get('content-length')) > MAX_FOTO_BYTES) return { ok: false, motivo: 'grande' };
  const partes = [];
  let total = 0;
  try {
    const leitor = res.body.getReader();
    for (;;) {
      const { done, value } = await leitor.read();
      if (done) break;
      total += value.length;
      if (total > MAX_FOTO_BYTES) {
        await leitor.cancel().catch(() => {});
        return { ok: false, motivo: 'grande' };
      }
      partes.push(value);
    }
  } catch {
    return { ok: false, motivo: 'rede' };
  }
  const bytes = Buffer.concat(partes);
  return ehJpeg(bytes) ? { ok: true, bytes } : { ok: false, motivo: 'nao-jpeg' };
}

// 'gravar', ou o motivo de não gravar. A foto posta à mão (photoSource
// 'manual', ou foto sem origem nenhuma, de antes deste PR) nunca é trocada, e a
// remoção à mão também marca 'manual'. A de perfil troca a facial; a facial
// nunca troca a de perfil.
export function decidirFoto({ lead, url, origem, usarFotoFacial }) {
  if (origem === 'facial' && !usarFotoFacial) return 'facial-desligada';
  if (lead.photoSource === 'manual' || (lead.photoUrl && !lead.photoSource)) return 'foto-manual';
  if (lead.photoSourceUrl === url) return 'igual';
  if (origem === 'facial' && lead.photoUrl && lead.photoSource === ORIGEM_DA_FOTO.perfil) return 'ja-tem-perfil';
  return 'gravar';
}

const idValido = (n) => Number.isInteger(n) && n >= 1 && n <= 2147483647;

// O pedido catraca-fotos. O lote fora do formato é recusado inteiro (o programa
// nunca o manda); endereço fora da lista é decidido item a item, no handler.
export function lerFotos(body) {
  const lista = body?.fotos;
  const recusa = { refusal: invalidData('fotos', MSG.fotos) };
  if (!Array.isArray(lista) || lista.length === 0 || lista.length > MAXIMOS.fotos) return recusa;
  const vistos = new Set();
  const saida = [];
  for (const f of lista) {
    if (!idValido(f?.idCliente) || vistos.has(f.idCliente)) return recusa;
    if (typeof f.url !== 'string' || !f.url || f.url.length > MAX_URL) return recusa;
    if (!Object.hasOwn(ORIGEM_DA_FOTO, f.origem)) return recusa;
    vistos.add(f.idCliente);
    saida.push({ idCliente: f.idCliente, url: f.url, origem: f.origem });
  }
  return { value: saida };
}

// Objeto próprio, ao lado do avatar.jpg da ficha: a foto da catraca nunca
// sobrescreve o arquivo de uma foto posta à mão, nem a URL dela.
export const caminhoDaFoto = (tenantId, leadId) => `tenants/${tenantId}/leads/${leadId}/avatar-nextfit.jpg`;

export const urlDeDownload = (bucket, caminho, token) =>
  `https://firebasestorage.googleapis.com/v0/b/${bucket}/o/${encodeURIComponent(caminho)}?alt=media&token=${token}`;

// As fotos das postagens do Feed: diminuídas no navegador (lado maior até
// 1600 px, JPEG) antes de subir para o Storage da academia, em
// tenants/<academia>/feed/<postagem>/<carimbo>-<n>.jpg. O documento guarda o
// link de download (com token, que o app do aluno usa sem login no Firebase)
// e o caminho, para apagar depois. A regra do Storage está em
// docs/superpowers/specs/2026-12-18-feed-da-academia-storage.rules.
import { ref, uploadBytes, getDownloadURL, deleteObject } from 'firebase/storage';
import { loadBitmap } from '../leadPhoto.js';

export const FOTO_TIPOS = Object.freeze(['image/jpeg', 'image/png', 'image/webp']);
export const FOTO_MAX_ENTRADA = 20 * 1024 * 1024;
export const FOTO_LADO_MAX = 1600;
// A regra do Storage recusa acima disso.
export const FOTO_MAX_BYTES = 1536 * 1024;

export function problemaDaFoto(file) {
  if (!file) return 'Escolha uma foto.';
  if (!FOTO_TIPOS.includes(file.type)) return 'Use foto em JPG, PNG ou WebP.';
  if (file.size > FOTO_MAX_ENTRADA) return 'A foto passa de 20 MB.';
  return null;
}

// A escala que faz o lado maior caber em 1600 px, sem aumentar foto pequena.
export const escalaDaFoto = (w, h) => Math.min(1, FOTO_LADO_MAX / Math.max(w, h));

export const caminhoDaFoto = (tenantId, postagemId, n, carimbo = Date.now().toString(36)) =>
  `tenants/${tenantId}/feed/${postagemId}/${carimbo}-${n}.jpg`;

// O caminho só vale dentro da pasta do Feed desta academia.
export const caminhoDoFeed = (path, tenantId) =>
  typeof path === 'string' && path.startsWith(`tenants/${tenantId}/feed/`) && !path.includes('..');

const paraJpeg = (canvas, q) => new Promise((resolve, reject) => {
  canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Falha ao processar a foto.'))), 'image/jpeg', q);
});

// { blob, largura, altura }. Se ficar pesada, tenta mais leve e menor.
export async function diminuirFoto(file) {
  const bitmap = await loadBitmap(file);
  try {
    const w = bitmap.naturalWidth || bitmap.width;
    const h = bitmap.naturalHeight || bitmap.height;
    const base = escalaDaFoto(w, h);
    for (const [fator, q] of [[1, 0.84], [1, 0.72], [0.75, 0.72]]) {
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(w * base * fator));
      canvas.height = Math.max(1, Math.round(h * base * fator));
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      const blob = await paraJpeg(canvas, q);
      if (blob.size <= FOTO_MAX_BYTES) return { blob, largura: canvas.width, altura: canvas.height };
    }
    throw new Error('A foto ficou pesada demais. Tente outra.');
  } finally {
    if (typeof bitmap.close === 'function') bitmap.close();
  }
}

// Sobe as fotos novas (as que têm `arquivo`) e devolve a lista na mesma
// ordem, todas no formato gravado. Se uma falha, apaga as que já subiram
// nesta rodada e repassa o erro.
export async function subirFotos({ storage, tenantId, postagemId, fotos }) {
  const subidas = [];
  try {
    const carimbo = Date.now().toString(36);
    const prontas = [];
    for (let i = 0; i < fotos.length; i += 1) {
      const f = fotos[i];
      if (!f.arquivo) { prontas.push({ url: f.url, path: f.path, largura: f.largura ?? null, altura: f.altura ?? null }); continue; }
      const { blob, largura, altura } = await diminuirFoto(f.arquivo);
      const path = caminhoDaFoto(tenantId, postagemId, i, carimbo);
      const r = ref(storage, path);
      await uploadBytes(r, blob, { contentType: 'image/jpeg' });
      subidas.push(path);
      prontas.push({ url: await getDownloadURL(r), path, largura, altura });
    }
    return prontas;
  } catch (e) {
    await apagarFotos({ storage, tenantId, paths: subidas });
    throw e;
  }
}

// Apaga as fotos pelo caminho. Foto que já sumiu não é erro, e caminho fora
// da pasta do Feed da academia não apaga nada.
export async function apagarFotos({ storage, tenantId, paths }) {
  for (const path of paths || []) {
    if (!caminhoDoFeed(path, tenantId)) continue;
    try {
      await deleteObject(ref(storage, path));
    } catch (e) {
      if (e?.code !== 'storage/object-not-found') console.error('feed: apagar foto', e?.code);
    }
  }
}

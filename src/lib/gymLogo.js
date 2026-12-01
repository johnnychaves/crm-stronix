// Envio do logo da academia (Configurações → Perfil da academia). Roda no navegador:
// o arquivo é reduzido num canvas e sobe para o Storage da própria academia, e só
// depois a ação updateBranding (api/asaas.js) grava a URL. As regras do que vale
// (formato, tamanho, caminho) moram em gymBranding.js, que a api/ também lê.
//
// Ao contrário da foto do lead (leadPhoto.js), o logo não é recortado em quadrado nem
// salvo em JPEG: o recorte cortaria o logo e o JPEG tiraria a transparência, que é o
// que deixa um logo claro ou escuro ficar bem sobre o fundo de cada página.
import { ref, uploadBytes, getDownloadURL, deleteObject } from 'firebase/storage';
import { loadBitmap } from './leadPhoto.js';
import {
  LOGO_TYPES, LOGO_MAX_INPUT_BYTES, LOGO_MAX_WIDTH, LOGO_MAX_HEIGHT, LOGO_MAX_BYTES, logoPath, storagePathOf,
} from './gymBranding.js';

// O motivo de o arquivo não servir, ou null. SVG nunca passa: pode levar script.
export function logoFileProblem(file) {
  if (!file) return 'Escolha um arquivo.';
  if (!LOGO_TYPES.includes(file.type)) return 'Use um arquivo PNG ou WebP.';
  if (file.size > LOGO_MAX_INPUT_BYTES) return 'O arquivo passa de 5 MB. Use um logo menor.';
  return null;
}

// A escala que faz a imagem caber em 480 × 240 px, sem aumentar uma imagem pequena.
export const logoScale = (w, h) => Math.min(1, LOGO_MAX_WIDTH / w, LOGO_MAX_HEIGHT / h);

const toPng = (canvas) => new Promise((resolve, reject) => {
  canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('Falha ao processar a imagem.'))), 'image/png');
});

// Devolve um PNG novo, com a transparência. Se ainda ficar pesado, tenta uma vez numa
// escala menor; se continuar pesado, recusa em vez de subir um arquivo grande.
export async function processLogoBlob(file) {
  const bitmap = await loadBitmap(file);
  try {
    const w = bitmap.naturalWidth || bitmap.width;
    const h = bitmap.naturalHeight || bitmap.height;
    const base = logoScale(w, h);
    for (const factor of [1, 0.6]) {
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(w * base * factor));
      canvas.height = Math.max(1, Math.round(h * base * factor));
      canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      const blob = await toPng(canvas);
      if (blob.size <= LOGO_MAX_BYTES) return blob;
    }
    throw new Error('O logo ficou pesado demais. Use um arquivo mais simples.');
  } finally {
    if (typeof bitmap.close === 'function') bitmap.close();
  }
}

// Sobe o PNG e devolve { url (download tokenizada), path }. O nome é novo a cada envio.
export async function uploadGymLogo(storage, tenantId, slot, blob) {
  const path = logoPath(tenantId, slot, Date.now().toString(36));
  const objectRef = ref(storage, path);
  await uploadBytes(objectRef, blob, { contentType: 'image/png' });
  return { url: await getDownloadURL(objectRef), path };
}

// Apaga o arquivo de um logo antigo pela URL que estava gravada. URL de outra
// academia ou fora do formato não apaga nada, e arquivo que já sumiu não é erro.
export async function deleteGymLogo(storage, url, tenantId) {
  const path = storagePathOf(url, tenantId);
  if (!path) return;
  try {
    await deleteObject(ref(storage, path));
  } catch (e) {
    if (e?.code !== 'storage/object-not-found') throw e;
  }
}

// Logo e cor de destaque da academia, que o gestor escolhe em Configurações → Perfil
// da academia. Puro: a api/ também lê este arquivo (a ação updateBranding do
// api/asaas.js), então ele só pode importar accentColor.js, que também é puro.
//
// Onde fica cada coisa em tenants/{id}.settings (dado público, lido pelas páginas
// abertas sem login: o link de indicação e a pesquisa de NPS):
//   logoFundoEscuroUrl  o logo principal, para o fundo preto dessas páginas
//   logoUrl             o logo para fundo claro (opcional)
//   accentColor         '#RRGGBB', ou vazio para voltar ao azul do Stronilead
import { normalizeAccent } from './accentColor.js';

export const LOGO_SLOTS = ['dark', 'light'];
export const LOGO_FIELDS = { dark: 'logoFundoEscuroUrl', light: 'logoUrl' };
const FILE_PREFIX = { dark: 'escuro', light: 'claro' };

// O logo é reduzido no navegador antes de subir, e vira sempre um PNG novo.
export const LOGO_TYPES = ['image/png', 'image/webp'];
export const LOGO_MAX_INPUT_BYTES = 5 * 1024 * 1024;
export const LOGO_MAX_WIDTH = 480;
export const LOGO_MAX_HEIGHT = 240;
// O que sobe de verdade. A regra do Storage aceita até 1 MB, e este teto deixa folga.
export const LOGO_MAX_BYTES = 512 * 1024;

const URL_MAX = 500;

export const logoFolder = (tenantId) => `tenants/${tenantId}/logo/`;

// Nome novo a cada envio: o link público nunca aponta para um arquivo que outro
// membro da academia consiga sobrescrever sem passar pela ação do gestor.
export const logoPath = (tenantId, slot, stamp) => `${logoFolder(tenantId)}${FILE_PREFIX[slot]}-${stamp}.png`;

// Caminho do arquivo dentro do Storage, quando a URL é de download de um logo desta
// academia. Senão null. O formato é
// https://firebasestorage.googleapis.com/v0/b/<bucket>/o/<caminho codificado>?alt=media&token=...
// shortcut: o bucket não é conferido (o nome no ambiente do servidor pode ser o
// legado, e o cliente grava o que o SDK devolve); o caminho da academia basta, já
// que a URL só aparece nas páginas dessa mesma academia.
export function storagePathOf(url, tenantId) {
  if (!tenantId || typeof url !== 'string' || url.length > URL_MAX) return null;
  let u;
  try { u = new URL(url); } catch { return null; }
  if (u.protocol !== 'https:' || u.hostname !== 'firebasestorage.googleapis.com' || u.username || u.password) return null;
  const m = /^\/v0\/b\/[^/]+\/o\/([^/]+)$/.exec(u.pathname);
  if (!m) return null;
  let path;
  try { path = decodeURIComponent(m[1]); } catch { return null; }
  const folder = logoFolder(tenantId);
  if (!path.startsWith(folder)) return null;
  return /^[a-z0-9-]+\.(png|webp)$/i.test(path.slice(folder.length)) ? path : null;
}

export const isTenantLogoUrl = (url, tenantId) => storagePathOf(url, tenantId) !== null;

const MSG = {
  logo: 'O logo precisa ser enviado pela tela do Perfil da academia.',
  cor: 'Use uma cor no formato #RRGGBB, como #EA5636.',
  nada: 'Nada para atualizar.',
};

// Recebe o corpo do pedido { logoFundoEscuroUrl?, logoUrl?, accentColor? } e devolve
// { settings } com só o que foi enviado, já limpo (vazio apaga), ou { error, field }.
export function sanitizeBranding(raw, tenantId) {
  const settings = {};
  if (raw && typeof raw === 'object') {
    for (const slot of LOGO_SLOTS) {
      const field = LOGO_FIELDS[slot];
      if (raw[field] === undefined) continue;
      const value = String(raw[field] ?? '').trim();
      if (value && !isTenantLogoUrl(value, tenantId)) return { error: MSG.logo, field };
      settings[field] = value;
    }
    if (raw.accentColor !== undefined) {
      const value = String(raw.accentColor ?? '').trim();
      const accent = value ? normalizeAccent(value) : '';
      if (accent === null) return { error: MSG.cor, field: 'accentColor' };
      settings.accentColor = accent;
    }
  }
  return Object.keys(settings).length ? { settings } : { error: MSG.nada };
}

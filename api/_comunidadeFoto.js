// A foto do cadastro na Comunidade do app do aluno (Johnny, 24/12/2026).
//
// O endereço da foto no Storage leva o id do aluno e abre para sempre. Nenhum dos
// dois pode chegar ao celular do colega. Por isso o app recebe um link daqui, com
// a academia, o aluno e a versão da foto cifrados, e quem busca a foto é este
// arquivo, pelo GET /api/zap?acao=comunidade-foto&f=<token>.
//
// A cada pedido ele confere de novo: Comunidade ligada, cliente de agora e com o
// nome aparecendo. Quem pede para sair some, e a cópia da Vercel vale 1 hora.
// Qualquer falha é o mesmo 404, e nada do aluno vai para o log nem para o Sentry.
import crypto from 'node:crypto';
import { fotoDe } from './_coachAlunos.js';
import { lerConfigDaComunidade, lerLead, motivoDoLead, versaoDaFoto } from './_comunidadeDados.js';
import { hojeEmBrasilia } from '../src/lib/faltosos/dias.js';
import { enderecoDoProdutoDe } from '../src/lib/produto.js';

const TOKEN_RE = /^[A-Za-z0-9_-]{40,400}$/;
const TIPOS = new Set(['image/jpeg', 'image/png', 'image/webp']);
export const FOTO_MAX_BYTES = 4 * 1024 * 1024;
const FOTO_PRAZO_MS = 8000;
const IV = 12;
const SELO = 16;

function chaves(segredo = process.env.FIREBASE_ADMIN_PRIVATE_KEY) {
  if (typeof segredo !== 'string' || !segredo) throw new Error('comunidade-foto: falta o segredo');
  const de = (uso) => crypto.createHmac('sha256', segredo).update(`stronilead:comunidade-foto:${uso}`).digest();
  return { cifra: de('cifra'), iv: de('iv') };
}

// A mesma foto dá sempre o mesmo token, para o celular e a Vercel guardarem a
// imagem. O iv sai do próprio conteúdo, então nunca se repete para dados diferentes.
export function cifrarFoto(tenantId, leadId, versao, segredo) {
  const k = chaves(segredo);
  const texto = JSON.stringify([tenantId, leadId, versao]);
  const iv = crypto.createHmac('sha256', k.iv).update(texto).digest().subarray(0, IV);
  const c = crypto.createCipheriv('aes-256-gcm', k.cifra, iv);
  const corpo = Buffer.concat([c.update(texto, 'utf8'), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), corpo]).toString('base64url');
}

// { tenantId, leadId, versao }, ou null para o token que não saiu daqui.
export function decifrarFoto(token, segredo) {
  if (typeof token !== 'string' || !TOKEN_RE.test(token)) return null;
  const k = chaves(segredo);
  const b = Buffer.from(token, 'base64url');
  try {
    const d = crypto.createDecipheriv('aes-256-gcm', k.cifra, b.subarray(0, IV), { authTagLength: SELO });
    d.setAuthTag(b.subarray(IV, IV + SELO));
    const [tenantId, leadId, versao] = JSON.parse(Buffer.concat([d.update(b.subarray(IV + SELO)), d.final()]).toString('utf8'));
    return { tenantId, leadId, versao };
  } catch {
    return null;
  }
}

// O link da foto de cada um, ou null para quem não tem (o app mostra as iniciais).
export function linksDasFotos(tenant, tenantId, fotos = {}) {
  const base = `${enderecoDoProdutoDe(tenant)}/api/zap?acao=comunidade-foto&f=`;
  return (id) => (fotos[id] ? base + cifrarFoto(tenantId, id, fotos[id]) : null);
}

async function baixar(url) {
  const r = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(FOTO_PRAZO_MS) });
  const tipo = (r.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase();
  if (!r.ok || !TIPOS.has(tipo) || Number(r.headers.get('content-length') ?? 0) > FOTO_MAX_BYTES) return null;
  const bytes = Buffer.from(await r.arrayBuffer());
  return bytes.length && bytes.length <= FOTO_MAX_BYTES ? { tipo, bytes } : null;
}

export async function handleComunidadeFoto(req, res) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  const foto = await acharFoto(req.query?.f).catch(() => null);
  if (!foto) {
    res.setHeader('Cache-Control', 'no-store');
    return res.status(404).json({ error: 'Foto não encontrada' });
  }
  res.setHeader('Content-Type', foto.tipo);
  res.setHeader('Cache-Control', 'public, max-age=604800, s-maxage=3600');
  return res.status(200).send(foto.bytes);
}

async function acharFoto(token) {
  const quem = decifrarFoto(token);
  if (!quem) return null;
  const [config, lead] = await Promise.all([lerConfigDaComunidade(quem.tenantId), lerLead(quem.tenantId, quem.leadId)]);
  if (!config.ligada || lead?.lifecycleBucket !== 'cliente' || motivoDoLead(lead, hojeEmBrasilia(new Date()))) return null;
  const url = fotoDe(lead);
  // A foto trocada tem outro link; o antigo deixa de abrir.
  return url && versaoDaFoto(url) === quem.versao ? baixar(url) : null;
}

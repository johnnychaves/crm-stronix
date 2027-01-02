// A página pública do comprovante do recebimento (/c/<academia>/<id>,
// Financeiro C, PR 2; spec 2026-12-01-financeiro-c, Parte 2). Uma ação POST na
// api/tenant-resolve.js, a única função pública, para não gastar função da
// Vercel (continuam 11 de 12):
//   { action: 'comprovante-info', slug, id } → a academia e a cópia do comprovante
// Academia inexistente, suspensa, arquivada ou sem o módulo, id fora do
// formato, comprovante que não existe ou de outra academia: a mesma resposta,
// { found: false }. A resposta leva só o que a página desenha: nada de id de
// lead, de contrato, de título ou de quem recebeu, nem o motivo da dispensa ou
// do cancelamento. A nota fiscal do recebimento vai só com o número, o código
// de verificação e o link do PDF. O id e o nome do aluno nunca vão ao log nem ao Sentry.
import { adminDb } from './_firebaseAdmin.js';
import { dataCollection } from './_auth.js';
import { checkRateLimit, clientIp } from './_rateLimit.js';
import { captureError } from './_sentry.js';
import { diaDeBrasilia, isoDoDia } from './_horarioDeBrasilia.js';
import { TENANT_SLUG_READ_RE, isReservedTenantSlug, idDaAcademia } from '../src/lib/tenantSlug.js';
import { hasModule, MODULES } from '../src/lib/modules.js';
import { ID_COMPROVANTE_RE } from '../src/lib/financeiro/comprovante.js';

export const isComprovanteAction = (a) => a === 'comprovante-info';

const COMPROVANTES = 'stronix_comprovantes';
const NOTAS = 'stronix_notas';
const NAO = Object.freeze({ found: false });

const dataDe = (v) => (v && typeof v.toDate === 'function' ? v.toDate() : v instanceof Date ? v : null);
const diaDe = (v) => { const d = dataDe(v); return d ? isoDoDia(diaDeBrasilia(d)) : null; };

// O que a página desenha, e nada mais.
export function copiaPublica(c, notas = []) {
  return {
    codigo: c.codigo,
    status: c.status === 'cancelado' ? 'cancelado' : 'valido',
    aluno: c.aluno || '',
    plano: c.plano || null,
    comContrato: Boolean(c.contratoId),
    itens: (Array.isArray(c.itens) ? c.itens : []).map((i) => ({
      rotulo: i.rotulo ?? null,
      descricao: i.descricao ?? null,
      vencimento: i.vencimento ?? null,
      valorCentavos: Number(i.valorCentavos) || 0,
      multaCentavos: Number(i.multaCentavos) || 0,
      jurosCentavos: Number(i.jurosCentavos) || 0,
    })),
    dispensado: Boolean(c.acrescimoDispensado),
    totalCentavos: Number(c.totalCentavos) || 0,
    forma: c.forma || null,
    vezesCartao: c.vezesCartao ?? null,
    bandeira: c.bandeira ?? null,
    // O código de autorização e o NSU do cartão, como no papel da maquininha.
    autorizacao: c.autorizacao || null,
    nsu: c.nsu || null,
    data: c.data || null,
    recebidoPorNome: c.recebidoPorNome || null,
    canceladoEm: c.status === 'cancelado' ? diaDe(c.cancelamento?.em) : null,
    notas: c.status === 'cancelado' ? [] : notas,
  };
}

// As notas já emitidas deste recebimento, na ordem das partes (no cartão de
// crédito sai uma por repasse). A que espera, falhou ou foi cancelada não sai
// daqui. Falha nesta leitura não derruba o comprovante.
async function notasEmitidas(slug, comprovanteId) {
  try {
    const snap = await dataCollection(slug, NOTAS).where('comprovanteId', '==', comprovanteId).get();
    return snap.docs.map((d) => d.data())
      .filter((n) => n.tenantId === slug && n.status === 'autorizada' && n.emissor?.numero)
      .sort((a, b) => (Number(a.parte) || 0) - (Number(b.parte) || 0))
      .map((n) => ({
        numero: String(n.emissor.numero),
        verificacao: n.emissor.codigoVerificacao || null,
        pdf: [n.emissor.pdfUrl, n.emissor.url].find((u) => /^https:\/\//.test(String(u || ''))) || null,
      }));
  } catch (err) {
    console.error(`comprovante notas falhou (${err?.code ?? 'sem código'})`);
    return [];
  }
}

// O erro inesperado sobe sem o id: a mensagem do Firestore pode trazer o
// caminho do documento. A pilha fica, sem a primeira linha.
async function falhou(err, req, res) {
  const limpo = new Error(`comprovante info falhou (${err?.code ?? 'sem código'})`);
  limpo.stack = `${limpo.message}\n${String(err?.stack || '').split('\n').slice(1).join('\n')}`;
  console.error(limpo.message);
  await captureError(limpo, req);
  return res.status(500).json({ error: 'Não deu para abrir agora. Tente de novo em instantes.' });
}

export async function handleComprovante(req, res) {
  const slug = idDaAcademia(String(req.body?.slug || '').trim().toLowerCase());
  const id = String(req.body?.id || '').trim();
  if (!TENANT_SLUG_READ_RE.test(slug) || isReservedTenantSlug(slug) || !ID_COMPROVANTE_RE.test(id)) return res.status(200).json(NAO);
  // O limite vem depois do formato: o link quebrado não gasta a cota do IP,
  // que na academia é o Wi-Fi de todo mundo. O formato não lê o banco.
  const rl = await checkRateLimit(`comprovante-info:${clientIp(req)}`, { limit: 60, windowMs: 5 * 60 * 1000 });
  if (!rl.ok) return res.status(429).json({ error: 'Muitas tentativas. Aguarde um momento.' });
  try {
    const tSnap = await adminDb.collection('tenants').doc(slug).get();
    if (!tSnap.exists) return res.status(200).json(NAO);
    const tenant = tSnap.data() || {};
    if (tenant.archived === true || tenant.status === 'suspended' || !hasModule(tenant, MODULES.FALTOSOS)) return res.status(200).json(NAO);
    const cSnap = await dataCollection(slug, COMPROVANTES).doc(id).get();
    if (!cSnap.exists) return res.status(200).json(NAO);
    const c = cSnap.data() || {};
    if (c.tenantId !== slug) return res.status(200).json(NAO);
    const notas = await notasEmitidas(slug, id);
    const s = tenant.settings || {};
    return res.status(200).json({
      found: true,
      academia: tenant.displayName || slug,
      // A folha é branca: vale o logo de fundo claro.
      logoUrl: s.logoUrl || null,
      cor: s.accentColor || null,
      // Só a cidade e a UF, que já são públicas. Rua e número moram no
      // subdocumento privado da academia (decisão 6 do plano).
      local: [s.city, s.state].filter(Boolean).join(' - ') || null,
      comprovante: copiaPublica(c, notas),
    });
  } catch (err) {
    return falhou(err, req, res);
  }
}

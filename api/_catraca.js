// As ações da catraca em POST /api/zap (roteadas por api/zap.js): o programa que
// lê o log do Controle de acesso da Next Fit manda as passagens, o vínculo e o
// sinal de vida, e o gestor gera a chave e ajusta a configuração pela tela.
// Spec: docs/superpowers/specs/2026-11-30-catraca-presencas-e-fotos-design.md.
import { admin } from './_firebaseAdmin.js';
import { checkRateLimit } from './_rateLimit.js';
import { refusal, scrubbedError } from './_zapLead.js';
import { CATRACA_MENSAGENS as MSG } from './_catracaMensagens.js';
import { LIMITES, abrirPelaChave, dataIso, responder, tenantRef } from './_catracaBase.js';

const GESTOR = new Set(['catraca-generate', 'catraca-revoke', 'catraca-config', 'catraca-vincular']);

// Confere o limite por hora da ação. Devolve false (já respondendo 429) quando
// estourou.
async function dentroDoLimite(res, nome, tenantId) {
  const r = await checkRateLimit(`catraca-${nome}:${tenantId}`, LIMITES[nome]);
  if (r.ok) return true;
  responder(res, refusal(429, 'limite', MSG.rateLimited));
  return false;
}

export async function handleCatraca(req, res) {
  const acao = req.body?.action;
  if (acao === 'catraca-status') return handleStatus(req, res);
  if (GESTOR.has(acao)) return res.status(400).json({ error: 'Ação inválida' });
  return res.status(400).json({ error: 'Ação inválida' });
}

// O programa avisa que está vivo, com a versão, a última passagem lida e quantos
// blocos do log ele não entendeu. A tela e o aviso do sino leem daqui.
async function handleStatus(req, res) {
  try {
    const acesso = await abrirPelaChave(req);
    if (acesso.refusal) return responder(res, acesso.refusal);
    const { tenantId, catraca } = acesso;
    if (!(await dentroDoLimite(res, 'status', tenantId))) return undefined;

    const b = req.body || {};
    const ultimaPassagem = dataIso(b.ultimaPassagem);
    const sinal = {
      lastSeenAt: admin.firestore.FieldValue.serverTimestamp(),
      version: typeof b.versao === 'string' ? b.versao.slice(0, 40) : null,
      unparsed: Number.isInteger(b.naoEntendidas) && b.naoEntendidas >= 0 ? b.naoEntendidas : 0,
      formatChanged: b.formatoMudou === true,
    };
    // Sem passagem nova, a última que já estava gravada continua valendo.
    if (ultimaPassagem) sinal.lastPassAt = ultimaPassagem;
    await tenantRef(tenantId).set({ integrations: { catraca: sinal } }, { merge: true });
    return res.status(200).json({ ok: true, usarFotoFacial: catraca.usarFotoFacial !== false });
  } catch (e) {
    throw scrubbedError('catraca-status', e);
  }
}

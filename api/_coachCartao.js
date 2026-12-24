// A troca do cartão pelo app do STRONIX Coach (ação coach-cartao, pela chave
// sck_): devolve o link da página /cartao do contrato do aluno, o mesmo que a
// equipe manda pelo WhatsApp. É lá que ele cadastra, troca ou paga por Pix a
// parcela recusada. Nenhum dado do cartão passa por aqui nem pelo Coach.
// Fica fora do _coachFinanceiro.js, que só lê e não chega a pacote.
import { checkRateLimit } from './_rateLimit.js';
import { invalidData, refusal, scrubbedError } from './_zapLead.js';
import { responder } from './_catracaBase.js';
import { FINANCEIRO_MENSAGENS, LEAD_RE } from './_coachFinanceiro.js';
import { criarLinkDoCartao, lerContrato } from './_payRecorrencia.js';

const HORA = 60 * 60 * 1000;
export const CARTAO_LIMITES = Object.freeze({
  aluno: Object.freeze({ limit: 20, windowMs: HORA }),
  academia: Object.freeze({ limit: 1000, windowMs: HORA }),
});
export const CARTAO_FORA = 'Não deu para abrir a troca do cartão agora. Fale com a recepção.';

export async function handleCartaoPeloApp(req, res, abrirPeloCoach, { opts, agora = new Date() } = {}) {
  try {
    const acesso = await abrirPeloCoach(req);
    if (acesso.refusal) return responder(res, acesso.refusal);
    const { tenantId, tenant } = acesso;
    const { leadId, contratoId } = req.body || {};
    if (typeof leadId !== 'string' || !LEAD_RE.test(leadId)) return responder(res, invalidData('leadId', FINANCEIRO_MENSAGENS.leadId));
    if (typeof contratoId !== 'string' || !LEAD_RE.test(contratoId)) return responder(res, invalidData('contratoId', FINANCEIRO_MENSAGENS.contratoId));

    const limites = await Promise.all([
      checkRateLimit(`coach-cartao:${tenantId}`, CARTAO_LIMITES.academia),
      checkRateLimit(`coach-cartao:${tenantId}:${leadId}`, CARTAO_LIMITES.aluno),
    ]);
    if (limites.some((l) => !l.ok)) return responder(res, refusal(429, 'limite', FINANCEIRO_MENSAGENS.limite));

    // O contrato de outro aluno responde o mesmo que o que não existe.
    const contrato = await lerContrato(tenantId, contratoId);
    const r = contrato?.leadId === leadId
      ? await criarLinkDoCartao({ tenantId, tenant, contratoId, quem: { id: null, name: 'App do aluno' }, agora, opts })
      : {};
    if (!r.link) return responder(res, refusal(409, 'cartao_fora', CARTAO_FORA));
    return res.status(200).json({ url: r.link.url });
  } catch (e) {
    throw scrubbedError('coach-cartao', e);
  }
}

// O aluno paga uma parcela pelo app do STRONIX Coach (ação coach-financeiro-pagar,
// do Coach, pela chave sck_). Johnny, 25/12/2026: o aluno toca em "Pagar" em
// qualquer parcela em aberto e o link nasce na hora, sem a equipe. As parcelas
// do plano com cartão cadastrado continuam sendo cobradas no cartão.
//
// O link é o mesmo da equipe (criarLinkDaParcela, no _pay.js): valor do dia, um
// pagamento só, baixa sozinha pelo aviso da Stripe. O Coach confere antes quem é
// o aluno e manda o leadId; aqui se confere que a parcela é dele.
//
// Fica fora do _coachFinanceiro.js, que só lê e não chega a pacote.
import { checkRateLimit } from './_rateLimit.js';
import { invalidData, refusal, scrubbedError } from './_zapLead.js';
import { responder } from './_catracaBase.js';
import { COLECOES, academiaDoPay, col, criarLinkDaParcela, lerDoc } from './_pay.js';
import { FINANCEIRO_MENSAGENS, LEAD_RE } from './_coachFinanceiro.js';
import { hojeEmBrasilia } from '../src/lib/financeiro/titulos.js';
import { FORMAS_PADRAO, QUEM_E_O_APP, linkAtivo } from '../src/lib/pay/link.js';
import { vaiNoCartao } from '../src/lib/pay/recorrencia.js';

const HORA = 60 * 60 * 1000;
export const PAGAR_LIMITES = Object.freeze({
  aluno: Object.freeze({ limit: 20, windowMs: HORA }),
  academia: Object.freeze({ limit: 1200, windowMs: HORA }),
});

export const PAGAR_MENSAGENS = Object.freeze({
  parcela: 'Não achamos esta parcela.',
  aberta: 'Esta parcela já não está em aberto.',
  cartao: 'Esta parcela é cobrada no cartão cadastrado.',
  mudou: 'Esta parcela acabou de mudar. Abra o Financeiro de novo.',
  fora: 'Não deu para abrir o pagamento agora. Tente de novo em alguns minutos ou fale com a recepção.',
  desligado: 'O pagamento pelo app não está ligado na sua academia.',
});

// A recusa do Pay fala com a equipe (chave, formas da conta); o aluno lê outra.
function recusaParaOAluno(codigo) {
  if (codigo === 'nao_aberto') return refusal(409, 'nao_aberto', PAGAR_MENSAGENS.aberta);
  if (codigo === 'mudou') return refusal(409, 'mudou', PAGAR_MENSAGENS.mudou);
  if (codigo === 'nao_achado') return refusal(404, 'sem_parcela', PAGAR_MENSAGENS.parcela);
  return refusal(409, 'pagamento_fora', PAGAR_MENSAGENS.fora);
}

export async function handlePagarPeloApp(req, res, abrirPeloCoach, { agora = new Date(), opts } = {}) {
  try {
    const acesso = await abrirPeloCoach(req);
    if (acesso.refusal) return responder(res, acesso.refusal);
    const { tenantId, tenant } = acesso;
    const { leadId, tituloId } = req.body || {};
    if (typeof leadId !== 'string' || !LEAD_RE.test(leadId)) return responder(res, invalidData('leadId', FINANCEIRO_MENSAGENS.leadId));
    if (typeof tituloId !== 'string' || !LEAD_RE.test(tituloId)) return responder(res, invalidData('tituloId', PAGAR_MENSAGENS.parcela));

    const limites = await Promise.all([
      checkRateLimit(`coach-pagar:${tenantId}`, PAGAR_LIMITES.academia),
      checkRateLimit(`coach-pagar:${tenantId}:${leadId}`, PAGAR_LIMITES.aluno),
    ]);
    if (limites.some((l) => !l.ok)) return responder(res, refusal(429, 'limite', FINANCEIRO_MENSAGENS.limite));

    if (!academiaDoPay(tenantId, tenant) || tenant.integrations?.pay?.ligado !== true) return responder(res, refusal(409, 'desligado', PAGAR_MENSAGENS.desligado));

    // A parcela de outro aluno responde igual à que não existe.
    const titulo = await lerDoc(col(tenantId, COLECOES.titulos).doc(tituloId));
    if (!titulo || titulo.leadId !== leadId) return responder(res, refusal(404, 'sem_parcela', PAGAR_MENSAGENS.parcela));
    const contrato = titulo.contratoId ? await lerDoc(col(tenantId, COLECOES.contratos).doc(titulo.contratoId)) : null;
    if (vaiNoCartao(titulo, contrato)) return responder(res, refusal(409, 'no_cartao', PAGAR_MENSAGENS.cartao));

    // O link que a equipe já mandou continua valendo: outras formas o trocariam.
    const atual = titulo.pagamentoLink;
    const formas = linkAtivo(atual, hojeEmBrasilia(agora)) && atual.formas?.length ? atual.formas : FORMAS_PADRAO;
    const r = await criarLinkDaParcela({ tenantId, tenant, tituloId, formas, quem: QUEM_E_O_APP, agora, opts });
    if (r.recusa) return responder(res, recusaParaOAluno(r.recusa.body?.error));
    return res.status(200).json({ url: r.link.url, valorCentavos: r.link.valorCentavos });
  } catch (e) {
    throw scrubbedError('coach-financeiro-pagar', e);
  }
}

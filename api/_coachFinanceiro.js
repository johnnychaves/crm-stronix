// O financeiro do aluno pelo app do STRONIX Coach. Duas ações, do Coach, pela
// chave sck_ (como a agenda do aluno), pelo POST do api/zap.js. Só leem.
// - coach-financeiro: o contrato que vale, as parcelas em aberto (de qualquer
//   contrato e as avulsas, com a multa e os juros do dia) e as pagas dos
//   últimos 12 meses, com o comprovante.
// - coach-financeiro-contrato: o texto do contrato assinado, como o aluno assinou.
// O Coach confere antes quem é o aluno (login, stronilead_id, acesso_liberado)
// e manda o leadId. Nada disso é guardado no Coach: a página pede a cada abertura.
// Proposta aprovada pelo Johnny em 18/12/2026: https://claude.ai/artifact/DCyAJZpaKUnAsFhNh9MhpY
// O banco mora no _coachFinanceiroDados.js; a montagem, no _coachFinanceiroRegras.js.
import { checkRateLimit } from './_rateLimit.js';
import { invalidData, refusal, scrubbedError } from './_zapLead.js';
import { responder } from './_catracaBase.js';
import { lerContratoAssinado, lerFinanceiroDoAluno } from './_coachFinanceiroDados.js';
import { contratoAssinadoParaOApp, financeiroDoAluno } from './_coachFinanceiroRegras.js';

const HORA = 60 * 60 * 1000;
export const LEAD_RE = /^[A-Za-z0-9_-]{1,128}$/;
// O aluno abre a página e o Hoje confere a vencida; o app guarda a resposta por 30 s.
export const FINANCEIRO_LIMITES = Object.freeze({
  aluno: Object.freeze({ limit: 120, windowMs: HORA }),
  academia: Object.freeze({ limit: 6000, windowMs: HORA }),
});

export const FINANCEIRO_MENSAGENS = Object.freeze({
  limite: 'Muitos pedidos. Tente de novo mais tarde.',
  leadId: 'Aluno inválido.',
  contratoId: 'Contrato inválido.',
  aluno: 'Aluno não encontrado.',
  semContrato: 'Não achamos o contrato assinado.',
});

export async function handleFinanceiro(req, res, abrirPeloCoach) {
  const acao = req.body?.action;
  const nome = acao === 'coach-financeiro-contrato' ? acao : 'coach-financeiro';
  try {
    const acesso = await abrirPeloCoach(req);
    if (acesso.refusal) return responder(res, acesso.refusal);
    const { tenantId, tenant } = acesso;
    const leadId = req.body?.leadId;
    if (typeof leadId !== 'string' || !LEAD_RE.test(leadId)) return responder(res, invalidData('leadId', FINANCEIRO_MENSAGENS.leadId));

    const limites = await Promise.all([
      checkRateLimit(`coach-financeiro:${tenantId}`, FINANCEIRO_LIMITES.academia),
      checkRateLimit(`coach-financeiro:${tenantId}:${leadId}`, FINANCEIRO_LIMITES.aluno),
    ]);
    if (limites.some((l) => !l.ok)) return responder(res, refusal(429, 'limite', FINANCEIRO_MENSAGENS.limite));

    if (acao === 'coach-financeiro-contrato') return await verContrato(req, res, { tenantId, leadId });
    if (acao !== 'coach-financeiro') return res.status(400).json({ error: 'Ação inválida' });

    const lido = await lerFinanceiroDoAluno(tenantId, leadId);
    if (!lido.lead) return responder(res, refusal(404, 'aluno_nao_encontrado', FINANCEIRO_MENSAGENS.aluno));
    const agora = new Date();
    return res.status(200).json(financeiroDoAluno({ ...lido, agora, tenantId, tenant }));
  } catch (e) {
    throw scrubbedError(nome, e);
  }
}

// O contrato tem de ser do aluno, e a assinatura, a que vale no contrato.
// Toda falha responde igual, para não dizer o que existe.
async function verContrato(req, res, { tenantId, leadId }) {
  const contratoId = req.body?.contratoId;
  if (typeof contratoId !== 'string' || !LEAD_RE.test(contratoId)) return responder(res, invalidData('contratoId', FINANCEIRO_MENSAGENS.contratoId));
  const { contrato, assinatura } = await lerContratoAssinado(tenantId, contratoId);
  const texto = contrato?.leadId === leadId ? contratoAssinadoParaOApp(assinatura, { leadId, contratoId }) : null;
  if (!texto) return responder(res, refusal(404, 'sem_contrato', FINANCEIRO_MENSAGENS.semContrato));
  return res.status(200).json(texto);
}

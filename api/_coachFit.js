// O STRONIX Fit no Financeiro da Gestão (Johnny, 25/12/2026; telas aprovadas:
// https://claude.ai/artifact/5k9HJq9V42cU5H1Z5LkuAy). O aluno assina pelo app, na
// Stripe, e quem sabe da assinatura é o STRONIX Coach. Sem função nova na Vercel:
// - coach-fit-pagamentos (o _coach.js delega, pela chave sck_): o Coach manda de 5
//   em 5 minutos os pagamentos novos e os que mudaram (devolução, taxa). Cada um
//   vira um título já pago (src/lib/financeiro/fit.js). A resposta diz quais foram
//   guardados, e o Coach repete os outros.
// - fit-situacao (o api/zap.js delega, pelo ID token do gestor): quem assina,
//   perguntado ao Coach na hora. Nada disso é gravado aqui.
import { verifyRequest } from './_firebaseAdmin.js';
import { podeNoServidor } from './_perfis.js';
import { checkRateLimit } from './_rateLimit.js';
import { lerAcademia } from './_coachDados.js';
import { responder } from './_catracaBase.js';
import { invalidData, refusal, scrubbedError } from './_zapLead.js';
import { coachDaAcademia, pedirAoCoach } from './_pedirAoCoach.js';
import { gravarPagamentoFit } from './_coachFitDados.js';
import { ACTIONS, isGestor } from '../src/lib/acesso.js';
import { hasModule, MODULES } from '../src/lib/modules.js';
import { FIT_MAX, lerAssinantes, lerPagamentoFit } from '../src/lib/financeiro/fit.js';

const HORA = 60 * 60 * 1000;
// O Coach manda até 12 vezes por hora; o resto é folga para a primeira carga.
export const FIT_LIMITE = Object.freeze({ limit: 120, windowMs: HORA });
export const FIT_EQUIPE_LIMITE = Object.freeze({ limit: 300, windowMs: HORA });

export const FIT_MSG = Object.freeze({
  limite: 'Muitos pedidos seguidos. Tente de novo daqui a pouco.',
  itens: `Mande de 1 a ${FIT_MAX} pagamentos.`,
  login: 'Entre de novo na Gestão.',
  semPermissao: 'Só o gestor vê quem assina o STRONIX Fit.',
  soGestao: 'O STRONIX Fit aparece só na STRONIX Gestão.',
  coach_desligado: 'O STRONIX Coach está desligado. Ligue em Configurações, Conexões.',
  coach_fora: 'O STRONIX Coach não respondeu. Tente de novo em instantes.',
});

export async function handleFitPagamentos(req, res, abrirPeloCoach) {
  try {
    const acesso = await abrirPeloCoach(req);
    if (acesso.refusal) return responder(res, acesso.refusal);
    const { tenantId } = acesso;
    const itens = req.body?.itens;
    if (!Array.isArray(itens) || !itens.length || itens.length > FIT_MAX) return responder(res, invalidData('itens', FIT_MSG.itens));
    const vez = await checkRateLimit(`coach-fit:${tenantId}`, FIT_LIMITE);
    if (!vez.ok) return responder(res, refusal(429, 'limite', FIT_MSG.limite));

    const recebidos = [];
    let ignorados = 0;
    let falhas = 0;
    for (const item of itens) {
      const pago = lerPagamentoFit(item);
      if (!pago) { ignorados += 1; continue; }
      // Um pagamento que falha não segura os outros: volta na próxima rodada.
      try {
        await gravarPagamentoFit(tenantId, pago);
        recebidos.push(pago.pagamento);
      } catch (e) {
        falhas += 1;
        console.error('coach-fit-pagamentos: não gravou um pagamento', e?.code || e?.name || 'erro');
      }
    }
    if (falhas && !recebidos.length) return res.status(500).json({ error: 'interno' });
    return res.status(200).json({ recebidos, ignorados });
  } catch (e) {
    throw scrubbedError('coach-fit-pagamentos', e);
  }
}

const recusar = (res, status, error) => res.status(status).json({ error, message: FIT_MSG[error] });

export async function handleFit(req, res) {
  if (req.body?.action !== 'fit-situacao') return res.status(400).json({ error: 'invalido' });
  try {
    const auth = await verifyRequest(req);
    if (!auth?.tenantId) return recusar(res, 401, 'login');
    const { tenantId } = auth;
    const { membro } = await podeNoServidor(tenantId, auth.uid, ACTIONS.TELA_FINANCEIRO);
    if (!membro || !isGestor(membro)) return recusar(res, 403, 'semPermissao');
    const tenant = await lerAcademia(tenantId);
    if (!tenant || !hasModule(tenant, MODULES.FALTOSOS)) return recusar(res, 403, 'soGestao');
    const limite = await checkRateLimit(`fit:${tenantId}:${auth.uid}`, FIT_EQUIPE_LIMITE);
    if (!limite.ok) return recusar(res, 429, 'limite');
    res.setHeader?.('Cache-Control', 'no-store');
    const coach = coachDaAcademia(tenant);
    if (!coach) return recusar(res, 409, 'coach_desligado');
    const corpo = await pedirAoCoach(coach, { acao: 'fit-da-academia', tenant: tenantId });
    if (!corpo) return recusar(res, 502, 'coach_fora');
    return res.status(200).json(lerAssinantes(corpo));
  } catch (e) {
    throw scrubbedError('fit-situacao', e);
  }
}

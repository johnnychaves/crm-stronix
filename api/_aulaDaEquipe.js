// O que a equipe faz nas aulas pela Agenda da Gestão e que só o servidor grava
// (Johnny, 31/12/2026). Ações do POST do api/zap.js, pelo ID token:
// - aula-marcar e aula-cancelar: o professor, só nas turmas dele. As regras do
//   Firestore não deixam o professor com perfil próprio gravar a aula, então
//   ele passa por aqui; quem tem agenda.marcar continua gravando pela tela.
// - aula-destinos e aula-reagendar: sai de uma aula e entra na outra numa vez só.
// - aula-experimental: o professor diz se a pessoa veio e como foi.
// As contas e a gravação são as mesmas da Agenda no STRONIX Coach
// (_coachAulas.js): mexeu numa regra, ela muda nos dois.
import { verifyRequest } from './_firebaseAdmin.js';
import { podeNoServidor } from './_perfis.js';
import { checkRateLimit } from './_rateLimit.js';
import { lerAcademia } from './_coachDados.js';
import { responder } from './_catracaBase.js';
import { refusal, scrubbedError, tenantBlocked, ZAP_LEAD_MESSAGES } from './_zapLead.js';
import { cancelar, destinos, experimental, marcar, reagendar } from './_coachAulas.js';
import { quemDe } from './_coachMetaDados.js';
import { ACTIONS, can, isGestor } from '../src/lib/acesso.js';
import { hasModule, MODULES } from '../src/lib/modules.js';
import { FRASES_DA_AGENDA } from '../src/lib/agenda/errosDaAgenda.js';

export const AULA_DA_EQUIPE_LIMITE = Object.freeze({ limit: 600, windowMs: 60 * 60 * 1000 });

const FAZER = {
  'aula-marcar': marcar,
  'aula-cancelar': cancelar,
  'aula-destinos': destinos,
  'aula-reagendar': reagendar,
  'aula-experimental': experimental,
};
export const ehDaEquipe = (acao) => typeof acao === 'string' && Object.hasOwn(FAZER, acao);

const M = Object.freeze({
  login: 'Entre de novo no sistema.',
  semPermissao: 'Essa ação não está liberada para o seu acesso.',
  soGestao: 'A Agenda das turmas é da STRONIX Gestão.',
  limite: 'Muitas mudanças seguidas. Espere alguns minutos e tente de novo.',
});

// Quem marca em qualquer turma vale como coordenação; quem só abre a Agenda e dá
// aula, como professor da turma dele. null é quem não mexe em aula nenhuma.
export function pessoaDaAgenda(membro, uid) {
  if (!membro) return null;
  const tudo = can(membro, ACTIONS.AGENDA_MARCAR);
  const daAula = Boolean(membro.professorId) && can(membro, ACTIONS.TELA_AGENDA);
  if (!tudo && !daAula) return null;
  return {
    uid, id: membro.id ?? uid, nome: String(membro.name ?? '').trim() || null, professorId: membro.professorId ?? null,
    papel: isGestor(membro) ? 'dono' : tudo ? 'coordenacao' : 'professor',
    excecao: tudo && can(membro, ACTIONS.AGENDA_EXCECAO),
  };
}

export async function handleAulaDaEquipe(req, res) {
  const acao = req.body?.action;
  if (!ehDaEquipe(acao)) return res.status(400).json({ error: 'Ação inválida' });
  try {
    const auth = await verifyRequest(req);
    if (!auth?.tenantId) return responder(res, refusal(401, 'nao_autenticado', M.login));
    const { tenantId, uid } = auth;
    const [{ membro }, tenant] = await Promise.all([podeNoServidor(tenantId, uid, ACTIONS.AGENDA_MARCAR), lerAcademia(tenantId)]);
    const pessoa = pessoaDaAgenda(membro, uid);
    if (!pessoa) return responder(res, refusal(403, 'sem_permissao', M.semPermissao));
    if (!hasModule(tenant, MODULES.FALTOSOS)) return responder(res, refusal(403, 'so_gestao', M.soGestao));
    const agora = new Date();
    if (tenantBlocked(tenant, agora)) return responder(res, refusal(403, 'academia_bloqueada', ZAP_LEAD_MESSAGES.blocked));
    const limite = await checkRateLimit(`aula-equipe:${tenantId}:${uid}`, AULA_DA_EQUIPE_LIMITE);
    if (!limite.ok) return responder(res, refusal(429, 'limite', M.limite));
    try {
      return responder(res, await FAZER[acao]({ tenantId, pessoa, quem: quemDe(pessoa), porId: uid, agora, body: req.body, via: 'agenda' }));
    } catch (e) {
      if (FRASES_DA_AGENDA[e?.code]) return responder(res, refusal(409, e.code.toLowerCase(), FRASES_DA_AGENDA[e.code]));
      throw e;
    }
  } catch (e) {
    throw scrubbedError(acao, e);
  }
}

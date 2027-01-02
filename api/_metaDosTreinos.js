// Os treinos, as mensagens dos alunos e as avaliações físicas dentro da Meta
// diária da Gestão (Johnny, 31/12/2026: https://claude.ai/artifact/LRkHAtsUxWzHpWfvyqM3iX).
// Quem sabe é o STRONIX Coach: aqui se confere quem pede e se leva o que o
// Coach não tem (a frequência pela catraca, os dias combinados e as conversas
// de cancelamento). Nada do Coach fica guardado no Firestore.
import { verifyRequest } from './_firebaseAdmin.js';
import { podeNoServidor } from './_perfis.js';
import { checkRateLimit } from './_rateLimit.js';
import { lerAcademia } from './_coachDados.js';
import { responder } from './_catracaBase.js';
import { refusal, scrubbedError, tenantBlocked } from './_zapLead.js';
import { hojeDe, idValido, montarMeta } from './_coachMetaRegras.js';
import { lerMeta } from './_coachMetaDados.js';
import { chamarCoach, coachDaAcademia } from './_pedirAoCoach.js';
import { ACTIONS, isGestor, metaDe } from '../src/lib/acesso.js';
import { hasModule, MODULES } from '../src/lib/modules.js';
import { emConversaDeCancelar } from '../src/lib/coordenacao.js';

const LIMITE = { limit: 600, windowMs: 60 * 60 * 1000 };
// Onde se monta o treino. O caminho de cada tarefa vem do Coach.
const WEB_DO_COACH = 'https://stronix-coach.vercel.app';
const TIPOS = ['observacao', 'nota', 'checkin', 'combinado', 'avaliacao'];
const M = Object.freeze({
  login: 'Entre de novo para continuar.',
  pessoa: 'O seu acesso não inclui a Meta diária. Fale com o gestor.',
  semProfessor: 'Seu acesso ainda não está ligado a um professor. Fale com o gestor.',
  soGestao: 'Só a STRONIX Gestão tem esta tela.',
  bloqueada: 'O acesso desta academia está pausado. Fale com o gestor.',
  limite: 'Muitos pedidos. Tente de novo mais tarde.',
  pedido: 'Pedido inválido.',
  coachFora: 'O STRONIX Coach não respondeu agora. Tente de novo em instantes.',
  mudou: 'Essa tarefa já mudou. A lista foi atualizada.',
  deFora: 'Esse aluno não está na sua lista.',
  recusa: 'O STRONIX Coach não aceitou. Confira e tente de novo.',
});

const iso = (v) => {
  const d = typeof v?.toDate === 'function' ? v.toDate() : v instanceof Date ? v : typeof v === 'string' ? new Date(v) : null;
  return d && !Number.isNaN(d.getTime()) ? d.toISOString() : null;
};

// O professor que marcou a avaliação com o aluno que faltava: até o dia, ela
// não volta para a lista da coordenação.
export function combinadosDe(estados) {
  return estados.flatMap((d) => [d.tarefa, d.ultimaFeita]
    .filter((t) => t?.resultado === 'marcou_avaliacao' && t.dia && iso(t.feitaEm))
    .map((t) => ({ leadId: d.id, em: iso(t.feitaEm), dia: t.dia })));
}

async function pedidoDaLista(tenantId, tenant, professorId, agora) {
  const { leads, estados, config } = await lerMeta(tenantId, professorId);
  const hojeDia = hojeDe(agora);
  const { frequencia } = montarMeta({ estados, leads, config, tenant, hojeDia, agora });
  if (professorId) return { professorId, frequencia, avaliacoes: false, combinados: [], emConversa: [] };
  const estadoDe = new Map(estados.map((d) => [d.id, d]));
  return {
    professorId: null, frequencia, avaliacoes: true, combinados: combinadosDe(estados),
    emConversa: [...leads.values()].filter((l) => emConversaDeCancelar(l, { estado: estadoDe.get(l.id) ?? null, agora, hojeDia })).map((l) => l.id),
  };
}

// O que o Coach respondeu, na língua da tela.
function recusaDoCoach({ status, corpo }) {
  if (status === 409) return refusal(409, 'mudou', M.mudou);
  if (status === 404 && corpo?.error === 'aluno_de_fora') return refusal(404, 'aluno_de_fora', M.deFora);
  if (status === 422) return refusal(422, 'recusado', typeof corpo?.message === 'string' ? corpo.message.slice(0, 200) : M.recusa);
  return refusal(502, 'coach_fora', M.coachFora);
}

export async function handleMetaDosTreinos(req, res) {
  const acao = req.body?.action;
  const gravacao = acao === 'meta-treinos-gravar';
  if (!gravacao && acao !== 'meta-treinos') return res.status(400).json({ error: 'Ação inválida' });
  try {
    const auth = await verifyRequest(req);
    if (!auth?.tenantId) return responder(res, refusal(401, 'nao_autenticado', M.login));
    const { tenantId } = auth;
    const [{ pode, membro }, tenant] = await Promise.all([
      podeNoServidor(tenantId, auth.uid, ACTIONS.META_VER_OUTROS), lerAcademia(tenantId),
    ]);
    if (!membro) return responder(res, refusal(403, 'sem_acesso', M.pessoa));
    // Quem cuida da academia vê qualquer turma; o professor, só a dele.
    const veTodas = pode || isGestor(membro) || metaDe(membro) === 'coordenador';
    if (!veTodas && metaDe(membro) !== 'professor') return responder(res, refusal(403, 'sem_acesso', M.pessoa));
    if (!veTodas && !membro.professorId) return responder(res, refusal(403, 'sem_professor', M.semProfessor));
    if (!hasModule(tenant, MODULES.FALTOSOS)) return responder(res, refusal(403, 'so_gestao', M.soGestao));
    const agora = new Date();
    if (tenantBlocked(tenant, agora)) return responder(res, refusal(403, 'academia_bloqueada', M.bloqueada));
    const pedido = req.body;
    const invalido = refusal(400, 'dados_invalidos', M.pedido);
    if (pedido.professorId != null && !idValido(pedido.professorId)) return responder(res, invalido);
    const professorId = veTodas ? (pedido.professorId ?? null) : membro.professorId;
    if (gravacao && (!idValido(pedido.leadId) || !TIPOS.includes(pedido.tipo) || !pedido.dados || typeof pedido.dados !== 'object'
      || (pedido.tipo === 'avaliacao' && !veTodas))) return responder(res, invalido);
    const limite = await checkRateLimit(`${acao}:${tenantId}:${auth.uid}`, LIMITE);
    if (!limite.ok) return responder(res, refusal(429, 'limite', M.limite));

    const coach = coachDaAcademia(tenant);
    if (!coach) return gravacao ? responder(res, refusal(502, 'coach_fora', M.coachFora)) : res.status(200).json({ ligado: false });

    if (gravacao) {
      const r = await chamarCoach(coach, {
        acao: 'meta-da-gestao-gravar', tenant: tenantId, uid: auth.uid, nome: membro.name || 'Equipe',
        leadId: pedido.leadId, professorId: pedido.tipo === 'avaliacao' ? null : professorId, tipo: pedido.tipo, dados: pedido.dados,
      });
      return r.status === 200 && r.corpo?.ok === true
        ? res.status(200).json({ ok: true, avisado: r.corpo.avisado === true })
        : responder(res, recusaDoCoach(r));
    }
    const r = await chamarCoach(coach, { acao: 'meta-da-gestao', tenant: tenantId, pedido: await pedidoDaLista(tenantId, tenant, professorId, agora) });
    if (r.status === 404 && r.corpo?.error === 'desligada') return res.status(200).json({ ligado: false });
    if (r.status !== 200 || r.corpo?.ok !== true) return responder(res, recusaDoCoach(r));
    const { geradoEm, tarefas, feitos, roteiros } = r.corpo;
    return res.status(200).json({ ligado: true, coach: WEB_DO_COACH, geradoEm, tarefas, feitos, roteiros });
  } catch (e) {
    throw scrubbedError(String(acao).slice(0, 40), e);
  }
}

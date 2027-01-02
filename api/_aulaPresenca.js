// A presença na aula, confirmada pelo professor (Johnny, 22/12/2026). Um
// caminho só de gravação para as duas telas: o tablet do STRONIX Coach
// (coach-aula-confirmar, em _coachTurma.js, pela chave sck_) e a Agenda da
// Gestão (ações aula-*, aqui, pelo ID token), no POST do api/zap.js.
// - aula-chegadas: a hora em que cada aluno da aula passou na catraca.
// - aula-confirmar: quem fez a aula e quem faltou.
// Grava pelo servidor porque o professor com perfil próprio não grava a aula
// pelas regras do Firestore, e a hora da catraca não pode vir da tela.
// As regras moram em src/lib/agenda/presenca.js, e o banco em _coachAgendaDados.js.
import { verifyRequest } from './_firebaseAdmin.js';
import { podeNoServidor } from './_perfis.js';
import { checkRateLimit } from './_rateLimit.js';
import { lerAcademia } from './_coachDados.js';
import { responder } from './_catracaBase.js';
import { invalidData, refusal, scrubbedError, tenantBlocked, ZAP_LEAD_MESSAGES } from './_zapLead.js';
import { CHAVE_RE, LEAD_RE, montarSemana } from './_coachAgenda.js';
import { gravarNaAula, lerAluno, lerDiaDaTurma, lerPresencasDoDia } from './_coachAgendaDados.js';
import { ACTIONS, can } from '../src/lib/acesso.js';
import { hasModule, MODULES } from '../src/lib/modules.js';
import { situacaoParaMarcar } from '../src/lib/agenda/aluno.js';
import { FRASES_DA_AGENDA } from '../src/lib/agenda/errosDaAgenda.js';
import { alunosDaAula, chegadaNaAula, confirmarNoLido, impedeConfirmar } from '../src/lib/agenda/presenca.js';
import { marcarNoLido } from '../src/lib/agenda/reservas.js';
import { aulasDaSemana, instanteDaAula, segundaDe } from '../src/lib/agenda/semana.js';

const HORA = 60 * 60 * 1000;
export const PRESENCA_LIMITE = Object.freeze({ limit: 300, windowMs: HORA });
// Cada aluno posto na hora custa uma leitura da semana dele.
export const EXTRAS_MAX = 5;
const ALUNOS_MAX = 100;
// O programa da catraca dá sinal a cada poucos minutos.
const SEM_SINAL_MIN = 15;

export const PRESENCA_MENSAGENS = Object.freeze({
  login: 'Entre de novo na Gestão.',
  semPermissao: 'Só o professor da aula ou quem marca alunos na Agenda confirma a presença.',
  soGestao: 'A presença nas aulas é da STRONIX Gestão.',
  limite: 'Muitos pedidos. Tente de novo mais tarde.',
  chave: 'Aula inválida.',
  alunos: 'Lista de alunos inválida.',
  extras: 'Ponha até 5 alunos de cada vez.',
  aula: 'Esta aula não está mais na agenda.',
  aluno: 'Aluno não encontrado.',
});

const listaDeIds = (v, max) => {
  if (v == null) return [];
  return Array.isArray(v) && v.length <= max && v.every((id) => typeof id === 'string' && LEAD_RE.test(id)) ? [...new Set(v)] : null;
};

// { chave, presentes, faltas, extras } ou { refusal }.
export function lerConfirmacao(body) {
  const chave = body?.chave;
  if (typeof chave !== 'string' || !CHAVE_RE.test(chave) || !segundaDe(chave.slice(-15, -5))) return { refusal: invalidData('chave', PRESENCA_MENSAGENS.chave) };
  const presentes = listaDeIds(body.presentes, ALUNOS_MAX);
  const faltas = listaDeIds(body.faltas, ALUNOS_MAX);
  if (!presentes || !faltas) return { refusal: invalidData('presentes', PRESENCA_MENSAGENS.alunos) };
  const extras = listaDeIds(body.extras, EXTRAS_MAX);
  if (!extras) return { refusal: invalidData('extras', PRESENCA_MENSAGENS.extras) };
  return { value: { chave, presentes, faltas, extras } };
}

// A aula e a grade dela, ou null.
export async function acharAula(tenantId, chave, agora) {
  const dia = chave.slice(-15, -5);
  const { grades, fixos, docsDoDia } = await lerDiaDaTurma(tenantId, dia);
  const aula = aulasDaSemana({ grades, fixos, docs: docsDoDia, segunda: segundaDe(dia), agora }).find((a) => a.chave === chave);
  return aula ? { aula, grade: grades.find((g) => g.id === aula.gradeId) ?? null } : null;
}

// leadId → a hora da catraca que vale para a aula, só de quem passou.
export async function chegadasDaAula(tenantId, aula, leadIds) {
  const dias = await lerPresencasDoDia(tenantId, leadIds, aula.dia);
  return Object.fromEntries(Object.entries(dias)
    .map(([id, doDia]) => [id, chegadaNaAula(doDia, aula)]).filter(([, hora]) => hora));
}

// A situação da catraca para a tela não chamar de falta o que foi queda: `emDia`
// quando o último sinal cobre o horário (até agora, ou até o fim da aula).
export function catracaDaAula(tenant, aula, agora) {
  const c = tenant?.integrations?.catraca;
  const sinal = c?.lastSeenAt;
  const visto = sinal instanceof Date ? sinal : sinal?.toDate?.() ?? null;
  if (!visto) return { ligada: false, emDia: false };
  const inicio = instanteDaAula(aula.dia, aula.inicio)?.getTime() ?? agora.getTime();
  const fim = inicio + (Number(aula.duracaoMin) || 60) * 60000;
  return { ligada: true, emDia: visto.getTime() >= Math.min(fim, agora.getTime() - SEM_SINAL_MIN * 60000) };
}

// O aluno que apareceu sem marcar entra pelas mesmas travas da equipe: contrato
// da modalidade, limite da semana (ou reposição), outra aula na hora e vaga.
async function conferirExtra({ tenantId, leadId, chave, agora }) {
  const aluno = await lerAluno(tenantId, leadId);
  if (!aluno) return { refusal: refusal(404, 'aluno_nao_achado', PRESENCA_MENSAGENS.aluno, { leadId }) };
  const nome = String(aluno.name ?? '').trim() || null;
  const sem = await montarSemana({ tenantId, leadId, segunda: segundaDe(chave.slice(-15, -5)), agora });
  const aula = sem.aulas.find((a) => a.chave === chave);
  if (!aula) return { refusal: refusal(404, 'aula_nao_encontrada', PRESENCA_MENSAGENS.aula) };
  const s = situacaoParaMarcar({
    aula, aluno: { leadId }, contratos: sem.contratos, planos: sem.planos, aulas: sem.aulas, modalities: sem.modalidades,
    saldo: sem.saldoDe(aula.modalidadeId, aula.dia),
  });
  if (!s.pode) return { refusal: refusal(409, 'nao_pode_entrar', `${nome ?? 'Aluno'}: ${s.texto}`, { leadId, motivo: s.motivo }) };
  return { value: { aluno: { leadId, nome }, contractId: s.contrato?.id ?? null, origem: s.origem ?? 'checkin', creditoUsado: s.creditoUsado ?? null } };
}

// Confirma a aula. `quem` é { nome, via, ... }, gravado em concluidaPor; `porId`
// vai no atualizadoPorId. Devolve { status, body }.
export async function confirmarAula({ tenantId, pedido, achada, quem, porId, corrigeDepois, agora }) {
  const { aula, grade } = achada;
  const impede = impedeConfirmar(aula, { agora, corrigeDepois });
  if (impede) return refusal(409, impede.toLowerCase(), FRASES_DA_AGENDA[impede]);

  const jaNaAula = new Set(alunosDaAula(aula).map((r) => r.leadId));
  const extras = [];
  for (const leadId of pedido.extras.filter((id) => !jaNaAula.has(id))) {
    const e = await conferirExtra({ tenantId, leadId, chave: pedido.chave, agora });
    if (e.refusal) return e.refusal;
    extras.push(e.value);
  }
  const presentes = [...new Set([...pedido.presentes, ...pedido.extras])];
  const chegadas = await chegadasDaAula(tenantId, aula, [...presentes, ...pedido.faltas]);
  try {
    const resultado = await gravarNaAula({
      tenantId, aula, grade, agora, porId,
      mudar: (lido) => {
        let { reservas } = lido;
        for (const e of extras) {
          ({ reservas } = marcarNoLido({ ...lido, reservas }, { ...e, agora, porUid: porId, marca: { naHora: true } }));
        }
        return confirmarNoLido({ ...lido, reservas }, { presentes, faltas: pedido.faltas, chegadas, quem, agora });
      },
    });
    return { status: 200, body: { ok: true, ...resultado, confirmada: { em: agora.toISOString(), por: quem.nome ?? null } } };
  } catch (e) {
    if (FRASES_DA_AGENDA[e?.code]) return refusal(409, e.code.toLowerCase(), FRASES_DA_AGENDA[e.code]);
    throw e;
  }
}

export async function handleAulaPresenca(req, res) {
  const acao = req.body?.action;
  if (acao !== 'aula-chegadas' && acao !== 'aula-confirmar') return res.status(400).json({ error: 'Ação inválida' });
  try {
    const auth = await verifyRequest(req);
    if (!auth?.tenantId) return responder(res, refusal(401, 'nao_autenticado', PRESENCA_MENSAGENS.login));
    const { tenantId } = auth;
    const [{ membro }, tenant] = await Promise.all([podeNoServidor(tenantId, auth.uid, ACTIONS.AGENDA_MARCAR), lerAcademia(tenantId)]);
    if (!membro) return responder(res, refusal(403, 'sem_permissao', PRESENCA_MENSAGENS.semPermissao));
    if (!hasModule(tenant, MODULES.FALTOSOS)) return responder(res, refusal(403, 'so_gestao', PRESENCA_MENSAGENS.soGestao));
    const agora = new Date();
    if (tenantBlocked(tenant, agora)) return responder(res, refusal(403, 'academia_bloqueada', ZAP_LEAD_MESSAGES.blocked));
    const limite = await checkRateLimit(`aula-presenca:${tenantId}:${auth.uid}`, PRESENCA_LIMITE);
    if (!limite.ok) return responder(res, refusal(429, 'limite', PRESENCA_MENSAGENS.limite));

    const pedido = lerConfirmacao(req.body);
    if (pedido.refusal) return responder(res, pedido.refusal);
    const achada = await acharAula(tenantId, pedido.value.chave, agora);
    if (!achada) return responder(res, refusal(404, 'aula_nao_encontrada', PRESENCA_MENSAGENS.aula));

    // O gestor e a recepção marcam aluno em qualquer aula; o professor, na dele.
    const marca = can(membro, ACTIONS.AGENDA_MARCAR);
    const daAula = Boolean(membro.professorId) && membro.professorId === achada.aula.professorId && can(membro, ACTIONS.TELA_AGENDA);
    if (!marca && !daAula) return responder(res, refusal(403, 'sem_permissao', PRESENCA_MENSAGENS.semPermissao));

    if (acao === 'aula-chegadas') {
      const chegadas = await chegadasDaAula(tenantId, achada.aula, alunosDaAula(achada.aula).map((r) => r.leadId));
      return res.status(200).json({ chegadas, catraca: catracaDaAula(tenant, achada.aula, agora) });
    }
    return responder(res, await confirmarAula({
      tenantId, pedido: pedido.value, achada, agora, porId: auth.uid, corrigeDepois: marca,
      quem: { nome: String(membro.name ?? '').trim() || null, uid: auth.uid, via: 'agenda' },
    }));
  } catch (e) {
    throw scrubbedError(acao, e);
  }
}

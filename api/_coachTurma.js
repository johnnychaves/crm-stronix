// O modo turma do STRONIX Coach: o tablet da academia abre as aulas do dia com
// o professor do horário e os alunos marcados (fixos, check-in e reposição) e a
// fila. Uma ação, coach-aulas-do-dia, do Coach, pela chave sck_ (como a
// coach-alunos), pelo POST do api/zap.js. Só lê.
// O Coach acha o aluno pelo stronilead_id (o leadId) e o professor pelo
// stronilead_professor_id do membro. Proposta aprovada pelo Johnny em
// 07/12/2026: https://claude.ai/artifact/PZxHR5J2n1uEPy6fBsoCJB (PR 2 de 4).
// O banco mora no _coachAgendaDados.js.
import { checkRateLimit } from './_rateLimit.js';
import { invalidData, refusal, scrubbedError } from './_zapLead.js';
import { responder } from './_catracaBase.js';
import { diaValido, diasEntre, hojeEmBrasilia } from '../src/lib/faltosos/dias.js';
import { aulasDaSemana, segundaDe } from '../src/lib/agenda/semana.js';
import { lerDiaDaTurma } from './_coachAgendaDados.js';

const HORA = 60 * 60 * 1000;
// O tablet relê as aulas ao abrir e de tempos em tempos; vários tablets por academia.
export const TURMA_LIMITE = Object.freeze({ limit: 600, windowMs: HORA });
// O tablet pede o dia de hoje; ontem e amanhã servem para a virada do dia e para preparar a aula.
export const TURMA_DIAS = 1;

export const TURMA_MENSAGENS = Object.freeze({
  limite: 'Muitos pedidos. Tente de novo mais tarde.',
  dia: 'Dia fora do modo turma.',
});

// Quem está na aula: marcados, presentes e faltas (a reserva cancelada sai).
const NA_AULA = new Set(['marcada', 'presente', 'faltou']);

const nomeDe = (v) => String(v ?? '').trim() || null;

// A aula como o tablet usa. Nada de telefone, contrato ou ficha: só o id e o nome.
export function aulaParaATurma(aula, modalidades) {
  return {
    chave: aula.chave,
    gradeId: aula.gradeId,
    gradeNome: aula.gradeName ?? null,
    modalidade: { id: aula.modalidadeId ?? null, nome: modalidades.find((m) => m?.id === aula.modalidadeId)?.name ?? null },
    dia: aula.dia,
    inicio: aula.inicio,
    duracaoMin: aula.duracaoMin ?? null,
    vagas: aula.vagas ?? null,
    status: aula.status,
    professor: aula.professorId ? { id: aula.professorId, nome: nomeDe(aula.professorName) } : null,
    alunos: aula.reservas
      .filter((r) => r?.leadId && NA_AULA.has(r.status))
      .map((r) => ({ leadId: r.leadId, nome: nomeDe(r.nome), origem: r.origem ?? null, status: r.status })),
    fila: aula.fila.filter((f) => f?.leadId).map((f) => ({ leadId: f.leadId, nome: nomeDe(f.nome) })),
  };
}

export async function handleTurma(req, res, abrirPeloCoach) {
  try {
    const acesso = await abrirPeloCoach(req);
    if (acesso.refusal) return responder(res, acesso.refusal);
    const { tenantId } = acesso;
    const limite = await checkRateLimit(`coach-turma:${tenantId}`, TURMA_LIMITE);
    if (!limite.ok) return responder(res, refusal(429, 'limite', TURMA_MENSAGENS.limite));

    const agora = new Date();
    const hoje = hojeEmBrasilia(agora);
    const pedido = req.body?.dia;
    const dia = pedido == null || pedido === '' ? hoje : pedido;
    if (typeof dia !== 'string' || !diaValido(dia) || Math.abs(diasEntre(hoje, dia)) > TURMA_DIAS) {
      return responder(res, invalidData('dia', TURMA_MENSAGENS.dia));
    }

    const { grades, fixos, modalidades, docsDoDia } = await lerDiaDaTurma(tenantId, dia);
    const aulas = aulasDaSemana({ grades, fixos, docs: docsDoDia, segunda: segundaDe(dia), agora })
      .filter((a) => a.dia === dia)
      .map((a) => aulaParaATurma(a, modalidades));
    return res.status(200).json({ geradoEm: agora.toISOString(), hoje, dia, aulas });
  } catch (e) {
    throw scrubbedError('coach-aulas-do-dia', e);
  }
}

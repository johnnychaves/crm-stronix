// A agenda da equipe no STRONIX Coach (coach-semana, só lê): a semana inteira da
// academia, com as turmas, os alunos de cada uma e as aulas experimentais com o
// passe livre. Do Coach, pela chave sck_, pelo POST do api/zap.js. A agenda mora
// só aqui: o Coach pergunta a cada abertura e não guarda cópia. Quem é o
// professor e o que ele vê primeiro é o Coach que resolve, porque todo professor
// vê a academia inteira (Johnny, 27/12/2026).
// As contas da resposta estão no _coachSemanaRegras.js, e o banco, no
// _coachAgendaDados.js.
import { checkRateLimit } from './_rateLimit.js';
import { invalidData, refusal, scrubbedError } from './_zapLead.js';
import { responder } from './_catracaBase.js';
import { instanteDeBrasilia } from './_horarioDeBrasilia.js';
import { hojeEmBrasilia, somarDias } from '../src/lib/faltosos/dias.js';
import { aulaFutura, aulasDaSemana, instanteDaAula, segundaDe } from '../src/lib/agenda/semana.js';
import { CHEGADA_ANTES_MIN } from '../src/lib/agenda/presenca.js';
import { foraDaAgenda } from '../src/lib/agenda/aluno.js';
import { lerContratosGuardados, lerPresencasDoDia, lerSemanaDaEquipe } from './_coachAgendaDados.js';
import { aulaParaATurma } from './_coachTurma.js';
import { experimentaisParaOCoach, semanaValida } from './_coachSemanaRegras.js';

const HORA = 60 * 60 * 1000;
// A tela aberta pergunta uma vez por minuto; conta uma equipe inteira com a tela aberta.
export const SEMANA_LIMITE = Object.freeze({ limit: 3000, windowMs: HORA });

export const SEMANA_MENSAGENS = Object.freeze({
  limite: 'Muitos pedidos. Tente de novo mais tarde.',
  segunda: 'Semana fora da agenda.',
});

// As aulas da semana com quem não ocupa vaga marcado (trancado ou sem contrato no
// dia), como a Agenda da semana mostra. Só a aula futura precisa dos contratos.
export async function aulasComVagas(tenantId, base, segunda, agora) {
  const { grades, fixos, planos, docsDaSemana } = base;
  const primeira = aulasDaSemana({ grades, fixos, docs: docsDaSemana, segunda, agora });
  const marcados = new Set(primeira
    .filter((a) => a.status === 'aberta' && aulaFutura(a.dia, a.inicio, agora))
    .flatMap((a) => a.reservas.filter((r) => r?.status === 'marcada' && r.leadId).map((r) => r.leadId)));
  if (marcados.size === 0) return primeira;
  const contratos = await lerContratosGuardados(tenantId, [...marcados], agora);
  return aulasDaSemana({ grades, fixos, docs: docsDaSemana, segunda, agora, foraDe: foraDaAgenda({ contratos, planos }) });
}

function turmaParaOCoach(aula, modalidades, opcoes) {
  const fora = new Map(aula.reservas.filter((r) => r?.fora).map((r) => [r.leadId, r.fora]));
  const turma = aulaParaATurma(aula, modalidades, opcoes);
  return {
    ...turma,
    ocupadas: aula.ocupadas,
    alunos: turma.alunos.map((a) => ({ ...a, fora: fora.get(a.leadId) ?? null })),
    canceladaMotivo: aula.status === 'cancelada' ? aula.canceladaMotivo ?? null : null,
  };
}

export async function handleSemana(req, res, abrirPeloCoach) {
  try {
    const acesso = await abrirPeloCoach(req);
    if (acesso.refusal) return responder(res, acesso.refusal);
    const { tenantId, tenant } = acesso;
    const limite = await checkRateLimit(`coach-semana:${tenantId}`, SEMANA_LIMITE);
    if (!limite.ok) return responder(res, refusal(429, 'limite', SEMANA_MENSAGENS.limite));

    const agora = new Date();
    const hoje = hojeEmBrasilia(agora);
    const segunda = req.body?.segunda ?? segundaDe(hoje);
    if (!semanaValida(segunda, segundaDe(hoje))) return responder(res, invalidData('segunda', SEMANA_MENSAGENS.segunda));

    const base = await lerSemanaDaEquipe(tenantId, segunda, {
      de: instanteDeBrasilia(segunda, '00:00'), ate: instanteDeBrasilia(somarDias(segunda, 7), '00:00'),
    });
    const aulas = await aulasComVagas(tenantId, base, segunda, agora);
    // A chegada pela catraca só serve à aula de hoje, da hora em que se chega em diante.
    const chegando = aulas.filter((a) => a.dia === hoje && instanteDaAula(a.dia, a.inicio).getTime() - CHEGADA_ANTES_MIN * 60000 <= agora.getTime());
    const presencas = await lerPresencasDoDia(tenantId, chegando.flatMap((a) => a.reservas.map((r) => r?.leadId)), hoje);
    return res.status(200).json({
      geradoEm: agora.toISOString(),
      hoje,
      segunda,
      aulas: aulas.map((a) => turmaParaOCoach(a, base.modalidades, { presencas: a.dia === hoje ? presencas : {}, tenant, agora })),
      experimentais: experimentaisParaOCoach({ ...base.experimentais, hoje }),
    });
  } catch (e) {
    throw scrubbedError('coach-semana', e);
  }
}

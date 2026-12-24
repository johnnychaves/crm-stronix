// A agenda do aluno pelo app do STRONIX Coach. Quatro ações, todas do Coach,
// pela chave sck_ (como a coach-alunos), pelo POST do api/zap.js:
// - coach-agenda: a semana do aluno (aulas que ele vê, o que pode fazer em cada
//   uma, os colegas marcados), as modalidades com uso e reposição e as próximas
//   aulas dele. Só lê.
// - coach-agenda-marcar, coach-agenda-cancelar e coach-agenda-fila: gravam.
// O Coach confere quem é o aluno (login, stronilead_id e acesso_liberado) antes
// de chamar; aqui chega o `leadId`. O STRONIX 2.0 é o dono da agenda: o Coach
// não guarda turma, vaga nem regra. As travas do aluno moram no
// _coachAgendaRegras.js e o banco no _coachAgendaDados.js.
// Plano: https://claude.ai/artifact/QRspDTP7FjtWMmAw46uC6f (PR 1).
import { checkRateLimit } from './_rateLimit.js';
import { invalidData, refusal, scrubbedError } from './_zapLead.js';
import { responder } from './_catracaBase.js';
import { diaValido, diasEntre, hojeEmBrasilia, somarDias } from '../src/lib/faltosos/dias.js';
import { foraDaAgenda, proximasAulasDoAluno } from '../src/lib/agenda/aluno.js';
import { quemSobe } from '../src/lib/agenda/fila.js';
import { saldoDeReposicao } from '../src/lib/agenda/reposicao.js';
import { aulaFutura, aulasDaSemana, segundaDe } from '../src/lib/agenda/semana.js';
import {
  cancelarNoLido, entrarNaFilaDoLido, marcarNoLido, sairDaFilaDoLido,
} from '../src/lib/agenda/reservas.js';
import { acaoDoAluno, aulaParaOApp, aulaVisivel, modalidadesDoAluno, prazosDoAluno } from './_coachAgendaRegras.js';
import { gravarNaAula, lerAluno, lerAulasDoAluno, lerBloqueioNoApp, lerContratosDe, lerSemana } from './_coachAgendaDados.js';

const HORA = 60 * 60 * 1000;
// Por aluno: ver a semana várias vezes ao dia cabe folgado; gravar, menos.
// Por academia, um teto para a chave vazada não varrer a agenda.
export const AGENDA_LIMITES = Object.freeze({
  aluno: { limit: 150, windowMs: HORA },
  gravar: { limit: 40, windowMs: HORA },
  academia: { limit: 6000, windowMs: HORA },
});
// Quanto o app anda na agenda: a semana passada e até 10 semanas à frente (o
// check-in abre no máximo 60 dias antes).
export const SEMANAS_ATRAS = 1;
export const SEMANAS_A_FRENTE = 10;
export const PROXIMAS_DIAS = 14;
// Quem gravou, no lugar do uid de alguém da equipe.
export const PELO_APP = 'app-aluno';

export const LEAD_RE = /^[A-Za-z0-9_-]{1,128}$/;
export const CHAVE_RE = /^[A-Za-z0-9_-]{1,128}_\d{4}-\d{2}-\d{2}_\d{4}$/;

export const AGENDA_MENSAGENS = Object.freeze({
  limite: 'Muitos pedidos. Tente de novo mais tarde.',
  aluno: 'Aluno não encontrado.',
  leadId: 'Aluno inválido.',
  chave: 'Aula inválida.',
  semana: 'Semana fora da agenda.',
  entrar: 'Diga se é para entrar ou sair da fila.',
  aula: 'Esta aula não está mais na agenda.',
  naoPode: 'Não dá para fazer isso nesta aula.',
});

// Os erros da gravação (src/lib/agenda/reservas.js) na voz do aluno.
export const FRASES_DO_ALUNO = Object.freeze({
  JA_MARCADO: 'Você já está nesta aula.',
  LOTADA: 'A aula lotou agora há pouco. Tente a fila.',
  NAO_MARCADO: 'Você já não estava nesta aula.',
  AULA_FECHADA: 'Esta aula não aceita mais mudanças.',
  ACIMA_DAS_VAGAS: 'Não deu para cancelar pelo app. Fale com a recepção.',
  JA_NA_FILA: 'Você já está na fila.',
  NAO_NA_FILA: 'Você já não estava na fila.',
  TEM_VAGA: 'Abriu uma vaga. Marque a aula direto.',
  FILA_CHEIA: 'A fila desta aula está cheia.',
  FILA_FECHADA: 'A fila desta aula já fechou.',
});

export async function handleAgenda(req, res, abrirPeloCoach) {
  const acao = req.body?.action;
  const nome = typeof acao === 'string' ? acao : 'coach-agenda';
  try {
    const acesso = await abrirPeloCoach(req);
    if (acesso.refusal) return responder(res, acesso.refusal);
    const { tenantId } = acesso;
    const leadId = req.body?.leadId;
    if (typeof leadId !== 'string' || !LEAD_RE.test(leadId)) return responder(res, invalidData('leadId', AGENDA_MENSAGENS.leadId));

    const grava = acao !== 'coach-agenda';
    const limites = await Promise.all([
      checkRateLimit(`coach-agenda:${tenantId}`, AGENDA_LIMITES.academia),
      checkRateLimit(`coach-agenda:${tenantId}:${leadId}`, AGENDA_LIMITES.aluno),
      grava ? checkRateLimit(`coach-agenda-gravar:${tenantId}:${leadId}`, AGENDA_LIMITES.gravar) : { ok: true },
    ]);
    if (limites.some((l) => !l.ok)) return responder(res, refusal(429, 'limite', AGENDA_MENSAGENS.limite));

    const aluno = await lerAluno(tenantId, leadId);
    if (!aluno) return responder(res, refusal(404, 'aluno_nao_encontrado', AGENDA_MENSAGENS.aluno));
    const agora = new Date();
    aluno.bloqueado = await lerBloqueioNoApp(tenantId, aluno, hojeEmBrasilia(agora));
    if (acao === 'coach-agenda') return await ver(req, res, { tenantId, aluno, agora });
    return await gravar(req, res, { acao, tenantId, aluno, agora });
  } catch (e) {
    throw scrubbedError(nome, e);
  }
}

// A semana montada para o aluno. Os contratos dos colegas só são lidos onde
// mudam a conta: nas aulas futuras cheias ou com fila, quem não tem contrato
// valendo (ou está trancado) não ocupa vaga, como na tela da equipe. Fora
// delas, ninguém além do aluno fica de fora.
export async function montarSemana({ tenantId, leadId, segunda, agora }) {
  const base = await lerSemana(tenantId, leadId, segunda);
  const { grades, fixos, planos, docsDaSemana } = base;
  const doAluno = foraDaAgenda({ contratos: base.contratos, planos });
  const soDoAluno = (l, m, d) => (l === leadId ? doAluno(l, m, d) : null);
  const primeira = aulasDaSemana({ grades, fixos, docs: docsDaSemana, segunda, agora, foraDe: soDoAluno });

  const outros = new Set();
  for (const a of primeira) {
    if (a.status !== 'aberta' || !aulaFutura(a.dia, a.inicio, agora)) continue;
    if (a.ocupadas < Number(a.vagas) && a.fila.length === 0) continue;
    a.reservas.forEach((r) => r?.status === 'marcada' && outros.add(r.leadId));
    a.fila.forEach((e) => outros.add(e?.leadId));
  }
  outros.delete(leadId);
  outros.delete(undefined);
  const contratos = outros.size ? [...base.contratos, ...(await lerContratosDe(tenantId, [...outros]))] : base.contratos;
  const conhecidos = new Set([leadId, ...outros]);
  const todos = foraDaAgenda({ contratos, planos });
  const foraDe = (l, m, d) => (conhecidos.has(l) ? todos(l, m, d) : null);
  const aulas = outros.size ? aulasDaSemana({ grades, fixos, docs: docsDaSemana, segunda, agora, foraDe }) : primeira;

  const memo = new Map();
  const saldoDe = (modalidadeId, dia) => {
    const k = `${modalidadeId}|${dia}`;
    if (!memo.has(k)) {
      memo.set(k, saldoDeReposicao({ leadId, modalidadeId, dia, contratos: base.contratos, planos, docs: base.docsDoAluno, grades, fixos }));
    }
    return memo.get(k);
  };
  return { ...base, contratosDeTodos: contratos, aulas, foraDe, saldoDe };
}

const nomeDaModalidade = (modalidades, id) => modalidades.find((m) => m?.id === id)?.name ?? null;

function acaoDe(sem, aula, aluno, agora) {
  return acaoDoAluno({
    aula, leadId: aluno.id, contratos: sem.contratos, planos: sem.planos, aulasDaSemana: sem.aulas,
    modalities: sem.modalidades, saldoDe: sem.saldoDe, agora, bloqueado: aluno.bloqueado,
  });
}

function semanaPedida(valor, hoje) {
  const atual = segundaDe(hoje);
  if (valor == null || valor === '') return atual;
  if (typeof valor !== 'string' || !diaValido(valor)) return null;
  const segunda = segundaDe(valor);
  const distancia = diasEntre(atual, segunda);
  return distancia >= -7 * SEMANAS_ATRAS && distancia <= 7 * SEMANAS_A_FRENTE ? segunda : null;
}

async function ver(req, res, { tenantId, aluno, agora }) {
  const hoje = hojeEmBrasilia(agora);
  const segunda = semanaPedida(req.body?.semana, hoje);
  if (!segunda) return responder(res, invalidData('semana', AGENDA_MENSAGENS.semana));
  const leadId = aluno.id;
  const sem = await montarSemana({ tenantId, leadId, segunda, agora });
  const gradesPor = new Map(sem.grades.map((g) => [g.id, g]));

  const aulas = sem.aulas
    .filter((aula) => aulaVisivel({ aula, grade: gradesPor.get(aula.gradeId), leadId, contratos: sem.contratos, planos: sem.planos }))
    .map((aula) => aulaParaOApp({
      aula, leadId, acao: acaoDe(sem, aula, aluno, agora),
      modalidadeNome: nomeDaModalidade(sem.modalidades, aula.modalidadeId), prazos: prazosDoAluno(aula, agora),
    }));

  const dias = Array.from({ length: 7 }, (_, i) => somarDias(segunda, i)).filter((d) => d >= hoje);
  const modalidades = modalidadesDoAluno({
    dias: dias.length ? dias : [segunda], leadId, contratos: sem.contratos, planos: sem.planos,
    aulasDaSemana: sem.aulas, modalities: sem.modalidades, saldoDe: sem.saldoDe,
  });

  const proximas = proximasAulasDoAluno({
    leadId, fixos: sem.fixos, grades: sem.grades, docs: sem.docsDoAluno, hoje, dias: PROXIMAS_DIAS, agora, foraDe: sem.foraDe,
  }).map((a) => ({
    chave: a.chave, dia: a.dia, inicio: a.inicio, origem: a.origem,
    modalidade: { id: a.modalidadeId ?? null, nome: nomeDaModalidade(sem.modalidades, a.modalidadeId) },
    ...(a.cancelada ? { canceladaPelaAcademia: true } : {}),
  }));

  return res.status(200).json({ geradoEm: agora.toISOString(), hoje, semana: segunda, modalidades, aulas, proximas });
}

// O que o app pediu (`pedido`, o tipo da ação) e a aula não deixa. Quando a
// aula pede outra coisa (lotada pede a fila; com vaga, marcar direto; cancelar
// sem estar marcado), a recusa diz isso; senão, o motivo da aula.
function recusaDaAcao(a, pedido) {
  if (pedido === 'marcar' && a?.tipo === 'fila') return refusal(409, 'lotada', a.texto);
  if (pedido === 'fila' && a?.tipo === 'marcar') return refusal(409, 'tem_vaga', FRASES_DO_ALUNO.TEM_VAGA);
  // Marcado na aula que começou e aula cancelada vêm com o motivo delas.
  const daAula = a?.tipo === null && ['comecou', 'cancelada', 'trancado', 'sem-contrato', 'fila-fechada'].includes(a.motivo);
  if (pedido === 'cancelar' && !daAula) return refusal(409, 'nao_marcado', FRASES_DO_ALUNO.NAO_MARCADO);
  if (pedido === 'sair-da-fila' && !daAula) return refusal(409, 'nao_na_fila', FRASES_DO_ALUNO.NAO_NA_FILA);
  if (a?.tipo) return refusal(409, 'nao_pode', AGENDA_MENSAGENS.naoPode);
  return refusal(409, a?.motivo ?? 'nao_pode', a?.texto ?? AGENDA_MENSAGENS.naoPode);
}

async function gravar(req, res, { acao, tenantId, aluno, agora }) {
  if (!['coach-agenda-marcar', 'coach-agenda-cancelar', 'coach-agenda-fila'].includes(acao)) {
    return res.status(400).json({ error: 'Ação inválida' });
  }
  const chave = req.body?.chave;
  if (typeof chave !== 'string' || !CHAVE_RE.test(chave)) return responder(res, invalidData('chave', AGENDA_MENSAGENS.chave));
  const entrar = req.body?.entrar;
  if (acao === 'coach-agenda-fila' && typeof entrar !== 'boolean') return responder(res, invalidData('entrar', AGENDA_MENSAGENS.entrar));

  const leadId = aluno.id;
  const dia = chave.slice(-15, -5);
  const segunda = segundaDe(dia);
  if (!segunda) return responder(res, invalidData('chave', AGENDA_MENSAGENS.chave));
  const sem = await montarSemana({ tenantId, leadId, segunda, agora });
  const aula = sem.aulas.find((a) => a.chave === chave);
  const grade = sem.grades.find((g) => g.id === aula?.gradeId) ?? null;
  if (!aula || !aulaVisivel({ aula, grade, leadId, contratos: sem.contratos, planos: sem.planos })) {
    return responder(res, refusal(404, 'aula_nao_encontrada', AGENDA_MENSAGENS.aula));
  }
  const pode = acaoDe(sem, aula, aluno, agora);
  // O mapa de quem não ocupa vaga nesta aula, que a gravação libera se precisar.
  const fora = Object.fromEntries(aula.reservas.filter((r) => r?.fora).map((r) => [r.leadId, r.fora]));
  const prazos = grade?.prazos ?? aula.prazos;
  const nome = String(aluno.name ?? '').trim() || null;
  const quem = { leadId, nome };
  const resumo = { chave: aula.chave, dia: aula.dia, inicio: aula.inicio, modalidade: { id: aula.modalidadeId ?? null, nome: nomeDaModalidade(sem.modalidades, aula.modalidadeId) } };
  const naAula = (mudar) => gravarNaAula({ tenantId, aula, grade, agora, porId: PELO_APP, mudar });

  try {
    if (acao === 'coach-agenda-marcar') {
      if (pode.tipo !== 'marcar') return responder(res, recusaDaAcao(pode, 'marcar'));
      await naAula((lido) => {
        const { reservas, fila } = marcarNoLido(lido, {
          aluno: quem, contractId: pode.contractId, agora, porUid: PELO_APP, origem: pode.origem,
          creditoUsado: pode.creditoUsado, fora, marca: { via: 'app' },
        });
        return { reservas, extra: { fila } };
      });
      return res.status(200).json({ ok: true, origem: pode.origem, aula: resumo });
    }

    if (acao === 'coach-agenda-cancelar') {
      if (pode.tipo !== 'cancelar') return responder(res, recusaDaAcao(pode, 'cancelar'));
      // Fora do prazo o app mostra o aviso e manda de novo com a confirmação.
      if (!pode.noPrazo && req.body?.foraDoPrazo !== true) return responder(res, refusal(409, 'fora_do_prazo', pode.texto));
      const { promover } = await quemSobe({
        aula, contratos: sem.contratosDeTodos, planos: sem.planos, aulas: sem.aulas, modalities: sem.modalidades, sai: leadId,
        lerSaldo: async (outro) => saldoDeReposicao({
          leadId: outro, modalidadeId: aula.modalidadeId, dia: aula.dia, contratos: sem.contratosDeTodos.filter((c) => c?.leadId === outro),
          planos: sem.planos, docs: await lerAulasDoAluno(tenantId, outro), grades: sem.grades, fixos: sem.fixos,
        }),
      });
      const subiu = await naAula((lido) => {
        const r = cancelarNoLido(lido, {
          leadId, noPrazo: pode.noPrazo, agora, porUid: PELO_APP, promover, fora, prazos, marca: { canceladaVia: 'app' },
        });
        return { reservas: r.reservas, extra: { fila: r.fila }, resultado: r.subiu };
      });
      // O Coach avisa quem subiu da fila (push). Só o id do aluno sai daqui.
      return res.status(200).json({ ok: true, noPrazo: pode.noPrazo, aula: resumo, subiu: subiu ? { leadId: subiu.leadId } : null });
    }

    if (entrar) {
      if (pode.tipo !== 'fila') return responder(res, recusaDaAcao(pode, 'fila'));
      await naAula((lido) => ({
        reservas: lido.reservas,
        extra: { fila: entrarNaFilaDoLido(lido, { aluno: quem, agora, porUid: PELO_APP, fora, prazos, marca: { via: 'app' } }) },
      }));
      return res.status(200).json({ ok: true, naFila: true, aula: resumo });
    }
    if (pode.tipo !== 'sair-da-fila') return responder(res, recusaDaAcao(pode, 'sair-da-fila'));
    await naAula((lido) => ({ reservas: lido.reservas, extra: { fila: sairDaFilaDoLido(lido, leadId) } }));
    return res.status(200).json({ ok: true, naFila: false, aula: resumo });
  } catch (e) {
    if (FRASES_DO_ALUNO[e?.code]) return responder(res, refusal(409, e.code.toLowerCase(), FRASES_DO_ALUNO[e.code]));
    throw e;
  }
}

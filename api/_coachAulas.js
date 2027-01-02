// O que a equipe faz na agenda pelo STRONIX Coach, pela chave sck_, pelo POST do
// api/zap.js. Todas levam `pessoa` (como a coach-meta), e o papel e o professor
// são relidos aqui antes de qualquer gravação:
// - coach-semana-marcar { chave, leadId, motivo? }: motivo é a exceção, só da
//   coordenação e do gestor;
// - coach-semana-cancelar { chave, leadId, foraDoPrazo? };
// - coach-semana-destinos { chave, leadId, segunda? }: para onde dá para levar
//   (só lê);
// - coach-semana-reagendar { chave, para, leadId, foraDoPrazo? };
// - coach-semana-confirmar { chave, presentes, faltas, extras };
// - coach-semana-experimental { id, veio, como? }.
// As contas são as da Agenda daqui (src/lib/agenda) e as regras da equipe, do
// _coachAulasRegras.js. O banco é o _coachAgendaDados.js.
import { checkRateLimit } from './_rateLimit.js';
import { invalidData, refusal, scrubbedError } from './_zapLead.js';
import { responder } from './_catracaBase.js';
import { academiaAtiva } from './_coachEquipe.js';
import { lerPessoa } from './_coachMetaRegras.js';
import { pessoaDaEquipe, quemDe } from './_coachMetaDados.js';
import { hojeEmBrasilia } from '../src/lib/faltosos/dias.js';
import { avisoDePrazo, situacaoParaMarcar } from '../src/lib/agenda/aluno.js';
import { quemSobe } from '../src/lib/agenda/fila.js';
import { ehDoFixo, saldoDeReposicao } from '../src/lib/agenda/reposicao.js';
import { aulaFutura, segundaDe } from '../src/lib/agenda/semana.js';
import { cancelarNoLido, marcarNoLido, valendo } from '../src/lib/agenda/reservas.js';
import { FRASES_DA_AGENDA } from '../src/lib/agenda/errosDaAgenda.js';
import { CHAVE_RE, LEAD_RE, montarSemana } from './_coachAgenda.js';
import { acharAula, confirmarAula, lerConfirmacao } from './_aulaPresenca.js';
import { semanaValida } from './_coachSemanaRegras.js';
import { gravarNaAula, gravarNasAulas, gravarRecadoDaExperimental, lerAluno, lerAulasDoAluno, lerBloqueio } from './_coachAgendaDados.js';
import {
  lerMotivo, lerRecado, linhaDaFicha, LINHAS, marcaDaSaida, mexeEmTudo, mexeNaAula, recadoDaExperimental, semanaDepoisDaSaida,
} from './_coachAulasRegras.js';

const HORA = 60 * 60 * 1000;
export const AULAS_LIMITE = Object.freeze({ limit: 2000, windowMs: HORA });

export const AULAS_MENSAGENS = Object.freeze({
  limite: 'Muitos pedidos. Tente de novo mais tarde.',
  bloqueada: 'O acesso da academia está suspenso.',
  pessoa: 'Seu acesso mudou. Entre de novo.',
  pedido: 'Pedido inválido.',
  chave: 'Aula inválida.',
  segunda: 'Semana fora da agenda.',
  aula: 'Esta aula não está mais na agenda.',
  aluno: 'Aluno não encontrado.',
  deOutro: 'Esta turma é de outro professor.',
  comecou: 'Esta aula já começou.',
  recepcao: 'O aluno precisa passar na recepção antes de marcar aula.',
  modalidade: 'O reagendamento é só para um horário da mesma modalidade.',
  mesma: 'O aluno já está nesta aula.',
  excecao: 'Só a coordenação e o gestor marcam acima do limite.',
  soHoje: 'O professor confirma a presença só no dia da aula. Fale com a coordenação.',
  sumiu: 'Esta aula experimental não está mais na agenda.',
  naoComecou: 'A aula experimental ainda não começou.',
  antiga: 'Já passou do prazo para contar como foi, que é de 7 dias.',
});
const M = AULAS_MENSAGENS;

// Quem grava sem login ligado (o dono que entrou só com a conta do Coach).
const PELA_EQUIPE = 'coach-equipe';
const nomeDaModalidade = (sem, aula) => sem.modalidades.find((m) => m?.id === aula.modalidadeId)?.name ?? null;
const foraDaAula = (aula) => Object.fromEntries(aula.reservas.filter((r) => r?.fora).map((r) => [r.leadId, r.fora]));
const diaDe = (chave) => (typeof chave === 'string' && CHAVE_RE.test(chave) && segundaDe(chave.slice(-15, -5)) ? chave.slice(-15, -5) : null);
const resumoDe = (sem, aula) => ({
  chave: aula.chave, dia: aula.dia, inicio: aula.inicio, modalidade: { id: aula.modalidadeId ?? null, nome: nomeDaModalidade(sem, aula) },
});

export async function handleAulas(req, res, abrirPeloCoach) {
  const acao = String(req.body?.action ?? '').slice(0, 40);
  try {
    const acesso = await abrirPeloCoach(req);
    if (acesso.refusal) return responder(res, acesso.refusal);
    const { tenantId, tenant } = acesso;
    if (!academiaAtiva(tenant)) return responder(res, refusal(403, 'academia_bloqueada', M.bloqueada));
    const limite = await checkRateLimit(`coach-semana-aulas:${tenantId}`, AULAS_LIMITE);
    if (!limite.ok) return responder(res, refusal(429, 'limite', M.limite));
    const lida = lerPessoa(req.body);
    if (!lida) return responder(res, invalidData('pessoa', M.pedido));
    const pessoa = lida.uid ? await pessoaDaEquipe(tenantId, lida.uid) : lida;
    if (!pessoa) return responder(res, refusal(403, 'sem_acesso', M.pessoa));

    const ctx = { tenantId, pessoa, quem: quemDe(pessoa), porId: pessoa.uid ?? PELA_EQUIPE, agora: new Date(), body: req.body };
    const fazer = {
      'coach-semana-marcar': marcar,
      'coach-semana-cancelar': cancelar,
      'coach-semana-destinos': destinos,
      'coach-semana-reagendar': reagendar,
      'coach-semana-confirmar': confirmar,
      'coach-semana-experimental': experimental,
    }[acao];
    if (!fazer) return res.status(400).json({ error: 'Ação inválida' });
    try {
      return responder(res, await fazer(ctx));
    } catch (e) {
      if (FRASES_DA_AGENDA[e?.code]) return responder(res, refusal(409, e.code.toLowerCase(), FRASES_DA_AGENDA[e.code]));
      throw e;
    }
  } catch (e) {
    throw scrubbedError(acao || 'coach-semana', e);
  }
}

const ok = (body) => ({ status: 200, body: { ok: true, ...body } });

// A aula pedida, com a semana do aluno montada: { aluno, sem, aula, grade } ou
// { refusal }. A turma tem de ser de quem pede, e a aula não pode ter começado.
async function abrirAula({ tenantId, pessoa, agora, body }) {
  const dia = diaDe(body.chave);
  if (!dia) return { refusal: invalidData('chave', M.chave) };
  if (typeof body.leadId !== 'string' || !LEAD_RE.test(body.leadId)) return { refusal: invalidData('leadId', M.aluno) };
  const [aluno, sem] = await Promise.all([
    lerAluno(tenantId, body.leadId),
    montarSemana({ tenantId, leadId: body.leadId, segunda: segundaDe(dia), agora }),
  ]);
  if (!aluno) return { refusal: refusal(404, 'aluno_nao_encontrado', M.aluno) };
  const aula = sem.aulas.find((a) => a.chave === body.chave);
  if (!aula) return { refusal: refusal(404, 'aula_nao_encontrada', M.aula) };
  if (!mexeNaAula(pessoa, aula)) return { refusal: refusal(403, 'de_outro', M.deOutro) };
  if (aula.status !== 'aberta') return { refusal: refusal(409, 'aula_fechada', FRASES_DA_AGENDA.AULA_FECHADA) };
  if (!aulaFutura(aula.dia, aula.inicio, agora)) return { refusal: refusal(409, 'comecou', M.comecou) };
  return { aluno, sem, aula, grade: sem.grades.find((g) => g.id === aula.gradeId) ?? null };
}

const situacaoNa = ({ sem, aula, leadId, aulas = sem.aulas, saldo }) => situacaoParaMarcar({
  aula, aluno: { leadId }, contratos: sem.contratos, planos: sem.planos, aulas, modalities: sem.modalidades, saldo,
});

export async function marcar(ctx) {
  const { tenantId, pessoa, quem, porId, agora, body, via = 'coach' } = ctx;
  const a = await abrirAula(ctx);
  if (a.refusal) return a.refusal;
  const { aluno, sem, aula, grade } = a;
  if (await lerBloqueio(tenantId, aluno, hojeEmBrasilia(agora), 'equipe')) return refusal(409, 'recepcao', M.recepcao);

  const s = situacaoNa({ sem, aula, leadId: aluno.id, saldo: sem.saldoDe(aula.modalidadeId, aula.dia) });
  const excecao = !s.pode && body.motivo != null;
  const daExcecao = pessoa.excecao ?? mexeEmTudo(pessoa);
  if (excecao && !daExcecao) return refusal(403, 'sem_excecao', M.excecao);
  const motivo = excecao ? lerMotivo(body.motivo) : null;
  if (!s.pode && !(excecao && s.podeExcecao)) {
    return refusal(409, s.motivo.replaceAll('-', '_'), s.texto, { podeExcecao: s.podeExcecao === true && daExcecao });
  }
  if (excecao && !motivo) return refusal(409, 'motivo_vazio', FRASES_DA_AGENDA.MOTIVO_VAZIO, { podeExcecao: true });

  const origem = s.origem ?? 'checkin';
  await gravarNaAula({
    tenantId, aula, grade, agora, porId,
    mudar: (lido) => {
      const { reservas, fila } = marcarNoLido(lido, {
        aluno: { leadId: aluno.id, nome: String(aluno.name ?? '').trim() || null }, contractId: s.contrato?.id ?? null, agora, porUid: porId, origem,
        creditoUsado: s.creditoUsado ?? null, fora: foraDaAula(aula),
        marca: { via, ...(excecao ? { excecao: { porUid: porId, motivo } } : {}) },
      });
      return {
        reservas,
        extra: { fila, ...(excecao ? { excecoes: [...new Set([...(lido.doc0.excecoes ?? []), aluno.id])] } : {}) },
        linha: linhaDaFicha({ lead: aluno, quem, via, aula, text: LINHAS.marcou({ aula, modalidade: nomeDaModalidade(sem, aula), motivo }) }),
      };
    },
  });
  return ok({ origem: excecao ? 'excecao' : origem, aula: resumoDe(sem, aula) });
}

// Quem da fila pode subir na vaga que abre.
const promoverNa = ({ tenantId, sem, aula, sai }) => quemSobe({
  aula, contratos: sem.contratosDeTodos, planos: sem.planos, aulas: sem.aulas, modalities: sem.modalidades, sai,
  lerSaldo: async (outro) => saldoDeReposicao({
    leadId: outro, modalidadeId: aula.modalidadeId, dia: aula.dia, contratos: sem.contratosDeTodos.filter((c) => c?.leadId === outro),
    planos: sem.planos, docs: await lerAulasDoAluno(tenantId, outro), grades: sem.grades, fixos: sem.fixos,
  }),
});
const quemSubiu = (subiu) => (subiu ? { leadId: subiu.leadId } : null);

// A saída do aluno da aula: o prazo e a recusa sem a confirmação.
function saidaDa({ aluno, aula, grade }, { agora, body }) {
  if (!aula.reservas.some((r) => valendo(r, aluno.id))) return { refusal: refusal(409, 'nao_marcado', FRASES_DA_AGENDA.NAO_MARCADO) };
  const prazos = grade?.prazos ?? aula.prazos;
  const { texto, noPrazo } = avisoDePrazo({ aula, prazos, agora, acao: 'cancelar' });
  if (!noPrazo && body.foraDoPrazo !== true) return { refusal: refusal(409, 'fora_do_prazo', texto) };
  return { prazos, noPrazo };
}

export async function cancelar(ctx) {
  const { tenantId, quem, porId, agora, via = 'coach' } = ctx;
  const a = await abrirAula(ctx);
  if (a.refusal) return a.refusal;
  const { aluno, sem, aula, grade } = a;
  const saida = saidaDa(a, ctx);
  if (saida.refusal) return saida.refusal;
  const { noPrazo, prazos } = saida;
  const { promover, falhou } = await promoverNa({ tenantId, sem, aula, sai: aluno.id });
  const subiu = await gravarNaAula({
    tenantId, aula, grade, agora, porId,
    mudar: (lido) => {
      const r = cancelarNoLido(lido, {
        leadId: aluno.id, noPrazo, agora, porUid: porId, promover, fora: foraDaAula(aula), prazos,
        marca: { canceladaVia: via, canceladaPorNome: quem.name ?? null },
      });
      return {
        reservas: r.reservas, extra: { fila: r.fila }, resultado: r.subiu,
        linha: linhaDaFicha({ lead: aluno, quem, via, aula, text: LINHAS.cancelou({ aula, modalidade: nomeDaModalidade(sem, aula), noPrazo }) }),
      };
    },
  });
  return ok({ noPrazo, aula: resumoDe(sem, aula), subiu: quemSubiu(subiu), filaFalhou: Boolean(falhou) });
}

// A situação do aluno na aula nova, com a saída da antiga já descontada.
function situacaoNoDestino({ semNova, nova, antiga, leadId, noPrazo }) {
  const marca = marcaDaSaida({ antiga, nova, noPrazo });
  const { aulas, docs } = semanaDepoisDaSaida({ antiga, aulas: semNova.aulas, docs: semNova.docsDoAluno, leadId, noPrazo, marca });
  const saldo = saldoDeReposicao({
    leadId, modalidadeId: nova.modalidadeId, dia: nova.dia, contratos: semNova.contratos, planos: semNova.planos,
    docs, grades: semNova.grades, fixos: semNova.fixos,
  });
  return { marca, ...situacaoNa({ sem: semNova, aula: nova, leadId, aulas, saldo }) };
}

const semanaDo = async ({ tenantId, agora }, { sem, aula, aluno }, segunda) => (segunda === segundaDe(aula.dia)
  ? sem : montarSemana({ tenantId, leadId: aluno.id, segunda, agora }));

// Os horários da mesma modalidade na semana pedida, com o que dá e o porquê do
// que não dá. Só lê.
export async function destinos(ctx) {
  const { agora, body } = ctx;
  const a = await abrirAula(ctx);
  if (a.refusal) return a.refusal;
  const { aluno, aula } = a;
  const segunda = body.segunda ?? segundaDe(aula.dia);
  if (!semanaValida(segunda, segundaDe(hojeEmBrasilia(agora)))) return invalidData('segunda', M.segunda);
  const saida = saidaDa(a, { agora, body: { foraDoPrazo: true } });
  if (saida.refusal) return saida.refusal;
  const aviso = avisoDePrazo({ aula, prazos: saida.prazos, agora, acao: 'cancelar' }).texto;
  const semNova = await semanaDo(ctx, a, segunda);
  const aulas = semNova.aulas
    .filter((n) => n.chave !== aula.chave && n.modalidadeId === aula.modalidadeId && n.status === 'aberta' && aulaFutura(n.dia, n.inicio, agora))
    .map((n) => {
      const s = situacaoNoDestino({ semNova, nova: n, antiga: aula, leadId: aluno.id, noPrazo: saida.noPrazo });
      return {
        chave: n.chave, dia: n.dia, inicio: n.inicio, professor: n.professorName ?? null, ocupadas: n.ocupadas, vagas: n.vagas,
        pode: s.pode, origem: s.pode ? s.origem ?? 'checkin' : null, texto: s.pode && !s.origem ? null : s.texto,
      };
    });
  return ok({ segunda, noPrazo: saida.noPrazo, aviso, aulas });
}

export async function reagendar(ctx) {
  const { tenantId, quem, porId, agora, body, via = 'coach' } = ctx;
  const diaNovo = diaDe(body.para);
  if (!diaNovo) return invalidData('para', M.chave);
  if (body.para === body.chave) return refusal(409, 'mesma', M.mesma);
  const a = await abrirAula(ctx);
  if (a.refusal) return a.refusal;
  const { aluno, sem, aula, grade } = a;
  if (await lerBloqueio(tenantId, aluno, hojeEmBrasilia(agora), 'equipe')) return refusal(409, 'recepcao', M.recepcao);
  const semNova = await semanaDo(ctx, a, segundaDe(diaNovo));
  const nova = semNova.aulas.find((n) => n.chave === body.para);
  if (!nova) return refusal(404, 'aula_nao_encontrada', M.aula);
  if (nova.modalidadeId !== aula.modalidadeId) return refusal(409, 'modalidade', M.modalidade);
  if (nova.status !== 'aberta') return refusal(409, 'aula_fechada', FRASES_DA_AGENDA.AULA_FECHADA);
  if (!aulaFutura(nova.dia, nova.inicio, agora)) return refusal(409, 'comecou', M.comecou);
  const saida = saidaDa(a, ctx);
  if (saida.refusal) return saida.refusal;
  const { noPrazo, prazos } = saida;
  const s = situacaoNoDestino({ semNova, nova, antiga: aula, leadId: aluno.id, noPrazo });
  if (!s.pode) return refusal(409, s.motivo.replaceAll('-', '_'), s.texto);

  // Trocou de lugar na mesma semana: a aula nova continua sendo a do horário fixo.
  const doFixo = s.marca.canceladaComo === 'reagendada' && ehDoFixo(aula.reservas.find((r) => valendo(r, aluno.id)));
  const { promover, falhou } = await promoverNa({ tenantId, sem, aula, sai: aluno.id });
  const gradeNova = semNova.grades.find((g) => g.id === nova.gradeId) ?? null;
  const subiu = await gravarNasAulas({
    tenantId, agora, porId, partes: [{ aula, grade }, { aula: nova, grade: gradeNova }],
    mudar: ([lidoAntigo, lidoNovo]) => {
      const entrou = marcarNoLido(lidoNovo, {
        aluno: { leadId: aluno.id, nome: String(aluno.name ?? '').trim() || null }, contractId: s.contrato?.id ?? null, agora, porUid: porId,
        origem: s.origem ?? 'checkin', creditoUsado: s.creditoUsado ?? null, fora: foraDaAula(nova), marca: { via, reagendadaDe: aula.chave, ...(doFixo ? { doFixo: true } : {}) },
      });
      const saiu = cancelarNoLido(lidoAntigo, {
        leadId: aluno.id, noPrazo, agora, porUid: porId, promover, fora: foraDaAula(aula), prazos,
        marca: { ...s.marca, canceladaVia: via, canceladaPorNome: quem.name ?? null },
      });
      return {
        partes: [
          { reservas: saiu.reservas, extra: { fila: saiu.fila } },
          { reservas: entrou.reservas, extra: { fila: entrou.fila } },
        ],
        resultado: saiu.subiu,
        linha: linhaDaFicha({ lead: aluno, quem, via, aula: nova, text: LINHAS.reagendou({ aula, nova, modalidade: nomeDaModalidade(sem, aula), noPrazo }) }),
      };
    },
  });
  return ok({
    noPrazo, origem: s.origem ?? 'checkin', de: resumoDe(sem, aula), aula: resumoDe(semNova, nova), subiu: quemSubiu(subiu), filaFalhou: Boolean(falhou),
  });
}

async function confirmar({ tenantId, pessoa, quem, porId, agora, body }) {
  const pedido = lerConfirmacao(body);
  if (pedido.refusal) return pedido.refusal;
  const achada = await acharAula(tenantId, pedido.value.chave, agora);
  if (!achada) return refusal(404, 'aula_nao_encontrada', M.aula);
  if (!mexeNaAula(pessoa, achada.aula)) return refusal(403, 'de_outro', M.deOutro);
  if (!mexeEmTudo(pessoa) && achada.aula.dia !== hojeEmBrasilia(agora)) return refusal(409, 'so_hoje', M.soHoje);
  return confirmarAula({
    tenantId, pedido: pedido.value, achada, quem: { nome: quem.name ?? null, uid: quem.authUid, via: 'coach' }, porId, corrigeDepois: mexeEmTudo(pessoa), agora,
  });
}

const RECUSA_DO_RECADO = { sumiu: 404, deOutro: 403, naoComecou: 409, antiga: 409 };
export async function experimental({ tenantId, pessoa, quem, agora, body, via = 'coach' }) {
  const pedido = lerRecado(body);
  if (!pedido) return invalidData('id', M.pedido);
  const r = await gravarRecadoDaExperimental({
    tenantId, id: pedido.id, montar: (registro, lead) => recadoDaExperimental({ registro, lead, pessoa, quem, via, pedido, agora }),
  });
  if (!r.erro) return ok({});
  const frase = r.erro === 'deOutro' ? 'Esta aula experimental é de outro professor.' : M[r.erro];
  return refusal(RECUSA_DO_RECADO[r.erro], r.erro === 'deOutro' ? 'de_outro' : r.erro === 'naoComecou' ? 'nao_comecou' : r.erro, frase);
}

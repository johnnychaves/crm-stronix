// A ponte com o STRONIX Coach. As ações vêm todas pelo POST do api/zap.js (e as
// coach-agenda*, da agenda do aluno pelo app, no _coachAgenda.js, e a
// coach-aulas-do-dia, do modo turma no tablet, no _coachTurma.js, e as
// coach-feed*, do Feed da academia no app do aluno, no _coachFeed.js, e as
// coach-financeiro*, do financeiro do aluno pelo app, no _coachFinanceiro.js (o
// pagamento da parcela, coach-financeiro-pagar, no _coachPagar.js), e a
// coach-mensagens-app, das mensagens automáticas pelo app, no _coachMensagens.js, a
// coach-fit-pagamentos, dos pagamentos do STRONIX Fit, no _coachFit.js, e as
// coach-meta*, da Meta diária do professor no Coach, no _coachMeta.js, e a
// coach-semana, da agenda da equipe no Coach, no _coachSemana.js, e as
// coach-semana-*, do que a equipe faz nela, no _coachAulas.js):
// - coach-alunos: do próprio Coach, autenticada pela chave sck_ (cabeçalho
//   x-coach-key). Devolve uma página dos alunos da academia, com a lista de
//   campos fechada do _coachAlunos.js. Só lê.
// - coach-aluno: um aluno só, pela mesma chave, depois do aviso de que ele mudou
//   (functions/, gatilho do Firestore). Devolve o aluno, ou null quando ele não
//   é mais cliente ou foi excluído. Só lê.
// - coach-ligar e coach-desligar: do gestor (ou de quem tem cfg.conexoes), pela
//   tela de Conexões. Ligar gera a chave e a entrega ao Coach de servidor para
//   servidor. A chave nunca volta ao navegador.
// - coach-equipe-entrar e coach-equipe: o login da equipe no Coach (pela chave).
// - coach-aluno-professor: a troca do professor de um aluno feita no Coach
//   (pela chave), gravada aqui com o histórico de professor.
// - coach-alunos-professor: o mesmo, em lote, da transferência de carteira
//   feita no Coach (até 500 alunos por pedido).
// Spec: coach-app docs/superpowers/specs/2026-12-03-ponte-stronilead-design.md.
// Este arquivo não toca o banco: a leitura e a gravação moram no _coachDados.js,
// que é o que muda na migração para o Supabase.
import { checkRateLimit } from './_rateLimit.js';
import { invalidData, refusal, scrubbedError } from './_zapLead.js';
import { MODULES, hasModule } from '../src/lib/modules.js';
import { TENANT_RE, abrirComoGestor, responder } from './_catracaBase.js';
import { generateCoachKey, verifyCoachKey } from './_coachKey.js';
import { COACH_PAGINA, alunoDe, cursorValido } from './_coachAlunos.js';
import {
  AGORA, contaDoToken, emailDoLogin, equipeComLogin, gravarIntegracao, lerAcademia, lerPaginaDeAlunos, lerUmAluno,
  membroDoLogin, trocarProfessorDoAluno, trocarProfessoresDosAlunos,
} from './_coachDados.js';
import { EQUIPE_MENSAGENS, academiaAtiva, pessoaDoCoach, recusaDoToken } from './_coachEquipe.js';
import { handleAgenda } from './_coachAgenda.js';
import { PROFESSOR_MENSAGENS, lerTrocaDeProfessor, lerTrocasDeProfessor } from './_coachProfessor.js';
import { handleConfirmarPeloTablet, handleTurma } from './_coachTurma.js';
import { handleSemana } from './_coachSemana.js';
import { handleAulas } from './_coachAulas.js';
import { handleFeed } from './_coachFeed.js';
import { handleFinanceiro } from './_coachFinanceiro.js';
import { handlePagarPeloApp } from './_coachPagar.js';
import { handleMeta } from './_coachMeta.js';
import { handleCoordenacao } from './_coordenacao.js';
import { handleMensagensApp } from './_coachMensagens.js';
import { handleFitPagamentos } from './_coachFit.js';
import { handleNpsDoApp } from './_coachNps.js';
import { handleClubeDoApp } from './_coachClube.js';
import { handleComunidadeDoApp } from './_coachComunidade.js';

const HORA = 60 * 60 * 1000;
export const COACH_LIMITE = Object.freeze({ limit: 120, windowMs: HORA });
export const COACH_TEMPO_MS = 15000;
// O login pelo Coach tem limite próprio, maior que o da lista dos alunos: cada
// pessoa da equipe que entra no Coach gasta um pedido.
export const COACH_ENTRAR_LIMITE = Object.freeze({ limit: 300, windowMs: HORA });
// O aviso de um aluno: um pedido por cliente que mudou. A importação de uma
// carteira inteira cabe; acima disso o Coach recebe 429 e o aviso volta depois.
export const COACH_ALUNO_LIMITE = Object.freeze({ limit: 3000, windowMs: HORA });
// A transferência de carteira do Coach: cada pedido leva até 500 alunos.
export const COACH_TROCAS_LIMITE = Object.freeze({ limit: 30, windowMs: HORA });

export const COACH_MENSAGENS = Object.freeze({
  limite: 'Muitos pedidos. Tente de novo mais tarde.',
  cursor: 'Cursor inválido.',
  aluno: 'Aluno inválido.',
  naoLigou: 'Não deu para ligar. Tente de novo.',
  semConfig: 'A ponte com o STRONIX Coach não está configurada.',
});

const credencialInvalida = () => refusal(401, 'credencial_invalida', 'Credencial inválida.');

export async function handleCoach(req, res) {
  const acao = req.body?.action;
  if (acao === 'coach-alunos') return handleAlunos(req, res);
  if (acao === 'coach-aluno') return handleAluno(req, res);
  if (acao === 'coach-ligar') return handleLigar(req, res);
  if (acao === 'coach-desligar') return handleDesligar(req, res);
  if (acao === 'coach-equipe-entrar') return handleEquipeEntrar(req, res);
  if (acao === 'coach-equipe') return handleEquipe(req, res);
  if (acao === 'coach-aluno-professor') return handleAlunoProfessor(req, res);
  if (acao === 'coach-alunos-professor') return handleAlunosProfessor(req, res);
  if (typeof acao === 'string' && acao.startsWith('coach-agenda')) return handleAgenda(req, res, abrirPeloCoach);
  if (acao === 'coach-semana') return handleSemana(req, res, abrirPeloCoach);
  if (typeof acao === 'string' && acao.startsWith('coach-semana-')) return handleAulas(req, res, abrirPeloCoach);
  if (acao === 'coach-aulas-do-dia') return handleTurma(req, res, abrirPeloCoach);
  if (acao === 'coach-aula-confirmar') return handleConfirmarPeloTablet(req, res, abrirPeloCoach);
  if (typeof acao === 'string' && acao.startsWith('coach-feed')) return handleFeed(req, res, abrirPeloCoach);
  if (acao === 'coach-financeiro' || acao === 'coach-financeiro-contrato') return handleFinanceiro(req, res, abrirPeloCoach);
  if (acao === 'coach-financeiro-pagar') return handlePagarPeloApp(req, res, abrirPeloCoach);
  if (typeof acao === 'string' && acao.startsWith('coach-nps')) return handleNpsDoApp(req, res, abrirPeloCoach);
  if (typeof acao === 'string' && acao.startsWith('coach-clube')) return handleClubeDoApp(req, res, abrirPeloCoach);
  if (typeof acao === 'string' && acao.startsWith('coach-comunidade')) return handleComunidadeDoApp(req, res, abrirPeloCoach);
  if (acao === 'coach-mensagens-app') return handleMensagensApp(req, res, abrirPeloCoach);
  if (acao === 'coach-fit-pagamentos') return handleFitPagamentos(req, res, abrirPeloCoach);
  if (typeof acao === 'string' && acao.startsWith('coach-meta')) return handleMeta(req, res, abrirPeloCoach);
  if (typeof acao === 'string' && acao.startsWith('coach-coordenacao')) return handleCoordenacao(req, res, abrirPeloCoach);
  return res.status(400).json({ error: 'Ação inválida' });
}

// Autentica o Coach. Toda falha (academia que não existe, chave errada ou
// revogada, Stronix 2.0 desligado) responde igual, para não dizer o que existe.
// A academia bloqueada não é recusada: o aluno que já entra no app segue
// entrando, só sem atualização quando a ponte é desligada.
async function abrirPeloCoach(req) {
  const chave = req.headers?.['x-coach-key'];
  const tenantId = req.body?.tenant;
  if (!chave || !tenantId) return { refusal: refusal(401, 'credencial_ausente', 'Credencial ausente.') };
  if (typeof tenantId !== 'string' || !TENANT_RE.test(tenantId)) return { refusal: credencialInvalida() };
  const tenant = await lerAcademia(tenantId);
  const coach = tenant?.integrations?.coach;
  if (!coach?.keyHash || coach.revokedAt || !verifyCoachKey(chave, coach.keyHash)) return { refusal: credencialInvalida() };
  if (!hasModule(tenant, MODULES.FALTOSOS)) return { refusal: credencialInvalida() };
  return { tenantId, tenant };
}

async function handleAlunos(req, res) {
  try {
    const acesso = await abrirPeloCoach(req);
    if (acesso.refusal) return responder(res, acesso.refusal);
    const { tenantId } = acesso;
    const limite = await checkRateLimit(`coach-alunos:${tenantId}`, COACH_LIMITE);
    if (!limite.ok) return responder(res, refusal(429, 'limite', COACH_MENSAGENS.limite));
    const cursor = req.body?.cursor ?? null;
    if (!cursorValido(cursor)) return responder(res, invalidData('cursor', COACH_MENSAGENS.cursor));

    const agora = new Date();
    const { leads, ...dados } = await lerPaginaDeAlunos(tenantId, cursor, agora);
    const ctx = { agora, ...dados };
    const alunos = leads.map((lead) => alunoDe(lead, ctx));
    const proximo = leads.length === COACH_PAGINA ? leads[leads.length - 1].id : null;
    return res.status(200).json({ geradoEm: agora.toISOString(), alunos, proximo });
  } catch (e) {
    throw scrubbedError('coach-alunos', e);
  }
}

// Um aluno só (coach-aluno), na hora em que ele mudou. Mesma montagem do
// coach-alunos; o geradoEm diz ao Coach a hora do dado, para um aviso velho
// não passar por cima de um novo.
async function handleAluno(req, res) {
  try {
    const acesso = await abrirPeloCoach(req);
    if (acesso.refusal) return responder(res, acesso.refusal);
    const { tenantId } = acesso;
    const limite = await checkRateLimit(`coach-aluno:${tenantId}`, COACH_ALUNO_LIMITE);
    if (!limite.ok) return responder(res, refusal(429, 'limite', COACH_MENSAGENS.limite));
    const leadId = req.body?.leadId;
    if (leadId == null || !cursorValido(leadId)) return responder(res, invalidData('leadId', COACH_MENSAGENS.aluno));

    const agora = new Date();
    const { lead, ...dados } = await lerUmAluno(tenantId, leadId, agora);
    const aluno = lead ? alunoDe(lead, { agora, ...dados }) : null;
    return res.status(200).json({ geradoEm: agora.toISOString(), aluno });
  } catch (e) {
    throw scrubbedError('coach-aluno', e);
  }
}

// Chama a função ponte-stronilead do Coach. O endereço e o segredo moram nas
// variáveis da Vercel, nunca no código. Devolve true quando o Coach confirmou.
async function chamarCoach(corpo) {
  const url = process.env.COACH_PONTE_URL;
  const segredo = process.env.COACH_PONTE_SEGREDO;
  if (!url || !segredo) return false;
  const controle = new AbortController();
  const timer = setTimeout(() => controle.abort(), COACH_TEMPO_MS);
  try {
    const r = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-ponte-segredo': segredo },
      body: JSON.stringify(corpo),
      signal: controle.signal,
    });
    return r.ok;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

async function handleLigar(req, res) {
  try {
    const acesso = await abrirComoGestor(req);
    if (acesso.refusal) return responder(res, acesso.refusal);
    const { auth, tenantId, tenant } = acesso;
    if (!process.env.COACH_PONTE_URL || !process.env.COACH_PONTE_SEGREDO) {
      return responder(res, refusal(503, 'ponte_desligada', COACH_MENSAGENS.semConfig));
    }
    const { key, keyHash, keyPrefix } = generateCoachKey();
    await gravarIntegracao(tenantId, {
      keyHash, keyPrefix, revokedAt: null, createdAt: AGORA, createdBy: auth.uid, estado: 'ligando',
    });

    const ok = await chamarCoach({
      acao: 'ligar',
      tenant: tenantId,
      nome: tenant?.displayName || tenantId,
      gestorEmail: await emailDoLogin(auth.uid),
      chave: key,
    });
    if (!ok) {
      await gravarIntegracao(tenantId, { estado: 'erro', revokedAt: AGORA });
      return responder(res, refusal(502, 'coach_fora', COACH_MENSAGENS.naoLigou));
    }
    await gravarIntegracao(tenantId, { estado: 'ligado', ligadoEm: AGORA });
    return res.status(200).json({ ok: true, estado: 'ligado' });
  } catch (e) {
    throw scrubbedError('coach-ligar', e);
  }
}

// Desligar revoga a chave primeiro: o Coach para de ler na hora, mesmo que o
// aviso não chegue. Os alunos continuam no app, só sem atualização.
async function handleDesligar(req, res) {
  try {
    const acesso = await abrirComoGestor(req);
    if (acesso.refusal) return responder(res, acesso.refusal);
    const { tenantId } = acesso;
    await gravarIntegracao(tenantId, { estado: 'desligado', revokedAt: AGORA });
    await chamarCoach({ acao: 'desligar', tenant: tenantId });
    return res.status(200).json({ ok: true, estado: 'desligado' });
  } catch (e) {
    throw scrubbedError('coach-desligar', e);
  }
}

// O Coach conferiu a senha no Firebase e manda o ID token: quem é a pessoa e
// com que papel ela entra. O token prova a conta; a chave prova que o pedido é
// do Coach desta academia. Toda falha do token responde igual.
async function handleEquipeEntrar(req, res) {
  try {
    const acesso = await abrirPeloCoach(req);
    if (acesso.refusal) return responder(res, acesso.refusal);
    const { tenantId, tenant } = acesso;
    const limite = await checkRateLimit(`coach-equipe-entrar:${tenantId}`, COACH_ENTRAR_LIMITE);
    if (!limite.ok) return responder(res, refusal(429, 'limite', COACH_MENSAGENS.limite));

    const conta = await contaDoToken(req.body?.idToken);
    if (recusaDoToken(conta, tenantId)) return responder(res, refusal(401, 'login_invalido', EQUIPE_MENSAGENS.login));
    if (!academiaAtiva(tenant)) return responder(res, refusal(403, 'academia_bloqueada', EQUIPE_MENSAGENS.bloqueada));
    const membro = await membroDoLogin(tenantId, conta.uid, conta.email);
    if (!membro) return responder(res, refusal(401, 'login_invalido', EQUIPE_MENSAGENS.login));
    const pessoa = pessoaDoCoach(membro, conta.uid, conta.email);
    if (!pessoa) return responder(res, refusal(403, 'sem_acesso', EQUIPE_MENSAGENS.semAcesso));
    return res.status(200).json({ pessoa });
  } catch (e) {
    throw scrubbedError('coach-equipe-entrar', e);
  }
}

// A equipe que entra no Coach, para a sincronização de hora em hora tirar quem
// saiu ou mudou de papel. Academia bloqueada devolve a lista vazia: ninguém da
// equipe entra enquanto ela estiver pausada.
async function handleEquipe(req, res) {
  try {
    const acesso = await abrirPeloCoach(req);
    if (acesso.refusal) return responder(res, acesso.refusal);
    const { tenantId, tenant } = acesso;
    const limite = await checkRateLimit(`coach-alunos:${tenantId}`, COACH_LIMITE);
    if (!limite.ok) return responder(res, refusal(429, 'limite', COACH_MENSAGENS.limite));
    if (!academiaAtiva(tenant)) return res.status(200).json({ equipe: [], bloqueada: true });
    const lista = await equipeComLogin(tenantId);
    const equipe = lista.map(({ uid, membro }) => pessoaDoCoach(membro, uid, membro.email)).filter(Boolean);
    return res.status(200).json({ equipe, bloqueada: false });
  } catch (e) {
    throw scrubbedError('coach-equipe', e);
  }
}

// O Coach trocou o professor de um aluno (dono ou coordenação, conferido lá).
// Grava aqui primeiro, com o histórico de professor, e devolve o professor que
// ficou para o Coach gravar o mesmo retrato que a sincronização traria.
// Conta no limite próprio do login da equipe, que é o maior.
async function handleAlunoProfessor(req, res) {
  try {
    const acesso = await abrirPeloCoach(req);
    if (acesso.refusal) return responder(res, acesso.refusal);
    const { tenantId, tenant } = acesso;
    const limite = await checkRateLimit(`coach-aluno-professor:${tenantId}`, COACH_ENTRAR_LIMITE);
    if (!limite.ok) return responder(res, refusal(429, 'limite', COACH_MENSAGENS.limite));
    if (!academiaAtiva(tenant)) return responder(res, refusal(403, 'academia_bloqueada', PROFESSOR_MENSAGENS.bloqueada));
    const pedido = lerTrocaDeProfessor(req.body);
    if (!pedido) return responder(res, invalidData('leadId', PROFESSOR_MENSAGENS.pedido));

    const r = await trocarProfessorDoAluno(tenantId, pedido.leadId, pedido.professorId, new Date());
    if (r.erro === 'aluno') return responder(res, refusal(404, 'aluno_nao_achado', PROFESSOR_MENSAGENS.aluno));
    if (r.erro === 'professor') return responder(res, refusal(409, 'professor_inativo', PROFESSOR_MENSAGENS.professor));
    return res.status(200).json({ ok: true, mudou: r.mudou, professor: r.professor });
  } catch (e) {
    throw scrubbedError('coach-aluno-professor', e);
  }
}

// A transferência de carteira feita no Coach (dono ou coordenação, conferido
// lá): os alunos que vêm daqui trocam aqui primeiro, num pedido só. Devolve o
// resultado de cada um e o retrato de cada professor para o Coach gravar.
async function handleAlunosProfessor(req, res) {
  try {
    const acesso = await abrirPeloCoach(req);
    if (acesso.refusal) return responder(res, acesso.refusal);
    const { tenantId, tenant } = acesso;
    const limite = await checkRateLimit(`coach-alunos-professor:${tenantId}`, COACH_TROCAS_LIMITE);
    if (!limite.ok) return responder(res, refusal(429, 'limite', COACH_MENSAGENS.limite));
    if (!academiaAtiva(tenant)) return responder(res, refusal(403, 'academia_bloqueada', PROFESSOR_MENSAGENS.bloqueada));
    const trocas = lerTrocasDeProfessor(req.body);
    if (!trocas) return responder(res, invalidData('trocas', PROFESSOR_MENSAGENS.pedido));
    const r = await trocarProfessoresDosAlunos(tenantId, trocas, new Date());
    return res.status(200).json({ ok: true, ...r });
  } catch (e) {
    throw scrubbedError('coach-alunos-professor', e);
  }
}

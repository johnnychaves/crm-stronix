// A Loja do Stronilead, do lado do servidor. As ações vêm pelo POST do
// api/zap.js (sem função nova na Vercel), todas da equipe logada, pelo ID token:
// - loja-situacao: o plano, o preço, os dias de teste e a situação da conta da
//   academia no Stronizap. Qualquer pessoa da equipe.
// - loja-testar: cria a conta da academia no Stronizap, no teste, já ligada ao
//   Stronilead. Só quem cuida das conexões (o gestor).
// - loja-abrir: o link de entrada de uma vez só no Stronizap, para quem clicou.
//   Gestor entra como administrador; consultor, como atendente.
// - loja-ligar e loja-desligar: liga de novo e desliga a ponte. Só o gestor.
// - loja-cancelamento, loja-cancelar e loja-desfazer-cancelamento: a prévia,
//   o cancelamento da assinatura do Stronizap e o desfazer. Só o gestor
//   (isGestor: é dinheiro), com as regras do Plano e pagamento de lá.
//
// A chave szk_ é gerada aqui e entregue ao Stronizap de servidor para servidor
// (STRONIZAP_PONTE_URL e o segredo STRONIZAP_PONTE_SEGREDO no cabeçalho
// x-ponte-segredo). Ela nunca volta ao navegador.
// Plano: https://claude.ai/artifact/UKVfY9JPZ2XU3UwSz37EY6. Do lado do
// Stronizap: backend/src/routes/stronilead-loja.routes.ts (whatsapp-stronix).
//
// A Loja é só do Stronilead (Johnny, 11/12/2026): a academia da STRONIX
// Gestão é recusada em todas as ações.
import { adminDb, admin, verifyRequest } from './_firebaseAdmin.js';
import { podeNoServidor } from './_perfis.js';
import { checkRateLimit } from './_rateLimit.js';
import { generateZapKey } from './_zapAuth.js';
import { fillZapMatchKeys } from './_zapMatchKeyFill.js';
import { refusal, scrubbedError, tenantBlocked } from './_zapLead.js';
import { colecaoDaAcademia, responder, tenantRef } from './_catracaBase.js';
import { emailDoLogin, lerAcademia } from './_coachDados.js';
import { ACTIONS, isGestor, soDaAula } from '../src/lib/acesso.js';
import { ehGestao } from '../src/lib/produto.js';
import { STRONILEAD_URL } from '../src/lib/zapIntegration.js';
import { DETALHES_MAX, MOTIVO_IDS } from '../src/lib/loja.js';

const HORA = 60 * 60 * 1000;
export const LOJA_LIMITE = Object.freeze({ limit: 240, windowMs: HORA });
export const LOJA_TEMPO_MS = 20000;

export const LOJA_MENSAGENS = Object.freeze({
  login: 'Entre de novo no Stronilead.',
  foraDaEquipe: 'Só quem é da equipe da academia usa a Loja.',
  soGestor: 'Só o gestor da academia pode fazer isso.',
  soStronilead: 'A Loja é do Stronilead.',
  professor: 'O seu acesso não abre o Stronizap.',
  limite: 'Muitos pedidos. Tente de novo daqui a pouco.',
  fechada: 'A Loja ainda não abriu.',
  fora: 'Não deu para falar com o Stronizap. Tente de novo em alguns minutos.',
  semEmail: 'O seu login não tem e-mail. Fale com o suporte.',
  jaTem: 'A sua academia já tem o Stronizap.',
  semConta: 'A sua academia ainda não tem o Stronizap. Peça ao gestor para ativar o teste na Loja.',
  bloqueada: 'O Stronilead da academia está pausado. Regularize em Plano e faturas.',
  semVaga: 'Todos os acessos do plano do Stronizap já estão em uso. Peça ao gestor para liberar um.',
  soGestorCancela: 'Só o gestor da academia cancela a assinatura.',
  semMotivo: 'Escolha o motivo do cancelamento.',
});

const PAPEL_DE_ENTRADA = Object.freeze({ gestor: 'gestor', consultor: 'consultor' });

export async function handleLoja(req, res) {
  const acao = req.body?.action;
  if (acao === 'loja-situacao') return handleSituacao(req, res);
  if (acao === 'loja-testar') return handleTestar(req, res);
  if (acao === 'loja-abrir') return handleAbrir(req, res);
  if (acao === 'loja-ligar') return handleLigar(req, res);
  if (acao === 'loja-desligar') return handleDesligar(req, res);
  if (acao === 'loja-cancelamento') return handleCancelamento(req, res);
  if (acao === 'loja-cancelar') return handleCancelar(req, res);
  if (acao === 'loja-desfazer-cancelamento') return handleDesfazer(req, res);
  return res.status(400).json({ error: 'Ação inválida' });
}

// Quem pede: precisa estar logado, ser da equipe da academia e a academia ser
// do Stronilead. `quem.pode` diz se cuida das conexões (o gestor ou o perfil
// com cfg.conexoes).
async function abrirPelaEquipe(req) {
  const auth = await verifyRequest(req);
  if (!auth?.tenantId) return { refusal: refusal(401, 'nao_autenticado', LOJA_MENSAGENS.login) };
  const quem = await podeNoServidor(auth.tenantId, auth.uid, ACTIONS.CFG_CONEXOES);
  if (!quem.membro) return { refusal: refusal(403, 'fora_da_equipe', LOJA_MENSAGENS.foraDaEquipe) };
  const tenant = await lerAcademia(auth.tenantId);
  if (!tenant || ehGestao(tenant)) return { refusal: refusal(403, 'so_stronilead', LOJA_MENSAGENS.soStronilead) };
  const limite = await checkRateLimit(`loja:${auth.tenantId}`, LOJA_LIMITE);
  if (!limite.ok) return { refusal: refusal(429, 'limite', LOJA_MENSAGENS.limite) };
  return { auth, tenantId: auth.tenantId, tenant, quem };
}

const ponteConfigurada = () => Boolean(enderecoDaPonte() && process.env.STRONIZAP_PONTE_SEGREDO);

// O endereço base da ponte no Stronizap, sem barra no fim. Só https.
function enderecoDaPonte() {
  const url = (process.env.STRONIZAP_PONTE_URL || '').trim().replace(/\/+$/, '');
  return /^https:\/\/[^\s/]+(\/\S*)?$/.test(url) ? url : null;
}

// Chama uma ação da ponte do Stronizap. Devolve { ok, status, dados }; sem
// resposta (rede, tempo esgotado), status 0. A resposta do Stronizap nunca
// leva a chave.
export async function chamarStronizap(acao, corpo) {
  const base = enderecoDaPonte();
  const segredo = process.env.STRONIZAP_PONTE_SEGREDO;
  if (!base || !segredo) return { ok: false, status: 0, dados: {} };
  const controle = new AbortController();
  const timer = setTimeout(() => controle.abort(), LOJA_TEMPO_MS);
  try {
    const r = await fetch(`${base}/${acao}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-ponte-segredo': segredo },
      body: JSON.stringify(corpo),
      signal: controle.signal,
    });
    const dados = await r.json().catch(() => ({}));
    return { ok: r.ok, status: r.status, dados: dados && typeof dados === 'object' ? dados : {} };
  } catch {
    return { ok: false, status: 0, dados: {} };
  } finally {
    clearTimeout(timer);
  }
}

// A recusa do Stronizap, levada à tela. A frase de lá já é para gente ler, e
// o código vai junto para a tela decidir. Sem resposta, 502.
function recusaDoStronizap(r) {
  if (!r.status) return refusal(502, 'stronizap_fora', LOJA_MENSAGENS.fora);
  const codigo = typeof r.dados.code === 'string' ? r.dados.code : 'stronizap_recusou';
  const frase = typeof r.dados.error === 'string' && r.dados.error.length <= 300 ? r.dados.error : LOJA_MENSAGENS.fora;
  const status = r.status >= 500 ? 502 : r.status;
  return refusal(status, codigo, frase);
}

// Só os campos que a tela usa, nos formatos esperados.
const SITUACOES = new Set(['nenhuma', 'teste', 'ativa', 'bloqueada', 'suspensa']);
const BLOQUEIOS = new Set(['AWAITING_PAYMENT', 'SUBSCRIPTION_ENDED', 'TRIAL_EXPIRED', 'PAYMENT_OVERDUE', 'ORG_INACTIVE']);
const DIA = /^\d{4}-\d{2}-\d{2}$/;
export function contaParaATela(dados) {
  const situacao = SITUACOES.has(dados?.situacao) ? dados.situacao : 'nenhuma';
  return {
    situacao,
    testeAte: typeof dados?.testeAte === 'string' ? dados.testeAte : null,
    bloqueio: BLOQUEIOS.has(dados?.bloqueio) ? dados.bloqueio : null,
    acessoAte: typeof dados?.acessoAte === 'string' && DIA.test(dados.acessoAte) ? dados.acessoAte : null,
    nomeDaConta: typeof dados?.nomeDaConta === 'string' ? dados.nomeDaConta : null,
    ponteLigada: dados?.ponteLigada === true,
    assinante: dados?.assinante === true,
  };
}

export function ofertaParaATela(dados) {
  const p = dados?.plano;
  if (!p || typeof p.nome !== 'string' || !Number.isInteger(p.precoMensalCentavos)) return null;
  return {
    plano: {
      nome: p.nome,
      precoMensalCentavos: p.precoMensalCentavos,
      // Quantas pessoas o plano aceita, o gestor incluído (R$ 197 para até 3, Johnny, 11/12/2026).
      usuarios: Number.isInteger(p.usuarios) && p.usuarios > 0 ? p.usuarios : null,
    },
    diasDeTeste: Number.isInteger(dados.diasDeTeste) ? dados.diasDeTeste : null,
  };
}

// O estado da chave do lado de cá: a academia pode ter a conta no Stronizap
// com a ponte desligada aqui (chave revogada).
function chaveAtiva(tenant) {
  const zap = tenant?.integrations?.zap;
  return Boolean(zap?.keyHash) && !zap.revokedAt;
}

async function handleSituacao(req, res) {
  try {
    const acesso = await abrirPelaEquipe(req);
    if (acesso.refusal) return responder(res, acesso.refusal);
    const { tenantId, tenant, quem } = acesso;
    const base = { podeAtivar: quem.pode, podeCancelar: isGestor(quem.membro), conectado: chaveAtiva(tenant) };
    if (!ponteConfigurada()) return res.status(200).json({ ...base, aberta: false });
    const [oferta, situacao] = await Promise.all([
      chamarStronizap('oferta', {}),
      chamarStronizap('situacao', { tenantId }),
    ]);
    if (!situacao.ok) return responder(res, recusaDoStronizap(situacao));
    return res.status(200).json({
      ...base,
      aberta: true,
      oferta: oferta.ok ? ofertaParaATela(oferta.dados) : null,
      conta: contaParaATela(situacao.dados),
    });
  } catch (e) {
    throw scrubbedError('loja-situacao', e);
  }
}

// Grava a chave nova da academia (só o resumo). Antes, a chave do telefone dos
// leads antigos, como no "Gerar chave" de sempre: sem ela o Stronizap não acha
// o lead pelo número.
async function gravarChave(tenantId, uid, { keyHash, keyPrefix }) {
  await tenantRef(tenantId).set({
    integrations: {
      zap: {
        keyHash,
        keyPrefix,
        revokedAt: null,
        createdAt: admin.firestore.FieldValue.serverTimestamp(),
        createdBy: uid,
        origem: 'loja',
      },
    },
  }, { merge: true });
}

async function prepararChave(tenantId) {
  const preenchidos = await fillZapMatchKeys(adminDb, colecaoDaAcademia(tenantId, 'stronix_leads'));
  console.info('loja: chave do telefone', { tenant: tenantId, ...preenchidos });
  return generateZapKey();
}

// Entrega a chave ao Stronizap e só então a guarda. Se o Stronizap recusou,
// nada muda aqui (a chave de antes, se havia, continua valendo). Sem resposta,
// a chave é guardada mesmo assim: o Stronizap pode ter gravado, e uma chave
// guardada que ninguém usa não abre nada.
async function entregarChave(acao, corpo, tenantId, uid) {
  const chave = await prepararChave(tenantId);
  const r = await chamarStronizap(acao, { ...corpo, crm: { baseUrl: STRONILEAD_URL, apiKey: chave.key } });
  if (r.ok || r.status === 0) await gravarChave(tenantId, uid, chave);
  return r;
}

async function handleTestar(req, res) {
  try {
    const acesso = await abrirPelaEquipe(req);
    if (acesso.refusal) return responder(res, acesso.refusal);
    const { auth, tenantId, tenant, quem } = acesso;
    if (!quem.pode) return responder(res, refusal(403, 'so_gestor', LOJA_MENSAGENS.soGestor));
    if (!ponteConfigurada()) return responder(res, refusal(503, 'loja_fechada', LOJA_MENSAGENS.fechada));
    if (tenantBlocked(tenant)) return responder(res, refusal(403, 'academia_bloqueada', LOJA_MENSAGENS.bloqueada));

    // Conferir antes de gerar a chave: a academia que já tem conta (ligada à
    // mão, por exemplo) não pode perder a chave que já funciona.
    const antes = await chamarStronizap('situacao', { tenantId });
    if (!antes.ok) return responder(res, recusaDoStronizap(antes));
    if (contaParaATela(antes.dados).situacao !== 'nenhuma') {
      return responder(res, refusal(409, 'ja_existe', LOJA_MENSAGENS.jaTem, { conta: contaParaATela(antes.dados) }));
    }

    const email = await emailDoLogin(auth.uid);
    if (!email) return responder(res, refusal(409, 'sem_email', LOJA_MENSAGENS.semEmail));
    const nome = nomeDe(quem.membro, email);

    const r = await entregarChave('criar', {
      tenantId,
      academia: { nome: String(tenant.displayName || tenant.name || tenantId).trim().slice(0, 120) || tenantId },
      gestor: { nome, email },
    }, tenantId, auth.uid);
    if (!r.ok) return responder(res, recusaDoStronizap(r));
    return res.status(201).json({ conta: contaParaATela(r.dados) });
  } catch (e) {
    throw scrubbedError('loja-testar', e);
  }
}

const nomeDe = (membro, email) => String(membro?.name || membro?.nome || email.split('@')[0]).trim().slice(0, 120) || email;

async function handleAbrir(req, res) {
  try {
    const acesso = await abrirPelaEquipe(req);
    if (acesso.refusal) return responder(res, acesso.refusal);
    const { auth, tenantId, quem } = acesso;
    if (soDaAula(quem.membro)) return responder(res, refusal(403, 'professor', LOJA_MENSAGENS.professor));
    if (!ponteConfigurada()) return responder(res, refusal(503, 'loja_fechada', LOJA_MENSAGENS.fechada));
    const email = await emailDoLogin(auth.uid);
    if (!email) return responder(res, refusal(409, 'sem_email', LOJA_MENSAGENS.semEmail));

    const papel = isGestor(quem.membro) ? PAPEL_DE_ENTRADA.gestor : PAPEL_DE_ENTRADA.consultor;
    const r = await chamarStronizap('entrar', { tenantId, pessoa: { nome: nomeDe(quem.membro, email), email, papel } });
    if (!r.ok) {
      if (r.dados?.code === 'sem_conta') return responder(res, refusal(404, 'sem_conta', LOJA_MENSAGENS.semConta));
      if (r.dados?.code === 'sem_vaga') return responder(res, refusal(403, 'sem_vaga', LOJA_MENSAGENS.semVaga));
      return responder(res, recusaDoStronizap(r));
    }
    const url = typeof r.dados.url === 'string' ? r.dados.url : '';
    if (!/^https:\/\/[^\s]+$/.test(url)) return responder(res, refusal(502, 'stronizap_fora', LOJA_MENSAGENS.fora));
    // O link vale uma vez e por 2 minutos: não guardar em cache nenhum.
    res.setHeader?.('Cache-Control', 'no-store');
    return res.status(200).json({ url });
  } catch (e) {
    throw scrubbedError('loja-abrir', e);
  }
}

async function handleLigar(req, res) {
  try {
    const acesso = await abrirPelaEquipe(req);
    if (acesso.refusal) return responder(res, acesso.refusal);
    const { auth, tenantId, quem } = acesso;
    if (!quem.pode) return responder(res, refusal(403, 'so_gestor', LOJA_MENSAGENS.soGestor));
    if (!ponteConfigurada()) return responder(res, refusal(503, 'loja_fechada', LOJA_MENSAGENS.fechada));
    const r = await entregarChave('religar', { tenantId }, tenantId, auth.uid);
    if (!r.ok) {
      if (r.dados?.code === 'sem_conta') return responder(res, refusal(404, 'sem_conta', LOJA_MENSAGENS.semConta));
      return responder(res, recusaDoStronizap(r));
    }
    return res.status(200).json({ conta: contaParaATela(r.dados) });
  } catch (e) {
    throw scrubbedError('loja-ligar', e);
  }
}

// Desligar revoga a chave primeiro: o Stronizap para de achar os cartões na
// hora, mesmo que o aviso não chegue.
async function handleDesligar(req, res) {
  try {
    const acesso = await abrirPelaEquipe(req);
    if (acesso.refusal) return responder(res, acesso.refusal);
    const { tenantId, quem } = acesso;
    if (!quem.pode) return responder(res, refusal(403, 'so_gestor', LOJA_MENSAGENS.soGestor));
    await tenantRef(tenantId).set({
      integrations: { zap: { revokedAt: admin.firestore.FieldValue.serverTimestamp() } },
    }, { merge: true });
    if (ponteConfigurada()) await chamarStronizap('desligar', { tenantId });
    return res.status(200).json({ ok: true });
  } catch (e) {
    throw scrubbedError('loja-desligar', e);
  }
}

// Cancelar e desfazer: só o gestor (é dinheiro), com a ponte aberta. Devolve o
// que o Stronizap precisa para a auditoria (o e-mail de quem pediu).
async function abrirParaCancelar(req) {
  const acesso = await abrirPelaEquipe(req);
  if (acesso.refusal) return acesso;
  const { auth, tenantId, quem } = acesso;
  if (!isGestor(quem.membro)) return { refusal: refusal(403, 'so_gestor', LOJA_MENSAGENS.soGestorCancela) };
  if (!ponteConfigurada()) return { refusal: refusal(503, 'loja_fechada', LOJA_MENSAGENS.fechada) };
  const email = await emailDoLogin(auth.uid);
  if (!email) return { refusal: refusal(409, 'sem_email', LOJA_MENSAGENS.semEmail) };
  return { tenantId, email };
}

function previaParaATela(previa) {
  const tipos = new Set(['desfazer_ativacao', 'fim_do_periodo', 'atrasada']);
  if (!previa || !tipos.has(previa.tipo)) return null;
  const dia = typeof previa.ultimoDia === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(previa.ultimoDia) ? previa.ultimoDia : null;
  return { tipo: previa.tipo, ultimoDia: dia };
}

async function handleCancelamento(req, res) {
  try {
    const pronto = await abrirParaCancelar(req);
    if (pronto.refusal) return responder(res, pronto.refusal);
    const r = await chamarStronizap('cancelamento', { tenantId: pronto.tenantId });
    if (!r.ok) return responder(res, recusaDoStronizap(r));
    return res.status(200).json({ assinante: r.dados.assinante === true, previa: previaParaATela(r.dados.previa) });
  } catch (e) {
    throw scrubbedError('loja-cancelamento', e);
  }
}

async function handleCancelar(req, res) {
  try {
    const motivo = req.body?.motivo;
    const detalhes = typeof req.body?.detalhes === 'string' ? req.body.detalhes.trim().slice(0, DETALHES_MAX) : '';
    const pronto = await abrirParaCancelar(req);
    if (pronto.refusal) return responder(res, pronto.refusal);
    if (!MOTIVO_IDS.has(motivo)) return responder(res, refusal(400, 'sem_motivo', LOJA_MENSAGENS.semMotivo));
    const r = await chamarStronizap('cancelar', {
      tenantId: pronto.tenantId,
      motivo,
      ...(detalhes ? { detalhes } : {}),
      pessoa: { email: pronto.email },
    });
    if (!r.ok) return responder(res, recusaDoStronizap(r));
    return res.status(200).json({ resultado: previaParaATela(r.dados.resultado), conta: contaParaATela(r.dados) });
  } catch (e) {
    throw scrubbedError('loja-cancelar', e);
  }
}

async function handleDesfazer(req, res) {
  try {
    const pronto = await abrirParaCancelar(req);
    if (pronto.refusal) return responder(res, pronto.refusal);
    const r = await chamarStronizap('desfazer-cancelamento', { tenantId: pronto.tenantId, pessoa: { email: pronto.email } });
    if (!r.ok) return responder(res, recusaDoStronizap(r));
    return res.status(200).json({ conta: contaParaATela(r.dados) });
  } catch (e) {
    throw scrubbedError('loja-desfazer-cancelamento', e);
  }
}

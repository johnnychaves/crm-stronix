// O WhatsApp das mensagens automáticas (parte 3; Johnny, 16/12/2026: "Um
// módulo novo para ligar, por QR Code, o número que manda as mensagens. Quem
// já tem o Stronizap escolhe um dos números dele para as automações.").
// Sem função nova na Vercel: o api/zap.js delega para cá.
//
// Da equipe logada com a permissão mensagens.montar, pelo ID token:
// - mensagens-zap-canais: os WhatsApp da academia no Stronizap.
// - mensagens-zap-criar: um WhatsApp novo (o Stronizap confere o plano).
// - mensagens-zap-qr: a situação de um WhatsApp e o QR para ler no celular.
//
// Tudo passa pela ponte com o Stronizap (chamarStronizap, segredo de servidor
// a servidor). A escolha do número a tela grava nos ajustes
// (escolherNumero, src/lib/mensagens/mensagensWrites.js).
import { verifyRequest } from './_firebaseAdmin.js';
import { podeNoServidor } from './_perfis.js';
import { checkRateLimit } from './_rateLimit.js';
import { lerAcademia } from './_coachDados.js';
import { chamarStronizap } from './_loja.js';
import { captureError } from './_sentry.js';
import { ACTIONS, can } from '../src/lib/acesso.js';
import { hasModule, MODULES } from '../src/lib/modules.js';
import { CANAL_ID_RE, CANAL_NOME_MAX } from '../src/lib/mensagens/ajustes.js';

const HORA = 60 * 60 * 1000;
// A tela pergunta pelo QR a cada 4 s enquanto a janela está aberta.
export const ZAP_LIMITES = Object.freeze({
  canais: { limit: 120, windowMs: HORA },
  criar: { limit: 5, windowMs: HORA },
  qr: { limit: 900, windowMs: HORA },
});

export const ZAP_MSG = Object.freeze({
  login: 'Entre de novo na Gestão.',
  semPermissao: 'O seu acesso não monta mensagens automáticas.',
  soGestao: 'As mensagens automáticas são da STRONIX Gestão.',
  limite: 'Muitos pedidos seguidos. Tente de novo daqui a pouco.',
  invalido: 'Pedido inválido.',
  fora: 'O Stronizap não respondeu. Tente de novo daqui a pouco.',
  semConta: 'A academia ainda não tem o Stronizap.',
  desligado: 'O Stronizap da academia está desligado.',
  plano: 'O plano do Stronizap não tem lugar para outro WhatsApp. Fale com o suporte do Stronizap.',
  sumiu: 'Esse WhatsApp não existe mais no Stronizap.',
  pausado: 'Esse WhatsApp está pausado pela cobrança do Stronizap.',
});

const RECUSAS = Object.freeze({
  sem_conta: [404, ZAP_MSG.semConta],
  conta_desligada: [409, ZAP_MSG.desligado],
  limite_do_plano: [409, ZAP_MSG.plano],
  canal_sumiu: [404, ZAP_MSG.sumiu],
  canal_pausado: [409, ZAP_MSG.pausado],
});

// A recusa do Stronizap, com a nossa frase. Sem resposta ou com código que a
// tela não conhece, 502 com "não respondeu".
export function recusaDaPonteZap(r) {
  const codigo = typeof r?.dados?.code === 'string' ? r.dados.code : null;
  const [status, message] = RECUSAS[codigo] || [502, ZAP_MSG.fora];
  return { status, corpo: { error: RECUSAS[codigo] ? codigo : 'stronizap_fora', message } };
}

// Só os campos que a tela usa, nos formatos esperados.
export function canalParaATela(c) {
  if (!c || typeof c !== 'object' || typeof c.id !== 'string' || !CANAL_ID_RE.test(c.id)) return null;
  const telefone = typeof c.telefone === 'string' ? c.telefone.replace(/\D/g, '').slice(0, 20) : '';
  return {
    id: c.id,
    nome: typeof c.nome === 'string' && c.nome.trim() ? c.nome.trim().slice(0, CANAL_NOME_MAX) : 'WhatsApp',
    telefone: telefone || null,
    status: typeof c.status === 'string' ? c.status.slice(0, 30) : 'DISCONNECTED',
    conectado: c.conectado === true,
  };
}

// O QR só passa como imagem PNG em data URL, com tamanho de QR.
export const qrParaATela = (qr) =>
  typeof qr === 'string' && qr.length < 200000 && /^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(qr) ? qr : null;

async function conferirQuem(req, res, tipo) {
  const auth = await verifyRequest(req);
  if (!auth?.tenantId) { res.status(401).json({ error: 'nao_autenticado', message: ZAP_MSG.login }); return null; }
  const quem = await podeNoServidor(auth.tenantId, auth.uid, ACTIONS.MENSAGENS_MONTAR);
  if (!quem.membro || !can(quem.membro, ACTIONS.MENSAGENS_MONTAR)) {
    res.status(403).json({ error: 'sem_permissao', message: ZAP_MSG.semPermissao });
    return null;
  }
  const tenant = await lerAcademia(auth.tenantId);
  if (!tenant || !hasModule(tenant, MODULES.FALTOSOS)) { res.status(403).json({ error: 'so_gestao', message: ZAP_MSG.soGestao }); return null; }
  const chave = tipo === 'criar' ? `mensagens-zap-criar:${auth.tenantId}` : `mensagens-zap-${tipo}:${auth.tenantId}:${auth.uid}`;
  const limite = await checkRateLimit(chave, ZAP_LIMITES[tipo]);
  if (!limite.ok) { res.status(429).json({ error: 'limite', message: ZAP_MSG.limite }); return null; }
  return { tenantId: auth.tenantId };
}

export async function handleMensagensZap(req, res, ponte = chamarStronizap) {
  const acao = req.body?.action;
  const tipo = acao === 'mensagens-zap-canais' ? 'canais' : acao === 'mensagens-zap-criar' ? 'criar' : acao === 'mensagens-zap-qr' ? 'qr' : null;
  if (!tipo) return res.status(400).json({ error: 'invalido', message: ZAP_MSG.invalido });
  try {
    const quem = await conferirQuem(req, res, tipo);
    if (!quem) return undefined;
    const { tenantId } = quem;
    res.setHeader?.('Cache-Control', 'no-store');

    if (tipo === 'canais') {
      const r = await ponte('canais-whatsapp', { tenantId });
      if (!r.ok) { const x = recusaDaPonteZap(r); return res.status(x.status).json(x.corpo); }
      const canais = (Array.isArray(r.dados.canais) ? r.dados.canais : []).map(canalParaATela).filter(Boolean).slice(0, 50);
      return res.status(200).json({ ok: true, canais });
    }

    if (tipo === 'criar') {
      const nome = typeof req.body?.nome === 'string' ? req.body.nome.trim() : '';
      if (!nome || nome.length > CANAL_NOME_MAX) return res.status(400).json({ error: 'invalido', message: 'Dê um nome de até 60 letras.' });
      const r = await ponte('canal-criar', { tenantId, nome });
      if (!r.ok) { const x = recusaDaPonteZap(r); return res.status(x.status).json(x.corpo); }
      const canal = canalParaATela(r.dados.canal);
      if (!canal) return res.status(502).json({ error: 'stronizap_fora', message: ZAP_MSG.fora });
      return res.status(201).json({ ok: true, canal });
    }

    const canalId = typeof req.body?.canalId === 'string' ? req.body.canalId : '';
    if (!CANAL_ID_RE.test(canalId)) return res.status(400).json({ error: 'invalido', message: ZAP_MSG.invalido });
    const r = await ponte('canal-qr', { tenantId, canalId, religar: req.body?.religar === true });
    if (!r.ok) { const x = recusaDaPonteZap(r); return res.status(x.status).json(x.corpo); }
    const canal = canalParaATela(r.dados.canal);
    if (!canal) return res.status(502).json({ error: 'stronizap_fora', message: ZAP_MSG.fora });
    return res.status(200).json({ ok: true, canal, qr: canal.conectado ? null : qrParaATela(r.dados.qr) });
  } catch (err) {
    const limpo = new Error(`${acao} falhou (${err?.code ?? 'sem código'})`);
    console.error(limpo.message);
    await captureError(limpo, req);
    return res.status(500).json({ error: 'erro', message: ZAP_MSG.fora });
  }
}

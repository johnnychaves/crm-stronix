// O Clube de recompensas para a equipe (a tela Clube da Gestão) e a tarefa da
// manhã. Sem função nova na Vercel: o api/zap.js delega para cá.
//
// Da equipe logada, pelo ID token:
// - clube-resumo: os números do mês no alto da tela.
// - clube-entregar, clube-desfazer e clube-cancelar { id }: o código do aluno.
// - clube-pix-pago { id }: o Pix da indicação que a academia pagou. A Gestão não
//   manda dinheiro: quem paga é a pessoa, no banco, e aqui marca.
// Da Vercel (GET acao=clube-diario, CRON_SECRET): credita as indicações e a
// frequência do mês que acabou e devolve os pontos dos códigos vencidos.
import { timingSafeEqual } from 'node:crypto';
import { adminDb, verifyRequest } from './_firebaseAdmin.js';
import { podeNoServidor } from './_perfis.js';
import { checkRateLimit } from './_rateLimit.js';
import { lerAcademia } from './_coachDados.js';
import { captureError } from './_sentry.js';
import { scrubbedError } from './_zapLead.js';
import {
  acertarTodasAsIndicacoes, cancelarResgate, contarPontosComAlunos, creditarEmDia, creditarFrequencia, desfazerEntrega, entregarResgate, lerConfigDoClube,
  lerResumoDoMes, pagarPix, vencerCodigosDaAcademia,
} from './_clubeDados.js';
import { ACTIONS, can } from '../src/lib/acesso.js';
import { hasModule, MODULES } from '../src/lib/modules.js';
import { hojeEmBrasilia } from '../src/lib/faltosos/dias.js';
import { mesAnterior } from '../src/lib/clube/pontos.js';

const HORA = 60 * 60 * 1000;
export const CLUBE_EQUIPE_LIMITE = Object.freeze({ limit: 600, windowMs: HORA });
const ID_RE = /^[A-Za-z0-9_-]{1,128}$/;
// O mês que acabou é creditado nos primeiros dias do seguinte: se a tarefa
// falhar num dia, o outro completa.
export const DIAS_DO_CREDITO = 5;
const PRAZO_MS = 20_000;

export const CLUBE_EQUIPE_MSG = Object.freeze({
  login: 'Entre de novo na Gestão.',
  semPermissao: 'Essa ação não está liberada para o seu acesso.',
  soGestao: 'O Clube de recompensas é da STRONIX Gestão.',
  limite: 'Muitos pedidos seguidos. Tente de novo daqui a pouco.',
  invalido: 'Pedido inválido.',
  nao_achado: 'Não achei esse registro. Atualize a tela.',
  mudou: 'A situação mudou em outra tela. Confira de novo.',
  venceu: 'Esse código já venceu. Os pontos voltam para o aluno.',
  cedo: 'Esse Pix ainda não está liberado.',
  desfeito: 'O plano desse amigo foi desfeito, ou ele não é mais indicação desta pessoa. O Pix foi cancelado e não deve ser pago.',
  erro: 'Não deu para fazer isso agora. Tente de novo daqui a pouco.',
});

const FAZER = Object.freeze({
  'clube-entregar': { permissao: ACTIONS.CLUBE_ENTREGAR, fn: entregarResgate },
  'clube-desfazer': { permissao: ACTIONS.CLUBE_ENTREGAR, fn: desfazerEntrega },
  'clube-cancelar': { permissao: ACTIONS.CLUBE_ENTREGAR, fn: cancelarResgate },
  'clube-pix-pago': { permissao: ACTIONS.CLUBE_MONTAR, fn: pagarPix },
});

const recusar = (res, status, error) => res.status(status).json({ error, message: CLUBE_EQUIPE_MSG[error] ?? CLUBE_EQUIPE_MSG.invalido });

export async function handleClube(req, res) {
  const acao = req.body?.action;
  const fazer = FAZER[acao];
  if (!fazer && acao !== 'clube-resumo') return recusar(res, 400, 'invalido');
  try {
    const auth = await verifyRequest(req);
    if (!auth?.tenantId) return recusar(res, 401, 'login');
    const { tenantId } = auth;
    const permissao = fazer?.permissao ?? ACTIONS.CLUBE_ENTREGAR;
    const { membro } = await podeNoServidor(tenantId, auth.uid, permissao);
    if (!membro || !can(membro, permissao)) return recusar(res, 403, 'semPermissao');
    const tenant = await lerAcademia(tenantId);
    if (!tenant || !hasModule(tenant, MODULES.FALTOSOS)) return recusar(res, 403, 'soGestao');
    const limite = await checkRateLimit(`clube:${tenantId}:${auth.uid}`, CLUBE_EQUIPE_LIMITE);
    if (!limite.ok) return recusar(res, 429, 'limite');
    res.setHeader?.('Cache-Control', 'no-store');
    const hojeDia = hojeEmBrasilia(new Date());
    if (!fazer) return res.status(200).json({ ok: true, ...(await lerResumoDoMes(tenantId, { config: await lerConfigDoClube(tenantId), hojeDia })) });
    const id = req.body?.id;
    if (typeof id !== 'string' || !ID_RE.test(id)) return recusar(res, 400, 'invalido');
    const quem = { id: auth.uid, nome: String(membro.name || membro.nome || '').trim().slice(0, 80) || null };
    const r = await fazer.fn(tenantId, id, { quem, hojeDia });
    if (r.recusa) return recusar(res, r.recusa === 'nao_achado' ? 404 : 409, r.recusa);
    return res.status(200).json({ ok: true });
  } catch (err) {
    await captureError(scrubbedError(acao, err), req);
    console.error('clube falhou', acao, err?.code ?? err?.name);
    return recusar(res, 500, 'erro');
  }
}

function autorizado(req) {
  const esperado = Buffer.from(`Bearer ${process.env.CRON_SECRET}`);
  const veio = Buffer.from(String(req.headers?.authorization || ''));
  return veio.length === esperado.length && timingSafeEqual(veio, esperado);
}

// O dia de uma academia com o clube ligado.
export async function clubeDoDia(tenantId, agora, sobraTempo = () => true) {
  const config = await lerConfigDoClube(tenantId);
  if (!config.ligada) return null;
  const hojeDia = hojeEmBrasilia(agora);
  const base = { tenantId, config, hojeDia };
  const vencidos = await vencerCodigosDaAcademia(tenantId, hojeDia);
  let frequencia = 0;
  let emDia = 0;
  if (Number(hojeDia.slice(8)) <= DIAS_DO_CREDITO) {
    const mes = mesAnterior(hojeDia.slice(0, 7));
    // O mês em que o clube ainda não existia não rende nada.
    if (mes >= config.desde.slice(0, 7)) {
      if (config.ganhos.frequencia.ligada) frequencia = await creditarFrequencia({ ...base, mes });
      if (config.ganhos.emDia.ligada) emDia = await creditarEmDia({ ...base, mes });
    }
  }
  const indicacoes = await acertarTodasAsIndicacoes({ ...base, sobraTempo });
  const comAlunos = await contarPontosComAlunos(tenantId, hojeDia);
  return { vencidos, frequencia, emDia, indicacoes, pontos: comAlunos.pontos };
}

export async function handleClubeDiario(req, res) {
  if (!process.env.CRON_SECRET) return res.status(503).json({ error: 'desligado' });
  if (!autorizado(req)) return res.status(401).json({ error: 'Credencial inválida' });
  const inicio = Date.now();
  const sobraTempo = () => Date.now() - inicio < PRAZO_MS;
  const agora = new Date();
  const academias = (await adminDb.collection('tenants').get()).docs.map((d) => ({ id: d.id, dados: d.data() }))
    .filter((t) => hasModule(t.dados, MODULES.FALTOSOS) && t.dados?.status !== 'archived');
  let ligadas = 0;
  let falharam = 0;
  for (const t of academias) {
    if (!sobraTempo()) { console.warn('clube-diario parou por tempo', t.id); break; }
    try {
      const r = await clubeDoDia(t.id, agora, sobraTempo);
      if (r) { ligadas += 1; console.info('clube-diario', t.id, r); }
    } catch (err) {
      falharam += 1;
      await captureError(scrubbedError('clube-diario', err), req);
      console.error('clube-diario falhou', t.id, err?.code ?? err?.name);
    }
  }
  return res.status(200).json({ ok: true, ligadas, falharam });
}

// O plano com recorrência do lado do servidor (STRONIX Pay, 24/12/2026): o
// aluno cadastra o cartão uma vez, na página da Stripe, e a Gestão cobra a
// parcela de cada mês sozinha. As contas moram em src/lib/pay/recorrencia.js.
//
// - Página pública /cartao/<academia>/<id>: cartao-info, cartao-comecar e
//   cartao-pix (paga só a parcela recusada, sem trocar o cartão), na api/tenant-resolve.js. O id é o segredo do link (24 letras e números).
// - Equipe (POST do api/zap.js, pelo _pay.js): pay-cartao-link, pay-rec-cobrar,
//   pay-rec-renova e pay-rec-sair.
// - Tarefa da manhã (GET acao=pay-diario): cobra as que venceram, tenta de novo
//   as recusadas e cuida do fim do plano (_payRenovacao.js).
//
// O documento do cartão (stronix_pay_cartoes) não tem regra no firestore.rules
// de propósito: só o servidor lê e grava. O número do cartão nunca passa por
// aqui; ficam o cliente e o método da Stripe, a bandeira, o final e a validade.
//
// Nunca duas cobranças para a mesma parcela: a tentativa é reservada no
// contrato antes do pedido, a chave do pedido é a parcela mais o número da
// tentativa, e o pedido sem resposta é procurado na Stripe antes de repetir.
import crypto from 'node:crypto';
import { admin, adminDb } from './_firebaseAdmin.js';
import { checkRateLimit, clientIp } from './_rateLimit.js';
import { captureError } from './_sentry.js';
import { refusal } from './_zapLead.js';
import { responder, tenantRef } from './_catracaBase.js';
import { isJsonBody } from './_passwordResetRoute.js';
import { idSorteado, origemDoLink } from './_assinatura.js';
import {
  COLECOES, PAY_ACADEMIAS, PAY_MSG, abrirPelaEquipe, academiaDoPay, cancelarLinksDasParcelas, col, criarLinkDaParcela, darBaixaPeloLink, lerDoc,
} from './_pay.js';
import {
  ID_CLIENTE_RE, ID_METODO_RE, cobrarNaStripe, configDaStripe, criarSessaoNaStripe, expirarSessaoNaStripe, lerSessaoDoCartao,
  motivoDaStripe, pagamentosDoCliente, pedidoErrado, soltarCartaoNaStripe,
} from './_stripePay.js';
import { avisarAluno } from './_payAvisos.js';
import { fimDosPlanosDaAcademia, mudarRenovacao, mudarSaida } from './_payRenovacao.js';
import { faltaFrase, motivoServe, motivoTexto } from '../src/lib/motivos.js';
import { TENANT_SLUG_READ_RE, enderecoDaAcademia, idDaAcademia, isReservedTenantSlug } from '../src/lib/tenantSlug.js';
import { ACTIONS, alcanceDe } from '../src/lib/acesso.js';
import { primeiroNome } from '../src/lib/contratoModelos/assinatura.js';
import { STATUS_TITULO, hojeEmBrasilia } from '../src/lib/financeiro/titulos.js';
import { linkDoCartao, recebimentoDoCartao, recebimentoDoPedido } from '../src/lib/pay/link.js';
import {
  ID_CARTAO_RE, LINK_CARTAO_DIAS, REC_STATUS, abertasDoContrato, avisoDoContrato, avisosDoAluno, cartaoDaStripe, cobraHoje, depoisDaRecusa, depoisDeResolver, nomeNoAviso,
  ehContratoRecorrente, mensagemDoCartao, motivoDaRecusa, numeroDaTentativa, paginaDoCartao, parcelaDaVez, parcelaDoCadastro, renovaDoContrato,
  somarDias, textoDaRecusa, textoDaRecusaNaMao, titularLimpo,
} from '../src/lib/pay/recorrencia.js';

export const CARTOES = 'stronix_pay_cartoes';
export const CARTAO_STATUS = Object.freeze({ ABERTO: 'aberto', CADASTRADO: 'cadastrado', TROCADO: 'trocado' });
export const ACOES_DA_RECORRENCIA = Object.freeze(['pay-cartao-link', 'pay-rec-cobrar', 'pay-rec-renova', 'pay-rec-sair']);
const ACOES_PUBLICAS = new Set(['cartao-info', 'cartao-comecar', 'cartao-pix']);
export const isCartaoAction = (a) => ACOES_PUBLICAS.has(a);

export const REC_MSG = Object.freeze({
  semContrato: 'Não achamos esse contrato.',
  naoRecorrente: 'Esse contrato não é de um plano com recorrência.',
  encerrado: 'Esse contrato não é mais cobrado no cartão.',
  semParcela: 'Não há parcela em aberto neste contrato.',
  semCartao: 'O aluno ainda não cadastrou o cartão.',
  semVencida: 'Nenhuma parcela venceu ainda.',
  outroAmbiente: 'Esse cartão foi cadastrado no modo de teste da Stripe. Mande um link novo para o aluno.',
  linkPreso: 'Não deu para cancelar o link desta parcela. Tente de novo daqui a pouco.',
  aceite: 'Marque que autoriza a cobrança.',
  titular: 'Confira o nome e o CPF do dono do cartão.',
});

const ID_RE = /^[A-Za-z0-9_-]{1,128}$/;
const NAO = Object.freeze({ found: false });
const TS = () => admin.firestore.FieldValue.serverTimestamp();
const diaDe = (v) => {
  const d = v?.toDate ? v.toDate() : v instanceof Date ? v : null;
  return d ? hojeEmBrasilia(d) : null;
};
const cartaoRef = (tenantId, id) => col(tenantId, CARTOES).doc(id);

export async function lerContrato(tenantId, id) {
  const c = await lerDoc(col(tenantId, COLECOES.contratos).doc(id));
  return c ? { ...c, inicioDia: diaDe(c.startsAt) } : null;
}
export async function parcelasDoContrato(tenantId, contratoId) {
  const s = await col(tenantId, COLECOES.titulos).where('contratoId', '==', contratoId).get();
  return s.docs.map((d) => ({ id: d.id, ...d.data() }));
}

// --- O link do cartão (equipe) -------------------------------------------------

// Cria o link ou devolve o que ainda vale. O anterior para de abrir.
export async function criarLinkDoCartao({ tenantId, tenant, contratoId, quem, donoAuthUid = null, origem = '', agora = new Date(), opts }) {
  const cfg = configDaStripe(opts?.env);
  if (!cfg) return { recusa: refusal(503, 'sem_chave', PAY_MSG.semChave) };
  if (tenant?.integrations?.pay?.ligado !== true) return { recusa: refusal(409, 'desligado', PAY_MSG.desligado) };
  const contrato = ID_RE.test(String(contratoId || '')) ? await lerContrato(tenantId, contratoId) : null;
  if (!contrato) return { recusa: refusal(404, 'nao_achado', REC_MSG.semContrato) };
  if (!ehContratoRecorrente(contrato)) return { recusa: refusal(409, 'nao_recorrente', REC_MSG.naoRecorrente) };
  if (contrato.status === 'cancelado' || contrato.recorrencia?.status === REC_STATUS.ENCERRADA) return { recusa: refusal(409, 'encerrado', REC_MSG.encerrado) };
  const [titulos, lead] = await Promise.all([parcelasDoContrato(tenantId, contratoId), lerDoc(col(tenantId, COLECOES.leads).doc(contrato.leadId || '_'))]);
  if (!lead) return { recusa: refusal(404, 'nao_achado', REC_MSG.semContrato) };
  if (donoAuthUid && lead.consultantAuthUid !== donoAuthUid) return { recusa: refusal(403, 'outro_dono', PAY_MSG.outroDono) };
  const abertas = abertasDoContrato(contratoId, titulos);
  if (!abertas.length) return { recusa: refusal(409, 'sem_parcela', REC_MSG.semParcela) };

  const hoje = hojeEmBrasilia(agora);
  const rec = contrato.recorrencia || {};
  const antigo = ID_CARTAO_RE.test(rec.linkId || '') ? await lerDoc(cartaoRef(tenantId, rec.linkId)) : null;
  let id = rec.linkId;
  let ate = antigo?.expiraEm;
  const vale = antigo?.status === CARTAO_STATUS.ABERTO && antigo.ambiente === cfg.ambiente && antigo.expiraEm >= hoje;
  if (!vale) {
    id = idSorteado(24);
    ate = somarDias(hoje, LINK_CARTAO_DIAS);
    const lote = adminDb.batch();
    lote.set(cartaoRef(tenantId, id), {
      tenantId, contratoId, leadId: contrato.leadId, ambiente: cfg.ambiente, status: CARTAO_STATUS.ABERTO,
      criadoEm: TS(), porId: quem?.id ?? null, porNome: quem?.name ?? null, expiraEm: ate,
    });
    if (antigo?.status === CARTAO_STATUS.ABERTO) lote.update(cartaoRef(tenantId, rec.linkId), { status: CARTAO_STATUS.TROCADO });
    lote.update(col(tenantId, COLECOES.contratos).doc(contratoId), {
      recorrencia: {
        status: REC_STATUS.AGUARDANDO, renova: renovaDoContrato(contrato), avisoDias: avisoDoContrato(contrato), ...rec, linkId: id, linkAte: ate,
      },
    });
    await lote.commit();
    if (antigo?.status === CARTAO_STATUS.ABERTO && antigo.sessaoId) await expirarSessaoNaStripe(antigo.sessaoId, opts);
  }
  const url = `${origemDoLink(tenant, origem)}/cartao/${enderecoDaAcademia(tenantId)}/${id}`;
  const nome = primeiroNome(lead.name);
  return {
    link: {
      id, url, ate,
      mensagem: mensagemDoCartao({ primeiroNome: nome, plano: contrato.planName || 'plano', valorCentavos: abertas[0].valorCentavos, url, ate, trocar: !!rec.cartaoId }),
    },
  };
}

// --- A página pública ------------------------------------------------------------

async function lerPagina(slug, id) {
  const tSnap = await tenantRef(slug).get();
  const tenant = tSnap.exists ? tSnap.data() : null;
  if (!tenant || tenant.archived === true || tenant.status === 'suspended') return null;
  if (!academiaDoPay(slug, tenant) || tenant.integrations?.pay?.ligado !== true) return null;
  const cartao = await lerDoc(cartaoRef(slug, id));
  if (!cartao || cartao.tenantId !== slug || cartao.status === CARTAO_STATUS.TROCADO) return null;
  const contrato = await lerContrato(slug, cartao.contratoId);
  if (!contrato) return null;
  const [titulos, lead] = await Promise.all([parcelasDoContrato(slug, contrato.id), lerDoc(col(slug, COLECOES.leads).doc(cartao.leadId))]);
  return { tenant, cartao, contrato, titulos, lead };
}

const respostaDaPagina = (l, slug, hoje) => ({
  found: true,
  academia: l.tenant.displayName || slug,
  logoUrl: l.tenant.settings?.logoUrl || null,
  logoEscuroUrl: l.tenant.settings?.logoFundoEscuroUrl || null,
  cor: l.tenant.settings?.accentColor || null,
  ...paginaDoCartao({ contrato: l.contrato, titulos: l.titulos, cartaoDoc: l.cartao, hoje, primeiroNome: primeiroNome(l.lead?.name) }),
});

export async function handleCartaoPublico(req, res, { agora = new Date(), opts } = {}) {
  const acao = req.body?.action;
  if (!isJsonBody(req)) return res.status(415).json({ error: 'formato', message: 'Pedido inválido.' });
  const slug = idDaAcademia(String(req.body?.slug || '').trim().toLowerCase());
  const id = String(req.body?.id || '').trim();
  if (!TENANT_SLUG_READ_RE.test(slug) || isReservedTenantSlug(slug) || !ID_CARTAO_RE.test(id)) return res.status(200).json(NAO);
  const rl = await checkRateLimit(`${acao}:${clientIp(req)}`, acao === 'cartao-info' ? { limit: 90, windowMs: 5 * 60 * 1000 } : { limit: 20, windowMs: 15 * 60 * 1000 });
  if (!rl.ok) return res.status(429).json({ error: 'limite', message: 'Muitas tentativas. Aguarde um momento.' });
  try {
    const hoje = hojeEmBrasilia(agora);
    let l = await lerPagina(slug, id);
    if (!l) return res.status(200).json(NAO);
    // Voltou da Stripe antes do aviso: a página mesma confere o pagamento.
    if (l.cartao.sessaoId && l.cartao.status === CARTAO_STATUS.ABERTO) {
      const r = await processarSessaoDoCartao({ tenantId: slug, sessaoId: l.cartao.sessaoId, agora, opts });
      if (['ok', 'ja'].includes(r)) l = await lerPagina(slug, id) || l;
    }
    const pagina = respostaDaPagina(l, slug, hoje);
    if (acao === 'cartao-info' || !['cadastrar', 'trocar', 'recusado'].includes(pagina.situacao)) return res.status(200).json(pagina);
    if (acao === 'cartao-pix') {
      if (pagina.situacao !== 'recusado') return res.status(200).json(pagina);
      const tituloId = l.contrato.recorrencia.tentativa.tituloId;
      const r = await criarLinkDaParcela({ tenantId: slug, tenant: l.tenant, tituloId, formas: ['pix'], quem: { id: null, name: 'Página do cartão' }, agora, opts });
      return r.recusa ? responder(res, r.recusa) : res.status(200).json({ found: true, ir: r.link.url });
    }
    return await comecar(req, res, { slug, id, l, pagina, hoje, agora, opts });
  } catch (err) {
    const limpo = new Error(`${acao} falhou (${err?.code ?? 'sem código'})`);
    console.error(limpo.message);
    await captureError(limpo, req);
    return res.status(500).json({ error: 'erro', message: 'Não deu para abrir agora. Tente de novo em instantes.' });
  }
}

// O corpo da página da Stripe: cobra a parcela e guarda o cartão, ou só guarda.
export function corpoDaSessao({ parcela, plano, cartaoId, clienteId = null, url }) {
  const metadata = { cartaoId, ...(parcela ? { tituloId: parcela.id } : {}) };
  const comum = {
    locale: 'pt-BR',
    allowed_payment_method_types: ['card'],
    ...(clienteId ? { customer: clienteId } : { customer_creation: 'always' }),
    // A cobrança do mês é sem o aluno: o banco confirma agora, com 3-D Secure.
    payment_method_options: { card: { request_three_d_secure: 'any' } },
    metadata,
    success_url: `${url}?volta=1`,
    cancel_url: url,
  };
  if (!parcela) return { ...comum, mode: 'setup', currency: 'brl', setup_intent_data: { metadata } };
  return {
    ...comum,
    mode: 'payment',
    line_items: [{
      quantity: 1,
      price_data: { currency: 'brl', unit_amount: parcela.valorCentavos, product_data: { name: `${plano || 'Plano'}, parcela ${parcela.rotulo}`.slice(0, 200) } },
    }],
    payment_intent_data: { setup_future_usage: 'off_session', metadata },
  };
}

async function comecar(req, res, { slug, id, l, pagina, hoje, agora, opts }) {
  const cfg = configDaStripe(opts?.env);
  if (!cfg || l.cartao.ambiente !== cfg.ambiente) return res.status(200).json(NAO);
  if (req.body?.concordo !== true) return res.status(400).json({ error: 'aceite', message: REC_MSG.aceite });
  const titular = req.body?.titular ? titularLimpo(req.body.titular) : null;
  if (req.body?.titular && !titular) return res.status(400).json({ error: 'titular', message: REC_MSG.titular });
  const fora = () => res.status(502).json({ error: 'stripe_fora', message: 'Não deu para abrir a página do cartão. Tente de novo em instantes.' });
  // Uma página aberta por vez. A que não fechou pode estar sendo paga agora.
  if (l.cartao.sessaoId) {
    const r = await expirarSessaoNaStripe(l.cartao.sessaoId, opts);
    if (!r.ok) {
      const s = await lerSessaoDoCartao(l.cartao.sessaoId, opts);
      if (!s.ok && s.status !== 404) return fora();
      if (s.ok && s.dados?.status !== 'expired') {
        await processarSessaoDoCartao({ tenantId: slug, sessaoId: l.cartao.sessaoId, agora, opts });
        const novo = await lerPagina(slug, id);
        return res.status(200).json(novo ? respostaDaPagina(novo, slug, hoje) : NAO);
      }
    }
  }
  const rec = l.contrato.recorrencia || {};
  const anterior = ID_CARTAO_RE.test(rec.cartaoId || '') ? await lerDoc(cartaoRef(slug, rec.cartaoId)) : null;
  const clienteId = anterior?.ambiente === cfg.ambiente && ID_CLIENTE_RE.test(anterior.clienteId || '') ? anterior.clienteId : null;
  const parcela = parcelaDoCadastro({ contratoId: l.contrato.id, titulos: l.titulos, hoje, temCartao: !!rec.cartaoId });
  const url = `${origemDoLink(l.tenant, req.headers?.origin)}/cartao/${enderecoDaAcademia(slug)}/${id}`;
  const r = await criarSessaoNaStripe(corpoDaSessao({ parcela, plano: l.contrato.planName, cartaoId: id, clienteId, url }), {
    ...opts, idempotencia: `cartao2-${id}-${l.cartao.sessaoId || 'nova'}-${parcela?.id || 'guardar'}`,
  });
  const destino = String(r.dados?.url || '');
  if (!r.ok || !/^https:\/\//.test(destino)) {
    console.warn('cartao-comecar recusado', r.status, r.erro, motivoDaStripe(r.dados));
    return fora();
  }
  await cartaoRef(slug, id).update({
    sessaoId: String(r.dados.id),
    aceite: {
      em: TS(), texto: pagina.aceite, regras: [...pagina.regras], ip: String(clientIp(req) || '').slice(0, 60),
      aparelho: String(req.headers?.['user-agent'] || '').slice(0, 200), titular,
    },
  });
  return res.status(200).json({ found: true, ir: destino });
}

// --- A volta da Stripe --------------------------------------------------------------

// Guarda o cartão no contrato e dá a baixa da parcela cobrada na hora. Pelo
// aviso ou pela própria página, quantas vezes for: o resultado é um só.
export async function processarSessaoDoCartao({ tenantId, sessaoId, agora = new Date(), opts }) {
  const lido = await lerSessaoDoCartao(sessaoId, opts);
  if (!lido.ok) return lido.status === 404 ? 'sumiu' : 'stripe_fora';
  const s = lido.dados;
  const cartaoId = String(s?.metadata?.cartaoId || '');
  if (s?.status !== 'complete' || !ID_CARTAO_RE.test(cartaoId)) return 'aberta';
  if (s.mode === 'payment' && s.payment_status !== 'paid') return 'aberta';
  const ref = cartaoRef(tenantId, cartaoId);
  const doc = await lerDoc(ref);
  if (!doc || doc.tenantId !== tenantId) return 'sumiu';

  const pago = s.mode === 'payment' ? recebimentoDoPedido(s) : null;
  if (pago && ID_RE.test(pago.referencia)) {
    await darBaixaPeloLink({
      tenantId, tituloId: pago.referencia, pago, agora,
      linkProprio: (t) => linkDoCartao({ id: pago.pedidoId, valorCentavos: t.valorCentavos, ambiente: doc.ambiente, agoraIso: agora.toISOString() }),
    });
  }
  const guardado = cartaoDaStripe(s);
  if (!ID_CLIENTE_RE.test(guardado?.clienteId || '') || !ID_METODO_RE.test(guardado?.metodoId || '')) {
    await captureError(new Error(`pay cartão sem método guardado (${sessaoId})`));
    return 'sem_cartao';
  }
  const antigoId = await adminDb.runTransaction(async (tx) => {
    const cRef = col(tenantId, COLECOES.contratos).doc(doc.contratoId);
    const [dSnap, cSnap] = await tx.getAll(ref, cRef);
    if (dSnap.data()?.status === CARTAO_STATUS.CADASTRADO) return 'ja';
    const contrato = cSnap.exists ? cSnap.data() : null;
    const rec = contrato?.recorrencia || {};
    tx.update(ref, {
      status: CARTAO_STATUS.CADASTRADO, cadastradoEm: TS(), sessaoId, cobradoCentavos: pago?.valorCentavos || 0,
      clienteId: guardado.clienteId, metodoId: guardado.metodoId, cartao: guardado.cartao,
    });
    if (!contrato) return null;
    // O cartão novo zera as recusas do antigo.
    const solto = depoisDeResolver(rec);
    tx.update(cRef, {
      recorrencia: {
        ...solto, status: rec.status === REC_STATUS.ENCERRADA || contrato.status === 'cancelado' ? REC_STATUS.ENCERRADA : REC_STATUS.ATIVA,
        ambiente: doc.ambiente, cartaoId, cartao: { ...guardado.cartao, titular: dSnap.data()?.aceite?.titular?.nome || null },
        ...(pago ? { ultimaEm: hojeEmBrasilia(agora) } : {}),
      },
    });
    return rec.cartaoId && rec.cartaoId !== cartaoId ? rec.cartaoId : null;
  });
  if (antigoId === 'ja') return 'ja';
  if (antigoId) await soltarCartao(tenantId, antigoId, guardado.metodoId, opts);
  return 'ok';
}

// O cartão que não vale mais sai da Stripe e o documento fica como histórico
// (o aceite é a prova das cobranças que ele fez).
// Com `doContrato`, só o cartão que ainda é dele: o da renovação passou adiante.
export async function soltarCartao(tenantId, id, menosEste, opts, doContrato = null) {
  if (!ID_CARTAO_RE.test(id || '')) return;
  const doc = await lerDoc(cartaoRef(tenantId, id));
  if (!doc || (doContrato && doc.contratoId !== doContrato)) return;
  if (doc.metodoId && doc.metodoId !== menosEste) await soltarCartaoNaStripe(doc.metodoId, opts);
  await cartaoRef(tenantId, id).update({ status: CARTAO_STATUS.TROCADO });
}

// --- A cobrança do mês ---------------------------------------------------------------

const RESERVA_NAO = Object.freeze({ nada: true });

// Antes de cobrar, fecha a página do cartão e o link que ainda podem receber
// esta parcela. Devolve null com o caminho livre ou por que não dá agora.
async function fecharOutrosCaminhos({ tenantId, contrato, cartaoId, titulo, agora, opts }) {
  // O aluno pode estar agora na página de troca do cartão, pagando esta parcela.
  const linkId = contrato.recorrencia.linkId;
  if (linkId && linkId !== cartaoId && ID_CARTAO_RE.test(linkId)) {
    const aberto = await lerDoc(cartaoRef(tenantId, linkId));
    if (aberto?.status === CARTAO_STATUS.ABERTO && aberto.sessaoId) {
      const r = await expirarSessaoNaStripe(aberto.sessaoId, opts);
      if (!r.ok) {
        const lida = await lerSessaoDoCartao(aberto.sessaoId, opts);
        if (!lida.ok && lida.status !== 404) return 'esperando';
        if (lida.ok && lida.dados?.status !== 'expired') return processarSessaoDoCartao({ tenantId, sessaoId: aberto.sessaoId, agora, opts });
      }
    }
  }
  if (titulo.pagamentoLink?.status === 'ativo') {
    const feitos = await cancelarLinksDasParcelas({ tenantId, tituloIds: [titulo.id], motivo: 'equipe', quem: { name: 'Sistema' }, agora, opts });
    if (!feitos.includes(titulo.id)) return 'link_preso';
  }
  return null;
}

// O pedido à Stripe, sem o aluno na tela. Devolve { pi }, { recusa } (o código
// do banco) ou { esperando } quando não dá para saber.
async function pedirNoCartao({ contrato, titulo, cartao, metadata, idempotencia, opts }) {
  const r = await cobrarNaStripe({
    amount: titulo.valorCentavos, currency: 'brl', customer: cartao.clienteId, payment_method: cartao.metodoId, allowed_payment_method_types: ['card'],
    off_session: true, confirm: true, description: `${contrato.planName || 'Plano'}, parcela ${titulo.rotulo}`.slice(0, 200),
    metadata: { tituloId: titulo.id, cartaoId: cartao.id, ...metadata }, expand: ['latest_charge.balance_transaction'],
  }, { ...opts, idempotencia });
  if (r.ok) return { pi: r.dados };
  if (pedidoErrado(r)) {
    // O erro é do nosso pedido, não do cartão: o aluno não pode levar a culpa.
    console.error('pay-rec pedido recusado', r.status, motivoDaStripe(r.dados));
    return { esperando: true };
  }
  if (r.status !== 402 && r.status !== 400 && r.status !== 404) return { esperando: true };
  const e = r.dados?.error || {};
  // Só o código: a frase da Stripe não vai ao log com dado do aluno.
  console.warn('pay-rec recusada', r.status, e.code || '-', e.decline_code || '-');
  return { recusa: r.status === 402 ? e.decline_code || e.code || 'recusado' : 'cartao_fora' };
}

// Cobra a parcela vencida do contrato no cartão guardado. Devolve 'pago',
// 'conferir', 'recusado', 'esperando' (a Stripe não respondeu; a próxima rodada
// confere) ou por que nada foi cobrado.
export async function cobrarContrato({ tenantId, contratoId, forcar = false, agora = new Date(), opts }) {
  const cfg = configDaStripe(opts?.env);
  if (!cfg) return 'sem_chave';
  const hoje = hojeEmBrasilia(agora);
  const contrato = await lerContrato(tenantId, contratoId);
  if (!contrato) return 'sumiu';
  const titulo = parcelaDaVez(contratoId, await parcelasDoContrato(tenantId, contratoId), hoje);
  if (!titulo) return 'sem_vencida';
  if (!cobraHoje({ contrato, titulo, hoje, forcar })) return 'nada';
  const cartao = ID_CARTAO_RE.test(contrato.recorrencia.cartaoId) ? await lerDoc(cartaoRef(tenantId, contrato.recorrencia.cartaoId)) : null;
  if (!cartao?.metodoId || !cartao.clienteId) return 'sem_cartao';
  if (cartao.ambiente !== cfg.ambiente) return 'outro_ambiente';
  if (titulo.cartaoManual?.processando) return (await cobrarParcela({ tenantId, contratoId, tituloId: titulo.id, agora, opts })).resultado;
  const preso = await fecharOutrosCaminhos({ tenantId, contrato, cartaoId: cartao.id, titulo, agora, opts });
  if (preso) return preso;

  // Reserva: a tentativa fica marcada antes do pedido.
  const reserva = await adminDb.runTransaction(async (tx) => {
    const [cSnap, tSnap] = await tx.getAll(col(tenantId, COLECOES.contratos).doc(contratoId), col(tenantId, COLECOES.titulos).doc(titulo.id));
    const c = cSnap.data();
    const t = tSnap.data();
    if (!c || t?.status !== STATUS_TITULO.ABERTO || t.valorCentavos !== titulo.valorCentavos || t.vencimento > hoje || t.cartaoManual?.processando) return RESERVA_NAO;
    if (c.recorrencia?.cartaoId !== contrato.recorrencia.cartaoId || !cobraHoje({ contrato: c, titulo, hoje, forcar })) return RESERVA_NAO;
    const n = numeroDaTentativa(c.recorrencia, titulo.id);
    const repetida = c.recorrencia.tentativa?.processando === true && c.recorrencia.tentativa.tituloId === titulo.id;
    tx.update(col(tenantId, COLECOES.contratos).doc(contratoId), {
      recorrencia: { ...c.recorrencia, tentativa: { tituloId: titulo.id, n, em: hoje, processando: true, proximaEm: null, motivo: c.recorrencia.tentativa?.motivo || null } },
    });
    return { n, repetida };
  });
  if (reserva.nada) return 'mudou';
  const { n, repetida } = reserva;

  // Ficou sem resposta antes: a Stripe diz se já cobrou.
  let pi = null;
  if (repetida) {
    const lista = await pagamentosDoCliente(cartao.clienteId, opts);
    if (!lista.ok) return 'esperando';
    pi = (lista.dados?.data || []).find((p) => p.metadata?.tituloId === titulo.id && p.metadata?.cartaoId === cartao.id && Number(p.metadata?.tentativa) === n) || null;
  }
  let recusa = null;
  if (!pi) {
    const r = await pedirNoCartao({ contrato, titulo, cartao, metadata: { tentativa: n }, idempotencia: `rec-${titulo.id}-${cartao.id}-${n}`, opts });
    if (r.esperando) return 'esperando';
    ({ pi = null, recusa = null } = r);
  }
  if (pi && pi.status === 'processing') return 'esperando';
  const pago = pi ? recebimentoDoCartao(pi) : null;
  if (pago) {
    const r = await darBaixaPeloLink({
      tenantId, tituloId: titulo.id, pago, agora,
      linkProprio: (t) => linkDoCartao({ id: pi.id, valorCentavos: t.valorCentavos, ambiente: cfg.ambiente, agoraIso: agora.toISOString() }),
    });
    if (r !== 'pago') await soltarTentativa({ tenantId, contratoId, tituloId: titulo.id, hoje });
    return r;
  }
  const motivo = motivoDaRecusa(recusa || pi?.last_payment_error?.decline_code || pi?.last_payment_error?.code);
  const marcada = await adminDb.runTransaction(async (tx) => {
    const cRef = col(tenantId, COLECOES.contratos).doc(contratoId);
    const [cSnap, lSnap] = await tx.getAll(cRef, col(tenantId, COLECOES.leads).doc(contrato.leadId || '_'));
    const rec = cSnap.data()?.recorrencia;
    if (rec?.tentativa?.tituloId !== titulo.id || rec.tentativa.n !== n || !rec.tentativa.processando) return null;
    const novo = depoisDaRecusa({ rec, tituloId: titulo.id, n, hoje, motivo });
    tx.update(cRef, { recorrencia: novo });
    // A marca na parcela: a tela mostra a recusa e, quando alguém recebe à mão, pede para soltar o contrato.
    tx.update(col(tenantId, COLECOES.titulos).doc(titulo.id), { cartaoRecusado: { em: hoje, n, motivo } });
    if (lSnap.exists) tx.set(col(tenantId, COLECOES.interacoes).doc(), linhaDoSistema(lSnap, textoDaRecusa({ titulo, rec: novo })));
    return lSnap.exists ? { leadSnap: lSnap, rec: novo } : null;
  });
  if (marcada) await avisarRecusa({ tenantId, contrato, titulo, ...marcada, agora, opts });
  return 'recusado';
}

// Cobra na hora a parcela que a equipe escolheu no Receber, vencida ou não. É
// à parte da cobrança do mês: a reserva fica na parcela, e a recusa não conta
// nas 3 tentativas, não bloqueia nem avisa o aluno, que está no balcão.
// Devolve { resultado, motivo, comprovante }, com os resultados do cobrarContrato.
export async function cobrarParcela({ tenantId, contratoId, tituloId, quem = null, agora = new Date(), opts }) {
  const cfg = configDaStripe(opts?.env);
  if (!cfg) return { resultado: 'sem_chave' };
  const hoje = hojeEmBrasilia(agora);
  const contrato = await lerContrato(tenantId, contratoId);
  if (!contrato) return { resultado: 'sumiu' };
  const tRef = col(tenantId, COLECOES.titulos).doc(tituloId);
  const titulo = await lerDoc(tRef);
  if (titulo?.contratoId !== contratoId || titulo.status !== STATUS_TITULO.ABERTO || !(titulo.valorCentavos > 0)) return { resultado: 'mudou' };

  // Um pedido de antes ficou sem resposta: a Stripe diz se já cobrou.
  let pi = null;
  let manual = titulo.cartaoManual?.processando ? titulo.cartaoManual : null;
  if (manual) {
    const usado = ID_CARTAO_RE.test(manual.cartaoId || '') ? await lerDoc(cartaoRef(tenantId, manual.cartaoId)) : null;
    const lista = await pagamentosDoCliente(usado?.clienteId, opts);
    if (!lista.ok) return { resultado: 'esperando' };
    pi = (lista.dados?.data || []).find((p) => p.metadata?.tituloId === tituloId && p.metadata?.manual === manual.id) || null;
  }
  let recusa = null;
  if (!pi) {
    if (!cobraHoje({ contrato, titulo, hoje, forcar: true })) return { resultado: contrato.recorrencia?.cartaoId ? 'nada' : 'sem_cartao' };
    const cartao = ID_CARTAO_RE.test(contrato.recorrencia.cartaoId) ? await lerDoc(cartaoRef(tenantId, contrato.recorrencia.cartaoId)) : null;
    if (!cartao?.metodoId || !cartao.clienteId) return { resultado: 'sem_cartao' };
    if (cartao.ambiente !== cfg.ambiente) return { resultado: 'outro_ambiente' };
    const preso = await fecharOutrosCaminhos({ tenantId, contrato, cartaoId: cartao.id, titulo, agora, opts });
    if (preso) return { resultado: preso === 'link_preso' ? preso : ['esperando', 'aberta', 'stripe_fora'].includes(preso) ? 'esperando' : 'mudou' };

    manual = await adminDb.runTransaction(async (tx) => {
      const [cSnap, tSnap] = await tx.getAll(col(tenantId, COLECOES.contratos).doc(contratoId), tRef);
      const c = cSnap.data();
      const t = tSnap.data();
      if (t?.status !== STATUS_TITULO.ABERTO || t.valorCentavos !== titulo.valorCentavos) return null;
      if (c?.recorrencia?.cartaoId !== cartao.id || !cobraHoje({ contrato: c, titulo: t, hoje, forcar: true })) return null;
      // A cobrança do mês está no meio desta mesma parcela.
      if (c.recorrencia.tentativa?.processando && c.recorrencia.tentativa.tituloId === tituloId) return { esperando: true };
      const repete = t.cartaoManual?.processando && t.cartaoManual.cartaoId === cartao.id;
      const novo = repete ? t.cartaoManual : { id: crypto.randomBytes(8).toString('hex'), cartaoId: cartao.id, em: agora.toISOString(), processando: true, porNome: quem?.name || null };
      tx.update(tRef, { cartaoManual: novo });
      return novo;
    });
    if (!manual) return { resultado: 'mudou' };
    if (manual.esperando) return { resultado: 'esperando' };
    const r = await pedirNoCartao({ contrato, titulo, cartao, metadata: { manual: manual.id }, idempotencia: `mao-${tituloId}-${manual.id}`, opts });
    if (r.esperando) return { resultado: 'esperando' };
    ({ pi = null, recusa = null } = r);
  }
  if (pi?.status === 'processing') return { resultado: 'esperando' };
  const pago = pi ? recebimentoDoCartao(pi) : null;
  if (pago) {
    const r = await darBaixaPeloLink({
      tenantId, tituloId, pago, agora,
      linkProprio: (t) => linkDoCartao({ id: pi.id, valorCentavos: t.valorCentavos, ambiente: cfg.ambiente, agoraIso: agora.toISOString() }),
    });
    if (r !== 'pago' && r !== 'ja') return { resultado: r };
    return { resultado: 'pago', comprovante: await comprovanteDaParcela(tenantId, tituloId) };
  }
  const motivo = motivoDaRecusa(recusa || pi?.last_payment_error?.decline_code || pi?.last_payment_error?.code);
  await adminDb.runTransaction(async (tx) => {
    const [tSnap, lSnap] = await tx.getAll(tRef, col(tenantId, COLECOES.leads).doc(contrato.leadId || '_'));
    const m = tSnap.data()?.cartaoManual;
    if (m?.id !== manual.id || !m.processando) return;
    tx.update(tRef, { cartaoManual: { ...m, processando: false, motivo } });
    if (lSnap.exists) tx.set(col(tenantId, COLECOES.interacoes).doc(), linhaDoSistema(lSnap, textoDaRecusaNaMao({ titulo, motivo, porNome: m.porNome })));
  });
  return { resultado: 'recusado', motivo };
}

// O comprovante que a baixa acabou de criar, para a janela oferecer Enviar e Imprimir.
async function comprovanteDaParcela(tenantId, tituloId) {
  const snap = await col(tenantId, COLECOES.comprovantes).where('tituloIds', 'array-contains', tituloId).get();
  const d = snap.docs.find((x) => x.data().status === 'valido');
  if (!d) return null;
  const dados = { id: d.id, ...d.data() };
  delete dados.criadoEm;
  return dados;
}

// O aluno fica sabendo na hora, com o link para trocar o cartão ou pagar por Pix.
async function avisarRecusa({ tenantId, contrato, titulo, leadSnap, rec, agora, opts }) {
  try {
    const tSnap = await tenantRef(tenantId).get();
    const tenant = tSnap.exists ? tSnap.data() : null;
    const novo = await criarLinkDoCartao({ tenantId, tenant, contratoId: contrato.id, quem: { id: null, name: 'Sistema' }, agora, opts });
    if (!novo.link) return;
    const aviso = avisosDoAluno.recusa({
      nome: primeiroNome(leadSnap.data().name), plano: nomeNoAviso(contrato.planName), valorCentavos: titulo.valorCentavos,
      cartao: rec.cartao, proximaEm: rec.tentativa?.proximaEm || null, url: novo.link.url,
    });
    await avisarAluno({ tenantId, tenant, leadSnap, aviso, oQue: 'a cobrança recusada', agora, opts });
  } catch (err) {
    await captureError(err);
  }
}

// A linha do tempo no nome "Sistema", no balde do Financeiro. Não é contato.
export function linhaDoSistema(leadSnap, text) {
  const lead = leadSnap.data();
  return {
    leadId: leadSnap.id, consultantName: 'Sistema', leadConsultantId: lead.consultantId || null, leadConsultantAuthUid: lead.consultantAuthUid || null,
    actorId: null, actorAuthUid: null, type: 'financeiro', text, via: 'stripe', createdAt: TS(),
  };
}

// A parcela que segurava a cobrança saiu do caminho por fora (balcão, link,
// cancelamento): o contrato volta a cobrar as próximas.
export function soltarTentativa({ tenantId, contratoId, tituloId, hoje = null }) {
  return adminDb.runTransaction(async (tx) => {
    const ref = col(tenantId, COLECOES.contratos).doc(contratoId);
    const [cSnap, tSnap] = await tx.getAll(ref, col(tenantId, COLECOES.titulos).doc(tituloId));
    const rec = cSnap.data()?.recorrencia;
    if (rec?.tentativa?.tituloId !== tituloId || tSnap.data()?.status === STATUS_TITULO.ABERTO) return false;
    tx.update(ref, { recorrencia: depoisDeResolver(rec, hoje) });
    return true;
  });
}

// A equipe recebeu, cancelou ou renegociou à mão uma parcela recusada: o
// contrato sai de Clientes bloqueados na hora, sem esperar a tarefa da manhã.
export async function soltarParcelasResolvidas({ tenantId, tituloIds, donoAuthUid = null }) {
  for (const id of tituloIds) {
    const t = await lerDoc(col(tenantId, COLECOES.titulos).doc(id));
    if (!t?.contratoId || !t.cartaoRecusado || t.status === STATUS_TITULO.ABERTO) continue;
    if (donoAuthUid && t.donoAuthUid !== donoAuthUid) continue;
    await soltarTentativa({ tenantId, contratoId: t.contratoId, tituloId: id });
  }
}

// Uma academia na tarefa da manhã: solta quem já resolveu e cobra o que venceu.
export async function cobrancasDaAcademia({ tenantId, agora = new Date(), ate = Infinity, aoFalhar = async () => {}, opts }) {
  const hoje = hojeEmBrasilia(agora);
  const conta = { cobrados: 0, recusados: 0, esperando: 0, soltos: 0 };
  const parados = await col(tenantId, COLECOES.contratos).where('recorrencia.status', 'in', [REC_STATUS.RECUSADA, REC_STATUS.BLOQUEADA]).get();
  for (const d of parados.docs) {
    const tituloId = d.data().recorrencia?.tentativa?.tituloId;
    if (tituloId && await soltarTentativa({ tenantId, contratoId: d.id, tituloId })) conta.soltos += 1;
  }
  const vencidas = await col(tenantId, COLECOES.titulos).where('status', '==', STATUS_TITULO.ABERTO).where('vencimento', '<=', hoje).get();
  const ids = [...new Set(vencidas.docs.map((d) => d.data().contratoId).filter(Boolean))];
  for (let i = 0; i < ids.length; i += 100) {
    const snaps = await adminDb.getAll(...ids.slice(i, i + 100).map((id) => col(tenantId, COLECOES.contratos).doc(id)));
    for (const s of snaps) {
      const c = s.exists ? s.data() : null;
      if (!c?.recorrencia?.cartaoId || ![REC_STATUS.ATIVA, REC_STATUS.RECUSADA].includes(c.recorrencia.status)) continue;
      if (Date.now() > ate) return { ...conta, faltou: true };
      try {
        const r = await cobrarContrato({ tenantId, contratoId: s.id, agora, opts });
        if (r === 'pago') conta.cobrados += 1;
        else if (r === 'recusado') conta.recusados += 1;
        else if (r === 'esperando' || r === 'link_preso') conta.esperando += 1;
      } catch (err) {
        conta.falharam = (conta.falharam || 0) + 1;
        await aoFalhar(err);
      }
    }
  }
  return conta;
}

// GET /api/zap?acao=pay-diario, chamado pelo cron da Vercel. Rodar de novo no
// mesmo dia não cobra ninguém duas vezes: por isso roda em três horas seguidas,
// e a segunda pega o que a primeira deixou (tempo da função ou Stripe fora).
export const PAY_DIARIO_MS = 20000;
export async function handlePayDiario(req, res, { agora = new Date(), opts, env = process.env } = {}) {
  const segredo = String(env.CRON_SECRET || '');
  if (!segredo) return res.status(503).json({ error: 'sem_segredo' });
  const a = crypto.createHash('sha256').update(String(req.headers?.authorization || '')).digest();
  const b = crypto.createHash('sha256').update(`Bearer ${segredo}`).digest();
  if (!crypto.timingSafeEqual(a, b)) return res.status(401).json({ error: 'nao_autorizado' });
  const ate = Date.now() + PAY_DIARIO_MS;
  const academias = [];
  for (const tenantId of PAY_ACADEMIAS) {
    const snap = await tenantRef(tenantId).get();
    const tenant = snap.exists ? snap.data() : null;
    if (!academiaDoPay(tenantId, tenant) || tenant.integrations?.pay?.ligado !== true) continue;
    try {
      const aoFalhar = (err) => captureError(err, req);
      const cobrancas = await cobrancasDaAcademia({ tenantId, agora, ate, aoFalhar, opts });
      const planos = await fimDosPlanosDaAcademia({ tenantId, tenant, agora, ate, aoFalhar, opts });
      const falharam = (cobrancas.falharam || 0) + (planos.falharam || 0);
      academias.push({ tenantId, ...cobrancas, ...planos, ...(falharam ? { falharam } : {}), ...(cobrancas.faltou ? { faltou: true } : {}) });
    } catch (err) {
      await captureError(err, req);
      academias.push({ tenantId, falhou: true });
    }
  }
  return res.status(200).json({ ok: true, academias });
}

// --- As ações da equipe ----------------------------------------------------------------

// Função porque este arquivo e o _pay.js se importam: o PAY_MSG só existe
// depois de os dois carregarem.
const recusaDoCobrar = (r) => ({
  sem_chave: refusal(503, 'sem_chave', PAY_MSG.semChave),
  sumiu: refusal(404, 'nao_achado', REC_MSG.semContrato),
  sem_vencida: refusal(409, 'sem_vencida', REC_MSG.semVencida),
  sem_cartao: refusal(409, 'sem_cartao', REC_MSG.semCartao),
  nada: refusal(409, 'encerrado', REC_MSG.encerrado),
  outro_ambiente: refusal(409, 'outro_ambiente', REC_MSG.outroAmbiente),
  link_preso: refusal(502, 'link_preso', REC_MSG.linkPreso),
  mudou: refusal(409, 'mudou', PAY_MSG.mudou),
}[r] || null);

export async function handleRecorrencia(req, res, { opts, agora = new Date() } = {}) {
  const { action, contratoId } = req.body || {};
  const permissao = action === 'pay-rec-renova' || action === 'pay-rec-sair' ? ACTIONS.CONTRATO_CANCELAR : ACTIONS.FIN_RECEBER;
  const aberto = await abrirPelaEquipe(req, permissao);
  if (aberto.refusal) return responder(res, aberto.refusal);
  if (!ID_RE.test(String(contratoId || ''))) return responder(res, refusal(400, 'dados_invalidos', PAY_MSG.invalido));
  const { tenantId, tenant, quem, uid } = aberto;
  const donoAuthUid = alcanceDe(quem, 'financeiro') === 'meu' ? uid : null;
  try {
    if (action === 'pay-cartao-link') {
      const r = await criarLinkDoCartao({ tenantId, tenant, contratoId, quem: { id: quem.id, name: quem.name }, donoAuthUid, origem: req.headers?.origin, agora, opts });
      return r.recusa ? responder(res, r.recusa) : res.status(200).json({ link: r.link });
    }
    const contrato = await lerContrato(tenantId, contratoId);
    if (!contrato || !ehContratoRecorrente(contrato)) return responder(res, refusal(404, 'nao_achado', REC_MSG.semContrato));
    if (donoAuthUid) {
      const lead = await lerDoc(col(tenantId, COLECOES.leads).doc(contrato.leadId || '_'));
      if (lead?.consultantAuthUid !== donoAuthUid) return responder(res, refusal(403, 'outro_dono', PAY_MSG.outroDono));
    }
    if (action === 'pay-rec-cobrar') {
      // Com a parcela, é o Receber: cobra a escolhida. Sem ela, a vencida mais antiga.
      const { tituloId } = req.body;
      if (tituloId != null && !ID_RE.test(String(tituloId))) return responder(res, refusal(400, 'dados_invalidos', PAY_MSG.invalido));
      const r = tituloId != null
        ? await cobrarParcela({ tenantId, contratoId, tituloId: String(tituloId), quem: { name: quem.name }, agora, opts })
        : { resultado: await cobrarContrato({ tenantId, contratoId, forcar: true, agora, opts }) };
      const recusa = recusaDoCobrar(r.resultado);
      return recusa ? responder(res, recusa) : res.status(200).json(r);
    }
    const autor = { id: quem.id, name: quem.name, authUid: uid };
    let r = null;
    if (action === 'pay-rec-renova' && typeof req.body.renova === 'boolean') {
      r = await mudarRenovacao({ tenantId, contratoId, renova: req.body.renova, quem: autor, agora });
    } else if (action === 'pay-rec-sair' && typeof req.body.sair === 'boolean') {
      const motivo = String(req.body.motivo || '');
      const frase = String(req.body.frase || '').trim().slice(0, 300);
      const ate = req.body.ate == null ? undefined : String(req.body.ate);
      if (!req.body.sair || (motivoServe('contrato', motivo) && !faltaFrase(motivo, frase))) r = await mudarSaida({ tenantId, tenant, contratoId, sair: req.body.sair, ate, motivo: motivoTexto(motivo), frase, quem: autor, agora, opts });
    }
    if (!r) return responder(res, refusal(400, 'dados_invalidos', PAY_MSG.invalido));
    return r.problema ? responder(res, refusal(409, 'recusado', r.problema)) : res.status(200).json({ recorrencia: r.rec });
  } catch (err) {
    await captureError(err, req);
    return responder(res, refusal(500, 'falhou', PAY_MSG.stripeFora));
  }
}

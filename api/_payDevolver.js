// A devolução do pagamento ao aluno pela Gestão (escolha 3 do desenho aprovado
// pelo Johnny em 25/12/2026: só o gestor, com motivo, e a parcela volta para
// em aberto). A ação vem pelo handlePay:
// - pay-devolver { cobrancaId, motivo }
//
// A ordem importa: tudo o que pode recusar é conferido antes de o dinheiro
// sair. Depois da devolução, a parcela reabre numa transação que espelha o
// desfazerRecebimento (src/lib/financeiro/titulosWrites.js): mudou um, mude o
// outro. Se o banco falhar depois de o dinheiro sair, pedir de novo só
// termina o que faltou, porque a cobrança já volta devolvida da Stripe.
//
// O pedido vai sem Idempotency-Key de propósito: é sempre o valor inteiro, e a
// Stripe recusa a segunda devolução da mesma cobrança. Com a chave, a recusa
// por falta de saldo seria repetida por 24 horas mesmo depois de o saldo cair.
import { admin, adminDb } from './_firebaseAdmin.js';
import { refusal } from './_zapLead.js';
import { responder } from './_catracaBase.js';
import { captureError } from './_sentry.js';
import { chamarStripe, configDaStripe, devolverNaStripe, motivoDaStripe } from './_stripePay.js';
import { COLECOES, GATEWAY, PAY_MSG, abrirPelaEquipe, col, lerDoc } from './_pay.js';
import { ACTIONS, isGestor } from '../src/lib/acesso.js';
import { ehFit } from '../src/lib/financeiro/fit.js';
import { hojeEmBrasilia, textoDoEstorno, totalRecebidoCentavos } from '../src/lib/financeiro/titulos.js';
import { LINK_STATUS } from '../src/lib/pay/link.js';
import { pagamentoDaCobranca } from '../src/lib/pay/conta.js';
import { centavosTexto, dataTexto, mudanca, registroDaParcela } from '../src/lib/registro.js';

export const ACOES_DA_DEVOLUCAO = Object.freeze(['pay-devolver']);
export const MOTIVO_DA_DEVOLUCAO_MAX = 200;
export const DEVOLVER_MSG = Object.freeze({
  soGestor: 'Só o gestor devolve um pagamento.',
  motivo: 'Escreva o motivo da devolução.',
  naoAchada: 'Não achamos esse pagamento na Stripe. Atualize a tela e tente de novo.',
  naoPago: 'Esse pagamento não foi concluído, então não há o que devolver.',
  contestado: 'O aluno contestou esse pagamento no banco. Quem decide a devolução agora é o banco, pela Stripe.',
  outroProduto: 'Esse pagamento não é de uma parcela da academia. A devolução dele é pelo painel da Stripe.',
  parcial: 'Uma parte desse pagamento já foi devolvida pelo painel da Stripe. Termine a devolução por lá.',
  jaDevolvido: 'Esse pagamento já foi devolvido.',
  restante: 'Desfaça antes o recebimento do restante desta parcela.',
  semSaldo: 'A Stripe não tem saldo livre para devolver agora. Espere o próximo valor ser liberado e tente de novo.',
  prazo: 'O prazo para devolver esse pagamento já passou na Stripe.',
  recusou: 'A Stripe não aceitou a devolução. Nada mudou na parcela.',
  semResposta: 'A Stripe não respondeu, e não dá para saber se a devolução saiu. Espere um minuto e peça de novo: o aluno não recebe duas vezes.',
  semAcesso: 'A chave da Stripe não deixa devolver. Dê a ela a permissão de escrever em reembolsos (Refunds), no painel da Stripe.',
  faltouGravar: 'O dinheiro foi devolvido, mas a parcela não foi atualizada. Peça de novo para terminar: o aluno não recebe duas vezes.',
});

const ID_COBRANCA_RE = /^(ch|py)_[A-Za-z0-9]{6,64}$/;
const ID_TITULO_RE = /^[A-Za-z0-9_-]{1,128}$/;
const TS = () => admin.firestore.FieldValue.serverTimestamp();
// Lido na hora: este arquivo e o _pay.js se importam, e aqui o GATEWAY ainda não existe na carga.
const via = () => GATEWAY.id;
const recusar = (status, codigo, msg) => { throw Object.assign(new Error(codigo), { recusa: refusal(status, codigo, msg) }); };

const lerCobranca = (id, opts) => chamarStripe('GET', `/charges/${id}?expand[]=customer`, null, opts);
const inteira = (ch) => ch.amount_captured > 0 && ch.amount_refunded >= ch.amount_captured;

function conferirResposta(r) {
  if (r.ok) return r.dados;
  if (r.status === 404) recusar(404, 'nao_achada', DEVOLVER_MSG.naoAchada);
  if (r.status === 401) recusar(502, 'chave_recusada', PAY_MSG.chaveRecusada);
  if (r.status === 403) recusar(502, 'sem_acesso', DEVOLVER_MSG.semAcesso);
  return recusar(502, 'stripe_fora', PAY_MSG.stripeFora);
}

// O pagamento que deixou a parcela paga é este? O cartão guardado grava o
// pagamento (pi_); o link grava a sessão (cs_), que a Stripe diz de qual
// pagamento é.
async function ehOPagamentoDaParcela(titulo, ch, opts) {
  const pedidoId = titulo?.pagamentoLink?.pedido?.id;
  const pi = typeof ch.payment_intent === 'string' ? ch.payment_intent : ch.payment_intent?.id;
  if (!pedidoId || !pi) return false;
  if (!String(pedidoId).startsWith('cs_')) return pedidoId === pi;
  const r = conferirResposta(await chamarStripe('GET', `/checkout/sessions?payment_intent=${pi}&limit=10`, null, opts));
  return (r?.data || []).some((s) => s.id === pedidoId);
}

// "A conferir" é um pagamento a mais: a parcela continua paga pelo outro.
const pagaPeloPay = (t) => t?.status === 'pago' && t.recebimento?.porId === via() && t.pagamentoLink?.status === LINK_STATUS.PAGO;

// A devolução na Stripe. Só volta quando a cobrança está devolvida inteira.
async function devolver(ch, tituloId, opts) {
  const r = await devolverNaStripe({ charge: ch.id, reason: 'requested_by_customer', metadata: { tituloId, via: 'gestao' } }, opts);
  if (r.ok && !['failed', 'canceled'].includes(r.dados?.status)) return;
  const codigo = String(r.dados?.error?.code || '');
  if (codigo === 'charge_already_refunded') return;
  if (r.status === 0 || r.status >= 500 || r.status === 409) {
    // Sem resposta: a cobrança diz se a devolução saiu.
    const de = await lerCobranca(ch.id, opts);
    if (de.ok && inteira(de.dados)) return;
    recusar(502, 'sem_resposta', DEVOLVER_MSG.semResposta);
  }
  console.error('pay-devolver recusado', r.status, r.ok ? `refund ${r.dados?.status}` : motivoDaStripe(r.dados));
  if (r.status === 401) recusar(502, 'chave_recusada', PAY_MSG.chaveRecusada);
  if (r.status === 403) recusar(502, 'sem_acesso', DEVOLVER_MSG.semAcesso);
  if (codigo === 'charge_disputed') recusar(409, 'contestado', DEVOLVER_MSG.contestado);
  if (/insufficient/.test(`${codigo} ${r.dados?.failure_reason || ''}`)) recusar(409, 'sem_saldo', DEVOLVER_MSG.semSaldo);
  if (/expired/.test(`${codigo} ${r.dados?.failure_reason || ''}`)) recusar(409, 'prazo', DEVOLVER_MSG.prazo);
  recusar(409, 'recusou', DEVOLVER_MSG.recusou);
}

// Grava o que aconteceu. Com `daParcela`, a parcela que este pagamento deixou
// paga volta a aberto, como no Desfazer recebimento. Sem isso (pago duas vezes,
// parcela cancelada), a parcela fica como está e só o link sai de "A conferir".
// Devolve true quando reabriu.
export async function gravarDevolucao({ tenantId, tituloId, quem, uid, cobranca, motivo, daParcela, agora }) {
  const ref = col(tenantId, COLECOES.titulos).doc(tituloId);
  const comprovantes = col(tenantId, COLECOES.comprovantes);
  const comps = await comprovantes.where('tituloIds', 'array-contains', tituloId).get();
  const agoraIso = agora.toISOString();
  return adminDb.runTransaction(async (tx) => {
    const lido = await tx.get(ref);
    const t = lido.exists ? { id: lido.id, ...lido.data() } : null;
    if (!t) return false;
    const leadLido = await tx.get(col(tenantId, COLECOES.leads).doc(t.leadId));
    const lead = leadLido.exists ? { id: leadLido.id, ...leadLido.data() } : { id: t.leadId };
    const compsLidos = [];
    for (const d of comps.docs) compsLidos.push(await tx.get(comprovantes.doc(d.id)));

    // Outro pedido já terminou esta devolução.
    if (daParcela && t.pagamentoLink?.devolvido?.cobrancaId === cobranca.id) return t.status === 'aberto';
    const reabrir = daParcela && pagaPeloPay(t);
    const quemFez = { porId: quem.id, porNome: quem.name || 'Equipe' };
    const patch = {};
    if (daParcela) {
      patch.pagamentoLink = {
        ...t.pagamentoLink, status: LINK_STATUS.DEVOLVIDO, conferir: null,
        devolvido: { cobrancaId: cobranca.id, valorCentavos: cobranca.amount_captured, dia: hojeEmBrasilia(agora), em: agoraIso, ...quemFez },
      };
    }
    if (reabrir) {
      const mes = hojeEmBrasilia(agora).slice(0, 7);
      const meses = t.estornadoMeses || [];
      patch.status = 'aberto';
      patch.recebimento = admin.firestore.FieldValue.delete();
      patch.estornadoMeses = meses.includes(mes) ? meses : [...meses, mes];
      patch.estornos = [...(t.estornos || []), { motivo, ...quemFez, em: agoraIso, recebimento: t.recebimento }];
      // O recebimento da Stripe é sempre de uma parcela só, e o comprovante também.
      for (const c of compsLidos) {
        if (c.exists && c.data().status === 'valido') tx.update(comprovantes.doc(c.id), { status: 'cancelado', cancelamento: { motivo, ...quemFez, em: agoraIso } });
      }
    }
    if (Object.keys(patch).length) tx.update(ref, patch);

    const rotulo = t.contratoId ? t.rotulo : t.descricao || t.rotulo;
    const valor = centavosTexto(cobranca.amount_captured);
    const text = reabrir
      ? `${textoDoEstorno({ rotulo, valorCentavos: totalRecebidoCentavos(t.recebimento), motivo })} O valor foi devolvido ao aluno pela Stripe.`
      : `Pagamento devolvido ao aluno pela Stripe: ${rotulo}, ${valor}. Motivo: ${motivo.replace(/\.+$/, '')}.`;
    tx.set(col(tenantId, COLECOES.interacoes).doc(), {
      leadId: t.leadId, consultantName: quemFez.porNome,
      leadConsultantId: lead.consultantId ?? null, leadConsultantAuthUid: lead.consultantAuthUid ?? null,
      actorId: quem.id, actorAuthUid: uid, text, type: 'financeiro', tituloId, via: via(), createdAt: TS(),
    });
    const linha = registroDaParcela({
      tipo: reabrir ? 'recebimento_desfeito' : 'pagamento_devolvido',
      lead, appUser: { id: quem.id, name: quemFez.porNome, authUid: uid }, titulo: t,
      mudancas: reabrir ? [mudanca('Situação', 'Paga', 'Em aberto')] : [],
      linhas: [
        { rotulo: 'Devolvido pela Stripe', valor },
        ...(reabrir ? [{ rotulo: 'Pago em', valor: dataTexto(t.recebimento.data) }] : []),
      ],
      motivo, tituloIds: [tituloId],
    });
    if (linha) tx.set(col(tenantId, COLECOES.registro).doc(), { ...linha, tenantId, em: TS() });
    return reabrir;
  });
}

async function payDevolver({ tenantId, quem, uid }, body, { opts, agora }) {
  const cobrancaId = String(body.cobrancaId || '');
  if (!ID_COBRANCA_RE.test(cobrancaId)) recusar(400, 'dados_invalidos', PAY_MSG.invalido);
  const motivo = String(typeof body.motivo === 'string' ? body.motivo : '').trim().slice(0, MOTIVO_DA_DEVOLUCAO_MAX);
  if (!motivo) recusar(400, 'sem_motivo', DEVOLVER_MSG.motivo);

  const ch = conferirResposta(await lerCobranca(cobrancaId, opts));
  const produto = pagamentoDaCobranca(ch)?.via;
  if (produto === 'fit' || produto === 'coach') recusar(409, 'outro_produto', DEVOLVER_MSG.outroProduto);
  if (ch.status !== 'succeeded' || !(ch.amount_captured > 0)) recusar(409, 'nao_pago', DEVOLVER_MSG.naoPago);
  if (ch.disputed) recusar(409, 'contestado', DEVOLVER_MSG.contestado);
  const tituloId = String(ch.metadata?.tituloId || '');
  const titulo = ID_TITULO_RE.test(tituloId) ? await lerDoc(col(tenantId, COLECOES.titulos).doc(tituloId)) : null;
  // A parcela de outra academia não existe aqui, e a do Fit quem devolve é a Stripe.
  if (!titulo || ehFit(titulo)) recusar(409, 'outro_produto', DEVOLVER_MSG.outroProduto);

  const daParcela = await ehOPagamentoDaParcela(titulo, ch, opts);
  const jaSaiu = inteira(ch);
  if (jaSaiu && !(daParcela && (pagaPeloPay(titulo) || titulo.pagamentoLink.status === LINK_STATUS.CONFERIR))) recusar(409, 'ja_devolvido', DEVOLVER_MSG.jaDevolvido);
  if (!jaSaiu && ch.amount_refunded > 0) recusar(409, 'parcial', DEVOLVER_MSG.parcial);
  if (daParcela && titulo.recebimento?.restanteId) recusar(409, 'restante', DEVOLVER_MSG.restante);

  if (!jaSaiu) await devolver(ch, tituloId, opts);
  let reabriu;
  try {
    reabriu = await gravarDevolucao({ tenantId, tituloId, quem, uid, cobranca: ch, motivo, daParcela, agora });
  } catch (err) {
    await captureError(err);
    return recusar(500, 'faltou_gravar', DEVOLVER_MSG.faltouGravar);
  }
  return { status: 200, body: { devolvido: true, reabriu, tituloId, leadId: titulo.leadId, valorCentavos: ch.amount_captured } };
}

export async function handleDevolucao(req, res, { opts, agora = new Date() } = {}) {
  try {
    const aberto = await abrirPelaEquipe(req, ACTIONS.FIN_DESFAZER);
    if (aberto.refusal) return responder(res, aberto.refusal);
    if (!isGestor(aberto.quem)) return responder(res, refusal(403, 'so_gestor', DEVOLVER_MSG.soGestor));
    if (!configDaStripe(opts?.env)) return responder(res, refusal(503, 'sem_chave', PAY_MSG.semChave));
    return responder(res, await payDevolver(aberto, req.body || {}, { opts, agora }));
  } catch (err) {
    if (err?.recusa) return responder(res, err.recusa);
    console.error('pay-devolver falhou', err?.code || err?.name);
    await captureError(err, req);
    return res.status(500).json({ error: 'falhou', message: DEVOLVER_MSG.recusou });
  }
}

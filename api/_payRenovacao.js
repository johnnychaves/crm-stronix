// O fim do plano com recorrência (STRONIX Pay, 24/12/2026), na tarefa da manhã
// e nas ações da equipe. As contas moram em src/lib/pay/recorrencia.js.
//
// - Renovação automática: avisa o aluno antes (avisoDias do plano), com o preço
//   do plano naquele dia, que fica congelado no aviso; no último dia lança o
//   contrato novo com as parcelas e o mesmo cartão. Conta como renovação e não
//   gera comissão (decisão 5A do Johnny).
// - Aviso prévio de 30 dias (decisão 4): as cobranças seguem até o último dia,
//   e no dia seguinte o contrato é cancelado sem multa. O que venceu antes e
//   não foi pago continua devido.
// - O aluno não desliga a renovação pelo app (decisão 6B): só a equipe.
//
// Uma transação por contrato, que relê tudo e não faz nada quando já mudou. O
// contrato novo tem id fixo e nasce com create(): rodar de novo nunca renova
// duas vezes.
//
// O servidor roda em UTC e as contas de contracts.js usam o dia local, então as
// datas passam por aqui já na meia-noite de Brasília.
import { admin, adminDb } from './_firebaseAdmin.js';
import { COLECOES, cancelarLinksDasParcelas, col, lerDoc } from './_pay.js';
import { CARTOES, criarLinkDoCartao, lerContrato, parcelasDoContrato, soltarCartao } from './_payRecorrencia.js';
import { SISTEMA, linhaDoSistema, papelNoLead } from './_trancamentoDiario.js';
import { avisarAluno } from './_payAvisos.js';
import { instanteDeBrasilia } from './_horarioDeBrasilia.js';
import { regraDeAgenda } from '../src/lib/agenda/regra.js';
import { normalizeAdicionais } from '../src/lib/adicionais.js';
import { primeiroNome } from '../src/lib/contratoModelos/assinatura.js';
import { buildContractCancel, buildMatriculaWrites } from '../src/lib/contracts.js';
import { parcelasNoCartao, regraDeComissao, regraDeRecorrencia, regraDeTrancamento } from '../src/lib/contratosRegras.js';
import { STATUS_TITULO, gerarParcelas, hojeEmBrasilia, titulosDaVenda } from '../src/lib/financeiro/titulos.js';
import { withBucket } from '../src/lib/leadDerived.js';
import { mudanca, montarRegistro, registroDaVenda, registroDasParcelasDoContrato, registroDoContrato } from '../src/lib/registro.js';
import { DISCOUNT_MODES } from '../src/lib/renewal.js';
import {
  AVISO_PREVIO_DIAS, DIAS_DO_AVISO_DE_COBRANCA, REC_STATUS, abertasDoContrato, acabou, avisoDoContrato, avisosDoAluno, cartaoAVencer, diasAte, parcelasDepoisDaSaida,
  nomeNoAviso, passoDaRenovacao, precoDaRenovacao, renovaDoContrato, saidaNova, somarDias,
} from '../src/lib/pay/recorrencia.js';

export const PLANOS = 'stronix_planos';
const DIAS_DA_MARCA = 120; // a Meta começa a pedir a renovação bem antes disso
const NOME_DO_SISTEMA = Object.freeze({ ...SISTEMA, authUid: 'sistema' });
const TS = () => admin.firestore.FieldValue.serverTimestamp();
const meiaNoite = (dia) => instanteDeBrasilia(dia, '00:00');
const contratoRef = (tenantId, id) => col(tenantId, COLECOES.contratos).doc(id);
const leadRefDe = (tenantId, c) => col(tenantId, COLECOES.leads).doc(c.leadId || '_');
const diaDe = (v) => (v?.toDate ? hojeEmBrasilia(v.toDate()) : v instanceof Date ? hojeEmBrasilia(v) : null);
export const fimDoContrato = (c) => diaDe(c?.endsAt);
const comId = (s) => (s.exists ? { id: s.id, ...s.data() } : null);
const nomeDoPlano = (c) => nomeNoAviso(c.planName);

function linhaDoContrato(lead, text) {
  return {
    leadId: lead.id, consultantName: SISTEMA.name, leadConsultantId: lead.consultantId || null, leadConsultantAuthUid: lead.consultantAuthUid || null,
    actorId: null, actorAuthUid: null, text, type: 'status_change', via: 'sistema', createdAt: TS(),
  };
}
function gravarRegistro(tx, tenantId, linhas) {
  for (const l of linhas) if (l) tx.set(col(tenantId, COLECOES.registro).doc(), linhaDoSistema(l, tenantId, TS()));
}

// Muda só o mapa recorrencia, relido na transação. `mudar` devolve o mapa novo
// ou null para deixar como está.
function mudarRecorrencia(tenantId, contratoId, mudar) {
  return adminDb.runTransaction(async (tx) => {
    const ref = contratoRef(tenantId, contratoId);
    const c = comId(await tx.get(ref));
    const novo = c ? mudar(c) : null;
    if (novo) tx.update(ref, { recorrencia: novo });
    return novo;
  });
}

// --- O aviso da renovação ---------------------------------------------------------

async function precoDoPlano(tenantId, contrato, { mesmoForaDeVenda = false } = {}) {
  const [plano, geral] = await Promise.all([
    lerDoc(col(tenantId, PLANOS).doc(contrato.planId || '_')), lerDoc(col(tenantId, COLECOES.config).doc('general')),
  ]);
  const lido = plano && mesmoForaDeVenda ? { ...plano, active: true } : plano;
  return { plano, preco: precoDaRenovacao({ plano: lido, contrato, catalogo: normalizeAdicionais(geral?.adicionais) }) };
}

async function avisarRenovacao({ tenantId, tenant, contrato, leadSnap, fimDia, hoje, agora, opts }) {
  const { preco } = await precoDoPlano(tenantId, contrato);
  if (!preco) {
    if (contrato.recorrencia.semRenovacao === 'plano') return null;
    await mudarRecorrencia(tenantId, contrato.id, (c) => ({ ...c.recorrencia, semRenovacao: 'plano' }));
    return 'sem_plano';
  }
  const marcado = await mudarRecorrencia(tenantId, contrato.id, (c) => {
    if (passoDaRenovacao({ contrato: c, titulos: [], hoje, fimDia }) !== 'avisar') return null;
    return { ...c.recorrencia, semRenovacao: null, avisoRenovacao: { em: hoje, fimDia, ...preco } };
  });
  if (!marcado) return null;
  const aviso = avisosDoAluno.renovacao({
    nome: primeiroNome(leadSnap.data().name), plano: nomeDoPlano(contrato), fimDia, meses: preco.meses, valorCentavos: preco.valorCentavos, cartao: marcado.cartao,
  });
  await avisarAluno({ tenantId, tenant, leadSnap, aviso, oQue: 'a renovação automática do plano', agora, opts });
  return 'avisado';
}

// --- A renovação ------------------------------------------------------------------

export async function renovarContrato({ tenantId, tenant, contratoId, agora = new Date(), opts }) {
  const hoje = hojeEmBrasilia(agora);
  const lido = await lerContrato(tenantId, contratoId);
  if (!lido?.recorrencia?.avisoRenovacao) return null;
  // Prometido no aviso, renova mesmo que o plano tenha saído de venda depois.
  const { plano, preco: ainda } = await precoDoPlano(tenantId, lido, { mesmoForaDeVenda: true });
  if (!ainda) {
    await mudarRecorrencia(tenantId, contratoId, (c) => ({ ...c.recorrencia, semRenovacao: 'plano' }));
    return 'sem_plano';
  }
  const novoRef = contratoRef(tenantId, `${contratoId}-r`);
  const feito = await adminDb.runTransaction(async (tx) => {
    const ref = contratoRef(tenantId, contratoId);
    const [cSnap, lSnap, novoSnap, cartaoSnap] = await tx.getAll(ref, leadRefDe(tenantId, lido), novoRef, col(tenantId, CARTOES).doc(lido.recorrencia.cartaoId || '_'));
    const contrato = comId(cSnap);
    const lead = comId(lSnap);
    if (!contrato || !lead || novoSnap.exists || !cartaoSnap.exists || lead.currentContractId !== contratoId) return null;
    const parcelas = (await tx.get(col(tenantId, COLECOES.titulos).where('contratoId', '==', contratoId))).docs.map(comId);
    const fimDia = fimDoContrato(contrato);
    if (passoDaRenovacao({ contrato, titulos: parcelas, hoje, fimDia }) !== 'renovar') return null;

    const preco = contrato.recorrencia.avisoRenovacao;
    const inicio = somarDias(fimDia, 1);
    const anterior = { ...contrato, startsAt: meiaNoite(diaDe(contrato.startsAt)) || contrato.startsAt, endsAt: meiaNoite(fimDia) };
    const responsavel = { id: lead.consultantId || null, name: lead.consultantName || null, authUid: lead.consultantAuthUid ?? null };
    const w = buildMatriculaWrites({
      lead, plan: { ...plano, durationMonths: preco.meses }, value: preco.planoCentavos / 100, startsAt: meiaNoite(inicio), appUser: SISTEMA, mode: 'renovacao',
      renewedFromId: contratoId, previousContract: anterior, responsavel, adicionais: preco.adicionais, now: agora,
    });
    const novo = {
      ...w.contract,
      discountMode: DISCOUNT_MODES.NENHUM, discountValue: 0, discountReason: null,
      trancamentoRegra: regraDeTrancamento(plano), parcelasRegra: parcelasNoCartao(plano),
      comissaoRegra: { ...regraDeComissao(plano), geraComissao: false }, agendaRegra: regraDeAgenda(plano),
      recorrenciaRegra: regraDeRecorrencia(plano), renovadoSozinho: true,
      recorrencia: {
        status: REC_STATUS.ATIVA, renova: true, avisoDias: avisoDoContrato({ recorrenciaRegra: regraDeRecorrencia(plano) }),
        ambiente: contrato.recorrencia.ambiente, cartaoId: contrato.recorrencia.cartaoId, cartao: contrato.recorrencia.cartao,
      },
    };
    const titulos = titulosDaVenda({
      parcelar: preco.meses > 1, totalCentavos: preco.totalCentavos, inicio,
      parcelas: gerarParcelas({ totalCentavos: preco.totalCentavos, vezes: preco.meses, primeiroVencimento: inicio }),
    });
    tx.create(novoRef, { ...novo, createdAt: TS() });
    for (const t of titulos) {
      tx.set(col(tenantId, COLECOES.titulos).doc(), {
        tenantId, leadId: lead.id, contratoId: novoRef.id, rotulo: t.rotulo, ordem: t.ordem, valorCentavos: t.valorCentavos, vencimento: t.vencimento,
        status: STATUS_TITULO.ABERTO, donoAuthUid: lead.consultantAuthUid ?? null, criadoPorId: null, criadoPorNome: SISTEMA.name, criadoEm: TS(),
      });
    }
    tx.update(ref, {
      recorrencia: { ...contrato.recorrencia, status: REC_STATUS.ENCERRADA },
      ...(w.previousContractId ? { ...w.previousPatch, shortenedById: novoRef.id } : {}), updatedAt: TS(),
    });
    // O aceite fica no documento do cartão, que passa a cobrar o contrato novo.
    tx.update(col(tenantId, CARTOES).doc(lido.recorrencia.cartaoId), { contratoId: novoRef.id, contratoInicialId: cartaoSnap.data().contratoInicialId || contratoId });
    // Sem mexer em lastInteractionAt: ninguém falou com o aluno.
    tx.set(leadRefDe(tenantId, contrato), withBucket({ ...w.leadPatch, currentContractId: novoRef.id, renovacaoAutomatica: null }, lead), { merge: true });
    tx.set(col(tenantId, COLECOES.interacoes).doc(), linhaDoContrato(lead, `${w.interactionText} Renovação automática, no cartão do aluno.`));
    gravarRegistro(tx, tenantId, [registroDaVenda({
      lead, appUser: NOME_DO_SISTEMA, contract: novo, contratoId: novoRef.id, renovacao: true,
      previousContract: anterior, previousPatch: w.previousContractId ? w.previousPatch : null, titulos,
    })]);
    return { leadSnap: lSnap, contrato, preco };
  });
  if (!feito) return null;
  const { leadSnap, contrato, preco } = feito;
  const aviso = avisosDoAluno.renovou({
    nome: primeiroNome(leadSnap.data().name), plano: nomeDoPlano(contrato), meses: preco.meses, valorCentavos: preco.valorCentavos, cartao: contrato.recorrencia.cartao,
  });
  await avisarAluno({ tenantId, tenant, leadSnap, aviso, agora, opts });
  return 'renovado';
}

// --- O encerramento programado ------------------------------------------------------

const NOTA_DA_SAIDA = `Encerramento programado, com aviso prévio de ${AVISO_PREVIO_DIAS} dias`;

export async function cancelarPelaSaida({ tenantId, contratoId, agora = new Date(), opts }) {
  const hoje = hojeEmBrasilia(agora);
  const lido = await lerContrato(tenantId, contratoId);
  if (!lido?.recorrencia?.saida) return null;
  const depois = parcelasDepoisDaSaida(contratoId, await parcelasDoContrato(tenantId, contratoId), lido.recorrencia.saida.ate);
  const canceladas = await adminDb.runTransaction(async (tx) => {
    const ref = contratoRef(tenantId, contratoId);
    const [cSnap, lSnap] = await tx.getAll(ref, leadRefDe(tenantId, lido));
    const contrato = comId(cSnap);
    const lead = comId(lSnap);
    const saida = contrato?.recorrencia?.saida;
    if (!saida || saida.ate >= hoje || contrato.status === 'cancelado') return null;
    const role = papelNoLead(lead, contratoId);
    const proximo = role === 'inUse' && lead.currentContractId ? comId(await tx.get(contratoRef(tenantId, lead.currentContractId))) : null;
    const parcelas = parcelasDepoisDaSaida(contratoId, (await tx.get(col(tenantId, COLECOES.titulos).where('contratoId', '==', contratoId))).docs.map(comId), saida.ate);
    const built = buildContractCancel({
      planName: contrato.planName, cancelledAt: meiaNoite(saida.ate), reason: saida.motivo || 'Outro', note: [`${NOTA_DA_SAIDA}.`, saida.frase].filter(Boolean).join(' '),
      role: role || 'current', contract: contrato, next: proximo,
    });
    tx.update(ref, { ...built.contractPatch, recorrencia: { ...contrato.recorrencia, status: REC_STATUS.ENCERRADA }, updatedAt: TS() });
    if (built.nextPatch && proximo) tx.update(contratoRef(tenantId, proximo.id), { ...built.nextPatch, updatedAt: TS() });
    const ids = parcelas.map((t) => t.id);
    for (const id of ids) {
      tx.update(col(tenantId, COLECOES.titulos).doc(id), {
        status: STATUS_TITULO.CANCELADO, cancelamento: { motivo: 'Contrato cancelado', porId: null, porNome: SISTEMA.name, em: agora.toISOString() },
      });
    }
    if (lead) {
      if (role) tx.set(leadRefDe(tenantId, contrato), built.leadPatch, { merge: true });
      tx.set(col(tenantId, COLECOES.interacoes).doc(), linhaDoContrato(lead, built.interactionText));
      gravarRegistro(tx, tenantId, [
        registroDoContrato({ acao: 'cancelar', lead, appUser: NOME_DO_SISTEMA, contract: contrato, contractPatch: built.contractPatch, motivo: [saida.motivo || 'Outro', saida.frase, NOTA_DA_SAIDA].filter(Boolean).join(' · ') }),
        ids.length ? registroDasParcelasDoContrato({
          tipo: 'parcelas_canceladas_contrato', lead, appUser: NOME_DO_SISTEMA, contratoId, alvo: contrato.planName || null, canceladas: ids, parcelas,
        }) : null,
      ]);
    }
    return ids;
  });
  if (!canceladas) return null;
  // Uma parcela dessas pode ter um link de pagamento aberto.
  const comLink = depois.filter((t) => t.pagamentoLink?.status === 'ativo' && canceladas.includes(t.id)).map((t) => t.id);
  if (comLink.length) await cancelarLinksDasParcelas({ tenantId, tituloIds: comLink, motivo: 'equipe', quem: SISTEMA, agora, opts });
  await soltarCartao(tenantId, lido.recorrencia.cartaoId, null, opts, contratoId);
  return 'cancelado';
}

// Nada mais a cobrar nem a renovar: o contrato sai da rotina e o cartão, da Stripe.
async function encerrar({ tenantId, contrato, opts }) {
  await mudarRecorrencia(tenantId, contrato.id, (c) => (c.recorrencia?.status === REC_STATUS.ENCERRADA ? null : { ...c.recorrencia, status: REC_STATUS.ENCERRADA }));
  await soltarCartao(tenantId, contrato.recorrencia.cartaoId, null, opts, contrato.id);
  return 'encerrado';
}

// --- Os avisos de todo mês -------------------------------------------------------------

async function avisosDoMes({ tenantId, tenant, contrato, titulos, leadSnap, hoje, agora, opts }) {
  const rec = contrato.recorrencia;
  if (rec.status !== REC_STATUS.ATIVA || contrato.status !== 'ativo') return;
  const base = { nome: primeiroNome(leadSnap.data().name), plano: nomeDoPlano(contrato), cartao: rec.cartao };
  const proxima = abertasDoContrato(contrato.id, titulos).find((t) => t.vencimento > hoje);
  const cobra = proxima && diasAte(hoje, proxima.vencimento) <= DIAS_DO_AVISO_DE_COBRANCA && !(rec.saida && proxima.vencimento > rec.saida.ate);
  if (cobra && rec.avisoCobranca !== proxima.id) {
    const marcado = await mudarRecorrencia(tenantId, contrato.id, (c) => (c.recorrencia.avisoCobranca === proxima.id ? null : { ...c.recorrencia, avisoCobranca: proxima.id }));
    // Só por e-mail: são todos os alunos todo mês, e o WhatsApp fica para o que pede uma resposta.
    if (marcado) await avisarAluno({ tenantId, tenant, leadSnap, zap: false, agora, opts, aviso: avisosDoAluno.cobranca({ ...base, dia: proxima.vencimento, valorCentavos: proxima.valorCentavos }) });
  }
  if (proxima && cartaoAVencer(rec.cartao, hoje) && rec.avisoCartao !== rec.cartao.venceEm) {
    const marcado = await mudarRecorrencia(tenantId, contrato.id, (c) => (c.recorrencia.avisoCartao === rec.cartao.venceEm ? null : { ...c.recorrencia, avisoCartao: rec.cartao.venceEm }));
    const novo = marcado ? await criarLinkDoCartao({ tenantId, tenant, contratoId: contrato.id, quem: SISTEMA, agora, opts }) : null;
    if (novo?.link) await avisarAluno({ tenantId, tenant, leadSnap, agora, opts, oQue: 'o cartão que está para vencer', aviso: avisosDoAluno.cartaoAVencer({ ...base, url: novo.link.url }) });
  }
}

// A marca que tira o aluno da lista de renovações da Meta e da coordenação
// enquanto o contrato renova sozinho. Vale o id do contrato.
export function marcaDaRenovacao({ contrato, hoje, fimDia }) {
  const rec = contrato.recorrencia;
  const vale = fimDia && contrato.status === 'ativo' && renovaDoContrato(contrato) && !rec.saida && !rec.semRenovacao && rec.cartaoId
    && (rec.status === REC_STATUS.ATIVA || rec.status === REC_STATUS.RECUSADA) && diasAte(hoje, fimDia) <= DIAS_DA_MARCA;
  return vale ? contrato.id : null;
}
async function acertarMarca({ tenantId, contrato, lead, hoje, fimDia }) {
  if (!lead || lead.currentContractId !== contrato.id) return;
  const marca = marcaDaRenovacao({ contrato, hoje, fimDia });
  if ((lead.renovacaoAutomatica || null) !== marca) await leadRefDe(tenantId, contrato).update({ renovacaoAutomatica: marca });
}

// --- A rodada da manhã ----------------------------------------------------------------

async function cuidarDoContrato({ tenantId, tenant, contrato, agora, opts }) {
  const hoje = hojeEmBrasilia(agora);
  const fimDia = fimDoContrato(contrato);
  const rec = contrato.recorrencia;
  if (contrato.status === 'cancelado') return encerrar({ tenantId, contrato, opts });
  if (rec.saida && rec.saida.ate < hoje) return cancelarPelaSaida({ tenantId, contratoId: contrato.id, agora, opts });
  const [titulos, leadSnap] = await Promise.all([parcelasDoContrato(tenantId, contrato.id), leadRefDe(tenantId, contrato).get()]);
  if (acabou({ contrato, titulos, hoje, fimDia })) return encerrar({ tenantId, contrato, opts });
  if (!leadSnap.exists) return null;
  const atual = leadSnap.data().currentContractId === contrato.id;
  const passo = atual ? passoDaRenovacao({ contrato, titulos, hoje, fimDia }) : null;
  if (passo === 'renovar') return renovarContrato({ tenantId, tenant, contratoId: contrato.id, agora, opts });
  const feito = passo === 'avisar' ? await avisarRenovacao({ tenantId, tenant, contrato, leadSnap, fimDia, hoje, agora, opts }) : null;
  await avisosDoMes({ tenantId, tenant, contrato, titulos, leadSnap, hoje, agora, opts });
  await acertarMarca({
    tenantId, contrato: feito === 'sem_plano' ? { ...contrato, recorrencia: { ...rec, semRenovacao: 'plano' } } : contrato, lead: leadSnap.data(), hoje, fimDia,
  });
  return feito;
}

const CONTAS = Object.freeze({ renovado: 'renovados', avisado: 'avisados', cancelado: 'cancelados', encerrado: 'encerrados' });

export async function fimDosPlanosDaAcademia({ tenantId, tenant, agora = new Date(), ate = Infinity, aoFalhar = async () => {}, opts }) {
  const conta = { renovados: 0, avisados: 0, cancelados: 0, encerrados: 0 };
  const lidos = await col(tenantId, COLECOES.contratos).where('recorrencia.status', 'in', [REC_STATUS.ATIVA, REC_STATUS.RECUSADA, REC_STATUS.BLOQUEADA, REC_STATUS.AGUARDANDO]).get();
  for (const d of lidos.docs) {
    if (Date.now() > ate) return { ...conta, faltou: true };
    // Sem cartão não há o que cobrar nem renovar, mas o encerramento programado vale.
    if (d.data().recorrencia.status === REC_STATUS.AGUARDANDO && !d.data().recorrencia.saida) continue;
    try {
      const r = await cuidarDoContrato({ tenantId, tenant, contrato: comId(d), agora, opts });
      if (CONTAS[r]) conta[CONTAS[r]] += 1;
    } catch (err) {
      conta.falharam = (conta.falharam || 0) + 1;
      await aoFalhar(err);
    }
  }
  return conta;
}

// --- As ações da equipe -----------------------------------------------------------------

const registroDaEquipe = (tx, tenantId, quem, linha) => {
  if (linha) tx.set(col(tenantId, COLECOES.registro).doc(), { ...linha, tenantId, porId: quem.id || null, porNome: quem.name || null, porAuthUid: quem.authUid || null, em: TS() });
};

// Liga ou desliga a renovação deste contrato. Desligar também esquece o preço
// avisado: ligar de novo avisa de novo.
export async function mudarRenovacao({ tenantId, contratoId, renova, quem, agora = new Date() }) {
  const hoje = hojeEmBrasilia(agora);
  const r = await adminDb.runTransaction(async (tx) => {
    const lido = comId(await tx.get(contratoRef(tenantId, contratoId)));
    const lead = lido ? comId(await tx.get(leadRefDe(tenantId, lido))) : null;
    if (!lido || lido.status === 'cancelado' || lido.recorrencia?.status === REC_STATUS.ENCERRADA) return { problema: 'Esse contrato já acabou.' };
    const antes = renovaDoContrato(lido);
    const rec = { status: REC_STATUS.AGUARDANDO, avisoDias: avisoDoContrato(lido), ...(lido.recorrencia || {}), renova };
    if (!renova) Object.assign(rec, { avisoRenovacao: null, semRenovacao: null });
    if (antes === renova && lido.recorrencia) return { rec: lido.recorrencia };
    tx.update(contratoRef(tenantId, contratoId), { recorrencia: rec });
    if (lead?.currentContractId === contratoId) {
      tx.update(leadRefDe(tenantId, lido), { renovacaoAutomatica: marcaDaRenovacao({ contrato: { ...lido, recorrencia: rec }, hoje, fimDia: fimDoContrato(lido) }) });
    }
    registroDaEquipe(tx, tenantId, quem, montarRegistro({
      tipo: 'renovacao_automatica', leadId: lido.leadId, leadNome: lead?.name, appUser: quem, alvo: lido.planName || null, contratoId,
      mudancas: [mudanca('Renovação automática', antes ? 'Ligada' : 'Desligada', renova ? 'Ligada' : 'Desligada')],
    }));
    return { rec };
  });
  return r;
}

// Programa ou desfaz o encerramento. `ate` é o último dia; sem ele, o do aviso prévio.
export async function mudarSaida({ tenantId, tenant, contratoId, sair, ate, motivo = '', frase = '', quem, agora = new Date(), opts }) {
  const hoje = hojeEmBrasilia(agora);
  const r = await adminDb.runTransaction(async (tx) => {
    const lido = comId(await tx.get(contratoRef(tenantId, contratoId)));
    const leadSnap = lido ? await tx.get(leadRefDe(tenantId, lido)) : null;
    if (!lido) return { problema: 'Não achamos esse contrato.' };
    const base = lido.recorrencia || { status: REC_STATUS.AGUARDANDO, renova: renovaDoContrato(lido), avisoDias: avisoDoContrato(lido) };
    const novo = sair ? saidaNova({ contrato: lido, fimDia: fimDoContrato(lido), hoje, ate, motivo, frase, porNome: quem.name }) : { problema: base.saida && base.saida.ate >= hoje && lido.status !== 'cancelado' ? '' : 'Esse contrato não tem encerramento programado.', saida: null };
    if (novo.problema) return { problema: novo.problema };
    const rec = { ...base, saida: novo.saida, ...(sair ? { avisoRenovacao: null } : {}) };
    tx.update(contratoRef(tenantId, contratoId), { recorrencia: rec });
    const lead = comId(leadSnap);
    if (lead?.currentContractId === contratoId) {
      tx.update(leadRefDe(tenantId, lido), { renovacaoAutomatica: marcaDaRenovacao({ contrato: { ...lido, recorrencia: rec }, hoje, fimDia: fimDoContrato(lido) }) });
    }
    registroDaEquipe(tx, tenantId, quem, montarRegistro({
      tipo: sair ? 'aviso_previo' : 'aviso_previo_desfeito', leadId: lido.leadId, leadNome: lead?.name, appUser: quem, alvo: lido.planName || null, contratoId,
      mudancas: [mudanca('Último dia', sair ? null : dataBr(base.saida.ate), sair ? dataBr(novo.saida.ate) : null)], motivo: sair ? [motivo, frase].filter(Boolean).join(' · ') : null,
    }));
    return { rec, leadSnap, contrato: lido };
  });
  if (r.rec && sair && r.leadSnap?.exists) {
    const aviso = avisosDoAluno.saida({ nome: primeiroNome(r.leadSnap.data().name), plano: nomeDoPlano(r.contrato), ate: r.rec.saida.ate });
    await avisarAluno({ tenantId, tenant, leadSnap: r.leadSnap, aviso, oQue: `o encerramento do contrato em ${dataBr(r.rec.saida.ate)}`, agora, opts });
  }
  return r;
}
const dataBr = (iso) => iso.split('-').reverse().join('/');

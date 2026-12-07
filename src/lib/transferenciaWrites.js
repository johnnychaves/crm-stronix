// Gravação da transferência de contrato (Registro geral, fase 2). O QUE gravar
// sai de transferencia.js (puro); aqui fica o lote: os dois contratos, os dois
// leads, a linha do tempo nas duas fichas, as parcelas que passam, a taxa e o
// Registro geral. Tudo num writeBatch: se uma parte falhar, nada fica pela
// metade. As chaves das parcelas são as que a regra de stronix_titulos aceita
// (titulosRules.test.js), e nenhuma regra nova do Firestore é precisa.
import { collection, doc, increment, serverTimestamp, writeBatch } from 'firebase/firestore';
import { appId, CONTRACTS_PATH, INTERACTIONS_PATH, LEADS_PATH, TITULOS_PATH } from './firebase.js';
import { FINANCEIRO_TYPE, getInteractionSecurityFields } from './leads.js';
import { withBucket } from './leadDerived.js';
import { matriculaStageChange } from './stageMove.js';
import { STATUS_TITULO } from './financeiro/titulos.js';
import { textoDaCobranca } from './financeiro/cobranca.js';
import { cancelamentoDoTitulo } from './financeiro/titulosWrites.js';
import { DESCRICAO_DA_TAXA, montarTransferencia, registroDaTransferencia } from './transferencia.js';
import { gravarRegistro } from './registroWrites.js';

const ref = (db, path, id) => doc(db, 'artifacts', appId, 'public', 'data', path, id);
const novaRef = (db, path) => doc(collection(db, 'artifacts', appId, 'public', 'data', path));

const linhaDoTempo = ({ lead, appUser, text, type = 'status_change', extra = {} }) => ({
  leadId: lead.id,
  consultantName: appUser?.name || null,
  ...getInteractionSecurityFields(lead, appUser),
  actorId: appUser?.id || null,
  actorAuthUid: appUser?.authUid || null,
  text,
  type,
  ...extra,
  createdAt: serverTimestamp(),
});

// O título novo, com as chaves da regra de create de stronix_titulos.
const tituloNovo = ({ lead, appUser, contratoId, rotulo, ordem, valorCentavos, vencimento, descricao, origem }) => ({
  tenantId: appId,
  leadId: lead.id,
  contratoId,
  rotulo,
  ordem,
  valorCentavos,
  vencimento,
  status: STATUS_TITULO.ABERTO,
  donoAuthUid: lead?.consultantAuthUid ?? null,
  criadoPorId: appUser?.id ?? null,
  criadoPorNome: appUser?.name ?? null,
  criadoEm: serverTimestamp(),
  ...(descricao ? { descricao } : {}),
  ...(origem ? { origem } : {}),
});

// `plano` vem de planoDaTransferencia, refeito na hora do clique. Devolve o id
// do contrato novo de quem recebe e o patch do contrato de quem passou (para a
// cascata da Agenda).
export async function gravarTransferencia({
  db, appUser, plano, contrato, lead, destinoLead, destinoContrato = null,
  modo = 'todos', parcelas = 'ficam', taxa = null, motivo, agora = new Date(),
}) {
  const batch = writeBatch(db);
  const contratoRef = novaRef(db, CONTRACTS_PATH);
  const montado = montarTransferencia({
    plano, contrato, lead, destinoLead, destinoContrato, modo, parcelas, taxa, motivo, appUser, agora,
    novoContratoId: contratoRef.id,
  });
  const { origem, destino } = montado;

  // (1) O contrato de quem passa: termina hoje como Transferido, ou encurta.
  //     update: se o contrato sumiu, o lote inteiro falha.
  batch.update(ref(db, CONTRACTS_PATH, contrato.id), { ...origem.contractPatch, updatedAt: serverTimestamp() });

  // (2) O contrato novo de quem recebe.
  batch.set(contratoRef, { ...destino.contract, createdAt: serverTimestamp() });

  // (3) As parcelas que passam: canceladas em quem passou e criadas, iguais,
  //     no contrato novo. O cancelamento é o de sempre, com o motivo da
  //     transferência (pede o Cancelar parcela, conferido na tela).
  for (const id of montado.parcelasCanceladas) {
    batch.update(ref(db, TITULOS_PATH, id), cancelamentoDoTitulo({ motivo: montado.motivoDasParcelas, appUser }));
  }
  for (const t of montado.parcelasNovas) {
    batch.set(novaRef(db, TITULOS_PATH), tituloNovo({ lead: destinoLead, appUser, contratoId: contratoRef.id, ...t }));
  }

  // (4) A taxa: uma cobrança avulsa de quem paga, fora da comissão.
  let taxaRef = null;
  if (montado.taxa) {
    const pagador = montado.taxa.lado === 'destino' ? destinoLead : lead;
    taxaRef = novaRef(db, TITULOS_PATH);
    const titulo = tituloNovo({
      lead: pagador, appUser, contratoId: null, rotulo: 'Avulsa', ordem: 1,
      valorCentavos: montado.taxa.valorCentavos, vencimento: montado.taxa.vencimento,
      descricao: DESCRICAO_DA_TAXA, origem: 'cobranca',
    });
    batch.set(taxaRef, titulo);
    batch.set(novaRef(db, INTERACTIONS_PATH), linhaDoTempo({
      lead: pagador, appUser, type: FINANCEIRO_TYPE, text: textoDaCobranca(titulo), extra: { tituloId: taxaRef.id },
    }));
  }

  // (5) Os dois leads, com a linha do tempo de cada um.
  batch.set(
    ref(db, LEADS_PATH, lead.id),
    { ...origem.leadPatch, lastInteractionAt: serverTimestamp(), interactionsCount: increment(1) },
    { merge: true },
  );
  batch.set(novaRef(db, INTERACTIONS_PATH), linhaDoTempo({ lead, appUser, text: origem.interactionText }));

  const stageChange = matriculaStageChange(destinoLead, destino.setStatusVenda);
  const destinoUpdate = {
    ...destino.leadPatch,
    currentContractId: contratoRef.id,
    lastInteractionAt: serverTimestamp(),
    interactionsCount: increment(1),
  };
  if (destino.setStatusVenda) {
    destinoUpdate.status = 'Venda';
    destinoUpdate.isConverted = true;
    destinoUpdate.lossReason = null;
    destinoUpdate.lostAt = null;
    destinoUpdate.nextFollowUp = null;
  }
  if (destino.stampConvertedAt) destinoUpdate.convertedAt = serverTimestamp();
  if (destino.stampClienteSince) destinoUpdate.clienteSince = serverTimestamp();
  if (stageChange) destinoUpdate.statusEnteredAt = serverTimestamp();
  batch.set(ref(db, LEADS_PATH, destinoLead.id), withBucket(destinoUpdate, destinoLead), { merge: true });
  batch.set(novaRef(db, INTERACTIONS_PATH), linhaDoTempo({
    lead: destinoLead, appUser, text: destino.interactionText, extra: stageChange || {},
  }));

  // (6) O Registro geral das duas fichas (e da cobrança da taxa).
  gravarRegistro(batch, db, appUser, registroDaTransferencia({
    montado, plano, contrato, lead, destinoLead, modo, parcelas, appUser,
    motivo: String(motivo || '').trim(), novoContratoId: contratoRef.id, taxaId: taxaRef?.id || null, agora,
  }));

  await batch.commit();
  return { contratoId: contratoRef.id, parcelasCanceladas: montado.parcelasCanceladas, origemPatch: origem.contractPatch };
}

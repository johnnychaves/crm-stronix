// Gravação de uma matrícula/renovação no Firestore. O QUE gravar é decidido
// por buildMatriculaWrites (lib/contracts.js, puro); aqui fica o COMO —
// o writeBatch com o contrato, o resumo no lead e o evento da timeline.
//
// Existe para que o modal de matrícula e o de renovação compartilhem o mesmo
// caminho de escrita: eram 45 linhas de batch que iam divergir na primeira
// mudança de regra.

import { collection, doc, increment, serverTimestamp, writeBatch } from 'firebase/firestore';
import { appId, LEADS_PATH, INTERACTIONS_PATH, CONTRACTS_PATH, TITULOS_PATH } from './firebase.js';
import { getInteractionSecurityFields } from './leads.js';
import { buildMatriculaWrites } from './contracts.js';
import { markConvertingAula } from './aulasWrites.js';
import { withBucket } from './leadDerived.js';
import { matriculaStageChange } from './stageMove.js';
import { cancelamentoDoTitulo, MOTIVO_CONTRATO_CANCELADO, MOTIVO_CONTRATO_CORRIGIDO } from './financeiro/titulosWrites.js';
import { STATUS_TITULO } from './financeiro/titulos.js';
import { baixaOAberto, DESCONTO_NA_CORRECAO } from './financeiro/correcao.js';
import { ACTIONS, can } from './acesso.js';
import { registroDasParcelasAdiadas, registroDasParcelasDoContrato, registroDaVenda, registroDoContrato } from './registro.js';
import { MOTIVO_ADIAMENTO } from './trancamento.js';
import { gravarRegistro } from './registroWrites.js';

// Grava um desfecho do contrato VIGENTE (cancelar, trancar, reativar,
// corrigir). O patch vem pronto dos construtores puros de contracts.js —
// aqui só entra o batch: contrato + resumo no lead + evento na timeline.
export async function commitContractPatch({
  db,
  lead,
  appUser,
  contractId,
  contractPatch,
  leadPatch,
  interactionText,
  linkedContractId = null,
  linkedContractPatch = null,
  titulosCancelados = [],
  // O Corrigir com parcelas (Financeiro B): o valor novo de cada parcela em
  // aberto ({ id, de, para, correcoesValor }), as canceladas e a parcela da
  // diferença. A regra confere o `de` e a lista contra o documento: parcela
  // que mudou em outra aba derruba o lote inteiro.
  titulosCorrigidos = [],
  titulosCanceladosPorCorrecao = [],
  tituloNovo = null,
  // As parcelas que o trancamento adia (ou devolve), de trancamento.js:
  // [{ id, de, para, trocasVencimento }]. Cada uma é a troca de vencimento de
  // sempre (vencimentoTrocado, na regra), com o motivo do trancamento.
  titulosAdiados = [],
  // O Registro geral (Stronix 2.0): { acao, contract, linkedContract, motivo,
  // parcelas }. `acao` é uma chave de ACOES_DE_CONTRATO (registro.js);
  // `contract` e `linkedContract` são os documentos de antes, para o antes e o
  // depois; `parcelas`, os títulos que a tela tinha, para descrever as
  // canceladas. Sem ele, nada vai para o registro.
  registro = null
}) {
  if (!contractId) throw new Error('Contrato não informado.');
  // A regra não sabe se a correção baixa o total (valorCorrigido, no
  // firestore.rules): quem barra o consultor é esta gravação. Baixar parcela é
  // a permissão do Cancelar parcela, só do gestor no perfil de fábrica.
  if (!can(appUser, ACTIONS.FIN_CANCELAR) && baixaOAberto(titulosCorrigidos, (titulosCanceladosPorCorrecao || []).length)) {
    throw Object.assign(new Error(DESCONTO_NA_CORRECAO), { code: 'desconto' });
  }
  const batch = writeBatch(db);

  // As parcelas em aberto do contrato cancelado (Financeiro do cliente, Stronix
  // 2.0), no mesmo lote: a regra de stronix_titulos só deixa o consultor
  // cancelar parcela quando o contrato dela termina o lote cancelado. Uma
  // parcela paga nesse meio-tempo faz a regra recusar o lote inteiro.
  for (const id of titulosCancelados || []) {
    batch.update(
      doc(db, 'artifacts', appId, 'public', 'data', TITULOS_PATH, id),
      cancelamentoDoTitulo({ motivo: MOTIVO_CONTRATO_CANCELADO, appUser })
    );
  }

  const tituloDoc = (id) => doc(db, 'artifacts', appId, 'public', 'data', TITULOS_PATH, id);
  const agoraIso = new Date().toISOString();
  for (const t of titulosCorrigidos || []) {
    batch.update(tituloDoc(t.id), {
      valorCentavos: t.para,
      correcoesValor: [
        ...(t.correcoesValor || []),
        { de: t.de, para: t.para, porId: appUser?.id ?? null, porNome: appUser?.name ?? null, em: agoraIso },
      ],
    });
  }
  for (const id of titulosCanceladosPorCorrecao || []) {
    batch.update(tituloDoc(id), cancelamentoDoTitulo({ motivo: MOTIVO_CONTRATO_CORRIGIDO, appUser }));
  }
  if (tituloNovo) {
    batch.set(doc(collection(db, 'artifacts', appId, 'public', 'data', TITULOS_PATH)), {
      tenantId: appId,
      leadId: tituloNovo.leadId,
      contratoId: tituloNovo.contratoId,
      rotulo: 'Diferença do contrato',
      descricao: 'Correção do contrato',
      ordem: tituloNovo.ordem,
      valorCentavos: tituloNovo.valorCentavos,
      vencimento: tituloNovo.vencimento,
      status: STATUS_TITULO.ABERTO,
      // O dono de hoje do lead, para o "Só os dele" (perfis de acesso, PR 5).
      donoAuthUid: lead?.consultantAuthUid ?? null,
      criadoPorId: appUser?.id ?? null,
      criadoPorNome: appUser?.name ?? null,
      criadoEm: serverTimestamp(),
    });
  }

  for (const t of titulosAdiados || []) {
    batch.update(tituloDoc(t.id), {
      vencimento: t.para,
      trocasVencimento: [
        ...(t.trocasVencimento || []),
        { de: t.de, para: t.para, motivo: MOTIVO_ADIAMENTO, porId: appUser?.id ?? null, porNome: appUser?.name ?? null, em: agoraIso },
      ],
    });
  }

  batch.set(
    doc(db, 'artifacts', appId, 'public', 'data', CONTRACTS_PATH, contractId),
    { ...contractPatch, updatedAt: serverTimestamp() },
    { merge: true }
  );

  // Contrato ligado, quando o desfecho mexe em outro contrato: o renovado
  // (cancelar a renovação que não começou, corrigir o início de uma renovação,
  // Ativar agora) ou o próximo (cancelar o contrato em uso tira a marca de
  // emendada da renovação marcada). update, e não set com merge: se o contrato
  // não existir mais, o batch inteiro falha em vez de criar um contrato
  // fantasma só com datas.
  if (linkedContractId && linkedContractPatch) {
    batch.update(
      doc(db, 'artifacts', appId, 'public', 'data', CONTRACTS_PATH, linkedContractId),
      { ...linkedContractPatch, updatedAt: serverTimestamp() }
    );
  }

  batch.set(
    doc(db, 'artifacts', appId, 'public', 'data', LEADS_PATH, lead.id),
    { ...leadPatch, lastInteractionAt: serverTimestamp(), interactionsCount: increment(1) },
    { merge: true }
  );

  batch.set(
    doc(collection(db, 'artifacts', appId, 'public', 'data', INTERACTIONS_PATH)),
    {
      leadId: lead.id,
      consultantName: appUser?.name || null,
      ...getInteractionSecurityFields(lead, appUser),
      actorId: appUser?.id || null,
      actorAuthUid: appUser?.authUid || null,
      text: interactionText,
      type: 'status_change',
      createdAt: serverTimestamp()
    }
  );

  if (registro) {
    const contract = { ...(registro.contract || {}), id: contractId };
    gravarRegistro(batch, db, appUser, [
      registroDoContrato({
        acao: registro.acao, lead, appUser, contract, contractPatch,
        linkedContract: registro.linkedContract || null,
        linkedContractPatch: linkedContractId ? linkedContractPatch : null,
        motivo: registro.motivo || null,
      }),
      registroDasParcelasDoContrato({
        tipo: registro.acao === 'corrigir' ? 'parcelas_corrigidas' : 'parcelas_canceladas_contrato',
        lead, appUser, contratoId: contractId, alvo: contract.planName || lead?.currentPlanName || null,
        corrigidas: titulosCorrigidos,
        canceladas: [...(titulosCancelados || []), ...(titulosCanceladosPorCorrecao || [])],
        nova: tituloNovo,
        parcelas: registro.parcelas || [],
      }),
      registroDasParcelasAdiadas({
        lead, appUser, contratoId: contractId, alvo: contract.planName || lead?.currentPlanName || null,
        adiadas: titulosAdiados, parcelas: registro.parcelas || [],
      }),
    ]);
  }

  await batch.commit();
}

// Resolve tudo num único batch e devolve o id do contrato criado.
// `contractExtra` carrega os campos que só a renovação preenche (modo e valor
// do desconto, motivo) — o payload base continua vindo de buildMatriculaWrites.
// `previousContract` é o doc do contrato atual: sem ele, a renovação que
// sobrepõe o atual não encurta nada (evita gravar um contrato fantasma).
// `now` é a hora da gravação, que buildMatriculaWrites usa para saber se o
// contrato atual está em vigor. Padrão: o relógio. `adicionais` são as linhas
// do adicional de modalidade (o contrato grava a soma, ver buildMatriculaWrites). `titulos` são os títulos do
// Financeiro (Stronix 2.0), gravados no mesmo lote; sem eles, o lote é o de antes.
// `leadExtra` são os dados do aluno preenchidos na venda (dadosDaMatricula.js), no
// mesmo lote. Com professor escolhido ali, a aula que converteu não o troca.
export async function commitMatricula({
  db,
  lead,
  appUser,
  plan,
  value,
  startsAt,
  mode = 'matricula',
  renewedFromId = null,
  previousContract = null,
  contractExtra = null,
  titulos = null,
  responsavel = null,
  troca = null,
  adicionais = [],
  leadExtra = null,
  now = new Date()
}) {
  const {
    contract,
    leadPatch,
    interactionText,
    stampConvertedAt,
    setStatusVenda,
    stampClienteSince,
    notifyReferrerId,
    referrerInteractionText,
    previousContractId,
    previousPatch
  } = buildMatriculaWrites({ lead, plan, value, startsAt, appUser, mode, renewedFromId, previousContract, responsavel, troca, adicionais, now });

  // Troca de etapa para Venda (base do CRM). null na renovação, quando o lead
  // já está em Venda, e também quando quem matricula já é cliente — o card
  // projetado dos funis Renovações, Vencidos e Upgrade chega com o nome da
  // coluna em `status`, e essa matrícula não é troca de etapa de lead.
  const stageChange = matriculaStageChange(lead, setStatusVenda);

  const batch = writeBatch(db);

  // (1) Contrato — id gerado client-side para já referenciá-lo no lead.
  const contractRef = doc(collection(db, 'artifacts', appId, 'public', 'data', CONTRACTS_PATH));
  batch.set(contractRef, { ...contract, ...(contractExtra || {}), createdAt: serverTimestamp() });

  // (1a) Os títulos do Financeiro do cliente (Stronix 2.0, spec
  //      2026-11-29-financeiro-do-cliente), no mesmo lote do contrato: se o
  //      lote falhar, nada fica pela metade. Quem monta a lista é o
  //      titulosDaVenda (src/lib/financeiro/titulos.js). As chaves são as que
  //      a regra de stronix_titulos aceita (titulosRules.test.js).
  const titulosGravados = [];
  for (const t of titulos || []) {
    const tituloRef = doc(collection(db, 'artifacts', appId, 'public', 'data', TITULOS_PATH));
    titulosGravados.push({ id: tituloRef.id, leadId: lead?.id || null, contratoId: contractRef.id, rotulo: t.rotulo, ordem: t.ordem, valorCentavos: t.valorCentavos, vencimento: t.vencimento, status: 'aberto' });
    batch.set(tituloRef, {
      tenantId: appId,
      leadId: lead?.id || null,
      contratoId: contractRef.id,
      rotulo: t.rotulo,
      ordem: t.ordem,
      valorCentavos: t.valorCentavos,
      vencimento: t.vencimento,
      status: 'aberto',
      // O dono de hoje do lead, para o "Só os dele" (perfis de acesso, PR 5).
      donoAuthUid: lead?.consultantAuthUid ?? null,
      criadoPorId: appUser?.id ?? null,
      criadoPorNome: appUser?.name ?? null,
      criadoEm: serverTimestamp(),
    });
  }

  // (1b) Renovação que começa antes do fim do atual: o atual passa a terminar
  //      na véspera do novo, no mesmo batch, e guarda quem o encurtou. update, e
  //      não set com merge: se o contrato não existir mais, o batch inteiro
  //      falha em vez de criar um contrato fantasma só com datas.
  if (previousContractId && previousPatch) {
    batch.update(
      doc(db, 'artifacts', appId, 'public', 'data', CONTRACTS_PATH, previousContractId),
      { ...previousPatch, shortenedById: contractRef.id, updatedAt: serverTimestamp() }
    );
  }

  // (2) Resumo denormalizado no lead. Os campos que dependem do SDK
  //     (serverTimestamp / status de venda) entram aqui conforme os sinais
  //     retornados por buildMatriculaWrites.
  const leadRef = doc(db, 'artifacts', appId, 'public', 'data', LEADS_PATH, lead.id);
  const leadUpdate = {
    ...(leadExtra || {}),
    ...leadPatch,
    currentContractId: contractRef.id,
    lastInteractionAt: serverTimestamp(),
    interactionsCount: increment(1)
  };
  if (setStatusVenda) {
    leadUpdate.status = 'Venda';
    leadUpdate.isConverted = true;
    leadUpdate.lossReason = null;
    leadUpdate.lostAt = null;
    leadUpdate.nextFollowUp = null;
  }
  if (stampConvertedAt) leadUpdate.convertedAt = serverTimestamp();
  if (stampClienteSince) leadUpdate.clienteSince = serverTimestamp();
  if (stageChange) leadUpdate.statusEnteredAt = serverTimestamp();
  // lifecycleBucket derivado do estado RESULTANTE (o patch muda
  // lifecycleStage/status/isConverted) — sempre 'cliente' aqui.
  batch.set(leadRef, withBucket(leadUpdate, lead), { merge: true });

  // (3) Timeline — mantém o histórico e (na matrícula) o auto-fechar da Meta.
  const interactionRef = doc(collection(db, 'artifacts', appId, 'public', 'data', INTERACTIONS_PATH));
  batch.set(interactionRef, {
    leadId: lead.id,
    consultantName: appUser?.name || null,
    ...getInteractionSecurityFields(lead, appUser),
    actorId: appUser?.id || null,
    actorAuthUid: appUser?.authUid || null,
    text: interactionText,
    type: 'status_change',
    ...stageChange,
    createdAt: serverTimestamp()
  });

  // (4) Indicação: 🎉 na timeline do INDICADOR quando o indicado fecha a 1ª
  //     matrícula. Só o doc de interação — nada de patch no doc do indicador
  //     (indicação não é contato real; ver hasActiveInteractionToday). O
  //     leadName evita evento anônimo no extrato: o indicador é cliente e não
  //     está na base ativa em memória.
  if (notifyReferrerId) {
    const referrerInteractionRef = doc(collection(db, 'artifacts', appId, 'public', 'data', INTERACTIONS_PATH));
    batch.set(referrerInteractionRef, {
      leadId: notifyReferrerId,
      leadName: lead.referredByName || null,
      consultantName: appUser?.name || null,
      ...getInteractionSecurityFields(lead, appUser),
      actorId: appUser?.id || null,
      actorAuthUid: appUser?.authUid || null,
      text: referrerInteractionText,
      type: 'referral',
      createdAt: serverTimestamp()
    });
  }

  // (5) Registro geral (Stronix 2.0): a venda, as parcelas e o fim do
  //     contrato renovado, com o antes e o depois.
  gravarRegistro(batch, db, appUser, registroDaVenda({
    lead, appUser, contract: { ...contract, ...(contractExtra || {}) }, contratoId: contractRef.id,
    renovacao: Boolean(renewedFromId), previousContract, previousPatch: previousContractId ? previousPatch : null,
    titulos: titulos || [],
  }));

  await batch.commit();

  // Histórico de aulas (dual-write best-effort): só na matrícula (não
  // renovação) — atribui a conversão à última aula atendida do lead.
  if (setStatusVenda) {
    try { await markConvertingAula({ db, leadId: lead.id, carimbaProfessor: !leadExtra?.professorId }); } catch (e) { console.error('markConvertingAula falhou', e); }
  }

  // Os títulos voltam com o id, para o "Confirmar e receber agora" abrir o
  // Receber da primeira parcela sem ler de novo.
  return { contractId: contractRef.id, titulos: titulosGravados };
}

// A volta automática do trancamento (spec 2026-12-04-trancamento-design). Roda
// na mesma tarefa agendada da manhã (api/zap.js, acao=faltosos-diario, 5h de
// Brasília), antes dos faltosos, em toda academia com o Stronix 2.0:
//   1. o trancamento marcado para hoje (ou para um dia que a tarefa perdeu)
//      começa, com o pausedAt na meia-noite do dia marcado;
//   2. o contrato trancado com a volta para hoje (ou antes) é reativado, com o
//      resumedAt na meia-noite do dia da volta, e as parcelas adiadas andam a
//      diferença para os dias que ficou parado.
// A conta é a da tela (src/lib/trancamento.js); aqui só se lê e se grava, uma
// transação por contrato, que relê o contrato, o lead e as parcelas e não faz
// nada quando o contrato já mudou. A linha do tempo e o Registro geral ficam no
// nome "Sistema".
import { admin, adminDb } from './_firebaseAdmin.js';
import { PATHS, colecaoDaAcademia } from './_catracaBase.js';
import { MODULES, hasModule } from '../src/lib/modules.js';
import { getSafeDateOrNull } from '../src/lib/dates.js';
import { hojeEmBrasilia } from '../src/lib/faltosos/dias.js';
import { instanteDeBrasilia } from './_horarioDeBrasilia.js';
import { CONTRACT_STATUS } from '../src/lib/contracts.js';
import { passouDoLimiteNaReativacao, passouDoLimiteTexto } from '../src/lib/contratosRegras.js';
import { LIMPA_MARCADO, MOTIVO_ADIAMENTO, iniciarMarcado, montarReativacao } from '../src/lib/trancamento.js';
import { registroDasParcelasAdiadas, registroDoContrato } from '../src/lib/registro.js';

// Os mesmos valores de src/lib/firebase.js (CONTRACTS_PATH, TITULOS_PATH e o
// caminho do Registro geral), que a api não importa. O teste compara.
export const COLECOES = Object.freeze({
  contratos: 'stronix_contratos',
  titulos: 'stronix_titulos',
  registro: 'stronix_registro',
});

// Quem assina o que a tarefa grava.
export const SISTEMA = Object.freeze({ id: null, name: 'Sistema' });

// O papel do contrato no resumo do lead: o último, o em uso com renovação
// marcada, ou nenhum (o resumo é de outro contrato e fica como está).
export function papelNoLead(lead, contratoId) {
  if (lead?.currentContractId === contratoId) return 'current';
  if (lead?.inUseContractId === contratoId) return 'inUse';
  return null;
}

// A linha do Registro geral gravada pelo servidor: a mesma forma da tela, sem
// login (porAuthUid null) e com a origem 'sistema'. A regra do Firestore só
// deixa o navegador criar com origem 'tela'; o servidor passa por cima dela.
export function linhaDoSistema(linha, tenantId, em) {
  if (!linha) return null;
  return { ...linha, tenantId, porId: null, porNome: SISTEMA.name, porAuthUid: null, origem: 'sistema', em };
}

const appUserDoSistema = { ...SISTEMA, authUid: 'sistema' };

function interacao(lead, text, carimbo) {
  return {
    leadId: lead.id,
    consultantName: SISTEMA.name,
    leadConsultantId: lead.consultantId || null,
    leadConsultantAuthUid: lead.consultantAuthUid || null,
    actorId: null,
    actorAuthUid: null,
    text,
    type: 'status_change',
    via: 'sistema',
    createdAt: carimbo,
  };
}

async function lerParcelas(tx, tenantId, ids) {
  if (!ids?.length) return [];
  const refs = ids.map((id) => colecaoDaAcademia(tenantId, COLECOES.titulos).doc(id));
  const snaps = await tx.getAll(...refs);
  return snaps.filter((s) => s.exists).map((s) => ({ id: s.id, ...s.data() }));
}

function gravarParcelas(tx, tenantId, adiadas, agoraIso) {
  for (const t of adiadas) {
    tx.update(colecaoDaAcademia(tenantId, COLECOES.titulos).doc(t.id), {
      vencimento: t.para,
      trocasVencimento: [
        ...(t.trocasVencimento || []),
        { de: t.de, para: t.para, motivo: MOTIVO_ADIAMENTO, porId: null, porNome: SISTEMA.name, em: agoraIso },
      ],
    });
  }
}

function gravarRegistro(tx, tenantId, linhas, carimbo) {
  for (const l of linhas) {
    const doc = linhaDoSistema(l, tenantId, carimbo);
    if (doc) tx.set(colecaoDaAcademia(tenantId, COLECOES.registro).doc(), doc);
  }
}

// Contrato sem lead ligado também volta: só o contrato muda.
async function lerLead(tx, tenantId, leadId) {
  if (!leadId) return { leadRef: null, lead: null };
  const leadRef = colecaoDaAcademia(tenantId, PATHS.LEADS).doc(leadId);
  const snap = await tx.get(leadRef);
  return { leadRef, lead: snap.exists ? { id: snap.id, ...snap.data() } : null };
}

// Começa o trancamento marcado. O contrato que deixou de estar ativo (cancelado
// no meio) ou que já terminou antes do dia marcado (fim corrigido) só perde a
// marca.
export function iniciarUm(tenantId, contratoId, { hojeDia }) {
  return adminDb.runTransaction(async (tx) => {
    const ref = colecaoDaAcademia(tenantId, COLECOES.contratos).doc(contratoId);
    const snap = await tx.get(ref);
    if (!snap.exists) return 'sumiu';
    const contrato = { id: snap.id, ...snap.data() };
    const dia = contrato.trancaMarcadaDia;
    if (typeof dia !== 'string' || dia > hojeDia) return 'mudou';
    const carimbo = admin.firestore.FieldValue.serverTimestamp();
    const fim = getSafeDateOrNull(contrato.endsAt);
    if (contrato.status !== CONTRACT_STATUS.ATIVO || (fim && hojeEmBrasilia(fim) < dia)) {
      tx.update(ref, { ...LIMPA_MARCADO, updatedAt: carimbo });
      return 'desmarcado';
    }
    const { leadRef, lead } = await lerLead(tx, tenantId, contrato.leadId);
    const role = papelNoLead(lead, contratoId);
    const built = iniciarMarcado({ contrato, lead, quando: instanteDeBrasilia(dia, '00:00'), role: role || 'current' });
    tx.update(ref, { ...built.contractPatch, updatedAt: carimbo });
    if (lead) {
      if (role) tx.set(leadRef, built.leadPatch, { merge: true });
      tx.set(colecaoDaAcademia(tenantId, PATHS.INTERACOES).doc(), interacao(lead, built.interactionText, carimbo));
      gravarRegistro(tx, tenantId, [registroDoContrato({
        acao: 'trancar', lead, appUser: appUserDoSistema, contract: contrato, contractPatch: built.contractPatch,
        motivo: [contrato.trancaMarcada?.motivo, contrato.trancaMarcada?.obs].filter(Boolean).join(' · ') || null,
      })], carimbo);
    }
    return 'trancado';
  });
}

// Reativa o contrato no dia da volta.
export function voltarUm(tenantId, contratoId, { hojeDia, agora }) {
  return adminDb.runTransaction(async (tx) => {
    const ref = colecaoDaAcademia(tenantId, COLECOES.contratos).doc(contratoId);
    const snap = await tx.get(ref);
    if (!snap.exists) return 'sumiu';
    const contrato = { id: snap.id, ...snap.data() };
    const dia = contrato.voltaDia;
    if (contrato.status !== CONTRACT_STATUS.TRANCADO || typeof dia !== 'string' || dia > hojeDia) return 'mudou';
    const { leadRef, lead } = await lerLead(tx, tenantId, contrato.leadId);
    const titulos = await lerParcelas(tx, tenantId, contrato.adiamento?.ids);
    const role = papelNoLead(lead, contratoId);
    const built = montarReativacao({
      contrato, lead, quando: instanteDeBrasilia(dia, '00:00'), role: role || 'current', titulos, automatico: true, agora,
    });
    const passou = passouDoLimiteNaReativacao(contrato, built.pausedDays);
    const texto = `${built.interactionText}${passou > 0 ? ` ${passouDoLimiteTexto(passou)}` : ''}`;
    const carimbo = admin.firestore.FieldValue.serverTimestamp();
    tx.update(ref, { ...built.contractPatch, updatedAt: carimbo });
    gravarParcelas(tx, tenantId, built.titulosAdiados, agora.toISOString());
    if (lead) {
      if (role) tx.set(leadRef, built.leadPatch, { merge: true });
      tx.set(colecaoDaAcademia(tenantId, PATHS.INTERACOES).doc(), interacao(lead, texto, carimbo));
      const alvo = contrato.planName || lead.currentPlanName || null;
      gravarRegistro(tx, tenantId, [
        registroDoContrato({
          acao: 'reativar', lead, appUser: appUserDoSistema, contract: contrato, contractPatch: built.contractPatch,
          motivo: ['Volta automática na data marcada', passou > 0 ? passouDoLimiteTexto(passou) : null].filter(Boolean).join(' · '),
        }),
        registroDasParcelasAdiadas({ lead, appUser: appUserDoSistema, contratoId, alvo, adiadas: built.titulosAdiados, parcelas: titulos }),
      ], carimbo);
    }
    return 'reativado';
  });
}

// Uma academia: primeiro os marcados que começam, depois as voltas (o
// marcado que a tarefa perdeu e cuja volta também passou volta na mesma rodada).
// O contrato que dá erro é avisado (`aoFalhar`) e contado, e os outros seguem:
// antes, um só parava a volta de todos os que vinham depois, todo dia.
export async function trancamentosDaAcademia(tenantId, agora, aoFalhar = async () => {}) {
  const hojeDia = hojeEmBrasilia(agora);
  const contratos = colecaoDaAcademia(tenantId, COLECOES.contratos);
  const conta = { trancados: 0, reativados: 0, desmarcados: 0 };
  const tentar = async (fazer) => {
    try {
      return await fazer();
    } catch (err) {
      conta.falharam = (conta.falharam || 0) + 1;
      await aoFalhar(err);
      return 'falhou';
    }
  };
  const marcados = await contratos.where('trancaMarcadaDia', '<=', hojeDia).get();
  for (const d of marcados.docs) {
    const r = await tentar(() => iniciarUm(tenantId, d.id, { hojeDia }));
    if (r === 'trancado') conta.trancados += 1;
    if (r === 'desmarcado') conta.desmarcados += 1;
  }
  const voltas = await contratos.where('voltaDia', '<=', hojeDia).get();
  for (const d of voltas.docs) {
    if (d.data().status !== CONTRACT_STATUS.TRANCADO) continue;
    if ((await tentar(() => voltarUm(tenantId, d.id, { hojeDia, agora }))) === 'reativado') conta.reativados += 1;
  }
  return conta;
}

export const comTrancamento = (t) => hasModule(t, MODULES.FALTOSOS) && t?.status !== 'archived';

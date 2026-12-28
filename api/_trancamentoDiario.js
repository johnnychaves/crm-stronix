// A volta automática do trancamento (spec 2026-12-04-trancamento-design). Roda
// na mesma tarefa agendada da manhã (api/zap.js, acao=faltosos-diario, 5h de
// Brasília), antes dos faltosos, em toda academia com o Stronix 2.0:
//   1. o trancamento marcado para hoje (ou para um dia que a tarefa perdeu)
//      começa, com o pausedAt na meia-noite do dia marcado;
//   2. o contrato trancado com a volta para hoje (ou antes) é reativado, com o
//      resumedAt na meia-noite do dia da volta, e as parcelas adiadas andam a
//      diferença para os dias que ficou parado;
//   3. o contrato agendado que começaria hoje ou amanhã, com o anterior ainda
//      trancado, passa para depois dele (src/lib/proximoDoTrancado.js). É o
//      caminho do trancado sem data de volta, que só se conhece no dia.
// A conta é a da tela (src/lib/trancamento.js); aqui só se lê e se grava, uma
// transação por contrato, que relê o contrato, o lead e as parcelas e não faz
// nada quando o contrato já mudou. A linha do tempo e o Registro geral ficam no
// nome "Sistema".
import { admin, adminDb } from './_firebaseAdmin.js';
import { PATHS, colecaoDaAcademia } from './_catracaBase.js';
import { MODULES, hasModule } from '../src/lib/modules.js';
import { getSafeDateOrNull } from '../src/lib/dates.js';
import { hojeEmBrasilia, somarDias } from '../src/lib/faltosos/dias.js';
import { instanteDeBrasilia } from './_horarioDeBrasilia.js';
import { CONTRACT_STATUS } from '../src/lib/contracts.js';
import { passouDoLimiteNaReativacao, passouDoLimiteTexto } from '../src/lib/contratosRegras.js';
import { LIMPA_MARCADO, MOTIVO_ADIAMENTO, iniciarMarcado, montarReativacao } from '../src/lib/trancamento.js';
import {
  RELOGIO_DE_BRASILIA, fimPrevistoDoTrancado, moverProximo, proximoDoContrato,
} from '../src/lib/proximoDoTrancado.js';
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

// O próximo contrato do aluno, lido na mesma transação (antes das gravações).
async function lerProximo(tx, tenantId, contrato, agora) {
  if (!contrato.leadId) return null;
  const snap = await tx.get(colecaoDaAcademia(tenantId, COLECOES.contratos).where('leadId', '==', contrato.leadId));
  const contratos = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
  return proximoDoContrato({ contratos, contrato, agora, relogio: RELOGIO_DE_BRASILIA, incluirHoje: true });
}

function gravarProximo(tx, tenantId, built, carimbo) {
  if (!built.nextPatch) return;
  tx.update(colecaoDaAcademia(tenantId, COLECOES.contratos).doc(built.nextId), { ...built.nextPatch, updatedAt: carimbo });
}

// O resumo do lead: o do contrato, quando é dele, e sempre o do próximo.
function gravarResumo(tx, leadRef, patch) {
  if (Object.keys(patch).length) tx.set(leadRef, patch, { merge: true });
}

// O próximo contrato no Registro geral, junto do desfecho do trancado.
const ligadoNoRegistro = (built, proximo) => (
  built.nextPatch ? { linkedContract: proximo, linkedContractPatch: built.nextPatch } : {}
);

// Começa o trancamento marcado. O contrato que deixou de estar ativo (cancelado
// no meio) ou que já terminou antes do dia marcado (fim corrigido) só perde a
// marca.
export function iniciarUm(tenantId, contratoId, { hojeDia, agora }) {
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
    const proximo = await lerProximo(tx, tenantId, contrato, agora);
    const role = papelNoLead(lead, contratoId);
    const built = iniciarMarcado({
      contrato, lead, quando: instanteDeBrasilia(dia, '00:00'), role: role || 'current', proximo, agora, relogio: RELOGIO_DE_BRASILIA,
    });
    tx.update(ref, { ...built.contractPatch, updatedAt: carimbo });
    gravarProximo(tx, tenantId, built, carimbo);
    if (lead) {
      gravarResumo(tx, leadRef, role ? built.leadPatch : built.nextLeadPatch);
      tx.set(colecaoDaAcademia(tenantId, PATHS.INTERACOES).doc(), interacao(lead, built.interactionText, carimbo));
      gravarRegistro(tx, tenantId, [registroDoContrato({
        acao: 'trancar', lead, appUser: appUserDoSistema, contract: contrato, contractPatch: built.contractPatch,
        ...ligadoNoRegistro(built, proximo),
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
    const proximo = await lerProximo(tx, tenantId, contrato, agora);
    const role = papelNoLead(lead, contratoId);
    const built = montarReativacao({
      contrato, lead, quando: instanteDeBrasilia(dia, '00:00'), role: role || 'current', titulos, automatico: true, agora,
      proximo, relogio: RELOGIO_DE_BRASILIA,
    });
    const passou = passouDoLimiteNaReativacao(contrato, built.pausedDays);
    const texto = `${built.interactionText}${passou > 0 ? ` ${passouDoLimiteTexto(passou)}` : ''}`;
    const carimbo = admin.firestore.FieldValue.serverTimestamp();
    tx.update(ref, { ...built.contractPatch, updatedAt: carimbo });
    gravarProximo(tx, tenantId, built, carimbo);
    gravarParcelas(tx, tenantId, built.titulosAdiados, agora.toISOString());
    if (lead) {
      gravarResumo(tx, leadRef, role ? built.leadPatch : built.nextLeadPatch);
      tx.set(colecaoDaAcademia(tenantId, PATHS.INTERACOES).doc(), interacao(lead, texto, carimbo));
      const alvo = contrato.planName || lead.currentPlanName || null;
      gravarRegistro(tx, tenantId, [
        registroDoContrato({
          acao: 'reativar', lead, appUser: appUserDoSistema, contract: contrato, contractPatch: built.contractPatch,
          ...ligadoNoRegistro(built, proximo),
          motivo: ['Volta automática na data marcada', passou > 0 ? passouDoLimiteTexto(passou) : null].filter(Boolean).join(' · '),
        }),
        registroDasParcelasAdiadas({ lead, appUser: appUserDoSistema, contratoId, alvo, adiadas: built.titulosAdiados, parcelas: titulos }),
      ], carimbo);
    }
    return 'reativado';
  });
}

// O contrato que começaria hoje ou amanhã com o anterior ainda trancado passa
// para depois dele. O trancado sem data de volta só se conhece aqui: a cada vez
// que o próximo chega perto, ele anda os dias que o trancado já parou. A linha
// do tempo diz só da primeira vez; o Registro geral, de todas.
export function empurrarUm(tenantId, proximoId, { hojeDia, agora }) {
  return adminDb.runTransaction(async (tx) => {
    const col = colecaoDaAcademia(tenantId, COLECOES.contratos);
    const snap = await tx.get(col.doc(proximoId));
    if (!snap.exists || !snap.data().leadId) return 'mudou';
    const doLead = await tx.get(col.where('leadId', '==', snap.data().leadId));
    const contratos = doLead.docs.map((d) => ({ id: d.id, ...d.data() }));
    const opcoes = { agora, relogio: RELOGIO_DE_BRASILIA };
    const contrato = contratos.find((c) => c.status === CONTRACT_STATUS.TRANCADO
      && proximoDoContrato({ contratos, contrato: c, incluirHoje: true, ...opcoes })?.id === proximoId);
    if (!contrato) return 'mudou';
    const proximo = contratos.find((c) => c.id === proximoId);
    const { leadRef, lead } = await lerLead(tx, tenantId, contrato.leadId);
    const mov = moverProximo({
      contrato, proximo, lead, fimPrevistoDia: fimPrevistoDoTrancado(contrato, { hojeDia, relogio: RELOGIO_DE_BRASILIA }), ...opcoes,
    });
    if (!mov?.patch) return 'mudou';
    const carimbo = admin.firestore.FieldValue.serverTimestamp();
    tx.update(col.doc(proximoId), { ...mov.patch, updatedAt: carimbo });
    tx.update(col.doc(contrato.id), { proximoMovido: mov.movido, updatedAt: carimbo });
    if (lead) {
      gravarResumo(tx, leadRef, mov.leadPatch);
      if (!contrato.proximoMovido) {
        tx.set(colecaoDaAcademia(tenantId, PATHS.INTERACOES).doc(), interacao(lead, `O contrato em uso continua trancado.${mov.frase}`, carimbo));
      }
      gravarRegistro(tx, tenantId, [registroDoContrato({
        acao: 'moverProximo', lead, appUser: appUserDoSistema, contract: proximo, contractPatch: mov.patch,
        motivo: 'O contrato em uso continua trancado',
      })], carimbo);
    }
    return 'empurrado';
  });
}

// Uma academia: primeiro os marcados que começam, depois as voltas (o
// marcado que a tarefa perdeu e cuja volta também passou volta na mesma rodada),
// e por último o próximo contrato de quem continua trancado.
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
    const r = await tentar(() => iniciarUm(tenantId, d.id, { hojeDia, agora }));
    if (r === 'trancado') conta.trancados += 1;
    if (r === 'desmarcado') conta.desmarcados += 1;
  }
  const voltas = await contratos.where('voltaDia', '<=', hojeDia).get();
  for (const d of voltas.docs) {
    if (d.data().status !== CONTRACT_STATUS.TRANCADO) continue;
    if ((await tentar(() => voltarUm(tenantId, d.id, { hojeDia, agora }))) === 'reativado') conta.reativados += 1;
  }
  const chegando = await contratos
    .where('startsAt', '>=', instanteDeBrasilia(hojeDia, '00:00'))
    .where('startsAt', '<', instanteDeBrasilia(somarDias(hojeDia, 2), '00:00'))
    .get();
  for (const d of chegando.docs) {
    if ((await tentar(() => empurrarUm(tenantId, d.id, { hojeDia, agora }))) === 'empurrado') conta.empurrados = (conta.empurrados || 0) + 1;
  }
  return conta;
}

export const comTrancamento = (t) => hasModule(t, MODULES.FALTOSOS) && t?.status !== 'archived';

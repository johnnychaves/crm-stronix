// As gravações do Financeiro do cliente depois da venda (spec
// 2026-11-29-financeiro-do-cliente, seções 3 a 5): receber, desfazer o
// recebimento e cancelar a parcela. Cada uma é uma transação que relê o título
// e recusa quando ele mudou de situação (um recebimento em outra aba, por
// exemplo). As chaves gravadas são as que a regra de stronix_titulos aceita
// (titulosRules.test.js): mudou aqui, muda a regra e publica no console.
import { collection, deleteField, doc, runTransaction, serverTimestamp } from 'firebase/firestore';
import { appId, INTERACTIONS_PATH, TITULOS_PATH } from '../firebase.js';
import { FINANCEIRO_TYPE, getInteractionSecurityFields } from '../leads.js';
import { STATUS_TITULO, textoDoEstorno, textoDoRecebimento } from './titulos.js';

export const MOTIVO_CONTRATO_CANCELADO = 'Contrato cancelado';
export const MOTIVO_RECEBIMENTO_DESFEITO = 'Recebimento desfeito';

const colecao = (db, path) => collection(db, 'artifacts', appId, 'public', 'data', path);
const tituloRef = (db, id) => doc(db, 'artifacts', appId, 'public', 'data', TITULOS_PATH, id);
const recusa = (code, message) => Object.assign(new Error(message), { code });

// O que o cancelamento grava no título, pelo gestor ou junto com o contrato.
export const cancelamentoDoTitulo = ({ motivo, appUser }) => ({
  status: STATUS_TITULO.CANCELADO,
  cancelamento: { motivo, porId: appUser?.id ?? null, porNome: appUser?.name ?? null, em: serverTimestamp() },
});

// A linha do tempo do recebimento e do recebimento desfeito. Não mexe no lead:
// pagar não é contato com a pessoa.
const interacao = ({ lead, appUser, text, tituloId }) => ({
  leadId: lead.id,
  consultantName: appUser?.name || null,
  ...getInteractionSecurityFields(lead, appUser),
  actorId: appUser?.id || null,
  actorAuthUid: appUser?.authUid || null,
  text,
  type: FINANCEIRO_TYPE,
  tituloId,
  createdAt: serverTimestamp(),
});

// Recebe o título. `recebimento` já passou pelo planoDoRecebimento. Recebendo
// menos que o título, cria o restante e aponta para ele (restanteId), para o
// Desfazer achar o restante dentro da própria transação.
export async function receberTitulo({ db, lead, appUser, titulo, recebimento }) {
  const ref = tituloRef(db, titulo.id);
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    const atual = snap.exists() ? snap.data() : null;
    if (!atual || atual.status !== STATUS_TITULO.ABERTO) throw recusa('nao-aberto', 'Essa parcela não está mais em aberto.');
    if (recebimento.valorCentavos > atual.valorCentavos) throw recusa('valor', 'O valor recebido passa do valor da parcela.');
    const restanteCentavos = atual.valorCentavos - recebimento.valorCentavos;
    const restanteRef = restanteCentavos > 0 ? doc(colecao(db, TITULOS_PATH)) : null;
    tx.update(ref, {
      status: STATUS_TITULO.PAGO,
      recebimento: {
        valorCentavos: recebimento.valorCentavos,
        forma: recebimento.forma,
        vezesCartao: recebimento.vezesCartao ?? null,
        data: recebimento.data,
        porId: appUser?.id ?? null,
        porNome: appUser?.name ?? null,
        registradoEm: serverTimestamp(),
        restanteId: restanteRef ? restanteRef.id : null,
      },
    });
    if (restanteRef) {
      tx.set(restanteRef, {
        tenantId: appId,
        leadId: atual.leadId,
        contratoId: atual.contratoId,
        rotulo: 'Restante',
        ordem: atual.ordem,
        valorCentavos: restanteCentavos,
        vencimento: recebimento.vencimentoRestante,
        status: STATUS_TITULO.ABERTO,
        restanteDe: titulo.id,
        criadoPorId: appUser?.id ?? null,
        criadoPorNome: appUser?.name ?? null,
        criadoEm: serverTimestamp(),
      });
    }
    tx.set(doc(colecao(db, INTERACTIONS_PATH)), interacao({
      lead,
      appUser,
      tituloId: titulo.id,
      text: textoDoRecebimento({
        rotulo: atual.rotulo,
        valorCentavos: recebimento.valorCentavos,
        forma: recebimento.forma,
        vezesCartao: recebimento.vezesCartao,
        restanteCentavos,
        vencimentoRestante: recebimento.vencimentoRestante,
      }),
    }));
  });
}

// Desfaz o recebimento (só o gestor): o título volta a aberto com o valor de
// antes, e o recebimento desfeito vai para `estornos`, com a hora em texto ISO,
// porque o Firestore não aceita a hora do servidor dentro de lista. O restante
// ainda em aberto é cancelado junto; o restante já pago recusa o desfazer.
export async function desfazerRecebimento({ db, lead, appUser, titulo, motivo }) {
  const ref = tituloRef(db, titulo.id);
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    const atual = snap.exists() ? snap.data() : null;
    if (!atual || atual.status !== STATUS_TITULO.PAGO) throw recusa('nao-pago', 'Essa parcela não está mais paga.');
    const restanteId = atual.recebimento?.restanteId || null;
    const restanteRef = restanteId ? tituloRef(db, restanteId) : null;
    const restanteSnap = restanteRef ? await tx.get(restanteRef) : null;
    const restante = restanteSnap?.exists() ? restanteSnap.data() : null;
    if (restante?.status === STATUS_TITULO.PAGO) throw recusa('restante-pago', 'Desfaça antes o recebimento do restante.');
    tx.update(ref, {
      status: STATUS_TITULO.ABERTO,
      recebimento: deleteField(),
      estornos: [
        ...(atual.estornos || []),
        { motivo, porId: appUser?.id ?? null, porNome: appUser?.name ?? null, em: new Date().toISOString(), recebimento: atual.recebimento },
      ],
    });
    if (restante?.status === STATUS_TITULO.ABERTO) {
      tx.update(restanteRef, cancelamentoDoTitulo({ motivo: MOTIVO_RECEBIMENTO_DESFEITO, appUser }));
    }
    tx.set(doc(colecao(db, INTERACTIONS_PATH)), interacao({
      lead,
      appUser,
      tituloId: titulo.id,
      text: textoDoEstorno({ rotulo: atual.rotulo, valorCentavos: atual.recebimento?.valorCentavos ?? atual.valorCentavos, motivo }),
    }));
  });
}

// Cancela uma parcela em aberto (só o gestor), com o motivo.
export async function cancelarTitulo({ db, appUser, titulo, motivo }) {
  const ref = tituloRef(db, titulo.id);
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists() || snap.data().status !== STATUS_TITULO.ABERTO) throw recusa('nao-aberto', 'Essa parcela não está mais em aberto.');
    tx.update(ref, cancelamentoDoTitulo({ motivo, appUser }));
  });
}

// src/lib/financeiro/comprovantesWrites.js
// A busca do comprovante de um título e o "Gerar comprovante" de um
// recebimento feito antes do comprovante (Financeiro C, PR 2; spec
// 2026-12-01-financeiro-c, Parte 2). A gravação do comprovante no Receber e o
// cancelamento no Desfazer moram no titulosWrites.js, porque são da mesma
// transação do título. As chaves são as que a regra de stronix_comprovantes
// aceita (comprovantesRules.test.js).
import { collection, doc, getDocs, query, runTransaction, serverTimestamp, where } from 'firebase/firestore';
import { appId, COMPROVANTES_PATH, TITULOS_PATH } from '../firebase.js';
import { comprovanteDoRecebimento, idDoComprovanteGerado, STATUS_COMPROVANTE } from './comprovante.js';
import { STATUS_TITULO } from './titulos.js';
import { ehFit, FIT_NAO_MEXE } from './fit.js';

const colecao = (db) => collection(db, 'artifacts', appId, 'public', 'data', COMPROVANTES_PATH);
const recusa = (code, message) => Object.assign(new Error(message), { code });
const ISO_RE = /^\d{4}-\d{2}-\d{2}$/;

// O comprovante válido do título, com o id, ou null. É um array-contains num
// campo só, que o índice automático do Firestore cobre; com "Só os dele" no
// Financeiro (`dono`), vai junto o donoAuthUid (índice composto).
export async function buscarComprovanteDoTitulo({ db, tituloId, dono = null }) {
  const snap = await getDocs(query(colecao(db), ...(dono ? [where('donoAuthUid', '==', dono)] : []), where('tituloIds', 'array-contains', tituloId)));
  const validos = snap.docs.map((d) => ({ id: d.id, ...d.data() })).filter((c) => c.status === STATUS_COMPROVANTE.VALIDO);
  return validos[0] ?? null;
}

// Cria o comprovante de um título já pago, com os dados do recebimento gravado,
// e o devolve com o id. A transação relê o título: pago, do mesmo cliente e
// com a forma e a data do recebimento. O id sai do título
// (idDoComprovanteGerado): duas abas lendo o mesmo documento na transação
// caem nele, e a segunda devolve o que a primeira criou. Se ele já existe
// cancelado (o título foi gerado, desfeito e recebido de novo por um caminho
// que não gravou comprovante, como uma aba com o código de antes), o novo
// fica com id automático: depois do Desfazer o título não está pago, e o
// Receber de agora sempre grava o próprio comprovante.
export async function gerarComprovante({ db, lead, titulo, plano = null }) {
  const tituloRef = doc(db, 'artifacts', appId, 'public', 'data', TITULOS_PATH, titulo.id);
  const fixo = doc(db, 'artifacts', appId, 'public', 'data', COMPROVANTES_PATH, idDoComprovanteGerado(titulo.id));
  let comprovante = null;
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(tituloRef);
    const existente = await tx.get(fixo);
    const atual = snap.exists() ? snap.data() : null;
    if (!atual || atual.status !== STATUS_TITULO.PAGO || !atual.recebimento) throw recusa('nao-pago', 'Essa parcela não está mais paga.');
    if (lead?.id && atual.leadId !== lead.id) throw recusa('outro-lead', 'Essa parcela é de outro cliente.');
    if (ehFit(atual)) throw recusa('fit', FIT_NAO_MEXE);
    if (!atual.recebimento.forma || !ISO_RE.test(atual.recebimento.data || '')) throw recusa('invalido', 'Esse recebimento não tem os dados do comprovante.');
    if (existente.exists() && existente.data().status === STATUS_COMPROVANTE.VALIDO) {
      comprovante = { id: fixo.id, ...existente.data() };
      return;
    }
    const ref = existente.exists() ? doc(colecao(db)) : fixo;
    const dados = comprovanteDoRecebimento({ id: ref.id, tenantId: appId, lead, plano, titulo: { id: titulo.id, ...atual } });
    tx.set(ref, { ...dados, criadoEm: serverTimestamp() });
    comprovante = { id: ref.id, ...dados };
  });
  return comprovante;
}

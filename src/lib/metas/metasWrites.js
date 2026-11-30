// A gravação das Metas da academia (spec 2026-11-29-comissao-no-contrato-e-
// metas). O documento do mês é regravado inteiro numa transação, que lê a lista
// de agora: duas abas salvando juntas não perdem meta. As chaves são as que a
// regra de stronix_metas aceita (metasRules.test.js): mudou aqui, muda a regra
// e publica no console.
import { doc, runTransaction, serverTimestamp } from 'firebase/firestore';
import { appId, METAS_PATH } from '../firebase.js';
import { aplicarMeta } from './metas.js';

const docDoMes = (db, mes) => doc(db, 'artifacts', appId, 'public', 'data', METAS_PATH, mes);
const gravado = (mes, metas, appUser) => ({
  tenantId: appId,
  mes,
  metas,
  atualizadoPorId: appUser?.id ?? null,
  atualizadoEm: serverTimestamp(),
});

// Cria ou troca uma meta do mês. `meta` já passou pelo metaParaGravar.
export async function salvarMeta({ db, mes, meta, appUser }) {
  const ref = docDoMes(db, mes);
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    const atuais = snap.exists() ? snap.data().metas || [] : [];
    tx.set(ref, gravado(mes, aplicarMeta(atuais, meta), appUser));
  });
}

// Grava no mês aberto as metas copiadas do anterior (copiarMetas). Recusa o mês
// que ganhou metas em outra aba enquanto isso.
export async function copiarMesAnterior({ db, mes, metas, appUser }) {
  const ref = docDoMes(db, mes);
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    if (snap.exists() && (snap.data().metas || []).length > 0) {
      throw Object.assign(new Error('Este mês já tem metas.'), { code: 'mes-com-metas' });
    }
    tx.set(ref, gravado(mes, metas, appUser));
  });
}

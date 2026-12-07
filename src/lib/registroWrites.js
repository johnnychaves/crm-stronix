// Põe as linhas do Registro geral no lote ou na transação da mudança. Só com o
// Stronix 2.0: sem o módulo, a regra recusaria a linha e derrubaria a mudança.
// A forma de cada linha sai do registro.js.
import { collection, doc, serverTimestamp } from 'firebase/firestore';
import { appId, REGISTRO_PATH } from './firebase.js';
import { hasModule, MODULES } from './modules.js';

export const registroLigado = (appUser) => hasModule(appUser?.tenantModules, MODULES.FALTOSOS);

const docDoRegistro = (linha) => ({ ...linha, tenantId: appId, em: serverTimestamp() });
const novaRef = (db) => doc(collection(db, 'artifacts', appId, 'public', 'data', REGISTRO_PATH));

// `escritor` é o writeBatch ou a transação (os dois têm set). Linhas null
// (pessoa sem login vinculado, tipo sem mudança) ficam de fora.
export function gravarRegistro(escritor, db, appUser, linhas) {
  if (!registroLigado(appUser)) return 0;
  let n = 0;
  for (const linha of [].concat(linhas || [])) {
    if (!linha) continue;
    escritor.set(novaRef(db), docDoRegistro(linha));
    n += 1;
  }
  return n;
}

// A linha como operação do commitOpsInChunks (funnels.js), para quem grava em
// lotes, como o Migrar leads. null sem o módulo ou sem linha.
export function opDoRegistro(db, appUser, linha) {
  if (!linha || !registroLigado(appUser)) return null;
  return { ref: novaRef(db), data: docDoRegistro(linha), set: true };
}

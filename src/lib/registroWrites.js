// Põe as linhas do Registro geral no lote ou na transação da mudança, em toda
// academia (no Stronilead desde 11/12/2026). Sem o Stronix 2.0 as linhas do
// trancamento ficam de fora: o Stronilead não tranca contrato. A forma de cada
// linha sai do registro.js.
import { collection, doc, serverTimestamp } from 'firebase/firestore';
import { appId, REGISTRO_PATH } from './firebase.js';
import { hasModule, MODULES } from './modules.js';
import { ehDoTrancamento } from './registro.js';

const gestao = (appUser) => hasModule(appUser?.tenantModules, MODULES.FALTOSOS);
// A linha que vai para o registro desta academia (null quando fica de fora).
const vale = (appUser, linha) => (linha && (gestao(appUser) || !ehDoTrancamento(linha.tipo)) ? linha : null);

const docDoRegistro = (linha) => ({ ...linha, tenantId: appId, em: serverTimestamp() });
const novaRef = (db) => doc(collection(db, 'artifacts', appId, 'public', 'data', REGISTRO_PATH));

// `escritor` é o writeBatch ou a transação (os dois têm set). Linhas null
// (pessoa sem login vinculado, tipo sem mudança) ficam de fora.
export function gravarRegistro(escritor, db, appUser, linhas) {
  let n = 0;
  for (const linha of [].concat(linhas || [])) {
    if (!vale(appUser, linha)) continue;
    escritor.set(novaRef(db), docDoRegistro(linha));
    n += 1;
  }
  return n;
}

// A linha como operação do commitOpsInChunks (funnels.js), para quem grava em
// lotes, como o Migrar leads. null sem linha.
export function opDoRegistro(db, appUser, linha) {
  if (!vale(appUser, linha)) return null;
  return { ref: novaRef(db), data: docDoRegistro(linha), set: true };
}

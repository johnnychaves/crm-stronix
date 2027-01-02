// A gravação da chave das Pesquisas (src/lib/pesquisasLoja.js). A regra é a
// geral de stronix_config: a configuração que não está na lista do podeConfig
// só o gestor grava.
import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { appId, CONFIG_PATH } from './firebase.js';
import { CONFIG_PESQUISAS_ID } from './pesquisasLoja.js';

export async function ligarPesquisas({ db, ligar, appUser }) {
  await setDoc(
    doc(db, 'artifacts', appId, 'public', 'data', CONFIG_PATH, CONFIG_PESQUISAS_ID),
    { ligada: Boolean(ligar), atualizadoPorId: appUser?.id ?? null, atualizadoEm: serverTimestamp() },
    { merge: true },
  );
}

// A gravação da configuração do Financeiro (spec 2026-12-01-financeiro-c): um
// campo por vez, com merge, em stronix_config/financeiro. A regra é a geral de
// stronix_config (só o gestor grava), sem trava de chave. Quem confere o valor
// é o problemaDoCampo, aqui e na tela.
import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { appId, CONFIG_FINANCEIRO_ID, CONFIG_PATH } from '../firebase.js';
import { patchDaConfig, problemaDoCampo } from './config.js';

export async function gravarConfigFinanceiro({ db, campo, valor, appUser }) {
  const problema = problemaDoCampo(campo, valor);
  if (problema) throw Object.assign(new Error(problema), { code: 'invalido' });
  await setDoc(
    doc(db, 'artifacts', appId, 'public', 'data', CONFIG_PATH, CONFIG_FINANCEIRO_ID),
    { ...patchDaConfig(campo, valor), atualizadoPorId: appUser?.id ?? null, atualizadoEm: serverTimestamp() },
    { merge: true },
  );
}

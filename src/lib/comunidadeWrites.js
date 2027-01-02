// As gravações da Comunidade que saem do navegador do gestor: a chave da Loja e
// a meta de cada mês, em stronix_config/comunidade (a regra geral de
// stronix_config já deixa só o gestor gravar). O nome tirado e a autorização do
// responsável vão pelo servidor (api/_comunidade.js).
import { doc, runTransaction, serverTimestamp, setDoc } from 'firebase/firestore';
import { appId, CONFIG_PATH } from './firebase.js';
import { CONFIG_COMUNIDADE_ID, mesValido, metaParaGravar, problemaDaMeta } from './comunidade/config.js';

export const configDaComunidadeRef = (db) => doc(db, 'artifacts', appId, 'public', 'data', CONFIG_PATH, CONFIG_COMUNIDADE_ID);
const quem = (appUser) => ({ atualizadoPorId: appUser?.id ?? null, atualizadoEm: serverTimestamp() });

export async function ligarComunidade({ db, ligar, appUser }) {
  const ref = configDaComunidadeRef(db);
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    if ((snap.exists() && snap.data().ligada === true) === Boolean(ligar)) return;
    tx.set(ref, { ligada: Boolean(ligar), ...quem(appUser) }, { merge: true });
  });
}

// O merge junta os mapas, então as metas dos outros meses ficam como estão.
export async function salvarMeta({ db, mes, alvo, premio, appUser }) {
  const problema = mesValido(mes) ? problemaDaMeta({ alvo, premio }) : { campo: 'alvo', texto: 'Mês inválido.' };
  if (problema) throw Object.assign(new Error(problema.texto), { code: 'invalido', campo: problema.campo });
  await setDoc(configDaComunidadeRef(db), { metas: { [mes]: metaParaGravar({ alvo, premio }) }, ...quem(appUser) }, { merge: true });
}

// As gravações do Clube de recompensas que saem do navegador: a chave da Loja,
// as configurações e os prêmios. Pontos, códigos e Pix só o servidor grava
// (api/_clubeDados.js). As regras estão no firestore.rules, e o
// clubeRules.test.js as compara com o que sai daqui.
import { collection, doc, runTransaction, serverTimestamp, setDoc } from 'firebase/firestore';
import { appId, CONFIG_PATH } from './firebase.js';
import { CLUBE_PATHS } from './clube/caminhos.js';
import { CONFIG_CLUBE_ID, desdeAoLigar } from './clube/config.js';

const base = (db, ...p) => doc(db, 'artifacts', appId, 'public', 'data', ...p);
const configRef = (db) => base(db, CONFIG_PATH, CONFIG_CLUBE_ID);
const quem = (appUser) => ({ atualizadoPorId: appUser?.id ?? null, atualizadoEm: serverTimestamp() });

// Ligar guarda o dia em que a contagem começa; desligar guarda o dia em que
// parou, para religar por engano não zerar nada (desdeAoLigar). Só o gestor.
export async function ligarClube({ db, ligar, appUser, hojeDia }) {
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(configRef(db));
    const dados = snap.exists() ? snap.data() : null;
    if ((dados?.ligada === true) === Boolean(ligar)) return;
    const chave = ligar
      ? { ligada: true, desde: desdeAoLigar(dados, hojeDia), desligadaEm: null }
      : { ligada: false, desligadaEm: hojeDia };
    tx.set(configRef(db), { ...chave, ...quem(appUser) }, { merge: true });
  });
}

// Um pedaço da configuração por vez: { ganhos: { emDia: { ligada: true } } }.
// O merge do Firestore junta os mapas, então o resto fica como está.
export async function salvarConfigDoClube({ db, patch, appUser }) {
  await setDoc(configRef(db), { ...patch, ...quem(appUser) }, { merge: true });
}

// `campos` é o que mudou (camposDoPremio): o estoque só vai quando a pessoa
// mexeu nele, porque o servidor o acerta a cada troca.
export async function salvarPremio({ db, id = null, campos, appUser }) {
  const ref = id ? base(db, CLUBE_PATHS.PREMIOS, id) : doc(collection(db, 'artifacts', appId, 'public', 'data', CLUBE_PATHS.PREMIOS));
  await setDoc(ref, { ...campos, ...quem(appUser) }, { merge: true });
  return ref.id;
}

// Tirar do clube guarda a marca, sem apagar: o código que já foi trocado
// continua valendo, e o prêmio pronto não volta sozinho.
export async function excluirPremio({ db, id, appUser }) {
  await setDoc(base(db, CLUBE_PATHS.PREMIOS, id), { excluido: true, ...quem(appUser) }, { merge: true });
}

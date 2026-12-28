// Gravação da configuração do Cadastro obrigatório (`stronix_config/cadastro`).
// Só o gestor grava: é a regra geral de `stronix_config`.
import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { appId, CONFIG_PATH } from './firebase.js';
import { CONFIG_CADASTRO_ID, SUGESTAO } from './cadastroObrigatorio.js';

function gravar({ db, appUser }, patch) {
  return setDoc(doc(db, 'artifacts', appId, 'public', 'data', CONFIG_PATH, CONFIG_CADASTRO_ID), {
    ...patch,
    atualizadoPorId: appUser?.id ?? null,
    atualizadoEm: serverTimestamp(),
  }, { merge: true });
}

// `quem` é 'lead' ou 'cliente'. Só a chave mudada vai, para dois gestores
// mexendo em campos diferentes não se apagarem.
export const marcarCampo = (ctx, { quem, id, valor }) => gravar(ctx, { [quem]: { [id]: valor === true } });

// A lista inteira de uma vez: a sugerida, ou a de antes quando a pessoa desfaz.
export const gravarLista = (ctx, { lead, cliente } = SUGESTAO) => gravar(ctx, { lead: { ...lead }, cliente: { ...cliente } });

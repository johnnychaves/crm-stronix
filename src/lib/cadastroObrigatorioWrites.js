// Gravação da configuração do Cadastro obrigatório (`stronix_config/cadastro`).
// A regra do Firestore pede `cfg.crm`.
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

export const ligarCadastro = (ctx, ligada) => gravar(ctx, { ligada: ligada === true });

// `quem` é 'lead' ou 'cliente'. Só a chave mudada vai, para dois gestores
// mexendo em campos diferentes não se apagarem.
export const marcarCampo = (ctx, { quem, id, valor }) => gravar(ctx, { [quem]: { [id]: valor === true } });

export const voltarParaSugestao = (ctx) => gravar(ctx, { lead: { ...SUGESTAO.lead }, cliente: { ...SUGESTAO.cliente } });

// Guardar, abrir e tirar o arquivo de uma conta a pagar. O arquivo sobe primeiro
// e a conta aponta para ele numa transação; se a conta não aceita, ele é apagado,
// para não sobrar solto. Erro daqui nunca leva nome de arquivo nem descrição.
import { doc, runTransaction } from 'firebase/firestore';
import { deleteObject, getDownloadURL, ref, uploadBytes } from 'firebase/storage';
import { appId, CONTAS_PAGAR_PATH, storage } from '../firebase.js';
import { anexosDa, caminhoDoAnexo, caminhoServe, montarAnexo, problemaDeAnexar, problemaDoArquivo } from './anexos.js';

const contaRef = (db, id) => doc(db, 'artifacts', appId, 'public', 'data', CONTAS_PAGAR_PATH, id);
const recusa = (code, message) => Object.assign(new Error(message), { code });

async function apagarArquivo(path) {
  try {
    await deleteObject(ref(storage, path));
  } catch (e) {
    // O arquivo que ficou para trás não aparece para ninguém: a conta já não aponta para ele.
    if (e?.code !== 'storage/object-not-found') console.error('Contas a pagar: o arquivo não foi apagado', e?.code);
  }
}

export async function anexarNaConta({ db, appUser, conta, arquivo, tipo, agora = Date.now() }) {
  const problema = problemaDeAnexar(conta) || problemaDoArquivo(arquivo);
  if (problema) throw recusa('invalido', problema);
  const id = crypto.randomUUID();
  const path = caminhoDoAnexo({ tenantId: appId, contaId: conta.id, id, contentType: arquivo.type });
  const item = montarAnexo({ id, tipo, arquivo, path, agora, quem: { porId: appUser?.id ?? null, porNome: appUser?.name ?? null } });
  await uploadBytes(ref(storage, path), arquivo, { contentType: arquivo.type });
  try {
    await runTransaction(db, async (tx) => {
      const alvo = contaRef(db, conta.id);
      const snap = await tx.get(alvo);
      const naHora = snap.exists() ? snap.data() : null;
      const recusado = problemaDeAnexar(naHora);
      if (recusado) throw recusa('invalido', recusado);
      tx.update(alvo, { anexos: [...anexosDa(naHora), item] });
    });
  } catch (e) {
    await apagarArquivo(path);
    throw e;
  }
  return item;
}

// O arquivo que vai junto de uma conta já gravada: se ele não sobe, a gravação da
// conta continua valendo, e a pessoa fica sabendo.
export async function anexarOuAvisar({ toast, aviso, ...pedido }) {
  try {
    await anexarNaConta(pedido);
  } catch (e) {
    console.error('Contas a pagar: o arquivo não subiu', e?.code);
    toast.error(aviso);
  }
}

export async function tirarAnexo({ db, conta, anexo }) {
  await runTransaction(db, async (tx) => {
    const alvo = contaRef(db, conta.id);
    const snap = await tx.get(alvo);
    const atuais = anexosDa(snap.exists() ? snap.data() : null);
    const ficam = atuais.filter((a) => a.id !== anexo.id);
    if (ficam.length === atuais.length) return;
    tx.update(alvo, { anexos: ficam });
  });
  if (caminhoServe({ tenantId: appId, contaId: conta.id, path: anexo.path })) await apagarArquivo(anexo.path);
}

// A aba abre no clique, antes de o endereço chegar, senão o navegador a bloqueia.
export async function abrirAnexo({ conta, anexo }) {
  if (!caminhoServe({ tenantId: appId, contaId: conta.id, path: anexo.path })) throw recusa('invalido', 'Esse arquivo não pôde ser aberto.');
  const aba = window.open('', '_blank');
  try {
    const url = await getDownloadURL(ref(storage, anexo.path));
    if (aba && !aba.closed) {
      aba.opener = null;
      aba.location.replace(url);
    } else {
      window.location.assign(url);
    }
  } catch (e) {
    if (aba && !aba.closed) aba.close();
    throw e;
  }
}

// A gravação dos modelos de contrato. O documento do modelo guarda o rascunho
// (nome e blocos) e o número da última versão publicada; publicar grava a
// versão nova num documento que ninguém edita nem apaga, na mesma transação
// que sobe o número. Quem assinou fica com a versão que assinou.
//
// As chaves são as que a regra aceita (contratoModelosRules.test.js): mudou
// aqui, muda a regra e publica no console antes do merge.
import { collection, doc, runTransaction, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { appId, CONTRATO_MODELOS_PATH, CONTRATO_MODELO_VERSOES_PATH } from '../firebase.js';
import { documentoVazio, normalizarBlocos, NOME_MAX } from './documento.js';

export const ORIGENS = Object.freeze(['branco', 'word', 'pdf', 'texto', 'copia']);
// O Firestore aceita até 1 MB por documento; o texto de um contrato longo
// fica muito abaixo disso. A trava deixa folga para as outras chaves.
export const TAMANHO_MAX = 700000;

const base = (db) => [db, 'artifacts', appId, 'public', 'data'];
const refDoModelo = (db, id) => doc(...base(db), CONTRATO_MODELOS_PATH, id);
export const idDaVersao = (modeloId, versao) => `${modeloId}_${versao}`;
const refDaVersao = (db, modeloId, versao) => doc(...base(db), CONTRATO_MODELO_VERSOES_PATH, idDaVersao(modeloId, versao));

const erro = (mensagem, code) => Object.assign(new Error(mensagem), { code });

// O que impede gravar (texto para a tela) ou null. Publicar pede texto.
export function problemaDoModelo({ nome, blocos }, { publicar = false } = {}) {
  const n = String(nome ?? '').trim();
  if (!n) return 'Dê um nome ao modelo.';
  if (n.length > NOME_MAX) return `O nome passa de ${NOME_MAX} letras.`;
  if (publicar && documentoVazio(blocos)) return 'O modelo está sem texto.';
  if (JSON.stringify(blocos || []).length > TAMANHO_MAX) return 'O texto ficou grande demais para um modelo. Divida em dois.';
  return null;
}

const quem = (appUser) => ({
  atualizadoPorId: appUser?.id ?? null,
  atualizadoPorNome: appUser?.name ?? null,
});

function conferir(dados, opcoes) {
  const p = problemaDoModelo(dados, opcoes);
  if (p) throw erro(p, 'invalido');
  return { nome: String(dados.nome).trim(), blocos: normalizarBlocos(dados.blocos) };
}

// Cria o modelo em rascunho, sem versão publicada. Devolve o id.
export async function criarModelo({ db, nome, blocos, origem = 'branco', appUser }) {
  const limpo = conferir({ nome, blocos });
  const ref = doc(collection(...base(db), CONTRATO_MODELOS_PATH));
  await setDoc(ref, {
    tenantId: appId,
    ...limpo,
    versao: 0,
    alterado: true,
    origem: ORIGENS.includes(origem) ? origem : 'branco',
    arquivado: false,
    criadoPorId: appUser?.id ?? null,
    criadoEm: serverTimestamp(),
    ...quem(appUser),
    atualizadoEm: serverTimestamp(),
    publicadoEm: null,
  });
  return ref.id;
}

// Grava o rascunho. A versão publicada não muda: quem já recebeu ou assinou
// segue com ela até a próxima publicação.
export async function salvarModelo({ db, id, nome, blocos, appUser }) {
  const limpo = conferir({ nome, blocos });
  await updateDoc(refDoModelo(db, id), { ...limpo, alterado: true, ...quem(appUser), atualizadoEm: serverTimestamp() });
}

// Publica o texto do editor como a versão seguinte. Devolve o número dela.
export async function publicarVersao({ db, id, nome, blocos, appUser }) {
  const limpo = conferir({ nome, blocos }, { publicar: true });
  const ref = refDoModelo(db, id);
  return runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists()) throw erro('Esse modelo foi apagado em outra aba.', 'nao-existe');
    const versao = (Number.isInteger(snap.data().versao) ? snap.data().versao : 0) + 1;
    tx.set(refDaVersao(db, id, versao), {
      tenantId: appId,
      modeloId: id,
      versao,
      ...limpo,
      publicadoPorId: appUser?.id ?? null,
      publicadoPorNome: appUser?.name ?? null,
      publicadoEm: serverTimestamp(),
    });
    tx.update(ref, {
      ...limpo,
      versao,
      alterado: false,
      publicadoEm: serverTimestamp(),
      ...quem(appUser),
      atualizadoEm: serverTimestamp(),
    });
    return versao;
  });
}

export async function arquivarModelo({ db, id, arquivado, appUser }) {
  await updateDoc(refDoModelo(db, id), { arquivado: Boolean(arquivado), ...quem(appUser), atualizadoEm: serverTimestamp() });
}

// Só o modelo que nunca foi publicado se apaga; o publicado se arquiva, porque
// pode haver contrato enviado com ele.
export async function apagarModelo({ db, id }) {
  const ref = refDoModelo(db, id);
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists()) return;
    if ((snap.data().versao || 0) > 0) throw erro('Esse modelo já foi publicado. Arquive no lugar de apagar.', 'publicado');
    tx.delete(ref);
  });
}

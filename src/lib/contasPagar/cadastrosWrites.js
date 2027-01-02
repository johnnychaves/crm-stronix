// As gravações dos cadastros do Contas a pagar: as contas que se repetem, os
// fornecedores e as categorias. Nada se apaga, só se desliga, porque as contas
// já lançadas apontam para eles. As chaves são as que a regra aceita
// (contasPagarRules.test.js).
import { collection, doc, runTransaction, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { appId, CONFIG_CONTAS_PAGAR_ID, CONFIG_PATH, CONTAS_PAGAR_PATH, FORNECEDORES_PATH, PAGAR_RECORRENTES_PATH } from '../firebase.js';
import { CATEGORIAS, LIMITES_DA_CONTA } from './contas.js';
import { camposDoFornecedor, problemaDoFornecedor } from './fornecedores.js';
import { camposDoModelo, contaDoModelo, geradoAoLigar, idDaRecorrente, mesesParaCriar, problemaDoModelo, terminou } from './recorrentes.js';

const caminho = (...p) => ['artifacts', appId, 'public', 'data', ...p];
const recusa = (code, message) => Object.assign(new Error(message), { code });
const marca = (appUser) => ({ atualizadoEm: serverTimestamp(), atualizadoPorId: appUser?.id ?? null });

// Muda o modelo e lança os meses que passaram a poder nascer: o que foi ligado
// de novo ou o que ganhou mais tempo. Os meses em que ficou parado não nascem.
async function mudarModelo({ db, appUser, modelo, patch, hoje }) {
  await runTransaction(db, async (tx) => {
    const ref = doc(db, ...caminho(PAGAR_RECORRENTES_PATH, modelo.id));
    const snap = await tx.get(ref);
    if (!snap.exists()) throw recusa('mudou', 'Essa conta mudou. Feche e abra de novo.');
    const antes = snap.data();
    const depois = { ...antes, ...patch };
    const voltou = depois.ativo && !terminou(depois, hoje) && (!antes.ativo || terminou(antes, hoje));
    if (voltou) depois.geradoAte = geradoAoLigar(antes, hoje);
    const meses = mesesParaCriar(depois, hoje);
    const geradoAte = meses[meses.length - 1] ?? depois.geradoAte;
    tx.update(ref, { ...patch, ...(geradoAte !== antes.geradoAte ? { geradoAte } : {}), ...marca(appUser) });
    for (const mes of meses) {
      tx.set(doc(db, ...caminho(CONTAS_PAGAR_PATH, idDaRecorrente(modelo.id, mes))), {
        ...contaDoModelo(depois, modelo.id, mes, { tenantId: appId, porId: appUser?.id ?? null, porNome: appUser?.name ?? null }),
        criadoEm: serverTimestamp(),
      });
    }
  });
}

export async function editarModelo({ db, appUser, modelo, rascunho, hoje }) {
  const problema = problemaDoModelo(rascunho);
  if (problema) throw recusa('invalido', problema.texto);
  await mudarModelo({ db, appUser, modelo, patch: camposDoModelo(rascunho), hoje });
}
export const ligarModelo = ({ db, appUser, modelo, ativo, hoje }) => mudarModelo({ db, appUser, modelo, patch: { ativo }, hoje });

export async function salvarFornecedor({ db, appUser, fornecedor = null, rascunho, fornecedores }) {
  const problema = problemaDoFornecedor(rascunho, fornecedores, fornecedor?.id);
  if (problema) throw recusa('invalido', problema);
  const campos = camposDoFornecedor(rascunho);
  if (fornecedor) {
    await updateDoc(doc(db, ...caminho(FORNECEDORES_PATH, fornecedor.id)), { ...campos, ...marca(appUser) });
    return;
  }
  await setDoc(doc(collection(db, ...caminho(FORNECEDORES_PATH))), {
    tenantId: appId, ...campos, ativo: true, criadoPorId: appUser?.id ?? null, criadoEm: serverTimestamp(),
  });
}
export const ligarFornecedor = ({ db, appUser, fornecedor, ativo }) => updateDoc(doc(db, ...caminho(FORNECEDORES_PATH, fornecedor.id)), { ativo, ...marca(appUser) });

// A lista inteira de categorias. Uma das padrão só é gravada quando mudou de nome
// ou foi desligada.
export function categoriasParaGravar(categorias) {
  const padrao = new Map(CATEGORIAS.map((c) => [c.id, c.nome]));
  return categorias.filter((c) => padrao.get(c.id) !== c.nome || !c.ativa).map(({ id, nome, ativa }) => ({ id, nome, ativa }));
}
export const novaCategoria = (nome) => ({ id: `cat-${Math.random().toString(36).slice(2, 10)}`, nome: nome.trim(), ativa: true });
export function problemaDaCategoria(nome, categorias, id = null) {
  const n = String(nome || '').trim().toLowerCase();
  if (!n) return 'Diga o nome.';
  return categorias.some((c) => c.id !== id && c.nome.toLowerCase() === n) ? 'Já existe uma categoria com esse nome.' : '';
}
export async function salvarCategorias({ db, appUser, categorias }) {
  if (categorias.length > LIMITES_DA_CONTA.categorias) throw recusa('invalido', `No máximo ${LIMITES_DA_CONTA.categorias} categorias.`);
  if (!categorias.some((c) => c.ativa)) throw recusa('invalido', 'Deixe pelo menos uma categoria ligada.');
  await setDoc(doc(db, ...caminho(CONFIG_PATH, CONFIG_CONTAS_PAGAR_ID)), { categorias: categoriasParaGravar(categorias), ...marca(appUser) }, { merge: true });
}

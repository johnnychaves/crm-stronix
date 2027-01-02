// A camada de dados do Feed da academia no app do aluno. Como o
// _coachAgendaDados.js, é o único arquivo dessas ações que conhece o
// Firestore: o _coachFeed.js (rotas) e o _coachFeedRegras.js (contas) só
// recebem objetos simples. Na migração para o Supabase, troca-se este arquivo.
// Curtidas (stronix_feed_curtidas/{postagem}_{aluno}) e vistas
// (stronix_feed_vistas/{postagem}_{aluno}) só o servidor lê e grava; os
// contadores `curtidas` e `vistas` da postagem andam juntos, na mesma transação.
import { adminDb, admin } from './_firebaseAdmin.js';
import { colecaoDaAcademia } from './_catracaBase.js';

const COL = Object.freeze({
  LEADS: 'stronix_leads',
  CONTRATOS: 'stronix_contratos',
  PLANOS: 'stronix_planos',
  POSTAGENS: 'stronix_feed_postagens',
  COMENTARIOS: 'stronix_feed_comentarios',
  CURTIDAS: 'stronix_feed_curtidas',
  VISTAS: 'stronix_feed_vistas',
  CONFIG: 'stronix_feed_config',
});
const IN_MAX = 30;
// Quem denunciou fica no comentário, para ninguém denunciar duas vezes.
export const DENUNCIAS_MAX = 100;

const col = (tenantId, nome) => colecaoDaAcademia(tenantId, nome);
const docs = (snap) => snap.docs.map((d) => ({ id: d.id, ...d.data() }));
const doSnap = (snap) => (snap?.exists ? { id: snap.id, ...snap.data() } : null);
const emPartes = (lista) => {
  const partes = [];
  for (let i = 0; i < lista.length; i += IN_MAX) partes.push(lista.slice(i, i + IN_MAX));
  return partes;
};
const idDaMarca = (postId, leadId) => `${postId}_${leadId}`;
// Lido na hora: os testes de outras ações trocam o _firebaseAdmin.js sem o `admin`.
const hora = () => admin.firestore.FieldValue.serverTimestamp();

// O aluno ({ id, name }), os contratos dele e os planos, ou { aluno: null }.
export async function lerAlunoComContratos(tenantId, leadId) {
  const [snap, contratos, planos] = await Promise.all([
    col(tenantId, COL.LEADS).doc(leadId).get(),
    col(tenantId, COL.CONTRATOS).where('leadId', '==', leadId).get().then(docs),
    col(tenantId, COL.PLANOS).get().then(docs),
  ]);
  if (!snap.exists) return { aluno: null, contratos: [], planos: [] };
  return { aluno: { id: snap.id, name: snap.data()?.name ?? null }, contratos, planos };
}

// Uma página de postagens já publicadas, da mais nova para a mais velha:
// `ate` inclusive (a primeira) ou `antesDe` exclusive (as seguintes).
export async function lerPostagensAntes(tenantId, { ate = null, antesDe = null, limite }) {
  let q = col(tenantId, COL.POSTAGENS);
  q = antesDe ? q.where('publicarEm', '<', antesDe) : q.where('publicarEm', '<=', ate);
  return docs(await q.orderBy('publicarEm', 'desc').limit(limite).get());
}

// As postagens fixadas (a Gestão deixa uma só, mas a leitura não confia nisso).
export async function lerFixadas(tenantId) {
  return docs(await col(tenantId, COL.POSTAGENS).where('fixada', '==', true).get());
}

export async function lerPostagem(tenantId, postId) {
  return doSnap(await col(tenantId, COL.POSTAGENS).doc(postId).get());
}

export async function lerPostagens(tenantId, ids) {
  if (!ids.length) return [];
  const snaps = await adminDb.getAll(...ids.map((id) => col(tenantId, COL.POSTAGENS).doc(id)));
  return snaps.map(doSnap).filter(Boolean);
}

// O WhatsApp que a academia escolheu para receber os pedidos dos produtos, ou
// null.
export async function lerWhatsappDosPedidosGravado(tenantId) {
  return doSnap(await col(tenantId, COL.CONFIG).doc('pedidos').get())?.whatsapp ?? null;
}

// O que este aluno já curtiu e já viu, entre estas postagens.
export async function lerMarcasDoAluno(tenantId, postIds, leadId) {
  if (!postIds.length) return { curtidas: new Set(), vistas: new Set() };
  const refs = (nome) => postIds.map((id) => col(tenantId, nome).doc(idDaMarca(id, leadId)));
  const [c, v] = await Promise.all([adminDb.getAll(...refs(COL.CURTIDAS)), adminDb.getAll(...refs(COL.VISTAS))]);
  const marcadas = (snaps) => new Set(snaps.map((s, i) => (s.exists ? postIds[i] : null)).filter(Boolean));
  return { curtidas: marcadas(c), vistas: marcadas(v) };
}

// Os comentários destas postagens (para contar), em consultas de 30.
export async function lerComentariosDe(tenantId, postIds) {
  const ids = [...new Set(postIds)];
  const snaps = await Promise.all(emPartes(ids).map((p) => col(tenantId, COL.COMENTARIOS).where('postId', 'in', p).get()));
  return snaps.flatMap(docs);
}

// Os comentários de uma postagem. A ordem é na rota (sem índice composto).
export async function lerComentariosDaPostagem(tenantId, postId) {
  return docs(await col(tenantId, COL.COMENTARIOS).where('postId', '==', postId).get());
}

export async function lerComentario(tenantId, id) {
  return doSnap(await col(tenantId, COL.COMENTARIOS).doc(id).get());
}

// Curte ou descurte numa transação, com o contador da postagem junto. Devolve
// { curtidas, euCurti }, ou null quando a postagem sumiu.
export async function gravarCurtida(tenantId, { postId, leadId, curtir }) {
  const postRef = col(tenantId, COL.POSTAGENS).doc(postId);
  const marcaRef = col(tenantId, COL.CURTIDAS).doc(idDaMarca(postId, leadId));
  return adminDb.runTransaction(async (tx) => {
    const [pSnap, mSnap] = await Promise.all([tx.get(postRef), tx.get(marcaRef)]);
    if (!pSnap.exists) return null;
    const antes = Math.max(0, Number(pSnap.data()?.curtidas) || 0);
    if (mSnap.exists === curtir) return { curtidas: antes, euCurti: curtir };
    if (curtir) {
      tx.set(marcaRef, { tenantId, postId, leadId, em: hora() });
      tx.update(postRef, { curtidas: antes + 1 });
      return { curtidas: antes + 1, euCurti: true };
    }
    tx.delete(marcaRef);
    tx.update(postRef, { curtidas: Math.max(0, antes - 1) });
    return { curtidas: Math.max(0, antes - 1), euCurti: false };
  });
}

// Marca como vistas as postagens que o aluno ainda não tinha visto, e soma no
// `vistas` de cada uma. Devolve quantas eram novas.
export async function gravarVistas(tenantId, { postIds, leadId }) {
  if (!postIds.length) return 0;
  const postRefs = postIds.map((id) => col(tenantId, COL.POSTAGENS).doc(id));
  const marcaRefs = postIds.map((id) => col(tenantId, COL.VISTAS).doc(idDaMarca(id, leadId)));
  return adminDb.runTransaction(async (tx) => {
    const lidos = await tx.getAll(...postRefs, ...marcaRefs);
    const posts = lidos.slice(0, postIds.length);
    const marcas = lidos.slice(postIds.length);
    let novas = 0;
    postIds.forEach((postId, i) => {
      if (!posts[i].exists || marcas[i].exists) return;
      tx.set(marcaRefs[i], { tenantId, postId, leadId, em: hora() });
      tx.update(postRefs[i], { vistas: Math.max(0, Number(posts[i].data()?.vistas) || 0) + 1 });
      novas += 1;
    });
    return novas;
  });
}

// O comentário do aluno: sai na hora (a academia oculta depois, se precisar).
export async function criarComentarioDoAluno(tenantId, { postId, texto, leadId, nome }) {
  const ref = col(tenantId, COL.COMENTARIOS).doc();
  await ref.set({
    tenantId,
    postId,
    texto,
    autor: { tipo: 'aluno', leadId, nome },
    respondeA: null,
    oculto: false,
    criadoEm: hora(),
  });
  return ref.id;
}

export async function apagarComentario(tenantId, id) {
  await col(tenantId, COL.COMENTARIOS).doc(id).delete();
}

// Uma denúncia por aluno por comentário, contada em `denuncias`, que a Gestão
// mostra. Devolve false quando o comentário sumiu.
export async function gravarDenuncia(tenantId, { comentarioId, leadId }) {
  const ref = col(tenantId, COL.COMENTARIOS).doc(comentarioId);
  return adminDb.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) return false;
    const quem = Array.isArray(snap.data()?.denunciadoPor) ? snap.data().denunciadoPor : [];
    if (quem.includes(leadId) || quem.length >= DENUNCIAS_MAX) return true;
    const depois = [...quem, leadId];
    tx.update(ref, { denunciadoPor: depois, denuncias: depois.length, denunciadoEm: hora() });
    return true;
  });
}

// ---- Aviso no celular (parte 4) ----

// As postagens que saíram desde `desde` até `ate` (a janela do aviso é curta).
export async function lerPostagensEntre(tenantId, { desde, ate }) {
  const q = col(tenantId, COL.POSTAGENS).where('publicarEm', '>', desde).where('publicarEm', '<=', ate);
  return docs(await q.get());
}

// Os contratos e os planos da academia, para saber quem vê a postagem.
export async function lerContratosEPlanos(tenantId) {
  const [contratos, planos] = await Promise.all([
    col(tenantId, COL.CONTRATOS).get().then(docs),
    col(tenantId, COL.PLANOS).get().then(docs),
  ]);
  return { contratos, planos };
}

// Marca a postagem como avisada, uma vez só: devolve a postagem relida se foi
// esta chamada que marcou, e null se outra marcou antes ou ela mudou.
export async function marcarAvisada(tenantId, postId, podeAvisar) {
  const ref = col(tenantId, COL.POSTAGENS).doc(postId);
  return adminDb.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const p = doSnap(snap);
    if (!p || !podeAvisar(p)) return null;
    tx.update(ref, { avisadaEm: hora() });
    return p;
  });
}

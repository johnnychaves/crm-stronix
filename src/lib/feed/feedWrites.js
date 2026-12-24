// A gravação do Feed pela Gestão: postar, editar, apagar e fixar, e cuidar
// dos comentários (responder como academia, ocultar e mostrar). As curtidas,
// os comentários dos alunos e os contadores (curtidas, comentariosTotal,
// vistas, avisadaEm) são só do servidor, pela ponte do app.
//
// As chaves são as que a regra aceita (feedRules.test.js): mudou aqui, muda a
// regra e publica no console antes do merge.
import { collection, deleteDoc, doc, getDocs, query, serverTimestamp, setDoc, updateDoc, where, writeBatch, Timestamp } from 'firebase/firestore';
import { appId, FEED_COMENTARIOS_PATH, FEED_CONFIG_PATH, FEED_PEDIDOS_ID, FEED_POSTAGENS_PATH } from '../firebase.js';
import { camposParaGravar, COMENTARIO_MAX, estadoDaPostagem, problemaDaPostagem, usaFotos } from './postagens.js';
import { lerWhatsappDosPedidos } from './produto.js';
import { apagarFotos, subirFotos } from './fotos.js';

const colecao = (db, path) => collection(db, 'artifacts', appId, 'public', 'data', path);
const refDaPostagem = (db, id) => doc(colecao(db, FEED_POSTAGENS_PATH), id);
const refDoComentario = (db, id) => doc(colecao(db, FEED_COMENTARIOS_PATH), id);

const erro = (mensagem, code) => Object.assign(new Error(mensagem), { code });

const atualizado = (appUser) => ({
  atualizadoPorId: appUser?.id ?? null,
  atualizadoPorNome: appUser?.name ?? null,
  atualizadoEm: serverTimestamp(),
});

const publicarEmDe = (r) => (r.quando === 'agendar' ? Timestamp.fromDate(new Date(r.publicarEm)) : serverTimestamp());

// As outras postagens fixadas, para soltar no mesmo lote (uma fixada por vez).
async function outrasFixadas(db, menosId) {
  const snap = await getDocs(query(colecao(db, FEED_POSTAGENS_PATH), where('fixada', '==', true)));
  return snap.docs.filter((d) => d.id !== menosId).map((d) => d.ref);
}

// Cria a postagem: sobe as fotos, grava o documento e, se fixada, solta a
// fixada de antes. Devolve o id. Se a gravação falhar, as fotos que subiram
// são apagadas.
export async function criarPostagem({ db, storage, appUser, rascunho, agora = Date.now() }) {
  const p = problemaDaPostagem(rascunho, agora);
  if (p) throw erro(p.texto, 'invalido');
  const ref = doc(colecao(db, FEED_POSTAGENS_PATH));
  const fotos = usaFotos(rascunho)
    ? await subirFotos({ storage, tenantId: appId, postagemId: ref.id, fotos: rascunho.fotos })
    : [];
  try {
    const lote = writeBatch(db);
    lote.set(ref, {
      tenantId: appId,
      ...camposParaGravar(rascunho, fotos),
      publicarEm: publicarEmDe(rascunho),
      criadoPorId: appUser?.id ?? null,
      criadoPorNome: appUser?.name ?? null,
      criadoEm: serverTimestamp(),
      ...atualizado(appUser),
    });
    if (rascunho.fixada) for (const r of await outrasFixadas(db, ref.id)) lote.update(r, { fixada: false });
    await lote.commit();
  } catch (e) {
    await apagarFotos({ storage, tenantId: appId, paths: fotos.map((f) => f.path) });
    throw e;
  }
  return ref.id;
}

// Grava a edição. A data de publicar só muda enquanto a postagem não saiu.
// As fotos tiradas são apagadas do Storage depois de gravar.
export async function salvarPostagem({ db, storage, appUser, postagem, rascunho, agora = Date.now() }) {
  const jaPublicada = estadoDaPostagem(postagem, agora) === 'publicada';
  const p = problemaDaPostagem(rascunho, agora, { jaPublicada });
  if (p) throw erro(p.texto, 'invalido');
  const fotos = usaFotos(rascunho)
    ? await subirFotos({ storage, tenantId: appId, postagemId: postagem.id, fotos: rascunho.fotos })
    : [];
  const novas = fotos.filter((f) => !(postagem.midia?.fotos || []).some((a) => a.path === f.path)).map((f) => f.path);
  try {
    const lote = writeBatch(db);
    const campos = { ...camposParaGravar(rascunho, fotos), ...atualizado(appUser) };
    if (!jaPublicada) campos.publicarEm = publicarEmDe(rascunho);
    lote.update(refDaPostagem(db, postagem.id), campos);
    if (rascunho.fixada && !postagem.fixada) for (const r of await outrasFixadas(db, postagem.id)) lote.update(r, { fixada: false });
    await lote.commit();
  } catch (e) {
    await apagarFotos({ storage, tenantId: appId, paths: novas });
    if (e?.code === 'not-found') throw erro('Essa postagem foi apagada em outra aba.', 'sumiu');
    throw e;
  }
  const ficaram = new Set(fotos.map((f) => f.path));
  const tiradas = (postagem.midia?.fotos || []).map((f) => f.path).filter((path) => !ficaram.has(path));
  await apagarFotos({ storage, tenantId: appId, paths: tiradas });
}

// O WhatsApp que recebe os pedidos dos produtos. Um só por academia; trocar
// vale também para as postagens que já saíram, porque o endereço se monta na
// hora em que o aluno abre o Feed. Devolve o número gravado.
export async function gravarWhatsappDosPedidos({ db, appUser, whatsapp }) {
  const numero = lerWhatsappDosPedidos(whatsapp);
  if (!numero) throw erro('Escreva o número com o DDD, como (51) 9 9999-0000.', 'invalido');
  await setDoc(doc(colecao(db, FEED_CONFIG_PATH), FEED_PEDIDOS_ID), {
    tenantId: appId,
    whatsapp: numero,
    ...atualizado(appUser),
  });
  return numero;
}

// Fixa (soltando a outra) ou solta a postagem.
export async function fixarPostagem({ db, id, fixar }) {
  const lote = writeBatch(db);
  if (fixar) for (const r of await outrasFixadas(db, id)) lote.update(r, { fixada: false });
  lote.update(refDaPostagem(db, id), { fixada: fixar === true });
  await lote.commit();
}

// Apaga a postagem, os comentários dela e as fotos. O documento sai primeiro:
// o app para de mostrar na hora, e o resto é limpeza (o comentário de
// postagem apagada nunca aparece).
export async function apagarPostagem({ db, storage, postagem }) {
  await deleteDoc(refDaPostagem(db, postagem.id));
  try {
    const snap = await getDocs(query(colecao(db, FEED_COMENTARIOS_PATH), where('postId', '==', postagem.id)));
    for (let i = 0; i < snap.docs.length; i += 400) {
      const lote = writeBatch(db);
      snap.docs.slice(i, i + 400).forEach((d) => lote.delete(d.ref));
      await lote.commit();
    }
  } catch (e) {
    console.error('feed: apagar comentários da postagem', e?.code);
  }
  await apagarFotos({ storage, tenantId: appId, paths: (postagem.midia?.fotos || []).map((f) => f.path) });
}

// A resposta da academia a um comentário: um comentário novo na postagem,
// assinado pela academia, e a marca de respondido no do aluno.
export async function responderComentario({ db, appUser, comentario, texto }) {
  const t = String(texto ?? '').trim();
  if (!t) throw erro('Escreva a resposta.', 'invalido');
  if (t.length > COMENTARIO_MAX) throw erro(`A resposta passa de ${COMENTARIO_MAX} letras.`, 'invalido');
  const lote = writeBatch(db);
  lote.set(doc(colecao(db, FEED_COMENTARIOS_PATH)), {
    tenantId: appId,
    postId: comentario.postId,
    texto: t,
    autor: { tipo: 'academia', id: appUser?.id ?? null, nome: appUser?.name ?? null },
    respondeA: { id: comentario.id, nome: comentario.autor?.nome ?? null },
    oculto: false,
    criadoEm: serverTimestamp(),
  });
  lote.update(refDoComentario(db, comentario.id), { respondido: true });
  await lote.commit();
}

// Comentário da academia sem ser resposta (a academia puxa conversa).
export async function comentarComoAcademia({ db, appUser, postId, texto }) {
  const t = String(texto ?? '').trim();
  if (!t) throw erro('Escreva o comentário.', 'invalido');
  if (t.length > COMENTARIO_MAX) throw erro(`O comentário passa de ${COMENTARIO_MAX} letras.`, 'invalido');
  await setDoc(doc(colecao(db, FEED_COMENTARIOS_PATH)), {
    tenantId: appId,
    postId,
    texto: t,
    autor: { tipo: 'academia', id: appUser?.id ?? null, nome: appUser?.name ?? null },
    respondeA: null,
    oculto: false,
    criadoEm: serverTimestamp(),
  });
}

// Oculta ou mostra de novo. O aluno não é avisado.
export async function ocultarComentario({ db, appUser, id, ocultar }) {
  await updateDoc(refDoComentario(db, id), ocultar
    ? { oculto: true, ocultoPorId: appUser?.id ?? null, ocultoPorNome: appUser?.name ?? null, ocultoEm: serverTimestamp() }
    : { oculto: false, ocultoPorId: null, ocultoPorNome: null, ocultoEm: null });
}

// Só o comentário da academia se apaga pela Gestão; o do aluno se oculta.
export async function apagarComentarioDaAcademia({ db, comentario }) {
  if (comentario?.autor?.tipo !== 'academia') throw erro('O comentário do aluno se oculta, não se apaga.', 'invalido');
  await deleteDoc(refDoComentario(db, comentario.id));
}

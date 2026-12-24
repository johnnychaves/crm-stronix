// A leitura do Feed na Gestão: as postagens e os comentários, ao vivo. `active`
// é o portão de ociosidade do App. Devolve { postagens, comentarios, pedidos,
// pronto, erro }. `pedidos` é o WhatsApp que recebe os pedidos dos produtos
// ({ whatsapp, estado: 'lendo' | 'pronto' | 'erro' }), à parte: se ele não se
// lê, o resto do Feed continua.
import { useEffect, useMemo, useState } from 'react';
import { collection, doc, limit, onSnapshot, orderBy, query } from 'firebase/firestore';
import { lerWhatsappDosPedidos } from '../lib/feed/produto.js';
import { appId, FEED_COMENTARIOS_PATH, FEED_CONFIG_PATH, FEED_PEDIDOS_ID, FEED_POSTAGENS_PATH } from '../lib/firebase.js';

const colecao = (db, path) => collection(db, 'artifacts', appId, 'public', 'data', path);
// O que a tela lê de uma vez. Passou disso, as mais velhas ficam de fora.
export const POSTAGENS_LIDAS = 200;
export const COMENTARIOS_LIDOS = 500;

const comId = (snap) => snap.docs.map((d) => ({ ...d.data({ serverTimestamps: 'estimate' }), id: d.id }));

export function useFeed({ db, active = true }) {
  const [postagens, setPostagens] = useState({ lista: null, erro: false });
  const [comentarios, setComentarios] = useState({ lista: null, erro: false });
  const [pedidos, setPedidos] = useState({ whatsapp: null, estado: 'lendo' });

  useEffect(() => {
    if (!db || !active) return undefined;
    return onSnapshot(
      query(colecao(db, FEED_POSTAGENS_PATH), orderBy('publicarEm', 'desc'), limit(POSTAGENS_LIDAS)),
      (snap) => setPostagens({ lista: comId(snap), erro: false }),
      (e) => { console.error('feed: leitura das postagens', e?.code); setPostagens({ lista: null, erro: true }); },
    );
  }, [db, active]);

  useEffect(() => {
    if (!db || !active) return undefined;
    return onSnapshot(
      query(colecao(db, FEED_COMENTARIOS_PATH), orderBy('criadoEm', 'desc'), limit(COMENTARIOS_LIDOS)),
      (snap) => setComentarios({ lista: comId(snap), erro: false }),
      (e) => { console.error('feed: leitura dos comentários', e?.code); setComentarios({ lista: null, erro: true }); },
    );
  }, [db, active]);

  useEffect(() => {
    if (!db || !active) return undefined;
    return onSnapshot(
      doc(colecao(db, FEED_CONFIG_PATH), FEED_PEDIDOS_ID),
      (snap) => setPedidos({ whatsapp: snap.exists() ? lerWhatsappDosPedidos(snap.data()?.whatsapp) : null, estado: 'pronto' }),
      (e) => { console.error('feed: leitura do WhatsApp dos pedidos', e?.code); setPedidos({ whatsapp: null, estado: 'erro' }); },
    );
  }, [db, active]);

  return useMemo(() => ({
    postagens: postagens.lista || [],
    comentarios: comentarios.lista || [],
    pedidos,
    pronto: postagens.lista !== null && comentarios.lista !== null,
    erro: postagens.erro || comentarios.erro,
  }), [postagens, comentarios, pedidos]);
}

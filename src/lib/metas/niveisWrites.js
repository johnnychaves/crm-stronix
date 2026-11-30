// A gravação dos níveis de meta da academia (spec 2026-11-29-niveis-de-meta,
// seções 1 e 5): a lista inteira em stronix_config/metas, com merge, na regra
// geral de stronix_config (o gestor grava, todo membro lê). Antes de gravar,
// relê o que está salvo e os níveis em uso nas metas de todos os meses e nas
// regras de comissão: o nível em uso não sai e não muda de ordem em relação aos
// outros em uso.
// shortcut: o nível que entra em uso numa meta salva entre a leitura e a
// gravação passa; a janela é de segundos, e a lista ainda o mantém salvo.
import { collection, doc, getDoc, getDocs, serverTimestamp, setDoc } from 'firebase/firestore';
import { appId, COMISSAO_REGRAS_PATH, CONFIG_METAS_ID, CONFIG_PATH, METAS_PATH } from '../firebase.js';
import { niveisDaAcademia, niveisEmUsoNasMetas, niveisEmUsoNasRegras, problemaDosNiveis } from './niveis.js';

const base = () => ['artifacts', appId, 'public', 'data'];

// Os níveis usados em alguma meta, de qualquer mês, ou em alguma regra de
// comissão por meta batida (spec 2026-11-29-niveis-de-meta, seção 1).
export async function lerNiveisEmUso(db) {
  const [metas, regras] = await Promise.all([
    getDocs(collection(db, ...base(), METAS_PATH)),
    getDocs(collection(db, ...base(), COMISSAO_REGRAS_PATH)),
  ]);
  return new Set([...niveisEmUsoNasMetas(metas.docs.map((d) => d.data())), ...niveisEmUsoNasRegras(regras.docs.map((d) => d.data()))]);
}

export async function salvarNiveis({ db, niveis, appUser }) {
  const lista = (niveis || []).map((n) => ({ id: n.id, nome: String(n.nome ?? '').trim() }));
  const problema = problemaDosNiveis(lista);
  if (problema) throw Object.assign(new Error(problema), { code: 'niveis-invalidos' });
  const ref = doc(db, ...base(), CONFIG_PATH, CONFIG_METAS_ID);
  const [salvo, emUso] = await Promise.all([getDoc(ref), lerNiveisEmUso(db)]);
  const antes = niveisDaAcademia(salvo.exists() ? salvo.data() : null).map((n) => n.id).filter((id) => emUso.has(id));
  const depois = lista.map((n) => n.id).filter((id) => emUso.has(id));
  if (antes.join('|') !== depois.join('|')) {
    throw Object.assign(new Error('Um nível em uso mudou de lugar ou saiu da lista. Feche e abra de novo.'), { code: 'nivel-em-uso' });
  }
  await setDoc(ref, { niveis: lista, atualizadoPorId: appUser?.id ?? null, atualizadoEm: serverTimestamp() }, { merge: true });
}

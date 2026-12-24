// O caminho do Firestore e a tabela do banco da Gestão. A lista é a mesma das
// tabelas (supabase/gestao/tabelas.js), para o tempo real saber qual tabela ouvir.
import { TABELAS } from '../../../supabase/gestao/tabelas.js';

const POR_COLECAO = new Map(TABELAS.map((t) => [t.pai ? `${t.pai}/${t.colecao}` : t.colecao, t]));

// Segmentos de uma coleção para { tabela, academia }. null fora da Gestão.
//   tenants
//   artifacts/<academia>/public/data/<coleção>
//   artifacts/<academia>/public/data/<pai>/<id do pai>/<coleção>
export function tabelaDaColecao(segs) {
  if (segs.length === 1 && segs[0] === 'tenants') {
    const t = POR_COLECAO.get('tenants');
    return t ? { tabela: t.tabela, academia: null } : null;
  }
  if (segs[0] !== 'artifacts' || segs[2] !== 'public' || segs[3] !== 'data') return null;
  if (segs.length === 5) {
    const t = POR_COLECAO.get(segs[4]);
    return t && !t.pai && !t.global ? { tabela: t.tabela, academia: segs[1] } : null;
  }
  if (segs.length === 7) {
    const t = POR_COLECAO.get(`${segs[4]}/${segs[6]}`);
    return t ? { tabela: t.tabela, academia: segs[1] } : null;
  }
  return null;
}

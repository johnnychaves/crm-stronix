// Que documentos vão para o espelho e como o caminho vira colunas.
// Mesmas regras da carga inicial (/mnt/project-files/migracao/carga/carga-inicial.mjs):
// mexeu numa, mexa na outra, senão a conferência acusa diferença.

export const EXCLUI_SEGMENTO = new Set(['_password_reset', '_ratelimit', 'asaas_events', 'tenant_payments']);
export const EXCLUI_TOPO = new Set(['stronix_interactions', 'stronix_statuses', 'stronix_sources', 'stronix_users']);

// seg: caminho do documento em pedaços (coleção, id, coleção, id...).
// Devolve o motivo da exclusão, ou null quando o documento entra. Igual à carga.
export function motivoDeExclusao(seg) {
  for (let i = 0; i < seg.length; i += 2) {
    if (EXCLUI_SEGMENTO.has(seg[i])) return seg[i];
  }
  if (EXCLUI_TOPO.has(seg[0])) return `${seg[0]} (raiz, legado)`;
  if (seg[0] === 'tenants' && (seg[2] === 'private' || seg[2] === 'invites')) return `tenants/*/${seg[2]}`;
  return null;
}

// A coleção (pai + nome) entra no espelho? pai é null na raiz.
export function colecaoEntra(pai, colecao) {
  const seg = [...(pai ? pai.split('/') : []), colecao, 'x'];
  return motivoDeExclusao(seg) === null;
}

export function colunasDoCaminho(seg) {
  const n = seg.length;
  return {
    caminho: seg.join('/'),
    colecao: seg[n - 2],
    tenant_id: (seg[0] === 'artifacts' || seg[0] === 'tenants') ? seg[1] : null,
    doc_id: seg[n - 1],
    pai: n > 2 ? seg.slice(0, -2).join('/') : null,
  };
}

// Caminho completo da coleção (o que o Firestore chama de parent + collectionId).
export const caminhoDaColecao = (pai, colecao) => (pai ? `${pai}/${colecao}` : colecao);

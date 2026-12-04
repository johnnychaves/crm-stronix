// O que entra no espelho e onde cada documento fica. Espelha as regras da
// carga inicial (migracao/carga/carga-inicial.mjs): mexeu numa, mexa na outra.
// Puro, sem import: roda no Deno (Edge Function) e no Node (testes).

const EXCLUI_SEGMENTO = new Set(['_password_reset', '_ratelimit', 'asaas_events', 'tenant_payments']);
const EXCLUI_TOPO = new Set(['stronix_interactions', 'stronix_statuses', 'stronix_sources', 'stronix_users']);

// Coleções que a cópia nunca lê, nem por engano: são segredo ou cobrança.
// `private` e `invites` só existem em tenants/{id}; ler pelo grupo traria
// chaves e tokens para a memória da função.
export const NUNCA_LER = new Set([...EXCLUI_SEGMENTO, 'private', 'invites']);

// Devolve o motivo da exclusão, ou null quando o documento entra.
export function motivoDeExclusao(seg) {
  for (let i = 0; i < seg.length; i += 2) {
    if (NUNCA_LER.has(seg[i]) && EXCLUI_SEGMENTO.has(seg[i])) return seg[i];
  }
  if (EXCLUI_TOPO.has(seg[0])) return `${seg[0]} (raiz, legado)`;
  if (seg[0] === 'tenants' && (seg[2] === 'private' || seg[2] === 'invites')) return `tenants/*/${seg[2]}`;
  return null;
}

export function colunasDoCaminho(seg) {
  const caminho = seg.join('/');
  const colecao = seg[seg.length - 2];
  const doc_id = seg[seg.length - 1];
  const pai = seg.length > 2 ? seg.slice(0, -2).join('/') : null;
  const tenant_id = (seg[0] === 'artifacts' || seg[0] === 'tenants') ? seg[1] : null;
  return { caminho, colecao, tenant_id, doc_id, pai };
}

// Lista das coleções (ids de grupo) de uma passada: as que o espelho já tem,
// mais as que o Firestore mostra na raiz e nas pastas de cada academia.
export function colecoesDaPassada(...listas) {
  const todas = new Set();
  for (const l of listas) for (const c of l || []) if (c && !NUNCA_LER.has(c)) todas.add(c);
  return [...todas].sort();
}

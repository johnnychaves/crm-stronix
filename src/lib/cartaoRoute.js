// /cartao/<academia>/<id> abre a página pública do cartão do plano recorrente
// (STRONIX Pay), decidida no App(), fora do roteador, como a do contrato para
// assinar. "cartao" é palavra reservada (tenantSlug.js). `voltou` é quem chega
// da página da Stripe (?volta=1).
export function cartaoRouteOf(pathname, search = '') {
  const partes = String(pathname || '').split('/').filter(Boolean);
  if (partes[0] !== 'cartao') return null;
  return { slug: String(partes[1] || '').toLowerCase(), id: String(partes[2] || ''), voltou: new URLSearchParams(search).has('volta') };
}

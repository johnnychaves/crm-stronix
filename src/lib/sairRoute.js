// /sair/<academia>/<token> abre a página pública do "Não quero mais receber"
// das mensagens automáticas (parte 2), decidida no App(), fora do roteador,
// como o contrato para assinar. "sair" é palavra reservada (tenantSlug.js).
// /sair/teste é o link do e-mail de teste, que não grava nada.
export function sairRouteOf(pathname) {
  const partes = String(pathname || '').split('/').filter(Boolean);
  if (partes[0] !== 'sair' || !partes[1]) return null;
  return { slug: String(partes[1]).toLowerCase(), token: String(partes[2] || '') };
}

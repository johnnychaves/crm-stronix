// /assinar/<academia>/<id> abre a página pública do contrato para assinar
// (modelos de contrato, etapa 2), decidida no App(), fora do roteador, como o
// comprovante. "assinar" é palavra reservada (tenantSlug.js).
export function assinarRouteOf(pathname) {
  const partes = String(pathname || '').split('/').filter(Boolean);
  if (partes[0] !== 'assinar') return null;
  return { slug: String(partes[1] || '').toLowerCase(), id: String(partes[2] || '') };
}

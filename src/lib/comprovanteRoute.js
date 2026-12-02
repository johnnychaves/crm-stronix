// /c/<academia>/<id> abre o comprovante do recebimento (Financeiro C, PR 2),
// decidido no App() antes do roteador, como o /avaliar. Qualquer endereço que
// comece por /c é desta página: o que não tem os dois segmentos chega ao
// servidor como comprovante não encontrado, em vez de cair no app como uma
// academia chamada "c". O id fica como veio, porque o do Firestore distingue
// maiúscula.
export function comprovanteRouteOf(pathname) {
  const partes = String(pathname || '').split('/').filter(Boolean);
  if (partes[0] !== 'c') return null;
  return { slug: String(partes[1] || '').toLowerCase(), id: String(partes[2] || '') };
}

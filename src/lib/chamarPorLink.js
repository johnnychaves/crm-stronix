// O pedido das páginas abertas por link (contrato, cartão, comprovante e pesquisa do
// professor). O `status` do servidor vai junto, porque cada página trata o dela.
export async function chamar(body) {
  const r = await fetch('/api/tenant-resolve', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const dados = await r.json().catch(() => ({}));
  return { status: r.status, ...dados };
}

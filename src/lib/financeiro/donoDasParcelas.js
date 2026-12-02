// O dono de cada parcela (perfis de acesso, PR 5): a cópia do dono de hoje do
// lead (consultantAuthUid), para o "Só os dele" ler só as parcelas da pessoa.
// Puro: quem lê e grava é o titulosWrites.js, o contextWrites.js, o Migrar
// leads e o script de acerto.

// As parcelas que precisam trocar de dono para `novoUid`, inclusive as pagas e
// as canceladas: o dono é de quem é o lead, não do estado da parcela.
export function atualizacoesDeDono(titulos, novoUid) {
  const alvo = novoUid ?? null;
  return (titulos || []).filter((t) => (t?.donoAuthUid ?? null) !== alvo).map((t) => t.id);
}

// O dono que o script de acerto grava numa parcela antiga: o do lead dela, ou
// null quando o lead não existe mais ou não tem dono com login. `undefined`
// quando a parcela já tem o campo (não mexe).
export function donoDaParcela(titulo, leadsPorId) {
  if (Object.hasOwn(titulo || {}, 'donoAuthUid')) return undefined;
  return leadsPorId.get(titulo?.leadId)?.consultantAuthUid ?? null;
}

// Cliente de teste: um lead marcado com `teste: true` para a equipe testar o
// sistema na academia de verdade sem mexer nos números. A venda copia a marca
// para o contrato (buildMatriculaWrites), e as contas deixam de fora:
// - o contrato marcado (normalizeContracts: Gerencial, Operacional, metas,
//   comissões, carreira, Início, resumo diário);
// - o lead marcado (makeScope do CRM e dos Relatórios, prospecção, faltosos e
//   risco da manhã, aniversariantes da TV e do sino);
// - as parcelas do lead que tem contrato marcado (os useTitulos* das telas e o
//   resumo diário).
// A ficha, as listas e o Pipeline continuam mostrando o cliente, para dar para
// testar. A marca só se grava pelo servidor (script), nunca pela tela.
// Puro e sem import: a api/ também lê.

export const ehTeste = (x) => x?.teste === true;

// Os leads que têm algum contrato marcado. É por eles que as parcelas saem,
// porque o título não leva a marca (a regra de stronix_titulos fecha as chaves).
export function leadsDeTeste(contratos) {
  const ids = new Set();
  for (const c of contratos || []) if (ehTeste(c) && c.leadId) ids.add(c.leadId);
  return ids;
}

// Tira da lista as parcelas dos leads de teste. Lista que não é lista (null
// enquanto carrega) volta como veio, e sem lead de teste a lista volta igual.
export function semTitulosDeTeste(titulos, ids) {
  if (!Array.isArray(titulos) || !ids?.size) return titulos;
  const fora = titulos.some((t) => ids.has(t?.leadId));
  return fora ? titulos.filter((t) => !ids.has(t?.leadId)) : titulos;
}

// Cliente de teste: um lead marcado com `teste: true` para a equipe testar o
// sistema na academia de verdade sem mexer nos números. A venda copia a marca
// para o contrato (buildMatriculaWrites), e as contas deixam de fora:
// - o contrato marcado (normalizeContracts: Gerencial, Operacional, metas,
//   comissões, carreira, Início, resumo diário);
// - o lead marcado (makeScope do CRM e dos Relatórios, prospecção, faltosos e
//   risco da manhã, aniversariantes da TV e do sino);
// - as parcelas do lead que tem contrato marcado (os useTitulos* das telas, a
//   soma do "A receber" pelo descontarAbertosDeTeste e o resumo diário);
// - os números da carteira em Clientes.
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

// A soma do "A receber" vem do servidor (getAggregateFromServer) e conta tudo o
// que está em aberto. Aqui sai o que é do cliente de teste: `titulos` são as
// parcelas dos leads de teste, lidas à parte, e só as em aberto descontam.
// Totais que não são números (null carregando, { erro }) voltam como vieram.
export function descontarAbertosDeTeste(totais, titulos) {
  if (!totais || totais.erro || !Array.isArray(titulos) || !titulos.length) return totais;
  const abertos = titulos.filter((t) => t?.status === 'aberto');
  if (!abertos.length) return totais;
  const centavos = abertos.reduce((s, t) => s + (Number(t.valorCentavos) || 0), 0);
  return {
    ...totais,
    centavos: Math.max(0, (Number(totais.centavos) || 0) - centavos),
    qtd: Math.max(0, (Number(totais.qtd) || 0) - abertos.length),
  };
}

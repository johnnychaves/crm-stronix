// A marca que deixa o login do Firebase entrar no banco da Gestão no Supabase
// (etapa 4 da divisão, passo 4: o Firebase é o login de terceiro do projeto
// stronix-2-0). Sem o claim `role: 'authenticated'`, o Supabase trata o token
// como anônimo, e o anônimo não lê nem grava nada lá.
//
// Só quem é da Gestão recebe a marca. O Firebase é o mesmo do Stronilead, então
// o login de uma academia do Stronilead fica de fora: no Supabase ele é anônimo.
// O banco confere de novo (privado.na_academia pede a academia na tabela).
//
// O setCustomUserClaims troca todos os claims de uma vez: por isso as contas
// partem dos claims que a conta já tem.
//
// Puro e só com o produto.js, porque a api/ e os scripts o leem
// (loginSupabaseImports, no loginSupabase.test.js).

import { ehGestao } from './produto.js';

export const PAPEL_NO_SUPABASE = 'authenticated';

// Os claims de quem é da academia: o tenantId e, na Gestão, a marca do Supabase.
// Aceita o que o produtoDe aceita (documento da academia, lista de módulos ou
// as vagas do getSeatUsage). Uma academia que deixou de ser Gestão perde a marca.
export function claimsDaAcademia(tenantId, academia, atuais = {}) {
  const { role: _role, ...resto } = atuais || {};
  return ehGestao(academia)
    ? { ...resto, tenantId, role: PAPEL_NO_SUPABASE }
    : { ...resto, tenantId };
}

export function temAcessoAoSupabase(claims) {
  return claims?.role === PAPEL_NO_SUPABASE;
}

// O que a renovação de claims faz numa conta: nada, pôr a marca ou tirar.
export function mudancaDaMarca(atuais, novos) {
  const antes = temAcessoAoSupabase(atuais);
  const depois = temAcessoAoSupabase(novos);
  if (antes === depois) return 'nada';
  return depois ? 'por' : 'tirar';
}

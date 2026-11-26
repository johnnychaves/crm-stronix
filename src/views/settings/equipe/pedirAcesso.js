import { darAcesso } from '../../../lib/equipe/acessoApi.js';

export const precoExtra = (preco) => `R$ ${Number(preco).toLocaleString('pt-BR')}`;

// O resultado do acesso, para a gaveta e para o "Dar acesso": a senha, o link
// ou o erro. A senha que o servidor não ligou à ficha vem marcada (semLigar),
// porque a conta existe e a senha só aparece aqui.
export async function pedirAcesso(args) {
  const r = await darAcesso(args);
  if (r.extra != null) return { extra: r.extra, erroAcesso: `Este consultor entra como extra: mais ${precoExtra(r.extra)} por mês. Tente de novo para confirmar.` };
  if (r.erro) return { erroAcesso: r.erro };
  return { senha: r.senha, link: r.link, semLigar: r.senha != null && r.fichaLigada === false };
}

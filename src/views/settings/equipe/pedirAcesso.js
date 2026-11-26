import { darAcesso } from '../../../lib/equipe/acessoApi.js';

// O que some ao fechar a gaveta ou o diálogo: o título e o texto da pergunta.
export const SOME = Object.freeze({
  senha: ['A senha temporária some ao fechar. Copiou?', 'Ela só aparece aqui. Sem ela, a pessoa precisa de uma senha nova pela ficha.'],
  link: ['O link do convite some ao fechar. Copiou?', 'Ele só aparece aqui. Sem ele, gere outro convite pela ficha.'],
});

export const precoExtra = (preco) => `R$ ${Number(preco).toLocaleString('pt-BR')}`;

// O resultado do acesso, para a gaveta e para o "Dar acesso": a senha, o link
// ou o erro. O extra vem com `extra`, e a tela pede a confirmação, não um erro. A senha que o servidor não ligou à ficha vem marcada (semLigar),
// porque a conta existe e a senha só aparece aqui.
export async function pedirAcesso(args) {
  const r = await darAcesso(args);
  if (r.extra != null) return { extra: r.extra, erroAcesso: `Os consultores do plano já estão em uso. Este entra como extra: mais ${precoExtra(r.extra)} por mês, a partir da próxima fatura.` };
  if (r.erro) return { erroAcesso: r.erro };
  return { senha: r.senha, link: r.link, semLigar: r.senha != null && r.fichaLigada === false };
}

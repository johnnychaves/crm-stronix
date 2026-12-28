// A marca que aparece no lugar da do Stronilead. Johnny, 28/12/2026: na academia da STRONIX,
// o logo e o nome são "STRONIX ACADEMIA".
import { NOME_DO_PRODUTO, PRODUTOS, ehGestao, produtoDoHost } from './produto.js';
import { idDaAcademia, isReservedTenantSlug } from './tenantSlug.js';

export const NOME_DA_STRONIX = 'STRONIX ACADEMIA';
export const ICONE_DA_STRONIX = '/marca/stronix-academia-simbolo.svg';

// Aceita o id da academia ou o apelido do endereço.
export function ehAStronix(academia) {
  return idDaAcademia(String(academia || '').toLowerCase()) === 'stronix-crm-app';
}

// As páginas que se abrem por link, sem login: indicação, pesquisa, comprovante, cartão,
// contrato e "Não quero mais receber". Nelas a academia vem no segundo pedaço do endereço.
export const PAGINAS_POR_LINK = ['i', 'avaliar', 'c', 'cartao', 'assinar', 'sair'];

// Antes do login, no erro e no bloqueio só existe o endereço: vale a academia que está
// nele e, sem ela, o domínio da Gestão.
export function enderecoDaStronix({ pathname = '', host = '' } = {}) {
  const [, primeiro = '', segundo = ''] = String(pathname).split('/');
  const academia = PAGINAS_POR_LINK.includes(primeiro.toLowerCase()) ? segundo : primeiro;
  if (academia && !isReservedTenantSlug(academia)) return ehAStronix(academia);
  return produtoDoHost(host) === PRODUTOS.GESTAO;
}

// Lê o endereço direto da janela, e não do roteador: a proteção de erro e o convite
// aparecem fora dele.
export function telaDaStronix(academia) {
  if (academia) return ehAStronix(academia);
  return typeof window !== 'undefined' && enderecoDaStronix({ pathname: window.location.pathname, host: window.location.host });
}

// O nome no fim do título da aba.
export function nomeDaMarca({ stronix, modulos } = {}) {
  if (stronix) return NOME_DA_STRONIX;
  return NOME_DO_PRODUTO[ehGestao(modulos) ? PRODUTOS.GESTAO : PRODUTOS.STRONILEAD];
}

// A aba do navegador antes de qualquer tela (src/main.jsx). As páginas por link não passam
// pelo app logado, que é quem cuida do título e do ícone depois.
export function vestirAba(doc, academia) {
  if (!telaDaStronix(academia)) return;
  doc.title = NOME_DA_STRONIX;
  doc.querySelector('link[rel="icon"]')?.setAttribute('href', ICONE_DA_STRONIX);
}

// O stronix.html que o build gera do index.html (vite.config.js). O vercel.json o entrega nos
// endereços da STRONIX, para a prévia do link no WhatsApp, que não roda o app, sair com a marca dela.
export const htmlDaStronix = (html) => html
  .replace(/<title>[^<]*<\/title>/, `<title>${NOME_DA_STRONIX}</title>`)
  .replace('href="/favicon.svg"', `href="${ICONE_DA_STRONIX}"`);

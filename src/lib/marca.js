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

// Antes do login, no erro e no bloqueio só existe o endereço: vale a academia que está
// nele e, sem ela, o domínio da Gestão.
export function enderecoDaStronix({ pathname = '', host = '' } = {}) {
  const academia = String(pathname).split('/')[1] || '';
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

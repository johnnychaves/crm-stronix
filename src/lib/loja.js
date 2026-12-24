// A Loja: ferramentas que a academia liga sem ninguém da STRONIX mexer. Cada
// sistema tem a dele. No Stronilead é o Stronizap (Johnny, 11/12/2026; plano
// https://claude.ai/artifact/UKVfY9JPZ2XU3UwSz37EY6), com o servidor no
// api/_loja.js, pelas ações loja-* do /api/zap. Na STRONIX Gestão são quatro
// (Johnny, 22 a 24/12/2026): as Pesquisas dos alunos, o Clube de recompensas e a
// Comunidade, que se ligam gravando a configuração (src/lib/pesquisasLoja.js,
// src/lib/clubeWrites.js e src/lib/comunidadeWrites.js), e a nota fiscal ("a nota fiscal você coloca dentro da
// loja para ligar e desligar"), pelas ações nota-*.
//
// Puro, só com o produto.js e o acesso.js: o menu (sidebarNav), a rota
// (routes.js) e a tela leem daqui, e a api/ também.

import { ACTIONS, can } from './acesso.js';
import { ehGestao } from './produto.js';

// Aberta a todas as academias do Stronilead depois do teste ponta a ponta
// (Johnny, 11/12/2026: "Liberar para todas agora"). Com false, a Loja volta a
// aparecer só nas academias de teste.
export const LOJA_PARA_TODOS = true;
export const LOJA_ACADEMIAS_DE_TESTE = Object.freeze(['academia-stronix-teste']);

// A Loja do Stronilead, a do Stronizap. Toda a equipe vê; quem ativa é o
// gestor (o servidor confere).
export function lojaLiberada(appUser) {
  if (!appUser?.tenantId || appUser.superAdminOnly) return false;
  if (ehGestao(appUser.tenantModules)) return false;
  return LOJA_PARA_TODOS || LOJA_ACADEMIAS_DE_TESTE.includes(appUser.tenantId);
}

// A Loja da STRONIX Gestão, para quem pode configurar a nota fiscal
// (cfg.contratos, a mesma permissão das regras). As chaves que ligam a emissão
// e as Pesquisas são só do gestor (o servidor e as regras conferem).
export function lojaDaGestao(appUser) {
  if (!appUser?.tenantId || appUser.superAdminOnly) return false;
  return ehGestao(appUser.tenantModules) && can(appUser, ACTIONS.CFG_CONTRATOS);
}

export function temLoja(appUser) {
  return lojaLiberada(appUser) || lojaDaGestao(appUser);
}

// A página de produto que o endereço pede, ou null para a vitrine. O produto
// do outro sistema cai na vitrine.
export function paginaDaLoja(appUser, sub) {
  const daqui = lojaDaGestao(appUser) ? ['notaFiscal', 'comunidade'] : ['stronizap'];
  return daqui.includes(sub) ? sub : null;
}

// Até quando o item Loja do menu leva o balão "Novo", e o que ele diz.
export const LOJA_NOVO_ATE = '2027-01-31';

export function novoDaLoja(appUser) {
  return lojaDaGestao(appUser)
    ? { title: 'Loja da STRONIX Gestão', description: 'As ferramentas da academia para ligar e configurar num lugar só: as Pesquisas dos alunos, o Clube de recompensas, a Comunidade e a nota fiscal de serviço.' }
    : { title: 'Loja do Stronilead', description: 'Ferramentas que já nascem ligadas ao seu CRM. A primeira é o Stronizap, o WhatsApp da academia, com teste grátis.' };
}

// O que a tela mostra no lugar do botão, a partir da resposta do loja-situacao.
export const ESTADO_DA_LOJA = Object.freeze({
  CARREGANDO: 'carregando',
  ERRO: 'erro',
  FECHADA: 'fechada',
  TESTAR: 'testar',
  PEDIR_AO_GESTOR: 'pedir-ao-gestor',
  TESTE: 'teste',
  ATIVA: 'ativa',
  DESLIGADA: 'desligada',
  BLOQUEADA: 'bloqueada',
  SUSPENSA: 'suspensa',
});

export function estadoDaLoja(dados, { carregando = false, erro = null } = {}) {
  if (carregando && !dados) return ESTADO_DA_LOJA.CARREGANDO;
  if (erro && !dados) return ESTADO_DA_LOJA.ERRO;
  if (!dados || !dados.aberta) return ESTADO_DA_LOJA.FECHADA;
  const s = dados.conta?.situacao;
  if (!s || s === 'nenhuma') return dados.podeAtivar ? ESTADO_DA_LOJA.TESTAR : ESTADO_DA_LOJA.PEDIR_AO_GESTOR;
  if (s === 'suspensa') return ESTADO_DA_LOJA.SUSPENSA;
  if (s === 'bloqueada') return ESTADO_DA_LOJA.BLOQUEADA;
  // A conta existe, mas a ponte com o CRM foi desligada (aqui ou lá).
  if (!dados.conectado || !dados.conta.ponteLigada) return ESTADO_DA_LOJA.DESLIGADA;
  return s === 'teste' ? ESTADO_DA_LOJA.TESTE : ESTADO_DA_LOJA.ATIVA;
}

// Estados em que a pessoa já entra no Stronizap pelo botão.
export const ENTRA_NO_STRONIZAP = Object.freeze(new Set([
  ESTADO_DA_LOJA.TESTE, ESTADO_DA_LOJA.ATIVA, ESTADO_DA_LOJA.BLOQUEADA, ESTADO_DA_LOJA.DESLIGADA,
]));

// Preço em centavos para "R$ 197" ou "R$ 197,90".
export function precoTexto(centavos) {
  if (!Number.isInteger(centavos) || centavos < 0) return null;
  const reais = Math.floor(centavos / 100);
  const resto = centavos % 100;
  const inteiro = reais.toLocaleString('pt-BR');
  return resto ? `R$ ${inteiro},${String(resto).padStart(2, '0')}` : `R$ ${inteiro}`;
}

// "para até 3 usuários": quantas pessoas o plano aceita, o gestor incluído.
export function usuariosTexto(plano) {
  const n = plano?.usuarios;
  if (!Number.isInteger(n) || n < 1) return null;
  return n === 1 ? 'para 1 usuário' : `para até ${n} usuários`;
}

// Os dias de teste da oferta, com o padrão de 7 (Johnny, 11/12/2026) quando
// o Stronizap não respondeu.
export const DIAS_DE_TESTE_PADRAO = 7;
export const diasDeTesteDe = (dados) => (Number.isInteger(dados?.oferta?.diasDeTeste) && dados.oferta.diasDeTeste > 0
  ? dados.oferta.diasDeTeste
  : DIAS_DE_TESTE_PADRAO);

// "18/12" a partir do ISO do fim do teste, no fuso de Brasília.
export function fimDoTesteTexto(iso) {
  const d = typeof iso === 'string' ? new Date(iso) : null;
  if (!d || Number.isNaN(d.getTime())) return null;
  return d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', timeZone: 'America/Sao_Paulo' });
}

// "15/01" de "2027-01-15": o último dia de acesso da assinatura cancelada.
export function diaTexto(dia) {
  const m = typeof dia === 'string' ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(dia) : null;
  return m ? `${m[3]}/${m[2]}` : null;
}

// A conta criada pela Loja é cobrada no mesmo boleto do Stronilead (Johnny,
// 11/12/2026): entra sozinha na mensalidade depois do teste, sai quando o
// gestor cancela aqui e pausa junto com o boleto atrasado.
export const noBoleto = (dados) => dados?.conta?.cobranca === 'stronilead';

// Cancelado que ainda dá acesso: o último dia, ou null. Na conta do boleto,
// também o teste cancelado.
export function canceladoAte(estado, dados) {
  const vale = estado === ESTADO_DA_LOJA.ATIVA || (estado === ESTADO_DA_LOJA.TESTE && noBoleto(dados));
  return vale ? diaTexto(dados?.conta?.acessoAte) : null;
}

// A frase curta de cada estado, para o selo do cartão e do topo da página.
export function seloDoEstado(estado, dados) {
  const ate = canceladoAte(estado, dados);
  if (ate) return `Cancelado · acesso até ${ate}`;
  if (estado === ESTADO_DA_LOJA.TESTE) {
    const fim = fimDoTesteTexto(dados?.conta?.testeAte);
    return fim ? `Em teste até ${fim}` : 'Em teste';
  }
  if (estado === ESTADO_DA_LOJA.ATIVA) return 'Ativo';
  if (estado === ESTADO_DA_LOJA.DESLIGADA) return 'Desligado';
  if (estado === ESTADO_DA_LOJA.BLOQUEADA) return 'Pausado';
  if (estado === ESTADO_DA_LOJA.SUSPENSA) return 'Suspenso';
  return `${diasDeTesteDe(dados)} dias grátis`;
}

// Por que o Stronizap pausou, pelo motivo que ele mandou.
const NOTA_DO_BLOQUEIO = Object.freeze({
  TRIAL_EXPIRED: 'O teste acabou. Entre no Stronizap e escolha um plano para continuar.',
  SUBSCRIPTION_ENDED: 'A assinatura foi cancelada e terminou. Para voltar, entre no Stronizap e escolha um plano.',
  AWAITING_PAYMENT: 'Falta pagar a primeira mensalidade. Entre no Stronizap para concluir.',
  PAYMENT_OVERDUE: 'Há uma mensalidade em aberto. Entre no Stronizap para regularizar.',
});

// Na conta do boleto, a pausa vem da mensalidade do Stronilead ou do
// cancelamento feito aqui.
const NOTA_DO_BLOQUEIO_NO_BOLETO = Object.freeze({
  PAYMENT_OVERDUE: 'A mensalidade do Stronilead está em aberto. Pague em Plano e faturas, e o Stronizap volta sozinho.',
  SUBSCRIPTION_ENDED: 'O Stronizap foi cancelado e terminou. Para voltar, desfaça o cancelamento aqui.',
});

// O texto que explica o estado, embaixo do botão.
export function notaDoEstado(estado, dados) {
  switch (estado) {
    case ESTADO_DA_LOJA.FECHADA: return 'A Loja ainda não abriu. Volte em breve.';
    case ESTADO_DA_LOJA.ERRO: return 'Não deu para falar com o Stronizap agora. Tente de novo em alguns minutos.';
    case ESTADO_DA_LOJA.PEDIR_AO_GESTOR: return 'Quem ativa o teste é o gestor da academia.';
    case ESTADO_DA_LOJA.TESTE: {
      if (!noBoleto(dados)) return 'Escolha um plano dentro do Stronizap quando quiser.';
      const ate = canceladoAte(estado, dados);
      return ate
        ? `O teste foi cancelado. O Stronizap funciona até ${ate} e nada é cobrado. Dá para desfazer até lá.`
        : 'Depois do teste, o Stronizap entra sozinho na mensalidade do Stronilead, no mesmo boleto.';
    }
    case ESTADO_DA_LOJA.DESLIGADA: return 'A conta existe, mas a ligação com o Stronilead está desligada.';
    case ESTADO_DA_LOJA.ATIVA: {
      const ate = canceladoAte(estado, dados);
      if (noBoleto(dados)) {
        return ate
          ? `O Stronizap foi cancelado e funciona até ${ate}. Ele sai da mensalidade do Stronilead, e dá para desfazer até lá.`
          : 'Cobrado na mensalidade do Stronilead, no mesmo boleto.';
      }
      return ate ? `A assinatura foi cancelada e o Stronizap funciona até ${ate}. Dá para desfazer até lá.` : null;
    }
    case ESTADO_DA_LOJA.BLOQUEADA: {
      const bloqueio = dados?.conta?.bloqueio;
      if (noBoleto(dados) && NOTA_DO_BLOQUEIO_NO_BOLETO[bloqueio]) return NOTA_DO_BLOQUEIO_NO_BOLETO[bloqueio];
      return NOTA_DO_BLOQUEIO[bloqueio] || NOTA_DO_BLOQUEIO.PAYMENT_OVERDUE;
    }
    case ESTADO_DA_LOJA.SUSPENSA: return 'A conta do Stronizap está suspensa. Fale com o suporte.';
    case ESTADO_DA_LOJA.TESTAR: return `Sem cartão. ${diasDeTesteDe(dados)} dias para testar com a equipe.`;
    default: return null;
  }
}

// Cancelar pela Loja (Johnny, 11/12/2026: "Cancelar direto pela Loja"). Os
// motivos são os mesmos do Plano e pagamento do Stronizap (billingCancel.ts
// de lá): mexeu num, mexa no outro.
export const MOTIVOS_DO_CANCELAMENTO = Object.freeze([
  { id: 'preco', rotulo: 'Preço' },
  { id: 'uso_baixo', rotulo: 'Usamos pouco' },
  { id: 'faltou_funcao', rotulo: 'Faltou alguma função' },
  { id: 'problema_tecnico', rotulo: 'Problema técnico' },
  { id: 'fechar_ou_pausar', rotulo: 'A academia vai fechar ou pausar' },
  { id: 'outro', rotulo: 'Outro' },
]);
export const MOTIVO_IDS = Object.freeze(new Set(MOTIVOS_DO_CANCELAMENTO.map((m) => m.id)));
export const DETALHES_MAX = 1000;

// Quem vê o Cancelar: o gestor, sem cancelamento marcado. Na conta cobrada
// pelo Stronizap, só com assinatura; na do boleto, também no teste.
export function podeCancelarNaLoja(estado, dados) {
  if (dados?.podeCancelar !== true || dados?.conta?.acessoAte) return false;
  if (noBoleto(dados)) return estado === ESTADO_DA_LOJA.ATIVA || estado === ESTADO_DA_LOJA.TESTE;
  return estado === ESTADO_DA_LOJA.ATIVA && dados?.conta?.assinante === true;
}

// Quem vê o Desfazer: o gestor, com o cancelamento marcado e ainda valendo
// ou, na conta do boleto, também depois do fim (a linha volta ao boleto).
export function podeDesfazerNaLoja(estado, dados) {
  if (dados?.podeCancelar !== true) return false;
  if (canceladoAte(estado, dados)) return true;
  return noBoleto(dados) && estado === ESTADO_DA_LOJA.BLOQUEADA && dados?.conta?.bloqueio === 'SUBSCRIPTION_ENDED';
}

// O que o cancelamento faz agora, pela prévia do Stronizap (ou, na conta do
// boleto, do Stronilead).
export function textoDaPrevia(previa) {
  if (previa?.tipo === 'boleto') {
    const ate = diaTexto(previa.ultimoDia);
    if (!ate) return null;
    if (previa.noTeste) return `O teste termina em ${ate} e nada é cobrado. Depois disso o Stronizap pausa, e dá para desfazer até lá.`;
    const sai = diaTexto(previa.saiDe);
    return sai
      ? `O Stronizap continua funcionando até ${ate} e sai da mensalidade do Stronilead a partir do boleto de ${sai}. Dá para desfazer até lá.`
      : `O Stronizap para hoje, ${ate}, e sai da mensalidade do Stronilead.`;
  }
  if (previa?.tipo === 'desfazer_ativacao') {
    return 'A primeira mensalidade ainda não foi paga. A assinatura é desfeita na hora, nada é cobrado, e o Stronizap volta ao que era antes.';
  }
  if (previa?.tipo === 'atrasada') {
    return 'Há mensalidade atrasada. O acesso acaba na hora, e a mensalidade atrasada continua em aberto.';
  }
  const ate = diaTexto(previa?.ultimoDia);
  return ate
    ? `O Stronizap continua funcionando até ${ate}, o fim do período já pago. Depois disso nada mais é cobrado, e dá para desfazer até lá.`
    : null;
}

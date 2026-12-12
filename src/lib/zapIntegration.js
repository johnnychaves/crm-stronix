import { enderecoDoProdutoDe, ENDERECO_DO_PRODUTO, PRODUTOS } from './produto.js';

// Estado da integração com o Stronizap, para a tela de Configurações.
// O valor da chave em claro nunca chega aqui: o front só conhece o prefixo.
export const ZAP_STATE = {
  DESCONECTADO: 'desconectado',
  CONECTADO: 'conectado',
  REVOGADO: 'revogado'
};

export const ZAP_STATE_LABEL = {
  desconectado: 'Não conectado',
  conectado: 'Conectado',
  revogado: 'Chave revogada'
};

export function zapIntegrationState(zap) {
  if (!zap?.keyHash) return ZAP_STATE.DESCONECTADO;
  if (zap.revokedAt) return ZAP_STATE.REVOGADO;
  return ZAP_STATE.CONECTADO;
}

// Endereço oficial do Stronilead. A academia da STRONIX Gestão usa o dela
// (gestaostronix.com.br, pelo produto.js); os dois domínios levam ao mesmo
// deploy, e o que separa uma academia da outra é o identificador e a chave. Vai no campo "Endereço do CRM" do Stronizap SEM o /api/zap,
// porque o Stronizap acrescenta esse caminho sozinho, e sem www, que responde
// com redirecionamento (308) pra cá. O antigo crm-stronix.vercel.app leva ao
// mesmo deploy, então academia configurada com ele continua funcionando.
//
// Fixo de propósito. window.location.origin daria localhost, que o Stronizap
// recusa, ou um endereço de preview, que muda a cada deploy, quando o admin
// abre esta tela fora da produção.
export const STRONILEAD_URL = ENDERECO_DO_PRODUTO[PRODUTOS.STRONILEAD];

// O que o Stronizap pede em Configurações → Stronilead, com os mesmos nomes e
// na mesma ordem do formulário de lá. A chave, o terceiro campo, fica de fora:
// ela só existe no navegador entre o "Gerar" e o admin sair da tela.
// tenantModules: os módulos da academia (appUser.tenantModules), que dizem o
// produto e por isso o endereço.
export function zapConnectionFields(tenantId, tenantModules) {
  return [
    { id: 'endereco', label: 'Endereço do CRM', value: enderecoDoProdutoDe(tenantModules) },
    { id: 'identificador', label: 'Identificador da academia', value: tenantId || '' }
  ];
}

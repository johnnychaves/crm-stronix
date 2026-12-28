// As cores e a grade de Clientes na Gestão. A situação do contrato usa as cores da
// ficha: ativo em verde, trancado em amarelo e quem saiu em cinza (Johnny,
// 27/12/2026). O nome da situação vai sempre ao lado da cor.
import { CONTRACT_STATUS } from '../../lib/contracts.js';
import { SEM_CONTRATO } from '../../lib/screenParams.js';

export const ASSUNTO_DA_SITUACAO = Object.freeze({
  [CONTRACT_STATUS.ATIVO]: 'tranquilo',
  [CONTRACT_STATUS.A_VENCER]: 'laranja',
  [CONTRACT_STATUS.AGENDADO]: 'azul',
  [CONTRACT_STATUS.TRANCADO]: 'atencao',
  [CONTRACT_STATUS.VENCIDO]: 'neutro',
  [CONTRACT_STATUS.CANCELADO]: 'neutro',
  [SEM_CONTRATO]: 'neutro',
});
// Os três cinzas se separam na faixa pela força.
export const COR_DA_SITUACAO = Object.freeze({
  [CONTRACT_STATUS.ATIVO]: 'bg-assunto',
  [CONTRACT_STATUS.A_VENCER]: 'bg-assunto',
  [CONTRACT_STATUS.AGENDADO]: 'bg-assunto',
  [CONTRACT_STATUS.TRANCADO]: 'bg-assunto',
  [CONTRACT_STATUS.VENCIDO]: 'bg-assunto',
  [CONTRACT_STATUS.CANCELADO]: 'bg-assunto/60',
  [SEM_CONTRATO]: 'bg-assunto/35',
});

export const PONTO_DO_RISCO = Object.freeze({
  sem_vir: 'bg-grave', alto: 'bg-grave', medio: 'bg-atencao', baixo: 'bg-tranquilo',
});
export const TEXTO_DO_RISCO = Object.freeze({
  sem_vir: 'text-grave-texto', alto: 'text-grave-texto', medio: 'text-atencao-texto', baixo: 'text-tranquilo-texto',
});

// O cabeçalho e cada linha usam a mesma grade. A tabela depende da largura da lista (896 px), e não da
// janela: no tablet e no notebook estreito, com o menu do lado, vale a lista do celular.
export const colunas = (riscoOn) => (riscoOn
  ? '@4xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)_108px_minmax(0,1fr)_128px_92px]'
  : '@4xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)_108px_minmax(0,1fr)_92px]');

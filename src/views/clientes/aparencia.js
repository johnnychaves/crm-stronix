// As cores e a grade de Clientes na Gestão. A situação do contrato vai em tons de
// grafite, e só "A vencer" leva o laranja da marca: vermelho, amarelo e verde
// são do risco (Johnny, 27/12/2026).
import { CONTRACT_STATUS } from '../../lib/contracts.js';
import { SEM_CONTRATO } from '../../lib/screenParams.js';

export const COR_DA_SITUACAO = Object.freeze({
  [CONTRACT_STATUS.ATIVO]: 'bg-foreground',
  [CONTRACT_STATUS.A_VENCER]: 'bg-marca',
  [CONTRACT_STATUS.AGENDADO]: 'bg-foreground/55',
  [CONTRACT_STATUS.TRANCADO]: 'bg-foreground/42',
  [CONTRACT_STATUS.VENCIDO]: 'bg-foreground/30',
  [CONTRACT_STATUS.CANCELADO]: 'bg-foreground/20',
  [SEM_CONTRATO]: 'bg-foreground/12',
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

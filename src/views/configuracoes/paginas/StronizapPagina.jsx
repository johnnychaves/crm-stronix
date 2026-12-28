// Conexões → Stronizap, na STRONIX Gestão: os três dados que o Stronizap pede,
// na ordem do formulário de lá (zapConnectionFields e a chave).
import { chamarIntegracao, useIntegracao } from '../../../hooks/useIntegracao.js';
import { ZAP_STATE, ZAP_STATE_LABEL, zapConnectionFields, zapIntegrationState } from '../../../lib/zapIntegration.js';
import { useConfirmar } from '../confirmar.jsx';
import { Bloco } from '../pecas.jsx';
import { acoesDaChave } from './conexoes.js';
import { ChaveDeConexao, DadoParaCopiar, EsperaDaLeitura, Situacao } from './conexoes.jsx';

const TOM = { [ZAP_STATE.DESCONECTADO]: 'espera', [ZAP_STATE.CONECTADO]: 'bom', [ZAP_STATE.REVOGADO]: 'ruim' };

export function StronizapPagina({ db, appUser, ativa = true }) {
  const { confirmar, pergunta } = useConfirmar();
  const tenantId = appUser?.tenantId;
  const { dados: zap, lido, falhou, ocupado, executar } = useIntegracao({ db, tenantId, qual: 'zap', ativa });
  if (falhou || !lido) return <EsperaDaLeitura falhou={falhou} />;

  const estado = zapIntegrationState(zap);
  const temChave = estado === ZAP_STATE.CONECTADO;
  return (
    <>
      <Bloco>
        <Situacao tom={TOM[estado]} ajuda="Conectado, o Stronizap mostra quem é a pessoa da conversa.">{ZAP_STATE_LABEL[estado]}</Situacao>
      </Bloco>
      <ChaveDeConexao
        nome="Dados para o Stronizap"
        ajuda="No Stronizap, abra Configurações, Stronilead, e cole os três na mesma ordem."
        temChave={temChave} prefixo={zap?.keyPrefix} ocupado={ocupado}
        {...acoesDaChave({
          chamar: chamarIntegracao, executar, confirmar, temChave,
          acoes: { gerar: 'generate', revogar: 'revoke' },
          aoTrocar: 'O Stronizap fica sem reconhecer os contatos até alguém colar a nova lá.',
          aoRevogar: 'O Stronizap para de reconhecer os contatos da academia até você gerar outra.',
        })}
      >
        {zapConnectionFields(tenantId, appUser?.tenantModules).map((c) => <DadoParaCopiar key={c.id} nome={c.label} valor={c.value} />)}
      </ChaveDeConexao>
      {pergunta}
    </>
  );
}

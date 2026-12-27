// Conexões → STRONIX TV: os três dados que quem configura a TV cola na Vercel.
// A TV pede aqui os acessos da catraca e os aniversariantes (api/_tv.js). O
// endereço é o do produto da academia; a TV configurada com o stronilead.com.br
// continua funcionando, porque os dois domínios levam ao mesmo deploy.
import { chamarIntegracao, useIntegracao } from '../../../hooks/useIntegracao.js';
import { enderecoDoProdutoDe } from '../../../lib/produto.js';
import { useConfirmar } from '../confirmar.jsx';
import { Bloco, Linha } from '../pecas.jsx';
import { acoesDaChave, quando } from './conexoes.js';
import { ChaveDeConexao, DadoParaCopiar, EsperaDaLeitura, Situacao, Valor } from './conexoes.jsx';

export function TvPagina({ db, appUser, ativa = true }) {
  const { confirmar, pergunta } = useConfirmar();
  const tenantId = appUser?.tenantId;
  const { dados: tv, lido, falhou, ocupado, executar } = useIntegracao({ db, tenantId, qual: 'tv', ativa });
  if (falhou || !lido) return <EsperaDaLeitura falhou={falhou} />;

  const temChave = Boolean(tv?.keyHash) && !tv?.revokedAt;
  return (
    <>
      <Bloco>
        <Situacao tom={!temChave ? 'neutro' : tv?.lastSeenAt ? 'bom' : 'espera'}>{!temChave ? 'Sem chave' : tv?.lastSeenAt ? 'Conectada' : 'Esperando a TV'}</Situacao>
        <Linha nome="Último pedido da TV" ajuda="Ela pede três vezes por dia."><Valor>{quando(tv?.lastSeenAt)}</Valor></Linha>
      </Bloco>
      <ChaveDeConexao
        nome="Dados para a TV"
        ajuda="Quem configura a TV cola estes três nas variáveis da Vercel."
        temChave={temChave} prefixo={tv?.keyPrefix} ocupado={ocupado}
        {...acoesDaChave({
          chamar: chamarIntegracao, executar, confirmar, temChave,
          acoes: { gerar: 'tv-generate', revogar: 'tv-revoke' },
          aoTrocar: 'A TV para de atualizar até alguém trocar a chave na Vercel.',
          aoRevogar: 'As telas de reconhecimento param de atualizar até você gerar outra.',
        })}
      >
        <DadoParaCopiar nome="Endereço" valor={`${enderecoDoProdutoDe(appUser?.tenantModules)}/api/zap`} />
        <DadoParaCopiar nome="Academia" valor={tenantId} />
      </ChaveDeConexao>
      {pergunta}
    </>
  );
}

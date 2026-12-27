// Conexões → STRONIX Coach: liga e desliga a ponte. A chave é trocada entre os
// dois servidores e não aparece aqui (api/_coach.js).
import { Button } from '../../../components/gestao/button.jsx';
import { Switch } from '../../../components/gestao/switch.jsx';
import { chamarIntegracao, useIntegracao } from '../../../hooks/useIntegracao.js';
import { ESTADO_COACH, coachEstado } from '../../../lib/coachIntegration.js';
import { useConfirmar } from '../confirmar.jsx';
import { CHAVE_DA_PAGINA } from '../estilos.js';
import { AoLadoDoTitulo, Bloco, Linha } from '../pecas.jsx';
import { quando } from './conexoes.js';
import { EsperaDaLeitura, Situacao, Valor } from './conexoes.jsx';

const DIZ = {
  [ESTADO_COACH.DESLIGADO]: ['neutro', 'Desligado'],
  [ESTADO_COACH.LIGANDO]: ['espera', 'Ligando'],
  [ESTADO_COACH.LIGADO]: ['bom', 'Ligado'],
  [ESTADO_COACH.ERRO]: ['ruim', 'Não ligou'],
};

export function CoachPagina({ db, appUser, ativa = true }) {
  const { confirmar, pergunta } = useConfirmar();
  const { dados, lido, falhou, ocupado, executar } = useIntegracao({ db, tenantId: appUser?.tenantId, qual: 'coach', ativa });
  if (falhou || !lido) return <EsperaDaLeitura falhou={falhou} />;

  const estado = coachEstado(dados);
  const ligado = estado === ESTADO_COACH.LIGADO;
  const [tom, texto] = DIZ[estado];
  const mudar = async (ligar) => {
    const sim = await confirmar(ligar
      ? { titulo: 'Ligar o STRONIX Coach?', frase: 'O Coach passa a receber a lista dos alunos ativos. Nenhum aluno recebe convite, código ou e-mail agora.', botao: 'Ligar' }
      : { titulo: 'Desligar o STRONIX Coach?', frase: 'O Coach para de receber atualizações na hora. Quem já entra no app continua entrando, só sem os dados novos.', botao: 'Desligar', grave: true });
    if (sim) await executar(() => chamarIntegracao(ligar ? 'coach-ligar' : 'coach-desligar'), ligar ? 'STRONIX Coach ligado.' : 'STRONIX Coach desligado.');
  };

  return (
    <>
      <AoLadoDoTitulo>
        <Switch aria-label="STRONIX Coach" className={CHAVE_DA_PAGINA} checked={ligado} disabled={ocupado || estado === ESTADO_COACH.LIGANDO} onCheckedChange={mudar} />
      </AoLadoDoTitulo>
      <Bloco ajuda={ligado ? null : 'Ligar não manda convite, código nem e-mail a nenhum aluno. O acesso ao app é liberado à parte.'}>
        <Situacao tom={tom} ajuda={estado === ESTADO_COACH.ERRO ? 'O Coach não confirmou a ligação. Espere alguns minutos e tente de novo.' : null}>{texto}</Situacao>
        {ligado && <Linha nome="Ligado desde"><Valor>{quando(dados?.ligadoEm, 'Sem data')}</Valor></Linha>}
        {ligado && <Linha nome="O que o Coach recebe"><Valor>Alunos ativos, plano e professor</Valor></Linha>}
        {estado === ESTADO_COACH.ERRO && <Button size="lg" className="mt-4" disabled={ocupado} onClick={() => mudar(true)}>Tentar de novo</Button>}
      </Bloco>
      {pergunta}
    </>
  );
}

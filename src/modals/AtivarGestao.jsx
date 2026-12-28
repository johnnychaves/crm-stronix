// Ativar agora, no visual da Gestão: quando o contrato passa a começar e o que
// acontece com o que está em uso. As regras são as do
// hooks/useAtivarContrato.js, divididas com a janela do Stronilead.
import { useState } from 'react';
import { Play } from 'lucide-react';
import { useAtivarContrato } from '../hooks/useAtivarContrato.js';
import { Aviso, JanelaDaFicha, Muda } from '../views/ficha/JanelaDaFicha.jsx';

const data = (d) => (d ? d.toLocaleDateString('pt-BR') : '');

export function AtivarGestao(props) {
  const { lead, onClose } = props;
  const [erro, setErro] = useState('');
  const a = useAtivarContrato({ ...props, onErro: setErro });
  const dias = a.built.daysLost;
  return (
    <JanelaDaFicha
      titulo="Ativar agora"
      sub={`${lead?.name || 'Cliente'}, ${a.plano}`}
      assunto="tranquilo"
      Icone={Play}
      botao={a.startProblem ? null : 'Ativar agora'}
      salvando={a.submitting}
      salvandoTexto="Ativando…"
      voltar={a.startProblem ? 'Fechar' : 'Voltar'}
      erro={erro}
      acima
      onConfirmar={() => { setErro(''); a.confirmar(); }}
      onFechar={onClose}
    >
      {a.startProblem ? <Aviso assunto="grave" titulo="Ainda não dá para ativar">{a.startProblem}</Aviso> : (
        <>
          <Muda nome="Começa em" de={data(a.built.scheduledFor)} para={data(a.inicio)}>
            Passa a terminar em {data(a.fim)}. O valor e a duração do plano não mudam.
          </Muda>
          {a.encurta && (
            <Aviso titulo={`${a.planoAnterior} termina em ${data(a.anteriorFim)}`}>
              São {dias} {dias === 1 ? 'dia' : 'dias'} antes do previsto, e os dias já pagos se perdem.
            </Aviso>
          )}
        </>
      )}
    </JanelaDaFicha>
  );
}

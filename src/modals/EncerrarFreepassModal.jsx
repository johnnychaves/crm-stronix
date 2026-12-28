// Encerrar o freepass antes do fim. Só na Gestão, porque o freepass é dela.
// Encerrar não mexe nas aulas já marcadas: a janela diz quantas ficam.
import { Gift } from 'lucide-react';
import { AULA_STATUS } from '../lib/aulas.js';
import { getSafeDateOrNull } from '../lib/dates.js';
import { Aviso, JanelaDaFicha, Muda } from '../views/ficha/JanelaDaFicha.jsx';

export function EncerrarFreepassModal({ nome, freepass, aulas = [], salvando = false, onConfirmar, onFechar }) {
  const agora = new Date();
  const marcadas = (aulas || []).filter((a) => a.freepassId === freepass.id && a.status === AULA_STATUS.AGENDADA && getSafeDateOrNull(a.scheduledFor) > agora).length;
  return (
    <JanelaDaFicha
      titulo="Encerrar o freepass"
      sub={`${nome || 'Sem nome'}, ${freepass.typeName}`}
      assunto="grave"
      Icone={Gift}
      botao="Encerrar hoje"
      salvando={salvando}
      salvandoTexto="Encerrando…"
      onConfirmar={onConfirmar}
      onFechar={onFechar}
    >
      <Muda nome="Deixa de ser Visitante hoje">
        Outro freepass{freepass.modalidadeName ? ` de ${freepass.modalidadeName}` : ' da mesma modalidade'}, depois deste, só o gestor libera.
      </Muda>
      {marcadas > 0 && (
        <Aviso titulo={marcadas === 1 ? 'Uma aula continua marcada' : `${marcadas} aulas continuam marcadas`}>
          Encerrar o freepass não desmarca. Se a pessoa não vem mais, cancele {marcadas === 1 ? 'a aula' : 'as aulas'} na Agenda diária.
        </Aviso>
      )}
    </JanelaDaFicha>
  );
}

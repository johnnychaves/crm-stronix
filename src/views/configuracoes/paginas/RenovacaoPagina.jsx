// Leads e alunos → Renovação: quando o aluno entra na Meta diária antes de o
// contrato vencer, e por quanto tempo fica nela depois.
import { useRitmo } from '../../../hooks/useRitmo.js';
import { Bloco, Escolha, Linha, ListaDeDias } from '../pecas.jsx';

const PRAZOS = [7, 15, 30];
const CONTATO = { nome: 'contato', genero: 'o' };

export function RenovacaoPagina({ db, usersList, metaWeekdays }) {
  const { checkpoints, graceDays, persistGraceDays, addCheckpoint, changeCheckpoint, removeCheckpoint } = useRitmo({ db, usersList, metaWeekdays });
  return (
    <>
      <Bloco nome="Chamar antes de vencer" ajuda="O aluno entra na Meta diária nestes dias.">
        <ListaDeDias
          que={CONTATO} novo="Novo contato" sufixo="dias antes"
          valores={[...checkpoints].sort((a, b) => b - a)}
          trocar={changeCheckpoint} tirar={removeCheckpoint}
          incluir={async (t) => (await addCheckpoint(t)) === true}
        />
      </Bloco>
      <Bloco nome="Depois que venceu">
        <Linha nome="Continuar chamando por" ajuda="Passou disso, conta como saída.">
          <Escolha
            nome="Continuar chamando por" valor={graceDays} mudar={(v) => persistGraceDays(Number(v))}
            opcoes={[...new Set([...PRAZOS, graceDays])].sort((a, b) => a - b).map((n) => ({ value: String(n), label: `${n} dias` }))}
          />
        </Linha>
      </Bloco>
    </>
  );
}

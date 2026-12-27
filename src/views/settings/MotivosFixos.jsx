// Motivos de perda na STRONIX Gestão: a lista é uma só no sistema inteiro
// (src/lib/motivos.js) e não se edita. A tela só mostra quais são e em que
// pergunta cada um aparece. Os motivos que a academia tinha cadastrado seguem
// guardados e, nos relatórios, somam com os de hoje.
import { ThumbsDown } from 'lucide-react';
import { SettingsCard } from '../../components/ui/SettingsCard.jsx';
import { MOMENTOS, MOTIVOS } from '../../lib/motivos.js';

const ONDE = {
  falta: 'Aluno faltando',
  cancelar: 'Quer cancelar',
  renovar: 'Não renovou',
  contrato: 'Contrato cancelado',
  lead: 'Lead perdido',
};

const ondeAparece = (id) => Object.keys(ONDE).filter((m) => MOMENTOS[m].ids.includes(id)).map((m) => ONDE[m]);

export function MotivosFixos() {
  return (
    <SettingsCard title="Motivos de falta, saída e perda" icon={<ThumbsDown size={16} />} padded={false}>
      <p className="px-6 pt-5 text-[13.5px] text-muted-foreground">
        A lista é a mesma em todas as telas, para os relatórios somarem certo. Ela é fixa: não dá para incluir, mudar nem apagar.
      </p>
      <ul className="mt-3 divide-y divide-border">
        {Object.entries(MOTIVOS).map(([id, nome]) => (
          <li key={id} className="flex flex-col gap-0.5 px-6 py-3 sm:flex-row sm:items-baseline sm:gap-4">
            <span className="text-[14px] font-medium sm:w-52 sm:shrink-0">{nome}</span>
            <span className="text-[13px] text-muted-foreground">
              {ondeAparece(id).join(', ')}
              {id === 'outro' && '. Pede uma frase.'}
            </span>
          </li>
        ))}
      </ul>
    </SettingsCard>
  );
}

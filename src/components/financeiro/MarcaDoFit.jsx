// O símbolo do STRONIX Fit, o mesmo do app do aluno (Johnny, 25/12/2026: "Coloca
// o icone marca do stronix fit real"; coach-app, aluno/public/marca). Vai sempre
// ao lado do nome escrito, então o leitor de tela o ignora.
import { cn } from '../../lib/utils.js';

export function MarcaDoFit({ className }) {
  return <img src="/marca/stronix-fit-simbolo.svg" alt="" draggable={false} className={cn('inline-block h-4 w-auto flex-none', className)} />;
}

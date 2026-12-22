// Os filtros de Plano e Professor da barra, nos relatórios de Clientes, no
// lugar de Origem e Funil.
import { IdCard, ScrollText } from 'lucide-react';
import { cn } from '@/lib/utils';
import { MultiControl } from './RelatoriosToolbar.jsx';

// A 1280 px a barra só cabe numa linha sem o ícone do último filtro.
const IconeProfessor = ({ className, ...props }) => <IdCard className={cn(className, 'hidden min-[1360px]:block')} {...props} />;

export function FiltrosDeClientes({ planos, planoIds, onPlanos, profs, profIds, onProfs, compact }) {
  return (
    <>
      {planos.length > 0 && (
        <MultiControl
          label="Plano" icon={ScrollText} noun="planos" allText="Todos" allLabel="Todos os planos"
          items={planos} value={planoIds} onValue={onPlanos} compact={compact}
        />
      )}
      {profs.length > 0 && (
        <MultiControl
          label="Professor" icon={IconeProfessor} noun="professores" allText="Todos" allLabel="Todos os professores"
          items={profs} value={profIds} onValue={onProfs} compact={compact}
        />
      )}
    </>
  );
}

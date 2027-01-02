// Academia → Modalidades e unidades: o que a academia oferece e onde.
import { AppLink } from '../../../components/nav/AppLink.jsx';
import { cn } from '@/lib/utils';
import { FOCO } from '../estilos.js';
import { ItensDaLista } from './ItensDaLista.jsx';

export function ModalidadesPagina({ db, modalities, units, leads, onLeadsChanged, gradeHref }) {
  const divide = { db, leads, onLeadsChanged };
  return (
    <>
      <ItensDaLista {...divide} qual="modalidade" itens={modalities} nome="Modalidades" comCor exemplo="Ex.: Natação" vazio="Nenhuma modalidade ainda." />
      <ItensDaLista {...divide} qual="unidade" itens={units} nome="Unidades" campo={{ id: 'address', rotulo: 'Endereço', exemplo: 'Ex.: Rua das Flores, 100' }} exemplo="Ex.: Centro" vazio="Nenhuma unidade ainda." />
      <p className="mt-6 text-[14px] text-muted-foreground">
        Os horários de aula experimental e de visita ficam na{' '}
        {gradeHref ? <AppLink to={gradeHref} className={cn('rounded font-medium text-foreground underline underline-offset-4', FOCO)}>Grade de horários</AppLink> : 'Grade de horários'}.
      </p>
    </>
  );
}

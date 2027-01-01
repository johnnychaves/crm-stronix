// As peças que as listas da Gestão dividem: a faixa de números que filtra, a
// pessoa da linha e o telefone de contato.
import { cn } from '@/lib/utils';
import { Avatar, AvatarFallback, AvatarImage } from '../../components/gestao/avatar.jsx';
import { contactLabel, contactOf } from '../../lib/guardian.js';
import { getKanbanInitials } from '../../lib/kanban.js';

export const CLASSE_DA_LINHA = '-mx-3 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 rounded-2xl px-3 py-2.5 text-[14px] outline-none hover:bg-muted focus-visible:ring-inset focus-visible:anel-foco xl:gap-x-5';
export const CLASSE_DO_CABECALHO = 'sticky -top-4 md:-top-8 z-10 mt-6 grid h-10 items-center gap-x-4 border-b bg-page text-[13px] text-muted-foreground @max-4xl:hidden xl:gap-x-5';

export function Rosto({ nome, foto, className }) {
  return (
    <Avatar className={cn('size-9', className)} aria-hidden="true">
      {foto && <AvatarImage src={foto} alt="" />}
      <AvatarFallback className="text-[13px]">{getKanbanInitials(nome)}</AvatarFallback>
    </Avatar>
  );
}

// `comNome` põe o nome do responsável antes do número.
export function Telefone({ lead, comNome = false }) {
  const contato = contactOf(lead);
  if (!contato.phone) return null;
  return (
    <span title={contato.viaGuardian ? `Telefone de ${contactLabel(contato)}, responsável` : undefined}>
      {comNome && contato.viaGuardian && `${contactLabel(contato)} · `}{contato.phone}
      {contato.viaGuardian && <><span aria-hidden="true"> resp.</span><span className="sr-only"> (telefone do responsável)</span></>}
    </span>
  );
}

// `itens` são { id, nome, n, assunto, cor }, e `escolhidas` os ids que filtram.
export function FaixaQueFiltra({ rotulo, itens, total, escolhidas, trocar }) {
  const temFiltro = escolhidas.length > 0;
  return (
    <section aria-label={rotulo} className="mt-7">
      <div aria-hidden="true" className="flex h-2.5 gap-[3px] overflow-hidden rounded-full">
        {itens.filter((i) => i.n > 0).map((i) => (
          <span
            key={i.id}
            data-assunto={i.assunto}
            onClick={() => trocar(i.id)}
            style={{ flexGrow: i.n }}
            className={cn('min-w-1.5 basis-0 cursor-pointer transition-[flex-grow,opacity] duration-300 motion-reduce:transition-none', i.cor || 'bg-assunto', temFiltro && !escolhidas.includes(i.id) && 'opacity-25')}
          />
        ))}
      </div>
      <div className="mt-3 -ml-3 grid grid-cols-3 gap-y-1 max-md:-mr-2 @3xl:grid-cols-[repeat(auto-fit,minmax(104px,1fr))]">
        {itens.map((i) => {
          const ligada = escolhidas.includes(i.id);
          return (
            <button
              key={i.id}
              type="button"
              data-assunto={i.assunto}
              aria-pressed={ligada}
              onClick={() => trocar(i.id)}
              className={cn('flex min-w-0 flex-col items-start rounded-2xl px-3 py-2.5 text-left outline-none transition-colors hover:bg-tinta focus-visible:anel-foco motion-reduce:transition-none', ligada && 'bg-tinta-forte hover:bg-tinta-forte')}
            >
              <span className={cn('text-[28px] leading-none font-semibold tracking-[-.025em] tabular-nums max-md:text-[22px]', !ligada && (temFiltro || i.n === 0) && 'text-muted-foreground')}>{i.n}</span>
              <span className={cn('mt-2 flex max-w-full items-center gap-1.5 text-[13px]', ligada ? 'font-medium' : 'text-muted-foreground')}>
                <i aria-hidden="true" className={cn('size-2 shrink-0 rounded-full', i.cor || 'bg-assunto')} />
                <span className="truncate" title={i.nome}>{i.nome}</span>
              </span>
              <span className={cn('mt-0.5 pl-3.5 text-[13px] tabular-nums', !ligada && 'text-muted-foreground')}>{total ? Math.round((i.n / total) * 100) : 0}%</span>
            </button>
          );
        })}
      </div>
    </section>
  );
}

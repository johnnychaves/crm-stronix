// Clientes no visual novo da STRONIX Gestão. As regras são as mesmas da tela do
// Stronilead e moram no useClientes: aqui fica só o desenho.
import { useRef } from 'react';
import { flushSync } from 'react-dom';
import { cn } from '@/lib/utils';
import { Button } from '../../components/gestao/button.jsx';
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyTitle } from '../../components/gestao/empty.jsx';
import { useClientes } from '../../hooks/useClientes.js';
import { ACTIONS, can } from '../../lib/acesso.js';
import { colunas } from './aparencia.js';
import { FiltrosDeClientes } from './FiltrosDeClientes.jsx';
import { Carteira, LinhaDoCliente } from './PartesDeClientes.jsx';

const clientes = (n) => `${n} ${n === 1 ? 'cliente' : 'clientes'}`;

export function ClientesGestao({ appUser, usersList, db }) {
  const lista = useClientes({ appUser, usersList, db });
  const { base, counts, total, filtered, visible, statusFilters, hasActiveFilters, loadingFirst, riscoOn, now } = lista;
  const tituloRef = useRef(null);
  const linhasRef = useRef(null);
  // Os dois botões somem com o clique: o foco vai para o título e, no Mostrar
  // mais, para o primeiro cliente que entrou.
  const limparFiltros = () => { tituloRef.current?.focus(); lista.limparFiltros(); };
  const mostrarMais = () => {
    flushSync(lista.mostrarMais);
    linhasRef.current?.children[visible.length]?.focus();
  };
  return (
    <div className="gestao relative -m-4 flex h-[calc(100%+2rem)] flex-col bg-background text-foreground animate-fade-in md:-m-8 md:h-[calc(100%+4rem)]">
      <div className="min-h-0 flex-1 overflow-y-auto px-5 pt-5 pb-10 md:px-10 md:pt-7">
        <div className="@container mx-auto max-w-[1160px]">
          <header className="flex items-start justify-between gap-4">
            <div className="min-w-0">
              <h1 ref={tituloRef} tabIndex={-1} className="outline-none text-[clamp(28px,3vw,36px)] leading-[1.1] font-bold tracking-[-.025em]">Clientes</h1>
              <p className="mt-1.5 text-[15px] text-muted-foreground">
                <span aria-live="polite">
                  {loadingFirst ? 'Carregando clientes…' : hasActiveFilters
                    ? `${lista.contaFiltrados} de ${clientes(lista.contaTodos)}.`
                    : `${clientes(lista.contaTodos)}. Quem vence antes aparece primeiro.`}
                </span>
                {!loadingFirst && hasActiveFilters && (
                  <>
                    {' '}
                    <button type="button" onClick={limparFiltros} className="relative rounded font-medium text-marca-texto outline-none after:absolute after:-inset-3 hover:underline focus-visible:anel-foco">Limpar filtros</button>
                  </>
                )}
              </p>
              {!loadingFirst && lista.avisoDaCatraca && <p className="mt-1 text-[13px] text-muted-foreground">{lista.avisoDaCatraca}</p>}
            </div>
            <FiltrosDeClientes lista={lista} euId={appUser?.id} />
          </header>

          {/* Com situação no endereço a faixa fica, mesmo com o recorte vazio: ela é o filtro da situação. */}
          {(base.length > 0 || statusFilters.length > 0) && (
            <Carteira conta={counts} total={total} escolhidas={statusFilters} trocar={lista.toggleStatus} />
          )}

          {!loadingFirst && filtered.length === 0 ? (
            <Empty className="mt-6 py-16">
              <EmptyHeader>
                <EmptyTitle>Nenhum cliente encontrado</EmptyTitle>
                {hasActiveFilters
                  ? <EmptyDescription>Mude os filtros para ver outras pessoas.</EmptyDescription>
                  // O convite para matricular é de quem matricula.
                  : can(appUser, ACTIONS.CONTRATO_EDITAR) && <EmptyDescription>Matricule um lead pelo Pipeline ou pela ficha para ver a pessoa aqui.</EmptyDescription>}
              </EmptyHeader>
              {hasActiveFilters && <EmptyContent><Button size="lg" variant="secondary" onClick={limparFiltros}>Limpar filtros</Button></EmptyContent>}
            </Empty>
          ) : !loadingFirst && (
            <>
              <div className={cn('sticky -top-7 z-10 mt-6 grid h-10 items-center gap-x-4 border-b bg-page text-[13px] text-muted-foreground @max-4xl:hidden xl:gap-x-5', colunas(riscoOn))}>
                <span>Cliente</span><span>Plano</span><span>Situação</span><span>Vigência</span>{riscoOn && <span>Risco</span>}<span className="text-right">Valor</span>
              </div>
              <div ref={linhasRef} className="pt-1.5 @max-4xl:mt-5 @max-4xl:border-t">
                {visible.map(({ c, st, risco }) => <LinhaDoCliente key={c.id} c={c} st={st} risco={risco} now={now} riscoOn={riscoOn} />)}
              </div>
            </>
          )}

          {filtered.length > visible.length && (
            <div className="mt-6 flex justify-center">
              <Button size="lg" variant="secondary" onClick={mostrarMais}>Mostrar mais ({visible.length} de {filtered.length})</Button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

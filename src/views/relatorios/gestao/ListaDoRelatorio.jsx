// A lista inteira: só aqui aparecem as colunas, a planilha e a impressão. No
// computador é uma tabela; na tela estreita, as linhas do relatório.
import { useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { FileSpreadsheet, Printer, Share } from 'lucide-react';
import { cn } from '@/lib/utils';
import { LeadLink } from '../../../components/nav/AppLink.jsx';
import { Button } from '../../../components/gestao/button.jsx';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '../../../components/gestao/dropdown-menu.jsx';
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from '../../../components/gestao/empty.jsx';
import { fmtNum } from '../../../lib/format.js';
import { ReportPrintContext } from '../../../lib/relatorios/leads/impressao.js';
import { colunaDoPapel } from '../../../lib/relatoriosGestao.js';
import { ReportPrint } from '../ReportPrint.jsx';
import { H1 } from './estilos.js';
import { Celula } from './Partes.jsx';

const PAGINA = 50;
const FICHA = 'rounded-xl outline-none after:absolute after:inset-0 after:rounded-xl focus-visible:after:anel-foco';

function Exportar({ saida, ligado }) {
  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <Button size="lg" variant="secondary" disabled={!ligado}><Share data-icon="inline-start" strokeWidth={1.8} />Exportar</Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        <DropdownMenuItem className="min-h-9" onSelect={saida.doExport}><FileSpreadsheet />Baixar a planilha</DropdownMenuItem>
        {/* O menu fecha antes: o navegador imprime a página como ela está. */}
        <DropdownMenuItem className="min-h-9" onSelect={() => setTimeout(saida.doPrint, 0)}><Printer />Imprimir a lista</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function ListaDoRelatorio({ conf, titulo, quando, linhas, colunas, aux, saida, listId, acoesDe = null, tituloRef, regiaoRef }) {
  const [mais, setMais] = useState({ listId, extra: 0 });
  if (mais.listId !== listId) setMais({ listId, extra: 0 });
  const mostra = PAGINA + (mais.listId === listId ? mais.extra : 0);
  const corpo = useRef(null);
  const nome = linhas.length === 1 ? conf.um : conf.dois;
  const cols = `${colunas.map((c) => c.w).join(' ')}${acoesDe ? ' 132px' : ''}`;
  const fichaDe = (l) => l.leadId ?? (l.lead?.unknown ? null : l.id);

  // O botão sai do lugar, e o foco vai para a primeira linha que apareceu.
  const mostrarMais = () => {
    flushSync(() => setMais({ listId, extra: mostra }));
    const links = [...(corpo.current?.querySelectorAll(`[data-linha="${mostra}"] a`) ?? [])];
    (links.find((a) => a.offsetParent) ?? links[0])?.focus();
  };

  return (
    <>
      <header className="mt-2 flex items-start justify-between gap-4">
        <div className="min-w-0">
          <h1 ref={tituloRef} tabIndex={-1} className={cn(H1, '[overflow-wrap:anywhere]')}>{titulo}</h1>
          <p className="mt-1.5 text-[15px] text-muted-foreground" aria-live="polite">{`${fmtNum(linhas.length)} ${nome}${quando}`}</p>
        </div>
        {saida.canExport && <Exportar saida={saida} ligado={saida.exportable && linhas.length > 0} />}
      </header>
      {linhas.length === 0 ? (
        <Empty className="mt-6 py-14">
          <EmptyHeader><EmptyTitle>Ninguém por aqui</EmptyTitle><EmptyDescription>Nada bate com o período e os filtros escolhidos.</EmptyDescription></EmptyHeader>
        </Empty>
      ) : (
        <div ref={regiaoRef} role="group" aria-label={`Lista de ${conf.dois}`} tabIndex={-1} className="outline-none">
          <div ref={corpo}>
            <div role="table" aria-label={titulo} aria-rowcount={linhas.length + 1} className="@max-4xl:hidden">
              <div role="rowgroup" className="sticky -top-4 z-10 mt-5 border-b bg-page md:-top-8">
                <div role="row" className="grid h-10 items-center gap-x-4 text-[13px] text-muted-foreground" style={{ gridTemplateColumns: cols }}>
                  {colunas.map((c) => <span key={c.key} role="columnheader" className={cn('truncate', c.direita && 'text-right')}>{c.label}</span>)}
                  {acoesDe && <span role="columnheader" className="sr-only">Ações</span>}
                </div>
              </div>
              <div role="rowgroup" className="pt-1">
                {linhas.slice(0, mostra).map((l, i) => (
                  <div key={l.id} role="row" data-linha={i} style={{ gridTemplateColumns: cols }} className="relative -mx-3 grid min-h-12 items-center gap-x-4 rounded-xl px-3 py-1.5 text-[14px] tabular-nums hover:bg-tinta">
                    {colunas.map((c) => (
                      <span key={c.key} role="cell" className={cn('min-w-0 leading-snug', c.direita && 'text-right')}>
                        {c.key === 'nome'
                          ? <LeadLink leadId={fichaDe(l)} draggable={false} title={l.name} className={cn(FICHA, 'block truncate font-semibold')}>{l.name}</LeadLink>
                          : <Celula c={c.celula(l)} />}
                      </span>
                    ))}
                    {acoesDe && <span role="cell" className="relative z-10 flex flex-col items-end gap-1.5">{acoesDe(l)}</span>}
                  </div>
                ))}
              </div>
            </div>
            <ul className="mt-4 border-t pt-1 @4xl:hidden">
              {linhas.slice(0, mostra).map((l, i) => {
                const acoes = acoesDe?.(l);
                return (
                  <li key={l.id} data-linha={i} className="relative -mx-3 flex min-h-[52px] items-center gap-3 rounded-xl px-3 py-2 hover:bg-tinta">
                    <span className="min-w-0 flex-1 leading-snug">
                      <LeadLink leadId={fichaDe(l)} draggable={false} className={cn(FICHA, 'block truncate text-[15px] font-medium')}>{l.name}</LeadLink>
                      <span className="block truncate text-[13px] text-muted-foreground">{conf.sub(l, aux)}</span>
                    </span>
                    <span className="max-w-[45%] shrink-0 text-right text-[14px] tabular-nums">
                      <Celula c={conf.lado(l, aux)} />
                      {acoes && <span className="relative z-10 mt-1 flex flex-col items-end gap-1.5">{acoes}</span>}
                    </span>
                  </li>
                );
              })}
            </ul>
          </div>
          {linhas.length > mostra && (
            <div className="mt-6 flex justify-center">
              <Button size="lg" variant="secondary" onClick={mostrarMais}>{`Mostrar mais (${mostra} de ${fmtNum(linhas.length)})`}</Button>
            </div>
          )}
        </div>
      )}
      <ReportPrintContext.Provider value={saida.printSheet}>
        <ReportPrint heading={{ title: conf.nome, question: conf.frase }} total={linhas.length} noun={nome} columns={colunas.map(colunaDoPapel)} rows={linhas} />
      </ReportPrintContext.Provider>
    </>
  );
}

// A coluna do Pipeline da Gestão, na cor da etapa: o número, o nome e uma barra
// fina que compara com a coluna mais cheia.
import { memo, useState } from 'react';
import { cn } from '@/lib/utils';
import { Button } from '../../components/gestao/button.jsx';
import { fmtMoney } from '../../lib/format.js';
import { columnHeadingId, isOverdueLead, KANBAN_PAGE_SIZE } from '../../lib/kanban.js';
import { lastInteractionDateOf } from '../../lib/leadStatus.js';
import { somaDosContratos } from '../../lib/pipelineCartao.js';
import { CartaoDoQuadro } from './CartaoDoQuadro.jsx';

const COR = { win: 'tranquilo', loss: 'neutro' };

function textoVazio({ estado, sobre, especial, funilDeClientes }) {
  if (estado === 'loading') return 'Carregando…';
  if (estado === 'error') return 'Não deu para carregar esta coluna.';
  if (sobre) return 'Soltar aqui';
  if (especial === 'win') return 'Nenhuma venda aqui';
  if (especial === 'loss') return 'Nenhuma perda aqui';
  return funilDeClientes ? 'Nenhum cliente nesta etapa' : 'Nenhum lead nesta etapa';
}

// `estado`: a primeira leitura da coluna no ar ('loading') ou a que falhou
// ('error'). Nos dois a coluna não diz que está vazia nem mostra um total,
// porque não sabe. `especial`: 'win' (Venda), 'loss' (Perda) ou null. `contado`:
// o total veio do servidor; sem ele, com página por ler, o número leva um "+".
export const ColunaDoQuadro = memo(function ColunaDoQuadro({
  nome, especial = null, cor = 'neutro', leads, total, maior, mes = null, contaAtraso = true, estado = null, sobre,
  contado = false, temMais = false, onMais = null, buscando = false,
  levandoId, interactionIndex, agoraMs,
  onColumnDragOver, onColumnDragLeave, onDropLead,
  ...cartao
}) {
  const { funilDeClientes } = cartao;
  // 10 por vez do que já está na memória; quando acaba, a próxima página do
  // servidor (Perda e a entrada de Vencidos).
  const [mostra, setMostra] = useState(KANBAN_PAGE_SIZE);
  const vistos = leads.slice(0, mostra);
  const agora = new Date(agoraMs);
  const atrasados = !especial && contaAtraso ? leads.filter((l) => isOverdueLead(l, agora)).length : 0;
  const vendido = especial === 'win' ? somaDosContratos(leads) : 0;
  const nota = especial !== 'win' ? null : [vendido > 0 && fmtMoney(vendido), mes && `em ${mes}`].filter(Boolean).join(' ');
  const quantos = `${total}${temMais && !contado ? '+' : ''}`;
  const id = columnHeadingId(nome);

  return (
    <section
      aria-labelledby={id}
      data-assunto={COR[especial] || cor}
      onDragOver={(e) => { e.preventDefault(); onColumnDragOver(nome); }}
      onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) onColumnDragLeave(nome); }}
      onDrop={(e) => onDropLead(e, nome, especial)}
      className={cn(
        'flex h-full w-[272px] shrink-0 snap-start flex-col rounded-3xl px-2 transition-colors max-md:w-[calc(100vw-72px)] motion-reduce:transition-none',
        // No escuro a coluna não tem fundo: o cinza dela é o mesmo do cartão, e ele sumiria.
        sobre ? 'bg-tinta-forte dark:bg-tinta' : 'bg-tinta dark:bg-transparent'
      )}
    >
      <header className="shrink-0 px-1.5 pt-2 pb-3">
        <div className="flex h-7 items-baseline gap-2.5">
          {!estado && <span className="text-[26px] leading-none font-semibold tracking-[-.025em] tabular-nums">{quantos}</span>}
          {!estado && atrasados > 0 && (
            <span className="text-[13px] font-medium text-grave-texto tabular-nums">{atrasados} {atrasados === 1 ? 'atrasado' : 'atrasados'}</span>
          )}
          {!estado && nota && <span className="min-w-0 truncate text-[13px] text-muted-foreground tabular-nums" title={nota}>{nota}</span>}
        </div>
        <h2 id={id} tabIndex={-1} title={nome} className="mt-2 truncate rounded text-[14px] leading-5 font-semibold outline-none focus-visible:anel-foco">{nome}</h2>
        <div aria-hidden="true" className="mt-2.5 h-[3px] overflow-hidden rounded-full bg-tinta-forte">
          <div
            style={{ width: `${estado ? 0 : Math.min(100, (total / Math.max(1, maior)) * 100)}%` }}
            className="h-full rounded-full bg-assunto transition-[width] duration-300 motion-reduce:transition-none"
          />
        </div>
      </header>

      {/* data-no-pan: puxar o fundo do quadro não começa na lista. */}
      <div data-no-pan="true" className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto overscroll-y-contain rounded-2xl pb-28 [scrollbar-width:none]">
        {vistos.map((lead) => (
          <CartaoDoQuadro
            key={lead.id}
            lead={lead}
            lastMs={lastInteractionDateOf(lead, interactionIndex)?.getTime() ?? null}
            agoraMs={agoraMs}
            levando={levandoId === lead.id}
            {...cartao}
          />
        ))}
        {leads.length === 0 && (
          <p className="px-1.5 py-3 text-[13px] text-muted-foreground">{textoVazio({ estado, sobre, especial, funilDeClientes })}</p>
        )}
        {leads.length > mostra ? (
          <Button size="lg" variant="ghost" className="shrink-0 text-muted-foreground" onClick={() => setMostra((n) => n + KANBAN_PAGE_SIZE)}>
            Mostrar mais ({mostra} de {quantos})
          </Button>
        ) : temMais && onMais && (
          <Button
            size="lg"
            variant="ghost"
            aria-disabled={buscando || undefined}
            className="shrink-0 text-muted-foreground"
            onClick={() => { if (buscando) return; setMostra((n) => n + KANBAN_PAGE_SIZE); onMais(); }}
          >
            {buscando ? 'Carregando…' : 'Mostrar mais'}
          </Button>
        )}
      </div>
    </section>
  );
});

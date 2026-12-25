// As peças que as abas do STRONIX Pay dividem: o bloco, o selo de situação, os
// filtros em pílula, as colunas por dia ou por mês e a linha de um pagamento.
// O desenho é o aprovado em 25/12/2026.
import { cn } from '../../lib/utils.js';
import { LeadLink } from '../../components/nav/AppLink.jsx';
import { dinheiro, nomeDaVia, situacaoDaLinha } from '../../lib/pay/conta.js';
import { CARTAO, COR_DA_PARTE } from './estilos.js';

const TOM = {
  verde: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300',
  azul: 'bg-brand-50 text-brand-700 dark:bg-brand-500/15 dark:text-brand-300',
  ambar: 'bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300',
  rosa: 'bg-rose-100 text-rose-800 dark:bg-rose-500/15 dark:text-rose-300',
  cinza: 'bg-muted text-muted-foreground',
};
export function Selo({ tom, children }) {
  return <span className={cn('inline-flex h-6 items-center whitespace-nowrap rounded-full px-2.5 text-[12px] font-semibold', TOM[tom] || TOM.cinza)}>{children}</span>;
}

export function Bloco({ id, titulo, nota, acao, className, children }) {
  return (
    <section aria-labelledby={id} className={cn(CARTAO, 'min-w-0 overflow-hidden', className)}>
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 border-b border-border px-5 py-3">
        <div className="min-w-0">
          <h3 id={id} className="text-[14px] font-semibold">{titulo}</h3>
          {nota && <p className="text-[12.5px] text-muted-foreground">{nota}</p>}
        </div>
        {acao}
      </div>
      {children}
    </section>
  );
}

export function Aviso({ children, erro = false }) {
  return <p role={erro ? 'alert' : undefined} className={cn('px-1 py-6 text-[13px]', erro ? 'text-rose-700 dark:text-rose-300' : 'text-muted-foreground')}>{children}</p>;
}

export function Pilulas({ rotulo, opcoes, valor, onValor }) {
  return (
    <div role="group" aria-label={rotulo} className="flex flex-wrap gap-2 border-b border-border px-5 py-3">
      {opcoes.map((o) => (
        <button
          key={o.id}
          type="button"
          aria-pressed={valor === o.id}
          onClick={() => onValor(o.id)}
          className={cn('h-8 rounded-full px-3 text-[12.5px] font-semibold outline-none focus-visible:anel-foco', valor === o.id ? 'bg-foreground text-background' : 'bg-muted text-foreground')}
        >
          {o.nome} <span className="num font-medium">{o.qtd}</span>
        </button>
      ))}
    </div>
  );
}

// Uma coluna por dia ou por mês, com o valor em cima da escolhida. `partes`
// empilha do chão para cima; `texto` é o que o leitor de tela ouve.
const ALTURA = 132;
export function Colunas({ rotulo, dados, escolhida, onEscolher }) {
  const total = (d) => d.partes.reduce((a, b) => a + b, 0);
  const maior = Math.max(1, ...dados.map(total));
  return (
    <div className="overflow-x-auto overscroll-x-contain">
      <div role="group" aria-label={rotulo} className="flex items-end gap-1 px-5 pb-3 pt-7" style={{ minWidth: 40 + dados.length * 46 }}>
        {dados.map((d) => {
          const on = d.id === escolhida;
          const v = Math.max(0, total(d));
          const ultima = d.partes.reduce((u, x, i) => (x > 0 ? i : u), 0);
          return (
            <button key={d.id} type="button" aria-pressed={on} aria-label={d.texto} onClick={() => onEscolher(d.id)} className="group/col flex min-w-0 max-w-[96px] flex-1 flex-col items-center gap-1.5 rounded-lg pb-1 outline-none focus-visible:anel-foco">
              <span aria-hidden="true" className="relative flex w-full flex-col-reverse items-center gap-[2px]" style={{ height: ALTURA }}>
                {d.partes.map((x, i) => x > 0 && (
                  <span key={i} className={cn('w-full max-w-[24px]', COR_DA_PARTE[i], i === ultima && 'rounded-t-[4px]', !on && 'opacity-55 group-hover/col:opacity-90')} style={{ height: `${(x / maior) * 100}%`, minHeight: 2 }} />
                ))}
                <span
                  className={cn('num pointer-events-none absolute z-10 whitespace-nowrap text-[12px] font-semibold', !on && 'rounded-md bg-card px-1 opacity-0 group-hover/col:opacity-100')}
                  style={{ bottom: `calc(${(v / maior) * 100}% + 5px)` }}
                >
                  {dinheiro(total(d))}
                </span>
              </span>
              <span aria-hidden="true" className={cn('num whitespace-nowrap text-[12px]', on ? 'font-semibold text-foreground' : 'text-muted-foreground')}>{d.rotulo}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

// Quem pagou e o quê. O pagamento sem parcela na Gestão (assinatura do app, ou
// parcela que não existe mais) não tem ficha para abrir.
export function QuemPagou({ linha, nome, detalhe }) {
  return (
    <div className="min-w-0">
      {linha.leadId
        ? <LeadLink leadId={linha.leadId} className="rounded-md font-semibold outline-none hover:underline focus-visible:anel-foco">{nome}</LeadLink>
        : <span className="font-semibold">{nome}</span>}
      <div className="text-[12.5px] text-muted-foreground">{detalhe}</div>
    </div>
  );
}

export function LinhaDoRepasse({ linha, nome, detalhe }) {
  const tipo = linha.tipo === 'pagamento' ? linha.forma : situacaoDaLinha(linha).texto;
  return (
    <li className="flex items-center gap-3 px-5 py-2.5 text-[13.5px]">
      <QuemPagou linha={linha} nome={nome} detalhe={detalhe} />
      <span className="ml-auto flex flex-none items-center gap-4">
        <span className="hidden text-[12.5px] text-muted-foreground sm:block">{linha.via && linha.via !== 'outro' ? `${nomeDaVia(linha.via)} · ${tipo}` : tipo}</span>
        <span className="num w-[88px] text-right font-semibold">{dinheiro(linha.liquidoCentavos)}</span>
      </span>
    </li>
  );
}

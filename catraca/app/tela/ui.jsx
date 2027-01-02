// As peças da tela do STRONIX Catraca, no desenho do mockup aprovado (mesmos
// tokens do Gestão: brand, accent, card, border).
import { useEffect, useRef } from 'react';
import { ENTRADA, cn } from './util.js';
import { CircleUserRound, X } from 'lucide-react';


export function SurgeMark({ size = 32, className = '' }) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" fill="none" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={className}>
      <path d="M11 39 L24 29 L37 39" stroke="var(--color-brand-600)" strokeWidth="4.4" />
      <path d="M13.5 30 L24 21.5 L34.5 30" stroke="var(--color-brand-600)" strokeWidth="4.4" />
      <path d="M16 21 L24 14 L32 21" stroke="var(--color-accent-500)" strokeWidth="4.4" />
    </svg>
  );
}

const TONS = [
  'bg-brand-100 text-brand-700 dark:bg-brand-400/15 dark:text-brand-200',
  'bg-accent-100 text-accent-600 dark:bg-accent-400/15 dark:text-accent-400',
  'bg-emerald-100 text-emerald-700 dark:bg-emerald-400/15 dark:text-emerald-300',
  'bg-violet-100 text-violet-700 dark:bg-violet-400/15 dark:text-violet-300',
  'bg-amber-100 text-amber-700 dark:bg-amber-400/15 dark:text-amber-300',
  'bg-sky-100 text-sky-700 dark:bg-sky-400/15 dark:text-sky-300',
  'bg-rose-100 text-rose-700 dark:bg-rose-400/15 dark:text-rose-300',
];
const iniciais = (n) => String(n || '').split(' ').map((p) => p.replace(/[^\p{L}]/gu, '')).filter(Boolean).slice(0, 2).map((p) => p[0]).join('').toUpperCase();
const tomDo = (n) => [...String(n || '')].reduce((s, c) => s + c.charCodeAt(0), 0) % TONS.length;

export function Avatar({ nome, foto = null, size = 36, ring }) {
  const estilo = { width: size, height: size, fontSize: size * 0.36 };
  if (foto) return <img src={foto} alt="" className={cn('rounded-full object-cover shrink-0 bg-muted', ring)} style={estilo} />;
  return (
    <span aria-hidden="true" className={cn('rounded-full grid place-items-center font-semibold shrink-0 font-display', nome ? TONS[tomDo(nome)] : 'bg-muted text-muted-foreground', ring)} style={estilo}>
      {nome ? iniciais(nome) : <CircleUserRound style={{ width: size * 0.55, height: size * 0.55 }} />}
    </span>
  );
}

const TONS_DO_SELO = {
  verde: 'bg-emerald-50 text-emerald-700 ring-emerald-200 dark:bg-emerald-400/10 dark:text-emerald-300 dark:ring-emerald-400/20',
  vermelho: 'bg-rose-50 text-rose-700 ring-rose-200 dark:bg-rose-400/10 dark:text-rose-300 dark:ring-rose-400/20',
  ambar: 'bg-amber-50 text-amber-800 ring-amber-200 dark:bg-amber-400/10 dark:text-amber-300 dark:ring-amber-400/20',
  azul: 'bg-brand-50 text-brand-700 ring-brand-100 dark:bg-white/[0.06] dark:text-brand-200 dark:ring-white/[0.08]',
  cinza: 'bg-muted text-muted-foreground ring-border',
};
export function Selo({ tom = 'cinza', children, icone: I }) {
  return <span className={cn('inline-flex items-center gap-1.5 rounded-full px-2.5 h-7 text-[12px] font-medium ring-1 whitespace-nowrap', TONS_DO_SELO[tom])}>{I && <I className="size-3.5" aria-hidden="true" />}{children}</span>;
}

const BOTOES = {
  laranja: 'bg-accent-500 text-white font-semibold hover:bg-accent-600 shadow-[0_6px_16px_-6px_rgba(255,106,43,.7)]',
  azul: 'bg-brand-600 text-white font-semibold hover:bg-brand-700',
  claro: 'border border-border bg-background font-medium hover:bg-muted',
  perigo: 'border border-rose-300 text-rose-700 bg-background font-medium hover:bg-rose-50 dark:border-rose-400/40 dark:text-rose-300 dark:hover:bg-rose-400/10',
};
export function Botao({ tipo = 'claro', icone: I, children, className, carregando = false, ...resto }) {
  return (
    <button
      type="button"
      {...resto}
      aria-disabled={resto['aria-disabled'] || carregando || undefined}
      className={cn('h-10 px-4 rounded-xl text-[13.5px] inline-flex items-center justify-center gap-2 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background aria-disabled:opacity-60 aria-disabled:cursor-not-allowed', BOTOES[tipo], className)}
    >
      {I && <I className={cn('size-4', carregando && 'animate-spin')} aria-hidden="true" />}
      {children}
    </button>
  );
}

export function Campo({ rotulo, dica, children }) {
  return (
    <label className="flex flex-col gap-1.5">
      <span className="text-[12.5px] font-semibold">{rotulo}</span>
      {children}
      {dica && <span className="text-[12px] text-muted-foreground">{dica}</span>}
    </label>
  );
}


// Escolha única em cartões (rádio de verdade por baixo).
export function Opcao({ nome, valor, marcado, onEscolher, titulo, sub, icone: I }) {
  return (
    <label className={cn('rounded-xl border px-3 py-2.5 flex gap-2.5 cursor-pointer has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring',
      marcado ? 'border-brand-600 ring-2 ring-brand-100 dark:ring-brand-600/30 bg-brand-50/50 dark:bg-brand-600/10' : 'border-border hover:bg-muted/50')}>
      <input type="radio" name={nome} value={valor} checked={marcado} onChange={() => onEscolher(valor)} className="sr-only" />
      <span aria-hidden="true" className={cn('mt-0.5 size-4 rounded-full border-2 shrink-0', marcado ? 'border-brand-600 bg-[radial-gradient(circle,var(--color-brand-600)_40%,transparent_45%)]' : 'border-slate-300 dark:border-white/20')} />
      {I && <I className="size-4 mt-0.5 text-muted-foreground shrink-0" aria-hidden="true" />}
      <span className="min-w-0">
        <span className="block text-[13px] font-medium leading-tight">{titulo}</span>
        {sub && <span className="block text-[11.5px] text-muted-foreground leading-snug">{sub}</span>}
      </span>
    </label>
  );
}

// Janela por cima, com o <dialog> do navegador (foco preso e Esc de graça).
export function Dialogo({ aberto, onFechar, titulo, sub, largura = 560, children, rodape, travado = false }) {
  const ref = useRef(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (aberto && !d.open) d.showModal();
    if (!aberto && d.open) d.close();
  }, [aberto]);
  return (
    <dialog
      ref={ref}
      onCancel={(e) => { e.preventDefault(); if (!travado) onFechar(); }}
      aria-labelledby="dialogo-titulo"
      className="m-auto rounded-2xl bg-popover text-popover-foreground border border-border shadow-[0_24px_60px_-12px_rgba(8,13,34,.45)] p-0 overflow-hidden max-h-[92vh]"
      style={{ width: largura }}
    >
      {aberto && (
        <div className="flex flex-col max-h-[92vh]">
          <div className="px-6 pt-5 pb-4 flex items-start justify-between gap-4">
            <div>
              <h2 id="dialogo-titulo" className="font-display text-[19px] font-semibold tracking-tight">{titulo}</h2>
              {sub && <p className="text-[12.5px] text-muted-foreground">{sub}</p>}
            </div>
            <button type="button" onClick={() => !travado && onFechar()} aria-label="Fechar" className="rounded-lg p-1 text-muted-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"><X className="size-5" /></button>
          </div>
          <div className="px-6 pb-5 flex flex-col gap-4 overflow-y-auto">{children}</div>
          {rodape && <div className="px-6 py-4 border-t border-border flex items-center justify-between gap-3 bg-muted/40">{rodape}</div>}
        </div>
      )}
    </dialog>
  );
}

export function Aviso({ tom = 'vermelho', children }) {
  const t = { vermelho: 'text-rose-700 dark:text-rose-300', verde: 'text-emerald-700 dark:text-emerald-300', ambar: 'text-amber-800 dark:text-amber-300' };
  return <p role={tom === 'vermelho' ? 'alert' : 'status'} className={cn('text-[12.5px]', t[tom])}>{children}</p>;
}



export function Fato({ rot, val, sub }) {
  return (
    <div className="min-w-0">
      <p className="text-[11.5px] text-muted-foreground">{rot}</p>
      <p className="text-[14px] font-semibold truncate">{val || '—'}</p>
      {sub && <p className="text-[11.5px] text-muted-foreground truncate">{sub}</p>}
    </div>
  );
}

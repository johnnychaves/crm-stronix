import { useRef, useState } from 'react';
import { ChevronsLeftRight, Search } from 'lucide-react';
import {
  POSICAO_MAX, POSICAO_MIN, posicaoDoPonteiro, posicaoDoTeclado, textoDaPosicao,
} from '../../lib/antesDepois.js';

// O comparador da página do Stronizap na Loja (Johnny, 13/12/2026, das
// referências de design; ideia do comparador arrastável, desenho feito do zero).
// A mesma recepção às 9h: à esquerda o celular de sempre, à direita a tela de
// verdade do Stronizap. Arrastar a alça, ou usar as setas, mostra mais de um lado.
// Os nomes e números do celular são de exemplo.
const ANTES = [
  { n: 'Grupo da família', m: 'Tia Lu: bom dia!! 🌻🌻', h: '08:57', c: 47 },
  { n: '+55 51 99812-4410', m: 'Oi, quanto custa o plano mensal?', h: 'ontem 22:14', c: 2 },
  { n: 'Rafael Lima', m: 'Queria conhecer a academia antes de fechar', h: 'ontem 21:40', c: 1 },
  { n: 'Fornecedor água', m: 'Entrega amanhã às 10h', h: 'ontem 18:02', c: 0 },
  { n: 'Juliana Prado', m: 'Meu plano vence semana que vem, tem desconto?', h: 'ontem 17:31', c: 0, visto: true },
  { n: '+55 51 98455-0192', m: 'Vocês têm aula de pilates?', h: 'ontem 16:05', c: 1 },
  { n: 'Carlos Mendes', m: 'Obrigado pelo atendimento!', h: 'ontem 15:12', c: 0 },
];

function iniciais(nome) {
  if (nome.startsWith('+')) return '?';
  const partes = nome.split(' ');
  return (partes[0][0] + (partes.length > 1 ? partes[partes.length - 1][0] : '')).toUpperCase();
}

// O fundo bg-page fica por baixo porque no escuro o bg-card e o bg-muted são
// translúcidos, e a tela do Stronizap apareceria através do celular.
function CelularDaRecepcao() {
  return (
    <div className="h-full bg-page">
      <div className="flex h-full bg-muted">
        <div className="flex w-[46%] flex-col border-r border-border bg-card">
          <div className="flex items-center justify-between gap-2 px-6 pt-16">
            <p className="text-[19px] font-semibold">Conversas</p>
            <span className="rounded-full bg-muted px-2.5 py-1 text-[11px] font-semibold text-muted-foreground">Celular da recepção</span>
          </div>
          <div className="mx-6 mt-4 flex h-9 items-center gap-2 rounded-full bg-muted px-3.5 text-[13px] text-muted-foreground"><Search className="size-4" />Pesquisar</div>
          <ul className="mt-3 flex-1 overflow-hidden">
            {ANTES.map((c) => (
              <li key={c.n} className="flex gap-3 border-b border-border px-6 py-3">
                <span className="grid size-10 shrink-0 place-items-center rounded-full bg-muted text-[13px] font-semibold text-muted-foreground">{iniciais(c.n)}</span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-baseline justify-between gap-2">
                    <b className="truncate text-[14px] font-semibold">{c.n}</b>
                    <span className={`shrink-0 text-[11.5px] ${c.c ? 'font-semibold text-foreground' : 'text-muted-foreground'}`}>{c.h}</span>
                  </span>
                  <span className="mt-0.5 flex items-center justify-between gap-2">
                    <span className="truncate text-[13px] text-muted-foreground">{c.visto ? '✓✓ ' : ''}{c.m}</span>
                    {c.c ? <span className="grid min-w-5 place-items-center rounded-full bg-foreground px-1.5 text-[11px] font-bold text-background">{c.c}</span> : null}
                  </span>
                </span>
              </li>
            ))}
          </ul>
        </div>
        <div className="flex flex-1 flex-col items-center justify-center gap-3 p-10 text-center">
          <span className="rounded-full bg-rose-100 px-3 py-1.5 text-[13px] font-semibold text-rose-700 dark:bg-rose-500/15 dark:text-rose-300">3 leads esperando desde ontem</span>
          <p className="max-w-[300px] text-[14px] leading-relaxed text-muted-foreground">Ninguém sabe quem responde. O celular está com quem chegou primeiro.</p>
        </div>
      </div>
    </div>
  );
}

export function ArrastarAntesDepois({ inicio = 50, className = '' }) {
  const [pos, setPos] = useState(inicio);
  const caixa = useRef(null);
  const alca = useRef(null);
  const mover = (x) => {
    const r = caixa.current?.getBoundingClientRect();
    if (r) setPos(posicaoDoPonteiro(x, r.left, r.width));
  };
  const teclar = (e) => {
    const nova = posicaoDoTeclado(pos, e.key);
    if (nova == null) return;
    e.preventDefault();
    setPos(nova);
  };
  return (
    <figure className={className}>
      <div
        ref={caixa}
        className="relative aspect-[1847/1153] w-full touch-pan-y select-none overflow-hidden rounded-2xl border border-border bg-card shadow-[0_24px_60px_-24px_rgba(14,26,64,.35)]"
        onPointerDown={(e) => {
          if (e.button !== 0) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          mover(e.clientX);
          alca.current?.focus({ preventScroll: true });
        }}
        onPointerMove={(e) => { if (e.currentTarget.hasPointerCapture(e.pointerId)) mover(e.clientX); }}
      >
        <img src="/loja/stronizap/chat-recorte-light.png" alt="" className="absolute inset-0 block size-full object-cover object-left-top dark:hidden" draggable={false} />
        <img src="/loja/stronizap/chat-recorte-dark.png" alt="" className="absolute inset-0 hidden size-full object-cover object-left-top dark:block" draggable={false} />
        <div className="absolute inset-0" style={{ clipPath: `inset(0 ${100 - pos}% 0 0)` }} aria-hidden>
          <CelularDaRecepcao />
        </div>
        <span className="absolute left-4 top-4 rounded-full bg-rose-600 px-3 py-1 text-[12.5px] font-semibold text-white shadow" aria-hidden>Sem o Stronizap</span>
        <span className="absolute right-4 top-4 rounded-full bg-emerald-600 px-3 py-1 text-[12.5px] font-semibold text-white shadow" aria-hidden>Com o Stronizap</span>
        <div className="pointer-events-none absolute inset-y-0 w-0.5 -translate-x-1/2 bg-white shadow-[0_0_0_1px_rgba(0,0,0,.08)]" style={{ left: `${pos}%` }} aria-hidden />
        <div
          ref={alca}
          role="slider"
          tabIndex={0}
          aria-label="Comparar sem e com o Stronizap"
          aria-valuemin={POSICAO_MIN}
          aria-valuemax={POSICAO_MAX}
          aria-valuenow={Math.round(pos)}
          aria-valuetext={textoDaPosicao(pos)}
          aria-orientation="horizontal"
          onKeyDown={teclar}
          className="absolute top-1/2 grid size-11 -translate-x-1/2 -translate-y-1/2 cursor-ew-resize place-items-center rounded-full bg-white text-neutral-800 shadow-lg ring-1 ring-black/10 focus-visible:anel-foco focus-visible:ring-offset-2 focus-visible:ring-offset-background"
          style={{ left: `${pos}%` }}
        >
          <ChevronsLeftRight className="size-5" aria-hidden />
        </div>
      </div>
      <figcaption className="sr-only">
        À esquerda, o celular da recepção com conversas de leads esperando desde ontem no meio do grupo da família. À direita, a mesma recepção no Stronizap, com cada conversa com dono, etiquetas e pendentes.
      </figcaption>
    </figure>
  );
}

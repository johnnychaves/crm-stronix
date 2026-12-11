// O passeio em balões, o mesmo jeito do tutorial do STRONIX Coach
// (web/src/features/tutorial/Passeio.tsx): o fundo escurece, só o que o passo
// explica fica aceso, e um balão conta para que serve. Quem usa decide os
// passos e o que fazer ao fechar.
//
// Dentro de uma gaveta ou janela do Radix, monte o passeio DENTRO do conteúdo
// dela: fora, o Radix puxa o foco de volta e trata o clique como "fora" (fecha
// a gaveta). E segure o Esc da gaveta enquanto o passeio está aberto
// (onEscapeKeyDown com preventDefault): o Esc aqui fecha só o passeio.
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Button } from '../ui/button.jsx';
import { posicaoDoBalao } from '../../lib/passeio.js';

const FOLGA_DA_LUZ = 6;
const ESPERA_DO_ALVO = 2500;

function acharAlvo(alvos) {
  for (const a of alvos || []) {
    const el = document.querySelector(`[data-tutorial="${a}"]`);
    if (el && el.getClientRects().length > 0) return el;
  }
  return null;
}

const caixaDe = (el) => {
  const r = el.getBoundingClientRect();
  return { top: r.top - FOLGA_DA_LUZ, left: r.left - FOLGA_DA_LUZ, width: r.width + FOLGA_DA_LUZ * 2, height: r.height + FOLGA_DA_LUZ * 2 };
};

// `acao` ({ texto, onClick }): um segundo botão no último passo, ao lado do
// principal (a novidade do Registro geral abre a gaveta por ele).
export function Passeio({ passos, i, onIr, onFechar, primeiro = 'Começar', ultimo: textoDoUltimo = 'Entendi', acao = null }) {
  const passo = passos[i];
  const total = passos.length;
  const [procurando, setProcurando] = useState(true);
  const [passoAntes, setPassoAntes] = useState(passo.id);
  if (passoAntes !== passo.id) {
    setPassoAntes(passo.id);
    setProcurando(true);
  }
  const [alvo, setAlvo] = useState(null);
  const balaoRef = useRef(null);
  const proximoRef = useRef(null);
  const [tamanho, setTamanho] = useState({ width: 360, height: 200 });
  const [janela, setJanela] = useState({ width: window.innerWidth, height: window.innerHeight });

  // Espera o que acende aparecer; sem ele, o balão fica no meio.
  useEffect(() => {
    let el = null;
    const inicio = Date.now();
    const medir = () => { if (el) setAlvo(caixaDe(el)); };
    const tenta = window.setInterval(() => {
      el = acharAlvo(passo.alvos);
      if (el || Date.now() - inicio > ESPERA_DO_ALVO || !passo.alvos?.length) {
        window.clearInterval(tenta);
        if (el) {
          el.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
          medir();
        } else setAlvo(null);
        setProcurando(false);
      }
    }, 60);
    const mudou = () => { setJanela({ width: window.innerWidth, height: window.innerHeight }); medir(); };
    window.addEventListener('resize', mudou);
    window.addEventListener('scroll', medir, true);
    return () => {
      window.clearInterval(tenta);
      window.removeEventListener('resize', mudou);
      window.removeEventListener('scroll', medir, true);
    };
  }, [passo]);

  useLayoutEffect(() => {
    const b = balaoRef.current;
    if (b && (b.offsetWidth !== tamanho.width || b.offsetHeight !== tamanho.height)) setTamanho({ width: b.offsetWidth, height: b.offsetHeight });
  }, [i, procurando, tamanho.width, tamanho.height]);
  useEffect(() => { if (!procurando) proximoRef.current?.focus(); }, [procurando, i]);

  const ultimo = i === total - 1;
  const tecla = (e) => {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onFechar(); }
    if (e.key === 'ArrowLeft' && i > 0) { e.preventDefault(); onIr(i - 1); }
    if (e.key === 'ArrowRight' && !ultimo) { e.preventDefault(); onIr(i + 1); }
  };

  const pos = posicaoDoBalao(alvo, tamanho, janela);

  return (
    <div className="fixed inset-0 z-[100]" data-slot="passeio" onKeyDown={tecla}>
      {/* Segura os cliques: durante o passeio, a tela atrás só se olha. */}
      <div className="absolute inset-0" onClick={(e) => e.stopPropagation()} onPointerDown={(e) => e.stopPropagation()} />
      {alvo && !procurando ? (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute rounded-xl motion-safe:transition-all motion-safe:duration-300"
          style={{ top: alvo.top, left: alvo.left, width: alvo.width, height: alvo.height, boxShadow: '0 0 0 3px var(--color-brand-500), 0 0 0 9999px rgba(0,0,0,0.62)' }}
        />
      ) : (
        <div aria-hidden="true" className="absolute inset-0 bg-black/60" />
      )}
      <div
        ref={balaoRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="passeio-titulo"
        aria-describedby="passeio-texto"
        className={`absolute w-[min(360px,calc(100vw-28px))] rounded-2xl border border-border bg-popover p-5 text-popover-foreground shadow-[0_12px_40px_rgba(0,0,0,0.35)] motion-safe:transition-[top,left,opacity] motion-safe:duration-300 ${procurando ? 'opacity-0' : 'opacity-100'}`}
        style={{ top: pos.top, left: pos.left }}
      >
        {total > 1 && <p className="num text-[12.5px] text-muted-foreground" aria-live="polite">{`${i + 1} de ${total}`}</p>}
        <h2 id="passeio-titulo" className="mt-0.5 font-display text-[17px] font-bold leading-tight tracking-tight">{passo.titulo}</h2>
        <p id="passeio-texto" className="mt-1.5 text-[14px] leading-relaxed">{passo.texto}</p>
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          {ultimo ? <span /> : (
            <button type="button" onClick={onFechar} className="rounded text-[13px] font-medium text-muted-foreground outline-none hover:underline focus-visible:anel-foco">Pular</button>
          )}
          <div className="ml-auto flex flex-wrap items-center justify-end gap-2">
            {i > 0 && <Button variant="outline" size="sm" onClick={() => onIr(i - 1)}>Voltar</Button>}
            {ultimo && acao && <Button variant="outline" size="sm" onClick={acao.onClick}>{acao.texto}</Button>}
            {ultimo
              ? <Button ref={proximoRef} size="sm" onClick={onFechar}>{textoDoUltimo}</Button>
              : <Button ref={proximoRef} size="sm" onClick={() => onIr(i + 1)}>{i === 0 ? primeiro : 'Próximo'}</Button>}
          </div>
        </div>
      </div>
    </div>
  );
}

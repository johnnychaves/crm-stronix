import { Check } from 'lucide-react';
import { cn } from '@/lib/utils';

// O topo e o cartão de produto da vitrine, os mesmos na Loja do Stronilead e na
// da STRONIX Gestão.
export function HeroDaLoja({ loja, titulo, texto }) {
  return (
    <section className="relative overflow-hidden rounded-3xl bg-ink-900 px-8 py-9 text-white">
      <div aria-hidden className="absolute -right-24 -top-24 size-80 rounded-full bg-brand-600/30 blur-3xl" />
      <div aria-hidden className="absolute -bottom-32 right-40 size-72 rounded-full bg-accent-500/20 blur-3xl" />
      <div className="relative max-w-[620px]">
        <p className="text-[13px] font-medium text-brand-300">{loja}</p>
        <h1 className="mt-2 font-display text-[34px] font-bold leading-[1.1] tracking-tight">{titulo}</h1>
        <p className="mt-3 text-[15px] leading-relaxed text-white/70">{texto}</p>
      </div>
    </section>
  );
}

// `imagem` é o começo do caminho em public/: a tela de verdade do produto, com
// dados de exemplo, em -light.png e -dark.png. `canto` é o selo ou a chave.
export function CartaoDoProduto({ icone, iconeClasse, nome, tipo, canto, texto, itens, imagem, imagemClasse, children }) {
  return (
    <article className="relative flex flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-sm lg:flex-row">
      <div className="flex min-w-0 flex-1 flex-col gap-4 p-7">
        <div className="flex flex-wrap items-center gap-3">
          <span className={cn('grid size-12 place-items-center rounded-2xl', iconeClasse)}>{icone}</span>
          <div>
            <h2 className="font-display text-[22px] font-bold tracking-tight">{nome}</h2>
            <p className="text-[13px] text-muted-foreground">{tipo}</p>
          </div>
          {canto && <div className="ml-auto">{canto}</div>}
        </div>
        <p className="text-[14.5px] leading-relaxed text-foreground/85">{texto}</p>
        <ul className="flex flex-col gap-2 text-[13.5px]">
          {itens.map((t) => (
            <li key={t} className="flex items-center gap-2"><Check className="size-4 shrink-0 text-emerald-600 dark:text-emerald-400" />{t}</li>
          ))}
        </ul>
        {children}
      </div>
      <div className={cn('relative hidden w-[46%] shrink-0 overflow-hidden bg-gradient-to-br lg:block', imagemClasse)}>
        <img src={`${imagem}-light.png`} alt="" className="absolute left-8 top-8 w-[980px] max-w-none rounded-xl border border-border shadow-xl dark:hidden" />
        <img src={`${imagem}-dark.png`} alt="" className="absolute left-8 top-8 hidden w-[980px] max-w-none rounded-xl border border-border shadow-xl dark:block" />
      </div>
    </article>
  );
}

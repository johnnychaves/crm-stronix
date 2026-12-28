// As peças que as telas do grupo CRM (Automações, Clube, Feed e Pesquisas) e a
// Loja dividem no visual novo da STRONIX Gestão: a casca com o título e as
// abas, a explicação que abre no toque, a pergunta antes de agir e a gaveta de
// editar. Só desenham.
import { useId } from 'react';
import { Check, Info } from 'lucide-react';
import { Button } from '../../components/gestao/button.jsx';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../../components/gestao/dialog.jsx';
import { Input } from '../../components/gestao/input.jsx';
import { Popover, PopoverContent, PopoverTrigger } from '../../components/gestao/popover.jsx';
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '../../components/gestao/sheet.jsx';
import { Switch } from '../../components/gestao/switch.jsx';
import { Tabs, TabsList, TabsTrigger } from '../../components/gestao/tabs.jsx';
import { cn } from '../../lib/utils.js';
import { FOCO } from '../financeiro/aparencia.js';
import { ABA, ABAS, MIOLO, TELA } from '../professores/aparencia.js';
import { ESCOLHIDA, PILULA } from './aparencia.js';

// ── A tela ─────────────────────────────────────────────────────────────────
// O título, uma linha de apoio e, à direita, o que se faz nela.
export function TelaDoCrm({ titulo, nota, acao, voltar, children }) {
  return (
    <div className={cn('gestao bg-background', TELA)}>
      <div className={MIOLO}>
        {voltar}
        <header className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
          <div className="min-w-0">
            <h1 className="text-[clamp(28px,3vw,36px)] leading-[1.1] font-bold tracking-[-.025em]">{titulo}</h1>
            {nota && <div className="mt-1.5 text-[15px] leading-5 text-muted-foreground">{nota}</div>}
          </div>
          {acao && <div className="flex flex-wrap items-center gap-2">{acao}</div>}
        </header>
        {children}
      </div>
    </div>
  );
}

// As abas em pílula. itens: [{ id, nome, n, novo }]; `n` é a contagem ao lado
// do nome e `novo` a deixa em laranja, porque pede atenção.
export function AbasDoCrm({ rotulo, itens, valor, onValor, children }) {
  return (
    <Tabs value={valor} onValueChange={onValor} className="gap-6">
      <TabsList aria-label={rotulo} className={ABAS}>
        {itens.map((i) => (
          <TabsTrigger key={i.id} value={i.id} className={ABA}>
            {i.nome}
            {i.n > 0 && <> <span className={cn('tabular-nums', i.novo ? 'font-semibold text-marca-texto' : 'font-normal text-muted-foreground')}>{i.n}{i.novo ? ` ${i.novo}` : ''}</span></>}
          </TabsTrigger>
        ))}
      </TabsList>
      {children}
    </Tabs>
  );
}

// ── Textos ─────────────────────────────────────────────────────────────────
// A explicação fica atrás do "i", para a tela não virar um manual.
export function Dica({ sobre, children, className }) {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button type="button" aria-label={`Saiba mais: ${sobre}`} className={cn('relative inline-grid size-6 shrink-0 place-items-center rounded-full align-[-6px] text-muted-foreground after:absolute after:-inset-2.5 hover:text-foreground', FOCO, className)}>
          <Info className="size-4" aria-hidden="true" />
        </button>
      </PopoverTrigger>
      <PopoverContent side="top" sideOffset={6} collisionPadding={16} className="z-[240] w-[300px] gap-2 text-[14px] leading-5">{children}</PopoverContent>
    </Popover>
  );
}

export const Erro = ({ id, children }) => (children ? <p id={id} role="alert" className="text-[14px] leading-5 text-grave-texto">{children}</p> : null);

// ── Formulário ─────────────────────────────────────────────────────────────
// `dica` abre no "i" e `nota` fica à vista embaixo do campo.
export function Rotulado({ rotulo, htmlFor, dica, nota, notaId, erro, erroId, className, children }) {
  const Nome = htmlFor ? 'label' : 'p';
  return (
    <div className={cn('flex min-w-0 flex-col gap-1.5', className)}>
      <div className="flex min-h-6 items-center gap-0.5">
        <Nome htmlFor={htmlFor} className="text-[14px] font-semibold">{rotulo}</Nome>
        {dica && <Dica sobre={typeof rotulo === 'string' ? rotulo : 'este campo'}>{dica}</Dica>}
      </div>
      {children}
      {nota && !erro && <p id={notaId} className="text-[13px] leading-[18px] text-muted-foreground">{nota}</p>}
      <Erro id={erroId}>{erro}</Erro>
    </div>
  );
}

// O campo numérico curto, no meio de uma frase ou à direita de uma linha.
export const CampoCurto = ({ className, ...resto }) => (
  <Input autoComplete="off" className={cn('h-9 w-16 rounded-xl px-2 text-center text-[15px] font-medium tabular-nums [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none pointer-coarse:h-11 md:text-[15px]', className)} {...resto} />
);

// Uma escolha entre poucas, em pílulas que se tocam. opcoes: [[id, nome]].
export function Segmento({ rotulo, opcoes, valor, onValor, className }) {
  return (
    <div role="radiogroup" aria-label={rotulo} className={cn('inline-flex w-fit max-w-full overflow-x-auto overscroll-x-contain rounded-full bg-muted p-[3px] [scrollbar-width:none]', className)}>
      {opcoes.map(([id, nome]) => (
        <button
          key={id} type="button" role="radio" aria-checked={valor === id} onClick={() => onValor(id)}
          className={cn('inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full px-3.5 text-[14px] whitespace-nowrap transition-colors focus-visible:ring-inset motion-reduce:transition-none pointer-coarse:h-11', FOCO, valor === id ? 'bg-background font-semibold shadow-sm dark:bg-foreground/15' : 'text-muted-foreground hover:text-foreground')}
        >
          {nome}
        </button>
      ))}
    </div>
  );
}

// Uma pílula que liga e desliga sozinha, para marcar várias.
export function Marca({ on, onClick, icone: Icone, className, children, ...resto }) {
  return (
    <button type="button" aria-pressed={on} onClick={onClick} className={cn(PILULA, on && ESCOLHIDA, className)} {...resto}>
      {on ? <Check className="size-4" strokeWidth={2.4} aria-hidden="true" /> : Icone && <Icone className="size-4 text-muted-foreground" aria-hidden="true" />}{children}
    </button>
  );
}

// Uma linha com a chave à direita. `dica` guarda a explicação.
export function LinhaDaChave({ nome, dica, nota, ligada, onMudar, trava = false, className }) {
  const id = useId();
  return (
    <div className={cn('flex min-h-[52px] items-center justify-between gap-4 border-b border-border py-2 last:border-b-0', className)}>
      <div className="min-w-0">
        <span className="flex items-center gap-0.5"><label htmlFor={id} className="text-[15px]">{nome}</label>{dica && <Dica sobre={nome}>{dica}</Dica>}</span>
        {nota && <p className="text-[13px] leading-[18px] text-muted-foreground">{nota}</p>}
      </div>
      <Switch id={id} checked={ligada} onCheckedChange={onMudar} disabled={trava} />
    </div>
  );
}

// ── A pergunta antes de agir ───────────────────────────────────────────────
// `pontos` é a lista do que muda; a falha aparece dentro, e a janela fica.
export function Pergunta({ aberta, titulo, frase, pontos = [], botao, fazendo, gravando = false, erro = '', grave = false, voltar = 'Agora não', onConfirmar, onFechar }) {
  const lista = pontos.filter(Boolean);
  return (
    <Dialog open={aberta} onOpenChange={(v) => { if (!v && !gravando) onFechar(); }}>
      <DialogContent showCloseButton={false} className="gap-5 sm:max-w-[440px]">
        <DialogHeader>
          <DialogTitle className="text-[19px] leading-6 font-semibold tracking-[-.01em]">{titulo}</DialogTitle>
          <DialogDescription className="text-[15px] leading-[22px]">{frase}</DialogDescription>
        </DialogHeader>
        {lista.length > 0 && (
          <ul className="flex flex-col gap-2 text-[14px] leading-5 text-muted-foreground">
            {lista.map((p) => <li key={p} className="flex gap-2.5"><i aria-hidden="true" className="mt-2 size-1 shrink-0 rounded-full bg-current" />{p}</li>)}
          </ul>
        )}
        <Erro>{erro}</Erro>
        <DialogFooter>
          <Button type="button" variant="secondary" size="lg" aria-disabled={gravando || undefined} onClick={() => { if (!gravando) onFechar(); }}>{voltar}</Button>
          <Button type="button" variant={grave ? 'destructive' : 'default'} size="lg" aria-disabled={gravando || undefined} onClick={() => { if (!gravando) onConfirmar(); }}>{gravando ? fazendo || 'Salvando…' : botao}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ── A gaveta de editar ─────────────────────────────────────────────────────
// `ao` é o que fica ao lado do formulário (a prévia). `pe` é o rodapé inteiro.
// Com `rascunho`, o clique fora não a fecha. `aoAbrir` escolhe onde pôr o foco. Durante a gravação, nada a fecha.
const LARGURA = { estreita: 'data-[side=right]:sm:max-w-[480px]', larga: 'data-[side=right]:sm:max-w-[960px]' };
export function GavetaDoCrm({ aberta = true, titulo, sub, larga = false, rascunho = false, gravando = false, aoLado, pe, onFechar, aoAbrir, children }) {
  const fechar = () => { if (!gravando) onFechar(); };
  return (
    <Sheet open={aberta} onOpenChange={(v) => { if (!v) fechar(); }}>
      <SheetContent
        className={cn('gap-0 data-[side=right]:w-full', LARGURA[larga ? 'larga' : 'estreita'])}
        // Sem pedido, o foco fica na gaveta: no celular, focar um campo abriria o teclado.
        onOpenAutoFocus={(e) => { e.preventDefault(); if (aoAbrir) aoAbrir(); else e.currentTarget.focus(); }}
        onInteractOutside={rascunho || gravando ? (e) => e.preventDefault() : undefined}
        {...(sub ? {} : { 'aria-describedby': undefined })}
      >
        <header className="px-6 pt-6 pr-16 pb-4">
          <SheetTitle className="text-[22px] leading-7 font-bold tracking-[-.02em] [overflow-wrap:anywhere]">{titulo}</SheetTitle>
          {sub && <SheetDescription className="mt-0.5 text-[15px] leading-5">{sub}</SheetDescription>}
        </header>
        <div inert={gravando || undefined} className="relative min-h-0 flex-1 overflow-y-auto overscroll-contain px-6 pb-8">
          {aoLado ? (
            <div className="grid gap-x-10 gap-y-8 lg:grid-cols-[minmax(0,1fr)_300px]">
              <div className="flex min-w-0 flex-col gap-7">{children}</div>
              <aside className="min-w-0 self-start lg:sticky lg:top-0">{aoLado}</aside>
            </div>
          ) : <div className="flex flex-col gap-7">{children}</div>}
        </div>
        {pe && <footer className="flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-border px-6 py-4 pb-[max(16px,env(safe-area-inset-bottom))]">{pe}</footer>}
      </SheetContent>
    </Sheet>
  );
}

// O rodapé de sempre: à esquerda o apagar e o que falta; à direita, Cancelar e
// a principal. `apagar` é { texto, pergunta, onApagar, pedindo, setPedindo }.
export function PeDaGaveta({ aviso, erro = false, apagar, gravando, botao, fazendo = 'Salvando…', onCancelar, onSalvar }) {
  if (apagar?.pedindo) {
    return (
      <>
        <p className="min-w-0 flex-1 basis-[200px] text-[15px]">{apagar.pergunta}</p>
        <Button type="button" variant="secondary" size="lg" onClick={() => apagar.setPedindo(false)}>Não</Button>
        <Button type="button" variant="destructive" size="lg" aria-disabled={gravando || undefined} onClick={() => { if (!gravando) apagar.onApagar(); }}>{apagar.texto}</Button>
      </>
    );
  }
  return (
    <>
      {apagar && <Button type="button" variant="ghost" size="lg" className="-ml-3 text-grave-texto hover:text-grave-texto" onClick={() => apagar.setPedindo(true)}>{apagar.texto}</Button>}
      <p role="status" className={cn('min-w-0 flex-1 basis-[180px] text-[14px] leading-5', erro ? 'text-grave-texto' : 'text-muted-foreground', !aviso && 'max-sm:hidden')}>{aviso}</p>
      <div className="flex gap-2 max-sm:w-full max-sm:*:flex-1">
        <Button type="button" variant="secondary" size="lg" aria-disabled={gravando || undefined} onClick={() => { if (!gravando) onCancelar(); }}>Cancelar</Button>
        <Button type="button" size="lg" aria-disabled={gravando || undefined} onClick={() => { if (!gravando) onSalvar(); }}>{gravando ? fazendo : botao}</Button>
      </div>
    </>
  );
}

// ── Listas ─────────────────────────────────────────────────────────────────
export const Quadro = ({ as: Peca = 'section', className, ...resto }) => <Peca data-assunto="neutro" className={cn('min-w-0 rounded-[22px] bg-tinta', className)} {...resto} />;

// A casca das janelas da ficha na STRONIX Gestão e as peças que elas dividem: o
// assunto no alto, o que escolher no meio e um botão principal no pé, com o que
// falta escrito ao lado. No celular ela sobe do pé da tela.
import { useId, useRef, useState } from 'react';
import { ArrowRight, Check, ChevronRight } from 'lucide-react';
import { Button } from '../../components/gestao/button.jsx';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '../../components/gestao/dialog.jsx';
import { Switch } from '../../components/gestao/switch.jsx';
import { cn } from '../../lib/utils.js';

const LARGURA = { normal: 'sm:max-w-[500px]', larga: 'sm:max-w-[720px]', inteira: 'sm:max-w-[940px]' };
const CAIXA = 'rounded-[20px] bg-muted';

// `falta` é o texto do que ainda falta: o botão fica apagado, e o clique nele
// leva o foco ao primeiro controle do bloco marcado com data-falta. `acima` é da
// janela que abre em cima de uma gaveta. A gravação que falha escreve o `erro`.
// `segundo` ({ texto, onClick }) é a outra saída, ao lado da principal e com a mesma
// exigência. Durante a gravação só o X fecha: Esc e o clique fora ficam parados.
export function JanelaDaFicha({ titulo, sub, assunto = 'neutro', Icone, tamanho = 'normal', botao, onConfirmar, falta = '', nota = null, voltar = 'Voltar', onVoltar, segundo = null, acoes = null, salvando = false, salvandoTexto = 'Salvando…', erro = '', acima = false, slot, onFechar, children }) {
  const corpoRef = useRef(null);
  // Sem gatilho próprio, o Radix deixaria o foco no body ao fechar: ele volta a quem abriu.
  const [abriu] = useState(() => document.activeElement);
  const tentar = (agir) => {
    if (salvando) return;
    if (falta) { corpoRef.current?.querySelector('[data-falta] :is(button, input, textarea):not(:disabled)')?.focus(); return; }
    agir();
  };
  return (
    <Dialog open onOpenChange={(o) => { if (!o) onFechar(); }}>
      <DialogContent
        data-assunto={assunto}
        overlayClassName={acima ? 'z-[200]' : undefined}
        onEscapeKeyDown={(e) => { if (salvando) e.preventDefault(); }}
        onInteractOutside={(e) => { if (salvando) e.preventDefault(); }}
        onCloseAutoFocus={(e) => { e.preventDefault(); if (document.activeElement === document.body && abriu?.isConnected) abriu.focus(); }}
        onOpenAutoFocus={(e) => { e.preventDefault(); e.currentTarget.focus(); }}
        className={cn(
          'flex max-h-[calc(100dvh-32px)] flex-col gap-0 overflow-hidden p-0 [&>[data-slot=dialog-close]]:z-10',
          'max-sm:top-auto max-sm:bottom-0 max-sm:max-h-[calc(100dvh-24px)] max-sm:max-w-full max-sm:translate-y-0 max-sm:rounded-b-none',
          LARGURA[tamanho],
          acima && 'z-[210]',
        )}
      >
        <header className="flex items-start gap-3.5 px-5 pt-5 pr-16 pb-4 sm:px-6 sm:pt-6">
          {Icone && (
            <span aria-hidden="true" className="grid size-11 shrink-0 place-items-center rounded-full bg-tinta-forte text-assunto-texto">
              <Icone className="size-[21px]" strokeWidth={2.1} />
            </span>
          )}
          <div className="min-w-0 self-center">
            <DialogTitle className="text-[20px] leading-6 font-bold tracking-tight">{titulo}</DialogTitle>
            <DialogDescription className="mt-0.5 text-[14px] leading-5">{sub}</DialogDescription>
          </div>
        </header>
        {/* relative: o que é só para leitor de tela fica preso aqui, senão a janela inteira rola. */}
        <div ref={corpoRef} data-corpo inert={salvando} className="relative flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto overscroll-contain px-5 pt-1 pb-6 sm:px-6">{children}</div>
        {erro && <p role="alert" data-assunto="grave" className="border-t bg-tinta px-5 py-3 text-[14px] leading-5 font-medium text-assunto-texto sm:px-6">{erro}</p>}
        <footer className="flex flex-wrap items-center gap-2 border-t bg-popover px-5 pt-4 pb-[max(16px,env(safe-area-inset-bottom))] sm:px-6">
          <p role="status" className="min-w-0 flex-1 basis-[150px] text-[14px] leading-5 text-muted-foreground max-sm:basis-full max-sm:empty:hidden">{salvando ? salvandoTexto : falta || nota}</p>
          {acoes}
          <div className="flex flex-wrap gap-2 max-sm:w-full sm:ml-auto sm:justify-end">
            {voltar && <Button type="button" size="lg" variant="secondary" className="max-sm:h-11 max-sm:flex-1" aria-disabled={salvando || undefined} onClick={() => { if (!salvando) onVoltar(); }}>{voltar}</Button>}
            {segundo && <Button type="button" size="lg" variant="outline" className="px-5 max-sm:h-11 max-sm:flex-1" aria-disabled={Boolean(falta) || salvando || undefined} onClick={() => tentar(segundo.onClick)}>{segundo.texto}</Button>}
            {botao && <Button type="button" size="lg" data-slot={slot} className="px-5 max-sm:h-11 max-sm:flex-[1.4]" aria-disabled={Boolean(falta) || salvando || undefined} onClick={() => tentar(onConfirmar)}>{botao}</Button>}
          </div>
        </footer>
      </DialogContent>
    </Dialog>
  );
}

// A linha dos passos: o que já foi escolhido fica à vista e volta com um toque.
export function Passos({ passos, atual, nomes, valores, onIr }) {
  const i = passos.indexOf(atual);
  return (
    <nav aria-label="Passos">
      <ol className="flex gap-1.5">
        {passos.map((p, j) => (
          <li key={p} className="min-w-0 flex-1">
            <button
              type="button"
              disabled={j >= i}
              aria-current={j === i ? 'step' : undefined}
              aria-label={`Passo ${j + 1} de ${passos.length}: ${nomes[p]}${j < i && valores[p] ? `, ${valores[p]}. Mudar` : ''}`}
              onClick={() => onIr(p)}
              className={cn('relative flex w-full flex-col rounded-lg text-left outline-none focus-visible:anel-foco', j < i && 'after:absolute after:inset-x-0 after:-top-5 after:h-11 sm:after:hidden sm:pointer-coarse:min-h-11')}
            >
              <span className={cn('block h-1 rounded-full', j <= i ? 'bg-marca' : 'bg-foreground/12')} />
              <span className={cn('mt-2 hidden truncate text-[13px] leading-[18px] sm:block', j === i ? 'font-semibold' : 'text-muted-foreground')}>{nomes[p]}</span>
              <span className="hidden min-h-[18px] truncate text-[13px] leading-[18px] font-medium text-marca-texto sm:block">{j < i ? valores[p] : ''}</span>
            </button>
          </li>
        ))}
      </ol>
      <p className="mt-2 text-[13px] text-muted-foreground sm:hidden">{i + 1} de {passos.length}, {nomes[atual].toLowerCase()}</p>
    </nav>
  );
}

export const TituloDoPasso = ({ children, nota, ref }) => (
  <div className="px-1">
    <h3 ref={ref} tabIndex={-1} className="text-[18px] leading-6 font-semibold outline-none">{children}</h3>
    {nota && <p className="mt-0.5 text-[14px] leading-5 text-muted-foreground">{nota}</p>}
  </div>
);

export const Grupo = ({ titulo, falta = false, className, children, ...resto }) => (
  <section data-falta={falta || undefined} className="min-w-0" {...resto}>
    {titulo && <h4 className="px-1 pb-1.5 text-[14px] font-semibold">{titulo}</h4>}
    <div className={cn('divide-y divide-border overflow-hidden', CAIXA, className)}>{children}</div>
  </section>
);

export const Linha = ({ nome, nota, children }) => (
  <div className="flex min-h-12 items-center justify-between gap-4 px-4 py-2 text-[15px]">
    <span className="min-w-0">
      <span className="block leading-5">{nome}</span>
      {nota && <span className="block text-[13px] leading-[18px] text-muted-foreground">{nota}</span>}
    </span>
    <span className="text-right font-medium tabular-nums [overflow-wrap:anywhere]">{children}</span>
  </div>
);

export function Chave({ nome, nota, ligada, onMudar }) {
  const id = useId();
  return (
    <div className="flex min-h-13 items-center justify-between gap-4 px-4 py-2.5 text-[15px]">
      <label htmlFor={id} className="min-w-0 flex-1 cursor-pointer">
        {nome}
        {nota && <span className="block text-[13px] leading-[18px] text-muted-foreground">{nota}</span>}
      </label>
      <Switch id={id} checked={ligada} onCheckedChange={onMudar} />
    </div>
  );
}

export const Redondo = ({ ligado }) => (
  <span aria-hidden="true" className={cn('grid size-[22px] shrink-0 place-items-center rounded-full border-[1.5px] border-foreground/25', ligado && 'border-transparent bg-primary text-primary-foreground')}>
    {ligado && <Check className="size-3.5" strokeWidth={3} />}
  </span>
);

// Uma linha grande que escolhe e já leva ao próximo passo. Com `fica`, é uma
// escolha na mesma tela: a apagada mostra o círculo vazio, e não a seta.
export const Opcao = ({ nome, nota, selo, Icone, assunto, ligada, desligada = false, fica = false, onClick }) => (
  <button
    type="button"
    aria-pressed={ligada}
    aria-disabled={desligada || undefined}
    data-assunto={assunto}
    onClick={() => { if (!desligada) onClick(); }}
    className={cn('flex min-h-[68px] w-full items-center gap-3.5 px-4 py-3 text-left outline-none transition-colors focus-visible:anel-foco focus-visible:ring-inset', desligada ? 'cursor-not-allowed' : 'hover:bg-foreground/[.03]')}
  >
    {Icone && (
      <span aria-hidden="true" className="grid size-10 shrink-0 place-items-center rounded-full bg-tinta-forte text-assunto-texto">
        <Icone className="size-5" strokeWidth={2} />
      </span>
    )}
    <span className="min-w-0 flex-1">
      <span className={cn('flex flex-wrap items-center gap-x-2 text-[16px] leading-6 font-medium', desligada && 'text-muted-foreground')}>
        {nome}
        {selo && <span className="rounded-full bg-tinta-forte px-2 text-[13px] leading-5 font-semibold text-assunto-texto">{selo}</span>}
      </span>
      {nota && <span className="block text-[14px] leading-5 text-muted-foreground">{nota}</span>}
    </span>
    {ligada || (fica && !desligada) ? <Redondo ligado={ligada} /> : !desligada && <ChevronRight aria-hidden="true" className="size-5 shrink-0 text-muted-foreground" />}
  </button>
);

export const ACESA = 'bg-marca/14 dark:bg-foreground/[.12] text-marca-texto ring-[1.5px] ring-marca ring-inset';

// Um item que se marca, com o valor ao lado: a parcela que entra, onde a cobrança cai.
export const Marcar = ({ nome, nota, notaClasse = 'text-muted-foreground', valor, ligada, desligada = false, onClick }) => (
  <button
    type="button"
    aria-pressed={ligada}
    aria-disabled={desligada || undefined}
    onClick={() => { if (!desligada) onClick(); }}
    className={cn('flex min-h-14 items-center gap-3 rounded-[16px] border px-3.5 py-2 text-left outline-none hover:bg-foreground/[.04] focus-visible:anel-foco aria-disabled:cursor-default aria-disabled:hover:bg-transparent', ligada && cn('border-transparent hover:bg-marca/14 dark:hover:bg-foreground/[.16]', ACESA))}
  >
    {!desligada && <Redondo ligado={ligada} />}
    <span className="min-w-0 flex-1">
      <span className="block truncate text-[15px] leading-5 font-medium">{nome}</span>{' '}
      {nota && <span className={cn('block text-[13px] leading-[18px]', notaClasse)}>{nota}</span>}
    </span>{' '}
    {valor && <span className="shrink-0 text-[15px] font-semibold tabular-nums">{valor}</span>}
  </button>
);

// O que muda depois de confirmar: antes, seta e depois.
export const Muda = ({ nome, de, para, children }) => (
  <section className="rounded-[20px] bg-tinta px-4 py-3.5" aria-live="polite">
    <p className="text-[13px] font-semibold text-assunto-texto">{nome}</p>
    {para && <p className="mt-1 flex flex-wrap items-center gap-x-2.5 text-[19px] leading-7 font-semibold tracking-tight tabular-nums">
      {de && (
        <>
          <span className="text-[17px] font-normal text-muted-foreground"><span className="sr-only">De </span>{de}</span>
          <ArrowRight className="size-[18px] text-assunto-texto" strokeWidth={2.4} role="img" aria-label="para" />
        </>
      )}
      <span>{para}</span>
    </p>}
    {children && <p className="mt-1.5 text-[14px] leading-5">{children}</p>}
  </section>
);

export const Aviso = ({ titulo, assunto = 'atencao', children }) => (
  <section data-assunto={assunto} role="status" className="rounded-[20px] bg-tinta px-4 py-3.5 text-[14px] leading-5">
    {titulo && <p className="text-[15px] font-semibold text-assunto-texto">{titulo}</p>}
    <div>{children}</div>
  </section>
);

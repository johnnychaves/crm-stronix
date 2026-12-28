// As peças das páginas de Configurações da STRONIX Gestão: a linha com um
// controle à direita, o campo que grava ao sair, o bloco com título, as pílulas
// e a lista. Nenhuma grava sozinha: quem usa diz o que fazer.
import { useContext, useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronRight, Ellipsis, Plus, TriangleAlert, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button } from '../../components/gestao/button.jsx';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '../../components/gestao/dropdown-menu.jsx';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../../components/gestao/select.jsx';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '../../components/gestao/sheet.jsx';
import { CascaDasConfiguracoes, useAssunto } from '../../components/layout/cascaDaGestao.js';
import { AppLink } from '../../components/nav/AppLink.jsx';
import { CAMPO, FOCO, QUADRO } from './estilos.js';

export function Aviso({ children }) {
  return (
    <span className="inline-flex items-center gap-1.5 font-medium text-atencao-texto">
      <TriangleAlert className="size-4 shrink-0" strokeWidth={2} aria-hidden="true" />{children}
    </span>
  );
}

// O que fica ao lado do título da página (a chave que a liga, o mês, o Novo).
export function AoLadoDoTitulo({ children }) {
  const casca = useContext(CascaDasConfiguracoes);
  // Fora da casca (um teste, por exemplo) fica onde está, para a ação não sumir.
  if (!casca) return children;
  if (!casca.lugar) return null;
  return createPortal(children, casca.lugar);
}

export function Linha({ nome, ajuda, erro, children, className }) {
  return (
    <div className={cn('flex min-h-[58px] items-center justify-between gap-5 border-b border-border py-2.5 last:border-b-0', className)}>
      <div className="min-w-0">
        <p className="text-[16px]">{nome}</p>
        {ajuda && <p className="text-[14px] leading-snug text-muted-foreground">{ajuda}</p>}
        {erro && <p role="alert" className="text-[14px] leading-snug text-grave-texto">{erro}</p>}
      </div>
      <div className="flex shrink-0 items-center justify-end gap-2">{children}</div>
    </div>
  );
}

// Campo que grava ao sair ou no Enter. `valor` é o texto do que está gravado;
// `gravar(texto)` devolve false (ou uma promessa de false) quando não gravou, e
// o campo volta ao valor. Sem mudança, não chama. O valor que chega de fora só
// entra com o campo em repouso.
export function CampoQueGrava({ valor, gravar, nome, sufixo, numero = false, className, ...resto }) {
  const [texto, setTexto] = useState(null);
  const id = useId();
  const sair = async () => {
    if (texto == null) return;
    const novo = texto.trim();
    if (novo !== String(valor)) await gravar(novo);
    setTexto(null);
  };
  return (
    <span className="flex items-center gap-2 text-[15px] text-muted-foreground">
      <input
        {...resto}
        id={id}
        aria-label={sufixo ? `${nome}, em ${sufixo}` : nome}
        inputMode={numero ? 'decimal' : undefined}
        autoComplete="off"
        value={texto ?? valor}
        onChange={(e) => setTexto(e.target.value)}
        onBlur={sair}
        onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') setTexto(null); }}
        className={cn(CAMPO, numero ? 'w-16 px-2 text-center tabular-nums' : 'w-[min(300px,46vw)] px-3', className)}
      />
      {sufixo && <span aria-hidden="true" className="min-w-[2.2em]">{sufixo}</span>}
    </span>
  );
}

// `solto` é o quadro sem linhas dentro, que precisa da própria folga.
export function Bloco({ nome, ajuda, acao, children, apagado = false, solto = false, className }) {
  return (
    <section className={cn('mt-9 first:mt-7', className)} aria-label={typeof nome === 'string' ? nome : undefined}>
      {(nome || acao) && (
        <div className="flex min-h-9 flex-wrap items-center justify-between gap-x-4 gap-y-2">
          {nome ? <h2 className="text-[17px] font-semibold tracking-[-.01em]">{nome}</h2> : <p className="min-w-0 flex-1 basis-60 text-[14px] leading-snug text-muted-foreground">{ajuda}</p>}
          {acao}
        </div>
      )}
      {ajuda && (nome || !acao) && <p className="max-w-[62ch] text-[14px] leading-snug text-muted-foreground">{ajuda}</p>}
      <div data-slot="quadro" className={cn('mt-2.5', QUADRO, solto ? 'py-5' : 'py-1.5', apagado && 'opacity-45')} inert={apagado}>{children}</div>
    </section>
  );
}

const PILULAS = 'relative in-data-[slot=quadro]:bg-tinta-forte inline-flex max-w-full overflow-x-auto overscroll-x-contain rounded-full bg-muted p-[3px] [scrollbar-width:none]';
const PILULA = `relative inline-grid shrink-0 grid-flow-col place-items-center rounded-full font-medium whitespace-nowrap text-muted-foreground transition-colors in-data-[slot=quadro]:text-foreground hover:text-foreground motion-reduce:transition-none ${FOCO} focus-visible:ring-inset pointer-coarse:h-11`;
const ACESA = 'bg-background text-foreground shadow-sm data-assunto:text-assunto-texto dark:bg-foreground/15';

// `itens` é [{ id, nome, pede, assunto }]; `pede` põe o ponto amarelo, e
// `assunto` é a cor do nome quando a pílula está acesa.
export function Pilulas({ itens, valor, mudar, rotulo, grande = false }) {
  const barraRef = useRef(null);
  // No celular a barra rola de lado: a acesa nunca fica cortada na beirada.
  useEffect(() => {
    const barra = barraRef.current;
    const acesa = barra?.querySelector('[aria-pressed=true]');
    if (acesa) barra.scrollLeft = acesa.offsetLeft - (barra.clientWidth - acesa.offsetWidth) / 2;
  }, [valor]);
  return (
    <div ref={barraRef} role="group" aria-label={rotulo} className={PILULAS}>
      {itens.map((it) => (
        <button
          key={it.id}
          type="button"
          data-assunto={it.assunto}
          aria-pressed={valor === it.id}
          onClick={() => mudar(it.id)}
          className={cn(PILULA, grande ? 'h-10 px-5 text-[15px] max-sm:px-4' : 'h-8 px-3.5 text-[14px]', valor === it.id && ACESA)}
        >
          {it.nome}
          {it.pede > 0 && (
            <span className="ml-1.5 inline-block size-2 rounded-full bg-atencao">
              <span className="sr-only">, {it.pede} para resolver</span>
            </span>
          )}
        </button>
      ))}
    </div>
  );
}

// Uma linha de lista que abre algo: com `to`, é um link; sem ele, um botão.
// `antes` é o que vem à esquerda do nome, e `acoes`, o que fica fora do clique
// (o menu dos três pontinhos).
// A lista que é a página inteira (pessoas, planos, perfis).
export function ListaDaPagina({ className, ...resto }) {
  return <ul data-slot="quadro" className={cn('mt-5', QUADRO, 'py-1.5', className)} {...resto} />;
}

export function LinhaQueAbre({ antes, nome, sub, valor, to, onClick, acoes, children, ...resto }) {
  const Peca = to ? AppLink : 'button';
  return (
    <li className="flex items-center gap-2 border-b border-border last:border-b-0">
      <Peca
        {...(to ? { to } : { type: 'button' })}
        onClick={onClick}
        className={cn('-mx-3 flex min-h-[62px] min-w-0 flex-1 items-center gap-3.5 rounded-2xl px-3 py-2.5 text-left transition-colors hover:bg-tinta-forte motion-reduce:transition-none', FOCO)}
        {...resto}
      >
        {antes}
        <span className="min-w-0 flex-1">
          <span className="block text-[16px] font-medium">{nome}</span>
          {sub && <span className="block text-[14px] leading-snug text-muted-foreground">{sub}</span>}
          {children}
        </span>
        {valor && <span className="shrink-0 text-right text-[15px] text-muted-foreground tabular-nums">{valor}</span>}
        <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
      </Peca>
      {acoes}
    </li>
  );
}

// O menu dos três pontinhos de uma linha: `itens` com { nome, icone, fazer,
// grave }. Item vazio sai.
export function MenuDaLinha({ de, itens }) {
  const lista = itens.filter(Boolean);
  if (!lista.length) return null;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon-lg" className="-mr-2.5 text-muted-foreground" aria-label={`Opções de ${de}`}><Ellipsis /></Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-52">
        {lista.map(({ nome, icone: Icone, fazer, grave }) => (
          <DropdownMenuItem key={nome} variant={grave ? 'destructive' : 'default'} onSelect={fazer}><Icone />{nome}</DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

// A escolha à direita de uma linha. O Radix não aceita valor vazio, então o ''
// ("Sem professor") anda por dentro como VAZIO.
const VAZIO = '__vazio';
export function Escolha({ nome, valor, opcoes, mudar, desligada = false, className }) {
  return (
    <Select value={valor === '' || valor == null ? VAZIO : String(valor)} onValueChange={(v) => mudar(v === VAZIO ? '' : v)} disabled={desligada}>
      <SelectTrigger aria-label={nome} className={cn('max-w-[min(260px,52vw)] text-[15px] pointer-coarse:h-11', className)}><SelectValue /></SelectTrigger>
      <SelectContent align="end">
        {opcoes.map((o) => (
          <SelectItem key={o.value === '' ? VAZIO : o.value} value={o.value === '' ? VAZIO : String(o.value)}>{o.label}</SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

const ORDINAIS = ['Primeir', 'Segund', 'Terceir', 'Quart', 'Quint', 'Sext'];
const nomeDaOrdem = (i, que) => {
  const fim = que.genero === 'a' ? 'a' : 'o';
  return `${ORDINAIS[i] ? ORDINAIS[i] + fim : `${i + 1}${fim === 'a' ? 'ª' : 'º'}`} ${que.nome}`;
};

// Uma lista de dias que se troca, tira e aumenta ("Primeira chamada, 7 dias").
// `que` é { nome, genero }; `valores` já vem na ordem da tela. As três ações
// devolvem false quando não gravaram. Quem tira o aviso da falha é quem grava.
export function ListaDeDias({ que, valores, sufixo = 'dias', trocar, tirar, incluir, max = Infinity, novo }) {
  const [abrindo, setAbrindo] = useState(false);
  const cheia = valores.length >= max;
  return (
    <>
      {valores.map((n, i) => (
        <Linha key={n} nome={nomeDaOrdem(i, que)}>
          <CampoQueGrava numero nome={nomeDaOrdem(i, que)} sufixo={sufixo} valor={String(n)} gravar={(t) => trocar(n, t)} />
          <Button
            variant="ghost" size="icon-lg" className="text-muted-foreground pointer-coarse:size-11"
            aria-label={`Tirar ${n} ${sufixo}`} disabled={valores.length === 1} onClick={() => tirar(n)}
          >
            <X aria-hidden="true" />
          </Button>
        </Linha>
      ))}
      {abrindo && !cheia && (
        <Linha nome={novo}>
          <CampoQueGrava
            numero autoFocus nome={novo} sufixo={sufixo} valor=""
            gravar={async (t) => { if (await incluir(t) !== false) setAbrindo(false); }}
          />
          <Button variant="ghost" size="icon-lg" className="text-muted-foreground pointer-coarse:size-11" aria-label="Desistir" onMouseDown={(e) => e.preventDefault()} onClick={() => setAbrindo(false)}>
            <X aria-hidden="true" />
          </Button>
        </Linha>
      )}
      {!abrindo && !cheia && (
        <Button variant="ghost" size="lg" className="mt-2 -ml-3" onClick={() => setAbrindo(true)}>
          <Plus data-icon="inline-start" aria-hidden="true" />{novo}
        </Button>
      )}
    </>
  );
}

// A gaveta de editar, com o rodapé fixo. Fechada, guarda o último conteúdo até
// a animação acabar (quem usa mantém o valor). Com `rascunho`, o clique fora não
// a fecha: um toque errado apagaria o que a pessoa escreveu.
export function Gaveta({ aberta, fechar, titulo, frase, rodape, aoAbrir, aoFechar, rascunho = false, children }) {
  // A gaveta abre no body, fora de quem tem a cor do grupo.
  const assunto = useAssunto();
  return (
    <Sheet open={aberta} onOpenChange={(v) => { if (!v) fechar(); }}>
      <SheetContent data-assunto={assunto} className="gap-0 data-[side=right]:w-full data-[side=right]:sm:max-w-[480px]" onOpenAutoFocus={aoAbrir} onCloseAutoFocus={aoFechar} onInteractOutside={rascunho ? (e) => e.preventDefault() : undefined} {...(frase ? {} : { 'aria-describedby': undefined })}>
        <SheetHeader className="px-6 pt-6 pb-2">
          <SheetTitle className="pr-10 text-[22px] font-bold tracking-[-.02em]">{titulo}</SheetTitle>
          {frase && <SheetDescription className="text-[15px]">{frase}</SheetDescription>}
        </SheetHeader>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-6 pb-6">{children}</div>
        {rodape && <div className="flex items-center justify-between gap-3 border-t border-border px-6 py-4">{rodape}</div>}
      </SheetContent>
    </Sheet>
  );
}

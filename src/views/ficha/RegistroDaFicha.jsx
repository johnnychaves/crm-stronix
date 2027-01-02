// O Registro geral na ficha da Gestão: tudo o que mudou, por mês, com o antes e o
// depois, quem fez e o motivo no toque. Só leitura: ninguém edita nem apaga. As
// regras moram no useRegistroGeral.
//
// É uma gaveta, e não a janela do meio: o tutorial em balões é `fixed` e mora DENTRO
// dela, e na janela centralizada (que tem transform) ele ficaria cortado.
import { ChevronDown, Download, HelpCircle, Lock, Search } from 'lucide-react';
import { Button } from '../../components/gestao/button.jsx';
import {
  DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuTrigger,
} from '../../components/gestao/dropdown-menu.jsx';
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '../../components/gestao/sheet.jsx';
import { Passeio } from '../../components/tutorial/Passeio.jsx';
import { resumoDe, useRegistroGeral } from '../../hooks/useRegistroGeral.js';
import { diasTexto } from '../../lib/registro.js';
import { CATEGORIA, PERIODOS_REGISTRO, diaMes, horaMin, porMes } from '../../lib/registroLeitura.js';
import { cn } from '../../lib/utils.js';

// A cor do assunto de cada tipo, sempre com o nome no texto.
const ASSUNTO = { contrato: 'azul', financeiro: 'ciano', responsaveis: 'roxo', acesso: 'laranja' };
const Ponto = ({ categoria }) => <span data-assunto={ASSUNTO[categoria] || 'neutro'} aria-hidden="true" className="size-2 shrink-0 rounded-full bg-assunto" />;

function Filtro({ nome, texto, children }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button type="button" variant={texto ? 'default' : 'secondary'} className="max-w-full rounded-full text-[14px] pointer-coarse:h-11" aria-label={texto ? `${nome}: ${texto}` : nome}>
          <span className="truncate">{texto || nome}</span><ChevronDown aria-hidden="true" className="size-4" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent className="min-w-52">{children}</DropdownMenuContent>
    </DropdownMenu>
  );
}

const Escolhas = ({ itens, valor, onMudar }) => (
  <DropdownMenuRadioGroup value={valor} onValueChange={onMudar}>
    {itens.map((i) => <DropdownMenuRadioItem key={i.id} value={i.id}>{i.nome}</DropdownMenuRadioItem>)}
  </DropdownMenuRadioGroup>
);

function Filtros({ f, pessoas, categorias }) {
  return (
    <div className="flex flex-col gap-2.5">
      <label data-tutorial="registro-busca" className="flex h-11 items-center gap-2.5 rounded-full bg-foreground/[.05] px-4 has-focus-visible:anel-foco dark:bg-foreground/[.08]">
        <span className="sr-only">Buscar no registro</span>
        <Search aria-hidden="true" className="size-[18px] shrink-0 text-muted-foreground" />
        <input
          value={f.busca} onChange={(e) => f.setBusca(e.target.value)} autoComplete="off" placeholder="Buscar plano, valor ou motivo"
          className="h-full min-w-0 flex-1 bg-transparent text-[16px] outline-none placeholder:text-muted-foreground sm:text-[15px]"
        />
      </label>
      <div className="flex flex-wrap items-center gap-2">
        <div data-tutorial="registro-filtros" className="flex flex-wrap items-center gap-2">
          <Filtro nome="Tipo" texto={f.cats.length === 1 ? CATEGORIA[f.cats[0]].nome : f.cats.length ? `${f.cats.length} tipos` : ''}>
            {categorias.map((c) => (
              <DropdownMenuCheckboxItem
                key={c.id} checked={f.cats.includes(c.id)} onSelect={(e) => e.preventDefault()}
                onCheckedChange={(on) => f.setCats(on ? [...f.cats, c.id] : f.cats.filter((x) => x !== c.id))}
              >
                <Ponto categoria={c.id} />{c.nome}
              </DropdownMenuCheckboxItem>
            ))}
          </Filtro>
          <Filtro nome="Período" texto={f.periodo !== 'tudo' ? PERIODOS_REGISTRO.find((p) => p.id === f.periodo)?.nome : ''}>
            <Escolhas itens={PERIODOS_REGISTRO} valor={f.periodo} onMudar={f.mudarPeriodo} />
          </Filtro>
          <Filtro nome="Quem fez" texto={f.pessoa ? pessoas.find((p) => p.id === f.pessoa)?.nome || 'Uma pessoa' : ''}>
            <Escolhas itens={[{ id: '', nome: 'Todos' }, ...pessoas]} valor={f.pessoa} onMudar={f.setPessoa} />
          </Filtro>
        </div>
        {f.ativos > 0 && <Button type="button" variant="ghost" className="rounded-full pointer-coarse:h-11" onClick={f.limpar}>Limpar</Button>}
      </div>
    </div>
  );
}

const Antes = ({ children }) => <span className="tabular-nums line-through decoration-muted-foreground/60">{children}</span>;

function Registro({ e, aberto, onAbrir, primeiro }) {
  const c = CATEGORIA[e.categoria] || CATEGORIA.contrato;
  const r = resumoDe(e);
  const dias = diasTexto(e.dias);
  const id = `registro-detalhe-${e.id}`;
  return (
    <li>
      <button
        type="button" data-tutorial={primeiro ? 'registro-linha' : undefined} aria-expanded={aberto} aria-controls={aberto ? id : undefined} onClick={onAbrir}
        className="flex min-h-16 w-full items-center gap-3 px-4 py-2.5 text-left outline-none hover:bg-foreground/[.03] focus-visible:anel-foco focus-visible:ring-inset"
      >
        <span className="w-11 shrink-0 text-[13px] leading-[18px] text-muted-foreground tabular-nums">{diaMes(e.em)}<br />{horaMin(e.em)}</span>
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-2">
            <Ponto categoria={e.categoria} /><span className="sr-only">{c.nome}: </span>
            <span className="truncate text-[15px] leading-5 font-medium">{e.titulo}</span>
          </span>
          {r && (
            <span className="block truncate text-[14px] leading-5 text-muted-foreground">
              {r.antes != null ? <><Antes>{r.antes}</Antes>{' → '}<span className="text-foreground tabular-nums">{r.depois}</span>{r.extra && ` ${r.extra}`}</> : r.texto}
            </span>
          )}
          {e.porNome && <span className="block truncate text-[13px] leading-[18px] text-muted-foreground">{e.porNome}</span>}
        </span>
        {dias && <span className={cn('shrink-0 text-[14px] font-medium tabular-nums', e.dias > 0 ? 'text-tranquilo-texto' : 'text-muted-foreground')}>{dias}</span>}
        <ChevronDown aria-hidden="true" className={cn('size-4 shrink-0 text-muted-foreground transition-transform', aberto && 'rotate-180')} />
      </button>
      {aberto && (
        <div id={id} className="flex flex-col gap-1.5 px-4 pt-1 pb-4 pl-[72px] text-[14px] leading-5">
          {e.alvo && <p>{e.alvo}</p>}
          {(e.mudancas || []).map((m, i) => (
            <p key={`m${i}`}><span className="text-muted-foreground">{m.rotulo}: <Antes>{m.antes}</Antes></span><span aria-label="mudou para">{' → '}</span><span className="font-medium tabular-nums">{m.depois}</span></p>
          ))}
          {(e.linhas || []).map((l, i) => <p key={`l${i}`}><span className="text-muted-foreground">{l.rotulo}: </span><span className="tabular-nums">{l.valor}</span></p>)}
          {e.texto && <p>{e.texto}</p>}
          {e.motivo && <p><span className="text-muted-foreground">Motivo: </span>{e.motivo}</p>}
          {!e.porNome && <p className="text-muted-foreground">Sem autor</p>}
          {e.legado && <p className="text-muted-foreground">Veio da linha do tempo, sem o valor de antes.</p>}
        </div>
      )}
    </li>
  );
}

const Vazio = ({ children, ...resto }) => <p className="px-6 py-14 text-center text-[15px] leading-6 text-pretty text-muted-foreground" {...resto}>{children}</p>;

export function RegistroDaFicha({ open, onOpenChange, db, lead, interactions, podeExportar = false, onCloseFocus, gestao = true, appUser = null }) {
  const {
    f, categorias, pessoas, todas, lista, erro, aberto, abrir, descricao, exportar,
    tituloRef, passos, passo, setPasso, fecharTutorial, mudarAberta, seguraEsc,
  } = useRegistroGeral({ open, onOpenChange, db, lead, interactions, podeExportar, gestao, appUser });

  return (
    <Sheet open={open} onOpenChange={mudarAberta}>
      <SheetContent
        className="gap-0 overflow-hidden sm:rounded-l-[28px] data-[side=right]:w-full data-[side=right]:border-0 data-[side=right]:sm:max-w-[560px]"
        onOpenAutoFocus={(e) => { e.preventDefault(); tituloRef.current?.focus(); }}
        onCloseAutoFocus={(e) => { if (onCloseFocus) { e.preventDefault(); onCloseFocus(); } }}
        onEscapeKeyDown={seguraEsc}
      >
        <header className="flex shrink-0 flex-col gap-4 px-5 pt-5 pb-4 sm:px-6">
          <div className="pr-10">
            <SheetTitle ref={tituloRef} tabIndex={-1} className="text-[20px] leading-7 font-semibold outline-none">Registro geral</SheetTitle>
            <div className="flex flex-wrap items-center gap-x-3">
              <SheetDescription className="text-[14px] leading-5">{descricao}</SheetDescription>
              {todas && (
                <button type="button" onClick={() => setPasso(0)} className="inline-flex min-h-8 items-center gap-1 rounded text-[14px] font-medium text-marca-texto outline-none hover:underline focus-visible:anel-foco pointer-coarse:min-h-11">
                  <HelpCircle aria-hidden="true" className="size-4" />Como usar
                </button>
              )}
            </div>
          </div>
          {todas?.length > 0 && <Filtros f={f} pessoas={pessoas} categorias={categorias} />}
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-4 sm:px-6">
          {erro && <Vazio role="alert">Não deu para ler o registro. Feche e abra de novo.</Vazio>}
          {!erro && !todas && <Vazio>Lendo o registro…</Vazio>}
          {todas?.length === 0 && <Vazio>Nenhum registro ainda. As próximas mudanças de contrato, parcelas e consultor aparecem aqui.</Vazio>}
          {todas?.length > 0 && lista.length === 0 && (
            <Vazio>Nenhum registro com esses filtros.{' '}
              <button type="button" onClick={f.limpar} className="relative rounded font-medium text-marca-texto outline-none after:absolute after:-inset-3 hover:underline focus-visible:anel-foco">Limpar</button>
            </Vazio>
          )}
          {porMes(lista).map((g) => (
            <section key={g.k} aria-label={g.k} className="mb-5">
              <h3 className="px-1 pb-2 text-[14px] font-semibold first-letter:uppercase">{g.k}</h3>
              <ol className="divide-y divide-border overflow-hidden rounded-[20px] bg-foreground/[.045] dark:bg-foreground/[.07]">
                {g.itens.map((e) => <Registro key={e.id} e={e} primeiro={e.id === lista[0]?.id} aberto={aberto === e.id} onAbrir={() => abrir(e.id)} />)}
              </ol>
            </section>
          ))}
        </div>
        <footer className="flex min-h-16 shrink-0 items-center justify-between gap-3 border-t border-border px-5 py-2.5 sm:px-6">
          <span data-tutorial="registro-cadeado" className="inline-flex items-center gap-2 text-[13px] text-muted-foreground"><Lock aria-hidden="true" className="size-4" />Ninguém edita nem apaga.</span>
          {podeExportar && lista.length > 0 && (
            <Button type="button" size="lg" variant="secondary" data-tutorial="registro-exportar" className="max-sm:h-11" onClick={exportar}><Download aria-hidden="true" />Exportar</Button>
          )}
        </footer>
        {passo != null && passos[passo] && <Passeio passos={passos} i={passo} onIr={setPasso} onFechar={fecharTutorial} />}
      </SheetContent>
    </Sheet>
  );
}

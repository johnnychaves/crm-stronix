// O Registro geral da ficha (Stronix 2.0): a gaveta enxuta que abre pelo
// "Mais ações" do cabeçalho. Uma linha por registro (quando, o quê, o antes e
// o depois, quem), e o detalhe no clique. Lê stronix_registro só com a gaveta
// aberta e junta o que veio de antes, lido da Linha do tempo. Só leitura:
// ninguém edita nem apaga (src/lib/registro.js, firestore.rules).
import { useEffect, useMemo, useRef, useState } from 'react';
import { CalendarRange, ChevronDown, Download, HelpCircle, Layers, Lock, Search, User, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet.jsx';
import {
  DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuLabel, DropdownMenuRadioGroup,
  DropdownMenuRadioItem, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu.jsx';
import { useRegistroDaFicha } from '../../../hooks/useRegistroDaFicha.js';
import {
  CATEGORIA, CATEGORIAS_DA_GAVETA, COLUNAS_DO_CSV, PERIODOS_REGISTRO, diaMes, filtrarRegistro, horaMin,
  juntarRegistro, legadoDaLinhaDoTempo, linhasDoRegistro, linhasParaCsv, pessoasDoRegistro, porMes,
} from '../../../lib/registroLeitura.js';
import { diasTexto, ehDoTrancamento } from '../../../lib/registro.js';
import { downloadCsv, toCsv } from '../../../lib/csvExport.js';
import { dismissIntro } from '../../../lib/rotinasWrites.js';
import { REGISTRO_TUTORIAL_ID, marcarTutorialVistoNaSessao, passosDoRegistro, registroTutorialVisto } from '../../../lib/registroTutorial.js';
import { Passeio } from '../../tutorial/Passeio.jsx';

const ON = 'border-brand-200 bg-brand-50 text-brand-700 dark:border-brand-500/50 dark:bg-brand-500/15 dark:text-brand-300';
const MENU = 'rounded-xl border border-border shadow-[0_12px_32px_-8px_rgba(15,23,42,.22)]';

// A pílula de filtro dos Relatórios (FilterButton), com as mesmas classes.
function Pilula({ label, icon: Icon, active, text, ...rest }) {
  return (
    <button
      type="button"
      {...rest}
      className={cn(
        'flex h-8 items-center gap-[6px] rounded-full border px-2.5 text-[12px] whitespace-nowrap outline-none focus-visible:anel-foco',
        'transition-[border-color,background-color] duration-150 hover:border-brand-200 dark:hover:border-brand-500/50',
        active ? ON : 'border-border bg-card text-foreground',
      )}
    >
      <Icon size={14} className={cn('shrink-0', active ? 'text-brand-600 dark:text-brand-300' : 'text-muted-foreground')} aria-hidden="true" />
      <span className="max-w-[150px] truncate font-semibold">{active ? text : label}</span>
      <ChevronDown size={12} strokeWidth={2.2} className="shrink-0 text-muted-foreground" aria-hidden="true" />
    </button>
  );
}

function Filtros({ f, pessoas, categorias }) {
  const catTexto = f.cats.length === 1 ? CATEGORIA[f.cats[0]].nome : `${f.cats.length} tipos`;
  const pessoaNome = pessoas.find((p) => p.id === f.pessoa)?.nome || 'Todos';
  return (
    <div className="flex flex-wrap items-center gap-2">
      <label data-tutorial="registro-busca" className="relative flex h-8 w-full items-center">
        <span className="sr-only">Buscar no registro</span>
        <Search size={14} className="pointer-events-none absolute left-3 text-muted-foreground" aria-hidden="true" />
        <input
          value={f.busca}
          onChange={(e) => f.setBusca(e.target.value)}
          placeholder="Buscar: plano, valor, motivo…"
          autoComplete="off"
          className="h-8 w-full rounded-full border border-border bg-card pl-8 pr-3 text-[12.5px] outline-none placeholder:text-muted-foreground focus-visible:anel-foco"
        />
      </label>
      <div data-tutorial="registro-filtros" className="flex flex-wrap items-center gap-2">
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Pilula label="Tipo" icon={Layers} active={f.cats.length > 0} text={catTexto} />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className={cn('w-56', MENU)}>
          <DropdownMenuLabel>Mostrar</DropdownMenuLabel>
          {categorias.map((c) => (
            <DropdownMenuCheckboxItem
              key={c.id}
              checked={f.cats.includes(c.id)}
              onSelect={(e) => e.preventDefault()}
              onCheckedChange={(on) => f.setCats(on ? [...f.cats, c.id] : f.cats.filter((x) => x !== c.id))}
            >
              <span className={cn('size-2 rounded-full', c.dot)} aria-hidden="true" />{c.nome}
            </DropdownMenuCheckboxItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Pilula label="Período" icon={CalendarRange} active={f.periodo !== 'tudo'} text={PERIODOS_REGISTRO.find((p) => p.id === f.periodo)?.nome} />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className={cn('w-52', MENU)}>
          <DropdownMenuRadioGroup value={f.periodo} onValueChange={f.setPeriodo}>
            {PERIODOS_REGISTRO.map((p) => <DropdownMenuRadioItem key={p.id} value={p.id}>{p.nome}</DropdownMenuRadioItem>)}
          </DropdownMenuRadioGroup>
        </DropdownMenuContent>
      </DropdownMenu>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Pilula label="Quem fez" icon={User} active={!!f.pessoa} text={pessoaNome} />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className={cn('w-60', MENU)}>
          <DropdownMenuRadioGroup value={f.pessoa} onValueChange={f.setPessoa}>
            <DropdownMenuRadioItem value="">Todos</DropdownMenuRadioItem>
            {pessoas.map((p) => <DropdownMenuRadioItem key={p.id} value={p.id}>{p.nome}</DropdownMenuRadioItem>)}
          </DropdownMenuRadioGroup>
        </DropdownMenuContent>
      </DropdownMenu>
      </div>
      {f.ativos > 0 && (
        <button type="button" onClick={f.limpar} className="inline-flex h-8 items-center gap-1 rounded-full px-2.5 text-[12.5px] font-medium text-muted-foreground outline-none hover:bg-accent hover:text-foreground focus-visible:anel-foco">
          <X size={13} aria-hidden="true" />Limpar
        </button>
      )}
    </div>
  );
}

// O resumo da linha fechada: a primeira mudança, ou a primeira linha, ou o alvo.
function resumoDe(e) {
  const m = e.mudancas?.[0];
  if (m) return { antes: m.antes, depois: m.depois, extra: e.mudancas.length > 1 ? `+${e.mudancas.length - 1}` : null };
  const l = e.linhas?.[0];
  if (l) return { texto: `${l.rotulo}: ${l.valor}` };
  return e.alvo ? { texto: e.alvo } : null;
}

function Item({ e, aberto, onToggle, primeiro = false }) {
  const c = CATEGORIA[e.categoria] || CATEGORIA.contrato;
  const r = resumoDe(e);
  const dias = diasTexto(e.dias);
  const detalheId = `registro-detalhe-${e.id}`;
  return (
    <li className="border-b border-border last:border-b-0">
      <button
        type="button"
        data-tutorial={primeiro ? 'registro-linha' : undefined}
        aria-expanded={aberto}
        aria-controls={aberto ? detalheId : undefined}
        onClick={onToggle}
        className="grid w-full grid-cols-[44px_minmax(0,1fr)_auto] items-start gap-x-3 rounded-md px-1 py-2.5 text-left outline-none hover:bg-accent focus-visible:anel-foco"
      >
        <span className="num pt-px text-[12px] leading-tight text-muted-foreground">{diaMes(e.em)}<br />{horaMin(e.em)}</span>
        <span className="min-w-0">
          <span className="flex items-center gap-1.5">
            <span className={cn('size-2 shrink-0 rounded-full', c.dot)} aria-hidden="true" />
            <span className="sr-only">{c.nome}: </span>
            <b className="truncate text-[13.5px] font-semibold">{e.titulo}</b>
          </span>
          <span className="mt-0.5 block truncate pl-3.5 text-[12.5px] text-muted-foreground">
            {r?.antes != null ? (
              <><span className="num line-through decoration-slate-400/70">{r.antes}</span>{' → '}<span className="num font-medium text-foreground">{r.depois}</span>{r.extra && ` ${r.extra}`}</>
            ) : r?.texto}
            {r && e.porNome ? ' · ' : ''}{e.porNome}
          </span>
        </span>
        {dias
          ? <span className={cn('num pt-px text-[12px] font-semibold', e.dias > 0 ? 'text-emerald-700 dark:text-emerald-300' : 'text-muted-foreground')}>{dias}</span>
          : <span />}
      </button>
      {aberto && (
        <div id={detalheId} className="mb-3 ml-[56px] mr-1 flex flex-col gap-1 rounded-lg bg-muted px-3 py-2.5 text-[12.5px]">
          {e.alvo && <p className="text-muted-foreground">{e.alvo}</p>}
          {(e.mudancas || []).map((m, i) => (
            <p key={`m${i}`}>
              <span className="text-muted-foreground">{m.rotulo}: </span>
              <span className="num text-muted-foreground line-through decoration-slate-400/70">{m.antes}</span>
              <span aria-label="mudou para">{' → '}</span>
              <span className="num font-semibold">{m.depois}</span>
            </p>
          ))}
          {(e.linhas || []).map((l, i) => <p key={`l${i}`}><span className="text-muted-foreground">{l.rotulo}: </span><span className="num font-medium">{l.valor}</span></p>)}
          {e.texto && <p>{e.texto}</p>}
          {e.motivo && <p><span className="text-muted-foreground">Motivo: </span>{e.motivo}</p>}
          <p className="text-muted-foreground">
            {e.porNome || 'Sem autor'}
            {e.legado ? ' · da linha do tempo, sem o valor de antes' : ''}
          </p>
        </div>
      )}
    </li>
  );
}

function useFiltros() {
  const [cats, setCats] = useState([]);
  const [periodo, setPeriodo] = useState('tudo');
  const [pessoa, setPessoa] = useState('');
  const [busca, setBusca] = useState('');
  const ativos = (cats.length ? 1 : 0) + (periodo !== 'tudo' ? 1 : 0) + (pessoa ? 1 : 0) + (busca ? 1 : 0);
  const limpar = () => { setCats([]); setPeriodo('tudo'); setPessoa(''); setBusca(''); };
  return { cats, setCats, periodo, setPeriodo, pessoa, setPessoa, busca, setBusca, ativos, limpar };
}

// `onCloseFocus` devolve o foco a quem abriu (o botão Mais ações): o item do
// menu que abriu a gaveta já não existe quando ela fecha.
// `gestao`: a academia tem o Stronix 2.0. Sem ele (o Stronilead) não há
// Financeiro nem trancamento: a categoria some do filtro e as linhas de
// trancamento, gravadas antes ou lidas da Linha do tempo, não aparecem.
// O tutorial em balões (registroTutorial.js) abre sozinho na primeira vez,
// depois que a lista chegou e a gaveta terminou de entrar; o "Como usar" o
// mostra de novo. `appUser` diz se a pessoa já viu e grava a marca.
export function RegistroGaveta({ open, onOpenChange, db, lead, interactions, podeExportar = false, onCloseFocus, gestao = true, appUser = null }) {
  const { linhas, erro } = useRegistroDaFicha({ db, leadId: lead?.id, active: open });
  const f = useFiltros();
  const [aberto, setAberto] = useState(null);
  // O foco abre no título (a busca não pega o foco sozinha). O id do título é
  // do Radix, que liga a gaveta ao nome dela: não o troque.
  const tituloRef = useRef(null);
  const todas = useMemo(() => {
    if (!linhas) return null;
    const gravadas = linhasDoRegistro(linhas);
    const tudo = juntarRegistro(gravadas, legadoDaLinhaDoTempo(interactions || [], gravadas));
    return gestao ? tudo : tudo.filter((r) => !ehDoTrancamento(r.tipo) && r.categoria !== 'financeiro');
  }, [linhas, interactions, gestao]);
  const categorias = useMemo(() => (gestao ? CATEGORIAS_DA_GAVETA : CATEGORIAS_DA_GAVETA.filter((c) => c.id !== 'financeiro')), [gestao]);
  const { cats, periodo, pessoa, busca } = f;
  const lista = useMemo(() => (todas ? filtrarRegistro(todas, { cats, periodo, pessoa, busca }) : []), [todas, cats, periodo, pessoa, busca]);
  const pessoas = useMemo(() => pessoasDoRegistro(todas || []), [todas]);

  const [passo, setPasso] = useState(null);
  const [jaViu, setJaViu] = useState(() => registroTutorialVisto(appUser));
  const prontaParaTutorial = open && Boolean(todas) && !erro;
  useEffect(() => {
    if (!prontaParaTutorial || jaViu) return undefined;
    // Espera a gaveta terminar de deslizar (500 ms): antes disso as caixas
    // ainda andam e a luz acenderia fora do lugar.
    const t = window.setTimeout(() => setPasso((p) => (p == null ? 0 : p)), 600);
    return () => window.clearTimeout(t);
  }, [prontaParaTutorial, jaViu]);
  const passos = useMemo(() => passosDoRegistro({
    gestao, temRegistro: Boolean(todas?.length), temLinha: lista.length > 0, podeExportar,
  }), [gestao, todas, lista.length, podeExportar]);
  const fecharTutorial = () => {
    setPasso(null);
    tituloRef.current?.focus();
    if (jaViu) return;
    setJaViu(true);
    marcarTutorialVistoNaSessao(appUser);
    if (db && appUser?.id) dismissIntro({ db, userId: appUser.id, introId: REGISTRO_TUTORIAL_ID }).catch(() => {});
  };
  const mudarAberta = (aberta) => {
    if (!aberta) setPasso(null);
    onOpenChange?.(aberta);
  };

  const exportar = () => {
    const hoje = new Date().toISOString().slice(0, 10);
    downloadCsv(`registro-geral-${hoje}.csv`, toCsv(linhasParaCsv(lista), COLUNAS_DO_CSV));
  };

  const descricao = !todas ? (erro ? 'Não deu para ler o registro.' : 'Lendo o registro…')
    : `${lead?.name || 'Cliente'} · ${f.ativos ? `${lista.length} de ${todas.length}` : todas.length} ${todas.length === 1 ? 'registro' : 'registros'}`;

  return (
    <Sheet open={open} onOpenChange={mudarAberta}>
      <SheetContent
        side="right"
        className="w-full gap-0 p-0 sm:max-w-[460px]"
        onOpenAutoFocus={(e) => { e.preventDefault(); tituloRef.current?.focus(); }}
        onCloseAutoFocus={(e) => { if (onCloseFocus) { e.preventDefault(); onCloseFocus(); } }}
        onEscapeKeyDown={(e) => { if (passo != null && passos[passo]) e.preventDefault(); }}
      >
        <header className="flex flex-col gap-3 border-b border-border px-5 pt-5 pb-3">
          <div className="pr-8">
            <div className="flex items-center gap-2">
              <SheetTitle ref={tituloRef} tabIndex={-1} className="font-display text-[17px] font-bold tracking-tight outline-none">Registro geral</SheetTitle>
              {todas && (
                <button type="button" onClick={() => setPasso(0)} className="inline-flex h-7 items-center gap-1 rounded-full px-2 text-[12px] font-medium text-muted-foreground outline-none hover:bg-accent hover:text-foreground focus-visible:anel-foco">
                  <HelpCircle size={13} aria-hidden="true" />Como usar
                </button>
              )}
            </div>
            <SheetDescription className="text-[12.5px] text-muted-foreground">{descricao}</SheetDescription>
          </div>
          {todas && todas.length > 0 && <Filtros f={f} pessoas={pessoas} categorias={categorias} />}
        </header>
        <div className="flex-1 overflow-y-auto overscroll-contain px-4 pb-2">
          {erro && <p role="alert" className="py-10 text-center text-[13px] text-muted-foreground">Não deu para ler o registro. Feche e abra de novo.</p>}
          {!erro && !todas && <p className="py-10 text-center text-[13px] text-muted-foreground">Lendo o registro…</p>}
          {todas && todas.length === 0 && (
            <p className="py-10 text-center text-[13px] text-muted-foreground">{gestao ? 'Nenhum registro ainda. As próximas mudanças de contrato, parcelas e consultor aparecem aqui.' : 'Nenhum registro ainda. As próximas mudanças de contrato e de consultor aparecem aqui.'}</p>
          )}
          {todas && todas.length > 0 && lista.length === 0 && (
            <p className="py-10 text-center text-[13px] text-muted-foreground">
              Nenhum registro com esses filtros.{' '}
              <button type="button" onClick={f.limpar} className="font-semibold text-brand-600 outline-none hover:underline focus-visible:anel-foco dark:text-brand-300">Limpar</button>
            </p>
          )}
          {porMes(lista).map((g) => (
            <section key={g.k} aria-label={g.k} className="mb-3">
              <h3 className="sticky top-0 z-10 bg-background py-1.5 text-[12px] font-semibold text-muted-foreground first-letter:uppercase">{g.k}</h3>
              <ol>
                {g.itens.map((e) => (
                  <Item key={e.id} e={e} primeiro={e.id === lista[0]?.id} aberto={aberto === e.id} onToggle={() => setAberto(aberto === e.id ? null : e.id)} />
                ))}
              </ol>
            </section>
          ))}
        </div>
        <footer className="flex items-center justify-between gap-3 border-t border-border px-5 py-2.5 text-[12px] text-muted-foreground">
          <span data-tutorial="registro-cadeado" className="inline-flex items-center gap-1.5"><Lock size={12} aria-hidden="true" />Ninguém edita nem apaga.</span>
          {podeExportar && lista.length > 0 && (
            <button type="button" data-tutorial="registro-exportar" onClick={exportar} className="inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 font-semibold text-foreground outline-none hover:bg-accent focus-visible:anel-foco">
              <Download size={13} aria-hidden="true" />Exportar
            </button>
          )}
        </footer>
        {passo != null && passos[passo] && (
          <Passeio passos={passos} i={passo} onIr={setPasso} onFechar={fecharTutorial} />
        )}
      </SheetContent>
    </Sheet>
  );
}

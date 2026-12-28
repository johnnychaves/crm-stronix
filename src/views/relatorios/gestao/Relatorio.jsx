// O relatório: o número, o que mudou, uma divisão em barras por vez e as
// primeiras pessoas. Cada barra abre a lista dela.
import { useState } from 'react';
import { ArrowDown, ArrowUp, Check, ChevronDown } from 'lucide-react';
import { cn } from '@/lib/utils';
import { AppLink, LeadLink } from '../../../components/nav/AppLink.jsx';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '../../../components/gestao/dropdown-menu.jsx';
import { fmtNum } from '../../../lib/format.js';
import { apptsPartialOf } from '../../../lib/relatorios/leads/base.js';
import { porDia } from '../../../lib/relatorios/leads/porDia.js';
import { emReaisInteiros } from '../../../lib/relatorios/financeiro/comum.js';
import { comparacao, diasDoGrafico, pessoasDe } from '../../../lib/relatoriosGestao.js';
import { FOCO, H1, LINHA, PINTA, TEXTO_LINK, TITULO } from './estilos.js';
import { GraficoPorDia } from './GraficoPorDia.jsx';
import { Celula, Seta } from './Partes.jsx';

const LINHAS = 7;
const PESSOAS = 6;

function Mudou({ m }) {
  if (!m) return null;
  if (m.igual) return <span>{m.texto}</span>;
  const Icone = m.sobe ? ArrowUp : ArrowDown;
  return (
    <span>
      <span className={cn('font-medium', m.bom ? 'text-tranquilo-texto' : 'text-grave-texto')}>
        <Icone className="mr-1 -mt-0.5 inline size-3.5" strokeWidth={2.4} aria-hidden="true" />{m.texto}
      </span>
      {m.fim && ` ${m.fim}`}
    </span>
  );
}

function Barra({ l, to }) {
  const conteudo = (
    <>
      <span className="min-w-0 flex-1">
        <span className="flex items-baseline justify-between gap-3 text-[15px]">
          <span className="truncate" title={l.nota ? `${l.nome}, ${l.nota}` : l.nome}>
            {l.nome}{l.nota && <span className="text-[13px] text-muted-foreground"> {l.nota}</span>}
          </span>
          <span className="shrink-0 tabular-nums">
            {l.antes && <><span className="mr-1.5 text-[13px] text-muted-foreground">{l.antes}</span>{' '}</>}<span className="font-semibold">{l.valor}</span>
          </span>
        </span>
        {l.barra != null && (
          <span aria-hidden="true" className="mt-1.5 block h-1.5 overflow-hidden rounded-full bg-tinta-forte">
            <i className={cn('block h-full rounded-full', PINTA[l.tom] ?? 'bg-assunto')} style={{ width: `${l.barra ? Math.max(2, l.barra) : 0}%` }} />
          </span>
        )}
      </span>
      {l.vazia ? <span className="w-4 shrink-0" /> : <Seta />}
    </>
  );
  const classe = cn(LINHA, 'min-h-[52px] gap-3 px-3 py-2');
  return l.vazia
    ? <div className={cn(classe, 'hover:bg-transparent')}>{conteudo}</div>
    : <AppLink to={to} className={cn(classe, FOCO)}>{conteudo}</AppLink>;
}

function Divisao({ divisoes, escolhida, onEscolher, hrefDe }) {
  const d = divisoes.find((x) => x.id === escolhida) ?? divisoes[0];
  const [inteira, mostrarInteira] = useState(null);
  const tudo = inteira === d.id;
  return (
    <section aria-label={`Por ${d.nome.toLowerCase()}`}>
      <DropdownMenu modal={false}>
        <DropdownMenuTrigger asChild>
          <button type="button" aria-label={`Ver por ${d.nome.toLowerCase()}. Trocar`} className={cn('-mx-3 flex h-9 items-center gap-1.5 pointer-coarse:h-11 rounded-full px-3 hover:bg-muted', TITULO, FOCO)}>
            {d.nome}<ChevronDown className="size-4 text-muted-foreground" aria-hidden="true" />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent className="w-60">
          {divisoes.map((x) => (
            <DropdownMenuItem key={x.id} className="min-h-9 justify-between" onSelect={() => onEscolher(x.id)}>
              {x.nome}{x.id === d.id && <Check aria-label="Escolhido" />}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
      {d.nota && <p className="text-[13px] text-muted-foreground">{d.nota}</p>}
      {d.linhas.length === 0
        ? <p className="mt-3 text-[15px] text-muted-foreground">Nada para mostrar aqui.</p>
        : <div className="-mx-3 mt-1.5">{(tudo ? d.linhas : d.linhas.slice(0, LINHAS)).map((l) => <Barra key={l.key ?? 'todos'} l={l} to={hrefDe(l.key)} />)}</div>}
      {d.linhas.length > LINHAS && (
        <button type="button" onClick={() => mostrarInteira(tudo ? null : d.id)} className={cn('mt-1 h-9 pointer-coarse:h-11', TEXTO_LINK, FOCO)}>
          {tudo ? 'Mostrar menos' : `Mostrar os ${d.linhas.length}`}
        </button>
      )}
    </section>
  );
}

function Pessoas({ conf, linhas, aux, todosHref }) {
  return (
    <section aria-label={conf.dois}>
      <div className="flex min-h-9 items-center justify-between gap-3">
        <h2 className={TITULO}>{`${fmtNum(linhas.length)} ${linhas.length === 1 ? conf.um : conf.dois}`}</h2>
        {linhas.length > 0 && <AppLink to={todosHref} className={cn('flex h-9 items-center px-1 pointer-coarse:h-11', TEXTO_LINK, FOCO)}>Ver todos</AppLink>}
      </div>
      {linhas.length === 0 ? <p className="mt-3 text-[15px] text-muted-foreground">Ninguém com esses filtros.</p> : (
        <div className="-mx-3 mt-1.5">
          {linhas.slice(0, PESSOAS).map((l) => (
            <LeadLink key={l.id} leadId={l.leadId ?? (l.lead?.unknown ? null : l.id)} className={cn(LINHA, FOCO, 'min-h-[52px] gap-3 px-3 py-1.5')}>
              <span className="min-w-0 flex-1 leading-snug">
                <span className="block truncate text-[15px] font-medium">{l.name}</span>
                <span className="block truncate text-[13px] text-muted-foreground">{conf.sub(l, aux)}</span>
              </span>
              <span className="max-w-[45%] shrink-0 text-[14px] tabular-nums"><Celula c={conf.lado(l, aux)} /></span>
            </LeadLink>
          ))}
        </div>
      )}
    </section>
  );
}

export function Relatorio({ secao, conf, mostrado, dados, aux, tituloRef, divisao, onDivisao, rodape }) {
  const { report: r, period, cmp } = mostrado;
  const topo = conf.topo(r);
  const m = comparacao({ delta: conf.variacao?.(r), saldo: conf.saldo?.(r), menos: conf.menos, period, cmp, ano: aux.ano });
  const g = conf.porDia;
  const dias = g ? diasDoGrafico(porDia(r.rows, period, g.data, aux.agora, g.valorDe), period) : null;
  const avisos = conf.avisos?.(r, { parcial: apptsPartialOf(period, cmp) }) ?? [];
  return (
    <>
      <h1 ref={tituloRef} tabIndex={-1} className={cn('mt-1', H1)}>{conf.nome}</h1>
      <section aria-label="Resumo" className="mt-5">
        <p className="flex flex-wrap items-baseline gap-x-2.5">
          <span className="text-[40px] leading-none font-bold tracking-[-.03em] text-assunto-texto tabular-nums">{topo.valor}</span>
          <span className="text-[17px] font-medium">{topo.rotulo}</span>
        </p>
        <p className="mt-2.5 flex flex-wrap gap-x-5 gap-y-1 text-[15px] text-muted-foreground"><Mudou m={m} /><span>{conf.achado(r)}</span></p>
        {dias && (
          <div className="mt-5">
            <GraficoPorDia dias={dias} um={conf.um} varios={conf.dois} escreve={g.valorDe && emReaisInteiros} melhor={g.melhor} ano={aux.ano} />
          </div>
        )}
      </section>
      <div className="mt-9 grid gap-x-14 gap-y-9 @3xl:grid-cols-2">
        <Divisao
          divisoes={conf.divisoes(r)} escolhida={divisao} onEscolher={onDivisao}
          hrefDe={(key) => dados.hrefOf(secao, key ? { recorte: key } : { lista: true })}
        />
        <Pessoas conf={conf} linhas={pessoasDe(conf, r)} aux={aux} todosHref={dados.hrefOf(secao, { lista: true })} />
      </div>
      {avisos.length > 0 && <p className="mt-10 text-[13px] text-pretty text-muted-foreground">{avisos.join(' ')}</p>}
      {rodape && <div className={avisos.length > 0 ? 'mt-1' : 'mt-10'}>{rodape}</div>}
    </>
  );
}

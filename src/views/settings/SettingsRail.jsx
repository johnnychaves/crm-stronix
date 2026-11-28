// Trilho das Configurações, no desenho do mockup A (17/10/2026): sete blocos,
// cada grupo recolhível, resumo embaixo do nome do grupo e itens que são links
// de verdade. No computador é uma lista ao lado; abaixo de lg vira um seletor
// no topo, agrupado. O grupo recolhível é o dos Relatórios
// (src/components/nav/RailGroup.jsx).
//
// Cada item é um AppLink, então Ctrl+clique, o botão do meio e "Abrir em nova
// aba" funcionam. O clique simples troca de seção pela tela (onSection, que a
// view liga ao goToSub do App, com replace). Item de outra tela (Rotinas, que
// leva `screen`) não tem onNavigate: o clique simples troca de tela pelo
// roteador. Abrir e fechar o grupo é estado da lista, não vai ao endereço.
//
// Com o Stronix 2.0 (`aberto`, spec 2026-11-28-contratos-e-configuracoes,
// mockup A) o trilho fica sempre aberto: um cartão com a busca no alto, os
// grupos como títulos com ícone e os itens sem o quadrado do ícone, com o
// número do que pede ação ou o selo Novo.
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { Search } from 'lucide-react';
import { cn } from '../../lib/utils.js';
import { FOCUS_RING } from '../../components/focusRing.js';
import { AppLink } from '../../components/nav/AppLink.jsx';
import { RailGroup } from '../../components/nav/RailGroup.jsx';
import { railItemClassName } from '../../components/nav/railItem.js';
import { isNewFeatureOn } from '../../lib/newFeature.js';
import { filtrarTrilho } from '../../lib/settingsRail.js';
import {
  Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue,
} from '../../components/ui/select.jsx';
import { EXTERNAL_ICON, SETTINGS_GROUP_ICONS, SETTINGS_ITEM_ICONS } from './settingsRailIcons.js';

const pedeLabel = (n) => `${n} ${n === 1 ? 'pede ação' : 'pedem ação'}`;

// O quadrado do ícone do grupo e o da Visão geral: neutro, e azul claro quando
// o item aceso está dentro.
const groupIconTone = (hasCurrent) => (hasCurrent
  ? 'bg-brand-50 text-brand-700 dark:bg-brand-500/15 dark:text-brand-300'
  : 'bg-muted text-slate-600 dark:text-slate-300');

// O item do trilho aberto: 34px, sem o quadrado do ícone, e o aceso em azul claro.
const abertoItemClassName = (active) => cn(
  'flex h-[34px] w-full items-center gap-2 rounded-[9px] px-3 text-left',
  'transition-colors duration-150 motion-reduce:transition-none',
  FOCUS_RING,
  active ? 'bg-brand-50 dark:bg-brand-500/15' : 'hover:bg-muted'
);

function RailItem({ item, active, href, count, onSection, aberto = false }) {
  const Icon = SETTINGS_ITEM_ICONS[item.id];
  return (
    <AppLink
      to={href}
      aria-current={active ? 'page' : undefined}
      // O clique simples troca de seção pela tela (replace); o resto fica com o navegador.
      onNavigate={item.screen ? undefined : (e) => { e.preventDefault(); onSection(item.id); }}
      // gap-2 e pr-2, e não os 2.5 dos Relatórios: com o número ao lado, "Indicações sem dono" cabe inteiro.
      className={aberto ? abertoItemClassName(active) : cn(railItemClassName(active), 'gap-2 pr-2')}
    >
      {!aberto && (
        <span
          aria-hidden="true"
          className={cn(
            'grid size-7 shrink-0 place-items-center rounded-lg',
            active
              ? 'bg-brand-50 text-brand-700 dark:bg-brand-500/15 dark:text-brand-300'
              : 'bg-card text-muted-foreground ring-1 ring-inset ring-border'
          )}
        >
          <Icon size={15} strokeWidth={2} />
        </span>
      )}
      <span
        className={cn(
          'min-w-0 flex-1 truncate',
          aberto ? 'text-[13.5px]' : 'text-[13px]',
          active
            ? cn('font-semibold', aberto ? 'text-brand-700 dark:text-brand-300' : 'text-foreground')
            : 'font-medium text-slate-700 dark:text-slate-300'
        )}
      >
        {item.label}
      </span>
      {item.screen && <EXTERNAL_ICON size={13} strokeWidth={2} aria-hidden="true" className="shrink-0 text-muted-foreground" />}
      {count > 0 && (
        <em
          aria-label={pedeLabel(count)}
          className="num inline-grid h-[22px] min-w-[22px] shrink-0 place-items-center rounded-full bg-amber-50 px-[7px] font-display text-xs font-bold not-italic leading-none text-amber-700 dark:bg-amber-500/15 dark:text-amber-300"
        >
          {count}
        </em>
      )}
      {!(count > 0) && item.novoAte && isNewFeatureOn(item.novoAte) && (
        <span className="inline-flex h-5 shrink-0 items-center rounded-full bg-brand-50 px-[7px] text-[11px] font-bold leading-none text-brand-700 dark:bg-brand-500/15 dark:text-brand-300">
          Novo
        </span>
      )}
    </AppLink>
  );
}

// O trilho aberto do Stronix 2.0. A busca é estado da lista, não vai ao
// endereço. O grupo achado pelo nome traz todos os itens (filtrarTrilho).
function RailAberto({ groups, section, counts, hrefOf, onSection }) {
  const [termo, setTermo] = useState('');
  const visiveis = filtrarTrilho(groups, termo);
  return (
    <nav aria-label="Seções das Configurações" className="hidden flex-col rounded-2xl border border-border bg-card px-2.5 py-3.5 shadow-card lg:flex">
      <label className="relative mx-1.5 mb-2.5 block">
        <span className="sr-only">Buscar configuração</span>
        <Search aria-hidden="true" size={15} className="pointer-events-none absolute left-[11px] top-1/2 -translate-y-1/2 text-muted-foreground" />
        <input
          type="search"
          value={termo}
          onChange={(e) => setTermo(e.target.value)}
          placeholder="Buscar configuração"
          autoComplete="off"
          className={cn('h-9 w-full rounded-[10px] border border-transparent bg-muted pl-[34px] pr-3 text-[13px] text-foreground placeholder:text-muted-foreground', FOCUS_RING)}
        />
      </label>
      {visiveis.length === 0 && <p className="px-3 py-2 text-[13px] text-muted-foreground">Nenhuma configuração com esse nome.</p>}
      {visiveis.map((g) => {
        const Icon = SETTINGS_GROUP_ICONS[g.id];
        return (
          <div key={g.id} className="flex flex-col gap-0.5 pb-1 pt-2.5 [&+&]:border-t [&+&]:border-border">
            <h3 className="flex items-center gap-2 px-3 pb-1.5 pt-0.5 text-[12.5px] font-semibold text-muted-foreground">
              {Icon && <Icon size={14} strokeWidth={2} aria-hidden="true" />}
              {g.label}
            </h3>
            {g.items.map((it) => (
              <RailItem key={it.id} aberto item={it} active={it.id === section} href={hrefOf(it)} count={counts[it.id] || 0} onSection={onSection} />
            ))}
          </div>
        );
      })}
    </nav>
  );
}

// O grupo de uma seção. Fechado com o item aceso dentro, o resumo diz qual
// está aberto, como nos Relatórios. O âmbar só vale para o resumo de sempre.
function SettingsGroup({ group, open, onToggle, section, summary, counts, hrefOf, onSection }) {
  const current = group.items.find((it) => it.id === section);
  const text = open || !current ? summary.text : `Aberto: ${current.label}`;
  return (
    <RailGroup
      label={group.label}
      icon={SETTINGS_GROUP_ICONS[group.id]}
      iconClassName={groupIconTone(Boolean(current))}
      summary={text}
      summaryClassName={summary.pede && text === summary.text ? 'font-semibold text-amber-700 dark:text-amber-300' : 'text-muted-foreground'}
      open={open}
      onToggle={onToggle}
    >
      {group.items.map((it) => (
        <RailItem
          key={it.id}
          item={it}
          active={it.id === section}
          href={hrefOf(it)}
          count={counts[it.id] || 0}
          onSection={onSection}
        />
      ))}
    </RailGroup>
  );
}

// A Visão geral não tem grupo: é um link de uma linha só, no tamanho do
// cabeçalho dos grupos.
function OverviewLink({ item, active, href, onSection }) {
  const Icon = SETTINGS_ITEM_ICONS[item.id];
  return (
    <AppLink
      to={href}
      aria-current={active ? 'page' : undefined}
      onNavigate={(e) => { e.preventDefault(); onSection(item.id); }}
      className={cn(
        'flex w-full items-center gap-[11px] rounded-[14px] px-[11px] py-2.5 text-left font-display text-sm font-bold text-foreground',
        'transition-[background-color,box-shadow] duration-150 motion-reduce:transition-none',
        FOCUS_RING,
        active
          ? 'bg-card shadow-[0_1px_0_rgba(15,23,42,.04),0_10px_24px_-12px_rgba(15,23,42,.22)] dark:shadow-[0_14px_30px_-14px_rgba(0,0,0,.7)]'
          : 'hover:bg-muted'
      )}
    >
      <span aria-hidden="true" className={cn('grid size-[34px] shrink-0 place-items-center rounded-[10px]', groupIconTone(active))}>
        <Icon size={17} strokeWidth={2} />
      </span>
      {item.label}
    </AppLink>
  );
}

// `groups` é o trilho desta sessão (settingsRailGroups), `summaries` vem de
// railSummaries e `counts` de railCounts, os dois em src/lib/settingsSetup.js.
// `aberto` desenha o trilho do Stronix 2.0, que não usa os resumos.
// `hrefOf(item)` monta o endereço do item, de seção ou de outra tela.
export function SettingsRail({ groups, section, summaries, counts, hrefOf, onSection, aberto = false }) {
  const navigate = useNavigate();
  // Grupos que a pessoa fechou. Chegar a um item de um grupo fechado (pelo link
  // ou pelo "Resolver" da Visão geral) o abre: o item aceso nunca fica dentro de
  // um grupo fechado depois de uma navegação. Acerto de estado no render, como
  // o React documenta, e não num effect.
  const [closed, setClosed] = useState(() => new Set());
  const [seen, setSeen] = useState(section);
  if (seen !== section) {
    setSeen(section);
    const owner = groups.find((g) => g.items.some((it) => it.id === section));
    if (owner && closed.has(owner.id)) {
      setClosed((prev) => { const next = new Set(prev); next.delete(owner.id); return next; });
    }
  }
  const toggle = (id) => setClosed((prev) => {
    const next = new Set(prev);
    if (!next.delete(id)) next.add(id);
    return next;
  });

  const itemOf = (id) => groups.flatMap((g) => g.items).find((it) => it.id === id);
  const pick = (id) => {
    const it = itemOf(id);
    if (it?.screen) navigate(hrefOf(it));
    else onSection(id);
  };

  return (
    <>
      {aberto ? <RailAberto groups={groups} section={section} counts={counts} hrefOf={hrefOf} onSection={onSection} /> : (
      <nav aria-label="Seções das Configurações" className="hidden flex-col gap-1 lg:flex">
        {groups.map((g) => (g.label == null
          ? <OverviewLink key={g.id} item={g.items[0]} active={section === g.items[0].id} href={hrefOf(g.items[0])} onSection={onSection} />
          : (
            <SettingsGroup
              key={g.id}
              group={g}
              open={!closed.has(g.id)}
              onToggle={() => toggle(g.id)}
              section={section}
              summary={summaries[g.id]}
              counts={counts}
              hrefOf={hrefOf}
              onSection={onSection}
            />
          )))}
      </nav>
      )}
      <div className="lg:hidden">
        <Select value={section} onValueChange={pick}>
          {/* O data-[size=default]:h-9 do shadcn tem mais peso que um h-10 solto: a altura tem de vir pela mesma variante. */}
          <SelectTrigger aria-label="Seção das Configurações" className="w-full data-[size=default]:h-10">
            <SelectValue />
          </SelectTrigger>
          <SelectContent position="popper" className="border-border">
            {groups.map((g) => (g.label == null
              ? g.items.map((it) => <SelectItem key={it.id} value={it.id}>{it.label}</SelectItem>)
              : (
                <SelectGroup key={g.id}>
                  <SelectLabel>{g.label}</SelectLabel>
                  {g.items.map((it) => <SelectItem key={it.id} value={it.id}>{it.label}</SelectItem>)}
                </SelectGroup>
              )))}
          </SelectContent>
        </Select>
      </div>
    </>
  );
}

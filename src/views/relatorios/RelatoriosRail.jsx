// Lista ao lado dos Relatórios (spec 2026-10-09, "A lista ao lado", e o desenho
// C do mockup docs/superpowers/specs/mockups/2026-10-15-relatorios-menu-lateral.html,
// escolhido pelo Johnny em 15/10/2026). No computador, cada grupo é recolhível
// (RailGroup) e já entra aberto; fechado, diz embaixo do título o relatório
// aberto. Cada item mostra o ícone na cor do que o relatório mede e o nome, sem
// número (decisão do Johnny, 15/10/2026). Abaixo de lg vira um seletor no topo.
//
// Cada item é um link de verdade (AppLink), então Ctrl+clique e o botão do meio
// abrem o relatório em outra aba. O clique simples não navega pelo link: ele
// chama onSection, que a tela liga ao goToSub do App, e o goToSub troca o
// endereço com replace, como toda sub-tela trocada estando na tela.
//
// Abrir e fechar o grupo é estado da lista, não filtro: não vai ao endereço.
import { useState } from 'react';
import { cn } from '../../lib/utils.js';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../../components/ui/select.jsx';
import { AppLink } from '../../components/nav/AppLink.jsx';
import { RailGroup } from '../../components/nav/RailGroup.jsx';
import { railItemClassName } from '../../components/nav/railItem.js';
import { relatoriosGroups } from '../../lib/relatoriosRail.js';
import { RELATORIOS_GROUP_ICONS, RELATORIOS_ICONS, RELATORIOS_TONES } from './relatoriosIcons.js';

function RailItem({ item, active, href, onSection }) {
  const Icon = RELATORIOS_ICONS[item.id];
  return (
    <AppLink
      to={href}
      aria-current={active ? 'page' : undefined}
      // O clique simples troca de submenu pela tela (replace); o resto fica com o navegador.
      onNavigate={(e) => { e.preventDefault(); onSection(item.id); }}
      className={cn(railItemClassName(active), 'gap-2.5 pr-2.5')}
    >
      <span aria-hidden="true" className={cn('grid size-[30px] shrink-0 place-items-center rounded-[9px]', RELATORIOS_TONES[item.id])}>
        <Icon size={17} strokeWidth={2} />
      </span>
      <span className={cn('min-w-0 flex-1 truncate text-[13px]', active ? 'font-semibold text-foreground' : 'font-medium text-slate-700 dark:text-slate-300')}>
        {item.label}
      </span>
    </AppLink>
  );
}

// O grupo recolhível (o desenho mora em src/components/nav/RailGroup.jsx,
// dividido com as Configurações). Entra aberto o grupo do relatório da tela, e
// abre sozinho quando a tela passa para um relatório dele. Aberto, o resumo diz
// o período da barra (periodLabel, já em minúsculas); Leads parados não tem
// período, e a tela passa null. Fechado, diz o relatório aberto.
function RelatoriosGroup({ group, section, hrefOf, onSection, periodLabel = null }) {
  const current = group.items.find((it) => it.id === section);
  const [open, setOpen] = useState(Boolean(current));
  const [seen, setSeen] = useState(section);
  if (seen !== section) {
    setSeen(section);
    if (current) setOpen(true);
  }
  const count = `${group.items.length} relatórios`;
  const summary = !current ? count : !open ? `Aberto: ${current.label}` : periodLabel ? `${count}, ${periodLabel}` : count;
  return (
    <RailGroup
      label={group.label}
      icon={RELATORIOS_GROUP_ICONS[group.id]}
      iconClassName="bg-brand-600 text-white shadow-[0_6px_14px_-6px_rgba(43,89,255,.7)]"
      summary={summary}
      open={open}
      onToggle={() => setOpen((v) => !v)}
    >
      {group.items.map((it) => (
        <RailItem
          key={it.id}
          item={it}
          active={it.id === section}
          href={hrefOf(it.id)}
          onSection={onSection}
        />
      ))}
    </RailGroup>
  );
}

export function RelatoriosRail({ section, onSection, hrefOf, periodLabel = null, gestao = false, financeiro = false }) {
  const groups = relatoriosGroups(gestao, financeiro);
  return (
    <>
      <nav aria-label="Relatórios" className="hidden flex-col gap-1 lg:flex">
        {groups.map((g) => (
          <RelatoriosGroup key={g.id} group={g} section={section} hrefOf={hrefOf} onSection={onSection} periodLabel={periodLabel} />
        ))}
      </nav>
      <div className="lg:hidden">
        <Select value={section} onValueChange={onSection}>
          {/* O data-[size=default]:h-9 do shadcn tem mais peso que um h-10 solto: a altura tem de vir pela mesma variante. */}
          <SelectTrigger aria-label="Relatório" className="w-full data-[size=default]:h-10">
            <SelectValue />
          </SelectTrigger>
          <SelectContent position="popper" className="border-border">
            {groups.flatMap((g) => g.items.map((it) => (
              <SelectItem key={it.id} value={it.id}>{`${g.label} · ${it.label}`}</SelectItem>
            )))}
          </SelectContent>
        </Select>
      </div>
    </>
  );
}

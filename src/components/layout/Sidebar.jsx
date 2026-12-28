import { useContext } from 'react';
import { ChevronDown } from 'lucide-react';
import { cn } from '@/lib/utils';
import { AppLink } from '../nav/AppLink.jsx';
import { CascaDaGestao } from './cascaDaGestao.js';
import { GrupoDaGestao, ItemDaGestao, SubItemDaGestao } from './MenuDaGestao.jsx';

// Na STRONIX Gestão cada peça daqui é desenhada pelo MenuDaGestao.jsx.

// Elementos "só expandido" da sidebar: no desktop o trilho recolhido os
// esconde; hover (ou foco de teclado via :has(:focus-visible)) revela.
// No mobile (drawer) ficam sempre visíveis. Compartilhado com o App.jsx
// (wordmark, títulos de seção, rodapé).
const SIDEBAR_EXPANDED_ONLY =
  'transition-opacity duration-200 md:opacity-0 md:group-hover/sidebar:opacity-100 md:group-has-[:focus-visible]/sidebar:opacity-100';

// O balão "Novo" de um item (prop `novo` do SidebarItem) no trilho recolhido
// do desktop. Enquanto o menu abre, o balão passa por cima do ícone, então ele
// só aparece depois que o menu termina de abrir: o atraso é a duração da
// largura do <aside> no App.jsx (duration-300), e o sidebarNovo.test.js confere
// as duas. Recolhido, o balão fica com tamanho zero (scale-0): não aparece e
// não recebe clique, então o clique rápido no ícone sempre abre a tela. Ele
// continua alcançável pelo Tab, e é por isso que não é `invisible`: elemento
// invisível não recebe foco, e o pop-up, ao fechar com o menu recolhido, não
// conseguiria devolver o foco ao balão. Ao recolher, some na hora. No menu do
// celular nada disso vale, e o balão fica sempre à vista.
const SIDEBAR_NOVO_REVEAL = [
  'md:scale-0 md:opacity-0 md:[transition:none]',
  'md:group-hover/sidebar:scale-100 md:group-hover/sidebar:opacity-100 md:group-hover/sidebar:[transition:opacity_200ms_300ms,scale_0s_300ms]',
  'md:group-has-[:focus-visible]/sidebar:scale-100 md:group-has-[:focus-visible]/sidebar:opacity-100 md:group-has-[:focus-visible]/sidebar:[transition:opacity_200ms_300ms,scale_0s_300ms]',
].join(' ');

// Item do menu. Com `href` é um link de verdade: Ctrl+clique, botão do meio e
// "Abrir em nova aba" funcionam, e a tela atual leva aria-current="page".
// `onNavigate` roda só quando o clique troca de tela nesta aba (o App fecha o
// menu do celular por ele). Sem `href` continua botão, para o que abre janela
// em vez de trocar de tela (Suporte). Link e botão têm a mesma aparência.
// `novo` é o balão "Novo" de uma tela nova (o RotinasNovo, por exemplo), já
// decidido pela data: quem chama passa null depois do último dia.
function SidebarItem(props) {
  const { icon, label, active, badge, href, onNavigate, onClick, novo } = props;
  if (useContext(CascaDaGestao)) return <ItemDaGestao {...props} />;
  const className = cn(
    'group relative w-full h-11 pl-3.5 pr-3 rounded-xl flex items-center gap-3 text-[13.5px] font-medium transition-all',
    active
      ? 'bg-brand-600 text-white shadow-[0_6px_16px_-6px_rgba(43,89,255,.65)]'
      : 'text-gray-600 hover:bg-gray-100 hover:text-gray-900 dark:text-neutral-300 dark:hover:bg-white/[0.06] dark:hover:text-white'
  );
  const content = (
    <>
      {active && <span className="absolute left-0 top-1/2 -translate-y-1/2 h-5 w-1 rounded-r-full bg-accent-500" />}
      <span className={active ? 'text-white' : 'text-gray-400 group-hover:text-brand-600 dark:text-neutral-500 dark:group-hover:text-white transition-colors'}>{icon}</span>
      {/* Com o balão, o rótulo guarda à direita o lugar dele. A folga fica no
          rótulo, e não no link: no trilho recolhido o link continua do
          tamanho dos outros, e o rótulo, que já passa da borda, só some. */}
      <span className={cn('flex-1 text-left whitespace-nowrap tracking-tight', novo && 'pr-[68px]', SIDEBAR_EXPANDED_ONLY)}>{label}</span>
      {badge != null && (
        <span
          className={cn(
            'text-[10.5px] font-bold px-1.5 h-[18px] rounded-md min-w-[18px] grid place-items-center tabular-nums shrink-0',
            active ? 'bg-white/20 text-white' : 'bg-accent-500/12 text-accent-600 dark:bg-accent-500/15 dark:text-accent-400',
            SIDEBAR_EXPANDED_ONLY
          )}
        >
          {badge}
        </span>
      )}
      {/* Ponto de notificação do trilho recolhido. O selo acima some junto
          com os rótulos, e o ponto faz o caminho inverso no hover. O balão
          "Novo" tem o ponto vermelho, que passa na frente do laranja. */}
      {(badge != null || novo) && (
        <span
          aria-hidden="true"
          className={cn(
            'hidden md:block absolute top-2 left-[26px] size-2 rounded-full pointer-events-none transition-opacity duration-200 md:group-hover/sidebar:opacity-0 md:group-has-[:focus-visible]/sidebar:opacity-0',
            novo ? 'bg-red-600 ring-2 ring-white dark:ring-ink-900' : 'bg-accent-500'
          )}
        />
      )}
    </>
  );
  const item = href ? (
    <AppLink to={href} onNavigate={onNavigate} aria-current={active ? 'page' : undefined} className={className}>
      {content}
    </AppLink>
  ) : (
    <button type="button" onClick={onClick} className={className}>
      {content}
    </button>
  );
  if (!novo) return item;
  // O balão é irmão do link, nunca filho: botão dentro de <a> é HTML inválido,
  // e o clique nele (e no pop-up, que o React sobe pela árvore) navegaria. Ele
  // fica na ponta direita da linha, no lugar do selo de pendências. No trilho
  // recolhido do desktop some e não recebe clique (SIDEBAR_NOVO_REVEAL), e o
  // ponto vermelho do ícone avisa; no hover ou no foco de teclado os dois
  // trocam. No menu do celular o balão fica sempre à vista.
  return (
    <div className="relative">
      {item}
      <div className={cn('absolute right-3 top-1/2 flex -translate-y-1/2', SIDEBAR_NOVO_REVEAL)}>
        {novo}
      </div>
    </div>
  );
}

// Item-pai recolhível: abre um "slide para baixo" com os sub-itens.
// No trilho recolhido o slide fica fechado mesmo com open=true e
// reabre animado quando a sidebar expande no hover.
function SidebarGroup(props) {
  const { icon, label, active, open, onToggle, children } = props;
  if (useContext(CascaDaGestao)) return <GrupoDaGestao {...props} />;
  return (
    <div>
      <button
        onClick={onToggle}
        className={`group w-full h-11 pl-3.5 pr-3 rounded-xl flex items-center gap-3 text-[13.5px] font-medium transition-all ${active
          ? 'bg-brand-50 text-brand-700 dark:bg-white/[0.06] dark:text-brand-300'
          : 'text-gray-600 hover:bg-gray-100 hover:text-gray-900 dark:text-neutral-300 dark:hover:bg-white/[0.06] dark:hover:text-white'}`}
      >
        <span className={active ? 'text-brand-600 dark:text-brand-300' : 'text-gray-400 group-hover:text-brand-600 dark:text-neutral-500 dark:group-hover:text-white transition-colors'}>{icon}</span>
        <span className={`flex-1 text-left whitespace-nowrap tracking-tight ${SIDEBAR_EXPANDED_ONLY}`}>{label}</span>
        <ChevronDown className={`w-4 h-4 transition-transform duration-200 ${open ? 'rotate-180' : ''} ${active ? 'text-brand-500 dark:text-brand-300' : 'text-gray-400 dark:text-neutral-500'} ${SIDEBAR_EXPANDED_ONLY}`} />
      </button>
      <div className={`grid transition-all duration-200 ease-in-out ${open
        ? 'grid-rows-[1fr] opacity-100 mt-1 md:grid-rows-[0fr] md:opacity-0 md:group-hover/sidebar:grid-rows-[1fr] md:group-hover/sidebar:opacity-100 md:group-has-[:focus-visible]/sidebar:grid-rows-[1fr] md:group-has-[:focus-visible]/sidebar:opacity-100'
        : 'grid-rows-[0fr] opacity-0'}`}>
        <div className="overflow-hidden">
          <div className="ml-[26px] pl-3 border-l border-slate-200 dark:border-white/[0.08] space-y-0.5 py-0.5">
            {children}
          </div>
        </div>
      </div>
    </div>
  );
}

// Sub-item de um grupo do menu. Mesma regra do SidebarItem: com `href` é
// link, sem `href` é botão, e os dois têm a mesma aparência. `badge` é o número
// do que pede alguém, e `badgeTexto`, o que ele quer dizer para o leitor de tela.
function SidebarSubItem(props) {
  const { label, active, badge, badgeTexto, href, onNavigate, onClick } = props;
  if (useContext(CascaDaGestao)) return <SubItemDaGestao {...props} />;
  const className = cn(
    'group w-full flex items-center gap-2.5 pl-3 pr-2.5 h-9 rounded-lg text-[13px] font-medium transition-all',
    active
      ? 'bg-brand-600 text-white'
      : 'text-gray-500 hover:bg-gray-100 hover:text-gray-900 dark:text-neutral-400 dark:hover:bg-white/[0.06] dark:hover:text-white'
  );
  const content = (
    <>
      <span className={cn('w-1.5 h-1.5 rounded-full shrink-0', active ? 'bg-white' : 'bg-gray-300 group-hover:bg-brand-500 dark:bg-neutral-600')} />
      <span className="tracking-tight truncate">{label}</span>
      {badge > 0 && (
        <span className={cn(
          'ml-auto text-[10.5px] font-bold px-1.5 h-[18px] rounded-md min-w-[18px] grid place-items-center tabular-nums shrink-0',
          active ? 'bg-white/20 text-white' : 'bg-accent-500/12 text-accent-600 dark:bg-accent-500/15 dark:text-accent-400'
        )}>
          <span>{badge}{badgeTexto && <span className="sr-only"> {badgeTexto}</span>}</span>
        </span>
      )}
    </>
  );
  if (href) {
    return (
      <AppLink to={href} onNavigate={onNavigate} aria-current={active ? 'page' : undefined} className={className}>
        {content}
      </AppLink>
    );
  }
  return (
    <button type="button" onClick={onClick} className={className}>
      {content}
    </button>
  );
}
export { SidebarItem, SidebarGroup, SidebarSubItem, SIDEBAR_EXPANDED_ONLY };

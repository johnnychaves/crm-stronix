import { useContext, useMemo, useRef, useState, useEffect, useCallback } from 'react';
import { Search, X, UserPlus } from 'lucide-react';
import { cn } from '@/lib/utils';
import { searchPeople, onlyDigits } from '../../lib/globalSearch.js';
import { isClientLead } from '../../lib/leads.js';
import { contactLabel, contactOf } from '../../lib/guardian.js';
import { useLeadSearch } from '../../hooks/useLeadSearch.js';
import { deriveLeadState, getTone } from '../../lib/leadState.js';
import { AnelDaSituacao, SituacaoDaPessoa } from '../gestao/situacao.jsx';
import { useLeadProfile } from '../../contexts/LeadProfileContext.jsx';
import { LeadLink } from '../nav/AppLink.jsx';
import { useGeneralConfig } from '../../contexts/GeneralConfigContext.jsx';
import { StateRingAvatar } from '../ui/StateRingAvatar.jsx';
import { getKanbanInitials } from '../../lib/kanban.js';
import { BOTAO_DO_TOPO, CascaDaGestao } from './cascaDaGestao.js';

// Telefone BR: (11) 9 8888-7766 ou (11) 3333-4444.
const fmtPhone = (raw) => {
  const d = onlyDigits(raw).slice(0, 11);
  if (d.length < 10) return String(raw || '');
  const ddd = d.slice(0, 2);
  const r = d.slice(2);
  return r.length === 9
    ? `(${ddd}) ${r[0]} ${r.slice(1, 5)}-${r.slice(5)}`
    : `(${ddd}) ${r.slice(0, 4)}-${r.slice(4)}`;
};
const fmtCpf = (raw) => {
  const d = onlyDigits(raw).slice(0, 11);
  if (d.length !== 11) return String(raw || '');
  return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}`;
};

// Nome com o trecho encontrado destacado (matchRange aponta para o nome original).
function HighlightedName({ name, range }) {
  const gestao = useContext(CascaDaGestao);
  if (!range) return name;
  const [s, e] = range;
  return (
    <>
      {name.slice(0, s)}
      <mark className={gestao ? 'bg-transparent font-semibold text-inherit' : 'bg-brand-100 dark:bg-brand-500/30 text-inherit rounded-[3px] font-semibold'}>{name.slice(s, e)}</mark>
      {name.slice(e)}
    </>
  );
}

// O rosto na Gestão: a foto ou as iniciais, com o anel na cor da situação.
function Rosto({ lead, estado }) {
  return (
    <AnelDaSituacao estado={estado} className="m-0.5">
      <span className="grid size-8 place-items-center overflow-hidden rounded-full bg-secondary text-[13px] font-medium text-muted-foreground">
        {lead.photoUrl ? <img src={lead.photoUrl} alt="" className="size-full object-cover" /> : getKanbanInitials(lead.name)}
      </span>
    </AnelDaSituacao>
  );
}

function LinhaDaPessoa({ row, active, onNavigate }) {
  const gestao = useContext(CascaDaGestao);
  const lead = row.lead;
  const contato = contactOf(lead);
  // Achou pelo telefone: mostra o número do PRÓPRIO lead, mesmo sendo menor
  // com responsável, porque foi esse número que casou com a busca. "resp.: …"
  // só entra quando o que casou não foi o telefone do aluno (nome, CPF, ou o
  // telefone do responsável, matchKind 'guardian').
  const sub = row.matchKind === 'cpf'
    ? `CPF ${fmtCpf(lead.cpf)}`
    : row.matchKind === 'phone'
      ? (fmtPhone(lead.whatsapp) || row.state.hint)
      : contato.viaGuardian
        ? `resp.: ${contactLabel(contato)}`
        : (fmtPhone(lead.whatsapp) || row.state.hint);
  return (
    <LeadLink
      leadId={lead.id}
      tabIndex={-1}
      onNavigate={onNavigate}
      className={cn('flex items-center gap-3 px-2.5 py-2 rounded-xl cursor-pointer', active && (gestao ? 'bg-muted dark:bg-foreground/10' : 'bg-slate-100 dark:bg-white/[0.05]'))}
    >
      {gestao ? <Rosto lead={lead} estado={row.state} /> : <StateRingAvatar name={lead.name} toneName={row.state.tone} splitHex={row.splitHex} size={30} photoUrl={lead.photoUrl} />}
      <div className="min-w-0 flex-1">
        <div className={cn('truncate', gestao ? 'text-[14px] text-foreground' : 'text-[13px] text-gray-900 dark:text-white')}>
          <HighlightedName name={lead.name || 'Sem nome'} range={row.matchRange} />
        </div>
        <div className={cn('truncate', gestao ? 'text-[13px] text-muted-foreground tabular-nums' : 'text-[11.5px] text-slate-400')}>{sub}</div>
      </div>
      {gestao ? <SituacaoDaPessoa estado={row.state} /> : (
        <span className={cn('text-[10.5px] font-semibold px-2 py-0.5 rounded-lg shrink-0 whitespace-nowrap', row.tone.soft, row.tone.text, row.tone.darkSoft, row.tone.darkText)}>
          {row.state.label}
        </span>
      )}
    </LeadLink>
  );
}

// Uma linha do resultado. O conteúdo é um link de verdade, então Ctrl+clique e
// botão do meio abrem a ficha em outra aba e a lista continua aberta com o
// texto digitado, para dar para abrir várias. O mousedown só segura o foco no
// campo: quem escolhe é o clique do link. Antes a escolha acontecia no
// mousedown, e a lista sumia antes de o clique chegar.
export function SearchResultRow({ row, active, onHover, onNavigate }) {
  return (
    <li
      role="option"
      aria-selected={active}
      onMouseEnter={onHover}
      onMouseDown={(e) => { if (e.button === 0) e.preventDefault(); }}
    >
      <LinhaDaPessoa row={row} active={active} onNavigate={onNavigate} />
    </li>
  );
}

// Barra de busca global fixa no header. Acha leads e clientes por nome,
// sobrenome, CPF ou telefone e abre a ficha. Desktop = barra inline; mobile =
// lupa que expande uma barra sobre o header. Com clientsOnly (quem não tem
// ACTIONS.TELA_LEADS, hoje o professor, decidido no App), acha só cliente.
export function GlobalSearch({ onAddLead, db, clientsOnly = false }) {
  const gestao = useContext(CascaDaGestao);
  const { openProfile } = useLeadProfile();
  const { contractThresholdDays } = useGeneralConfig();

  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);

  const wrapRef = useRef(null);
  const deskInputRef = useRef(null);
  const mobInputRef = useRef(null);

  // Fonte (G1b): candidatos por query própria (prefixo/token nos search fields)
  // em vez do prop global. searchPeople roda sobre os candidatos e reproduz o
  // MESMO ranking/tier/destaque de antes — o render abaixo não muda.
  // O recorte de cliente vem depois da leitura (include do searchPeople),
  // porque filtrar no Firestore pediria índice composto. Os candidatos são os
  // mesmos 20 por consulta, então leads com o mesmo começo de nome podem
  // tomar o lugar de um cliente na lista de quem só vê cliente.
  const { candidates, loading: searchLoading } = useLeadSearch({ db, query });
  const { results, total } = useMemo(
    () => searchPeople(candidates, query, { limit: 8, include: clientsOnly ? isClientLead : null }),
    [candidates, query, clientsOnly]
  );
  const alvo = clientsOnly ? 'clientes' : 'leads e clientes';

  // Enriquece cada resultado com o estado (tom do anel + rótulo do chip).
  const rows = useMemo(() => {
    const now = new Date();
    return results.map((r) => {
      const state = deriveLeadState(r.lead, now, contractThresholdDays);
      return {
        ...r,
        state,
        tone: getTone(state.tone),
        splitHex: state.key === 'a_vencer' ? '#10B981' : null
      };
    });
  }, [results, contractThresholdDays]);

  const showDropdown = open && query.trim().length >= 2;

  // Reset do item destacado quando a busca muda: ajuste de estado durante o
  // render (padrão oficial do React p/ "resetar estado ao mudar um valor"), no
  // lugar de um effect com setState.
  const [prevQuery, setPrevQuery] = useState(query);
  if (query !== prevQuery) {
    setPrevQuery(query);
    setActiveIndex(0);
  }

  // Fecha ao clicar fora (mesmo padrão da bubble de filtros das telas).
  useEffect(() => {
    if (!open && !mobileOpen) return;
    const onDown = (e) => {
      if (!wrapRef.current?.contains(e.target)) { setOpen(false); setMobileOpen(false); }
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [open, mobileOpen]);

  // Atalho global: Cmd/Ctrl+K foca a busca (abre a barra no mobile).
  useEffect(() => {
    const onKey = (e) => {
      if ((e.metaKey || e.ctrlKey) && (e.key === 'k' || e.key === 'K')) {
        e.preventDefault();
        if (window.matchMedia('(min-width: 640px)').matches) {
          setOpen(true);
          deskInputRef.current?.focus();
        } else {
          setMobileOpen(true); setOpen(true);
          setTimeout(() => mobInputRef.current?.focus(), 0);
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Fecha e limpa a barra. Roda só no clique que abre a ficha nesta aba: com
  // Ctrl+clique ou botão do meio a lista continua aberta.
  const close = useCallback(() => { setQuery(''); setOpen(false); setMobileOpen(false); }, []);

  // Só o Enter ainda navega por aqui. O clique do mouse é do link.
  const pick = useCallback((lead) => {
    if (!lead) return;
    openProfile(lead.id);
    close();
  }, [openProfile, close]);

  const onInputKeyDown = (e) => {
    if (!showDropdown || rows.length === 0) {
      if (e.key === 'Escape') { setQuery(''); setOpen(false); setMobileOpen(false); }
      return;
    }
    if (e.key === 'ArrowDown') { e.preventDefault(); setActiveIndex((i) => Math.min(i + 1, rows.length - 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActiveIndex((i) => Math.max(i - 1, 0)); }
    else if (e.key === 'Enter') { e.preventDefault(); pick(rows[activeIndex]?.lead || rows[0]?.lead); }
    else if (e.key === 'Escape') { setQuery(''); setOpen(false); setMobileOpen(false); }
  };

  const inputCls = gestao ? 'h-9 pointer-coarse:h-11 w-full rounded-full border border-transparent bg-muted pr-10 pl-10 text-[14px] text-foreground outline-none transition-colors placeholder:text-muted-foreground focus-visible:anel-foco motion-reduce:transition-none max-sm:text-[16px]' : 'w-full h-9 rounded-xl bg-slate-100 dark:bg-white/[0.05] border border-slate-200 dark:border-white/[0.08] focus:border-brand-500 focus:ring-2 focus:ring-brand-500/20 outline-none text-[13px] pl-9 pr-16 placeholder:text-slate-400 transition';

  const renderInput = (ref, isMobile) => (
    <div className="relative w-full">
      <Search className={cn('w-4 h-4 absolute top-1/2 -translate-y-1/2 pointer-events-none', gestao ? 'left-3.5 text-muted-foreground' : 'left-3 text-slate-400')} />
      <input
        ref={ref}
        type="text"
        role="combobox"
        aria-expanded={showDropdown}
        aria-controls="global-search-list"
        aria-autocomplete="list"
        value={query}
        onChange={(e) => { setQuery(e.target.value); setOpen(true); }}
        onFocus={() => setOpen(true)}
        onKeyDown={onInputKeyDown}
        placeholder={`Buscar ${alvo}`}
        className={inputCls}
      />
      {isMobile ? (
        <button onClick={() => { setMobileOpen(false); setQuery(''); }} aria-label="Fechar busca"
          className={cn('absolute top-1/2 -translate-y-1/2', gestao ? 'right-0 grid size-9 place-items-center rounded-full pointer-coarse:size-11 text-muted-foreground outline-none hover:text-foreground focus-visible:anel-foco' : 'right-2 p-1 text-slate-400 hover:text-slate-600 dark:hover:text-white')}>
          <X className="w-4 h-4" />
        </button>
      ) : !gestao && (
        <kbd className="hidden md:flex items-center absolute right-2.5 top-1/2 -translate-y-1/2 text-[10.5px] text-slate-400 border border-slate-200 dark:border-white/[0.1] rounded px-1.5 py-0.5">⌘K</kbd>
      )}
    </div>
  );

  const dropdown = showDropdown && (
    <div className={cn('absolute left-0 top-[calc(100%+8px)] z-50 overflow-hidden', gestao
      ? 'w-full rounded-3xl bg-popover shadow-lg ring-1 ring-foreground/5 dark:ring-foreground/10 sm:w-[max(100%,420px)]'
      : 'right-0 rounded-2xl bg-white dark:bg-neutral-900 border border-slate-200 dark:border-white/[0.08] shadow-[0_16px_40px_-12px_rgba(2,6,23,0.35)]')}>
      <div className={cn('flex items-center justify-between gap-2', gestao ? 'px-4 pt-3 pb-1 text-[13px] text-muted-foreground' : 'px-3.5 py-2 text-[11px] text-slate-400 border-b border-slate-100 dark:border-white/[0.06]')}>
        <span>Nome, sobrenome, CPF ou telefone</span>
        {rows.length > 0 && <span className="tabular-nums shrink-0">{rows.length} de {total}</span>}
      </div>
      {searchLoading && rows.length === 0 ? (
        <div className="px-3.5 py-6 text-center">
          <p className={gestao ? 'text-[14px] text-muted-foreground' : 'text-[13px] text-slate-500 dark:text-neutral-400'}>Buscando…</p>
        </div>
      ) : rows.length === 0 ? (
        <div className="px-3.5 py-6 text-center">
          <p className={gestao ? 'text-[14px] text-muted-foreground' : 'text-[13px] text-slate-500 dark:text-neutral-400'}>{clientsOnly ? 'Nenhum cliente encontrado' : 'Nenhum lead ou cliente encontrado'}</p>
          {onAddLead && (
            <button onClick={() => { onAddLead(); setQuery(''); setOpen(false); setMobileOpen(false); }}
              className={gestao
                ? 'mt-3 inline-flex h-9 pointer-coarse:h-11 items-center gap-1.5 rounded-2xl bg-secondary px-4 text-[14px] font-medium text-secondary-foreground outline-none hover:opacity-80 focus-visible:anel-foco'
                : 'mt-2 inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-brand-600 dark:text-brand-400 hover:opacity-80'}>
              <UserPlus className="w-3.5 h-3.5" /> Cadastrar novo lead
            </button>
          )}
        </div>
      ) : (
        <ul id="global-search-list" role="listbox" className="max-h-[380px] overflow-y-auto p-1.5 custom-scrollbar">
          {rows.map((r, i) => (
            <SearchResultRow
              key={r.lead.id}
              row={r}
              active={i === activeIndex}
              onHover={() => setActiveIndex(i)}
              onNavigate={close}
            />
          ))}
        </ul>
      )}
    </div>
  );

  return (
    <div ref={wrapRef} className={cn('flex-none min-w-0', gestao ? 'max-sm:ml-auto sm:shrink sm:basis-[clamp(18rem,100%-36rem,28rem)]' : 'sm:flex-1')}>
      {/* Mobile: só a lupa no header */}
      <button
        onClick={() => { setMobileOpen(true); setOpen(true); setTimeout(() => mobInputRef.current?.focus(), 0); }}
        aria-label={`Buscar ${alvo}`}
        className={cn('sm:hidden', gestao ? BOTAO_DO_TOPO : 'p-2 rounded-xl text-slate-500 dark:text-neutral-400 hover:bg-gray-100 dark:hover:bg-neutral-800 transition')}
      >
        <Search className="w-5 h-5" />
      </button>

      {/* Desktop: barra inline centralizada */}
      <div className="hidden sm:block relative w-full max-w-md mx-auto">
        {renderInput(deskInputRef, false)}
        {!mobileOpen && dropdown}
      </div>

      {/* Mobile: barra expandida sobre o header */}
      {mobileOpen && (
        <div className={cn('sm:hidden fixed inset-x-0 top-0 h-16 px-4 z-50 flex items-center', gestao ? 'bg-background' : 'bg-white dark:bg-neutral-900 border-b border-slate-200 dark:border-neutral-800')}>
          <div className="relative w-full">
            {renderInput(mobInputRef, true)}
            {dropdown}
          </div>
        </div>
      )}
    </div>
  );
}

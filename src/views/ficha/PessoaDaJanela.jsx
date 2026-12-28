// A pessoa que uma janela da ficha pede (quem recebe o contrato, quem paga a
// cobrança): a busca do cadastro, com os achados na própria janela, e o cartão
// de quem foi escolhido, que o X troca. A busca é a mesma do ReferrerPicker.
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Search, X } from 'lucide-react';
import { useGeneralConfig } from '../../contexts/GeneralConfigContext.jsx';
import { useLeadSearch } from '../../hooks/useLeadSearch.js';
import { searchPeople } from '../../lib/globalSearch.js';
import { getKanbanInitials } from '../../lib/kanban.js';
import { isClientLead } from '../../lib/leads.js';
import { deriveLeadState } from '../../lib/leadState.js';
import { cn } from '../../lib/utils.js';
import { Avatar, AvatarFallback, AvatarImage } from '../../components/gestao/avatar.jsx';
import { AnelDaSituacao, SituacaoDaPessoa } from '../../components/gestao/situacao.jsx';
import { Grupo } from './JanelaDaFicha.jsx';

const Rosto = ({ pessoa }) => (
  <Avatar className="size-9">
    {pessoa.photoUrl && <AvatarImage src={pessoa.photoUrl} alt="" />}
    <AvatarFallback className="text-[13px]">{getKanbanInitials(pessoa.name)}</AvatarFallback>
  </Avatar>
);

// Cada achado: rosto, nome e situação. A lista do responsável (GuardianNameField) usa a mesma.
// eslint-disable-next-line react-refresh/only-export-components
export const linhaDaPessoa = (lead, estado) => (
  <>
    <AnelDaSituacao estado={estado}><Rosto pessoa={lead} /></AnelDaSituacao>
    <span className="min-w-0 flex-1 truncate text-[15px] font-medium">{lead.name || 'Sem nome'}</span>
    <SituacaoDaPessoa estado={estado} />
  </>
);

export function PessoaDaJanela({
  nome, db, pessoa, onEscolher, detalhe = '', excluirId = null, soClientes = false, falta = false,
  ajuda = null, foco = true, campo = 'Nome, CPF ou WhatsApp',
}) {
  const { contractThresholdDays } = useGeneralConfig();
  const id = useId();
  const campoRef = useRef(null);
  const trocarRef = useRef(null);
  const [busca, setBusca] = useState('');
  const [marcada, setMarcada] = useState(0);
  const { candidates, loading } = useLeadSearch({ db, query: pessoa ? '' : busca, candidatePageSize: 30 });
  const achados = useMemo(() => {
    const lista = (candidates || []).filter((l) => (!soClientes || isClientLead(l)) && l.id !== excluirId);
    const agora = new Date();
    return searchPeople(lista, busca, { limit: 6 }).results
      .map(({ lead }) => ({ lead, estado: deriveLeadState(lead, agora, contractThresholdDays) }));
  }, [candidates, busca, soClientes, excluirId, contractThresholdDays]);
  const aberta = !pessoa && busca.trim().length >= 2;

  // O foco segue a escolha: do campo para o X do cartão, e de volta.
  const temPessoa = Boolean(pessoa);
  const antes = useRef(temPessoa);
  useEffect(() => {
    if (antes.current === temPessoa) { if (foco && !temPessoa) campoRef.current?.focus(); return; }
    antes.current = temPessoa;
    (temPessoa ? trocarRef : campoRef).current?.focus();
  }, [temPessoa, foco]);

  const escolher = (lead) => { if (lead) { setBusca(''); setMarcada(0); onEscolher(lead); } };
  const teclar = (e) => {
    if (!aberta) return;
    if (e.key === 'ArrowDown') { e.preventDefault(); setMarcada((i) => Math.min(i + 1, achados.length - 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setMarcada((i) => Math.max(i - 1, 0)); }
    else if (e.key === 'Enter') { e.preventDefault(); escolher(achados[marcada]?.lead); }
    // O primeiro Esc limpa a busca; a janela só fecha no seguinte.
    else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setBusca(''); }
  };

  if (pessoa) {
    return (
      <Grupo titulo={nome}>
        <div className="flex min-h-14 items-center gap-3 px-4 py-2.5">
          <Rosto pessoa={pessoa} />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[15px] font-semibold">{pessoa.name || 'Sem nome'}</span>
            <span className="block truncate text-[13px] leading-[18px] text-muted-foreground tabular-nums" role="status">{detalhe}</span>
          </span>
          <button
            ref={trocarRef} type="button" aria-label="Trocar a pessoa" onClick={() => onEscolher(null)}
            className="grid size-9 shrink-0 place-items-center rounded-full bg-foreground/[.07] outline-none hover:bg-foreground/10 focus-visible:anel-foco pointer-coarse:size-11"
          ><X className="size-4" aria-hidden="true" /></button>
        </div>
      </Grupo>
    );
  }

  return (
    <section data-falta={falta || undefined}>
      <label htmlFor={id} className="block px-1 pb-1.5 text-[14px] font-semibold">{nome}</label>
      <span className="flex h-12 items-center gap-2.5 rounded-[14px] bg-muted px-4 has-focus-visible:anel-foco">
        <Search className="size-[18px] shrink-0 text-muted-foreground" aria-hidden="true" />
        <input
          ref={campoRef} id={id} type="text" role="combobox" autoComplete="off" placeholder={campo}
          aria-expanded={aberta} aria-controls={`${id}-lista`} aria-autocomplete="list"
          aria-activedescendant={aberta && achados[marcada] ? `${id}-${marcada}` : undefined}
          value={busca} onChange={(e) => { setBusca(e.target.value); setMarcada(0); }} onKeyDown={teclar}
          className="h-full min-w-0 flex-1 bg-transparent text-[16px] outline-none placeholder:text-muted-foreground"
        />
      </span>
      {aberta && achados.length > 0 && (
        <ul id={`${id}-lista`} role="listbox" aria-label={nome} className="mt-2 overflow-hidden rounded-[20px] bg-muted p-1.5">
          {achados.map(({ lead, estado }, i) => (
            <li
              key={lead.id} id={`${id}-${i}`} role="option" aria-selected={i === marcada}
              onMouseEnter={() => setMarcada(i)} onMouseDown={(e) => { e.preventDefault(); escolher(lead); }}
              className={cn('flex min-h-12 cursor-pointer items-center gap-3 rounded-[14px] px-2.5 py-1.5', i === marcada && 'bg-foreground/[.07]')}
            >
              {linhaDaPessoa(lead, estado)}
            </li>
          ))}
        </ul>
      )}
      <p role="status" className="px-1 pt-1.5 text-[13px] leading-[18px] text-muted-foreground">
        {aberta && !achados.length ? (loading ? 'Buscando…' : 'Ninguém encontrado com esse nome ou número.') : ajuda}
      </p>
    </section>
  );
}

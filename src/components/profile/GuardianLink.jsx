import { Users, X } from 'lucide-react';
import { guardianFieldsFrom } from '../../lib/guardianPick.js';
import { LeadLink } from '../nav/AppLink.jsx';
import { ReferrerPicker } from './ReferrerPicker.jsx';

// O responsável do menor muitas vezes já é lead ou cliente. O campo de nome acha o
// cadastro (qualquer um dos dois, menos o próprio menor) e o formulário copia
// nome e telefone dele, guardando o id em guardian.leadId para abrir a ficha.
// Nome e telefone seguem sendo cópia: o que a ficha do responsável mudar depois
// não anda sozinho para a do menor.

// O campo de nome do responsável é também a busca: ao digitar, os cadastros que
// batem aparecem numa lista, e escolher um vincula. Sem escolher, o que foi
// digitado é o nome de quem não tem cadastro. `renderInput` é o <input> do
// formulário de quem usa.
export function GuardianNameField({ db, excludeId, name, onName, onPick, renderInput, renderLinha }) {
  return (
    <ReferrerPicker
      db={db}
      value={null}
      excludeId={excludeId}
      clientsOnly={false}
      text={name}
      onText={onName}
      hideEmpty
      renderInput={renderInput}
      renderLinha={renderLinha}
      onSelect={(lead) => lead && onPick(guardianFieldsFrom(lead), lead)}
      placeholder="Nome de quem responde pelo aluno"
    />
  );
}

// O responsável vinculado: no lugar do campo de nome, que segue guardado no
// formulário. Desvincular só solta o id e devolve o campo.
export function GuardianLinkCard({ name, phone, leadId, onUnlink }) {
  return (
    <div className="flex items-center gap-3 rounded-xl border border-emerald-200 bg-emerald-50/60 px-3 py-2.5 dark:border-emerald-500/25 dark:bg-emerald-500/[0.06]">
      <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-emerald-500/[0.12] text-emerald-700 dark:text-emerald-300">
        <Users size={16} aria-hidden="true" />
      </span>
      <div className="min-w-0 flex-1">
        <div className="truncate text-[13px] font-semibold text-slate-900 dark:text-white">{name || 'Sem nome'}</div>
        <div className="truncate text-[12px] text-emerald-700 dark:text-emerald-400">
          {phone ? `${phone} · ` : ''}
          <LeadLink leadId={leadId} target="_blank" rel="noopener" className="font-semibold underline-offset-2 hover:underline">Abrir ficha</LeadLink>
        </div>
      </div>
      <button
        type="button"
        onClick={onUnlink}
        aria-label="Desvincular responsável"
        className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-white/[0.06] dark:hover:text-white"
      >
        <X className="size-4" aria-hidden="true" />
      </button>
    </div>
  );
}

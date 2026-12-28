import { Pencil } from 'lucide-react';
import { CELLS, useContexto } from '../../hooks/useContexto.js';
import { cn } from '../../lib/utils.js';
import { Btn } from '../ui/Btn.jsx';
import { TagBadge } from '../ui/Badges.jsx';
import { TagsInput } from '../ui/TagsInput.jsx';
import { ContextSelect } from './ContextSelect.jsx';

// O Contexto comercial da ficha: o que o consultor precisa ter em mente antes de
// falar com a pessoa. Quem grava é a ficha (onSave), um campo por vez, e devolve
// false quando não deu certo. Sem permissão de editar (canEdit falso), os campos
// são só leitura.
//
// Os cinco campos de escolha são listas do Radix, e a própria célula é o
// gatilho (ContextSelect). Etiquetas e observação abrem um editor no lugar. O
// editor aberto mora em `edit` ({ key, id, draft, opened, pending, saving }), que
// a ficha guarda (edit e setEdit) para o rascunho sobreviver à troca de aba; sem
// as duas props, o card guarda sozinho. `opened` é o valor da abertura: salvar
// sem mudar nada não grava, e as etiquetas gravam só a diferença. `pending` é a
// etiqueta digitada e ainda sem Enter. Com `saving`, o texto fica só para
// leitura: o que fosse digitado depois do Salvar sumiria quando o editor fecha.
const CELL_BOX = 'min-w-0 border-l border-t border-border px-4 py-3.5 lg:px-6';
// Na coluna lateral da Linha do tempo (desenho B, 27/11/2026), cada campo é uma
// linha: rótulo à esquerda e valor à direita, com régua só em cima.
const ROW_BOX = 'min-w-0 border-t border-border px-4 py-2.5';
const ROW_BODY = 'relative grid grid-cols-[92px_minmax(0,1fr)] items-baseline gap-3 pr-7 text-left hyphens-auto';
// Rótulo em cima e valor embaixo, presos no topo: o botão centraliza o conteúdo
// na vertical, e uma célula mais alta desalinhava os rótulos da linha. A palavra
// longa quebra com hífen (o index.html declara pt-BR).
const CELL_BODY = 'relative flex flex-col justify-start text-left hyphens-auto';
const EDITABLE = 'group transition hover:bg-slate-50 dark:hover:bg-white/[0.03] focus-visible:outline-none focus-visible:anel-foco focus-visible:ring-inset';
const LABEL = 'text-[12.5px] font-medium text-muted-foreground';
const valueClass = (empty, plain) =>
  cn('mt-1 block min-w-0 break-words text-[14px]', empty ? 'text-muted-foreground' : plain ? 'text-foreground' : 'font-semibold');

const pencil = (
  <Pencil
    size={13}
    aria-hidden="true"
    className="absolute right-3 top-3.5 text-muted-foreground opacity-0 transition group-hover:opacity-100 group-focus-visible:opacity-100 pointer-coarse:opacity-100 lg:right-4"
  />
);

export function ContextCard({ lead, sources = [], usersList = [], tagsCatalog = [], canEdit = false, canTrocarResponsavel = true, onSave, edit: editProp, setEdit: setEditProp, lateral = false }) {
  const {
    edit, options, current, shown, emptyText, areaRef, cellRefs, setDraft, setPending, open, cancel, save,
  } = useContexto({ lead, sources, usersList, canEdit, onSave, edit: editProp, setEdit: setEditProp });

  const editor = (cell) => {
    const { key } = cell;
    const footer = (hint) => (
      <div className="mt-2.5 flex flex-wrap items-center justify-end gap-2">
        <span className="mr-auto text-[12px] text-muted-foreground">{hint}</span>
        <Btn kind="soft" size="sm" onClick={cancel} disabled={edit.saving}>Cancelar</Btn>
        <Btn kind="brand" size="sm" onClick={() => save(key)} disabled={edit.saving}>Salvar</Btn>
      </div>
    );
    return (
      <div
        key={key}
        ref={areaRef}
        onKeyDown={key === 'tags' ? (e) => { if (e.key === 'Escape' && !e.defaultPrevented) cancel(); } : undefined}
        className={lateral ? ROW_BOX : cn(CELL_BOX, cell.cls)}
      >
        <span className={LABEL}>{cell.label}</span>
        <div className="mt-1.5">
          {key === 'tags' ? (
            <>
              <TagsInput
                tags={edit.draft}
                setTags={setDraft}
                pending={edit.pending}
                setPending={setPending}
                readOnly={Boolean(edit.saving)}
                suggestions={(tagsCatalog || []).map((t) => t.name)}
              />
              {footer('Enter acrescenta a etiqueta')}
            </>
          ) : (
            <>
              <textarea
                value={edit.draft}
                readOnly={Boolean(edit.saving)}
                rows={3}
                aria-label="Observação"
                placeholder="Contexto, preferências, histórico relevante."
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') cancel();
                  if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); save(key); }
                }}
                className="w-full resize-none rounded-lg border border-border bg-card p-3 text-[13.5px] outline-none transition placeholder:text-slate-500 focus:border-brand-500 focus-visible:anel-foco"
              />
              {footer('Ctrl e Enter salvam')}
            </>
          )}
        </div>
      </div>
    );
  };

  const readValue = (key) => {
    if (key === 'tags') {
      const list = lead.tags || [];
      return list.length === 0 ? null : (
        <span className="flex flex-wrap gap-1.5">
          {list.map((t) => <TagBadge key={t} tagName={t} tagsArray={tagsCatalog} />)}
        </span>
      );
    }
    if (key === 'observation') return lead.observation ? <span className="whitespace-pre-wrap text-pretty">{lead.observation}</span> : null;
    return shown[key] || null;
  };

  return (
    <section aria-label="Contexto comercial" className="overflow-hidden rounded-2xl border border-border bg-card shadow-card">
      <div className={cn('flex flex-wrap items-baseline gap-x-3 gap-y-1 px-4 pb-3 pt-4', !lateral && 'lg:px-6')}>
        <h3 className="font-display text-[16px] font-semibold tracking-tight">Contexto comercial</h3>
        {canEdit && <span className="text-[12.5px] text-muted-foreground">Clique em um campo para editar</span>}
      </div>
      {/* As réguas são bordas das células, e não o fundo da grade: no escuro o
          card é translúcido, e o fundo apareceria através dele. O -ml-px esconde
          a borda esquerda da primeira coluna sob o overflow-hidden do card. */}
      <div className={lateral ? 'grid grid-cols-1' : '-ml-px grid grid-cols-2 md:grid-cols-5'}>
        {CELLS.map((cell) => {
          const { key } = cell;
          const value = readValue(key);
          const plain = Boolean(cell.text);
          const box = lateral ? cn(ROW_BOX, ROW_BODY) : cn(CELL_BOX, CELL_BODY, cell.cls);
          const valor = (empty, pl) => cn(valueClass(empty, pl), lateral && 'mt-0 text-[13.5px]');
          // O Consultor pede também a troca de responsável (perfis de acesso).
          if (!canEdit || (key === 'consultantId' && !canTrocarResponsavel)) {
            return (
              <div key={key} className={box}>
                <span className={LABEL}>{cell.label}</span>
                <span className={valor(!value, plain)}>{value || emptyText}</span>
              </div>
            );
          }
          if (cell.text && edit?.key === key) return editor(cell);
          if (cell.text) {
            return (
              <button
                key={key}
                ref={(el) => { cellRefs.current[key] = el; }}
                type="button"
                onClick={() => open(key)}
                className={cn(box, EDITABLE)}
              >
                <span className="sr-only">Editar </span>
                <span className={LABEL}>{cell.label}</span>{' '}
                <span className={valor(!value, plain)}>{value || emptyText}</span>
                {pencil}
              </button>
            );
          }
          return (
            <ContextSelect
              key={key}
              label={cell.label}
              labelClassName={LABEL}
              display={value}
              valueClassName={valor(!value, false)}
              emptyText={emptyText}
              value={current[key]}
              options={options[key]}
              emptyLabel={cell.emptyLabel || null}
              onPick={(picked) => onSave(key, picked)}
              className={cn(box, EDITABLE)}
            >
              {pencil}
            </ContextSelect>
          );
        })}
      </div>
    </section>
  );
}

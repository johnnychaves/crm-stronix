// O contexto comercial na Linha do tempo da STRONIX Gestão: uma lista simples,
// rótulo de um lado e valor do outro. Cada linha é o próprio botão de editar. As
// regras (listas, editor aberto, foco e gravação) moram no useContexto, as
// mesmas da outra ficha.
import { useId, useState } from 'react';
import { ChevronDown, X } from 'lucide-react';
import { Select as SelectPrimitive } from 'radix-ui';
import { Badge } from '../../components/gestao/badge.jsx';
import { Button } from '../../components/gestao/button.jsx';
import { Input } from '../../components/gestao/input.jsx';
import { Select, SelectContent, SelectItem } from '../../components/gestao/select.jsx';
import { Textarea } from '../../components/gestao/textarea.jsx';
import { CELLS, useContexto } from '../../hooks/useContexto.js';
import { usePerguntaDeDescartar } from './perguntaDeDescartar.jsx';
import { cn } from '../../lib/utils.js';

const NENHUM = '__nenhum__';
const LINHA = 'grid w-full grid-cols-[96px_minmax(0,1fr)] items-baseline gap-3 py-2.5 text-left text-[14px]';
const BOTAO = 'outline-none transition-colors hover:text-primary focus-visible:rounded-md focus-visible:anel-foco pointer-coarse:min-h-11';

// Letra com a lista fechada gravaria na hora (busca do Radix): fica bloqueada.
const semBusca = (e) => {
  if (e.key.length === 1 && e.key !== ' ' && !e.ctrlKey && !e.metaKey && !e.altKey) e.preventDefault();
};

const Valor = ({ id, vazio, children }) => (
  <span id={id} className={cn('min-w-0 text-right [overflow-wrap:anywhere]', vazio ? 'text-muted-foreground' : 'font-medium')}>{children}</span>
);

function Escolha({ campo, valor, atual, opcoes, vazio, onPick }) {
  const id = useId();
  return (
    // Com a opção vazia escolhida de propósito ("Sem professor"), ela é o valor.
    <Select value={atual || (campo.emptyLabel && valor === campo.emptyLabel ? NENHUM : '')} onValueChange={(v) => onPick(v === NENHUM ? null : v)}>
      <SelectPrimitive.Trigger aria-labelledby={`${id}e ${id}l ${id}v`} onKeyDown={semBusca} className={cn(LINHA, BOTAO)}>
        <span id={`${id}e`} className="sr-only">Editar </span>
        <span id={`${id}l`} className="text-muted-foreground">{campo.label}</span>
        <Valor id={`${id}v`} vazio={!valor}><SelectPrimitive.Value placeholder={vazio}>{valor}</SelectPrimitive.Value></Valor>
      </SelectPrimitive.Trigger>
      <SelectContent>
        {campo.emptyLabel && <SelectItem value={NENHUM}>{campo.emptyLabel}</SelectItem>}
        {opcoes.map((o) => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}
      </SelectContent>
    </Select>
  );
}

function Etiquetas({ lista, setLista, digitando, setDigitando, travado, sugestoes }) {
  const juntar = () => {
    const nova = digitando.trim();
    if (nova && !lista.includes(nova)) setLista([...lista, nova]);
    setDigitando('');
  };
  const faltam = sugestoes.filter((s) => !lista.includes(s)).slice(0, 5);
  return (
    <div className="flex flex-col gap-2">
      {lista.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {lista.map((t) => (
            <Badge key={t} variant="secondary" className="gap-1 pr-1 text-[13px]">
              {t}
              <button type="button" disabled={travado} onClick={() => setLista(lista.filter((x) => x !== t))} aria-label={`Tirar ${t}`} className="grid size-5 place-items-center rounded-full outline-none hover:bg-background focus-visible:anel-foco pointer-coarse:size-11">
                <X className="size-3" aria-hidden="true" />
              </button>
            </Badge>
          ))}
        </div>
      )}
      <Input
        value={digitando}
        readOnly={travado}
        aria-label="Nova etiqueta"
        placeholder="Escreva e aperte Enter"
        onChange={(e) => setDigitando(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !travado) { e.preventDefault(); juntar(); }
          if (e.key === 'Backspace' && !digitando && lista.length && !travado) setLista(lista.slice(0, -1));
        }}
      />
      {faltam.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {faltam.map((s) => (
            <Button key={s} type="button" variant="outline" size="xs" className="rounded-full text-[13px] pointer-coarse:min-h-11" disabled={travado} onClick={() => setLista([...lista, s])}>{s}</Button>
          ))}
        </div>
      )}
    </div>
  );
}

export function SobreDaFicha({ lead, nome, sources, usersList, tagsCatalog = [], canEdit, canTrocarResponsavel, onSave, edit: editProp, setEdit, className }) {
  const { perguntar, pergunta } = usePerguntaDeDescartar();
  const {
    edit, options, current, shown, emptyText, areaRef, cellRefs, setDraft, setPending, open, cancel, save,
  } = useContexto({ lead, sources, usersList, canEdit, onSave, edit: editProp, setEdit, perguntar });
  // No celular a lista vem fechada, para o histórico não ficar longe.
  const [aberta, setAberta] = useState(false);
  const mostra = aberta || Boolean(edit);

  const ler = (key) => {
    if (key === 'observation') return lead.observation ? <span className="whitespace-pre-wrap">{lead.observation}</span> : null;
    if (key !== 'tags') return shown[key] || null;
    return lead.tags?.length ? (
      <span className="flex flex-wrap justify-end gap-1.5">{lead.tags.map((t) => <Badge key={t} variant="secondary" className="text-[13px]">{t}</Badge>)}</span>
    ) : null;
  };

  const editor = (campo) => (
    <div
      key={campo.key}
      ref={areaRef}
      className="flex flex-col gap-2 py-2.5"
      onKeyDown={(e) => {
        if (e.key === 'Escape' && !e.defaultPrevented) cancel();
        if (campo.key === 'observation' && e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); save(campo.key); }
      }}
    >
      <span className="text-[14px] text-muted-foreground">{campo.label}</span>
      {campo.key === 'tags' ? (
        <Etiquetas
          lista={edit.draft} setLista={setDraft} digitando={edit.pending ?? ''} setDigitando={setPending}
          travado={Boolean(edit.saving)} sugestoes={tagsCatalog.map((t) => t.name)}
        />
      ) : (
        <Textarea
          value={edit.draft} readOnly={Boolean(edit.saving)} aria-label="Observação" placeholder="O que ajuda a falar com a pessoa"
          onChange={(e) => setDraft(e.target.value)} className="min-h-20 text-[14px] md:text-[14px]"
        />
      )}
      <div className="flex justify-end gap-1.5">
        <Button type="button" variant="ghost" size="sm" className="pointer-coarse:min-h-11" onClick={cancel} disabled={edit.saving}>Cancelar</Button>
        <Button type="button" size="sm" className="pointer-coarse:min-h-11" onClick={() => save(campo.key)} disabled={edit.saving}>Salvar</Button>
      </div>
    </div>
  );

  return (
    <section aria-label={`Sobre ${nome}`} className={className}>
      <h2 className="max-lg:hidden pb-1 text-[17px] font-semibold tracking-tight">Sobre {nome}</h2>
      <button
        type="button"
        aria-expanded={mostra}
        onClick={() => setAberta(!mostra)}
        className="flex min-h-11 w-full items-center gap-2 rounded-md text-[17px] font-semibold tracking-tight outline-none focus-visible:anel-foco lg:hidden"
      >
        Sobre {nome}
        <ChevronDown className={cn('ml-auto size-5 text-muted-foreground transition-transform motion-reduce:transition-none', mostra && 'rotate-180')} aria-hidden="true" />
      </button>
      <div className={cn('flex flex-col divide-y divide-border', !mostra && 'max-lg:hidden')}>
        {CELLS.map((campo) => {
          const { key } = campo;
          const valor = ler(key);
          if (!canEdit || (key === 'consultantId' && !canTrocarResponsavel)) {
            return (
              <div key={key} className={LINHA}>
                <span className="text-muted-foreground">{campo.label}</span>
                <Valor vazio={!valor}>{valor || emptyText}</Valor>
              </div>
            );
          }
          if (campo.text && edit?.key === key) return editor(campo);
          if (campo.text) {
            return (
              <button key={key} ref={(el) => { cellRefs.current[key] = el; }} type="button" onClick={() => open(key)} className={cn(LINHA, BOTAO)}>
                <span className="text-muted-foreground"><span className="sr-only">Editar </span>{campo.label}</span>
                <Valor vazio={!valor}>{valor || emptyText}</Valor>
              </button>
            );
          }
          return (
            <Escolha key={key} campo={campo} valor={valor} atual={current[key]} opcoes={options[key]} vazio={emptyText} onPick={(v) => onSave(key, v)} />
          );
        })}
      </div>
      {pergunta}
    </section>
  );
}

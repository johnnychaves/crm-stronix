// O que as gavetas do Contas a pagar dividem: a casca, os grupos de campos, o
// campo de dinheiro, o "Para quem" com as sugestões e a lista de meses.
import { useRef, useState } from 'react';
import { X } from 'lucide-react';
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '../../../components/ui/sheet.jsx';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../../../components/ui/select.jsx';
import { Campo } from '../../../components/financeiro/receberPartes.jsx';
import { cn } from '../../../lib/utils.js';
import { maskReais } from '../../../lib/financeiro/recebimento.js';
import { LIMITES_DA_CONTA } from '../../../lib/contasPagar/contas.js';
import { acharFornecedor, aoEscolher, sugerirFornecedores } from '../../../lib/contasPagar/fornecedores.js';
import { BOTAO_PEQUENO } from '../estilos.js';
import { CAMPO } from './useGravar.js';

export function Gaveta({ titulo, texto, ocupada = false, onClose, onAbrir, children }) {
  const fechar = () => { if (!ocupada) onClose(); };
  return (
    <Sheet open onOpenChange={(v) => { if (!v) fechar(); }}>
      <SheetContent
        side="right"
        showCloseButton={false}
        onOpenAutoFocus={onAbrir ? (e) => { e.preventDefault(); onAbrir(); } : undefined}
        overlayClassName="z-[130] bg-ink-950/35"
        className="z-[130] w-full gap-0 border-border bg-white p-0 shadow-[0_0_60px_-20px_rgba(8,13,34,.55)] dark:bg-ink-900 sm:max-w-[520px]"
      >
        <div className="flex items-start justify-between gap-3 border-b border-border px-6 py-4">
          <div>
            <SheetTitle className="font-display text-[20px] font-bold">{titulo}</SheetTitle>
            <SheetDescription className="text-[13px]">{texto}</SheetDescription>
          </div>
          <button type="button" onClick={fechar} aria-label="Fechar" className="grid size-9 flex-none place-items-center rounded-lg text-muted-foreground outline-none hover:bg-muted focus-visible:anel-foco"><X className="size-5" /></button>
        </div>
        {children}
      </SheetContent>
    </Sheet>
  );
}

export function Grupo({ titulo, children }) {
  return (
    <fieldset className="flex flex-col gap-4 border-t border-border px-6 py-5 first:border-t-0">
      <legend className="sr-only">{titulo}</legend>
      <h3 aria-hidden="true" className="text-[15px] font-semibold">{titulo}</h3>
      {children}
    </fieldset>
  );
}

export function CampoDoValor({ id, rotulo, valor, onChange, dica }) {
  return (
    <Campo id={id} rotulo={rotulo} dica={dica}>
      <span className="relative block">
        <span aria-hidden="true" className="absolute inset-y-0 left-3 grid place-items-center text-[14px] text-muted-foreground">R$</span>
        <input id={id} data-campo="valor" inputMode="numeric" value={valor} placeholder="0,00" autoComplete="off" onChange={(e) => onChange(maskReais(e.target.value))} className={cn(CAMPO, 'num pl-10')} />
      </span>
    </Campo>
  );
}

// O nome é livre. Enquanto não bate com nenhum cadastrado, aparecem os
// parecidos; escolher preenche a categoria e o Pix que estiverem vazios.
// `cadastra` diz se o nome novo vira fornecedor ao gravar.
export function CampoDoFornecedor({ id, r, fornecedores, cadastra, onMuda }) {
  const campo = useRef(null);
  const [mexeu, setMexeu] = useState(false);
  const achado = fornecedores && acharFornecedor(fornecedores, r);
  const sugestoes = mexeu && fornecedores && !achado ? sugerirFornecedores(fornecedores, r.fornecedorNome) : [];
  const novo = cadastra && fornecedores && !achado && r.fornecedorNome.trim();
  return (
    <div>
      <Campo id={id} rotulo="Para quem" opcional>
        <input
          ref={campo}
          id={id}
          value={r.fornecedorNome}
          maxLength={LIMITES_DA_CONTA.fornecedor}
          placeholder="Imobiliária, companhia de luz, loja"
          autoComplete="off"
          aria-describedby={`${id}-dica`}
          onFocus={() => setMexeu(true)}
          onChange={(e) => onMuda({ fornecedorNome: e.target.value, fornecedorId: null })}
          className={CAMPO}
        />
      </Campo>
      {sugestoes.length > 0 && (
        <ul aria-label="Fornecedores cadastrados" className="mt-2 flex flex-wrap gap-2">
          {sugestoes.map((f) => (
            <li key={f.id} className="max-w-full">
              <button type="button" onClick={() => { onMuda(aoEscolher(f, r)); campo.current?.focus(); }} className={cn(BOTAO_PEQUENO, 'max-w-full')}><span className="truncate">{f.nome}</span></button>
            </li>
          ))}
        </ul>
      )}
      <p id={`${id}-dica`} aria-live="polite" className="mt-2 text-[12.5px] text-muted-foreground empty:hidden">{novo ? 'Novo fornecedor: vai ser cadastrado com este nome.' : ''}</p>
    </div>
  );
}

// `opcoes` são [{ id, nome }].
export function Lista({ labelledBy, valor, onChange, opcoes }) {
  return (
    <Select value={valor} onValueChange={onChange}>
      <SelectTrigger aria-labelledby={labelledBy} className="w-full rounded-xl border-border bg-card text-[14px] data-[size=default]:h-10"><SelectValue /></SelectTrigger>
      <SelectContent className="z-[140] max-h-72 border-border">
        {opcoes.map((o) => <SelectItem key={o.id} value={o.id}>{o.nome}</SelectItem>)}
      </SelectContent>
    </Select>
  );
}

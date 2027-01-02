// As peças que as telas das Automações dividem: os canais, a mensagem como ela
// chega e a barra de variáveis do texto. O ícone do canal é cinza: quem diz o
// canal é o nome, na tela ou para o leitor de tela.
/* eslint-disable react-refresh/only-export-components */
import { CheckCheck, Mail, MessageCircle, Smartphone } from 'lucide-react';
import { cn } from '../../lib/utils.js';
import { NOME_DO_CANAL } from '../../lib/mensagens/catalogo.js';
import { FOCO } from '../financeiro/aparencia.js';

export const ICONE_DO_CANAL = Object.freeze({ app: Smartphone, zap: MessageCircle, email: Mail });

export function Canais({ canais, className }) {
  const nomes = canais.map((c) => NOME_DO_CANAL[c]);
  return (
    <span title={nomes.join(', ')} className={cn('inline-flex shrink-0 items-center gap-1.5 text-muted-foreground', className)}>
      {canais.map((c) => { const Icone = ICONE_DO_CANAL[c]; return <Icone key={c} className="size-4" strokeWidth={1.9} aria-hidden="true" />; })}
      <span className="sr-only">{nomes.join(', ')}</span>
    </span>
  );
}

// A conversa do WhatsApp, com as cores dele.
export function Conversa({ texto, academia, hora }) {
  return (
    <div className="rounded-[26px] bg-[#EFE7DD] p-3 dark:bg-[#0B141A]">
      <div className="mb-2 flex items-center gap-2 rounded-xl bg-white/70 px-2.5 py-1.5 text-[13px] font-semibold text-[#111B21] dark:bg-white/[0.06] dark:text-[#E9EDEF]">
        <span className="grid size-6 place-items-center rounded-full bg-primary text-[13px] font-bold text-primary-foreground" aria-hidden="true">{(academia || 'A').slice(0, 1)}</span>{academia || 'Academia'}
      </div>
      <div className="ml-auto max-w-[94%] rounded-xl rounded-tr-sm bg-[#D9FDD3] px-3 py-2 text-[14px] leading-5 whitespace-pre-line text-[#111B21] shadow-sm [overflow-wrap:anywhere] dark:bg-[#005C4B] dark:text-[#E9EDEF]">
        {texto || <span className="italic opacity-70">Sem texto</span>}
        <span className="mt-1 flex items-center justify-end gap-1 text-[13px] text-[#54656F] dark:text-[#B4C6C1]">{hora}<CheckCheck className="size-3.5 text-[#53BDEB]" aria-hidden="true" /></span>
      </div>
    </div>
  );
}

// As variáveis: o toque põe no texto, onde está o cursor.
export function Variaveis({ itens, onPor }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {itens.map((x) => (
        <button key={x.id} type="button" title={x.rotulo} onMouseDown={(e) => e.preventDefault()} onClick={() => onPor(x.id)}
          className={cn('relative rounded-lg bg-muted px-2 py-0.5 text-[13px] leading-5 font-medium text-marca-texto hover:bg-foreground/[.09] pointer-coarse:py-2', FOCO)}>
          [{x.id}]
        </button>
      ))}
    </div>
  );
}

// Põe [id] no lugar do cursor e devolve o foco ao texto.
export function porNoTexto(el, atual, id, gravar) {
  const ini = el ? el.selectionStart : atual.length;
  const fim = el ? el.selectionEnd : atual.length;
  gravar(`${atual.slice(0, ini)}[${id}]${atual.slice(fim)}`);
  requestAnimationFrame(() => {
    if (!el) return;
    el.focus();
    const pos = ini + id.length + 2;
    el.setSelectionRange(pos, pos);
  });
}

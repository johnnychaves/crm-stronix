// O selo do contrato para assinar (modelos de contrato, etapa 2): "Assinado em
// dd/mm" ou "Não assinado", ao lado do #id, e "contrato mudou" quando o
// Corrigir mudou plano, valor, início ou adicionais depois do envio. É botão e abre a janela
// Assinatura. Usado no card do contrato em uso e na faixa do próximo contrato.
import { FileSignature } from 'lucide-react';
import { cn } from '../../../lib/utils.js';

export function SeloAssinatura({ assinatura }) {
  if (!assinatura?.selo) return null;
  const { selo, onAbrir } = assinatura;
  return (
    <button
      type="button"
      onClick={onAbrir}
      aria-label={`Assinatura do contrato: ${selo.texto}${selo.mudou ? ', o contrato mudou depois do envio' : (selo.pendenteNovo ? ', versão nova esperando' : '')}`}
      className={cn(
        'inline-flex h-6 items-center gap-1 rounded-full px-2.5 text-[12px] font-semibold whitespace-nowrap transition focus-visible:anel-foco',
        selo.tom === 'ok'
          ? 'bg-emerald-50 text-emerald-800 ring-1 ring-emerald-200 hover:bg-emerald-100 dark:bg-emerald-500/10 dark:text-emerald-300 dark:ring-emerald-500/30'
          : 'bg-amber-50 text-amber-800 ring-1 ring-amber-200 hover:bg-amber-100 dark:bg-amber-500/10 dark:text-amber-300 dark:ring-amber-500/30',
      )}
    >
      <FileSignature size={12} aria-hidden="true" />
      {selo.texto}
      {selo.mudou
        ? <span className="font-normal">· contrato mudou</span>
        : selo.pendenteNovo && <span className="font-normal">· versão nova esperando</span>}
    </button>
  );
}

import { useEffect, useState } from 'react';
import { AlertTriangle, Check } from 'lucide-react';
import { cn } from '../../lib/utils.js';

// Pedaços do ContractModal que a gaveta de lançamento (LancarContratoGaveta) usa
// do mesmo jeito, movidos para cá sem mudar. Os helpers de teclado ficam em
// radioTeclado.js, porque o lint do react-refresh só deixa componente num .jsx.

// Etiqueta em pílula, minúscula. Texto no passo 700 no claro e 300/400 no escuro.
export const Chip = ({ tone = 'amber', className, children }) => (
  <span className={cn(
    'inline-flex h-6 items-center rounded-full px-2.5 text-[12px] font-semibold whitespace-nowrap',
    className,
    tone === 'amber' && 'bg-amber-500/12 text-amber-800 dark:bg-amber-500/16 dark:text-amber-400',
    tone === 'success' && 'bg-emerald-500/10 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-400',
    tone === 'brand' && 'bg-brand-50 text-brand-700 dark:bg-brand-500/18 dark:text-brand-300',
    tone === 'slate' && 'bg-slate-500/10 text-slate-600 dark:bg-slate-400/15 dark:text-slate-300'
  )}>{children}</span>
);

// Faixa embaixo das opções de início: a vigência, ou o aviso do encaixe. Reserva três
// linhas (79 px: três de 18,85 px, mais o padding e a borda) e, quando a própria seção
// fica mais estreita que 28rem, quatro (98 px). É uma consulta ao tamanho da seção, não
// da tela (`@max-md`): medido no Chromium, a regra dos dois dias e o aviso de sobreposição
// quebram em quatro linhas entre 768 e cerca de 845 px de tela, com duas colunas. Os três
// tons têm a mesma caixa (o ok leva borda transparente): sem isso o aviso media 78,5 px
// contra 78. Um aviso mais longo que esses textos ainda cresce a faixa, como no celular.
// A faixa visível e o texto do rodapé atualizam na hora, mas ficam escondidos do leitor
// de tela (aria-hidden) e não são regiões vivas: digitando a data, cada pedaço é uma data
// válida e o texto muda a cada tecla. Quem fala é um anunciador só, sr-only e sempre
// montado (o leitor só anuncia a troca de texto de uma região que já existia), que recebe
// o texto da faixa e o do rodapé, sem repetir, depois de uma pausa: só o final é lido.
const ANNOUNCE_DELAY_MS = 700;
const STATUS_TONE = {
  ok: 'border border-transparent bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300',
  warn: 'border border-amber-300/60 bg-amber-50 text-amber-800 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-200',
  bad: 'border border-rose-300/60 bg-rose-50 text-rose-700 dark:border-rose-500/40 dark:bg-rose-500/10 dark:text-rose-300'
};
export function StartStatus({ tone, text }) {
  const Icon = tone === 'ok' ? Check : AlertTriangle;
  return (
    <div
      data-slot="start-status"
      data-tone={tone}
      aria-hidden="true"
      className={cn('mt-2.5 flex min-h-[79px] @max-md:min-h-[98px] items-start gap-2.5 rounded-xl px-3.5 py-2.5 text-[13px] leading-[1.45]', STATUS_TONE[tone])}
    >
      <Icon size={16} className="mt-0.5 flex-none" />
      <p className="min-w-0 text-pretty">{text}</p>
    </div>
  );
}

// O anunciador do modal. Começa com o texto de agora: o que já estava na tela ao
// abrir não é um anúncio novo.
export function Announcer({ text }) {
  const [announced, setAnnounced] = useState(text);
  useEffect(() => {
    const timer = setTimeout(() => setAnnounced(text), ANNOUNCE_DELAY_MS);
    return () => clearTimeout(timer);
  }, [text]);
  return <div data-slot="contract-announcer" role="status" className="sr-only">{announced}</div>;
}

// Texto de apoio sobre o fundo brand-50 do item marcado: text-muted-foreground
// dá cerca de 4,2:1 ali, e o slate-600 passa dos 4,5:1. No escuro fica o de antes.
export const SUPPORT_ON = 'text-slate-600 dark:text-muted-foreground';

// Um cartão das opções de início. Com três cartões (`tight`) e a seção estreita (a mesma
// consulta `@max-md` da faixa de vigência) o ícone sai: a 768 px o cartão tem uns 115 px,
// e com o ícone só sobravam 51 px de texto, que cortava o rótulo e a data. Com dois cartões
// (matrícula) há largura de sobra e o ícone fica. O nome, o papel e a dica não mudam.
export function StartCard({ option, on, tabStop, tight, onPick }) {
  const { Icon } = option;
  return (
    <button
      type="button"
      role="radio"
      aria-checked={on}
      tabIndex={tabStop ? 0 : -1}
      title={option.tip}
      onClick={() => onPick(option.id)}
      className={cn(
        'flex min-w-0 items-center gap-2.5 rounded-xl border-[1.5px] py-2.5 pl-2.5 pr-3 text-left transition',
        'focus-visible:outline-none focus-visible:anel-foco',
        on
          ? 'border-brand-600 bg-brand-50 dark:border-brand-500 dark:bg-brand-500/15'
          : 'border-border bg-card hover:border-brand-200 dark:hover:border-brand-500/45'
      )}
    >
      <span className={cn('grid size-[30px] flex-none place-items-center rounded-[9px]', tight && '@max-md:hidden', on ? 'bg-brand-600 text-white' : 'bg-slate-100 text-muted-foreground dark:bg-white/[0.06]')}>
        <Icon size={15} />
      </span>
      <span className="min-w-0">
        <span className={cn('block truncate text-[13.5px] font-semibold', on && 'text-brand-700 dark:text-brand-300')}>{option.label}</span>
        <span className={cn('num block truncate text-[12.5px]', on ? SUPPORT_ON : 'text-muted-foreground')}>{option.hint}</span>
      </span>
    </button>
  );
}

// Os desenhos das formas de pagamento e das bandeiras do cartão, para as
// escolhas do Receber. Só enfeite: todo desenho é aria-hidden, e o nome da
// opção continua sendo o texto ao lado. As cores das bandeiras são as das
// marcas, iguais no claro e no escuro; o fundo do cartão segue o tema.
// A marca com letras vai como imagem (alt vazio), para as letras do desenho
// não entrarem no texto da opção.
import { useId } from 'react';
import { ArrowLeftRight, Barcode, CreditCard, Wallet, Zap } from 'lucide-react';
import { cn } from '@/lib/utils';

// Ladrilho colorido de cada forma: fundo claro e ícone forte, que no escuro
// vira fundo translúcido e ícone mais claro.
const LADRILHO = {
  'STRONIX Pay': 'bg-foreground text-background',
  'Cartão de crédito': 'bg-brand-50 text-brand-600 dark:bg-brand-500/15 dark:text-brand-300',
  'Cartão de débito': 'bg-violet-50 text-violet-600 dark:bg-violet-500/15 dark:text-violet-300',
  Dinheiro: 'bg-emerald-50 text-emerald-600 dark:bg-emerald-500/15 dark:text-emerald-300',
  Pix: 'bg-teal-50 text-teal-600 dark:bg-teal-500/15 dark:text-teal-300',
  Boleto: 'bg-slate-100 text-slate-700 dark:bg-slate-400/15 dark:text-slate-200',
  Transferência: 'bg-amber-50 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300',
};

// A nota de dinheiro: duas cédulas, a da frente com o círculo e o R$.
function NotaDeDinheiro({ className }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true" focusable="false">
      <rect x="4" y="2.5" width="19" height="12.5" rx="2.2" fill="currentColor" opacity=".35" />
      <rect x="1" y="7" width="20" height="14" rx="2.4" fill="currentColor" />
      <rect x="2.8" y="8.8" width="16.4" height="10.4" rx="1.4" fill="none" stroke="white" strokeOpacity=".55" strokeWidth=".9" />
      <circle cx="11" cy="14" r="3.9" fill="white" fillOpacity=".95" />
      <path d="M12.5 12.6c-.35-.45-.9-.7-1.55-.7-.8 0-1.35.4-1.35.95 0 .6.55.8 1.4.98.95.2 1.65.5 1.65 1.25 0 .62-.62 1.12-1.6 1.12-.72 0-1.3-.28-1.65-.75M11 11v6" fill="none" stroke="currentColor" strokeWidth="1" strokeLinecap="round" />
    </svg>
  );
}

// O Pix: o losango de quatro pétalas, simplificado.
function LosangoPix({ className }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true" focusable="false">
      <path fill="currentColor" d="M12 2.2 16.4 6.6 14 9a2.8 2.8 0 0 0-4 0L7.6 6.6Z" />
      <path fill="currentColor" d="M21.8 12 17.4 16.4 15 14a2.8 2.8 0 0 0 0-4l2.4-2.4Z" />
      <path fill="currentColor" d="M12 21.8 7.6 17.4 10 15a2.8 2.8 0 0 0 4 0l2.4 2.4Z" />
      <path fill="currentColor" d="M2.2 12 6.6 7.6 9 10a2.8 2.8 0 0 0 0 4l-2.4 2.4Z" />
    </svg>
  );
}

const ICONE = {
  'STRONIX Pay': Zap,
  'Cartão de crédito': CreditCard,
  'Cartão de débito': Wallet,
  Dinheiro: NotaDeDinheiro,
  Pix: LosangoPix,
  Boleto: Barcode,
  Transferência: ArrowLeftRight,
};

// O assunto de cada forma no visual da Gestão (as cores saem do gestao.css).
const ASSUNTO = {
  'STRONIX Pay': 'laranja', 'Cartão de crédito': 'azul', 'Cartão de débito': 'roxo', Pix: 'ciano', Dinheiro: 'tranquilo', Boleto: 'neutro', Transferência: 'atencao',
};

// `gestao` troca o ladrilho colorido pelo círculo da cor do assunto.
export function FormaIcone({ forma, className, gestao = false }) {
  const Icone = ICONE[forma] || CreditCard;
  const cor = gestao ? 'size-10 rounded-full bg-tinta-forte text-assunto-texto' : LADRILHO[forma] || LADRILHO.Boleto;
  return (
    <span aria-hidden="true" data-slot="forma-icone" data-assunto={gestao ? ASSUNTO[forma] || 'neutro' : undefined} className={cn('grid size-9 shrink-0 place-items-center rounded-lg', cor, className)}>
      <Icone className={forma === 'Dinheiro' ? 'size-6' : 'size-5'} strokeWidth={2} />
    </span>
  );
}

// Cada marca num cartãozinho de 40 × 26.

function Mastercard() {
  const id = useId().replace(/:/g, '');
  return (
    <>
      <rect x=".5" y=".5" width="39" height="25" rx="4" className="fill-white stroke-border dark:fill-neutral-950" />
      <defs>
        <clipPath id={`mc-${id}`}><circle cx="16.2" cy="13" r="7.2" /></clipPath>
      </defs>
      <circle cx="16.2" cy="13" r="7.2" fill="#EB001B" />
      <circle cx="23.8" cy="13" r="7.2" fill="#F79E1B" />
      <circle cx="23.8" cy="13" r="7.2" fill="#FF5F00" clipPath={`url(#mc-${id})`} />
    </>
  );
}

// As marcas com letras, em SVG puro, viram imagem.
const FONTE = "font-family='system-ui,-apple-system,Segoe UI,Arial,sans-serif'";
const SVG_LETRAS = {
  Visa: `<rect width='40' height='26' rx='4' fill='#1A1F71'/><text x='20' y='17.4' text-anchor='middle' font-size='11.5' font-weight='900' font-style='italic' letter-spacing='.4' fill='#FFFFFF' ${FONTE}>VISA</text><rect x='6' y='20.2' width='28' height='1.6' rx='.8' fill='#F7B600'/>`,
  Elo: `<rect width='40' height='26' rx='4' fill='#111111'/><circle cx='11' cy='13' r='4.4' fill='none' stroke='#FFCB05' stroke-width='2.2' stroke-dasharray='9.2 18.4'/><circle cx='11' cy='13' r='4.4' fill='none' stroke='#00A4E0' stroke-width='2.2' stroke-dasharray='9.2 18.4' stroke-dashoffset='-9.2'/><circle cx='11' cy='13' r='4.4' fill='none' stroke='#EF4123' stroke-width='2.2' stroke-dasharray='9.2 18.4' stroke-dashoffset='-18.4'/><text x='25.5' y='16.8' text-anchor='middle' font-size='11' font-weight='800' fill='#FFFFFF' ${FONTE}>elo</text>`,
  Hipercard: `<rect width='40' height='26' rx='4' fill='#B3131B'/><text x='20' y='15.8' text-anchor='middle' font-size='7.4' font-weight='800' font-style='italic' fill='#FFFFFF' ${FONTE}>Hipercard</text><circle cx='33.5' cy='7' r='2' fill='#FFD000'/>`,
  'American Express': `<rect width='40' height='26' rx='4' fill='#016FD0'/><rect x='4' y='7.5' width='32' height='11' rx='1.2' fill='none' stroke='#FFFFFF' stroke-width='.9'/><text x='20' y='16.3' text-anchor='middle' font-size='8.4' font-weight='900' letter-spacing='.6' fill='#FFFFFF' ${FONTE}>AMEX</text>`,
};
const SRC_LETRAS = Object.fromEntries(Object.entries(SVG_LETRAS).map(([nome, corpo]) => [
  nome,
  `data:image/svg+xml;charset=utf-8,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 40 26'>${corpo}</svg>`)}`,
]));

function Outra() {
  return (
    <>
      <rect x=".5" y=".5" width="39" height="25" rx="4" className="fill-muted stroke-border" />
      <rect x=".5" y="6.5" width="39" height="4" className="fill-muted-foreground" opacity=".45" />
      <rect x="5" y="15.5" width="12" height="2.4" rx="1.2" className="fill-muted-foreground" opacity=".6" />
      <rect x="20" y="15.5" width="7" height="2.4" rx="1.2" className="fill-muted-foreground" opacity=".4" />
    </>
  );
}

const MARCAS = { Mastercard, Outra };

export function BandeiraMarca({ bandeira, className }) {
  const src = SRC_LETRAS[bandeira];
  const Marca = MARCAS[bandeira] || Outra;
  return (
    <span aria-hidden="true" data-slot="bandeira-marca" data-bandeira={bandeira} className={cn('inline-flex h-[26px] w-10 shrink-0 drop-shadow-[0_1px_1px_rgb(0_0_0/0.08)]', className)}>
      {src ? (
        <img src={src} alt="" width={40} height={26} draggable={false} className="size-full" />
      ) : (
        <svg viewBox="0 0 40 26" className="size-full" focusable="false">
          <Marca />
        </svg>
      )}
    </span>
  );
}

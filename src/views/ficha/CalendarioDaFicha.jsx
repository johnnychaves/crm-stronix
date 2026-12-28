// O calendário da aba Frequência na ficha da Gestão: um mês com um círculo por
// dia. Cheio é o dia em que o aluno veio; o contorno é a aula marcada, a falta
// ou a aula que ele não fez. O toque num dia abre o balão com o que aconteceu,
// as aulas (com o Cancelar da marcada) e o que a equipe fez. As contas são as do
// useCalendarioDaFrequencia, as mesmas do Stronilead.
import { useRef } from 'react';
import { Ban, CalendarCheck, CalendarClock, DoorOpen, MessageSquare, TimerOff, X } from 'lucide-react';
import { Button } from '../../components/gestao/button.jsx';
import { Popover, PopoverContent, PopoverTrigger } from '../../components/gestao/popover.jsx';
import { useCalendarioDaFrequencia } from '../../hooks/useCalendarioDaFrequencia.js';
import { cn } from '../../lib/utils.js';

const SEMANA = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'];

const VEIO = 'bg-primary font-medium text-primary-foreground';
const CONTORNO = 'font-medium ring-[1.5px] ring-inset';
const DIA_MARCADO = `${CONTORNO} text-primary ring-primary dark:text-marca-texto`;
const DIA_FALTOU = `${CONTORNO} text-grave-texto ring-grave`;
const DIA_NAO_FEZ = `${CONTORNO} text-atencao-texto ring-atencao`;
const DIA_CANCELADO = 'text-muted-foreground line-through';
const SEM_VIR = 'bg-grave/10 dark:bg-foreground/[.12] text-grave-texto';

// O balão diz tudo; o círculo mostra o que mais importa do dia.
function caraDoDia(c) {
  const tem = (...estados) => c.aulas.some((a) => estados.includes(a.estado));
  if (c.tipo || tem('presente')) return cn(VEIO, tem('faltou', 'veio') && 'ring-2 ring-atencao ring-offset-2 ring-offset-background');
  if (c.faltou) return DIA_FALTOU;
  if (tem('veio')) return DIA_NAO_FEZ;
  if (tem('marcada')) return DIA_MARCADO;
  if (c.semVir) return SEM_VIR;
  if (tem('cancelou', 'academia', 'liberada')) return DIA_CANCELADO;
  if (tem('passou')) return `${CONTORNO} ring-border`;
  return '';
}

const LINHA = {
  catraca: { Icon: DoorOpen, assunto: 'laranja' },
  agenda: { Icon: CalendarCheck, assunto: 'laranja' },
  aula: { Icon: CalendarCheck, assunto: 'laranja' },
  marcada: { Icon: CalendarClock, assunto: 'azul' },
  faltou: { Icon: X, assunto: 'grave' },
  veio: { Icon: X, assunto: 'atencao' },
  cancelada: { Icon: Ban, assunto: 'neutro' },
  semvir: { Icon: TimerOff, assunto: 'grave' },
  equipe: { Icon: MessageSquare, assunto: 'roxo' },
};

function BalaoDoDia({ dia, detalhe, onVer, cancelar }) {
  return (
    <>
      <h4 className="text-[16px] font-semibold tracking-tight">{detalhe.titulo}</h4>
      <ul id={`balao-${dia}-corpo`} className="flex flex-col gap-3">
        {detalhe.linhas.map((l, i) => {
          const { Icon, assunto } = LINHA[l.tom] ?? LINHA.aula;
          const confirmando = l.chave && cancelar?.aberto === l.chave;
          return (
            <li key={i} className="flex items-start gap-3">
              <span aria-hidden="true" data-assunto={assunto} className="grid size-8 flex-none place-items-center rounded-full bg-tinta-forte text-assunto-texto"><Icon className="size-4" /></span>
              <div className="min-w-0 flex-1">
                <p className="line-clamp-2 text-[15px] leading-snug font-medium">{l.titulo}</p>
                <p className="text-[14px] leading-snug text-muted-foreground">{l.sub}</p>
                {l.chave && cancelar && !confirmando && (
                  <Button variant="secondary" data-cancelar={l.chave} onClick={() => cancelar.abrir(l.chave)} className="mt-2">Cancelar a aula</Button>
                )}
                {confirmando && (
                  <div className="mt-2">
                    <p className="text-[14px] font-semibold">Cancelar esta aula?</p>
                    {l.origemFixo && <p className="text-[14px] leading-snug text-muted-foreground">O horário fixo continua nas outras semanas.</p>}
                    {cancelar.aviso && <p className="mt-1 text-[14px] leading-snug text-atencao-texto">{cancelar.aviso}</p>}
                    <span className="mt-2 flex flex-wrap gap-2">
                      <Button variant="secondary" autoFocus onClick={cancelar.fechar}>Manter</Button>
                      <Button variant="destructive" aria-disabled={cancelar.gravando || undefined} onClick={() => cancelar.confirmar(l.chave)}>
                        {cancelar.gravando ? 'Cancelando…' : 'Confirmar o cancelamento'}
                      </Button>
                    </span>
                  </div>
                )}
              </div>
            </li>
          );
        })}
      </ul>
      {detalhe.alvo && onVer && (
        <Button variant="ghost" className="-ml-2 self-start" onClick={() => onVer(detalhe.alvo)}>Ver na Linha do tempo</Button>
      )}
    </>
  );
}

export function CalendarioDaFicha({ mes, dias, hojeDia, semVirDesde, equipe, aulas, nomeMod, escolhido, onEscolher, onVer, cancelar }) {
  const { titulo, vazios, doMes, andar } = useCalendarioDaFrequencia({ mes, dias, hojeDia, semVirDesde, equipe, aulas, nomeMod, escolhido, cancelar });
  const indoParaLinha = useRef(false);

  return (
    <div data-mes={mes} className="grid grid-cols-7 gap-y-1 text-center" role="group" aria-label={titulo}>
      {SEMANA.map((w) => <span key={w} aria-hidden="true" className="pb-1 text-[13px] text-muted-foreground">{w}</span>)}
      {Array.from({ length: vazios }, (_, i) => <span key={`v${i}`} aria-hidden="true" />)}
      {doMes.map((c) => {
        const celula = 'flex h-[62px] min-w-0 flex-col items-center rounded-2xl';
        const circulo = 'relative grid size-10 place-items-center rounded-full text-[15px] tabular-nums';
        if (!c.abre) return <span key={c.dia} aria-hidden="true" className={celula}><span className={cn(circulo, 'text-muted-foreground')}>{c.n}</span></span>;
        const hora = c.info?.hora || c.aulas[0]?.inicio;
        const botao = (
          <button
            key={c.dia}
            type="button"
            data-dia={c.dia}
            data-sem-vir={c.semVir || undefined}
            tabIndex={c.noTab ? 0 : -1}
            aria-label={c.nome}
            onKeyDown={(e) => andar(e, c.dia)}
            className={cn(celula, 'outline-none focus-visible:anel-foco', c.detalhe && 'hover:bg-muted', escolhido === c.dia && 'bg-muted')}
          >
            <span className={cn(circulo, caraDoDia(c), c.hoje && 'font-semibold')}>
              {c.n}
              {c.daEquipe > 0 && <span aria-hidden="true" data-assunto="roxo" className="absolute -top-0.5 -right-0.5 size-2 rounded-full bg-assunto ring-2 ring-background" />}
            </span>
            <span aria-hidden="true" className={cn('text-[13px] leading-5 tabular-nums', c.hoje ? 'font-semibold' : 'text-muted-foreground')}>
              {hora ? <>{hora}{c.aulas.length > 1 && <span className="max-sm:hidden">{` +${c.aulas.length - 1}`}</span>}</> : c.hoje && 'Hoje'}
            </span>
          </button>
        );
        if (!c.detalhe) return botao;
        return (
          // Fechar só limpa a escolha se ela ainda é este dia: o clique noutro dia
          // pode abrir o novo antes de o balão velho avisar que fechou.
          <Popover key={c.dia} open={escolhido === c.dia} onOpenChange={(aberto) => { cancelar?.fechar(); onEscolher(aberto ? c.dia : (atual) => (atual === c.dia ? null : atual)); }}>
            <PopoverTrigger asChild>{botao}</PopoverTrigger>
            <PopoverContent
              side="bottom"
              sideOffset={6}
              collisionPadding={16}
              aria-label={c.detalhe.titulo}
              aria-describedby={`balao-${c.dia}-corpo`}
              onOpenAutoFocus={(e) => { e.preventDefault(); e.currentTarget?.focus?.(); }}
              onCloseAutoFocus={(e) => { if (indoParaLinha.current) { indoParaLinha.current = false; e.preventDefault(); } }}
              tabIndex={-1}
              className="w-80 max-w-[calc(100vw-32px)] gap-3 focus-visible:outline-none"
            >
              <BalaoDoDia
                dia={c.dia}
                detalhe={c.detalhe}
                cancelar={cancelar}
                onVer={onVer && ((alvo) => { indoParaLinha.current = true; onEscolher(null); onVer(alvo); })}
              />
            </PopoverContent>
          </Popover>
        );
      })}
    </div>
  );
}

const Amostra = ({ className, children, ...props }) => (
  <span className="flex items-center gap-2"><i aria-hidden="true" className={cn('size-3 rounded-full', className)} {...props} />{children}</span>
);

export function LegendaDoCalendario({ comAgenda, semVir, comEquipe }) {
  return (
    <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-[13px] text-muted-foreground">
      <Amostra className="bg-primary">Veio, com a hora de chegada</Amostra>
      {comAgenda && (
        <>
          <Amostra className="ring-[1.5px] ring-primary ring-inset">Aula marcada</Amostra>
          <Amostra className="ring-[1.5px] ring-grave ring-inset">Faltou à aula</Amostra>
        </>
      )}
      {semVir && <Amostra className="bg-grave/20 dark:bg-foreground/[.12]">Sem vir</Amostra>}
      {comEquipe && <Amostra data-assunto="roxo" className="size-2 bg-assunto">Registro da equipe</Amostra>}
    </div>
  );
}

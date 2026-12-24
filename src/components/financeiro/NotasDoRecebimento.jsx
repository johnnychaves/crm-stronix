// O lado das notas fiscais na janela Recebimento (desenho A, escolhido pelo
// Johnny em 24/12/2026: https://claude.ai/artifact/CqnTVh1ykus6WSwLHG6UnK).
// No cartão parcelado, um quadrinho por nota, com o mês e o dia em que ela
// sai: tocar num deles mostra embaixo a frase e as ações daquela nota. Com uma
// nota só, a situação dela no meio.
import { useEffect, useRef } from 'react';
import { AlertTriangle, Ban, Check, Clock, FileCode, FileText, HandCoins, Loader } from 'lucide-react';
import { cn } from '../../lib/utils.js';
import { brl, ddmmaaaa } from '../../lib/financeiro/telaFinanceiro.js';
import { estadoDaNota, mesCurto, notaEmDestaque, pdfDaNota, pedeCadastro, resumoDoCartao, textoDaNota } from '../../lib/notaFiscalMes.js';
import { useLeadProfile } from '../../contexts/LeadProfileContext.jsx';
import { AppLink } from '../nav/AppLink.jsx';
import { BOTAO_CHEIO, BOTAO_CONTORNO, BOTAO_FANTASMA, BOTAO_GRANDE } from '../../views/financeiro/estilos.js';

const NENHUMA = new Set();
const CHEIO = cn(BOTAO_CHEIO, BOTAO_GRANDE);
const CONTORNO = cn(BOTAO_CONTORNO, BOTAO_GRANDE);
const FANTASMA = cn(BOTAO_FANTASMA, BOTAO_GRANDE, 'px-3');
const PERIGO = cn(FANTASMA, 'text-rose-700 hover:bg-rose-500/10 hover:text-rose-800 dark:text-rose-300 dark:hover:text-rose-200');

// Um visual por estado. A palavra do quadrinho sempre diz a situação: a cor só
// reforça.
const VISUAL = {
  agendada: { Icon: Clock, quadro: 'border-border bg-card', texto: 'text-muted-foreground', bola: 'bg-muted text-muted-foreground dark:bg-white/10' },
  saindo: { Icon: Loader, quadro: 'border-brand-200 bg-brand-50 dark:border-brand-500/40 dark:bg-brand-600/15', texto: 'text-brand-700 dark:text-[#9FBCFF]', bola: 'bg-brand-600 text-white' },
  emitida: { Icon: Check, quadro: 'border-emerald-600/25 bg-emerald-50 dark:border-emerald-400/25 dark:bg-emerald-500/10', texto: 'text-emerald-800 dark:text-emerald-300', bola: 'bg-emerald-600 text-white dark:bg-emerald-500 dark:text-ink-950' },
  voce: { Icon: AlertTriangle, quadro: 'border-amber-500/50 bg-amber-50 dark:border-amber-400/40 dark:bg-amber-500/10', texto: 'text-amber-800 dark:text-amber-200', bola: 'bg-amber-500 text-ink-950' },
  cancelada: { Icon: Ban, quadro: 'border-rose-500/30 bg-rose-50 dark:border-rose-400/30 dark:bg-rose-500/10', texto: 'text-rose-700 dark:text-rose-300', bola: 'bg-rose-600 text-white dark:bg-rose-500 dark:text-ink-950' },
  fora: { Icon: Ban, quadro: 'border-dashed border-slate-300 bg-transparent dark:border-white/15', texto: 'text-muted-foreground', bola: 'bg-muted text-muted-foreground dark:bg-white/10' },
};
const icone = (n, estado, props) => {
  const Icon = n.status === 'aguardando' && estado.id === 'voce' ? HandCoins : VISUAL[estado.id].Icon;
  return <Icon aria-hidden="true" {...props} />;
};

// A janela fecha quando a pessoa sai para o cadastro nesta aba.
function LinkDoCadastro({ leadId, onSair }) {
  const { leadHref, from } = useLeadProfile();
  const ficha = leadHref?.(leadId);
  if (!ficha) return null;
  return <AppLink to={`${ficha}/cadastro`} state={{ from: from ?? null }} onNavigate={onSair} className={CONTORNO}>Completar cadastro</AppLink>;
}

function AcoesDaNota({ nota, hoje, podeEmitir, podeCancelar, ocupadas, onAcao, onSair, className }) {
  const ocupada = ocupadas.has(nota.id);
  const agir = (tipo) => () => { if (!ocupada) onAcao(tipo, nota); };
  const emitida = nota.status === 'autorizada';
  return (
    <div className={cn('flex flex-wrap items-center gap-2 empty:hidden', className)}>
      {podeEmitir && nota.status === 'aguardando' && nota.emitirEm <= hoje && <button type="button" aria-disabled={ocupada || undefined} onClick={agir('emitir')} className={CHEIO}>{ocupada ? 'Emitindo…' : 'Emitir nota'}</button>}
      {podeEmitir && nota.status === 'erro' && <button type="button" aria-disabled={ocupada || undefined} onClick={agir('tentar')} className={CHEIO}>{ocupada ? 'Emitindo…' : 'Tentar de novo'}</button>}
      {nota.status === 'erro' && pedeCadastro(nota) && <LinkDoCadastro leadId={nota.leadId} onSair={onSair} />}
      {(emitida || (nota.status === 'cancelada' && pdfDaNota(nota))) && <button type="button" onClick={agir('pdf')} className={emitida ? CHEIO : CONTORNO}><FileText size={17} aria-hidden="true" />Abrir a nota</button>}
      {emitida && <button type="button" onClick={agir('xml')} aria-label="Baixar o XML" className={CONTORNO}><FileCode size={17} aria-hidden="true" />XML</button>}
      {emitida && podeCancelar && <button type="button" onClick={agir('cancelar')} className={PERIGO}>Cancelar nota</button>}
      {['aguardando', 'agendada', 'erro'].includes(nota.status) && podeCancelar && <button type="button" onClick={agir('cancelar')} className={nota.status === 'agendada' ? CONTORNO : FANTASMA}>Não emitir</button>}
    </div>
  );
}

function UmaNota({ nota, hoje, ...acoes }) {
  const estado = estadoDaNota(nota, hoje);
  const { titulo, linha } = textoDaNota(nota, hoje);
  return (
    <div className="my-auto flex flex-col items-center py-4 text-center">
      <span aria-hidden="true" className={cn('grid size-16 place-items-center rounded-full', VISUAL[estado.id].bola)}>{icone(nota, estado, { className: 'size-8', strokeWidth: 2.2 })}</span>
      <div aria-live="polite">
        <h3 className="mt-4 font-display text-[24px] font-semibold tracking-[-0.02em]">{titulo}</h3>
        <p className="num mt-1 max-w-[44ch] text-[15px] leading-snug text-muted-foreground [overflow-wrap:anywhere]">{linha}</p>
        {nota.status === 'autorizada' && <p className="mt-1 text-[15px] text-muted-foreground">O aluno já vê a nota no link do comprovante.</p>}
      </div>
      <AcoesDaNota nota={nota} hoje={hoje} {...acoes} className="mt-6 justify-center" />
    </div>
  );
}

function Quadrinho({ nota, total, estado, ano, escolhida, onEscolher }) {
  const v = VISUAL[estado.id];
  const riscada = estado.id === 'cancelada' || estado.id === 'fora';
  return (
    <button
      type="button"
      aria-pressed={escolhida}
      aria-label={`Nota ${nota.parte} de ${total}, ${ddmmaaaa(nota.emitirEm)}, ${estado.nome}`}
      onClick={onEscolher}
      className={cn(
        'flex h-[92px] flex-col rounded-2xl border p-2.5 text-left outline-none transition-[border-color,box-shadow] sm:h-[104px] sm:p-3',
        v.quadro,
        escolhida ? 'border-brand-600 ring-2 ring-brand-600 dark:border-brand-400 dark:ring-brand-400' : 'hover:border-brand-300 dark:hover:border-brand-500/60',
        'focus-visible:anel-foco focus-visible:ring-offset-2 focus-visible:ring-offset-background',
      )}
    >
      <span className={cn('text-[14px] font-medium leading-tight', riscada && 'text-muted-foreground')}>
        {mesCurto(nota.emitirEm)}{ano && <span className="num font-normal text-muted-foreground"> {ano}</span>}
      </span>
      <span className={cn('num mt-1 font-display text-[25px] font-semibold leading-none tracking-[-0.03em] sm:text-[27px]', riscada && 'text-muted-foreground line-through decoration-1')}>{nota.emitirEm.slice(8)}</span>
      <span className={cn('mt-auto flex items-center gap-1 text-[12.5px] font-medium whitespace-nowrap sm:text-[13px]', v.texto)}>
        {icone(nota, estado, { className: 'size-3.5 shrink-0 max-[420px]:hidden' })}{estado.nome}
      </span>
    </button>
  );
}

function NotasDoCartao({ notas, hoje, escolhida, onEscolher, ...acoes }) {
  const r = resumoDoCartao(notas, hoje);
  const nota = r.lista.find((n) => n.id === escolhida) ?? notaEmDestaque(r.lista, hoje);
  // Até 24 notas: quem abre a janela já vê o quadrinho escolhido, sem rolar.
  // Só a grade rola; no celular ela não tem rolagem própria, e a janela abre no topo.
  const grade = useRef(null);
  useEffect(() => {
    const quadro = grade.current?.querySelector('[aria-pressed="true"]');
    if (quadro) grade.current.scrollTop = quadro.offsetTop + quadro.offsetHeight + 8 - grade.current.clientHeight;
  }, []);
  // No celular a frase da nota fica abaixo dos quadrinhos: o toque leva até ela.
  const detalhe = useRef(null);
  useEffect(() => { if (escolhida) detalhe.current?.scrollIntoView?.({ block: 'nearest' }); }, [escolhida]);
  // Com a frase longa e três botões, as ações descem para a linha de baixo.
  const tresAcoes = nota.status === 'erro' || nota.status === 'autorizada';
  // Depois de agir, a nota continua na tela, mesmo mudando de situação.
  const agir = (tipo, n) => { onEscolher(n.id); acoes.onAcao(tipo, n); };
  return (
    <>
      <h3 className="pr-8 font-display text-[24px] font-semibold leading-tight tracking-[-0.02em]">{r.titulo}</h3>
      {r.frase && <p className="num mt-1 text-[15px] leading-snug text-muted-foreground">{r.frase}</p>}
      <div ref={grade} role="group" aria-label="Notas deste recebimento" className="relative -mx-1.5 mt-3.5 grid grid-cols-3 gap-2.5 p-1.5 [scrollbar-width:thin] sm:grid-cols-4 lg:min-h-[120px] lg:overflow-y-auto">
        {r.lista.map((n, i) => (
          <Quadrinho
            key={n.id}
            nota={n}
            total={r.total}
            estado={estadoDaNota(n, hoje)}
            ano={i === 0 || n.emitirEm.slice(0, 4) !== r.lista[i - 1].emitirEm.slice(0, 4) ? n.emitirEm.slice(0, 4) : ''}
            escolhida={n.id === nota.id}
            onEscolher={() => onEscolher(n.id)}
          />
        ))}
      </div>
      <div ref={detalhe} data-slot="nota-escolhida" className={cn('mt-3 flex shrink-0 flex-col gap-3 rounded-2xl border border-border bg-popover px-4 py-3.5 scroll-mb-6 sm:min-h-[84px]', !tresAcoes && 'sm:flex-row sm:items-center')}>
        <div aria-live="polite" className="min-w-0 flex-1">
          <p className="num text-[16px] font-semibold">Nota {nota.parte} de {r.total}, {brl(nota.valorCentavos)}</p>
          <p className="num mt-0.5 text-[14px] leading-snug text-muted-foreground [overflow-wrap:anywhere]">{textoDaNota(nota, hoje).linha}</p>
        </div>
        <AcoesDaNota nota={nota} hoje={hoje} {...acoes} onAcao={agir} className={tresAcoes ? '' : 'sm:shrink-0 sm:justify-end'} />
      </div>
    </>
  );
}

export function NotasDoRecebimento({ notas, hoje, ocupadas = NENHUMA, escolhida = null, onEscolher, ...acoes }) {
  if (!notas?.length) return null;
  return notas.length > 1
    ? <NotasDoCartao notas={notas} hoje={hoje} ocupadas={ocupadas} escolhida={escolhida} onEscolher={onEscolher} {...acoes} />
    : <UmaNota nota={notas[0]} hoje={hoje} ocupadas={ocupadas} {...acoes} />;
}

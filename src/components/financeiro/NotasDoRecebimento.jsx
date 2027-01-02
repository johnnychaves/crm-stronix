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
import { Button } from '../gestao/button.jsx';

const NENHUMA = new Set();

// Uma cor por estado. A palavra do quadrinho sempre diz a situação: a cor só
// reforça.
const VISUAL = {
  agendada: { Icon: Clock, assunto: 'neutro' },
  saindo: { Icon: Loader, assunto: 'azul' },
  emitida: { Icon: Check, assunto: 'tranquilo' },
  voce: { Icon: AlertTriangle, assunto: 'atencao' },
  cancelada: { Icon: Ban, assunto: 'grave' },
  fora: { Icon: Ban, assunto: 'neutro' },
};
const icone = (n, estado, props) => {
  const Icon = n.status === 'aguardando' && estado.id === 'voce' ? HandCoins : VISUAL[estado.id].Icon;
  return <Icon aria-hidden="true" {...props} />;
};

const Acao = (props) => <Button type="button" size="lg" className="pointer-coarse:h-11" {...props} />;

// A janela fecha quando a pessoa sai para o cadastro nesta aba.
function LinkDoCadastro({ leadId, onSair }) {
  const { leadHref, from } = useLeadProfile();
  const ficha = leadHref?.(leadId);
  if (!ficha) return null;
  return <Acao variant="outline" asChild><AppLink to={`${ficha}/cadastro`} state={{ from: from ?? null }} onNavigate={onSair}>Completar cadastro</AppLink></Acao>;
}

function AcoesDaNota({ nota, hoje, podeEmitir, podeCancelar, ocupadas, onAcao, onSair, className }) {
  const ocupada = ocupadas.has(nota.id);
  const agir = (tipo) => () => { if (!ocupada) onAcao(tipo, nota); };
  const emitida = nota.status === 'autorizada';
  return (
    <div className={cn('flex flex-wrap items-center gap-2 empty:hidden', className)}>
      {podeEmitir && nota.status === 'aguardando' && nota.emitirEm <= hoje && <Acao aria-disabled={ocupada || undefined} onClick={agir('emitir')}>{ocupada ? 'Emitindo…' : 'Emitir nota'}</Acao>}
      {podeEmitir && nota.status === 'erro' && <Acao aria-disabled={ocupada || undefined} onClick={agir('tentar')}>{ocupada ? 'Emitindo…' : 'Tentar de novo'}</Acao>}
      {nota.status === 'erro' && pedeCadastro(nota) && <LinkDoCadastro leadId={nota.leadId} onSair={onSair} />}
      {(emitida || (nota.status === 'cancelada' && pdfDaNota(nota))) && <Acao onClick={agir('pdf')} variant={emitida ? 'default' : 'outline'}><FileText aria-hidden="true" />Abrir a nota</Acao>}
      {emitida && <Acao onClick={agir('xml')} aria-label="Baixar o XML" variant="outline"><FileCode aria-hidden="true" />XML</Acao>}
      {emitida && podeCancelar && <Acao onClick={agir('cancelar')} variant="destructive">Cancelar nota</Acao>}
      {['aguardando', 'agendada', 'erro'].includes(nota.status) && podeCancelar && <Acao onClick={agir('cancelar')} variant={nota.status === 'agendada' ? 'outline' : 'ghost'}>Não emitir</Acao>}
    </div>
  );
}

function UmaNota({ nota, hoje, ...acoes }) {
  const estado = estadoDaNota(nota, hoje);
  const { titulo, linha } = textoDaNota(nota, hoje);
  return (
    <div className="my-auto flex flex-col items-center py-4 text-center">
      <span aria-hidden="true" data-assunto={VISUAL[estado.id].assunto} className="grid size-16 place-items-center rounded-full bg-tinta-forte text-assunto-texto">{icone(nota, estado, { className: 'size-8', strokeWidth: 2.2 })}</span>
      <div aria-live="polite">
        <h3 className="mt-4 text-[20px] font-bold tracking-tight">{titulo}</h3>
        <p className="mt-1 max-w-[44ch] text-[15px] leading-snug text-muted-foreground tabular-nums [overflow-wrap:anywhere]">{linha}</p>
        {nota.status === 'autorizada' && <p className="mt-1 text-[15px] text-muted-foreground">O aluno já vê a nota no link do comprovante.</p>}
      </div>
      <AcoesDaNota nota={nota} hoje={hoje} {...acoes} className="mt-6 justify-center" />
    </div>
  );
}

function Quadrinho({ nota, total, estado, ano, escolhida, onEscolher }) {
  const riscada = estado.id === 'cancelada' || estado.id === 'fora';
  return (
    <button
      type="button"
      data-assunto={VISUAL[estado.id].assunto}
      aria-pressed={escolhida}
      aria-label={`Nota ${nota.parte} de ${total}, ${ddmmaaaa(nota.emitirEm)}, ${estado.nome}`}
      onClick={onEscolher}
      className={cn(
        'flex h-[92px] flex-col rounded-[16px] bg-tinta p-2.5 text-left outline-none transition-colors focus-visible:anel-foco sm:h-[100px] sm:p-3',
        escolhida ? 'ring-2 ring-assunto ring-inset' : 'hover:bg-tinta-forte',
        estado.id === 'fora' && 'bg-transparent ring-1 ring-border ring-inset',
        estado.id === 'fora' && escolhida && 'ring-2 ring-assunto',
      )}
    >
      <span className={cn('text-[14px] font-medium leading-tight', riscada && 'text-muted-foreground')}>
        {mesCurto(nota.emitirEm)}{ano && <span className="font-normal tabular-nums text-muted-foreground"> {ano}</span>}
      </span>
      <span className={cn('mt-1 text-[24px] leading-none font-bold tracking-tight tabular-nums sm:text-[26px]', riscada && 'text-muted-foreground line-through decoration-1')}>{nota.emitirEm.slice(8)}</span>
      <span className="mt-auto flex items-center gap-1 text-[13px] font-medium whitespace-nowrap text-assunto-texto">
        {icone(nota, estado, { className: 'size-3.5 shrink-0 max-[420px]:hidden' })}{estado.nome}
      </span>
    </button>
  );
}

function NotasDoCartao({ notas, hoje, escolhida, onEscolher, ...acoes }) {
  const r = resumoDoCartao(notas, hoje);
  const nota = r.lista.find((n) => n.id === escolhida) ?? notaEmDestaque(r.lista, hoje);
  // Até 24 notas: quem abre a janela já vê o quadrinho escolhido, sem rolar.
  // No computador a grade rola; no celular ela não tem rolagem própria, e a janela abre no topo.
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
      <h3 className="text-[17px] leading-6 font-semibold">{r.titulo}</h3>
      {r.frase && <p className="text-[15px] leading-5 text-muted-foreground tabular-nums">{r.frase}</p>}
      <div ref={grade} role="group" aria-label="Notas deste recebimento" className="relative -mx-1.5 mt-3.5 grid grid-cols-3 gap-2.5 p-1.5 [scrollbar-width:thin] sm:grid-cols-4 lg:max-h-[348px] lg:overflow-y-auto">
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
      <div ref={detalhe} data-slot="nota-escolhida" data-assunto={VISUAL[estadoDaNota(nota, hoje).id].assunto} className={cn('mt-3 flex shrink-0 scroll-mb-6 flex-col gap-3 rounded-[18px] bg-tinta px-4 py-3.5 sm:min-h-[84px]', !tresAcoes && 'sm:flex-row sm:items-center')}>
        <div aria-live="polite" className="min-w-0 flex-1">
          <p className="text-[15px] font-semibold tabular-nums">Nota {nota.parte} de {r.total}, {brl(nota.valorCentavos)}</p>
          <p className="mt-0.5 text-[14px] leading-5 text-muted-foreground tabular-nums [overflow-wrap:anywhere]">{textoDaNota(nota, hoje).linha}</p>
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

// A nota fiscal dentro do Ver recebimento (spec 2026-12-16-nota-fiscal-design).
// Uma nota só: a situação e as ações. No cartão parcelado, uma nota por
// repasse: a fileira de quadradinhos diz quantas saíram, e "Ver as N notas"
// abre a lista.
import { useId, useState } from 'react';
import { AlertTriangle, ChevronDown, Clock, FileText, HandCoins } from 'lucide-react';
import { cn } from '../../lib/utils.js';
import { brl, ddmmaaaa } from '../../lib/financeiro/telaFinanceiro.js';
import { cancelamentoRecusado, pedeCadastro, precisamDeVoce, resumoDoCartao, seloDaNota } from '../../lib/notaFiscalMes.js';
import { useLeadProfile } from '../../contexts/LeadProfileContext.jsx';
import { AppLink } from '../nav/AppLink.jsx';
import { BOTAO_CHEIO, BOTAO_CONTORNO, BOTAO_FANTASMA, BOTAO_PEQUENO } from '../../views/financeiro/estilos.js';
import { SeloDaNota } from './SeloDaNota.jsx';

const NENHUMA = new Set();
const PERIGO = 'text-rose-700 hover:text-rose-800 dark:text-rose-300 dark:hover:text-rose-200';
const VISUAL = {
  ok: { Icon: FileText, cor: 'bg-emerald-500/10 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300' },
  voce: { Icon: HandCoins, cor: 'bg-amber-500/15 text-amber-700 dark:text-amber-300' },
  erro: { Icon: AlertTriangle, cor: 'bg-rose-500/10 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300' },
  outro: { Icon: Clock, cor: 'bg-muted text-muted-foreground' },
};

function textos(n, hoje) {
  const recusa = cancelamentoRecusado(n);
  switch (n.status) {
    case 'autorizada': return { titulo: `Nota fiscal ${seloDaNota(n).texto.toLowerCase()}`, linha: recusa ? `A prefeitura não aceitou cancelar, e a nota segue valendo: ${recusa}` : `Emitida em ${ddmmaaaa(n.emitirEm)}. O aluno vê a nota no link do comprovante.` };
    case 'aguardando': if (n.emitirEm > hoje) return { titulo: `A nota fiscal espera você em ${ddmmaaaa(n.emitirEm)}`, linha: 'É o dia em que a maquininha repassa o dinheiro.' };
      return { titulo: 'Nota fiscal esperando você', linha: `Em ${n.forma.toLowerCase()}, a nota só sai quando você emite.` };
    case 'erro': return { titulo: 'A nota fiscal não saiu', linha: n.erro?.mensagem || 'Tente de novo.' };
    case 'agendada': return { titulo: `A nota fiscal sai em ${ddmmaaaa(n.emitirEm)}`, linha: 'É o dia em que a maquininha repassa o dinheiro.' };
    case 'cancelada': return { titulo: `Nota fiscal ${seloDaNota(n).texto.toLowerCase()}`, linha: n.cancelamento?.motivo || '' };
    case 'dispensada': return { titulo: 'Este recebimento ficou sem nota', linha: n.cancelamento?.motivo || '' };
    default: return { titulo: 'A nota fiscal está saindo', linha: 'A prefeitura costuma responder em menos de um minuto.' };
  }
}

// A janela fecha quando a pessoa sai para o cadastro nesta aba.
function LinkDoCadastro({ leadId, onSair }) {
  const { leadHref, from } = useLeadProfile();
  const ficha = leadHref?.(leadId);
  if (!ficha) return null;
  return <AppLink to={`${ficha}/cadastro`} state={{ from: from ?? null }} onNavigate={onSair} className={cn(BOTAO_CONTORNO, 'h-11')}>Completar cadastro</AppLink>;
}

function UmaNota({ nota, hoje, podeEmitir, podeCancelar, ocupadas, onAcao, onSair }) {
  const { titulo, linha } = textos(nota, hoje);
  const v = VISUAL[nota.status === 'erro' ? 'erro' : seloDaNota(nota, hoje).tom] || VISUAL.outro;
  const ocupada = ocupadas.has(nota.id);
  const agir = (tipo) => () => { if (!ocupada) onAcao(tipo, nota); };
  const emitida = nota.status === 'autorizada';
  return (
    <>
      <div className="flex items-start gap-3">
        <span aria-hidden="true" className={cn('grid size-[34px] flex-none place-items-center rounded-[10px]', v.cor)}><v.Icon size={16} /></span>
        <div className="min-w-0 flex-1">
          <p className="text-[13.5px] font-semibold">{titulo}</p>
          {linha && <p className="text-[12.5px] leading-snug text-muted-foreground">{linha}</p>}
        </div>
      </div>
      <div className="mt-2.5 flex flex-wrap gap-2 empty:hidden">
        {podeEmitir && nota.status === 'aguardando' && nota.emitirEm <= hoje && <button type="button" aria-disabled={ocupada || undefined} onClick={agir('emitir')} className={cn(BOTAO_CHEIO, 'h-11')}>{ocupada ? 'Emitindo…' : 'Emitir nota'}</button>}
        {nota.status === 'erro' && pedeCadastro(nota) && <LinkDoCadastro leadId={nota.leadId} onSair={onSair} />}
        {podeEmitir && nota.status === 'erro' && <button type="button" aria-disabled={ocupada || undefined} onClick={agir('tentar')} className={cn(BOTAO_CHEIO, 'h-11')}>{ocupada ? 'Emitindo…' : 'Tentar de novo'}</button>}
        {emitida && <button type="button" onClick={() => onAcao('pdf', nota)} className={cn(BOTAO_CONTORNO, 'h-11')}>Abrir a nota</button>}
        {emitida && <button type="button" onClick={() => onAcao('xml', nota)} className={cn(BOTAO_FANTASMA, 'h-11')}>Baixar o XML</button>}
        {emitida && podeCancelar && <button type="button" onClick={() => onAcao('cancelar', nota)} className={cn(BOTAO_FANTASMA, 'h-11', PERIGO)}>Cancelar nota</button>}
        {['aguardando', 'agendada', 'erro'].includes(nota.status) && podeCancelar && <button type="button" onClick={() => onAcao('cancelar', nota)} className={cn(BOTAO_FANTASMA, 'h-11')}>Não emitir</button>}
      </div>
    </>
  );
}

const QUADRO = {
  ok: 'bg-emerald-600 dark:bg-emerald-500',
  indo: 'bg-brand-600',
  voce: 'bg-amber-500',
  depois: 'ring-1 ring-inset ring-slate-300 dark:ring-slate-600',
  fora: 'bg-slate-300 dark:bg-slate-600',
};

function NotasDoCartao({ notas, hoje, podeEmitir, ocupadas, onAcao }) {
  const [aberta, setAberta] = useState(false);
  const id = useId();
  const r = resumoDoCartao(notas, hoje);
  const presas = precisamDeVoce(notas, hoje);
  const podeAgir = (n) => podeEmitir && presas.includes(n);
  return (
    <>
      <p className="text-[13.5px] font-semibold">{r.titulo}</p>
      <p className="text-[12.5px] leading-snug text-muted-foreground">Uma nota por repasse da maquininha. {r.frase}</p>
      <div aria-hidden="true" className="mt-3 flex gap-1">
        {r.lista.map((n) => <i key={n.id} className={cn('h-2.5 flex-1 rounded-[3px]', QUADRO[seloDaNota(n, hoje).tom])} />)}
      </div>
      {presas.length > 0 && (
        <p className="mt-2.5 text-[12.5px] leading-snug text-amber-800 dark:text-amber-300">
          {presas.length === 1 ? '1 nota precisa de você.' : `${presas.length} notas precisam de você.`}{presas[0].erro?.mensagem ? ` ${presas[0].erro.mensagem}` : ''}
        </p>
      )}
      <button type="button" aria-expanded={aberta} aria-controls={id} onClick={() => setAberta((v) => !v)} className={cn(BOTAO_FANTASMA, '-ml-3 mt-1.5 h-9')}>
        {aberta ? 'Esconder as notas' : `Ver as ${r.lista.length} notas`}<ChevronDown size={14} aria-hidden="true" className={cn('transition-transform', aberta && 'rotate-180')} />
      </button>
      <ul id={id} hidden={!aberta} className="mt-1">
        {r.lista.map((n) => (
          <li key={n.id} className="grid h-9 grid-cols-[28px_1fr_auto_92px] items-center gap-2 border-t border-border text-[13px]">
            <span className="num text-muted-foreground">{n.parte}</span>
            <span className="num">{ddmmaaaa(n.emitirEm)}</span>
            {podeAgir(n) ? (
              <button type="button" aria-disabled={ocupadas.has(n.id) || undefined} onClick={() => { if (!ocupadas.has(n.id)) onAcao(n.status === 'erro' ? 'tentar' : 'emitir', n); }} className={cn(BOTAO_PEQUENO, 'h-7')}>
                {ocupadas.has(n.id) ? 'Emitindo…' : n.status === 'erro' ? 'Tentar de novo' : 'Emitir'}<span className="sr-only"> a nota {n.parte}</span>
              </button>
            ) : n.status === 'agendada' ? <span className="text-[12.5px] text-muted-foreground">Agendada</span> : <SeloDaNota nota={n} hoje={hoje} onAbrir={() => onAcao('pdf', n)} />}
            <span className="num text-right font-semibold">{brl(n.valorCentavos)}</span>
          </li>
        ))}
      </ul>
    </>
  );
}

export function NotasDoRecebimento({ notas, hoje, podeEmitir, podeCancelar, ocupadas = NENHUMA, onAcao, onSair }) {
  if (!notas?.length) return null;
  return (
    <section aria-label="Nota fiscal" data-slot="ver-nota" className="mt-3 border-t border-border pt-3">
      {notas.length > 1 ? <NotasDoCartao notas={notas} hoje={hoje} podeEmitir={podeEmitir} ocupadas={ocupadas} onAcao={onAcao} /> : <UmaNota nota={notas[0]} hoje={hoje} podeEmitir={podeEmitir} podeCancelar={podeCancelar} ocupadas={ocupadas} onAcao={onAcao} onSair={onSair} />}
    </section>
  );
}

// A linha de Leads da Gestão: a pessoa, a fase com o trilho do funil, a próxima
// ação e o cadastro.
import { Flame } from 'lucide-react';
import { cn } from '@/lib/utils';
import { LeadLink } from '../../components/nav/AppLink.jsx';
import { contactOf, firstName } from '../../lib/guardian.js';
import { isHotLeadFromDate } from '../../lib/leadStatus.js';
import { createdAgoOf, isLeadOverdue, nextActionOf, trailOf } from '../../lib/leadsList.js';
import { lastInteractionDateOf } from '../../lib/kanban.js';
import { corDaEtapa } from '../pipeline/coresDasEtapas.js';
import { CLASSE_DA_LINHA, Rosto, Telefone } from '../lista/pecas.jsx';

export const COLUNAS_DE_LEADS = '@4xl:grid-cols-[minmax(0,1.6fr)_minmax(0,.9fr)_minmax(0,1.1fr)_96px]';

// Só o atrasado e o de hoje têm cor: vermelho e amarelo, sempre com o texto.
const TOM = { late: 'font-medium text-grave-texto', today: 'font-medium text-atencao-texto' };
const NOME_DA_FASE = { venda: 'Venda fechada', perda: 'Perdido' };

function Trilho({ fase, etapas }) {
  const t = trailOf(fase, etapas);
  const nome = NOME_DA_FASE[t.kind] || fase || 'Sem fase';
  const assunto = t.kind === 'venda' ? 'tranquilo' : t.kind === 'perda' ? 'neutro' : corDaEtapa(Math.max(0, (t.position || 1) - 1));
  return (
    <span data-assunto={assunto} className="block min-w-0">
      <span aria-hidden="true" className="flex gap-[3px]">
        {etapas.map((e, i) => <i key={`${e}-${i}`} className={cn('h-1.5 max-w-7 flex-1 rounded-full', i >= t.filled ? 'bg-foreground/10' : t.kind === 'perda' ? 'bg-foreground/25' : 'bg-assunto')} />)}
      </span>
      <span className="mt-1.5 block truncate text-[13px]">
        {nome}
        {t.kind === 'open' && t.position > 0 && <span className="sr-only">, etapa {t.position} de {t.total}</span>}
      </span>
    </span>
  );
}

export function LinhaDoLead({ l, etapas, now, interactionIndex }) {
  const acao = nextActionOf(l, now, Boolean(isLeadOverdue(l, now)));
  const quente = isHotLeadFromDate(l, lastInteractionDateOf(l, interactionIndex));
  const consultor = firstName(l.consultantName);
  const temTelefone = Boolean(contactOf(l).phone);
  return (
    <LeadLink leadId={l.id} draggable={false} className={cn(CLASSE_DA_LINHA, COLUNAS_DE_LEADS)}>
      <span className="flex min-w-0 items-center gap-3">
        <Rosto nome={l.name} foto={l.photoUrl} />
        <span className="min-w-0 leading-snug">
          <span className="flex min-w-0 items-center gap-1.5">
            <span className="truncate font-semibold">{l.name}</span>
            {quente && <Flame role="img" aria-label="Lead quente" className="size-4 shrink-0 fill-marca/25 text-marca" />}
          </span>
          <span className="block truncate text-[13px] text-muted-foreground tabular-nums @max-4xl:hidden">
            <Telefone lead={l} />{temTelefone && consultor && ' · '}{consultor}
          </span>
          <span className="block truncate text-[13px] text-muted-foreground @4xl:hidden">{[NOME_DA_FASE[trailOf(l.status, etapas).kind] || l.status, consultor].filter(Boolean).join(' · ')}</span>
        </span>
      </span>
      <span className="min-w-0 @max-4xl:hidden"><Trilho fase={l.status} etapas={etapas} /></span>
      <span className="min-w-0 leading-snug @max-4xl:text-right">
        <span className={cn('block truncate', TOM[acao.tone] || (acao.tone === 'none' && 'text-muted-foreground'))}>{acao.text}</span>
        {acao.sub && <span className="block truncate text-[13px] text-muted-foreground">{acao.sub}</span>}
      </span>
      <span className="text-right leading-snug tabular-nums @max-4xl:hidden">
        {l.createdAt?.toLocaleDateString('pt-BR') || ''}
        <span className="block text-[13px] text-muted-foreground">{l.createdAt ? createdAgoOf(l.createdAt, now) : ''}</span>
      </span>
    </LeadLink>
  );
}

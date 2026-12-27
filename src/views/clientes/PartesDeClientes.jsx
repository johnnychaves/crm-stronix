// As partes da tela de Clientes da Gestão: a faixa da carteira e a linha de
// cada cliente.
import { cn } from '@/lib/utils';
import { Avatar, AvatarFallback, AvatarImage } from '../../components/gestao/avatar.jsx';
import { Badge } from '../../components/gestao/badge.jsx';
import { LeadLink } from '../../components/nav/AppLink.jsx';
import { STATUS_LABEL, STATUS_OPTIONS } from '../../hooks/useClientes.js';
import { vigenciaOf } from '../../lib/clientsList.js';
import { CONTRACT_STATUS } from '../../lib/contracts.js';
import { contactLabel, contactOf, firstName } from '../../lib/guardian.js';
import { getKanbanInitials } from '../../lib/kanban.js';
import { SEM_CONTRATO } from '../../lib/screenParams.js';
import { colunas, COR_DA_SITUACAO, PONTO_DO_RISCO, TEXTO_DO_RISCO } from './aparencia.js';

const NO_PLURAL = {
  [CONTRACT_STATUS.ATIVO]: 'Ativos',
  [CONTRACT_STATUS.AGENDADO]: 'Agendados',
  [CONTRACT_STATUS.TRANCADO]: 'Trancados',
  [CONTRACT_STATUS.VENCIDO]: 'Vencidos',
  [CONTRACT_STATUS.CANCELADO]: 'Cancelados',
};
const reais = (n) => Number(n).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const maiuscula = (t) => t.charAt(0).toUpperCase() + t.slice(1);

// A faixa é só o desenho: quem usa teclado e leitor de tela tem os botões.
export function Carteira({ conta, total, escolhidas, trocar }) {
  const temFiltro = escolhidas.length > 0;
  return (
    <section aria-label="Situação da carteira" className="mt-7">
      <div aria-hidden="true" className="flex h-2.5 gap-[3px] overflow-hidden rounded-full">
        {STATUS_OPTIONS.filter((s) => conta[s] > 0).map((s) => (
          <span
            key={s}
            onClick={() => trocar(s)}
            style={{ flexGrow: conta[s] }}
            className={cn('min-w-1.5 basis-0 cursor-pointer transition-[flex-grow,opacity] duration-300 motion-reduce:transition-none', COR_DA_SITUACAO[s], temFiltro && !escolhidas.includes(s) && 'opacity-25')}
          />
        ))}
      </div>
      <div className="mt-3 -ml-3 grid grid-cols-4 gap-y-1 max-md:-mr-2 @max-4xl:-ml-2 max-md:*:last:col-span-2 md:grid-cols-7">
        {STATUS_OPTIONS.map((s) => {
          const n = conta[s] || 0;
          const ligada = escolhidas.includes(s);
          return (
            <button
              key={s}
              type="button"
              aria-pressed={ligada}
              onClick={() => trocar(s)}
              className={cn('flex min-w-0 flex-col items-start rounded-2xl px-3 py-2.5 text-left outline-none transition-colors hover:bg-muted focus-visible:anel-foco @max-4xl:px-2 motion-reduce:transition-none', ligada && 'bg-secondary hover:bg-secondary')}
            >
              <span className={cn('text-[28px] leading-none font-semibold tracking-[-.025em] tabular-nums max-md:text-[22px]', !ligada && (temFiltro || n === 0) && 'text-muted-foreground')}>{n}</span>
              <span className={cn('mt-2 flex max-w-full items-center gap-1.5 text-[13px]', ligada ? 'font-medium' : 'text-muted-foreground')}>
                <i aria-hidden="true" className={cn('size-2 shrink-0 rounded-full @max-4xl:hidden', COR_DA_SITUACAO[s])} />
                <span className="truncate">{NO_PLURAL[s] || STATUS_LABEL[s]}</span>
              </span>
              <span className="mt-0.5 text-[13px] text-muted-foreground tabular-nums @4xl:pl-3.5">{total ? Math.round((n / total) * 100) : 0}%</span>
            </button>
          );
        })}
      </div>
    </section>
  );
}

function Situacao({ situacao }) {
  if (situacao === CONTRACT_STATUS.ATIVO) return <span className="text-muted-foreground">{STATUS_LABEL[situacao]}</span>;
  return (
    <Badge
      variant="secondary"
      className={cn(
        'h-6 px-2.5',
        situacao === CONTRACT_STATUS.A_VENCER && 'bg-marca/12 text-marca-texto',
        (situacao === CONTRACT_STATUS.CANCELADO || situacao === SEM_CONTRATO) && 'text-muted-foreground',
      )}
    >
      {STATUS_LABEL[situacao]}
    </Badge>
  );
}

// O motivo por extenso: na dica do mouse e no nome lido.
const motivoDoRisco = (risco) => `${risco.motivo} Dias com treino por semana: ${risco.semanas.join(', ')}.`.trim();

// As 6 semanas em barrinhas, com as 2 últimas em destaque, e o que aconteceu.
function Risco({ risco }) {
  const maior = Math.max(1, ...risco.semanas);
  return (
    <span className="flex items-center gap-2.5" title={motivoDoRisco(risco)}>
      <span aria-hidden="true" className="flex h-5 shrink-0 items-end gap-[3px]">
        {risco.semanas.map((v, i) => (
          <i key={i} className={cn('w-[5px] rounded-full', PONTO_DO_RISCO[risco.id], i < 4 && 'opacity-45')} style={{ height: Math.max(5, Math.round((v / maior) * 20)) }} />
        ))}
      </span>
      <span className="min-w-0 leading-tight">
        <span className={cn('block truncate text-[13.5px] font-semibold', TEXTO_DO_RISCO[risco.id])}>{risco.nome}</span>
        {risco.detalhe && <span className="block truncate text-[13px] text-muted-foreground">{risco.detalhe}</span>}
        <span className="sr-only"> {motivoDoRisco(risco)}</span>
      </span>
    </span>
  );
}

function Telefone({ lead }) {
  const contato = contactOf(lead);
  if (!contato.phone) return null;
  return (
    <span title={contato.viaGuardian ? `Telefone de ${contactLabel(contato)}, responsável` : undefined}>
      {contato.phone}
      {contato.viaGuardian && <><span aria-hidden="true"> resp.</span><span className="sr-only"> (telefone do responsável)</span></>}
    </span>
  );
}

// No celular a linha junta plano, consultor e valor embaixo do nome, e a
// situação, a vigência e o risco à direita. O telefone fica na ficha.
export function LinhaDoCliente({ c, st, risco, now, riscoOn }) {
  const consultor = firstName(c.consultantName);
  const valor = c.currentContractValue != null && Number.isFinite(Number(c.currentContractValue)) ? reais(c.currentContractValue) : null;
  const vigencia = vigenciaOf(c, st, now);
  const temTelefone = Boolean(contactOf(c).phone);
  return (
    <LeadLink
      leadId={c.id}
      draggable={false}
      className={cn('-mx-3 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 rounded-2xl px-3 py-2.5 text-[14px] outline-none hover:bg-muted focus-visible:ring-inset focus-visible:anel-foco xl:gap-x-5', colunas(riscoOn))}
    >
      <span className="flex min-w-0 items-center gap-3">
        <Avatar className="size-9" aria-hidden="true">
          {c.photoUrl && <AvatarImage src={c.photoUrl} alt="" />}
          <AvatarFallback className="bg-secondary text-[13px] font-semibold text-foreground">{getKanbanInitials(c.name)}</AvatarFallback>
        </Avatar>
        <span className="min-w-0 leading-snug">
          <span className="block truncate font-semibold">{c.name}</span>
          <span className="block truncate text-[13px] text-muted-foreground tabular-nums @max-4xl:hidden">
            <Telefone lead={c} />{temTelefone && consultor && ' · '}{consultor}
          </span>
          <span className="block truncate text-[13px] text-muted-foreground @4xl:hidden">{c.currentPlanName || 'Sem plano'}</span>
          <span className="block truncate text-[13px] text-muted-foreground tabular-nums @4xl:hidden">{[consultor, valor].filter(Boolean).join(' · ')}</span>
        </span>
      </span>
      <span className="line-clamp-2 min-w-0 leading-snug @max-4xl:hidden">{c.currentPlanName || <span className="text-muted-foreground">Sem plano</span>}</span>
      <span className="@max-4xl:text-right">
        <Situacao situacao={st} />
        {vigencia && <span className="block pt-0.5 text-[13px] text-muted-foreground @4xl:hidden">{maiuscula(vigencia.text)}</span>}
        {risco && <span className={cn('block text-[13px] font-medium @4xl:hidden', TEXTO_DO_RISCO[risco.id])}>{risco.id === 'sem_vir' ? `Sem vir ${risco.detalhe}` : `Risco ${risco.nome.toLowerCase()}`}<span className="sr-only">. {motivoDoRisco(risco)}</span></span>}
      </span>
      <span className="min-w-0 leading-snug @max-4xl:hidden">
        {vigencia ? (
          <>
            <span className={cn('block truncate', vigencia.warn && 'font-medium')}>{maiuscula(vigencia.text)}</span>
            <span className="block text-[13px] text-muted-foreground tabular-nums">{vigencia.dateText}</span>
          </>
        ) : <span className="text-muted-foreground">Sem data</span>}
      </span>
      {riscoOn && <span className="min-w-0 @max-4xl:hidden">{risco && <Risco risco={risco} />}</span>}
      <span className="text-right tabular-nums @max-4xl:hidden">{valor || <span className="text-muted-foreground">Sem valor</span>}</span>
    </LeadLink>
  );
}

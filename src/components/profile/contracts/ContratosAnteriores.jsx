// Os contratos que não são o destaque nem o próximo, do mais novo para o mais
// antigo. Fechada, a linha diz só o nome e quando acabou; a setinha abre o resto
// (Johnny, 24/12/2026). Sem ações nas linhas (decisão de 30/09/2026). Os fatos
// vêm do contractFactsOf. `defaultOpenId` existe para o teste de render.
import { useId, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { CONTRACT_ORIGIN } from '../../../lib/contractHistory.js';
import { comoTerminou, fimDoAnterior, fmtDia, origemDoContrato } from '../../../lib/contratoNaFicha.js';
import { fmtBRL } from '../../../lib/format.js';
import { cn } from '../../../lib/utils.js';
import { CARTAO_CONTRATO } from './tone.js';
import { AdicionaisLinhas, Dado } from './shared.jsx';

const plural = (n, um, mais) => `${n} ${n === 1 ? um : mais}`;

// Um período de trancamento: "05/01/2025 a 25/01/2025", "desde 20/09/2026",
// com a marca da pausa que veio da importação ou refeita pelo total de dias.
const pauseText = (p) => `${p.to ? `${fmtDia(p.from)} a ${fmtDia(p.to)}` : `desde ${fmtDia(p.from)}`}${
  p.fromImport ? ' (da importação)' : p.reconstructed ? ' (refeito pelo total de dias)' : ''
}`;

function Detalhes({ f, trancamento }) {
  const fim = comoTerminou(f);
  const origem = origemDoContrato(f.origin);
  return (
    <>
      <AdicionaisLinhas adicionais={f.adicionais} className="mb-4" />
      <dl className="grid grid-cols-1 gap-x-6 gap-y-5 @xs:grid-cols-2 @3xl:grid-cols-4">
        <Dado rotulo="Valor" apoio={f.monthly != null ? `${fmtBRL(f.monthly)} por mês` : null}>{f.origin?.kind === CONTRACT_ORIGIN.TRANSFERENCIA ? 'Sem valor' : f.value != null ? fmtBRL(f.value) : '—'}</Dado>
        <Dado rotulo="Desconto" apoio={f.discount > 0.005 ? [f.discountReason, f.listValue > 0 && `tabela ${fmtBRL(f.listValue)}`].filter(Boolean).join(', ') : null}>{f.discount > 0.005 ? fmtBRL(f.discount) : 'Sem desconto'}</Dado>
        <Dado rotulo="Início">{fmtDia(f.start)}</Dado>
        <Dado rotulo="Fim previsto" apoio={f.months ? plural(f.months, 'mês', 'meses') : null}>{fmtDia(f.plannedEnd)}</Dado>
        {fim && <Dado rotulo="Como terminou" apoio={[fim.apoio, f.cancelNote].filter(Boolean).join('. ') || null}>{fim.texto}</Dado>}
        {trancamento && (
          <Dado rotulo="Trancamento" apoio={f.pauses.length ? f.pauses.map(pauseText).join('; ') : null}>{f.pauseCount ? `${plural(f.pausedDays, 'dia', 'dias')}, ${plural(f.pauseCount, 'vez', 'vezes')}` : 'Nunca trancou'}</Dado>
        )}
        <Dado rotulo="Origem" apoio={origem.apoio}>{origem.texto}</Dado>
        <Dado rotulo="Fechado por" apoio={f.closedAt ? `em ${fmtDia(f.closedAt)}` : null}>{f.closedBy || 'Não informado'}</Dado>
      </dl>
      <p className="num mt-4 text-[13px] text-muted-foreground">
        {`Contrato ${f.shortId}.`}{f.lockedAtRenewalStart ? ' Estava trancado quando a renovação começou e voltou a correr junto com ela.' : ''}
      </p>
    </>
  );
}

function Linha({ f, abertaNoInicio, trancamento }) {
  const [aberta, setAberta] = useState(abertaNoInicio);
  const id = useId();
  return (
    <li className="@container border-t border-border">
      <h4>
        <button type="button" onClick={() => setAberta((v) => !v)} aria-expanded={aberta} aria-controls={aberta ? id : undefined} className="flex min-h-[60px] w-full items-center gap-4 px-5 py-3 text-left outline-none transition-colors hover:bg-slate-50 focus-visible:anel-foco focus-visible:ring-inset dark:hover:bg-white/[0.03] sm:px-7">
          <span className="flex min-w-0 flex-1 flex-col gap-x-4 @xl:flex-row @xl:items-baseline @xl:justify-between">
            <span className="min-w-0 text-[15.5px] font-semibold [overflow-wrap:anywhere]">{f.planName || 'Contrato'}</span>
            <span className="num shrink-0 text-[14.5px] text-muted-foreground">{fimDoAnterior(f)}</span>
          </span>
          <ChevronDown size={20} className={cn('shrink-0 text-muted-foreground motion-safe:transition-transform', aberta && 'rotate-180')} aria-hidden="true" />
        </button>
      </h4>
      {aberta && <div id={id} className="px-5 pb-6 pt-2 animate-in fade-in-0 slide-in-from-top-1 sm:px-7"><Detalhes f={f} trancamento={trancamento} /></div>}
    </li>
  );
}

// `trancamento: false` é o Stronilead (sem o Stronix 2.0): o dado Trancamento
// some, a não ser que algum contrato da lista tenha sido trancado antes (aí a
// informação continua, para não esconder o que houve).
export function ContratosAnteriores({ rows, firstName, hasContract, defaultOpenId = null, trancamento = true }) {
  const comTrancamento = trancamento || rows.some((f) => f.pauseCount > 0 || f.pauses?.length > 0);
  return (
    <section className={cn(CARTAO_CONTRATO, 'overflow-hidden')}>
      <h3 className="px-5 pb-4 pt-5 font-display text-[20px] font-semibold tracking-[-0.02em] sm:px-7">Contratos anteriores</h3>
      {rows.length === 0 ? (
        <p className="border-t border-border px-5 py-5 text-[14.5px] text-muted-foreground sm:px-7">
          {hasContract ? `Este é o primeiro contrato de ${firstName}.` : 'Os contratos que acabarem aparecem aqui.'}
        </p>
      ) : (
        <ul>{rows.map((f) => <Linha key={f.id} f={f} abertaNoInicio={f.id === defaultOpenId} trancamento={comTrancamento} />)}</ul>
      )}
    </section>
  );
}

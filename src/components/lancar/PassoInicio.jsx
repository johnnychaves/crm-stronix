import { useRef } from 'react';
import { flushSync } from 'react-dom';
import { Calendar, Clock, Link2 } from 'lucide-react';
import { fmtDate } from '../../lib/lancarInicio.js';
import { cn } from '../../lib/utils.js';
import { StartCard, StartStatus } from './partesDoModal.jsx';
import { radioKeyDown, tabStopId } from './radioTeclado.js';

// O passo Início da gaveta de lançamento: as opções de início e a faixa de vigência,
// as mesmas do ContractModal (matrícula: hoje ou outra data; renovação: emendar, hoje
// ou outra data). `inicio` é o que inicioDoLancamento devolveu. A faixa reserva a
// altura (StartStatus), então trocar de opção não faz o passo pular.
const daysLabel = (n) => `${n} ${n === 1 ? 'dia' : 'dias'}`;

export function PassoInicio({ inicio, hoje, onModo, onData }) {
  const dateRef = useRef(null);
  const { emendaDate, modo, dataCustom, startsAt, todayOverlap, todayShortens, startStatus } = inicio;
  const opcoes = [
    emendaDate && { id: 'emendar', label: 'Emendar', hint: fmtDate(emendaDate), tip: 'Começa no dia seguinte ao fim do contrato atual, sem lacuna.', Icon: Link2 },
    {
      id: 'hoje', label: 'Hoje', hint: fmtDate(hoje), Icon: Clock,
      tip: todayOverlap
        ? `Começa hoje. ${todayShortens ? `Encerra o atual ${daysLabel(todayOverlap)} antes.` : `Os dois valem juntos por ${daysLabel(todayOverlap)}.`}`
        : 'Começa hoje.',
    },
    { id: 'outra', label: 'Outra data', hint: modo === 'outra' && startsAt ? fmtDate(startsAt) : 'Escolher', tip: 'Defina a data manualmente.', Icon: Calendar },
  ].filter(Boolean);
  const ids = opcoes.map((o) => o.id);
  // Escolher "Outra data" leva o foco ao campo de data. A seta só marca o cartão, sem
  // mexer no foco: com o foco no campo, a seta seguinte somaria ou tiraria um dia.
  const escolher = (id) => {
    if (id !== 'outra') { onModo(id); return; }
    flushSync(() => onModo('outra'));
    dateRef.current?.focus();
  };

  return (
    <div className="@container">
      <div
        role="radiogroup"
        aria-label="Início da vigência"
        onKeyDown={radioKeyDown(ids, onModo)}
        className={cn('grid gap-2.5', opcoes.length === 3 ? 'grid-cols-3' : 'grid-cols-2')}
      >
        {opcoes.map((o) => (
          <StartCard key={o.id} option={o} on={o.id === modo} tabStop={o.id === tabStopId(ids, modo)} tight={opcoes.length === 3} onPick={escolher} />
        ))}
      </div>
      {/* A linha da data fica reservada: trocar de opção não empurra a faixa de vigência. */}
      <div className="mt-2.5 flex h-10 items-center">
        {modo === 'outra' && (
          <input
            type="date"
            ref={dateRef}
            value={dataCustom}
            aria-label="Data de início"
            onChange={(e) => { onData(e.target.value); onModo('outra'); }}
            className="num h-10 rounded-lg border border-border bg-white px-3 text-[13.5px] outline-none transition focus-visible:anel-foco dark:bg-white/[0.03] dark:[color-scheme:dark]"
          />
        )}
      </div>
      <StartStatus tone={startStatus.tone} text={startStatus.text} />
    </div>
  );
}

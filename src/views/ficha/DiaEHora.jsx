// O calendário e os horários do Agendar da STRONIX Gestão: o mês inteiro, quantos
// meses para a frente a pessoa quiser (Johnny, 27/12/2026), e os horários do dia
// por período, os cadastrados com as vagas ou os livres.
import { useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Button } from '../../components/gestao/button.jsx';
import { textoDoHorario } from '../../lib/agenda/horariosExp.js';
import { PERIODOS, casasDoMes, dataDe, maisDias, maisMeses } from '../../lib/agendarGestao.js';
import { cn } from '../../lib/utils.js';
import { ACESA } from './JanelaDaFicha.jsx';

const SEMANA = ['seg', 'ter', 'qua', 'qui', 'sex', 'sáb', 'dom'];
const porExtenso = (iso) => dataDe(iso).toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
const nomeDoMes = (iso) => { const t = dataDe(iso).toLocaleDateString('pt-BR', { month: 'long' }); return t[0].toUpperCase() + t.slice(1); };
const PASSO = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };

// `min` é o primeiro dia que vale. `fechado(iso)` diz o dia que não se escolhe.
// `marcados` põe o ponto nos dias das outras aulas ({ iso: número }). `onMes`
// avisa o último dia da folha que abriu, para quem lê os horários.
export function Calendario({ valor, onEscolher, min, abre = null, hoje, fechado = () => false, marcados = {}, onMes = null }) {
  const [mes, setMes] = useState((valor || abre || min).slice(0, 7));
  // O dia escolhido por fora (a aula seguinte, a repetição) leva a folha junto.
  const [visto, setVisto] = useState(valor);
  if (valor !== visto) { setVisto(valor); if (valor) setMes(valor.slice(0, 7)); }
  const folhaRef = useRef(null);
  const casas = casasDoMes(mes, min);
  const vale = (d) => d >= min && !fechado(d);
  // Um dia só entra no Tab: o escolhido ou o primeiro que dá para escolher.
  const noTab = casas.includes(valor) ? valor : casas.find((d) => d && vale(d));
  const primeiroMes = mes <= min.slice(0, 7);
  const andar = (n) => {
    const novo = maisMeses(`${mes}-01`, n).slice(0, 7);
    setMes(novo);
    const folha = casasDoMes(novo, min);
    onMes?.(folha[folha.length - 1]);
  };
  const tecla = (e) => {
    const de = e.target.dataset?.dia;
    if (!PASSO[e.key] || !de) return;
    e.preventDefault();
    const ate = casas[casas.length - 1];
    for (let d = maisDias(de, PASSO[e.key]); d >= min && d <= ate; d = maisDias(d, PASSO[e.key])) {
      const alvo = folhaRef.current.querySelector(`[data-dia="${d}"]:not(:disabled)`);
      if (alvo) { alvo.focus(); return; }
    }
  };
  return (
    <div className="rounded-[22px] bg-muted p-3">
      <div className="flex items-center justify-between pb-1">
        <p aria-live="polite" className="pl-2 text-[16px] font-semibold">{nomeDoMes(`${mes}-01`)} <span className="font-normal text-muted-foreground">{mes.slice(0, 4)}</span></p>
        <span className="flex text-marca-texto">
          <Button type="button" size="icon-lg" variant="ghost" className="rounded-full" aria-label="Mês anterior" aria-disabled={primeiroMes || undefined} onClick={() => { if (!primeiroMes) andar(-1); }}><ChevronLeft className="size-5" /></Button>
          <Button type="button" size="icon-lg" variant="ghost" className="rounded-full" aria-label="Próximo mês" onClick={() => andar(1)}><ChevronRight className="size-5" /></Button>
        </span>
      </div>
      <div aria-hidden="true" className="grid grid-cols-7 text-center text-[13px] text-muted-foreground">{SEMANA.map((d) => <span key={d} className="py-1">{d}</span>)}</div>
      <div ref={folhaRef} role="group" aria-label="Escolha o dia" onKeyDown={tecla} className="grid grid-cols-7 justify-items-center">
        {casas.map((d, i) => {
          if (!d) return <span key={`vazio-${i}`} />;
          const ligado = valor === d;
          const pode = vale(d) || ligado;
          const outra = !ligado && marcados[d];
          return (
            <button
              key={d}
              type="button"
              data-dia={d}
              disabled={!pode}
              tabIndex={d === noTab ? 0 : -1}
              aria-pressed={ligado}
              aria-label={`${porExtenso(d)}${marcados[d] ? `, ${marcados[d]}ª aula` : ''}`}
              onClick={() => onEscolher(d)}
              className={cn(
                'relative grid size-10 place-items-center rounded-full text-[16px] tabular-nums outline-none focus-visible:anel-foco pointer-coarse:size-11',
                !pode && !outra ? 'text-foreground/30' : ligado ? 'bg-primary font-semibold text-primary-foreground focus-visible:ring-offset-2 focus-visible:ring-offset-background' : cn(pode && 'hover:bg-foreground/[.08]', d === hoje && 'font-semibold text-marca-texto', outra && 'bg-tinta-forte font-semibold text-assunto-texto'),
              )}
            >
              {Number(d.slice(8))}
              {d.endsWith('-01') && d.slice(0, 7) !== mes && <span aria-hidden="true" className={cn('absolute -bottom-0.5 text-[13px] leading-3 font-medium', ligado ? 'hidden' : 'text-marca-texto')}>{nomeDoMes(d).slice(0, 3).toLowerCase()}</span>}
              {outra && <span aria-hidden="true" className="absolute bottom-1 size-1 rounded-full bg-current" />}
            </button>
          );
        })}
      </div>
    </div>
  );
}

const vagasTexto = (l) => {
  if (l.estado === 'cheio') return 'Lotado';
  if (l.horario.vagas === 1) return 'Livre';
  return `${l.livres} ${l.livres === 1 ? 'vaga' : 'vagas'}`;
};

// `linhas` são os horários cadastrados do dia (horariosDoDia), ou null quando o
// horário é livre; aí valem as `horas` e qualquer outra digitada.
export function Horarios({ dia, hora, onEscolher, linhas = null, horas = [], lendo = false, erro = false }) {
  if (!dia) return <div className="grid min-h-[150px] place-items-center rounded-[22px] border border-dashed px-6 text-center text-[14px] text-muted-foreground sm:h-full">Escolha o dia para ver os horários.</div>;
  if (linhas && erro) return <p role="alert" className="px-1 text-[14px] text-grave-texto">Não deu para ler os horários ocupados. Feche e abra de novo.</p>;
  if (linhas && lendo) return <p role="status" className="px-1 text-[14px] text-muted-foreground">Lendo os horários…</p>;
  const itens = linhas
    ? linhas.filter((l) => l.estado !== 'passou').map((l) => ({ id: l.horario.id, h: l.horario.inicio, texto: vagasTexto(l), leitura: textoDoHorario(l), cheio: l.estado === 'cheio' }))
    : horas.map((h) => ({ id: h, h }));
  const digitada = !linhas && hora && !horas.includes(hora) ? hora : '';
  return (
    <div className="flex min-w-0 flex-col gap-3.5">
      <p aria-live="polite" className="px-1 text-[15px] font-semibold first-letter:uppercase">{dataDe(dia).toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: '2-digit' })}</p>
      {!itens.length && <p className="px-1 text-[14px] text-muted-foreground">{linhas ? 'Nenhum horário livre neste dia. Escolha outro.' : 'Os horários mais usados de hoje já passaram.'}</p>}
      {PERIODOS.map(([nome, cabe]) => {
        const doPeriodo = itens.filter((x) => cabe(x.h));
        return doPeriodo.length > 0 && (
          <div key={nome}>
            <p className="px-1 pb-1.5 text-[13px] text-muted-foreground">{nome}</p>
            <div role="group" aria-label={nome} className="grid grid-cols-3 gap-2">
              {doPeriodo.map((x) => (
                <button
                  key={x.id}
                  type="button"
                  disabled={x.cheio}
                  aria-pressed={hora === x.h}
                  aria-label={x.leitura ? `${x.h}, ${x.leitura}` : undefined}
                  title={x.cheio ? x.leitura : undefined}
                  onClick={() => onEscolher(x.h)}
                  className={cn('flex min-h-12 flex-col items-center justify-center rounded-[16px] text-[16px] leading-5 tabular-nums outline-none focus-visible:anel-foco',
                    hora === x.h ? cn(ACESA, 'font-semibold') : x.cheio ? 'text-muted-foreground' : 'bg-muted hover:bg-secondary')}
                >
                  {x.h}
                  {x.texto && <span className={cn('text-[13px] leading-4 font-normal', hora !== x.h && 'text-muted-foreground')}>{x.texto}</span>}
                </button>
              ))}
            </div>
          </div>
        );
      })}
      {!linhas && (
        <label className={cn('flex min-h-12 items-center justify-between rounded-[16px] px-4 text-[15px] has-focus-visible:anel-foco', digitada ? cn(ACESA, 'font-semibold') : 'bg-muted')}>
          Outro horário
          <input type="time" value={digitada} onChange={(e) => { if (e.target.value) onEscolher(e.target.value); }} className="h-10 bg-transparent text-right text-[16px] tabular-nums outline-none dark:[color-scheme:dark]" />
        </label>
      )}
    </div>
  );
}

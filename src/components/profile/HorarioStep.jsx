import { useState } from 'react';
import { ArrowUpRight, Check, GraduationCap, Lock, MoveDiagonal, UserRound } from 'lucide-react';
import { cn } from '@/lib/utils';
import { SOLO_TRAINING, SOLO_TRAINING_LABEL } from '../../lib/professores.js';
import {
  diasComHorario, horariosDoDia, livresNoDia, nomesJuntos, textoDoHorario,
} from '../../lib/agenda/horariosExp.js';

// Os passos do Agendar quando a academia tem horários de aula experimental ou
// de visita (src/lib/agenda/horariosExp.js): "Dia e horário" mostra só os
// horários cadastrados, com o passado e o ocupado fechados, e "Professores"
// deixa marcar mais de um.

const mesmoDia = (a, b) => a && b && a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
const rotuloDoDia = (o) => {
  if (o.off === 0) return 'Hoje';
  if (o.off === 1) return 'Amanhã';
  const dia = o.date.toLocaleDateString('pt-BR', { weekday: 'short' }).replace('.', '');
  return `${dia} ${o.date.getDate()}`;
};
const BASE = 'bg-white border-slate-200 hover:border-slate-300 dark:bg-white/[0.02] dark:border-white/[0.07] dark:hover:border-white/15';
const escolhidoCls = (t) => cn(t.soft, t.darkSoft, 'border-transparent ring-2', t.ring, t.darkRing);

// `valor` é { horarioId, at }, ou { encaixe: true, at, aceitos } quando voltou
// do encaixe da Agenda diária. `registros` null enquanto a leitura não chegou.
// `onEncaixar` leva o lead à Agenda para encaixar fora da lista.
const p2 = (n) => String(n).padStart(2, '0');
const quandoDoEncaixe = (at) => `${at.toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: '2-digit' })}, ${p2(at.getHours())}:${p2(at.getMinutes())}`;

export function HorarioStep({ horarios, registros, erro = null, ignorarIds = [], tipo, modalities, units, valor, onEscolher, onEncaixar = null, tone: t, rodape, agora = new Date() }) {
  const dias = diasComHorario(horarios, agora);
  const linhasDe = (date) => horariosDoDia({ horarios, dia: date, registros: registros || [], agora, tipo, modalities, units, ignorarIds });
  const inicial = Math.max(0, valor?.at ? dias.findIndex((o) => mesmoDia(o.date, valor.at)) : registros ? dias.findIndex((o) => livresNoDia(linhasDe(o.date)) > 0) : 0);
  const [diaEscolhido, setDia] = useState(null);
  const dia = diaEscolhido ?? inicial;

  if (!dias.length) return <p className="text-[12.5px] text-muted-foreground">Nenhum horário nos próximos dias.</p>;
  if (registros === null) return <p className="text-[12.5px] text-muted-foreground" role="status">Lendo os horários…</p>;
  if (erro) return <p className="text-[12.5px] text-rose-600 dark:text-rose-400" role="alert">Não deu para ler os horários ocupados. Feche e abra o Agendar de novo.</p>;

  const atual = dias[Math.min(dia, dias.length - 1)];
  const linhas = linhasDe(atual.date);
  const encaixe = valor?.encaixe && valor.at instanceof Date ? valor : null;
  return (
    <div className="flex flex-col gap-3">
      {encaixe && (
        <div role="status" className={cn('flex items-center gap-2.5 rounded-xl px-3 py-2.5', escolhidoCls(t))}>
          <MoveDiagonal size={16} className={cn('shrink-0', t.text, t.darkText)} aria-hidden="true" />
          <div className="min-w-0 text-[13px] leading-snug">
            <div className={cn('font-semibold', t.text, t.darkText)}>{`Encaixe pela Agenda: ${quandoDoEncaixe(encaixe.at)}`}</div>
            <div className="text-[12px] text-slate-600 dark:text-slate-300">
              {encaixe.aceitos?.length ? 'Passa da vaga de um horário cheio, como você confirmou.' : 'Ocupa uma vaga de cada horário que cruza.'} Para trocar, escolha um horário abaixo.
            </div>
          </div>
        </div>
      )}
      <div role="group" aria-label="Dia" className="grid grid-cols-3 gap-2 sm:grid-cols-5">
        {dias.map((o, i) => {
          const livres = livresNoDia(linhasDe(o.date));
          const sel = o === atual;
          return (
            <button key={o.off} type="button" aria-pressed={sel} onClick={() => setDia(i)}
              className={cn('opt-in rounded-xl border px-2 py-2 text-center transition', sel ? escolhidoCls(t) : BASE)}>
              <div className={cn('text-[13.5px] font-semibold', sel ? cn(t.text, t.darkText) : 'text-slate-900 dark:text-white')}>{rotuloDoDia(o)}</div>
              <div className="mt-0.5 text-[11px] text-muted-foreground num">{livres === 0 ? 'Sem horário livre' : `${livres} ${livres === 1 ? 'livre' : 'livres'}`}</div>
            </button>
          );
        })}
      </div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {linhas.map((l, i) => {
          const fechado = l.estado !== 'livre';
          const sel = valor?.horarioId === l.horario.id && valor?.at?.getTime() === l.inicio.getTime();
          const texto = textoDoHorario(l);
          return (
            <button key={l.horario.id} type="button" style={{ animationDelay: `${i * 30}ms` }}
              aria-disabled={fechado || undefined} aria-pressed={sel}
              aria-label={`${l.horario.inicio}, ${texto}`}
              onClick={() => { if (!fechado) onEscolher({ horarioId: l.horario.id, at: l.inicio }); }}
              className={cn('opt-in relative rounded-xl border px-3 py-2.5 text-left transition',
                fechado ? 'cursor-not-allowed border-dashed border-slate-200 bg-slate-50 dark:border-white/[0.07] dark:bg-white/[0.015]'
                  : sel ? escolhidoCls(t) : BASE)}>
              <div className="flex items-center gap-1.5">
                <span className={cn('font-display text-[17px] font-bold num leading-none',
                  fechado ? 'text-slate-400 dark:text-slate-500' : sel ? cn(t.text, t.darkText) : 'text-slate-900 dark:text-white')}>{l.horario.inicio}</span>
                {l.estado === 'cheio' && <Lock size={12} className="text-slate-400 dark:text-slate-500" aria-hidden="true" />}
                {sel && <span className={cn('ml-auto grid size-5 place-items-center rounded-full text-white', t.strong)}><Check size={12} aria-hidden="true" /></span>}
              </div>
              <div className="mt-1.5 truncate text-[11.5px] leading-snug text-slate-500 dark:text-slate-400" aria-hidden="true">{texto}</div>
            </button>
          );
        })}
      </div>
      {rodape && <p className="text-[12px] text-muted-foreground">{rodape}</p>}
      {onEncaixar && (
        <p className="text-[12px] text-muted-foreground">
          Fora da lista?{' '}
          <button type="button" onClick={onEncaixar} className="inline-flex items-center gap-0.5 rounded font-semibold text-brand-700 underline-offset-2 outline-none hover:underline focus-visible:anel-foco dark:text-brand-300">
            Encaixar pela Agenda diária<ArrowUpRight size={12} aria-hidden="true" />
          </button>
        </p>
      )}
    </div>
  );
}

// `valor` é a lista de ids, ou [SOLO_TRAINING]. "Treina sozinho" não junta com professor.
export function ProfessoresStep({ lista, valor, onMudar, tone: t, modalidade }) {
  const sel = Array.isArray(valor) ? valor : [];
  const sozinho = sel.includes(SOLO_TRAINING);
  const alternar = (id) => {
    if (id === SOLO_TRAINING) { onMudar(sozinho ? [] : [SOLO_TRAINING]); return; }
    const sem = sel.filter((x) => x !== SOLO_TRAINING);
    onMudar(sem.includes(id) ? sem.filter((x) => x !== id) : [...sem, id]);
  };
  const nomes = sozinho ? [SOLO_TRAINING_LABEL] : sel.map((id) => lista.find((p) => p.id === id)?.nome).filter(Boolean);
  const cartao = ({ id, Icon, label, hint, i }) => {
    const on = sel.includes(id);
    return (
      <button key={id} type="button" role="checkbox" aria-checked={on} onClick={() => alternar(id)} style={{ animationDelay: `${i * 40}ms` }}
        className={cn('opt-in group relative rounded-xl border p-3 text-left transition', on ? escolhidoCls(t) : BASE)}>
        <div className="flex items-center gap-2.5">
          <span className={cn('grid size-9 shrink-0 place-items-center rounded-lg transition', on ? cn(t.strong, 'text-white') : 'bg-slate-100 text-slate-500 dark:bg-white/[0.06] dark:text-slate-400')}>
            <Icon size={16} aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <div className={cn('text-[13.5px] font-semibold leading-tight', on ? cn(t.text, t.darkText) : 'text-slate-900 dark:text-white')}>{label}</div>
            {hint && <div className="mt-0.5 truncate text-[11.5px] text-slate-500 dark:text-slate-400">{hint}</div>}
          </div>
          <span className={cn('ml-auto grid size-5 shrink-0 place-items-center rounded-md border', on ? cn('border-transparent text-white', t.strong) : 'border-slate-300 dark:border-white/20')}>
            {on && <Check size={12} aria-hidden="true" />}
          </span>
        </div>
      </button>
    );
  };
  return (
    <div className="flex flex-col gap-3">
      <div role="group" aria-label="Professores" className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {lista.map((p, i) => cartao({ id: p.id, Icon: GraduationCap, label: p.nome, i }))}
        {cartao({ id: SOLO_TRAINING, Icon: UserRound, label: SOLO_TRAINING_LABEL, hint: 'Sem professor responsável', i: lista.length })}
      </div>
      {lista.length === 0 && (
        <p className="text-[11.5px] text-slate-500 dark:text-slate-400">
          Nenhum professor cadastrado para <span className="font-semibold">{modalidade}</span>. Cadastre um em <span className="font-semibold">Configurações → Equipe</span>, ou marque "Treina sozinho".
        </p>
      )}
      <p className="border-t border-border pt-3 text-[12.5px] text-muted-foreground" role="status">
        {nomes.length === 0 ? 'Escolha um ou mais professores.'
          : nomes.length === 1 ? <>Fica com <span className="font-semibold text-foreground">{nomes[0]}</span>.</>
            : <>Fica com <span className="font-semibold text-foreground">{nomesJuntos(nomes)}</span>.</>}
      </p>
    </div>
  );
}

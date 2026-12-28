import { useState, useMemo } from 'react';
import { BookOpen, Building2, Calendar, Check, Clock, Dumbbell, GraduationCap, MessageCircle, Phone, UserRound } from 'lucide-react';
import { useGeneralConfig } from '../../contexts/GeneralConfigContext.jsx';
import { SOLO_TRAINING, SOLO_TRAINING_LABEL, professorsForModality, professorNameById } from '../../lib/professores.js';
import { FREEPASS_KINDS } from '../../lib/visitante.js';
import { Btn } from '../ui/Btn.jsx';
import { cn } from '@/lib/utils';
import { WizardFrame, WizardStepper, StageHead, WizardSummary, WizardProgress, WizardNote } from './WizardLayout.jsx';
import { AulasPlanner } from './AulasPlanner.jsx';
import { FreepassStep } from './FreepassStep.jsx';
import { WZ_TONES } from './wizardTones.js';
import { HorarioStep, ProfessoresStep } from './HorarioStep.jsx';
import { TIPOS_DE_HORARIO, horariosPara, nomesJuntos } from '../../lib/agenda/horariosExp.js';
import { aulasCountText, aulasForConfirm, aulasProblem, aulasRangeText, dayOptions as wzDayOptions, emptyAulaRows, resolveAulaRows } from '../../lib/aulasPlan.js';

// ScheduleWizard: o Agendar da ficha. Tipos Mensagem, Ligação, Visita e Aula,
// passos liberados em sequência, confirmar só quando completo. Desenho A2
// (WizardLayout): os passos numa linha numerada no topo, só o passo atual
// embaixo e, à direita, o resumo, o progresso, a anotação e os botões, com
// altura mínima fixa. Modalidades, unidades e quantidade de aulas vêm das
// Configurações (useGeneralConfig). `initialTypeId` abre já com o tipo
// escolhido.
//
// Freepass (módulo Stronix 2.0, `freepassOn`): a aula perde o passo "Quantas
// aulas" e, depois da modalidade, ganha o passo Freepass, que mostra a escolha
// que a ficha calcula (`freepassChoice(modalidade)`: usar o que corre, lançar um
// tipo, ou aula avulsa). O tipo por aulas troca professor e dia pelo "Marcar as
// aulas" (AulasPlanner). `freepassChoice` null (lead em Perda) tira o passo.
// `initialModalidade` abre a aula já na modalidade, e `freshFreepassId` (o
// "Agendar" do cartão do freepass) cria uma aula a mais sem remarcar a
// pendente, só nesse freepass: o tipo e a modalidade ficam travados, a aula
// avulsa some e o freepass vai com `fresh`.
//
// CONTRATO: onConfirm devolve { typeId, typeLabel, date, modalidade, professorId,
// soloTraining, quantidade, unidade, note, contactOwnerId, contactOwnerName,
// freepass } — consumido por handleWizardConfirm na LeadProfileView. `freepass`
// é null sem o módulo (e fora da aula) e, com ele, { kind: 'avulsa' | 'use' |
// 'launch', freepassId?, moving?, typeId?, aulas?, fresh? }; no lançamento por aulas,
// `aulas` são [{ date, professorId, soloTraining }] em ordem de data, e date,
// professorId e soloTraining são os da primeira.
//
// Horários de experimental e de visita (`horariosOn`, com o Stronix 2.0;
// src/lib/agenda/horariosExp.js): quando a modalidade (ou a unidade) tem
// horário cadastrado, a aula troca Professor e Dia e horário por "Dia e
// horário" (só os horários, ocupado e passado fechados) e "Professores" (um ou
// mais), e a visita troca o dia livre pelos horários da unidade. O onConfirm
// leva também `professorIds` (a lista, o primeiro igual ao professorId) e
// `horario` ({ id, diaSemana, inicio, duracaoMin, vagas, tipo }). Sem horário
// cadastrado, nada muda. `registrosDosHorarios` são os registros de
// stronix_aulas dos próximos dias (null carregando), e `ignorarIds` os que este
// agendamento move.
//
// O encaixe fora da lista (decisão do Johnny, 10/12/2026) é só pela Agenda
// diária: `onEncaixar({ tipo, modalidade, unidade })` leva o lead para lá, e
// `initialEncaixe` ({ at, aceitos, unidade }) é o que volta. O passo Dia e
// horário nasce no encaixe, e o onConfirm leva `encaixe` ({ tipo, aceitos }),
// com `horario` null. Com `horarioId` no `initialEncaixe` (o "Marcar pessoa"
// da gaveta do horário), o passo nasce nesse horário da lista, sem encaixe.


// followUpLabel = rótulo do tipo p/ follow-up (espelha o contrato).
const WZ_TYPES = [
  { id:'mensagem', label:'Mensagem',          followUpLabel:'Mensagem',          desc:'Follow-up por WhatsApp', Icon: MessageCircle, color:'emerald', flow:['datahora'] },
  { id:'ligacao',  label:'Ligação',           followUpLabel:'Ligação',           desc:'Retorno por telefone',   Icon: Phone,         color:'amber',   flow:['datahora'] },
  { id:'visita',   label:'Visita',            followUpLabel:'Visita',            desc:'Conhecer a unidade',     Icon: Building2,     color:'violet',  flow:['unidade','datahora'] },
  { id:'aula',     label:'Aula experimental', followUpLabel:'Aula Experimental', desc:'Treino de experiência',  Icon: BookOpen,      color:'teal',    flow:['modalidade','professor','quantidade','datahora'] },
];

// Mensagem e ligação são CONTATO: só elas têm dono de tarefa escolhível.
const isContactType = (typeId) => typeId === 'mensagem' || typeId === 'ligacao';

// Sentinela da etapa "Responsável": manter a tarefa com o dono do lead. Precisa
// ser um valor NÃO VAZIO, senão o wizard trata a etapa como não cumprida
// (firstIncomplete testa null e string vazia).
const WZ_OWNER_LEAD = '__lead__';
const SEM_HORARIOS = [];

const WZ_STEP_INFO = {
  modalidade: { title:'Modalidade',       hint:'Qual treino o lead vai experimentar?' },
  professor:  { title:'Professor',        hint:'Quem vai acompanhar a aula?' },
  quantidade: { title:'Quantas aulas',    hint:'O que foi combinado com o aluno.' },
  unidade:    { title:'Unidade',          hint:'Onde a visita vai acontecer?' },
  responsavel:{ title:'Responsável',      hint:'Quem vai fazer esse contato?' },
  datahora:   { title:'Dia e horário',    hint:'Quando vai ser?' },
  horario:    { title:'Dia e horário',    hint:'Escolha um horário livre. O ocupado fica fechado.' },
  professores:{ title:'Professores',      hint:'Quem vai acompanhar a aula? Pode marcar mais de um.' },
  freepass:   { title:'Freepass',         hint:'' },
  aulas:      { title:'Marcar as aulas',  hint:'' },
};

// O título do "Marcar as aulas" (o do passo Freepass mora no FreepassStep).
function aulasHead(values, firstName) {
  const nome = firstName || 'O lead';
  const n = values.freepass?.quantity || 1;
  return n === 1
    ? { title: `Marque a aula de ${nome}`, hint: 'Escolha o dia, o horário e o professor.' }
    : { title: `Marque as ${n} aulas de ${nome}`, hint: 'Cada aula tem dia, horário e professor. A seguinte já vem igual à anterior, uma semana depois.' };
}

const aulasRowsOf = (values) => values.aulas || emptyAulaRows(values.freepass?.quantity || 1);

const wzSameDay = (a, b) => a instanceof Date && b instanceof Date && a.toDateString() === b.toDateString();
// Aplica HH:MM ao dia de `cur` (ou hoje, se ainda não escolheu o dia).
function wzWithTime(cur, hhmm) {
  if (!hhmm) return cur || null;
  const [h, m] = hhmm.split(':').map(Number);
  const base = (cur instanceof Date && !isNaN(cur.getTime())) ? new Date(cur) : new Date();
  base.setHours(h || 0, m || 0, 0, 0);
  return base;
}
// Valor p/ <input type="datetime-local">: yyyy-MM-ddTHH:mm (hora local, sem TZ).
function wzLocalInput(d) {
  if (!(d instanceof Date) || isNaN(d.getTime())) return '';
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}
// Horário default sugerido por card de dia: Hoje à noite (18:00), demais às 09:00.
const wzDefaultSlot = (off) => (off === 0 ? '18:00' : '09:00');

function wzFmtDateTime(d) {
  if (!(d instanceof Date) || isNaN(d.getTime())) return '';
  const day = d.toLocaleDateString('pt-BR', { weekday:'short', day:'2-digit', month:'short' }).replace('.', '');
  const time = d.toLocaleTimeString('pt-BR', { hour:'2-digit', minute:'2-digit' });
  return `${day} · ${time}`;
}

// ---- option card ----
const WzOptionCard = ({ Icon, label, hint, selected, color = 'brand', badge, onClick, index = 0 }) => {
  const t = WZ_TONES[color] || WZ_TONES.brand;
  return (
    <button type="button" onClick={onClick} style={{ animationDelay: `${index*40}ms` }}
      className={cn('opt-in relative text-left rounded-xl border p-3 transition group',
        selected
          ? cn(t.soft, t.darkSoft, 'border-transparent ring-2', t.ring, t.darkRing)
          : 'bg-white border-slate-200 hover:border-slate-300 dark:bg-white/[0.02] dark:border-white/[0.07] dark:hover:border-white/15')}>
      {badge && <span className={cn('absolute top-2 right-2 text-[9.5px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded text-white', t.strong)}>{badge}</span>}
      <div className="flex items-center gap-2.5">
        {Icon && (
          <span className={cn('w-9 h-9 rounded-lg grid place-items-center shrink-0 transition',
            selected ? cn(t.strong, 'text-white') : 'bg-slate-100 text-slate-500 dark:bg-white/[0.06] dark:text-slate-400 group-hover:bg-slate-200 dark:group-hover:bg-white/[0.1]')}>
            <Icon size={16}/>
          </span>
        )}
        <div className="min-w-0">
          <div className={cn('text-[13.5px] font-semibold leading-tight', selected ? cn(t.text, t.darkText) : 'text-slate-900 dark:text-white')}>{label}</div>
          {hint && <div className="text-[11.5px] text-slate-500 dark:text-slate-400 mt-0.5 truncate">{hint}</div>}
        </div>
        {selected && <span className={cn('ml-auto w-5 h-5 rounded-full grid place-items-center text-white check-pop shrink-0', t.strong)}><Check size={12}/></span>}
      </div>
    </button>
  );
};

const WzPill = ({ label, hint, selected, color = 'brand', badge, onClick, index = 0 }) => {
  const t = WZ_TONES[color] || WZ_TONES.brand;
  return (
    <button type="button" onClick={onClick} style={{ animationDelay: `${index*40}ms` }}
      className={cn('opt-in relative rounded-xl border px-3 py-2.5 text-center transition',
        selected
          ? cn(t.soft, t.darkSoft, 'border-transparent ring-2', t.ring, t.darkRing)
          : 'bg-white border-slate-200 hover:border-slate-300 dark:bg-white/[0.02] dark:border-white/[0.07] dark:hover:border-white/15')}>
      {badge && <span className={cn('absolute -top-1.5 left-1/2 -translate-x-1/2 text-[9px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded text-white whitespace-nowrap', t.strong)}>{badge}</span>}
      <div className={cn('text-[14px] font-semibold', selected ? cn(t.text, t.darkText) : 'text-slate-900 dark:text-white')}>{label}</div>
      {hint && <div className="text-[10.5px] text-slate-500 dark:text-slate-400 mt-0.5 whitespace-nowrap">{hint}</div>}
    </button>
  );
};

const WzStepBody = ({ stepId, values, set, color, modalities, units, qtyOptions, professores, ownerOptions, leadOwnerName, firstName, horarios, horarioTipo, registrosDosHorarios, erroDosHorarios, ignorarIds, onEncaixar, hs = null }) => {
  // Dias da Meta Diária (ex.: [1,2,3,4,5] = seg–sex) filtram os cards rápidos de dia.
  const { metaWeekdays } = useGeneralConfig();
  // Horário por-card do passo "Dia e horário" (off → 'HH:MM'); fallback no default.
  const [slotTimes, setSlotTimes] = useState({});
  // Qual card está com a edição rápida de horário aberta (off do dia ou null).
  const [editTimeOff, setEditTimeOff] = useState(null);
  switch (stepId) {
    case 'modalidade':
      if (!(modalities || []).length) {
        return <p className="text-[12.5px] text-slate-500 dark:text-slate-400">Nenhuma modalidade cadastrada. Adicione em <span className="font-semibold">Configurações → Modalidades e unidades</span>.</p>;
      }
      return (
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
          {modalities.map((m, i) => (
            <WzOptionCard key={m.id} index={i} Icon={Dumbbell} label={m.name}
              color={color} selected={values.modalidade===m.name} onClick={()=>set('modalidade', m.name)}/>
          ))}
        </div>
      );
    case 'professor': {
      // Só os professores que atuam na modalidade escolhida (sem fallback de
      // "mostrar todos"): evita escalar professor de outra modalidade. "Treina
      // sozinho" aparece sempre.
      const list = professorsForModality(professores, modalities, values.modalidade);
      return (
        <div className="space-y-2">
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {list.map((p, i) => (
              <WzOptionCard key={p.id} index={i} Icon={GraduationCap} label={p.nome}
                color={color} selected={values.professor === p.id} onClick={() => set('professor', p.id)} />
            ))}
            <WzOptionCard index={list.length} Icon={GraduationCap} label={SOLO_TRAINING_LABEL}
              hint="Sem professor responsável" color={color}
              selected={values.professor === SOLO_TRAINING} onClick={() => set('professor', SOLO_TRAINING)} />
          </div>
          {list.length === 0 && (
            <p className="text-[11.5px] text-slate-500 dark:text-slate-400">
              Nenhum professor cadastrado para <span className="font-semibold">{values.modalidade}</span>. Cadastre um em <span className="font-semibold">Configurações → Equipe</span>, ou marque "Treina sozinho".
            </p>
          )}
        </div>
      );
    }
    case 'horario':
      return (
        <HorarioStep horarios={horarios} registros={registrosDosHorarios} erro={erroDosHorarios} ignorarIds={ignorarIds}
          tipo={horarioTipo} modalities={modalities} units={units} valor={values.horario}
          onEscolher={(v) => set('horario', v)} tone={WZ_TONES[color] || WZ_TONES.brand}
          onEncaixar={onEncaixar ? () => onEncaixar({ tipo: horarioTipo, modalidade: values.modalidade || null, unidade: values.unidade || null }) : null}
          rodape={horarioTipo === TIPOS_DE_HORARIO.VISITA ? `Só aparecem os horários de visita da unidade ${values.unidade}.` : `Só aparecem os horários de aula experimental de ${values.modalidade}.`} />
      );
    case 'professores':
      return (
        <ProfessoresStep lista={professorsForModality(professores, modalities, values.modalidade)} valor={values.professores}
          onMudar={(v) => set('professores', v.length ? v : null, { manter: true })} tone={WZ_TONES[color] || WZ_TONES.brand} modalidade={values.modalidade} />
      );
    case 'aulas':
      return (
        <AulasPlanner rows={aulasRowsOf(values)} onChange={(rows) => set('aulas', rows)} days={wzDayOptions(5, metaWeekdays)}
          professors={professorsForModality(professores, modalities, values.modalidade)} tone={WZ_TONES[color] || WZ_TONES.brand} firstName={firstName} hs={hs} />
      );
    case 'quantidade':
      return (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1">
          {qtyOptions.map((nq, i) => (
            <WzPill key={nq} index={i} label={`${nq} ${nq === 1 ? 'aula' : 'aulas'}`}
              color={color} selected={values.quantidade===nq} onClick={()=>set('quantidade', nq)}/>
          ))}
        </div>
      );
    case 'unidade':
      if (!(units || []).length) {
        return <p className="text-[12.5px] text-slate-500 dark:text-slate-400">Nenhuma unidade cadastrada. Adicione em <span className="font-semibold">Configurações → Modalidades e unidades</span>.</p>;
      }
      return (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          {units.map((u, i) => (
            <WzOptionCard key={u.id} index={i} Icon={Building2} label={u.name} hint={u.address}
              color={color} selected={values.unidade===u.name} onClick={()=>set('unidade', u.name)}/>
          ))}
        </div>
      );
    case 'responsavel':
      return (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <WzOptionCard index={0} Icon={UserRound}
            label={leadOwnerName ? `Responsável pelo lead (${leadOwnerName})` : 'Responsável pelo lead'}
            hint="Mantém a tarefa com quem já cuida do lead"
            color={color} selected={values.responsavel === WZ_OWNER_LEAD}
            onClick={() => set('responsavel', WZ_OWNER_LEAD)}/>
          {(ownerOptions || []).map((u, i) => (
            <WzOptionCard key={u.id} index={i + 1} Icon={UserRound} label={u.name}
              hint="A tarefa vai para a Meta Diária dessa pessoa"
              color={color} selected={values.responsavel === u.id}
              onClick={() => set('responsavel', u.id)}/>
          ))}
        </div>
      );
    case 'datahora': {
      const cur = values.datahora;
      const t = WZ_TONES[color] || WZ_TONES.brand;
      const days = wzDayOptions(5, metaWeekdays);
      // Horário por-card (off → 'HH:MM'); fallback no default do card.
      const slotFor = (off) => slotTimes[off] || wzDefaultSlot(off);
      const selectedISO = wzLocalInput(cur);
      return (
        <div className="space-y-3">
          {/* O título "Dia e horário" já vem do cabeçalho do passo (StageHead). */}
          <div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {days.map((o, i) => {
                const time = slotFor(o.off);
                const sel = wzSameDay(cur, o.date);
                const editing = editTimeOff === o.off;
                return (
                  <button type="button" key={o.off} style={{ animationDelay: `${i*40}ms` }}
                    onClick={()=>{ setEditTimeOff(null); set('datahora', wzWithTime(o.date, time)); }}
                    className={cn('opt-in relative rounded-xl border px-3 py-2.5 text-center transition',
                      sel
                        ? cn(t.soft, t.darkSoft, 'border-transparent ring-2', t.ring, t.darkRing)
                        : 'bg-white border-slate-200 hover:border-slate-300 dark:bg-white/[0.02] dark:border-white/[0.07] dark:hover:border-white/15')}>
                    <div className={cn('text-[14px] font-semibold', sel ? cn(t.text, t.darkText) : 'text-slate-900 dark:text-white')}>{o.label}</div>
                    <div className="mt-1 inline-flex items-center justify-center gap-1">
                      {editing ? (
                        <input type="time" value={time} autoFocus
                          onClick={(e)=> e.stopPropagation()}
                          onBlur={()=> setEditTimeOff(null)}
                          onKeyDown={(e)=>{ if (e.key === 'Enter' || e.key === 'Escape') { e.stopPropagation(); setEditTimeOff(null); } }}
                          onChange={(e)=>{
                            e.stopPropagation();
                            const v = e.target.value || wzDefaultSlot(o.off);
                            setSlotTimes(prev => ({ ...prev, [o.off]: v }));
                            set('datahora', wzWithTime(o.date, v));
                          }}
                          className={cn('w-[78px] rounded-md border px-1 py-0.5 text-[11.5px] font-semibold num text-center outline-none bg-white dark:bg-white/[0.06] border-slate-200 dark:border-white/15 focus:border-brand-400 dark:focus:border-brand-500/60')}/>
                      ) : (
                        <>
                          <span className={cn('text-[11.5px] font-semibold num', sel ? cn(t.text, t.darkText) : 'text-slate-500 dark:text-slate-400')}>{time}</span>
                          <span role="button" tabIndex={0}
                            title="Editar horário"
                            onClick={(e)=>{ e.stopPropagation(); setEditTimeOff(o.off); }}
                            onKeyDown={(e)=>{ if (e.key === 'Enter' || e.key === ' ') { e.stopPropagation(); e.preventDefault(); setEditTimeOff(o.off); } }}
                            className={cn('grid place-items-center rounded p-0.5 cursor-pointer transition text-slate-400 hover:text-brand-600 hover:bg-brand-50 dark:text-slate-500 dark:hover:text-brand-300 dark:hover:bg-brand-500/10', sel && cn(t.text, t.darkText))}>
                            <Clock size={12}/>
                          </span>
                        </>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
          <div>
            <div className="mb-2 text-[12.5px] text-muted-foreground">Ou escolha manualmente</div>
            <div className="relative">
              <Calendar size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"/>
              <input type="datetime-local" value={selectedISO}
                onChange={(e)=> set('datahora', e.target.value ? new Date(e.target.value) : null)}
                className="w-full h-11 rounded-lg bg-white dark:bg-white/[0.03] border border-slate-200 dark:border-white/[0.07] focus:border-brand-400 dark:focus:border-brand-500/60 focus:ring-4 focus:ring-brand-500/10 outline-none text-[13.5px] num pl-9 pr-3 transition"/>
            </div>
          </div>
        </div>
      );
    }
    default: return null;
  }
};

// "Carlos Lima e Bia Rocha", ou "Treina sozinho".
function nomesDosProfessores(ids, professores) {
  if (!Array.isArray(ids) || !ids.length) return '';
  if (ids.includes(SOLO_TRAINING)) return SOLO_TRAINING_LABEL;
  return nomesJuntos(ids.map((id) => professorNameById(professores, id) || 'Professor'));
}

function wzSummary(stepId, values, professores, ownerOptions, planned) {
  switch (stepId) {
    case 'modalidade': return values.modalidade || null;
    case 'freepass':   return values.freepass?.label || null;
    case 'aulas':      return planned ? aulasCountText(planned.length) : null;
    case 'professor':
      if (values.professor === SOLO_TRAINING) return SOLO_TRAINING_LABEL;
      return values.professor ? (professorNameById(professores, values.professor) || 'Professor selecionado') : null;
    case 'quantidade': return values.quantidade ? `${values.quantidade} ${values.quantidade === 1 ? 'aula' : 'aulas'}` : null;
    case 'professores': return nomesDosProfessores(values.professores, professores) || null;
    case 'horario':    return values.horario?.at ? `${values.horario.encaixe ? 'Encaixe ' : ''}${values.horario.at.toLocaleDateString('pt-BR', { day:'2-digit', month:'2-digit' })} · ${values.horario.at.toLocaleTimeString('pt-BR', { hour:'2-digit', minute:'2-digit' })}` : null;
    // Só o nome: o título "Unidade" já aparece em cima, na linha de passos.
    case 'unidade':    return values.unidade || null;
    case 'responsavel':
      if (!values.responsavel) return null;
      if (values.responsavel === WZ_OWNER_LEAD) return 'Responsável pelo lead';
      return (ownerOptions || []).find(u => u.id === values.responsavel)?.name || 'Outro consultor';
    // Curto, para caber na linha de passos com a hora à vista ("22/10 · 18:00").
    // O resumo da direita mostra o dia da semana (wzFmtDateTime).
    case 'datahora':   return values.datahora ? `${values.datahora.toLocaleDateString('pt-BR', { day:'2-digit', month:'2-digit' })} · ${values.datahora.toLocaleTimeString('pt-BR', { hour:'2-digit', minute:'2-digit' })}` : null;
    default: return null;
  }
}

const WzSummaryCard = ({ type, values, complete, professores, aulasStep, planned }) => {
  if (!type) return null;
  const t = WZ_TONES[type.color] || WZ_TONES.brand;
  const parts = [];
  if (values.modalidade) parts.push(values.modalidade);
  if (values.freepass) parts.push(values.freepass.kind === 'avulsa' ? 'Aula avulsa' : `Freepass ${values.freepass.label}`);
  if (values.professor === SOLO_TRAINING) parts.push(SOLO_TRAINING_LABEL);
  else if (values.professor) {
    const p = (professores || []).find((x) => x.id === values.professor);
    if (p) parts.push(p.nome);
  }
  if (values.professores?.length) parts.push(nomesDosProfessores(values.professores, professores));
  if (values.quantidade) parts.push(`${values.quantidade} ${values.quantidade === 1 ? 'aula' : 'aulas'}`);
  if (values.unidade) parts.push(`Unidade ${values.unidade}`);
  const quando = values.horario?.at || values.datahora || null;
  return (
    <WizardSummary tone={t} Icon={type.Icon} label="Resumo do agendamento" title={type.label} complete={complete}>
      {parts.length > 0 && <p className="mt-px text-[13px] text-slate-600 dark:text-slate-300">{parts.join(', ')}</p>}
      {aulasStep ? (
        planned ? (
          <span className={cn('mt-2 inline-flex items-center gap-1.5 text-[13px] font-semibold', t.text, t.darkText)}>
            <Calendar size={13} aria-hidden="true" /> {aulasRangeText(planned)}
          </span>
        ) : (
          <span className="mt-2 inline-flex items-center gap-1.5 text-[13px] text-muted-foreground">
            <Clock size={12} aria-hidden="true" /> Falta marcar as aulas
          </span>
        )
      ) : quando ? (
        <span className={cn('mt-2 inline-flex items-center gap-1.5 text-[13px] font-semibold', t.text, t.darkText)}>
          <Calendar size={13} aria-hidden="true" /> {wzFmtDateTime(quando)}
        </span>
      ) : (
        <span className="mt-2 inline-flex items-center gap-1.5 text-[13px] text-muted-foreground">
          <Clock size={12} aria-hidden="true" /> Falta definir dia e horário
        </span>
      )}
    </WizardSummary>
  );
};

function ScheduleWizard({ onConfirm, onCancel, submitting = false, usersList = [], leadOwnerName = null, leadOwnerId = null, initialTypeId = null, initialModalidade = null, freshFreepassId = null, freepassOn = false, freepassChoice = null, leadFirstName = '', horariosOn = false, registrosDosHorarios = null, erroDosHorarios = null, ignorarIds = [], initialEncaixe = null, onEncaixar = null }) {
  const { modalities, trialClassOptions, units, professores, horariosExperimental, horariosVisita } = useGeneralConfig();
  // O tipo pode vir escolhido (o Remarcar do A seguir abre já na visita ou na aula).
  const [typeId, setTypeId] = useState(WZ_TYPES.some((tp) => tp.id === initialTypeId) ? initialTypeId : null);
  // O encaixe que voltou da Agenda diária (encaixe.js) chega com o tipo, a
  // modalidade ou a unidade e o instante: o passo Dia e horário nasce nele.
  const [values, setValues] = useState(() => {
    const enc = initialEncaixe && initialEncaixe.at instanceof Date ? initialEncaixe : null;
    // Com `horarioId`, é o horário da lista escolhido na gaveta da Agenda.
    const horario = enc && (enc.horarioId ? { horarioId: enc.horarioId, at: enc.at } : { encaixe: true, at: enc.at, aceitos: enc.aceitos || [] });
    if (initialTypeId === 'visita' && enc && (units || []).some((u) => u.name === enc.unidade)) {
      return { unidade: enc.unidade, horario };
    }
    if (initialTypeId !== 'aula' || !(modalities || []).some((m) => m.name === initialModalidade)) return {};
    return enc ? { modalidade: initialModalidade, horario } : { modalidade: initialModalidade };
  });
  // O modo vale para o assistente montado: a ficha remonta a cada abertura (key).
  const [freshId] = useState(freshFreepassId);
  const fresh = Boolean(freshId);
  const [editing, setEditing] = useState(null);
  const [note, setNote] = useState('');
  // Só redesenha: o Confirmar que achou aula no passado mostra o aviso do passo.
  const [, setRecheck] = useState(0);

  const type = WZ_TYPES.find(t => t.id === typeId) || null;

  // Candidatos a receber a tarefa, SEM o dono do lead: ele já é a primeira opção
  // da etapa ("Responsável pelo lead"), e listar o nome dele duas vezes confunde.
  const ownerOptions = useMemo(
    () => (usersList || []).filter(u => u?.id && u.name && u.id !== leadOwnerId),
    [usersList, leadOwnerId]
  );

  // A etapa "Responsável" só entra no fluxo em mensagem/ligação E quando há
  // alguém para escolher além do dono do lead. Sem candidato, a etapa seria um
  // clique obrigatório com uma opção só.
  // Com o freepass, a aula não tem "Quantas aulas"; o tipo por aulas marca
  // todas as aulas de uma vez, no lugar de professor e dia.
  const launchAulas = values.freepass?.kind === 'launch' && values.freepass.typeKind === FREEPASS_KINDS.AULAS;
  // Os horários da modalidade (ou da unidade) escolhida. Antes da escolha, a
  // academia que tem algum horário já mostra os passos novos na linha.
  const horarioTipo = typeId === 'visita' ? TIPOS_DE_HORARIO.VISITA : TIPOS_DE_HORARIO.AULA;
  const todosOsHorarios = (horarioTipo === TIPOS_DE_HORARIO.VISITA ? horariosVisita : horariosExperimental) ?? SEM_HORARIOS;
  const horarios = useMemo(() => (
    horariosOn && (typeId === 'aula' || typeId === 'visita')
      ? horariosPara({ horarios: todosOsHorarios, tipo: horarioTipo, modalidade: values.modalidade, unidade: values.unidade, modalities, units })
      : []
  ), [horariosOn, typeId, todosOsHorarios, horarioTipo, values.modalidade, values.unidade, modalities, units]);
  const escolhaFeita = typeId === 'visita' ? values.unidade : values.modalidade;
  const usaHorarios = horariosOn && (escolhaFeita ? horarios.length > 0 : todosOsHorarios.length > 0);
  const flow = useMemo(() => {
    if (!type) return [];
    if (isContactType(type.id) && ownerOptions.length > 0) return ['responsavel', ...type.flow];
    if (type.id === 'visita' && usaHorarios) return ['unidade', 'horario'];
    if (type.id === 'aula' && freepassOn) {
      const fim = usaHorarios ? ['horario', 'professores'] : ['professor', 'datahora'];
      if (!freepassChoice) return ['modalidade', ...fim];
      return launchAulas ? ['modalidade', 'freepass', 'aulas'] : ['modalidade', 'freepass', ...fim];
    }
    // Sem o Stronix 2.0, o "Quantas aulas" fica: é o passe livre do lead
    // (trialClassesPlanned), de que o Visitante depende. Vem antes do horário,
    // para Professores seguir o último passo e aceitar mais de um professor.
    if (type.id === 'aula' && usaHorarios) return ['modalidade', 'quantidade', 'horario', 'professores'];
    return type.flow;
  }, [type, ownerOptions, freepassOn, freepassChoice, launchAulas, usaHorarios]);
  const color = type ? type.color : 'brand';
  const qtyOptions = (trialClassOptions && trialClassOptions.length ? trialClassOptions : [1]);
  const choice = flow.includes('freepass') && values.modalidade ? freepassChoice(values.modalidade, freshId) : null;
  const aulasStep = flow.includes('aulas');
  const resolvedAulas = aulasStep ? resolveAulaRows(aulasRowsOf(values)) : null;
  // O freepass por aulas com horários da modalidade: cada aula escolhe da lista
  // do dia (aulasPlan.js), e a ficha grava a vaga de cada uma.
  const hs = aulasStep && horarios.length ? { horarios, registros: registrosDosHorarios, erro: erroDosHorarios, ignorarIds, modalities, units } : null;
  const aulasIssue = aulasStep ? aulasProblem(resolvedAulas, new Date(), { hs }) : null;
  const planned = aulasStep && !aulasIssue ? aulasForConfirm(resolvedAulas, hs) : null;

  const firstIncomplete = flow.find((s) => (s === 'aulas' ? Boolean(aulasIssue) : values[s] == null || values[s] === '' || (Array.isArray(values[s]) && !values[s].length))) ?? null;

  // O passo aberto embaixo. O último (dia e horário, ou as aulas) nunca fecha:
  // com tudo preenchido ele continua aberto, para a pessoa ajustar.
  const active = !type ? 'tipo' : (editing || firstIncomplete || flow[flow.length - 1]);
  const complete = Boolean(type) && firstIncomplete === null;
  const head = active === 'aulas' ? aulasHead(values, leadFirstName) : WZ_STEP_INFO[active];

  // `manter`: a escolha de vários (Professores) não fecha o passo a cada clique.
  const setVal = (key, val, { manter = false } = {}) => {
    setValues(v => {
      const next = { ...v, [key]: val };
      const idx = flow.indexOf(key);
      if (idx !== -1 && editing && !manter) flow.slice(idx+1).forEach(s => { delete next[s]; });
      return next;
    });
    if (!manter) setEditing(null);
  };

  const pickType = (id) => { setTypeId(id); setValues({}); setEditing(null); };
  const resetAll = () => { setTypeId(null); setValues({}); setEditing(null); setNote(''); };

  const t = WZ_TONES[color] || WZ_TONES.brand;
  const steps = [
    { key: 'tipo', title: 'Tipo', value: type ? type.label : '', onEdit: fresh ? null : () => { setTypeId(null); setValues({}); setEditing(null); } },
    ...flow.map((k) => ({ key: k, title: WZ_STEP_INFO[k].title, value: wzSummary(k, values, professores, ownerOptions, planned) || '', onEdit: fresh && k === 'modalidade' ? null : () => setEditing(k) })),
  ].map((s) => ({ ...s, state: s.key === active ? 'active' : s.value ? 'done' : 'locked' }));
  const doneCount = steps.filter((s) => s.value).length;
  const totalCount = steps.length;

  const handleConfirm = async () => {
    if (!complete || !type) return;
    // O horário das aulas é conferido de novo no relógio de agora: a tela pode
    // ter ficado aberta até a aula passar. O redesenho mostra o aviso no passo.
    if (aulasStep && aulasProblem(resolvedAulas, new Date(), { hs })) { setRecheck((n) => n + 1); return; }
    // O horário pode ter passado com a tela aberta: volta ao passo, sem ele.
    const encaixe = flow.includes('horario') && values.horario?.encaixe ? values.horario : null;
    const horarioEscolhido = flow.includes('horario') && !encaixe ? horarios.find((h) => h.id === values.horario?.horarioId) : null;
    if (flow.includes('horario') && ((!horarioEscolhido && !encaixe) || values.horario.at.getTime() <= Date.now())) {
      setValues((v) => { const next = { ...v }; delete next.horario; return next; });
      setEditing('horario');
      return;
    }
    const profsDoHorario = flow.includes('professores') ? (values.professores || []) : null;
    const comProfessores = profsDoHorario ? profsDoHorario.filter((id) => id !== SOLO_TRAINING) : null;
    const escolhido = values.responsavel && values.responsavel !== WZ_OWNER_LEAD ? values.responsavel : null;
    const isAula = type.id === 'aula';
    // Sem o passo (lead em Perda), a aula do módulo é avulsa.
    const fp = isAula && freepassOn ? (values.freepass || { kind: 'avulsa' }) : null;
    const first = planned?.[0] || null;
    // A ficha devolve false quando recusa antes de gravar (freepass mudou, dados
    // carregando): o assistente fica como está, para a pessoa conferir.
    const ok = await onConfirm({
      typeId: type.id,
      typeLabel: type.followUpLabel,
      date: first ? first.date : (horarioEscolhido || encaixe) ? values.horario.at : values.datahora,
      modalidade: isAula ? (values.modalidade || null) : null,
      professorId: first ? first.professorId
        : comProfessores ? (comProfessores[0] || null)
          : (isAula && values.professor !== SOLO_TRAINING ? (values.professor || null) : null),
      soloTraining: first ? first.soloTraining : comProfessores ? profsDoHorario.includes(SOLO_TRAINING) : (isAula && values.professor === SOLO_TRAINING),
      professorIds: isAula && comProfessores ? comProfessores : null,
      horario: horarioEscolhido ? { ...horarioEscolhido, tipo: horarioTipo } : null,
      // O encaixe da Agenda: a ficha grava a vaga de cada horário que ele cruza.
      encaixe: encaixe ? { tipo: horarioTipo, aceitos: encaixe.aceitos || [] } : null,
      quantidade: isAula && !freepassOn ? (values.quantidade || null) : null,
      freepass: fp && {
        kind: fp.kind,
        ...(fp.kind === 'use' && { freepassId: fp.freepassId, moving: fp.moving }),
        ...(fp.kind === 'launch' && { typeId: fp.typeId }),
        ...(planned && { aulas: planned }),
        ...(fresh && { fresh: true }),
      },
      unidade: type.id === 'visita' ? (values.unidade || null) : null,
      note: note.trim(),
      // Só o contato tem dono de tarefa escolhido aqui. Na visita e na aula,
      // quem fica com a tarefa é decidido na ficha (appointmentTaskOwnerFor, em
      // lib/schedulePatch.js): quem agenda, quando é consultor e não é o dono.
      // A sentinela WZ_OWNER_LEAD vira null: null significa "o dono do lead".
      contactOwnerId: escolhido,
      contactOwnerName: escolhido ? (ownerOptions.find(u => u.id === escolhido)?.name || null) : null,
    });
    if (ok !== false) resetAll();
  };

  return (
    <WizardFrame
      stepper={<WizardStepper steps={steps} label="Passos do agendamento" tone={t} />}
      stage={active === 'tipo' ? (
        <>
          <StageHead key="tipo" title="O que você quer agendar?" hint="Escolha o tipo para liberar os próximos passos." />
          <div className="grid grid-cols-2 gap-2">
            {WZ_TYPES.map((tp, i) => (
              <WzOptionCard key={tp.id} index={i} Icon={tp.Icon} label={tp.label} hint={tp.desc} color={tp.color} selected={false} onClick={() => pickType(tp.id)}/>
            ))}
          </div>
        </>
      ) : active === 'freepass' ? (
        <FreepassStep key="freepass" choice={choice} values={values} set={setVal} tone={t} firstName={leadFirstName} allowAvulsa={!fresh} />
      ) : (
        <>
          <StageHead key={`head-${active}`} title={head.title} hint={head.hint} />
          <WzStepBody key={active} stepId={active} values={values} set={setVal} color={color}
            modalities={modalities} units={units} qtyOptions={qtyOptions} professores={professores}
            ownerOptions={ownerOptions} leadOwnerName={leadOwnerName} firstName={leadFirstName}
            horarios={horarios} horarioTipo={horarioTipo} registrosDosHorarios={registrosDosHorarios} erroDosHorarios={erroDosHorarios} ignorarIds={ignorarIds} onEncaixar={onEncaixar} hs={hs}/>
        </>
      )}
      aside={(
        <>
          {type ? <WzSummaryCard type={type} values={values} complete={complete} professores={professores} aulasStep={aulasStep} planned={planned}/> : (
            <div className="rounded-2xl border border-dashed border-border p-5 text-center">
              <div className="mx-auto mb-2 grid size-10 place-items-center rounded-full bg-slate-100 text-slate-400 dark:bg-white/[0.05]"><Calendar size={18} aria-hidden="true"/></div>
              <p className="text-[12.5px] text-muted-foreground">Escolha o tipo de agendamento para começar.</p>
            </div>
          )}
          {type && <WizardProgress done={doneCount} total={totalCount} tone={t} />}
          {type && (
            <WizardNote id="wz-note" label="Anotação (opcional)" placeholder="O que precisa ser tratado nesse contato?" value={note} onChange={setNote} />
          )}
          <div className="mt-auto flex flex-col gap-2">
            <Btn kind="brand" icon={<Check size={14}/>} disabled={!complete || submitting} onClick={handleConfirm}>{submitting ? 'Salvando...' : !complete ? 'Complete os passos' : planned ? `Agendar ${aulasCountText(planned.length)}` : 'Confirmar agendamento'}</Btn>
            <Btn kind="soft" onClick={()=>{ resetAll(); onCancel && onCancel(); }}>Cancelar</Btn>
          </div>
        </>
      )}
    />
  );
}

export { ScheduleWizard };

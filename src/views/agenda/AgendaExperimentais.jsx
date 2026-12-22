// A vista "Experimentais e visitas" da Agenda diária (horários de aula
// experimental e de visita, decisão do Johnny de 10/12/2026; mockup na seção 5
// da proposta https://claude.ai/artifact/CbEG7s3p5gnsjcsArTDTfP). O quadro da
// semana mostra os horários cadastrados com quem ocupa cada um, e os
// agendamentos fora da lista na faixa dos encaixes.
//
// O encaixe: o Agendar da ficha manda o lead para cá (state `encaixe` da
// navegação, com o id, o nome, o tipo e a modalidade ou a unidade). A bandeja
// "Para encaixar" deixa arrastar o lead para o dia e a hora, ou escolher pelo
// formulário (teclado e toque). Soltar abre a confirmação, com o aviso quando
// o encaixe cruza um horário cheio, e confirmar volta para a ficha com o
// Agendar aberto no encaixe: a gravação é a do Agendar (handleWizardConfirm).
//
// Mudar o horário (Johnny, 18/12/2026; proposta
// https://claude.ai/artifact/2orkZeXBbQzWRWJxvSj8fX): quem tem agenda.marcar
// arrasta o bloco de uma pessoa só para outro dia e hora da semana, de 15 em
// 15 minutos. No bloco com mais de uma pessoa, o "Mudar horário" da gaveta põe
// a pessoa na faixa "Mudar o horário", que arrasta ou escolhe pelo formulário
// (o único caminho no toque e no teclado). Soltar abre a confirmação, com o
// aviso do horário cheio (a regra do encaixe) e do professor que já tem outra
// aula na hora; a gravação é o moverNoHorario (moverHorarioWrites.js).
import { useId, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { AlertTriangle, ArrowRight, BookOpen, CalendarPlus, ChevronLeft, ChevronRight, GripVertical, HelpCircle, MapPin, UserRound, X } from 'lucide-react';
import { ACTIONS, can } from '../../lib/acesso.js';
import { MODULES, hasModule } from '../../lib/modules.js';
import { useToast } from '../../contexts/ToastContext.jsx';
import { MOVER_RECUSA, avisoDaMudanca, moverNoHorario } from '../../lib/agenda/moverHorarioWrites.js';
import { cn } from '../../lib/utils.js';
import { canAccess, hrefFor } from '../../lib/routes.js';
import { diasDaSemana, segundaDe } from '../../lib/agenda/semana.js';
import { estiloDaModalidade } from '../../lib/agenda/quadro.js';
import { DURACAO_DO_REGISTRO, horaDe, nomeCurto, TIPOS_DE_HORARIO } from '../../lib/agenda/horariosExp.js';
import {
  ENCAIXE_PASSO_MIN, FAIXA_ENCAIXE, diaPorExtenso, encaixeDoState, instanteDoEncaixe, planoDoEncaixe,
  professoresOcupados, quadroDosHorarios, semEncaixe, textoDoEncaixe,
} from '../../lib/agenda/encaixe.js';
import { somarDias } from '../../lib/faltosos/dias.js';
import { useGeneralConfig } from '../../contexts/GeneralConfigContext.jsx';
import { useRegistrosDosHorarios } from '../../hooks/useRegistrosDosHorarios.js';
import { Skeleton } from '../../components/ui/Skeleton.jsx';
import { AppLink } from '../../components/nav/AppLink.jsx';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../../components/ui/dialog.jsx';
import { SettingsBtn } from '../settings/settingsBits.jsx';
import { QuadroSemana } from './QuadroSemana.jsx';
import { HorarioGaveta } from './HorarioGaveta.jsx';
import { Passeio } from '../../components/tutorial/Passeio.jsx';
import { blocoDoTutorial, passosDaAgenda } from '../../lib/agendaTutorial.js';
import { useTutorialDaAgenda } from '../../hooks/useTutorialDaAgenda.js';

const CARD = 'rounded-2xl border border-border bg-card';
const PILL = 'h-8 rounded-full border px-3 text-[13px] font-semibold outline-none focus-visible:anel-foco';
const SETA = 'grid size-8 place-items-center rounded-[10px] border border-border bg-card text-foreground outline-none hover:bg-muted focus-visible:anel-foco disabled:cursor-not-allowed disabled:opacity-40';
const CAMPO = 'h-9 rounded-[10px] border border-border bg-background px-2.5 text-[13px] text-foreground outline-none focus-visible:anel-foco';
const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const NOMES_DIA = ['seg', 'ter', 'qua', 'qui', 'sex', 'sáb', 'dom'];
const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;
const ddmm = (dia) => `${dia.slice(8, 10)}/${dia.slice(5, 7)}`;
const dataLocal = (dia) => new Date(Number(dia.slice(0, 4)), Number(dia.slice(5, 7)) - 1, Number(dia.slice(8, 10)));

function semanaPorExtenso(segunda) {
  const fim = somarDias(segunda, 6);
  const d = (s) => Number(s.slice(8, 10));
  const m = (s) => MESES[Number(s.slice(5, 7)) - 1];
  return m(segunda) === m(fim) ? `${d(segunda)} a ${d(fim)} de ${m(fim)}` : `${d(segunda)} de ${m(segunda)} a ${d(fim)} de ${m(fim)}`;
}

// As duas vistas da Agenda. Trocar é navegar (screenParams `vista`).
export function VistaDaAgenda({ vista, onTrocar }) {
  return (
    <div role="group" aria-label="O que a agenda mostra" data-tutorial="agenda-vista" className="flex flex-wrap gap-1.5">
      {[{ id: null, nome: 'Aulas da grade' }, { id: 'exp', nome: 'Experimentais e visitas' }].map((v) => {
        const on = (vista || null) === v.id;
        return (
          <button key={v.nome} type="button" aria-pressed={on} onClick={() => onTrocar(v.id)}
            className={cn(PILL, on ? 'border-foreground bg-foreground text-background focus-visible:ring-offset-2 focus-visible:ring-offset-background' : 'border-border bg-card text-slate-700 hover:bg-muted dark:text-slate-300')}>
            {v.nome}
          </button>
        );
      })}
    </div>
  );
}

// O "Como usar" do cabeçalho da Agenda, que mostra o passeio de novo.
export function ComoUsar({ onClick }) {
  return (
    <button type="button" onClick={onClick} className="inline-flex h-7 items-center gap-1 rounded-full px-2 text-[12px] font-medium text-muted-foreground outline-none hover:bg-accent hover:text-foreground focus-visible:anel-foco">
      <HelpCircle size={13} aria-hidden="true" />Como usar
    </button>
  );
}

export function AgendaExperimentais({ appUser, db, modalities = [], units = [], agora, hoje, f, setF, listenersActive, soExp = false }) {
  const { horariosExperimental, horariosVisita } = useGeneralConfig();
  const location = useLocation();
  const navigate = useNavigate();
  const segunda = f.semana || segundaDe(hoje);
  const { registros, erro } = useRegistrosDosHorarios({ db, enabled: listenersActive, desde: segunda, dias: 7 });
  const encaixe = encaixeDoState(location.state);
  const toast = useToast();
  const [sobreSt, setSobre] = useState(null); // { dia, minuto } enquanto arrasta
  const [soltouSt, setSoltou] = useState(null); // { dia, minuto } da confirmação
  // Mudar o horário (proposta de 18/12/2026): o agendamento que está sendo
  // mudado. `arrastando` é o arrasto direto do bloco (sem a bandeja).
  const [movendoSt, setMovendo] = useState(null);
  const soltouRef = useRef(null);
  const faixaRef = useRef(null);
  const [gravando, setGravando] = useState(false);
  const gravandoRef = useRef(false);
  const formId = useId();
  const origem = useRef(null);
  const tituloRef = useRef(null);
  const [formDia, setFormDia] = useState('');
  const [formHora, setFormHora] = useState('');

  const dias = diasDaSemana(segunda).map((x) => x.dia);
  const dataDoReg = (r) => (r?.scheduledFor?.toDate ? r.scheduledFor.toDate() : r?.scheduledFor instanceof Date ? r.scheduledFor : null);
  const podeMover = Boolean(appUser?.authUid) && can(appUser, ACTIONS.AGENDA_MARCAR);
  // Muda quem está marcado e ainda não começou.
  const movivel = (r) => podeMover && r?.status === 'agendada' && (dataDoReg(r)?.getTime() ?? 0) > agora.getTime();
  const movendoDe = (r, deId, arrastando = false) => ({
    registro: r, deId, arrastando, nome: r.leadName || 'Lead',
    tipo: r.type === 'visita' ? TIPOS_DE_HORARIO.VISITA : TIPOS_DE_HORARIO.AULA,
    modalidade: r.type === 'visita' ? null : r.modality, unidade: r.type === 'visita' ? r.unit : null, de: dataDoReg(r),
  });
  const movendo = movendoSt;
  const sobre = sobreSt;
  const soltou = soltouSt;
  // O que está sendo posto no quadro: o encaixe que veio da ficha ou o agendamento que muda.
  const alvo = encaixe || (movendo ? { tipo: movendo.tipo, modalidade: movendo.modalidade, unidade: movendo.unidade, ignorarIds: [movendo.registro.id] } : null);
  const datas = dias.map(dataLocal);
  const quadro = quadroDosHorarios({
    horariosExperimental, horariosVisita, datas, registros: registros || [], modalities, units, agora,
  });

  const planoEm = (dia, minuto) => (alvo ? planoDoEncaixe({
    horarios: alvo.tipo === TIPOS_DE_HORARIO.VISITA ? horariosVisita : horariosExperimental,
    tipo: alvo.tipo, at: instanteDoEncaixe(datas[dia - 1], minuto),
    modalidade: alvo.modalidade, unidade: alvo.unidade, registros: registros || [], agora,
    modalities, units, ignorarIds: alvo.ignorarIds,
  }) : null);
  const planoSobre = sobre ? planoEm(sobre.dia, sobre.minuto) : null;
  const planoSoltou = soltou ? planoEm(soltou.dia, soltou.minuto) : null;
  const textoSobre = planoSobre ? textoDoEncaixe(planoSobre, agora) : null;

  // O passeio (agendaTutorial.js) não abre no meio de um encaixe nem com a
  // gaveta de um horário aberta.
  const comQuadro = Boolean(registros) && !erro && !quadro.semHorario;
  const tutorial = useTutorialDaAgenda({ db, appUser, pronta: comQuadro && !encaixe && !movendo && !f.bloco, tituloRef });
  const passos = passosDaAgenda({
    vista: 'exp', trocaVista: !soExp,
  });

  const naSemanaDeHoje = segunda === segundaDe(hoje);
  const linhaAgora = naSemanaDeHoje ? { diaSemana: dias.indexOf(hoje) + 1, minutos: agora.getHours() * 60 + agora.getMinutes() } : null;
  const podeIr = (s) => s >= somarDias(hoje, -366) && s <= somarDias(hoje, 366);
  const irPara = (s) => setF({ semana: s, bloco: null });

  const desistir = () => {
    // A entrada de agora (caminho e query) com o state sem o encaixe.
    navigate(location, { replace: true, state: semEncaixe(location.state) });
  };
  const confirmar = () => {
    if (!encaixe || !planoSoltou || planoSoltou.passou) return;
    const destino = hrefFor(appUser?.tenantId, 'ficha', { leadId: encaixe.leadId });
    if (!destino) return;
    navigate(destino, {
      state: {
        encaixe: {
          tipo: encaixe.tipo, modalidade: encaixe.modalidade, unidade: encaixe.unidade,
          at: planoSoltou.at.toISOString(), aceitos: planoSoltou.cheios.map((c) => c.horario.id),
        },
      },
    });
  };

  const pararDeMover = () => { setMovendo(null); setSobre(null); setSoltou(null); soltouRef.current = null; };
  // Grava pelo moverNoHorario (moverHorarioWrites.js): relê o lead e o
  // registro, confere as vagas do horário novo e grava num lote. O horário
  // cheio que a pessoa viu na janela vai como aceito ("Mudar assim mesmo").
  const confirmarMudanca = async () => {
    if (!movendo || !planoSoltou || planoSoltou.passou || gravandoRef.current) return;
    if (movendo.de && planoSoltou.at.getTime() === movendo.de.getTime()) return;
    // O relógio da tela anda por minuto e para na pausa: confere no clique.
    if (planoSoltou.at.getTime() <= Date.now()) { toast.warning('Esse horário já passou. Escolha outro.'); return; }
    gravandoRef.current = true;
    setGravando(true);
    try {
      await moverNoHorario({
        db, appUser, registro: movendo.registro, at: planoSoltou.at,
        aceitos: planoSoltou.cheios.map((c) => c.horario.id),
        freepassOn: hasModule(appUser?.tenantModules, MODULES.FALTOSOS),
        config: { horariosExperimental, horariosVisita, modalities, units },
      });
      toast.success(`Horário de ${nomeCurto(movendo.nome).split(' ')[0]} mudado para ${diaPorExtenso(planoSoltou.at, agora).toLowerCase()}, ${horaDe(planoSoltou.at)}.`);
      pararDeMover();
    } catch (e) {
      if (!Object.values(MOVER_RECUSA).includes(e?.code) && e?.code !== 'permission-denied') console.error(e);
      toast.error(avisoDaMudanca(e));
    } finally {
      gravandoRef.current = false;
      setGravando(false);
    }
  };

  const titulo = (
    <header className={cn(CARD, 'flex flex-col gap-3 p-5')}>
      <div>
        <div className="flex items-center gap-2">
          <h1 ref={tituloRef} tabIndex={-1} className="outline-none font-display text-[22px] font-bold tracking-tight text-foreground">Agenda</h1>
          {comQuadro && !f.bloco && <ComoUsar onClick={tutorial.abrir} />}
        </div>
        <p className="mt-0.5 text-[13.5px] text-muted-foreground">
          <b className="font-semibold text-foreground">{semanaPorExtenso(segunda)}</b>
          {registros && !quadro.semHorario && `. ${plural(quadro.totais.agendamentos, 'experimental ou visita', 'experimentais e visitas')} nesta semana, com ${plural(quadro.totais.ocupados, 'horário ocupado', 'horários ocupados')}.`}
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <span className="inline-flex items-center gap-1">
          <button type="button" aria-label="Semana anterior" className={SETA} disabled={!podeIr(somarDias(segunda, -7))} onClick={() => irPara(somarDias(segunda, -7))}>
            <ChevronLeft size={16} aria-hidden="true" />
          </button>
          <b className="num px-2 font-display text-[14px] font-semibold">{`${ddmm(segunda)} a ${ddmm(somarDias(segunda, 6))}`}</b>
          <button type="button" aria-label="Próxima semana" className={SETA} disabled={!podeIr(somarDias(segunda, 7))} onClick={() => irPara(somarDias(segunda, 7))}>
            <ChevronRight size={16} aria-hidden="true" />
          </button>
        </span>
        {!naSemanaDeHoje && (
          <button type="button" onClick={() => irPara(segundaDe(hoje))} className={cn(PILL, 'border-border bg-card text-slate-700 hover:bg-muted dark:text-slate-300')}>Hoje</button>
        )}
        {!soExp && <VistaDaAgenda vista="exp" onTrocar={(v) => setF({ vista: v, bloco: null })} />}
      </div>
    </header>
  );

  if (quadro.semHorario) {
    return (
      <div className="flex flex-col gap-4">
        {titulo}
        <div className={cn(CARD, 'flex flex-col items-start gap-3 p-6')}>
          <CalendarPlus className="size-6 text-muted-foreground" aria-hidden="true" />
          <p className="text-[14px] text-foreground">Nenhum horário de aula experimental ou de visita. Cadastre na Grade de horários.</p>
          {canAccess('gradeHorarios', appUser) && (
            <AppLink to={hrefFor(appUser?.tenantId, 'gradeHorarios')} className="rounded font-semibold text-brand-700 underline-offset-2 outline-none hover:underline focus-visible:anel-foco dark:text-brand-300">
              Abrir a Grade de horários
            </AppLink>
          )}
        </div>
      </div>
    );
  }
  if (erro) {
    return (
      <div className="flex flex-col gap-4">
        {titulo}
        <div className={cn(CARD, 'p-6 text-[14px] font-semibold text-foreground')}>Não deu para carregar os agendamentos da semana. Recarregue a página.</div>
      </div>
    );
  }
  if (registros === null) {
    return (
      <div className="flex flex-col gap-4" aria-busy="true">
        {titulo}
        <Skeleton className="h-[520px] w-full" rounded="rounded-2xl" />
      </div>
    );
  }

  // Os horários que o encaixe arrastado cruza ganham o contorno.
  const realce = new Map((planoSobre?.cruzados || []).map((c) => [c.horario.id, c.cheio ? 'aviso' : 'ok']));
  const infoDaAula = (g, x) => {
    const i = quadro.info.get(x.id);
    if (!i) return null;
    return realce.has(x.id) && x.id !== movendo?.deId ? { ...i, realce: realce.get(x.id) } : i;
  };
  const aberto = f.bloco ? quadro.info.get(f.bloco) ?? null : null;
  const fecharBloco = () => {
    // Sem effect: o fechar navega e devolve o foco ao bloco de onde veio.
    const el = origem.current;
    setF({ bloco: null });
    setTimeout(() => { if (el?.isConnected) el.focus(); }, 0);
  };
  const nomeDoLead = encaixe?.nome ? nomeCurto(encaixe.nome) : movendo ? nomeCurto(movendo.nome) : 'Lead';
  const oQue = encaixe?.tipo === TIPOS_DE_HORARIO.VISITA ? `Visita · ${encaixe.unidade}` : `Aula experimental · ${encaixe?.modalidade}`;
  const diasFuturos = dias.map((d, i) => ({ dia: d, i })).filter(({ dia }) => dia >= hoje);
  const verPeloForm = (e) => {
    e.preventDefault();
    const i = dias.indexOf(formDia);
    const m = /^(\d{2}):(\d{2})$/.exec(formHora);
    if (i < 0 || !m) return;
    const minuto = Number(m[1]) * 60 + Number(m[2]);
    // Mudar o horário anda de 15 em 15 minutos, como o arrasto.
    setSoltou({ dia: i + 1, minuto: movendo ? Math.round(minuto / ENCAIXE_PASSO_MIN) * ENCAIXE_PASSO_MIN : minuto });
  };
  const oQueMove = movendo ? (movendo.tipo === TIPOS_DE_HORARIO.VISITA ? `Visita · ${movendo.unidade}` : `Aula experimental · ${movendo.modalidade}`) : '';
  const toque = typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches;
  const deTexto = movendo?.de ? `${diaPorExtenso(movendo.de, agora)}, ${horaDe(movendo.de)}` : '';

  return (
    <div className="flex flex-col gap-4">
      {titulo}

      {encaixe && (
        <section aria-label="Para encaixar" className={cn(CARD, 'flex flex-col gap-3 border-violet-300 bg-violet-50/60 p-3.5 dark:border-violet-500/40 dark:bg-violet-500/10')}>
          <div className="flex flex-wrap items-center gap-3">
            <div
              draggable
              onDragStart={(e) => { e.dataTransfer.setData('text/plain', encaixe.leadId); e.dataTransfer.effectAllowed = 'move'; }}
              onDragEnd={() => setSobre(null)}
              className="flex cursor-grab items-center gap-2.5 rounded-xl border border-violet-300 bg-card px-3 py-2 shadow-card active:cursor-grabbing dark:border-violet-500/40"
            >
              <GripVertical size={14} className="text-muted-foreground" aria-hidden="true" />
              <span className="grid size-8 place-items-center rounded-lg bg-violet-500 text-white">
                {encaixe.tipo === TIPOS_DE_HORARIO.VISITA ? <MapPin size={15} aria-hidden="true" /> : <BookOpen size={15} aria-hidden="true" />}
              </span>
              <div>
                <div className="text-[13.5px] font-semibold text-foreground">{encaixe.nome || 'Lead'}</div>
                <div className="text-[11.5px] text-muted-foreground">{`${oQue} · 1 hora`}</div>
              </div>
            </div>
            <p className="min-w-[220px] flex-1 text-[13px] text-muted-foreground" aria-live="polite">
              {textoSobre
                ? <><b className="font-semibold text-foreground">{textoSobre.quando}</b> {textoSobre.aviso || textoSobre.ocupa}</>
                : 'Arraste para o dia e a hora do encaixe. Fora dos horários, o encaixe ocupa uma vaga de cada horário que ele cruza.'}
            </p>
            <button type="button" onClick={desistir} aria-label="Desistir do encaixe" className="grid size-8 place-items-center rounded-lg text-muted-foreground outline-none hover:bg-muted focus-visible:anel-foco">
              <X size={15} aria-hidden="true" />
            </button>
          </div>
          <form onSubmit={verPeloForm} className="flex flex-wrap items-end gap-2 border-t border-violet-200 pt-3 dark:border-violet-500/30">
            <span className="text-[12.5px] text-muted-foreground">Ou escolha sem arrastar:</span>
            <label className="flex flex-col gap-1 text-[12px] font-semibold text-foreground" htmlFor={`${formId}-dia`}>
              Dia
              <select id={`${formId}-dia`} value={formDia} onChange={(e) => setFormDia(e.target.value)} className={CAMPO}>
                <option value="">Escolha</option>
                {diasFuturos.map(({ dia, i }) => <option key={dia} value={dia}>{`${NOMES_DIA[i]} ${ddmm(dia)}`}</option>)}
              </select>
            </label>
            <label className="flex flex-col gap-1 text-[12px] font-semibold text-foreground" htmlFor={`${formId}-hora`}>
              Hora
              <input id={`${formId}-hora`} type="time" step={ENCAIXE_PASSO_MIN * 60} value={formHora} onChange={(e) => setFormHora(e.target.value)} className={cn(CAMPO, 'num')} />
            </label>
            <SettingsBtn type="submit" aria-disabled={!formDia || !formHora || undefined}>Ver o encaixe</SettingsBtn>
          </form>
        </section>
      )}

      {movendo && !movendo.arrastando && !encaixe && (
        <section ref={faixaRef} tabIndex={-1} aria-label="Mudar o horário" className={cn(CARD, 'flex flex-col gap-3 outline-none focus-visible:anel-foco border-brand-300 bg-brand-50/60 p-3.5 dark:border-brand-500/40 dark:bg-brand-500/10')}>
          <div className="flex flex-wrap items-center gap-3">
            <div
              draggable
              onDragStart={(e) => { e.dataTransfer.setData('text/plain', movendo.registro.id); e.dataTransfer.effectAllowed = 'move'; }}
              onDragEnd={() => setSobre(null)}
              className="flex cursor-grab items-center gap-2.5 rounded-xl border border-brand-300 bg-card px-3 py-2 shadow-card active:cursor-grabbing dark:border-brand-500/40"
            >
              {!toque && <GripVertical size={14} className="text-muted-foreground" aria-hidden="true" />}
              <span className="grid size-8 place-items-center rounded-lg bg-brand-600 text-white">
                {movendo.tipo === TIPOS_DE_HORARIO.VISITA ? <MapPin size={15} aria-hidden="true" /> : <BookOpen size={15} aria-hidden="true" />}
              </span>
              <div>
                <div className="text-[13.5px] font-semibold text-foreground">{movendo.nome}</div>
                <div className="num text-[11.5px] text-muted-foreground">{`${oQueMove} · ${deTexto}`}</div>
              </div>
            </div>
            <p className="min-w-[220px] flex-1 text-[13px] text-muted-foreground" aria-live="polite">
              {textoSobre
                ? <><b className="font-semibold text-foreground">{textoSobre.quando}</b> {textoSobre.aviso || textoSobre.ocupa}</>
                : toque ? 'Escolha o novo dia e a hora. O horário anda de 15 em 15 minutos.' : 'Arraste para o novo dia e hora. O horário anda de 15 em 15 minutos.'}
            </p>
            <button type="button" onClick={pararDeMover} aria-label="Desistir de mudar o horário" className="grid size-8 place-items-center rounded-lg text-muted-foreground outline-none hover:bg-muted focus-visible:anel-foco">
              <X size={15} aria-hidden="true" />
            </button>
          </div>
          <form onSubmit={verPeloForm} className="flex flex-wrap items-end gap-2 border-t border-brand-200 pt-3 dark:border-brand-500/30">
            {!toque && <span className="text-[12.5px] text-muted-foreground">Ou escolha sem arrastar:</span>}
            <label className="flex flex-col gap-1 text-[12px] font-semibold text-foreground" htmlFor={`${formId}-mdia`}>
              Dia
              <select id={`${formId}-mdia`} value={formDia} onChange={(e) => setFormDia(e.target.value)} className={CAMPO}>
                <option value="">Escolha</option>
                {diasFuturos.map(({ dia, i }) => <option key={dia} value={dia}>{`${NOMES_DIA[i]} ${ddmm(dia)}`}</option>)}
              </select>
            </label>
            <label className="flex flex-col gap-1 text-[12px] font-semibold text-foreground" htmlFor={`${formId}-mhora`}>
              Hora
              <input id={`${formId}-mhora`} type="time" step={ENCAIXE_PASSO_MIN * 60} value={formHora} onChange={(e) => setFormHora(e.target.value)} className={cn(CAMPO, 'num')} />
            </label>
            <SettingsBtn type="submit" aria-disabled={!formDia || !formHora || undefined}>Ver a mudança</SettingsBtn>
          </form>
        </section>
      )}

      <section aria-label="Experimentais e visitas da semana" data-tutorial="agenda-quadro" className={cn(CARD, 'p-4')}>
        <QuadroSemana
          grades={quadro.grades}
          modalities={quadro.faixas}
          datas={dias}
          infoDaAula={infoDaAula}
          agora={linhaAgora}
          chaveSel={f.bloco}
          onAula={(g, x) => {
            if (f.bloco !== x.id) origem.current = document.activeElement;
            // Sem o módulo a vista vem sem `vista=exp` no endereço, e o `bloco`
            // só vale com ela (screenParams): o clique grava as duas.
            setF({ ...(soExp ? { vista: 'exp' } : {}), bloco: f.bloco === x.id ? null : x.id });
          }}
          legenda={false}
          tutorial={blocoDoTutorial}
          arrastar={!encaixe ? {
            pode: (info) => info.ocupantes.length === 1 && movivel(info.ocupantes[0]),
            origemId: movendo?.deId ?? null,
            onInicio: (info, x) => { setSoltou(null); soltouRef.current = null; setMovendo(movendoDe(info.ocupantes[0], x.id, true)); },
            onFim: () => { setSobre(null); if (!soltouRef.current) setMovendo(null); },
          } : null}
          soltar={alvo ? {
            duracaoMin: DURACAO_DO_REGISTRO,
            onSobre: (dia, minuto) => { if (sobre?.dia !== dia || sobre?.minuto !== minuto) setSobre({ dia, minuto }); },
            onSoltar: (dia, minuto) => { setSobre(null); soltouRef.current = { dia, minuto }; setSoltou({ dia, minuto }); },
            onSair: () => setSobre(null),
          } : null}
          fantasma={sobre ? { diaSemana: sobre.dia, minuto: sobre.minuto, duracaoMin: DURACAO_DO_REGISTRO, texto: nomeDoLead.split(' ')[0], aviso: Boolean(planoSobre?.cheios.length), mover: Boolean(movendo) } : null}
        />
        <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2 px-1 text-[12.5px] text-muted-foreground">
          {quadro.faixas.map((m) => (
            <span key={m.id} className="inline-flex items-center gap-1.5" style={estiloDaModalidade(m.id, quadro.faixas)}>
              <span className="size-3 rounded-[4px] bg-[var(--m)]" aria-hidden="true" />
              {m.id === FAIXA_ENCAIXE ? 'Fora dos horários' : m.name === 'Visita' ? 'Visita' : `Experimental de ${m.name}`}
            </span>
          ))}
          <span>O bloco cheio mostra quem está marcado. "1/2" é um de dois lugares.</span>
        </div>
      </section>

      {tutorial.passo != null && passos[tutorial.passo] && (
        <Passeio passos={passos} i={tutorial.passo} onIr={tutorial.setPasso} onFechar={tutorial.fechar} />
      )}

      {aberto && (
        <HorarioGaveta
          key={f.bloco} aberto={aberto} appUser={appUser} db={db} agora={agora} listenersActive={listenersActive} onClose={fecharBloco}
          podeMover={movivel}
          onMover={(r) => {
            setF({ bloco: null });
            setFormDia(''); setFormHora('');
            setMovendo(movendoDe(r, aberto.ocupantes.length === 1 ? f.bloco : null, false));
            // A gaveta fecha: o foco vai para a faixa, que tem o formulário.
            setTimeout(() => faixaRef.current?.focus(), 0);
          }}
        />
      )}

      <Dialog open={Boolean(soltou && encaixe)} onOpenChange={(v) => { if (!v) setSoltou(null); }}>
        {soltou && encaixe && planoSoltou && (() => {
          const t = textoDoEncaixe(planoSoltou, agora);
          const cheio = planoSoltou.cheios.length > 0;
          return (
            <DialogContent className="gap-5 rounded-2xl sm:max-w-lg">
              <DialogHeader>
                <DialogTitle className="text-[16px]">{`Encaixar ${encaixe.nome || 'o lead'}`}</DialogTitle>
                <DialogDescription className="text-[12.5px]">
                  {`${encaixe.tipo === TIPOS_DE_HORARIO.VISITA ? `Visita na unidade ${encaixe.unidade}` : `Aula experimental de ${encaixe.modalidade}`}, ${t.quando}`}
                </DialogDescription>
              </DialogHeader>
              {planoSoltou.passou ? (
                <p role="alert" className="text-[13px] text-rose-700 dark:text-rose-300">Esse horário já passou. Escolha outro.</p>
              ) : cheio ? (
                <div role="alert" className="flex gap-2.5 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-3 text-[13px] leading-snug text-amber-900 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-100">
                  <AlertTriangle size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
                  <span>{t.aviso}</span>
                </div>
              ) : (
                <p className="text-[13px] text-foreground">{t.ocupa}</p>
              )}
              <p className="text-[12.5px] text-muted-foreground">
                {encaixe.tipo === TIPOS_DE_HORARIO.VISITA
                  ? 'A ficha abre com o Agendar pronto para confirmar.'
                  : 'A ficha abre com o Agendar pronto: falta escolher quem dá a aula e confirmar.'}
              </p>
              <DialogFooter className="items-center pt-1">
                <SettingsBtn kind="soft" size={36} type="button" onClick={() => setSoltou(null)}>Cancelar</SettingsBtn>
                <SettingsBtn kind="primary" size={36} type="button" aria-disabled={planoSoltou.passou || undefined} onClick={confirmar}>
                  {cheio ? 'Encaixar assim mesmo' : 'Encaixar'}
                </SettingsBtn>
              </DialogFooter>
            </DialogContent>
          );
        })()}
      </Dialog>

      <Dialog open={Boolean(soltou && movendo && !encaixe)} onOpenChange={(v) => { if (!v) { setSoltou(null); soltouRef.current = null; if (movendo?.arrastando) setMovendo(null); } }}>
        {soltou && movendo && planoSoltou && (() => {
          const t = textoDoEncaixe(planoSoltou, agora);
          const cheio = planoSoltou.cheios.length > 0;
          const profs = professoresOcupados({ registro: movendo.registro, at: planoSoltou.at, registros: registros || [] });
          const igual = movendo.de && planoSoltou.at.getTime() === movendo.de.getTime();
          const paraTexto = `${diaPorExtenso(planoSoltou.at, agora)}, ${horaDe(planoSoltou.at)}`;
          return (
            <DialogContent className="gap-5 rounded-2xl sm:max-w-lg">
              <DialogHeader>
                <DialogTitle className="text-[16px]">{`Mudar o horário de ${movendo.nome}`}</DialogTitle>
                <DialogDescription className="text-[12.5px]">
                  {movendo.tipo === TIPOS_DE_HORARIO.VISITA ? `Visita na unidade ${movendo.unidade}` : `Aula experimental de ${movendo.modalidade}`}
                </DialogDescription>
              </DialogHeader>
              <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 rounded-xl border border-border bg-muted/40 px-3.5 py-3">
                <div>
                  <small className="block text-[11.5px] font-semibold text-muted-foreground">Era</small>
                  <span className="num text-[14px] font-semibold text-muted-foreground line-through decoration-1">{deTexto}</span>
                </div>
                <ArrowRight size={16} className="text-muted-foreground" aria-hidden="true" />
                <div>
                  <small className="block text-[11.5px] font-semibold text-brand-700 dark:text-brand-300">Fica</small>
                  <span className="num font-display text-[15px] font-bold text-foreground">{paraTexto}</span>
                </div>
              </div>
              {planoSoltou.passou ? (
                <p role="alert" className="text-[13px] text-rose-700 dark:text-rose-300">Esse horário já passou. Escolha outro.</p>
              ) : igual ? (
                <p className="text-[13px] text-foreground">É o mesmo horário de antes.</p>
              ) : (
                <div className="flex flex-col gap-2.5">
                  {cheio ? (
                    <div role="alert" className="flex gap-2.5 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-3 text-[13px] leading-snug text-amber-900 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-100">
                      <AlertTriangle size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
                      <span>{t.aviso}</span>
                    </div>
                  ) : (
                    <p className="text-[13px] text-foreground">{t.ocupa}</p>
                  )}
                  {profs.length > 0 && (
                    <div className="flex gap-2.5 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-3 text-[13px] leading-snug text-amber-900 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-100">
                      <UserRound size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
                      <span>{profs.map((x) => `${x.nome} já tem a aula experimental de ${x.com} às ${x.hora}.`).join(' ')} Dá para mudar assim mesmo.</span>
                    </div>
                  )}
                </div>
              )}
              <p className="text-[12.5px] text-muted-foreground">
                {`${movendo.tipo === TIPOS_DE_HORARIO.VISITA ? 'A unidade continua a mesma' : 'Os professores continuam os mesmos'}, e a ficha de ${nomeCurto(movendo.nome).split(' ')[0]} ganha uma anotação com a mudança.`}
              </p>
              <DialogFooter className="items-center pt-1">
                <SettingsBtn kind="soft" size={36} type="button" onClick={() => { setSoltou(null); soltouRef.current = null; if (movendo.arrastando) setMovendo(null); }}>Cancelar</SettingsBtn>
                <SettingsBtn kind="primary" size={36} type="button" aria-disabled={planoSoltou.passou || igual || gravando || undefined} onClick={confirmarMudanca}>
                  {gravando ? 'Mudando…' : cheio || profs.length ? 'Mudar assim mesmo' : 'Mudar o horário'}
                </SettingsBtn>
              </DialogFooter>
            </DialogContent>
          );
        })()}
      </Dialog>
    </div>
  );
}


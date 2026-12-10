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
import { useId, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { AlertTriangle, BookOpen, CalendarPlus, ChevronLeft, ChevronRight, GripVertical, MapPin, X } from 'lucide-react';
import { cn } from '../../lib/utils.js';
import { canAccess, hrefFor } from '../../lib/routes.js';
import { diasDaSemana, segundaDe } from '../../lib/agenda/semana.js';
import { estiloDaModalidade } from '../../lib/agenda/quadro.js';
import { DURACAO_DO_REGISTRO, horaDe, nomeCurto, TIPOS_DE_HORARIO } from '../../lib/agenda/horariosExp.js';
import {
  ENCAIXE_PASSO_MIN, FAIXA_ENCAIXE, diaPorExtenso, encaixeDoState, instanteDoEncaixe, planoDoEncaixe,
  quadroDosHorarios, semEncaixe, textoDoEncaixe,
} from '../../lib/agenda/encaixe.js';
import { somarDias } from '../../lib/faltosos/dias.js';
import { useGeneralConfig } from '../../contexts/GeneralConfigContext.jsx';
import { useRegistrosDosHorarios } from '../../hooks/useRegistrosDosHorarios.js';
import { Skeleton } from '../../components/ui/Skeleton.jsx';
import { AppLink, LeadLink } from '../../components/nav/AppLink.jsx';
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '../../components/ui/sheet.jsx';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../../components/ui/dialog.jsx';
import { SettingsBtn } from '../settings/settingsBits.jsx';
import { QuadroSemana } from './QuadroSemana.jsx';

const CARD = 'rounded-2xl border border-border bg-card';
const PILL = 'h-8 rounded-full border px-3 text-[13px] font-semibold outline-none focus-visible:anel-foco';
const SETA = 'grid size-8 place-items-center rounded-[10px] border border-border bg-card text-foreground outline-none hover:bg-muted focus-visible:anel-foco disabled:cursor-not-allowed disabled:opacity-40';
const CAMPO = 'h-9 rounded-[10px] border border-border bg-background px-2.5 text-[13px] text-foreground outline-none focus-visible:anel-foco';
const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const NOMES_DIA = ['seg', 'ter', 'qua', 'qui', 'sex', 'sáb', 'dom'];
const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;
const ddmm = (dia) => `${dia.slice(8, 10)}/${dia.slice(5, 7)}`;
const dataLocal = (dia) => new Date(Number(dia.slice(0, 4)), Number(dia.slice(5, 7)) - 1, Number(dia.slice(8, 10)));
const STATUS = { agendada: 'Marcado', attended: 'Compareceu', no_show: 'Não veio' };

function semanaPorExtenso(segunda) {
  const fim = somarDias(segunda, 6);
  const d = (s) => Number(s.slice(8, 10));
  const m = (s) => MESES[Number(s.slice(5, 7)) - 1];
  return m(segunda) === m(fim) ? `${d(segunda)} a ${d(fim)} de ${m(fim)}` : `${d(segunda)} de ${m(segunda)} a ${d(fim)} de ${m(fim)}`;
}

// As duas vistas da Agenda. Trocar é navegar (screenParams `vista`).
export function VistaDaAgenda({ vista, onTrocar }) {
  return (
    <div role="group" aria-label="O que a agenda mostra" className="flex flex-wrap gap-1.5">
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

export function AgendaExperimentais({ appUser, db, modalities = [], units = [], agora, hoje, f, setF, listenersActive }) {
  const { horariosExperimental, horariosVisita } = useGeneralConfig();
  const location = useLocation();
  const navigate = useNavigate();
  const segunda = f.semana || segundaDe(hoje);
  const { registros, erro } = useRegistrosDosHorarios({ db, enabled: listenersActive, desde: segunda, dias: 7 });
  const encaixe = encaixeDoState(location.state);
  const [sobre, setSobre] = useState(null); // { dia, minuto } enquanto arrasta
  const [soltou, setSoltou] = useState(null); // { dia, minuto } da confirmação
  const formId = useId();
  const origem = useRef(null);
  const tituloRef = useRef(null);
  const [formDia, setFormDia] = useState('');
  const [formHora, setFormHora] = useState('');

  const dias = diasDaSemana(segunda).map((x) => x.dia);
  const datas = dias.map(dataLocal);
  const quadro = quadroDosHorarios({
    horariosExperimental, horariosVisita, datas, registros: registros || [], modalities, units, agora,
  });

  const planoEm = (dia, minuto) => (encaixe ? planoDoEncaixe({
    horarios: encaixe.tipo === TIPOS_DE_HORARIO.VISITA ? horariosVisita : horariosExperimental,
    tipo: encaixe.tipo, at: instanteDoEncaixe(datas[dia - 1], minuto),
    modalidade: encaixe.modalidade, unidade: encaixe.unidade, registros: registros || [], agora,
    modalities, units, ignorarIds: encaixe.ignorarIds,
  }) : null);
  const planoSobre = sobre ? planoEm(sobre.dia, sobre.minuto) : null;
  const planoSoltou = soltou ? planoEm(soltou.dia, soltou.minuto) : null;
  const textoSobre = planoSobre ? textoDoEncaixe(planoSobre, agora) : null;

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

  const titulo = (
    <header className={cn(CARD, 'flex flex-col gap-3 p-5')}>
      <div>
        <h1 tabIndex={-1} className="outline-none font-display text-[22px] font-bold tracking-tight text-foreground">Agenda</h1>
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
        <VistaDaAgenda vista="exp" onTrocar={(v) => setF({ vista: v, bloco: null })} />
      </div>
    </header>
  );

  if (quadro.semHorario) {
    return (
      <div className="flex flex-col gap-4">
        {titulo}
        <div className={cn(CARD, 'flex flex-col items-start gap-3 p-6')}>
          <CalendarPlus className="size-6 text-muted-foreground" aria-hidden="true" />
          <p className="text-[14px] text-foreground">Nenhum horário de aula experimental ou de visita. Cadastre em Configurações, Modalidades e unidades.</p>
          {canAccess('settings', appUser) && (
            <AppLink to={hrefFor(appUser?.tenantId, 'settings', { sub: 'modalidades' })} className="rounded font-semibold text-brand-700 underline-offset-2 outline-none hover:underline focus-visible:anel-foco dark:text-brand-300">
              Abrir Modalidades e unidades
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
    return realce.has(x.id) ? { ...i, realce: realce.get(x.id) } : i;
  };
  const aberto = f.bloco ? quadro.info.get(f.bloco) ?? null : null;
  const fecharBloco = () => {
    // Sem effect: o fechar navega e devolve o foco ao bloco de onde veio.
    const el = origem.current;
    setF({ bloco: null });
    setTimeout(() => { if (el?.isConnected) el.focus(); }, 0);
  };
  const nomeDoLead = encaixe?.nome ? nomeCurto(encaixe.nome) : 'Lead';
  const oQue = encaixe?.tipo === TIPOS_DE_HORARIO.VISITA ? `Visita · ${encaixe.unidade}` : `Aula experimental · ${encaixe?.modalidade}`;
  const diasFuturos = dias.map((d, i) => ({ dia: d, i })).filter(({ dia }) => dia >= hoje);
  const verPeloForm = (e) => {
    e.preventDefault();
    const i = dias.indexOf(formDia);
    const m = /^(\d{2}):(\d{2})$/.exec(formHora);
    if (i < 0 || !m) return;
    setSoltou({ dia: i + 1, minuto: Number(m[1]) * 60 + Number(m[2]) });
  };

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

      <section aria-label="Experimentais e visitas da semana" className={cn(CARD, 'p-4')}>
        <QuadroSemana
          grades={quadro.grades}
          modalities={quadro.faixas}
          datas={dias}
          infoDaAula={infoDaAula}
          agora={linhaAgora}
          chaveSel={f.bloco}
          onAula={(g, x) => {
            if (f.bloco !== x.id) origem.current = document.activeElement;
            setF({ bloco: f.bloco === x.id ? null : x.id });
          }}
          legenda={false}
          soltar={encaixe ? {
            duracaoMin: DURACAO_DO_REGISTRO,
            onSobre: (dia, minuto) => { if (sobre?.dia !== dia || sobre?.minuto !== minuto) setSobre({ dia, minuto }); },
            onSoltar: (dia, minuto) => { setSobre(null); setSoltou({ dia, minuto }); },
            onSair: () => setSobre(null),
          } : null}
          fantasma={sobre ? { diaSemana: sobre.dia, minuto: sobre.minuto, duracaoMin: DURACAO_DO_REGISTRO, texto: nomeDoLead.split(' ')[0], aviso: Boolean(planoSobre?.cheios.length) } : null}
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

      {aberto && (
        // A gaveta ao lado, como a das aulas (AulaGaveta): sem fundo escuro e
        // sem prender o foco, para o quadro continuar clicável (Johnny, 10/12/2026).
        <Sheet open modal={false} onOpenChange={(o) => { if (!o) fecharBloco(); }}>
          <SheetContent
            key={f.bloco}
            side="right"
            showCloseButton={false}
            onInteractOutside={(e) => e.preventDefault()}
            onOpenAutoFocus={(e) => { e.preventDefault(); tituloRef.current?.focus(); }}
            className="z-[130] w-full gap-0 border-border bg-white p-0 sm:max-w-[520px] dark:bg-ink-900"
          >
            <header className="flex items-start justify-between gap-3 border-b border-border px-6 pb-3.5 pt-5">
              <div>
                <SheetTitle ref={tituloRef} tabIndex={-1} className="font-display text-[20px] font-bold leading-tight text-foreground outline-none">
                  {aberto.titulo}
                </SheetTitle>
                <SheetDescription className="mt-1 text-[13px] text-muted-foreground">
                  {`${diaPorExtenso(aberto.inicio, agora)}, ${horaDe(aberto.inicio)}`}
                  {!aberto.encaixe && ` · ${aberto.ocupantes.length} de ${plural(aberto.vagas, 'vaga', 'vagas')}`}
                </SheetDescription>
              </div>
              <button type="button" onClick={fecharBloco} aria-label="Fechar" className="grid size-8 place-items-center rounded-[9px] text-muted-foreground outline-none hover:bg-muted focus-visible:anel-foco">
                <X size={18} aria-hidden="true" />
              </button>
            </header>
            <div className="flex-1 overflow-y-auto overscroll-y-contain px-6 py-4">
              {aberto.ocupantes.length === 0 ? (
                <p className="text-[13px] text-muted-foreground">Ninguém marcado.</p>
              ) : (
                <ul className="flex flex-col divide-y divide-border">
                  {aberto.ocupantes.map((r) => {
                    const at = r.scheduledFor?.toDate ? r.scheduledFor.toDate() : r.scheduledFor;
                    const profs = Array.isArray(r.professorNames) && r.professorNames.length ? r.professorNames.filter(Boolean) : [r.professorName].filter(Boolean);
                    const fora = aberto.horario && at instanceof Date && at.getTime() !== aberto.inicio.getTime();
                    return (
                      <li key={r.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2.5 text-[13px]">
                        {r.leadId
                          ? <LeadLink leadId={r.leadId} className="rounded font-semibold text-foreground outline-none hover:underline focus-visible:anel-foco">{r.leadName || 'Lead'}</LeadLink>
                          : <span className="font-semibold text-foreground">{r.leadName || 'Lead'}</span>}
                        {at instanceof Date && <span className="num text-muted-foreground">{fora ? `Encaixe às ${horaDe(at)}` : horaDe(at)}</span>}
                        {profs.length > 0 && <span className="text-muted-foreground">{profs.join(', ')}</span>}
                        {r.soloTraining && !profs.length && <span className="text-muted-foreground">Treina sozinho</span>}
                        <span className="ml-auto text-[12px] font-semibold text-muted-foreground">{STATUS[r.status] || ''}</span>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </SheetContent>
        </Sheet>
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
    </div>
  );
}


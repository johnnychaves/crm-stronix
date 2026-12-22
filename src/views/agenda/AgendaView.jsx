// A tela Agenda (proposta A, "a semana"; mockup em
// docs/superpowers/specs/mockups/2026-12-03-agenda-da-semana.html): o quadro da
// semana com as aulas de todas as grades e quantos estão marcados em cada uma.
// A semana, os filtros e a aula aberta moram no endereço (screenParams `agenda`).
// Com a aula aberta, o quadro encolhe ao lado da gaveta, como na Grade de horários.
import { useMemo, useRef, useState } from 'react';
import { CalendarPlus, ChevronLeft, ChevronRight, MoreHorizontal } from 'lucide-react';
import { cn } from '../../lib/utils.js';
import { ACTIONS, can } from '../../lib/acesso.js';
import { MODULES, hasModule } from '../../lib/modules.js';
import { DIAS_DA_SEMANA } from '../../lib/agenda/grades.js';
import { aulaFutura, aulasDaSemana, diasDaSemana, instanteDaAula, segundaDe } from '../../lib/agenda/semana.js';
import { cancelarAulasDaAcademia } from '../../lib/agenda/agendaWrites.js';
import { erroConhecido, fraseDoErro } from '../../lib/agenda/errosDaAgenda.js';
import { useToast } from '../../contexts/ToastContext.jsx';
import { Popover, PopoverContent, PopoverTrigger } from '../../components/ui/popover.jsx';
import { estiloDaModalidade, inicioEmMinutos } from '../../lib/agenda/quadro.js';
import { foraDaAgenda } from '../../lib/agenda/aluno.js';
import { hojeEmBrasilia, somarDias } from '../../lib/faltosos/dias.js';
import { horaDeBrasilia } from '../../../api/_horarioDeBrasilia.js';
import { professorNameById } from '../../lib/professores.js';
import { canAccess, hrefFor } from '../../lib/routes.js';
import { useGrades } from '../../hooks/useGrades.js';
import { useFixos } from '../../hooks/useFixos.js';
import { useAulasDaSemana } from '../../hooks/useAulasDaSemana.js';
import { useFrozenWhileIdle, useMinuteClock } from '../../hooks/useMinuteClock.js';
import { useScreenParams } from '../../hooks/useScreenParams.js';
import { useGeneralConfig } from '../../contexts/GeneralConfigContext.jsx';
import { Skeleton } from '../../components/ui/Skeleton.jsx';
import { AppLink } from '../../components/nav/AppLink.jsx';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../../components/ui/select.jsx';
import { SettingsBtn } from '../settings/settingsBits.jsx';
import { QuadroSemana } from './QuadroSemana.jsx';
import { conferenciaDaAula } from '../../lib/agenda/presenca.js';
import { AulaGaveta } from './AulaGaveta.jsx';
import { AgendaExperimentais, ComoUsar, VistaDaAgenda } from './AgendaExperimentais.jsx';
import { Passeio } from '../../components/tutorial/Passeio.jsx';
import { blocoDoTutorial, passosDaAgenda } from '../../lib/agendaTutorial.js';
import { useTutorialDaAgenda } from '../../hooks/useTutorialDaAgenda.js';

const CARD = 'rounded-2xl border border-border bg-card';
const PILL = 'h-8 rounded-full border px-3 text-[13px] font-semibold outline-none focus-visible:anel-foco';
const SETA = 'grid size-8 place-items-center rounded-[10px] border border-border bg-card text-foreground outline-none hover:bg-muted focus-visible:anel-foco disabled:cursor-not-allowed disabled:opacity-40';
const TODOS = '__todos__';
const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;
const ddmm = (dia) => `${dia.slice(8, 10)}/${dia.slice(5, 7)}`;

// "7 a 13 de dezembro", ou "29 de dezembro a 4 de janeiro" quando a semana vira o mês.
function semanaPorExtenso(segunda) {
  const fim = somarDias(segunda, 6);
  const d = (s) => Number(s.slice(8, 10));
  const m = (s) => MESES[Number(s.slice(5, 7)) - 1];
  return m(segunda) === m(fim) ? `${d(segunda)} a ${d(fim)} de ${m(fim)}` : `${d(segunda)} de ${m(segunda)} a ${d(fim)} de ${m(fim)}`;
}

const MARCADO_OCUPA = (r) => r?.status === 'marcada' && !r.fora;

// O "…" do cabeçalho do dia: confirma e cancela as aulas abertas e futuras do
// dia, com o motivo. Quem tem horário fixo e está fora (trancado, sem contrato)
// só é liberado; o marcado ganha o crédito da academia (cancelarAulasDaAcademia).
function CancelarDia({ db, appUser, grades, aulas, dia, diaSemana }) {
  const toast = useToast();
  const [aberto, setAberto] = useState(false);
  const [motivo, setMotivo] = useState('');
  const [msg, setMsg] = useState(null);
  const [gravando, setGravando] = useState(false);
  const nomeDia = DIAS_DA_SEMANA.find((d) => d.id === diaSemana)?.nome.toLowerCase();
  const quando = `${nomeDia}, ${ddmm(dia)}`;
  const alunos = aulas.reduce((s, a) => s + a.reservas.filter(MARCADO_OCUPA).length, 0);
  const naFila = aulas.reduce((s, a) => s + a.fila.length, 0);
  const variasModalidades = new Set(aulas.map((a) => a.modalidadeId)).size > 1;
  const quais = aulas.length === 1 ? `a aula de ${quando}` : `as ${aulas.length} aulas de ${quando}${variasModalidades ? ', de todas as modalidades' : ''}`;
  const trocar = (v) => { setAberto(v); if (!v) { setMotivo(''); setMsg(null); } };

  async function confirmar() {
    if (gravando) return;
    if (!motivo.trim()) { setMsg({ texto: 'Escreva o motivo.', erro: true }); return; }
    setGravando(true);
    setMsg(null);
    try {
      const foraPorAula = Object.fromEntries(aulas.map((a) => [a.chave, Object.fromEntries(a.reservas.filter((r) => r?.status === 'marcada' && r.fora).map((r) => [r.leadId, r.fora]))]));
      const res = await cancelarAulasDaAcademia({ db, appUser, aulas, grades, motivo, agora: new Date(), foraPorAula });
      trocar(false);
      toast.success(`${plural(res?.aulas ?? aulas.length, 'aula cancelada', 'aulas canceladas')} em ${quando}.`);
    } catch (err) {
      if (!erroConhecido(err)) console.error(err);
      setMsg({ texto: fraseDoErro(err), erro: true });
    } finally {
      setGravando(false);
    }
  }

  return (
    <Popover open={aberto} onOpenChange={trocar}>
      <PopoverTrigger asChild>
        <button type="button" aria-label={`Ações de ${quando}`} data-tutorial="agenda-dia" className="grid size-6 place-items-center rounded-md text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:anel-foco">
          <MoreHorizontal size={16} aria-hidden="true" />
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" collisionPadding={16} className="w-[320px] max-w-[calc(100vw-32px)]">
        <div role="group" aria-label={`Cancelar as aulas de ${quando}`}>
          <b className="block text-[14px] font-semibold text-foreground">{`Cancelar as aulas de ${quando}`}</b>
          <p className="mt-1 text-[12.5px] text-muted-foreground">
            {`Cancela ${quais}. `}
            {alunos > 0
              ? `${alunos === 1 ? '1 aluno ganha' : `${alunos} alunos ganham`} crédito da academia, que não conta nas reposições do período.`
              : 'Ninguém está marcado.'}
            {naFila > 0 && ' Quem estava na fila sai dela.'}
          </p>
          <label htmlFor={`agenda-motivo-dia-${dia}`} className="mb-1.5 mt-3 block text-[12.5px] font-semibold text-foreground">Motivo</label>
          <input
            id={`agenda-motivo-dia-${dia}`}
            type="text"
            autoFocus
            maxLength={200}
            value={motivo}
            placeholder="Por exemplo: feriado"
            onChange={(e) => { setMotivo(e.target.value); setMsg(null); }}
            className="h-10 w-full rounded-[10px] border border-border bg-background px-3 text-[13.5px] text-foreground outline-none focus-visible:anel-foco"
          />
          <p role="status" className={cn('mt-2 min-h-[1.2em] text-[12.5px]', msg?.erro ? 'text-rose-700 dark:text-rose-300' : 'text-muted-foreground')}>{msg?.texto ?? ''}</p>
          <span className="mt-2 flex justify-end gap-2">
            <SettingsBtn onClick={() => trocar(false)}>Manter as aulas</SettingsBtn>
            <SettingsBtn kind="soft" aria-disabled={gravando || undefined} onClick={confirmar} className="text-rose-700 dark:text-rose-300">
              {gravando ? 'Cancelando…' : `Cancelar ${plural(aulas.length, 'aula', 'aulas')}`}
            </SettingsBtn>
          </span>
        </div>
      </PopoverContent>
    </Popover>
  );
}

// A falha na leitura remonta a tela pela chave, e os hooks assinam de novo.
export function AgendaView(props) {
  const [tentativa, setTentativa] = useState(0);
  return <Tela key={tentativa} {...props} onTentar={() => setTentativa((n) => n + 1)} />;
}

function Tela({ db, appUser, modalities = [], units = [], professores = [], contratos = [], planos = [], contratosProntos = false, listenersActive, onTentar }) {
  // Com a pausa por inatividade, o relógio para no instante da pausa (como a Meta).
  const agora = useFrozenWhileIdle(useMinuteClock(), listenersActive);
  const hoje = hojeEmBrasilia(agora);
  // Sem o Stronix 2.0, a Agenda só tem a vista dos horários de aula
  // experimental e de visita: nada de grade de aulas, fixos nem aulas gravadas.
  const soExp = !hasModule(appUser?.tenantModules, MODULES.FALTOSOS);
  const { grades, erro: erroGrades } = useGrades({ db, active: listenersActive && !soExp });
  const { fixos, erro: erroFixos } = useFixos({ db, active: listenersActive && !soExp });
  const ctx = useMemo(() => ({ hoje, modalidades: modalities, grades: grades || [], professores }), [hoje, modalities, grades, professores]);
  const [f, setF] = useScreenParams('agenda', ctx);
  const segunda = f.semana || segundaDe(hoje);
  const { aulas: docs, erro: erroAulas } = useAulasDaSemana({ db, segunda, active: listenersActive && !soExp && f.vista !== 'exp' });
  const { horariosExperimental, horariosVisita } = useGeneralConfig();
  const temHorarios = (horariosExperimental || []).length > 0 || (horariosVisita || []).length > 0;
  const origem = useRef(null);
  const tituloRef = useRef(null);

  // Sem os contratos da academia, ninguém fica fora: uma lista vazia de
  // contratos nunca pode tirar todo mundo da aula (decisão 15 do plano do PR 3).
  const foraDe = useMemo(() => (contratosProntos ? foraDaAgenda({ contratos, planos }) : null), [contratosProntos, contratos, planos]);
  const todas = useMemo(
    // O relógio decide se a aula gravada já começou (a futura segue a grade de agora).
    () => (grades && fixos && docs ? aulasDaSemana({ grades, fixos, docs, segunda, agora, foraDe }) : []),
    [grades, fixos, docs, segunda, agora, foraDe],
  );

  // O passeio das aulas da grade (agendaTutorial.js); o da vista dos horários
  // mora na AgendaExperimentais. Não abre com a gaveta de uma aula aberta.
  const comQuadro = !soExp && f.vista !== 'exp' && !erroGrades && !erroFixos && !erroAulas
    && Boolean(grades && fixos && docs) && (grades.some((g) => g.ativo !== false) || docs.length > 0);
  const tutorial = useTutorialDaAgenda({ db, appUser, pronta: comQuadro && !f.aula, tituloRef });

  // A vista dos horários de aula experimental e de visita (screenParams `vista`).
  if (soExp || f.vista === 'exp') {
    return <AgendaExperimentais db={db} appUser={appUser} modalities={modalities} units={units} agora={agora} hoje={hoje} f={f} setF={setF} listenersActive={listenersActive} soExp={soExp} />;
  }

  if (erroGrades || erroFixos || erroAulas) {
    return (
      <div className={cn(CARD, 'flex flex-col items-start gap-3 p-6')}>
        <p className="text-[14px] font-semibold text-foreground">Não deu para carregar a agenda.</p>
        <SettingsBtn onClick={onTentar}>Tentar de novo</SettingsBtn>
      </div>
    );
  }
  if (grades === null || fixos === null || docs === null) {
    return (
      <div className="flex flex-col gap-4" aria-busy="true">
        <Skeleton className="h-28 w-full" rounded="rounded-2xl" />
        <Skeleton className="h-[520px] w-full" rounded="rounded-2xl" />
      </div>
    );
  }

  const semanaDeHoje = segundaDe(hoje);
  const dias = diasDaSemana(segunda).map((x) => x.dia);
  const naSemanaDeHoje = segunda === semanaDeHoje;
  const linhaAgora = naSemanaDeHoje
    ? { diaSemana: dias.indexOf(hoje) + 1, minutos: inicioEmMinutos(horaDeBrasilia(agora)) ?? 0 }
    : null;
  const podeIr = (s) => s >= somarDias(hoje, -366) && s <= somarDias(hoje, 366);
  const irPara = (s) => setF({ semana: s, aula: null });

  const semGrade = !grades.some((g) => g.ativo !== false) && docs.length === 0;
  const comGrade = modalities.filter((m) => m.id === f.mod || grades.some((g) => g.modalidadeId === m.id));
  const nomeMod = (id) => modalities.find((m) => m.id === id)?.name || 'Sem modalidade';
  const doFiltro = todas.filter((a) => (!f.mod || a.modalidadeId === f.mod) && (!f.grade || a.gradeId === f.grade) && (!f.prof || a.professorId === f.prof));
  // O escolhido sempre fica nas opções, para o Select nunca ficar sem texto.
  const opcoesGrade = grades.filter((g) => g.id === f.grade || ((!f.mod || g.modalidadeId === f.mod) && (g.ativo !== false || todas.some((a) => a.gradeId === g.id))));
  const opcoesProf = professores.filter((p) => p.id === f.prof || todas.some((a) => a.professorId === p.id));
  const ocupadas = doFiltro.reduce((s, a) => s + a.ocupadas, 0);
  const vagas = doFiltro.reduce((s, a) => s + (Number(a.vagas) || 0), 0);

  // O quadro desenha por grade: cada grade "da semana" leva as aulas dela, e o id
  // de cada horário é a chave da aula. A aula órfã entra pela grade gravada nela.
  const porChave = new Map(todas.map((a) => [a.chave, a]));
  const gradesDaSemana = [];
  for (const a of doFiltro) {
    let g = gradesDaSemana.find((x) => x.id === a.gradeId);
    if (!g) {
      const gr = grades.find((x) => x.id === a.gradeId);
      // shortcut: a modalidade da grade da semana vem da primeira aula dela; se uma aula gravada
      // trouxer outra modalidade, ela cai na faixa da primeira. Trocar quando isso aparecer de verdade.
      g = { id: a.gradeId, name: gr?.name || a.gradeName || 'Grade', modalidadeId: a.modalidadeId, ativo: true, horarios: [] };
      gradesDaSemana.push(g);
    }
    g.horarios.push({ id: a.chave, diaSemana: a.diaSemana, inicio: a.inicio, duracaoMin: a.duracaoMin, vagas: a.vagas });
  }
  const infoDaAula = (g, x) => {
    const a = porChave.get(x.id);
    const v = Number(a.vagas) || 0;
    const cheia = a.ocupadas >= v;
    const inicio = instanteDaAula(a.dia, a.inicio);
    const passou = inicio ? inicio.getTime() + (Number(a.duracaoMin) || 60) * 60_000 <= agora.getTime() : false;
    const nomeDia = DIAS_DA_SEMANA.find((d) => d.id === a.diaSemana)?.nome.toLowerCase();
    if (a.status === 'cancelada') {
      return {
        texto: 'Cancelada', curto: 'Cancelada', estado: 'cancelada', fracao: 0,
        rotulo: `${nomeMod(a.modalidadeId)}, ${nomeDia} ${ddmm(a.dia)} às ${a.inicio}, cancelada pela academia`,
      };
    }
    const naFila = cheia && !passou ? a.fila.length : 0;
    // A presença, só na aula que acabou (presenca.js).
    const conferencia = passou ? conferenciaDaAula(a, agora) : null;
    const presenca = { confirmada: 'Confirmada', conferir: 'A conferir' }[conferencia] ?? null;
    return {
      fila: naFila,
      texto: presenca ?? (cheia ? 'Lotada' : `${a.ocupadas}/${v}`),
      curto: `${a.ocupadas}/${v}`,
      estado: passou ? 'passou' : (cheia ? 'cheia' : 'livre'),
      fracao: v ? a.ocupadas / v : 0,
      rotulo: `${nomeMod(a.modalidadeId)}, ${nomeDia} ${ddmm(a.dia)} às ${a.inicio}, ${a.ocupadas} de ${plural(v, 'vaga', 'vagas')}${cheia ? ', lotada' : ''}${naFila ? `, ${naFila} na fila` : ''}${passou ? ', já passou' : ''}${conferencia === 'conferir' ? ', presença a conferir' : conferencia ? ', presença confirmada' : ''}`,
    };
  };

  // O "…" de cada dia com aula aberta e futura, para quem pode cancelar aula.
  // Cancela o dia inteiro, de todas as grades e modalidades, sem o filtro da
  // tela: é para feriado (spec de Agendas). Só com os contratos lidos, porque a
  // contagem de alunos e o mapa de quem está fora (foraPorAula) saem deles.
  const podeCancelar = contratosProntos && can(appUser, ACTIONS.AGENDA_CANCELAR_AULA);
  const acaoDoDia = podeCancelar ? (diaSemana) => {
    const doDia = todas.filter((a) => a.diaSemana === diaSemana && a.status === 'aberta' && aulaFutura(a.dia, a.inicio, agora));
    if (!doDia.length) return null;
    return <CancelarDia db={db} appUser={appUser} grades={grades} aulas={doDia} dia={dias[diaSemana - 1]} diaSemana={diaSemana} />;
  } : null;

  const passos = passosDaAgenda({
    vista: 'aulas',
    trocaVista: temHorarios,
    cancelaDia: Boolean(acaoDoDia) && todas.some((a) => a.status === 'aberta' && aulaFutura(a.dia, a.inicio, agora)),
  });

  const aberta = f.aula ? porChave.get(f.aula) ?? null : null;
  const abrir = (g, x) => {
    origem.current = document.activeElement;
    setF({ aula: x.id });
  };
  const fechar = () => {
    // Sem effect: o fechar navega e devolve o foco ao bloco (ou ao título).
    const el = origem.current;
    setF({ aula: null });
    setTimeout(() => {
      const alvo = [el, tituloRef.current].find((x) => x?.isConnected && x !== document.body);
      alvo?.focus();
    }, 0);
  };

  const filtroSelect = (rotulo, valor, opcoes, todosTexto, onChange) => (
    <Select value={valor || TODOS} onValueChange={(v) => onChange(v === TODOS ? null : v)}>
      <SelectTrigger aria-label={rotulo} className="h-8 rounded-full text-[13px] font-semibold data-[size=default]:h-8">
        <SelectValue />
      </SelectTrigger>
      <SelectContent position="popper" className="border-border">
        <SelectItem value={TODOS}>{todosTexto}</SelectItem>
        {opcoes.map((o) => <SelectItem key={o.id} value={o.id}>{o.nome}</SelectItem>)}
      </SelectContent>
    </Select>
  );

  return (
    <div className={cn('flex flex-col gap-4 motion-safe:transition-[margin]', aberta && 'xl:mr-[536px]')}>
      <header className={cn(CARD, 'flex flex-col gap-3 p-5')}>
        <div>
          <div className="flex items-center gap-2">
            <h1 ref={tituloRef} tabIndex={-1} className="outline-none font-display text-[22px] font-bold tracking-tight text-foreground">Agenda</h1>
            {comQuadro && !f.aula && <ComoUsar onClick={tutorial.abrir} />}
          </div>
          <p className="mt-0.5 text-[13.5px] text-muted-foreground">
            <b className="font-semibold text-foreground">{semanaPorExtenso(segunda)}</b>
            {doFiltro.length > 0 && `. ${plural(doFiltro.length, 'aula', 'aulas')} nesta semana, com ${ocupadas} de ${plural(vagas, 'vaga ocupada', 'vagas ocupadas')}.`}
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
            <button type="button" onClick={() => irPara(semanaDeHoje)} className={cn(PILL, 'border-border bg-card text-slate-700 hover:bg-muted dark:text-slate-300')}>Hoje</button>
          )}
          {(comGrade.length > 1 || f.mod) && (
            <div role="group" aria-label="Modalidade" className="flex flex-wrap gap-1.5">
              {[{ id: '', name: 'Todas' }, ...comGrade].map((m) => {
                const on = (f.mod || '') === m.id;
                const gradeServe = !m.id || grades.find((g) => g.id === f.grade)?.modalidadeId === m.id;
                return (
                  <button
                    key={m.id || 'todas'}
                    type="button"
                    aria-pressed={on}
                    onClick={() => setF({ mod: m.id || null, grade: gradeServe ? f.grade : null })}
                    style={m.id ? estiloDaModalidade(m.id, modalities) : undefined}
                    className={cn(PILL, 'inline-flex items-center gap-1.5', on ? 'border-foreground bg-foreground text-background focus-visible:ring-offset-2 focus-visible:ring-offset-background' : 'border-border bg-card text-slate-700 hover:bg-muted dark:text-slate-300')}
                  >
                    {m.id && <span className="size-2 rounded-full bg-[var(--m)]" aria-hidden="true" />}
                    {m.name}
                  </button>
                );
              })}
            </div>
          )}
          {temHorarios && <VistaDaAgenda vista={f.vista} onTrocar={(v) => setF({ vista: v, aula: null, mod: null, grade: null, prof: null })} />}
          {(opcoesGrade.length > 1 || f.grade) && filtroSelect('Grade', f.grade, opcoesGrade.map((g) => ({ id: g.id, nome: g.name })), 'Todas as grades', (v) => setF({ grade: v }))}
          {(opcoesProf.length > 1 || f.prof) && filtroSelect('Professor', f.prof, opcoesProf.map((p) => ({ id: p.id, nome: professorNameById(professores, p.id) })), 'Todos os professores', (v) => setF({ prof: v }))}
        </div>
      </header>

      {semGrade ? (
        <div className={cn(CARD, 'flex flex-col items-start gap-3 p-6')}>
          <CalendarPlus className="size-6 text-muted-foreground" aria-hidden="true" />
          <p className="text-[14px] text-foreground">Nenhuma grade ativa. Monte a grade de horários para a agenda aparecer.</p>
          {canAccess('gradeHorarios', appUser) && (
            <AppLink to={hrefFor(appUser?.tenantId, 'gradeHorarios')} className="rounded font-semibold text-brand-700 underline-offset-2 outline-none hover:underline focus-visible:anel-foco dark:text-brand-300">
              Abrir a Grade de horários
            </AppLink>
          )}
        </div>
      ) : (
        <section aria-label="Agenda da semana" data-tutorial="agenda-quadro" className={cn(CARD, 'p-4')}>
          <QuadroSemana
            grades={gradesDaSemana}
            modalities={modalities}
            datas={dias}
            infoDaAula={infoDaAula}
            agora={linhaAgora}
            chaveSel={aberta?.chave ?? null}
            onAula={abrir}
            acaoDoDia={acaoDoDia}
            vazio={doFiltro.length === 0}
            tutorial={blocoDoTutorial}
          />
        </section>
      )}

      {tutorial.passo != null && passos[tutorial.passo] && (
        <Passeio passos={passos} i={tutorial.passo} onIr={tutorial.setPasso} onFechar={tutorial.fechar} />
      )}

      {aberta && (
        <AulaGaveta
          key={aberta.chave}
          db={db}
          appUser={appUser}
          agora={agora}
          aula={aberta}
          grade={grades.find((g) => g.id === aberta.gradeId) ?? null}
          grades={grades}
          aulas={todas}
          fixos={fixos}
          contratos={contratos}
          planos={planos}
          modalities={modalities}
          foraDe={foraDe}
          onClose={fechar}
        />
      )}
    </div>
  );
}

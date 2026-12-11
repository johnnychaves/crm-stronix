// O editor de uma grade de horários, numa gaveta pela direita (o Sheet, como a
// gaveta dos Contratos), sem fundo escuro e sem prender o foco: com ela aberta,
// o quadro da semana encolhe ao lado e clicar numa aula da grade escolhe o
// horário. O rascunho (`edicao.d`), o horário escolhido e o "Adicionar vários"
// moram na tela, porque o quadro também os desenha. A conta da grade é a de
// src/lib/agenda/grades.js e a gravação, a de gradesWrites.js.
// A grade de aula experimental e a de visita (o "Para que é") não têm professor
// nem prazos: o professor se escolhe no Agendar, e os horários delas são a lista
// que o Agendar e o Stronizap oferecem (src/lib/agenda/horariosExp.js).
import { useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { Copy, Plus, TriangleAlert } from 'lucide-react';
import { cn } from '../../lib/utils.js';
import {
  DIAS_DA_SEMANA, NOME_MAX, NOMES_DOS_TIPOS, PRAZOS_PADRAO, TIPOS_DE_GRADE, VAGAS_MAX_DO_HORARIO_EXP, gradeDoRascunho, ordenarHorarios, problemaDaGrade, problemaDeExcluirComFixos, problemaDeHorarioTirado, problemaDeVagasComFixos, resumoDaGrade,
} from '../../lib/agenda/grades.js';
import { excluirGrade, salvarGrade } from '../../lib/agenda/gradesWrites.js';
import { aulasGravadasDaGrade } from '../../lib/agenda/aulasGravadas.js';
import { problemaDeVagasComAulas } from '../../lib/agenda/semana.js';
import { conflitoDeProfessor, estiloDaModalidade, previaDaEdicao } from '../../lib/agenda/quadro.js';
import { professorNameById, professorsForModality } from '../../lib/professores.js';
import { useToast } from '../../contexts/ToastContext.jsx';
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '../../components/ui/sheet.jsx';
import { RadioGroup, RadioGroupOption } from '../../components/ui/radio-group.jsx';
import { Switch } from '../../components/ui/switch.jsx';
import { FIELD_INPUT, SettingsBtn } from '../settings/settingsBits.jsx';
import { Bloco, Campo } from '../settings/contratos/ContratoGaveta.jsx';

const HINT = 'mt-2 text-[12.5px] leading-snug text-muted-foreground';
const OPCAO = 'inline-flex h-[34px] items-center gap-1.5 rounded-full border px-3 text-[13px] font-semibold';
const OPCAO_ON = 'border-brand-600 bg-brand-50 text-brand-700 dark:bg-brand-500/15 dark:text-brand-300';
const OPCAO_OFF = 'border-border bg-card text-slate-700 hover:bg-muted dark:text-slate-300';
const NUM = cn(FIELD_INPUT, 'num h-[34px] w-[64px] px-1 text-center');
const inteiro = (v) => /^\s*\d+\s*$/.test(String(v ?? ''));
const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;

const TIPOS = [
  [TIPOS_DE_GRADE.AULA, 'Turmas com professor, que os alunos marcam.'],
  [TIPOS_DE_GRADE.EXPERIMENTAL, 'Os horários que o Agendar oferece, por modalidade. O professor se escolhe ao agendar.'],
  [TIPOS_DE_GRADE.VISITA, 'Os horários de visita, por unidade.'],
];

const PRAZOS = [
  ['checkinAbreDias', 'Check-in abre', 'dias antes'],
  ['filaFechaMin', 'Fila de espera fecha', 'minutos antes'],
  ['cancelaAteMin', 'Cancela e repõe até', 'minutos antes'],
  ['checkinFechaMin', 'Check-in fecha', 'minutos antes'],
];

function frasePrazos(p) {
  if (!Object.keys(PRAZOS_PADRAO).every((k) => inteiro(p[k]))) return 'Confira os prazos: cada um é um número inteiro.';
  const n = (k) => Number(p[k]);
  return `O aluno marca a partir de ${plural(n('checkinAbreDias'), 'dia', 'dias')} antes e até ${plural(n('checkinFechaMin'), 'minuto', 'minutos')} antes da aula. `
    + `Quem cancela até ${plural(n('cancelaAteMin'), 'minuto', 'minutos')} antes ganha a reposição.`;
}

export function GradeGaveta({ db, appUser, edicao, mudar, grades, modalities, units, professores, fixos, erroFixos, onClose, soExp = false }) {
  // Sem o Stronix 2.0 não há turmas: o "Para que é" oferece só a aula experimental e a visita.
  const tipos = soExp ? TIPOS.filter(([t]) => t !== TIPOS_DE_GRADE.AULA) : TIPOS;
  const toast = useToast();
  const [problema, setProblema] = useState(null);
  const [aviso, setAviso] = useState('');
  const [salvando, setSalvando] = useState(false);
  const [descartar, setDescartar] = useState(false);
  // A gravação pode ficar na fila (sem rede) depois de a gaveta fechar: a
  // resposta só mexe na gaveta que ainda está aberta, e o ref barra o duplo clique.
  const montada = useRef(false);
  const ocupada = useRef(false);
  const nomeRef = useRef(null);
  useEffect(() => { montada.current = true; return () => { montada.current = false; }; }, []);
  const { d, add, sel } = edicao;
  const original = d.id ? (grades || []).find((g) => g.id === d.id) : null;
  // A grade aberta sumiu da lista (excluída em outra aba): salvar a recriaria.
  const sumiu = Boolean(d.id) && !original && !salvando;
  // A grade gravada pode ter aluno fixo: sem a leitura dos fixos, salvar não confere as vagas.
  const esperaFixos = Boolean(d.id) && !fixos;
  const avisoFixos = !esperaFixos ? '' : (erroFixos ? 'Não deu para ler os horários fixos. Recarregue a página.' : 'Carregando os horários fixos…');
  const alterado = JSON.stringify(d) !== edicao.inicial;
  const previa = previaDaEdicao(edicao);
  const horario = sel ? d.horarios.find((h) => h.id === sel) : null;
  const modalidade = modalities.find((m) => m.id === d.modalidadeId);
  const resumo = resumoDaGrade(d);
  const deAula = d.tipo === TIPOS_DE_GRADE.AULA;
  const visita = d.tipo === TIPOS_DE_GRADE.VISITA;
  // Na grade de aulas cada horário é uma aula; nas outras, um horário da lista do Agendar.
  const um = deAula ? 'aula' : 'horário';
  const varios = deAula ? 'aulas' : 'horários';

  const setD = (fn) => { setProblema(null); mudar((e) => ({ ...e, d: fn(e.d) })); };
  const setCampo = (campo, v) => setD((x) => ({ ...x, [campo]: v }));
  const setAdd = (campo, v) => { setAviso(''); mudar((e) => ({ ...e, add: { ...e.add, [campo]: v } })); };
  const escolher = (id) => mudar((e) => ({ ...e, sel: id }));
  const mudarHorario = (campo, v) => setD((x) => ({ ...x, horarios: x.horarios.map((h) => (h.id === sel ? { ...h, [campo]: v } : h)) }));

  // Trocar de modalidade tira o professor que não dá aula nela.
  const trocarModalidade = (id) => setD((x) => {
    const p = professores.find((q) => q.id === x.professorId);
    const serve = p && Array.isArray(p.modalidadeIds) && p.modalidadeIds.includes(id);
    return { ...x, modalidadeId: id, professorId: serve ? x.professorId : '' };
  });
  // O tipo só se escolhe na grade nova: a grade de aulas pode ter aluno fixo e aula marcada.
  const trocarTipo = (tipo) => setD((x) => ({
    ...x, tipo, professorId: tipo === TIPOS_DE_GRADE.AULA ? x.professorId : '',
    modalidadeId: tipo === TIPOS_DE_GRADE.VISITA ? '' : x.modalidadeId,
    unitId: tipo === TIPOS_DE_GRADE.VISITA && !x.unitId && units.length === 1 ? units[0].id : x.unitId,
  }));
  const profs = modalidade ? professorsForModality(professores, modalities, modalidade.name) : [];
  // O professor gravado que saiu da lista (desligado) continua como opção, para a grade não mudar sozinha.
  const opcoesProf = d.professorId && !profs.some((p) => p.id === d.professorId)
    ? [...profs, { id: d.professorId, nome: professorNameById(professores, d.professorId) || d.professorName || 'Professor' }]
    : profs;

  const adicionar = () => {
    const novos = previaDaEdicao(edicao);
    if (!novos.length) return;
    setD((x) => ({ ...x, horarios: ordenarHorarios([...x.horarios, ...novos]) }));
    setAviso(novos.length === 1 ? '1 horário gerado.' : `${novos.length} horários gerados.`);
  };
  const usarEmTodas = () => setD((x) => ({
    ...x,
    horarios: x.horarios.map((h) => (h.inicio === horario.inicio
      ? { ...h, duracaoMin: horario.duracaoMin, vagas: horario.vagas, vagasExperimental: horario.vagasExperimental } : h)),
  }));
  // Horário com aluno fixo não sai: o aluno sai antes (sem os fixos lidos, o aviso de carga já aparece).
  const tirar = () => {
    if (esperaFixos) return;
    const p = problemaDeHorarioTirado({ antes: original, depois: { ...d, horarios: d.horarios.filter((h) => h.id !== sel) }, fixos });
    if (p) { setProblema(p); return; }
    setD((x) => ({ ...x, horarios: x.horarios.filter((h) => h.id !== sel) }));
    escolher(null);
  };

  // Durante a gravação o fechar não pergunta: a gravação segue na fila.
  const requestClose = () => {
    if (!salvando && alterado) setDescartar(true);
    else onClose();
  };

  const salvar = async () => {
    if (ocupada.current || sumiu || esperaFixos) return;
    // Com uma unidade só, a grade é dela, sem perguntar.
    const dd = !d.unitId && units.length === 1 ? { ...d, unitId: units[0].id } : d;
    const p = problemaDaGrade(dd, { grades: grades || [], modalities, professores, units })
      || problemaDeHorarioTirado({ antes: original, depois: dd, fixos }) || problemaDeVagasComFixos({ grade: dd, fixos });
    if (p) {
      setProblema(p);
      if (p.horarioId) escolher(p.horarioId);
      return;
    }
    ocupada.current = true;
    setSalvando(true);
    try {
      // A aula futura gravada segue as vagas da grade: não baixa abaixo dos já marcados.
      // Só a grade de aulas vira aula gravada (a de experimental e a de visita, nunca).
      if (dd.id && dd.tipo === TIPOS_DE_GRADE.AULA) {
        const pa = problemaDeVagasComAulas({ grade: dd, aulas: await aulasGravadasDaGrade({ db, gradeId: dd.id }), fixos, agora: new Date() });
        if (pa) {
          ocupada.current = false;
          if (!montada.current) return;
          setSalvando(false);
          setProblema(pa);
          if (pa.horarioId) escolher(pa.horarioId);
          return;
        }
      }
      await salvarGrade({ db, id: dd.id, payload: gradeDoRascunho(dd, { professores }), grades, appUser });
      toast.success('Grade salva.');
      if (montada.current) onClose();
    } catch (err) {
      console.error(err);
      toast.error('Não deu para salvar. Tente de novo.');
      ocupada.current = false;
      if (!montada.current) return;
      setProblema({ field: null, message: 'Não deu para salvar. Tente de novo.' });
      setSalvando(false);
    }
  };

  const excluir = async () => {
    if (ocupada.current || !original || esperaFixos) return;
    const pf = problemaDeExcluirComFixos({ grade: original, fixos });
    if (pf) { setProblema(pf); return; }
    if (!window.confirm(`Excluir a grade "${original.name}"?`)) return;
    ocupada.current = true;
    setSalvando(true);
    try {
      await excluirGrade(db, original.id);
      toast.success('Grade excluída.');
      if (montada.current) onClose();
    } catch (err) {
      console.error(err);
      toast.error('Não deu para excluir. Tente de novo.');
      ocupada.current = false;
      if (!montada.current) return;
      setProblema({ field: null, message: 'Não deu para excluir. Tente de novo.' });
      setSalvando(false);
    }
  };

  const conflito = deAula ? conflitoDeProfessor(d, grades) : null;
  const diaDe = (id) => DIAS_DA_SEMANA.find((x) => x.id === Number(id));
  const errado = (campo) => problema?.field === campo || undefined;
  const addTexto = !add.dias.length ? 'Escolha os dias.'
    : (!inteiro(add.duracaoMin) || !inteiro(add.vagas) ? `Diga a duração e as vagas de cada ${um}.`
      : (previa.length ? `Os ${varios} novos aparecem tracejados no quadro.` : 'Esses horários já estão na grade.'));
  // A vaga experimental da turma saiu da tela: a aula experimental tem a grade
  // própria (o "Para que é"). O que já estava gravado fica como está.
  const camposDoHorario = [['duracaoMin', 'Duração', 'Duração do horário'], ['vagas', 'Vagas', 'Vagas do horário']];
  const camposDoAdd = [['de', 'Das', 'time'], ['ate', 'Até', 'time'], ['intervaloMin', 'A cada (min)'], ['duracaoMin', 'Duração (min)'], ['vagas', 'Vagas']];

  return (
    <Sheet open modal={false} onOpenChange={(o) => { if (!o) requestClose(); }}>
      <SheetContent
        side="right"
        showCloseButton={false}
        // Sem fundo e sem fechar no clique de fora: o quadro ao lado continua de pé.
        onInteractOutside={(e) => e.preventDefault()}
        onEscapeKeyDown={(e) => { if (descartar) { e.preventDefault(); setDescartar(false); } }}
        className="z-[130] w-full gap-0 border-border bg-white p-0 sm:max-w-[520px] dark:bg-ink-900"
        style={estiloDaModalidade(d.modalidadeId, modalities)}
      >
        <div inert={descartar || undefined} className="flex min-h-0 flex-1 flex-col">
          <header className="border-b border-border px-6 pb-3.5 pt-5">
            <SheetTitle className="font-display text-[20px] font-bold leading-tight text-foreground">{original ? original.name : 'Nova grade'}</SheetTitle>
            <SheetDescription className="mt-1 text-[13px] text-muted-foreground">
              {resumo.horarios
                ? `${plural(resumo.horarios, um, varios)} e ${plural(resumo.vagas, 'vaga', 'vagas')} por semana. O que mudar vale daqui para a frente.`
                : 'Monte os horários e confira no quadro antes de salvar.'}
            </SheetDescription>
          </header>
          <div className="flex-1 overflow-y-auto overscroll-y-contain px-6 pb-6">
            <Bloco>
              <Campo id="gr-nome" rotulo="Nome">
                <input ref={nomeRef} id="gr-nome" className={FIELD_INPUT} value={d.name} maxLength={NOME_MAX} onChange={(e) => setCampo('name', e.target.value)} placeholder="Ex.: Pilates manhã" autoComplete="off" aria-invalid={errado('name')} />
              </Campo>
            </Bloco>
            <Bloco titulo="Para que é">
              {original ? (
                <p className="text-[13.5px] font-medium text-foreground">
                  {NOMES_DOS_TIPOS[d.tipo]}
                  <span className="mt-0.5 block text-[12.5px] font-normal text-muted-foreground">Para mudar, crie outra grade.</span>
                </p>
              ) : (
                <RadioGroup value={d.tipo} onValueChange={trocarTipo} aria-label="Para que é a grade" className="flex flex-col gap-1.5">
                  {tipos.map(([id, texto]) => (
                    <RadioGroupOption key={id} value={id} className={cn('flex flex-col items-start rounded-xl border px-3.5 py-2.5 text-left', d.tipo === id ? OPCAO_ON : OPCAO_OFF)}>
                      <span className="text-[13.5px] font-semibold">{NOMES_DOS_TIPOS[id]}</span>
                      <span className="text-[12.5px] font-normal text-muted-foreground">{texto}</span>
                    </RadioGroupOption>
                  ))}
                </RadioGroup>
              )}
              {!deAula && (
                <p className={HINT}>
                  {visita
                    ? `Sem professor. Cada horário aceita até ${VAGAS_MAX_DO_HORARIO_EXP} visitas e fecha quando enche.`
                    : `Sem professor: quem agenda escolhe um ou mais professores. Cada horário aceita até ${VAGAS_MAX_DO_HORARIO_EXP} pessoas e fecha quando enche.`}
                </p>
              )}
            </Bloco>
            {!visita && (
            <Bloco titulo="Modalidade">
              <RadioGroup value={d.modalidadeId} onValueChange={trocarModalidade} aria-label="Modalidade" aria-invalid={errado('modalidadeId')} className="flex flex-wrap gap-1.5">
                {modalities.map((m) => (
                  <RadioGroupOption key={m.id} value={m.id} style={estiloDaModalidade(m.id, modalities)} className={cn(OPCAO, d.modalidadeId === m.id ? OPCAO_ON : OPCAO_OFF)}>
                    <span className="size-2 rounded-full bg-[var(--m)]" aria-hidden="true" />
                    {m.name}
                  </RadioGroupOption>
                ))}
              </RadioGroup>
            </Bloco>
            )}
            {deAula && (
            <Bloco>
              <Campo id="gr-prof" rotulo="Professor">
                <select id="gr-prof" className={FIELD_INPUT} value={d.professorId} disabled={!modalidade} onChange={(e) => setCampo('professorId', e.target.value)} aria-invalid={errado('professorId')}>
                  <option value="">{modalidade ? 'Escolha o professor' : 'Escolha a modalidade antes'}</option>
                  {opcoesProf.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
                </select>
              </Campo>
              <p className={HINT}>Só aparecem os professores dessa modalidade. Outro professor em outro turno é outra grade.</p>
            </Bloco>
            )}
            {(units.length > 1 || visita) && (
              <Bloco titulo="Unidade">
                <RadioGroup value={d.unitId} onValueChange={(v) => setCampo('unitId', v)} aria-label="Unidade" aria-invalid={errado('unitId')} className="flex flex-wrap gap-1.5">
                  {units.map((u) => (
                    <RadioGroupOption key={u.id} value={u.id} className={cn(OPCAO, d.unitId === u.id ? OPCAO_ON : OPCAO_OFF)}>{u.name}</RadioGroupOption>
                  ))}
                </RadioGroup>
              </Bloco>
            )}
            <Bloco titulo="Horários" chave={<span className="text-[12.5px] text-muted-foreground">{plural(d.horarios.length, um, varios)}</span>}>
              {horario ? (
                <div className="mb-3.5 grid grid-cols-[auto_1fr] items-start gap-4 rounded-[14px] bg-muted p-3.5">
                  <div className="num font-display text-[18px] font-bold text-[var(--mt)] dark:text-[var(--mtd)]">
                    {horario.inicio}
                    <small className="block font-sans text-[12px] font-medium text-muted-foreground">{diaDe(horario.diaSemana)?.nome}</small>
                  </div>
                  <div className="flex flex-wrap gap-3.5">
                    {camposDoHorario.map(([k, rot, nome]) => (
                      <label key={k} className="flex flex-col gap-1 text-[12px] text-muted-foreground">
                        {rot}
                        <input type="number" inputMode="numeric" min={0} step={1} aria-label={nome} className={NUM} value={horario[k]} onChange={(e) => mudarHorario(k, e.target.value)} aria-invalid={(problema?.horarioId === horario.id) || undefined} />
                      </label>
                    ))}
                  </div>
                  <div className="col-span-2 flex flex-wrap gap-2">
                    <SettingsBtn icon={<Copy size={14} aria-hidden="true" />} onClick={usarEmTodas}>{`Usar em todas as ${horario.inicio}`}</SettingsBtn>
                    <button type="button" onClick={tirar} className="h-[34px] rounded-[10px] px-3 text-[12.5px] font-semibold text-rose-700 outline-none hover:bg-rose-50 focus-visible:anel-foco dark:text-rose-300 dark:hover:bg-rose-500/10">
                      Tirar este horário
                    </button>
                  </div>
                </div>
              ) : d.horarios.length > 0 && (
                <p className="mb-3 text-[12.5px] leading-snug text-muted-foreground">{`Clique num${deAula ? 'a aula' : ' horário'} do quadro ou da lista para mudar as vagas ou tirar o horário.`}</p>
              )}
              {d.horarios.length > 0 && (
                <div className="mb-4 flex flex-col gap-1.5">
                  {DIAS_DA_SEMANA.map((dia) => {
                    const doDia = d.horarios.filter((h) => Number(h.diaSemana) === dia.id);
                    if (!doDia.length) return null;
                    return (
                      <div key={dia.id} role="group" aria-label={`Horários de ${dia.nome.toLowerCase()}`} className="flex items-start gap-2">
                        <span className="w-9 shrink-0 pt-1 text-[12.5px] font-semibold text-muted-foreground">{dia.curto}</span>
                        <div className="flex flex-wrap gap-1">
                          {doDia.map((h) => (
                            <button
                              key={h.id}
                              type="button"
                              aria-pressed={sel === h.id}
                              aria-label={`${dia.nome} ${h.inicio}, ${plural(Number(h.vagas) || 0, 'vaga', 'vagas')}`}
                              onClick={() => escolher(sel === h.id ? null : h.id)}
                              className={cn(
                                'num h-7 rounded-lg border px-2 text-[12px] font-semibold outline-none focus-visible:anel-foco',
                                sel === h.id ? 'border-foreground bg-foreground text-background focus-visible:ring-offset-2 focus-visible:ring-offset-background' : 'border-border bg-card text-slate-700 hover:bg-muted dark:text-slate-300',
                                problema?.horarioId === h.id && 'border-rose-500'
                              )}
                            >
                              {h.inicio}
                            </button>
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
              <p className="mb-1.5 text-[12.5px] font-semibold text-slate-700 dark:text-slate-300">Adicionar vários</p>
              <div role="group" aria-label="Dias da semana" className="flex flex-wrap gap-[5px]">
                {DIAS_DA_SEMANA.map((dia) => {
                  const on = add.dias.includes(dia.id);
                  return (
                    <button
                      key={dia.id}
                      type="button"
                      aria-pressed={on}
                      onClick={() => setAdd('dias', on ? add.dias.filter((x) => x !== dia.id) : [...add.dias, dia.id])}
                      className={cn('h-[34px] w-11 rounded-[9px] border text-[13px] font-semibold outline-none focus-visible:anel-foco', on ? 'border-brand-600 bg-brand-50 text-brand-700 dark:bg-brand-500/15 dark:text-brand-300' : OPCAO_OFF)}
                    >
                      {dia.curto}
                    </button>
                  );
                })}
              </div>
              <div className="mt-3 grid grid-cols-3 gap-2.5 sm:grid-cols-5">
                {camposDoAdd.map(([k, rot, tipo]) => (
                  <Campo key={k} id={`gr-add-${k}`} rotulo={rot}>
                    <input
                      id={`gr-add-${k}`}
                      type={tipo || 'number'}
                      inputMode={tipo ? undefined : 'numeric'}
                      min={tipo ? undefined : 0}
                      step={tipo ? 300 : 1}
                      className={cn(FIELD_INPUT, 'num px-1.5 text-center')}
                      value={add[k]}
                      onChange={(e) => setAdd(k, e.target.value)}
                    />
                  </Campo>
                ))}
              </div>
              <div className="mt-3.5 flex items-center justify-between gap-3 border-t border-dashed border-border pt-3">
                <span className="text-[12.5px] text-muted-foreground">{addTexto}</span>
                <SettingsBtn kind="primary" icon={<Plus size={15} aria-hidden="true" />} disabled={!previa.length} onClick={adicionar}>
                  {previa.length ? `Adicionar ${plural(previa.length, um, varios)}` : `Adicionar ${varios}`}
                </SettingsBtn>
              </div>
              <p role="status" className="sr-only">{aviso}</p>
              {conflito && (
                <div className="mt-3 flex gap-2.5 rounded-xl bg-amber-500/12 px-3.5 py-2.5 text-[12.5px] text-amber-800 dark:text-amber-300">
                  <TriangleAlert size={16} className="mt-px shrink-0" aria-hidden="true" />
                  <span>
                    {`${professorNameById(professores, d.professorId) || d.professorName || 'Esse professor'} também dá aula na grade ${conflito.grade.name}, ${diaDe(conflito.outro.diaSemana)?.nome.toLowerCase()} às ${conflito.outro.inicio}. Confira antes de salvar.`}
                  </span>
                </div>
              )}
            </Bloco>
            {deAula && (
            <Bloco titulo="Prazos">
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
                {PRAZOS.map(([k, rot, unidade]) => (
                  <div key={k} className="flex flex-col items-center gap-1 text-center text-[12px] text-muted-foreground">
                    <b className="min-h-[2.5em] text-[12.5px] font-semibold leading-tight text-foreground">{rot}</b>
                    <input type="number" inputMode="numeric" min={0} step={1} aria-label={`${rot}, ${unidade}`} aria-invalid={errado('prazos')} className={NUM} value={d.prazos[k]} onChange={(e) => setD((x) => ({ ...x, prazos: { ...x.prazos, [k]: e.target.value } }))} />
                    {unidade}
                  </div>
                ))}
                <div className="flex flex-col items-center gap-1 text-center text-[12px] text-muted-foreground">
                  <b className="min-h-[2.5em] text-[12.5px] font-semibold leading-tight text-foreground">A aula começa</b>
                  <span className="mt-2">no horário</span>
                </div>
              </div>
              <p className="mt-3 rounded-xl bg-brand-50 px-3.5 py-2.5 text-[13px] text-brand-700 dark:bg-brand-500/15 dark:text-brand-300">{frasePrazos(d.prazos)}</p>
            </Bloco>
            )}
            <Bloco>
              <label className="inline-flex cursor-pointer items-center gap-2.5 text-[13.5px] font-medium text-foreground">
                <Switch checked={d.ativo} onCheckedChange={(v) => setCampo('ativo', v)} aria-label="Grade ativa" />
                Grade ativa
              </label>
              <p className={HINT}>{deAula ? 'Desligada, a grade sai da agenda e fica listrada no quadro.' : 'Desligada, os horários dela saem do Agendar e ficam listrados no quadro.'}</p>
            </Bloco>
          </div>
          <footer className="flex flex-col gap-1 border-t border-border px-6 py-3.5">
            <p role="status" className="min-h-[18px] text-[12.5px] font-semibold text-rose-600 dark:text-rose-400">{problema?.message || (sumiu ? 'Esta grade foi excluída em outro lugar.' : avisoFixos)}</p>
            <div className="flex items-center gap-2">
              {original && (
                <button type="button" onClick={excluir} disabled={salvando} className="h-9 rounded-[10px] px-3 text-[13px] font-semibold text-rose-700 outline-none hover:bg-rose-50 focus-visible:anel-foco dark:text-rose-300 dark:hover:bg-rose-500/10">
                  Excluir
                </button>
              )}
              <span className="flex-1" />
              <SettingsBtn onClick={requestClose}>Cancelar</SettingsBtn>
              <SettingsBtn kind="primary" onClick={salvar} disabled={salvando || sumiu} aria-disabled={esperaFixos || undefined} className={cn(esperaFixos && 'cursor-not-allowed opacity-50')}>{salvando ? 'Salvando…' : 'Salvar'}</SettingsBtn>
            </div>
          </footer>
        </div>
        {descartar && (
          <div role="alertdialog" aria-labelledby="gr-descartar" aria-describedby="gr-descartar-texto" className="absolute inset-0 z-30 grid place-items-center bg-white/85 px-7 backdrop-blur-[2px] dark:bg-ink-900/85">
            <div className="w-full rounded-2xl border border-border bg-card p-5 shadow-lg">
              <h3 id="gr-descartar" className="font-display text-[18px] font-bold tracking-tight">Descartar as alterações?</h3>
              <p id="gr-descartar-texto" className="mt-1 text-[13.5px] text-muted-foreground">O que você mudou nesta grade vai ser perdido.</p>
              <div className="mt-5 flex flex-wrap justify-end gap-2">
                <SettingsBtn kind="primary" size={38} autoFocus onClick={() => { flushSync(() => setDescartar(false)); nomeRef.current?.focus(); }}>Continuar editando</SettingsBtn>
                <button type="button" onClick={onClose} className="h-[38px] rounded-[10px] px-4 text-[13px] font-semibold text-rose-600 outline-none hover:bg-rose-50 focus-visible:anel-foco dark:text-rose-400 dark:hover:bg-rose-500/10">
                  Descartar
                </button>
              </div>
            </div>
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}

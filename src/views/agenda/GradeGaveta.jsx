// O editor de uma grade de horários, numa gaveta pela direita (o Sheet, como a
// gaveta dos Contratos), sem fundo escuro e sem prender o foco: com ela aberta,
// o quadro da semana encolhe ao lado e clicar numa aula da grade escolhe o
// horário. O rascunho (`edicao.d`), o horário escolhido e o "Adicionar vários"
// moram na tela, porque o quadro também os desenha. As regras são as do
// useGradeAberta.
// A grade de aula experimental e a de visita (o "Para que é") não têm professor
// nem prazos: o professor se escolhe no Agendar, e os horários delas são a lista
// que o Agendar e o Stronizap oferecem (src/lib/agenda/horariosExp.js).
import { flushSync } from 'react-dom';
import { Copy, Plus } from 'lucide-react';
import { cn } from '../../lib/utils.js';
import { DIAS_DA_SEMANA, NOME_MAX, NOMES_DOS_TIPOS, VAGAS_MAX_DO_HORARIO_EXP } from '../../lib/agenda/grades.js';
import { estiloDaModalidade } from '../../lib/agenda/quadro.js';
import { CAMPOS_DO_ADD, CAMPOS_DO_HORARIO, useGradeAberta } from '../../hooks/useGradeAberta.js';
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '../../components/ui/sheet.jsx';
import { RadioGroup, RadioGroupOption } from '../../components/ui/radio-group.jsx';
import { Switch } from '../../components/ui/switch.jsx';
import { FIELD_INPUT, SettingsBtn } from '../settings/settingsBits.jsx';

const HINT = 'mt-2 text-[12.5px] leading-snug text-muted-foreground';
const OPCAO = 'inline-flex h-[34px] items-center gap-1.5 rounded-full border px-3 text-[13px] font-semibold';
const OPCAO_ON = 'border-brand-600 bg-brand-50 text-brand-700 dark:bg-brand-500/15 dark:text-brand-300';
const OPCAO_OFF = 'border-border bg-card text-slate-700 hover:bg-muted dark:text-slate-300';
const NUM = cn(FIELD_INPUT, 'num h-[34px] w-[64px] px-1 text-center');
const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;

function Bloco({ titulo, chave, children }) {
  return (
    <section className="border-b border-border py-4 last:border-b-0">
      {(titulo || chave) && (
        <div className="mb-2.5 flex items-center justify-between gap-3">
          {titulo && <h3 className="font-display text-[14px] font-bold text-foreground">{titulo}</h3>}
          {chave}
        </div>
      )}
      {children}
    </section>
  );
}

const Campo = ({ id, rotulo, children }) => (
  <div className="flex flex-col gap-1.5">
    <label htmlFor={id} className="text-[12.5px] font-semibold text-slate-700 dark:text-slate-300">{rotulo}</label>
    {children}
  </div>
);

export function GradeGaveta({ db, appUser, edicao, mudar, grades, modalities, units, professores, fixos, onClose }) {
  const {
    tipos, problema, aviso, salvando, descartar, setDescartar, nomeRef, d, add, sel, original, sumiu, previa, horario, resumo, visita, um, varios, setCampo, setAdd,
    escolher, mudarHorario, trocarModalidade, trocarTipo, adicionar, usarEmTodas, tirar, requestClose, salvar, podeExcluir, apagar, diaDe, errado, addTexto, status,
  } = useGradeAberta({ db, appUser, edicao, mudar, grades, modalities, units, professores, fixos, onClose, soExp: true });
  const excluir = () => { if (podeExcluir() && window.confirm(`Excluir a grade "${original.name}"?`)) apagar(); };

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
              <p className={HINT}>
                {visita
                  ? `Sem professor. Cada horário aceita até ${VAGAS_MAX_DO_HORARIO_EXP} visitas e fecha quando enche.`
                  : `Sem professor: quem agenda escolhe um ou mais professores. Cada horário aceita até ${VAGAS_MAX_DO_HORARIO_EXP} pessoas e fecha quando enche.`}
              </p>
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
                    {CAMPOS_DO_HORARIO.map(([k, rot, nome]) => (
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
                <p className="mb-3 text-[12.5px] leading-snug text-muted-foreground">Clique num horário do quadro ou da lista para mudar as vagas ou tirar o horário.</p>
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
                {CAMPOS_DO_ADD.map(([k, rot, tipo]) => (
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
            </Bloco>
            <Bloco>
              <label className="inline-flex cursor-pointer items-center gap-2.5 text-[13.5px] font-medium text-foreground">
                <Switch checked={d.ativo} onCheckedChange={(v) => setCampo('ativo', v)} aria-label="Grade ativa" />
                Grade ativa
              </label>
              <p className={HINT}>Desligada, os horários dela saem do Agendar e ficam listrados no quadro.</p>
            </Bloco>
          </div>
          <footer className="flex flex-col gap-1 border-t border-border px-6 py-3.5">
            <p role="status" className="min-h-[18px] text-[12.5px] font-semibold text-rose-600 dark:text-rose-400">{status}</p>
            <div className="flex items-center gap-2">
              {original && (
                <button type="button" onClick={excluir} disabled={salvando} className="h-9 rounded-[10px] px-3 text-[13px] font-semibold text-rose-700 outline-none hover:bg-rose-50 focus-visible:anel-foco dark:text-rose-300 dark:hover:bg-rose-500/10">
                  Excluir
                </button>
              )}
              <span className="flex-1" />
              <SettingsBtn onClick={requestClose}>Cancelar</SettingsBtn>
              <SettingsBtn kind="primary" onClick={salvar} disabled={salvando || sumiu}>{salvando ? 'Salvando…' : 'Salvar'}</SettingsBtn>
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

// A gaveta de uma grade na STRONIX Gestão: para que é, quem dá a aula, os
// horários, as vagas e os prazos. O quadro ao lado mostra o rascunho. As regras
// são as do useGradeAberta.
import { useId, useState } from 'react';
import { CalendarClock, Dumbbell, MapPin, Plus, Trash2, Users } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button } from '../../../components/gestao/button.jsx';
import { Input } from '../../../components/gestao/input.jsx';
import { CAMPOS_DO_ADD, CAMPOS_DO_HORARIO, PRAZOS, frasePrazos, useGradeAberta } from '../../../hooks/useGradeAberta.js';
import { DIAS_DA_SEMANA, NOME_MAX, NOMES_DOS_TIPOS, TIPOS_DE_GRADE, VAGAS_MAX_DO_HORARIO_EXP } from '../../../lib/agenda/grades.js';
import { assuntoDaModalidade } from '../../../lib/agenda/quadro.js';
import { ACESA, Chave, Grupo, JanelaDaFicha, Linha, Opcao } from '../../ficha/JanelaDaFicha.jsx';
import { Alerta, Gaveta, Rodape, TituloDaParte } from './PartesDaAgenda.jsx';

const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;
const ICONES = { [TIPOS_DE_GRADE.AULA]: Users, [TIPOS_DE_GRADE.EXPERIMENTAL]: Dumbbell, [TIPOS_DE_GRADE.VISITA]: MapPin };
const FICHA = 'rounded-full bg-muted text-[15px] font-medium outline-none hover:bg-secondary focus-visible:anel-foco pointer-coarse:h-11';
const NUMERO = 'h-10 rounded-xl px-1 text-center text-[16px] tabular-nums md:text-[15px] pointer-coarse:h-11';
const Nota = ({ children }) => <p className="mt-2 px-1 text-[14px] leading-5 text-muted-foreground">{children}</p>;

// Uma escolha só, à vista: modalidade, professor e unidade.
function Fichas({ rotulo, itens, valor, onMudar, errado }) {
  return (
    <section>
      <TituloDaParte>{rotulo}</TituloDaParte>
      <div role="group" aria-label={rotulo} className={cn('mt-2 flex flex-wrap gap-2 rounded-[20px]', errado && 'outline-2 outline-offset-4 outline-grave')}>
        {itens.map((i) => (
          <button key={i.id} type="button" data-assunto={i.assunto} aria-pressed={valor === i.id} onClick={() => onMudar(i.id)} className={cn(FICHA, 'inline-flex h-9 items-center gap-2 px-3.5', valor === i.id && ACESA)}>
            {i.assunto && <i aria-hidden="true" className="size-2.5 rounded-full bg-assunto" />}
            {i.nome}
          </button>
        ))}
      </div>
    </section>
  );
}

function CampoCurto({ rotulo, nome, ...resto }) {
  const id = useId();
  return (
    <div className="min-w-0">
      <label htmlFor={id} className="mb-1 block truncate px-1 text-[13px] text-muted-foreground">{rotulo}</label>
      <Input id={id} aria-label={nome} className={NUMERO} {...resto} />
    </div>
  );
}

function AdicionarVarios({ add, setAdd, previa, um, varios, addTexto, adicionar }) {
  return (
    <div className="mt-4 rounded-[20px] bg-muted p-4">
      <h4 className="text-[15px] font-semibold">Adicionar vários</h4>
      <div role="group" aria-label="Dias da semana" className="mt-3 grid grid-cols-7 gap-1">
        {DIAS_DA_SEMANA.map((dia) => {
          const on = add.dias.includes(dia.id);
          return (
            <button
              key={dia.id} type="button" aria-pressed={on}
              onClick={() => setAdd('dias', on ? add.dias.filter((x) => x !== dia.id) : [...add.dias, dia.id])}
              className={cn('h-10 rounded-xl bg-background text-[14px] font-medium outline-none focus-visible:anel-foco pointer-coarse:h-11 dark:bg-foreground/10', on && ACESA)}
            >
              {dia.curto}
            </button>
          );
        })}
      </div>
      <div className="mt-3 grid grid-cols-3 gap-2 [&_input]:bg-background dark:[&_input]:bg-foreground/10">
        {CAMPOS_DO_ADD.map(([k, rotulo, tipo]) => (
          <CampoCurto key={k} rotulo={rotulo} type={tipo || 'number'} inputMode={tipo ? undefined : 'numeric'} min={tipo ? undefined : 0} step={tipo ? 300 : 1} value={add[k]} onChange={(e) => setAdd(k, e.target.value)} />
        ))}
      </div>
      <p className="mt-3 text-[14px] leading-5 text-muted-foreground">{addTexto}</p>
      <Button size="lg" variant="secondary" className="mt-2 w-full bg-background dark:bg-foreground/10" aria-disabled={!previa.length || undefined} onClick={adicionar}>
        <Plus data-icon="inline-start" aria-hidden="true" />{previa.length ? `Adicionar ${plural(previa.length, um, varios)}` : `Adicionar ${varios}`}
      </Button>
    </div>
  );
}

export function GavetaDaGrade(props) {
  const { modalities = [], units = [] } = props;
  const g = useGradeAberta(props);
  const {
    tipos, problema, aviso, salvando, descartar, setDescartar, nomeRef, d, add, sel, original, sumiu, esperaFixos, previa, horario, modalidade, resumo, deAula, visita, um, varios, setD, setCampo, setAdd,
    escolher, mudarHorario, trocarModalidade, trocarTipo, opcoesProf, adicionar, usarEmTodas, tirar, requestClose, salvar, podeExcluir, apagar, avisoDoConflito, diaDe, errado, addTexto, status,
  } = g;
  const [excluindo, setExcluindo] = useState(false);
  // A grade que já tem horários abre sem o formulário de gerar.
  const [gerando, setGerando] = useState(!d.horarios.length);
  const nomeId = useId();
  const travado = salvando || sumiu || esperaFixos;
  return (
    <Gaveta
      titulo={original ? original.name : 'Nova grade'} assunto={assuntoDaModalidade(visita ? null : d.modalidadeId, modalities)} onFechar={requestClose}
      sub={resumo.horarios ? `${plural(resumo.horarios, um, varios)} e ${plural(resumo.vagas, 'vaga', 'vagas')} por semana. O que mudar vale daqui para a frente.` : 'Monte os horários e confira no quadro antes de salvar.'}
      rodape={(
        <Rodape status={status} erro={Boolean(status) && !(esperaFixos && !problema)}>
          <Button size="lg" variant="secondary" className="pointer-coarse:h-11" onClick={requestClose}>Cancelar</Button>
          <Button size="lg" className="px-5 pointer-coarse:h-11" aria-disabled={travado || undefined} onClick={salvar}>{salvando ? 'Salvando…' : 'Salvar'}</Button>
        </Rodape>
      )}
    >
      <div>
        <label htmlFor={nomeId} className="mb-1.5 block text-[15px] font-semibold">Nome</label>
        <Input ref={nomeRef} id={nomeId} value={d.name} maxLength={NOME_MAX} autoComplete="off" placeholder="Ex.: Pilates manhã" aria-invalid={errado('name')} onChange={(e) => setCampo('name', e.target.value)} className="h-11 text-[16px] md:text-[15px]" />
      </div>

      {original ? <Grupo><Linha nome="Para que é" nota="Para mudar, crie outra grade.">{NOMES_DOS_TIPOS[d.tipo]}</Linha></Grupo> : (
        <Grupo titulo="Para que é">
          {tipos.map(([id, texto]) => <Opcao key={id} fica nome={NOMES_DOS_TIPOS[id]} nota={texto} Icone={ICONES[id]} assunto="neutro" ligada={d.tipo === id} onClick={() => trocarTipo(id)} />)}
        </Grupo>
      )}
      {!deAula && (
        <p className="-mt-3 px-1 text-[14px] leading-5 text-muted-foreground">
          {visita ? `Sem professor. Cada horário aceita até ${VAGAS_MAX_DO_HORARIO_EXP} visitas e fecha quando enche.`
            : `Sem professor: quem agenda escolhe um ou mais professores. Cada horário aceita até ${VAGAS_MAX_DO_HORARIO_EXP} pessoas e fecha quando enche.`}
        </p>
      )}

      {!visita && <Fichas rotulo="Modalidade" valor={d.modalidadeId} errado={errado('modalidadeId')} onMudar={trocarModalidade} itens={modalities.map((m) => ({ id: m.id, nome: m.name, assunto: assuntoDaModalidade(m.id, modalities) }))} />}
      {deAula && (
        <div>
          {modalidade && opcoesProf.length > 0 ? <Fichas rotulo="Professor" valor={d.professorId} errado={errado('professorId')} onMudar={(id) => setCampo('professorId', id)} itens={opcoesProf} />
            : <><TituloDaParte>Professor</TituloDaParte><Nota>{modalidade ? 'Nenhum professor dá aula nessa modalidade.' : 'Escolha a modalidade antes.'}</Nota></>}
          {modalidade && opcoesProf.length > 0 && <Nota>Só aparecem os professores dessa modalidade. Outro professor em outro turno é outra grade.</Nota>}
        </div>
      )}
      {(units.length > 1 || visita) && <Fichas rotulo="Unidade" valor={d.unitId} errado={errado('unitId')} onMudar={(id) => setCampo('unitId', id)} itens={units.map((u) => ({ id: u.id, nome: u.name }))} />}

      <section>
        <TituloDaParte conta={d.horarios.length}>Horários</TituloDaParte>
        {d.horarios.length > 0 && !horario && <p className="mt-0.5 text-[14px] leading-5 text-muted-foreground">{`Toque num${deAula ? 'a aula' : ' horário'} para mudar as vagas ou tirar o horário.`}</p>}
        <div className="mt-3 flex flex-col gap-2">
          {DIAS_DA_SEMANA.map((dia) => {
            const doDia = [...d.horarios, ...previa.map((h) => ({ ...h, novo: true }))].filter((h) => Number(h.diaSemana) === dia.id).sort((a, b) => a.inicio.localeCompare(b.inicio));
            if (!doDia.length) return null;
            return (
              <div key={dia.id} role="group" aria-label={`Horários de ${dia.nome.toLowerCase()}`} className="flex items-start gap-2">
                <span className="w-9 shrink-0 pt-1.5 text-[14px] text-muted-foreground pointer-coarse:pt-3">{dia.curto}</span>
                <div className="flex flex-wrap gap-1.5">
                  {doDia.map((h) => (h.novo ? (
                    <span key={`${h.diaSemana}${h.inicio}`} aria-hidden="true" className="grid h-8 place-items-center rounded-full border-[1.5px] border-dashed border-assunto/50 px-2.5 text-[14px] text-assunto-texto tabular-nums pointer-coarse:h-11">{h.inicio}</span>
                  ) : (
                    <button
                      key={h.id} type="button" aria-pressed={sel === h.id} aria-label={`${dia.nome} ${h.inicio}, ${plural(Number(h.vagas) || 0, 'vaga', 'vagas')}`} onClick={() => escolher(sel === h.id ? null : h.id)}
                      className={cn('h-8 rounded-full px-3 text-[14px] font-medium tabular-nums outline-none focus-visible:anel-foco pointer-coarse:h-11', sel === h.id ? 'bg-assunto text-white dark:text-black' : 'bg-tinta hover:bg-tinta-forte', problema?.horarioId === h.id && 'ring-2 ring-grave')}
                    >
                      {h.inicio}
                    </button>
                  )))}
                </div>
              </div>
            );
          })}
        </div>
        {horario && (
          <div role="group" aria-label={`${diaDe(horario.diaSemana)?.nome} às ${horario.inicio}`} className="mt-3 rounded-[20px] bg-tinta p-4">
            <p className="text-[17px] font-semibold tabular-nums">{`${diaDe(horario.diaSemana)?.nome} às ${horario.inicio}`}</p>
            <div className="mt-3 grid grid-cols-2 gap-2 [&_input]:bg-background dark:[&_input]:bg-foreground/10">
              {CAMPOS_DO_HORARIO.map(([k, rotulo, nome]) => (
                <CampoCurto key={k} rotulo={k === 'duracaoMin' ? `${rotulo} (min)` : rotulo} nome={nome} type="number" inputMode="numeric" min={0} step={1} value={horario[k]} aria-invalid={problema?.horarioId === horario.id || undefined} onChange={(e) => mudarHorario(k, e.target.value)} />
              ))}
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              <Button variant="secondary" className="bg-background pointer-coarse:h-11 dark:bg-foreground/10" onClick={usarEmTodas}>{`Usar em todas as ${horario.inicio}`}</Button>
              <Button variant="destructive" className="pointer-coarse:h-11" onClick={tirar}>Tirar este horário</Button>
            </div>
          </div>
        )}
        {gerando ? <AdicionarVarios {...{ add, setAdd, previa, um, varios, addTexto, adicionar }} /> : (
          <Button size="lg" variant="secondary" className="mt-4 w-full pointer-coarse:h-11" onClick={() => setGerando(true)}><Plus data-icon="inline-start" aria-hidden="true" />Adicionar horários</Button>
        )}
        <p role="status" className="sr-only">{aviso}</p>
        {avisoDoConflito && <div className="mt-3"><Alerta>{avisoDoConflito}</Alerta></div>}
      </section>

      {deAula && (
        <section>
          <TituloDaParte>Prazos</TituloDaParte>
          <div className={cn('mt-2 divide-y rounded-[20px] bg-muted px-4', errado('prazos') && 'outline-2 outline-grave')}>
            {PRAZOS.map(([k, rotulo, unidade]) => (
              <div key={k} className="flex min-h-13 items-center gap-2 py-1.5">
                <span className="min-w-0 flex-1 text-[15px]">{rotulo}</span>
                <Input type="number" inputMode="numeric" min={0} step={1} aria-label={`${rotulo}, ${unidade}`} aria-invalid={errado('prazos')} value={d.prazos[k]} onChange={(e) => setD((x) => ({ ...x, prazos: { ...x.prazos, [k]: e.target.value } }))} className={cn(NUMERO, 'w-16 shrink-0 bg-background dark:bg-foreground/10')} />
                <span className="w-[104px] shrink-0 text-[14px] text-muted-foreground">{unidade}</span>
              </div>
            ))}
            <div className="flex min-h-13 items-center gap-2 text-[15px]"><span className="flex-1">A aula começa</span><span className="text-[14px] text-muted-foreground">no horário</span></div>
          </div>
          <Nota>{frasePrazos(d.prazos)}</Nota>
        </section>
      )}

      <Grupo><Chave nome="Grade ativa" nota={deAula ? 'Desligada, a grade sai da agenda.' : 'Desligada, os horários dela saem do Agendar.'} ligada={d.ativo} onMudar={(v) => setCampo('ativo', v)} /></Grupo>
      {original && <Button size="lg" variant="ghost" className="w-full text-grave-texto hover:text-grave-texto pointer-coarse:h-11" aria-disabled={salvando || undefined} onClick={() => { if (podeExcluir()) setExcluindo(true); }}><Trash2 data-icon="inline-start" aria-hidden="true" />Excluir a grade</Button>}

      {descartar && (
        <JanelaDaFicha acima assunto="atencao" Icone={CalendarClock} titulo="Descartar as alterações?" sub="O que você mudou nesta grade vai ser perdido." voltar="Descartar" onVoltar={props.onClose} botao="Continuar editando" onConfirmar={() => setDescartar(false)} onFechar={() => setDescartar(false)} />
      )}
      {excluindo && original && (
        <JanelaDaFicha acima assunto="grave" Icone={Trash2} titulo={`Excluir a grade ${original.name}?`} sub="Os horários dela saem da agenda. Não dá para desfazer." voltar="Manter a grade" onVoltar={() => setExcluindo(false)} botao="Excluir" salvando={salvando} salvandoTexto="Excluindo…" onConfirmar={async () => { await apagar(); setExcluindo(false); }} onFechar={() => setExcluindo(false)} />
      )}
    </Gaveta>
  );
}

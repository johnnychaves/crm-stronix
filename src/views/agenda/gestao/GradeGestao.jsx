// A Grade de horários da STRONIX Gestão, no visual novo: as grades em cartões, a
// semana que se repete e a gaveta de uma grade. Com a gaveta aberta, o quadro
// mostra o rascunho. As regras são as do useGradeDeHorarios.
import { useState } from 'react';
import { ChevronRight, Plus } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button } from '../../../components/gestao/button.jsx';
import { AppLink } from '../../../components/nav/AppLink.jsx';
import { VISITAS, useGradeDeHorarios } from '../../../hooks/useGradeDeHorarios.js';
import { DIAS_DA_SEMANA, NOMES_DOS_TIPOS, TIPOS_DE_GRADE, resumoDaGrade, tipoDaGrade } from '../../../lib/agenda/grades.js';
import { assuntoDaModalidade, previaDaEdicao } from '../../../lib/agenda/quadro.js';
import { professorNameById } from '../../../lib/professores.js';
import { hrefFor } from '../../../lib/routes.js';
import { Pilulas } from '../../configuracoes/pecas.jsx';
import { EstadoDaMeta } from '../../meta/PartesDaMeta.jsx';
import { GavetaDaGrade } from './GavetaDaGrade.jsx';
import { BlocoDaAula, TabelaDaSemana, TelaDaAgenda, TiraDeDias } from './PartesDaAgenda.jsx';

const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;
const juntar = (partes) => partes.filter(Boolean).join(', ');

// A falha na leitura remonta a tela pela chave, e o hook assina de novo.
export function GradeGestao(props) {
  const [tentativa, setTentativa] = useState(0);
  return <Tela key={tentativa} {...props} onTentar={() => setTentativa((n) => n + 1)} />;
}

function Tela({ db, appUser, modalities = [], units = [], professores = [], listenersActive, onTentar }) {
  const x = useGradeDeHorarios({ db, appUser, modalities, units, listenersActive });
  const { lidas, lendo, grades, erro, fixos, erroFixos, edicao, novaRef, tituloRef, abrir, fechar, semModalidade, total, comGrade, filtro, setFiltro, ehVisita, grupos, semGrade, nomeMod, nomeUnidade, editId, doQuadro, onAula, mudar } = x;
  const [dia, setDia] = useState(1);
  const assuntoDe = (g) => assuntoDaModalidade(ehVisita(g) ? null : g.modalidadeId, modalities);
  const oQueE = (g) => (ehVisita(g) ? 'Visita' : g.modalidadeId ? nomeMod(g.modalidadeId) : 'Grade nova');
  const quem = (g) => (tipoDaGrade(g) === TIPOS_DE_GRADE.AULA ? professorNameById(professores, g.professorId) || g.professorName || 'Sem professor' : NOMES_DOS_TIPOS[tipoDaGrade(g)]);
  const nova = (ref) => <Button ref={ref} size="lg" aria-disabled={Boolean(edicao) || undefined} onClick={() => { if (!edicao) abrir(null); }}><Plus data-icon="inline-start" aria-hidden="true" />Nova grade</Button>;

  const itens = [
    ...doQuadro.flatMap((g) => (g.horarios || []).map((h) => ({ chave: `${g.id}_${h.id}`, diaSemana: Number(h.diaSemana), inicio: h.inicio, g, h }))),
    ...(edicao ? previaDaEdicao(edicao).map((h) => ({ chave: `novo_${h.diaSemana}_${h.inicio}`, diaSemana: Number(h.diaSemana), inicio: h.inicio, g: edicao.d, h, novo: true })) : []),
  ];
  const dias = itens.some((i) => i.diaSemana === 7) ? [1, 2, 3, 4, 5, 6, 7] : [1, 2, 3, 4, 5, 6];
  const bloco = ({ g, h, novo }) => {
    const vagas = Number(h.vagas) || 0;
    const assunto = assuntoDe(g);
    if (novo) {
      return (
        <div aria-hidden="true" data-assunto={assunto} className="rounded-xl border-[1.5px] border-dashed border-assunto/50 px-2.5 py-1 text-assunto-texto">
          <span className="block truncate text-[14px] leading-5 font-semibold">{oQueE(g)}</span>
          <span className="block truncate text-[13px] leading-[18px]">{plural(vagas, 'vaga', 'vagas')}</span>
        </div>
      );
    }
    const tipo = tipoDaGrade(g);
    const nomeDoDia = DIAS_DA_SEMANA.find((q) => q.id === Number(h.diaSemana))?.nome.toLowerCase();
    return (
      <BlocoDaAula
        assunto={assunto} titulo={oQueE(g)} direita={plural(vagas, 'vaga', 'vagas')} baixo={g.ativo === false ? 'Inativa' : tipo === TIPOS_DE_GRADE.AULA ? quem(g).split(' ')[0] : tipo === TIPOS_DE_GRADE.VISITA ? nomeUnidade(g.unitId) : 'Experimental'}
        rotulo={`${g.name || 'Grade nova'}${tipo === TIPOS_DE_GRADE.AULA ? '' : ` (${NOMES_DOS_TIPOS[tipo].toLowerCase()})`}, ${nomeDoDia} ${h.inicio}, ${plural(vagas, 'vaga', 'vagas')}${g.ativo === false ? ', inativa' : ''}`}
        aceso={Boolean(edicao) && g.id === editId && edicao.sel === h.id} apagado={g.ativo === false || Boolean(edicao && g.id !== editId)} tabIndex={editId ? -1 : undefined} onClick={() => onAula(g, h)}
      />
    );
  };

  let corpo;
  if (erro) corpo = <div className="mt-6"><EstadoDaMeta alerta titulo="Não deu para carregar as grades" acao={<Button size="lg" className="mt-4" onClick={onTentar}>Tentar de novo</Button>} /></div>;
  else if (lendo) corpo = <div className="mt-6" aria-busy="true"><EstadoDaMeta texto="Carregando as grades…" /></div>;
  else if (semModalidade) {
    corpo = <div className="mt-6"><EstadoDaMeta titulo={null} texto="Cadastre uma modalidade antes de montar a grade." acao={<Button asChild size="lg" className="mt-4"><AppLink to={hrefFor(appUser?.tenantId, 'settings', { sub: 'modalidades' })}>Abrir Modalidades e unidades</AppLink></Button>} /></div>;
  } else if (!grades.length && !edicao) {
    corpo = <div className="mt-6"><EstadoDaMeta titulo="Nenhuma grade ainda" texto="Monte a primeira para definir os horários das aulas, da aula experimental ou da visita." acao={<div className="mt-4">{nova()}</div>} /></div>;
  } else {
    corpo = (
      <>
        {/* Com a gaveta aberta, trocar de grade perderia o rascunho. */}
        <div inert={Boolean(edicao)} className={cn('transition-opacity motion-reduce:transition-none', edicao && 'opacity-45')}>
          <section aria-label="Grades">
            <ul className="mt-6 grid gap-3 @xl:grid-cols-2 @3xl:grid-cols-3">
              {grupos.flatMap(({ grades: gs }) => gs).map((g) => {
                const r = resumoDaGrade(g);
                const deAula = tipoDaGrade(g) === TIPOS_DE_GRADE.AULA;
                const unidade = units.length > 1 || ehVisita(g) ? nomeUnidade(g.unitId) : null;
                return (
                  <li key={g.id}>
                    <button type="button" data-assunto={assuntoDe(g)} data-slot="quadro" onClick={() => abrir(g)} className="flex h-full w-full items-center gap-3 rounded-[22px] bg-tinta px-5 py-3.5 text-left outline-none hover:bg-tinta-forte focus-visible:anel-foco">
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-2 text-[17px] leading-6 font-semibold"><span className="truncate">{g.name}</span>{g.ativo === false && <span className="shrink-0 rounded-full bg-background px-2 text-[13px] leading-5 font-medium text-muted-foreground dark:bg-foreground/10">Inativa</span>}</span>
                        {/* No celular vai tudo numa linha só. */}
                        <span className="block text-[14px] leading-5 text-muted-foreground @max-xl:truncate">
                          <span className="@xl:block @xl:truncate">{juntar([!ehVisita(g) && !g.name.toLowerCase().includes(nomeMod(g.modalidadeId).toLowerCase()) && nomeMod(g.modalidadeId), quem(g), unidade])}</span>
                          <span className="@xl:hidden">, </span>
                          <span className="@xl:block @xl:truncate">{`${deAula ? plural(r.horarios, 'aula', 'aulas') : plural(r.horarios, 'horário', 'horários')}, ${plural(r.vagas, 'vaga', 'vagas')}`}</span>
                        </span>
                      </span>
                      <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
                    </button>
                  </li>
                );
              })}
            </ul>
            {semGrade.length > 0 && !filtro && <p className="mt-3 px-1 text-[14px] text-muted-foreground">{`Sem grade ainda: ${semGrade.map((m) => m.name).join(', ')}.`}</p>}
          </section>
          {comGrade.length > 1 && <div className="mt-6"><Pilulas rotulo="Mostrar no quadro" valor={filtro} mudar={setFiltro} itens={[{ id: '', nome: 'Todas' }, ...comGrade.map((m) => ({ id: m.id, nome: m.name, assunto: assuntoDaModalidade(m.id === VISITAS ? null : m.id, modalities) }))]} /></div>}
        </div>
        <TiraDeDias dias={dias} dia={dia} onDia={setDia} conta={(q) => plural(itens.filter((i) => i.diaSemana === q).length, 'horário', 'horários')} />
        <section aria-label="Quadro da semana"><TabelaDaSemana itens={itens} dias={dias} dia={dia} vazio="Nenhum horário neste dia." bloco={bloco} /></section>
      </>
    );
  }

  return (
    <TelaDaAgenda
      titulo="Grade de horários" tituloRef={tituloRef} ladoAberto={Boolean(edicao)}
      frase={total.aulas ? `Os horários que se repetem toda semana. Hoje são ${plural(total.aulas, 'aula', 'aulas')} e ${plural(total.vagas, 'vaga', 'vagas')} por semana.` : 'Os horários das aulas, da aula experimental e da visita, com as vagas.'}
      ao={!erro && !lendo && !semModalidade && nova(novaRef)}
    >
      {corpo}
      {/* Todas as grades lidas: o nome não repete e a ordem segue a maior. */}
      {edicao && <GavetaDaGrade {...{ db, appUser, edicao, mudar, modalities, units, professores, fixos, erroFixos }} grades={lidas} onClose={fechar} />}
    </TelaDaAgenda>
  );
}

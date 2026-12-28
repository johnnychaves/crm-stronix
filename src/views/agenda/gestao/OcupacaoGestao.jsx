// A Ocupação da STRONIX Gestão, no visual novo: quanto das vagas da semana está
// tomado em cada modalidade, os horários mais e menos cheios e a semana com a
// porcentagem de cada aula. A semana e a modalidade moram no endereço
// (screenParams `ocupacao`), e cada aula abre na Agenda.
import { useMemo, useState } from 'react';
import { CalendarPlus } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button } from '../../../components/gestao/button.jsx';
import { AppLink } from '../../../components/nav/AppLink.jsx';
import { useAulasDaSemana } from '../../../hooks/useAulasDaSemana.js';
import { useFixos } from '../../../hooks/useFixos.js';
import { useGrades } from '../../../hooks/useGrades.js';
import { useFrozenWhileIdle, useMinuteClock } from '../../../hooks/useMinuteClock.js';
import { useScreenParams } from '../../../hooks/useScreenParams.js';
import { foraDaAgenda } from '../../../lib/agenda/aluno.js';
import { DIAS_DA_SEMANA } from '../../../lib/agenda/grades.js';
import { ocupacaoDaSemana, ocupacaoDasAulas } from '../../../lib/agenda/ocupacao.js';
import { assuntoDaModalidade } from '../../../lib/agenda/quadro.js';
import { aulasDaSemana, segundaDe } from '../../../lib/agenda/semana.js';
import { semanaPorExtenso } from '../../../lib/agenda/textosDaAula.js';
import { hojeEmBrasilia, somarDias } from '../../../lib/faltosos/dias.js';
import { canAccess, hrefFor } from '../../../lib/routes.js';
import { screenParamsQuery } from '../../../lib/screenParams.js';
import { EstadoDaMeta } from '../../meta/PartesDaMeta.jsx';
import { BlocoDaAula, NavDaSemana, TabelaDaSemana, TelaDaAgenda, TiraDeDias } from './PartesDaAgenda.jsx';

const VAZIO = [];
const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;
const nomeDoDia = (id) => DIAS_DA_SEMANA.find((d) => d.id === id)?.nome || '';
const livres = (n) => (n > 0 ? plural(n, 'livre', 'livres') : 'Sem vaga');

function Barra({ pct, className }) {
  return <span aria-hidden="true" className={cn('block h-2 overflow-hidden rounded-full bg-tinta-forte', className)}><i className="block h-full rounded-full bg-assunto" style={{ width: `${Math.min(100, pct)}%` }} /></span>;
}

// A falha na leitura remonta a tela pela chave, e os hooks assinam de novo.
export function OcupacaoGestao(props) {
  const [tentativa, setTentativa] = useState(0);
  return <Tela key={tentativa} {...props} onTentar={() => setTentativa((n) => n + 1)} />;
}

function Tela({ db, appUser, modalities = VAZIO, contratos = VAZIO, planos = VAZIO, contratosProntos = false, listenersActive, onTentar }) {
  const agora = useFrozenWhileIdle(useMinuteClock(), listenersActive);
  const hoje = hojeEmBrasilia(agora);
  const { grades, erro: erroGrades } = useGrades({ db, active: listenersActive });
  const { fixos, erro: erroFixos } = useFixos({ db, active: listenersActive });
  const ctx = useMemo(() => ({ hoje, modalidades: modalities }), [hoje, modalities]);
  const [f, setF] = useScreenParams('ocupacao', ctx);
  const segunda = f.semana || segundaDe(hoje);
  const { aulas: docs, erro: erroAulas } = useAulasDaSemana({ db, segunda, active: listenersActive });
  const dias = Array.from({ length: 7 }, (_, i) => somarDias(segunda, i));
  // No celular, um dia por vez: abre no de hoje.
  const [diaEscolhido, setDia] = useState(null);
  const dia = diaEscolhido ?? Math.max(1, dias.indexOf(hoje) + 1);

  // Como na Agenda: o trancado e o sem contrato não tomam vaga, e sem os
  // contratos carregados ninguém fica fora.
  const foraDe = useMemo(() => (contratosProntos ? foraDaAgenda({ contratos, planos }) : null), [contratosProntos, contratos, planos]);
  const todas = useMemo(
    // O relógio decide se a aula gravada já começou (a futura segue a grade de agora).
    () => (grades && fixos && docs ? aulasDaSemana({ grades, fixos, docs, segunda, agora, foraDe }).filter((a) => a.status !== 'cancelada') : []),
    [grades, fixos, docs, segunda, agora, foraDe],
  );

  const erro = erroGrades || erroFixos || erroAulas;
  const lendo = !erro && (grades === null || fixos === null || docs === null);
  const pronta = !erro && !lendo;
  const semGrade = pronta && !grades.some((g) => g.ativo !== false) && docs.length === 0;
  const nomeMod = (id) => modalities.find((m) => m.id === id)?.name || 'Sem modalidade';
  const entradas = ocupacaoDaSemana({ aulas: todas, modalities, agora });
  const doFiltro = f.mod ? todas.filter((a) => a.modalidadeId === f.mod) : todas;
  const semana = ocupacaoDasAulas(todas, agora);
  const { maisCheios, comMaisVaga } = ocupacaoDasAulas(doFiltro, agora);
  const agendaBase = hrefFor(appUser?.tenantId, 'agenda');
  // Sem `hoje` no ctx, a semana sempre vai escrita: o link vale igual amanhã.
  const linkDaAula = (chave) => agendaBase && agendaBase + screenParamsQuery('agenda', { semana: segunda, aula: chave }, {});
  const antes = somarDias(segunda, -7);
  const depois = somarDias(segunda, 7);
  const podeIr = (s) => s >= somarDias(hoje, -366) && s <= somarDias(hoje, 366);
  const ids = doFiltro.some((a) => a.diaSemana === 7) ? [1, 2, 3, 4, 5, 6, 7] : [1, 2, 3, 4, 5, 6];

  const destaque = (titulo, itens, texto) => itens.length > 0 && (
    <section aria-label={titulo} className="min-w-0">
      <h2 className="text-[17px] font-semibold">{titulo}</h2>
      <ul className="mt-2">
        {itens.map((a) => (
          <li key={a.chave} data-assunto={assuntoDaModalidade(a.modalidadeId, modalities)}>
            <AppLink to={linkDaAula(a.chave)} className="-mx-2 flex min-h-12 items-center gap-3 rounded-xl px-2 text-[15px] outline-none hover:bg-muted focus-visible:anel-foco">
              <span className="w-[84px] shrink-0 font-semibold tabular-nums">{`${nomeDoDia(a.diaSemana).slice(0, 3)} ${a.inicio}`}</span>
              <span className="w-24 shrink-0 truncate">{nomeMod(a.modalidadeId)}</span>
              <Barra pct={a.pct} className="flex-1" />
              <span className="min-w-12 shrink-0 text-right font-medium tabular-nums">{texto(a)}</span>
            </AppLink>
          </li>
        ))}
      </ul>
    </section>
  );

  let corpo;
  if (erro) corpo = <div className="mt-6"><EstadoDaMeta alerta titulo="Não deu para carregar a ocupação" acao={<Button size="lg" className="mt-4" onClick={onTentar}>Tentar de novo</Button>} /></div>;
  else if (lendo) corpo = <div className="mt-6" aria-busy="true"><EstadoDaMeta texto="Carregando a semana…" /></div>;
  else if (semGrade) {
    corpo = (
      <div className="mt-6">
        <EstadoDaMeta
          titulo={null} texto="Nenhuma grade ativa. Monte a grade de horários para a ocupação aparecer."
          acao={canAccess('gradeHorarios', appUser) && <Button asChild size="lg" className="mt-4"><AppLink to={hrefFor(appUser?.tenantId, 'gradeHorarios')}><CalendarPlus data-icon="inline-start" aria-hidden="true" />Abrir a Grade de horários</AppLink></Button>}
        />
      </div>
    );
  } else {
    corpo = (
      <>
        {entradas.length > 0 && (
          <div role="group" aria-label="Modalidade" className="mt-6 grid gap-3 @xl:grid-cols-2 @3xl:grid-cols-3">
            {entradas.map((e) => {
              const aceso = f.mod === e.modalidadeId;
              return (
                <button
                  key={e.modalidadeId ?? 'sem'} type="button" data-slot="quadro" data-assunto={assuntoDaModalidade(e.modalidadeId, modalities)} aria-pressed={aceso} aria-disabled={!e.modalidadeId || undefined}
                  onClick={() => { if (e.modalidadeId) setF({ mod: aceso ? null : e.modalidadeId }); }}
                  className={cn('rounded-[24px] bg-tinta px-5 py-4 text-left outline-none hover:bg-tinta-forte focus-visible:anel-foco', aceso && 'ring-2 ring-assunto')}
                >
                  <span className="block text-[15px] font-semibold text-assunto-texto">{nomeMod(e.modalidadeId)}</span>
                  <span className="mt-1.5 flex items-baseline gap-2">
                    <b className="text-[34px] leading-none font-bold tracking-[-.03em] tabular-nums">{e.pct}%</b>
                    <span className="text-[14px] text-muted-foreground">{e.vagas > e.tomadas ? plural(e.vagas - e.tomadas, 'vaga livre', 'vagas livres') : 'Sem vaga'}</span>
                  </span>
                  <Barra pct={e.pct} className="mt-3.5" />
                  <span className="mt-2.5 block text-[14px] leading-5 text-muted-foreground">{`${e.tomadas} de ${plural(e.vagas, 'vaga', 'vagas')}: ${plural(e.fixas, 'fixa', 'fixas')} e ${plural(e.avulsas, 'avulsa', 'avulsas')}`}</span>
                </button>
              );
            })}
          </div>
        )}
        {doFiltro.length === 0 ? (
          <div className="mt-6"><EstadoDaMeta titulo={null} texto={f.mod && todas.length ? `Nenhuma aula de ${nomeMod(f.mod)} nesta semana.` : 'Nenhuma aula nesta semana.'} acao={f.mod && todas.length > 0 && <Button size="lg" variant="secondary" className="mt-4" onClick={() => setF({ mod: null })}>Ver todas as modalidades</Button>} /></div>
        ) : (
          <>
            <div className="mt-8 grid gap-x-12 gap-y-7 @2xl:grid-cols-2">
              {destaque('Mais cheios', maisCheios, (a) => `${a.pct}%`)}
              {destaque('Com mais vaga', comMaisVaga, (a) => livres(a.vagas - a.tomadas))}
            </div>
            <h2 className="mt-8 text-[17px] font-semibold">A semana</h2>
            <TiraDeDias dias={ids} datas={dias} dia={dia} onDia={setDia} conta={(d) => plural(doFiltro.filter((a) => a.diaSemana === d).length, 'aula', 'aulas')} />
            <section aria-label="Ocupação da semana">
              <TabelaDaSemana
                itens={doFiltro} dias={ids} datas={dias} dia={dia} hoje={dias.indexOf(hoje) + 1} vazio="Nenhuma aula neste dia."
                bloco={(a) => {
                  const vagas = Number(a.vagas) || 0;
                  const sobra = Math.max(0, vagas - a.ocupadas);
                  const pct = vagas > 0 ? Math.round((a.ocupadas / vagas) * 100) : 0;
                  return (
                    <BlocoDaAula
                      Como={AppLink} to={linkDaAula(a.chave)} assunto={assuntoDaModalidade(a.modalidadeId, modalities)} titulo={nomeMod(a.modalidadeId)} direita={`${pct}%`} baixo={livres(sobra)} fracao={vagas > 0 ? a.ocupadas / vagas : 0}
                      rotulo={`${nomeMod(a.modalidadeId)}, ${nomeDoDia(a.diaSemana).toLowerCase()} ${a.inicio}, ${a.ocupadas} de ${plural(vagas, 'vaga', 'vagas')}, ${sobra > 0 ? livres(sobra) : 'sem vaga'}`}
                    />
                  );
                }}
              />
            </section>
          </>
        )}
      </>
    );
  }

  return (
    <TelaDaAgenda
      titulo="Ocupação" frase={`${semanaPorExtenso(segunda)}.${semana.vagas > 0 ? ` ${semana.pct}% das vagas tomadas.` : ''}`}
      ao={!erro && <NavDaSemana naSemanaDeHoje={segunda === segundaDe(hoje)} podeVoltar={podeIr(antes)} podeAvancar={podeIr(depois)} onVoltar={() => setF({ semana: antes })} onAvancar={() => setF({ semana: depois })} onHoje={() => setF({ semana: segundaDe(hoje) })} />}
    >
      {corpo}
    </TelaDaAgenda>
  );
}

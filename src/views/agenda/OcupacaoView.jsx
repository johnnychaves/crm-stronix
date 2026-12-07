// A tela Ocupação (mockup em docs/superpowers/specs/mockups/2026-12-03-agenda-da-semana.html):
// quanto das vagas da semana está tomado em cada modalidade, por dia e hora.
// A semana e a modalidade moram no endereço (screenParams `ocupacao`). Cada
// quadrinho do mapa abre a aula na Agenda.
import { useMemo, useRef, useState } from 'react';
import { CalendarPlus, ChevronLeft, ChevronRight } from 'lucide-react';
import { cn } from '../../lib/utils.js';
import { DIAS_DA_SEMANA } from '../../lib/agenda/grades.js';
import { aulasDaSemana, segundaDe } from '../../lib/agenda/semana.js';
import { foraDaAgenda } from '../../lib/agenda/aluno.js';
import { CORES_DA_OCUPACAO, ocupacaoDaSemana } from '../../lib/agenda/ocupacao.js';
import { estiloDaModalidade } from '../../lib/agenda/quadro.js';
import { hojeEmBrasilia, somarDias } from '../../lib/faltosos/dias.js';
import { canAccess, hrefFor } from '../../lib/routes.js';
import { screenParamsQuery } from '../../lib/screenParams.js';
import { useGrades } from '../../hooks/useGrades.js';
import { useFixos } from '../../hooks/useFixos.js';
import { useAulasDaSemana } from '../../hooks/useAulasDaSemana.js';
import { useFrozenWhileIdle, useMinuteClock } from '../../hooks/useMinuteClock.js';
import { useScreenParams } from '../../hooks/useScreenParams.js';
import { Skeleton } from '../../components/ui/Skeleton.jsx';
import { AppLink } from '../../components/nav/AppLink.jsx';
import { SettingsBtn } from '../settings/settingsBits.jsx';

const CARD = 'rounded-2xl border border-border bg-card';
const PILL = 'h-8 rounded-full border px-3 text-[13px] font-semibold outline-none focus-visible:anel-foco';
const SETA = 'grid size-8 place-items-center rounded-[10px] border border-border bg-card text-foreground outline-none hover:bg-muted focus-visible:anel-foco disabled:cursor-not-allowed disabled:opacity-40';
const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;
const ddmm = (dia) => `${dia.slice(8, 10)}/${dia.slice(5, 7)}`;
const curto = (ds) => DIAS_DA_SEMANA.find((d) => d.id === ds)?.curto ?? '';
const nome = (ds) => DIAS_DA_SEMANA.find((d) => d.id === ds)?.nome ?? '';

const SEM_MODALIDADES = [];

// A cor do quadrinho sobe com o nível, sempre sobre a cor da modalidade. Os
// valores moram em CORES_DA_OCUPACAO, que o teste de contraste confere.
const TEXTO_DO_NIVEL = { livre: 'com vaga', quase: 'quase cheio', lotada: 'lotado' };
const COR_DO_TEXTO = { mt: 'text-[var(--mt)] dark:text-[var(--mtd)]', foreground: 'text-foreground', branco: 'text-white' };
const NIVEL = Object.fromEntries(Object.entries(CORES_DA_OCUPACAO).map(([k, c]) => [k, {
  texto: TEXTO_DO_NIVEL[k],
  fundo: c.fundo === 'mt' ? 'var(--mt)' : `color-mix(in srgb, var(--m) ${c.mistura}%, transparent)`,
  cor: COR_DO_TEXTO[c.texto],
}]));

// Igual à da Agenda: "7 a 13 de dezembro", ou "29 de dezembro a 4 de janeiro".
function semanaPorExtenso(segunda) {
  const fim = somarDias(segunda, 6);
  const d = (s) => Number(s.slice(8, 10));
  const m = (s) => MESES[Number(s.slice(5, 7)) - 1];
  return m(segunda) === m(fim) ? `${d(segunda)} a ${d(fim)} de ${m(fim)}` : `${d(segunda)} de ${m(segunda)} a ${d(fim)} de ${m(fim)}`;
}

// A falha na leitura remonta a tela pela chave, e os hooks assinam de novo.
export function OcupacaoView(props) {
  const [tentativa, setTentativa] = useState(0);
  return <Tela key={tentativa} {...props} onTentar={() => setTentativa((n) => n + 1)} />;
}

function Tela({ db, appUser, modalities = SEM_MODALIDADES, contratos = SEM_MODALIDADES, planos = SEM_MODALIDADES, contratosProntos = false, listenersActive, onTentar }) {
  const agora = useFrozenWhileIdle(useMinuteClock(), listenersActive);
  const hoje = hojeEmBrasilia(agora);
  const { grades, erro: erroGrades } = useGrades({ db, active: listenersActive });
  const { fixos, erro: erroFixos } = useFixos({ db, active: listenersActive });
  const ctx = useMemo(() => ({ hoje, modalidades: modalities }), [hoje, modalities]);
  const [f, setF] = useScreenParams('ocupacao', ctx);
  const segunda = f.semana || segundaDe(hoje);
  const { aulas: docs, erro: erroAulas } = useAulasDaSemana({ db, segunda, active: listenersActive });
  const semanaRef = useRef(null);

  // Como na Agenda: o trancado e o sem contrato não tomam vaga, e sem os
  // contratos carregados ninguém fica fora.
  const foraDe = useMemo(() => (contratosProntos ? foraDaAgenda({ contratos, planos }) : null), [contratosProntos, contratos, planos]);
  const todas = useMemo(
    // O relógio decide se a aula gravada já começou (a futura segue a grade de agora).
    () => (grades && fixos && docs ? aulasDaSemana({ grades, fixos, docs, segunda, agora, foraDe }) : []),
    [grades, fixos, docs, segunda, agora, foraDe],
  );

  if (erroGrades || erroFixos || erroAulas) {
    return (
      <div className={cn(CARD, 'flex flex-col items-start gap-3 p-6')}>
        <p className="text-[14px] font-semibold text-foreground">Não deu para carregar a ocupação.</p>
        <SettingsBtn onClick={onTentar}>Tentar de novo</SettingsBtn>
      </div>
    );
  }
  if (grades === null || fixos === null || docs === null) {
    return (
      <div className="flex flex-col gap-4" aria-busy="true">
        <Skeleton className="h-28 w-full" rounded="rounded-2xl" />
        <Skeleton className="h-[360px] w-full" rounded="rounded-2xl" />
      </div>
    );
  }

  const semanaDeHoje = segundaDe(hoje);
  const podeIr = (s) => s >= somarDias(hoje, -366) && s <= somarDias(hoje, 366);
  const irPara = (s) => setF({ semana: s });
  const semGrade = !grades.some((g) => g.ativo !== false) && docs.length === 0;
  const comGrade = modalities.filter((m) => m.id === f.mod || grades.some((g) => g.modalidadeId === m.id));
  const nomeMod = (id) => modalities.find((m) => m.id === id)?.name || 'Sem modalidade';
  const entradas = ocupacaoDaSemana({ aulas: todas, modalities, agora }).filter((e) => !f.mod || e.modalidadeId === f.mod);
  const porChave = new Map(todas.map((a) => [a.chave, a]));
  const agendaBase = hrefFor(appUser?.tenantId, 'agenda');
  // Sem `hoje` no ctx, a semana sempre vai escrita: o link vale igual amanhã.
  const linkDaAula = (chave) => agendaBase && agendaBase + screenParamsQuery('agenda', { semana: segunda, aula: chave }, {});

  return (
    <div className="flex flex-col gap-4">
      <header className={cn(CARD, 'flex flex-col gap-3 p-5')}>
        <div>
          <h1 className="font-display text-[22px] font-bold tracking-tight text-foreground">Ocupação</h1>
          <p className="mt-0.5 text-[13.5px] text-muted-foreground">
            <b className="font-semibold text-foreground">{semanaPorExtenso(segunda)}</b>. Quanto das vagas da semana está tomado em cada modalidade, por dia e horário.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1">
            <button type="button" aria-label="Semana anterior" className={SETA} disabled={!podeIr(somarDias(segunda, -7))} onClick={() => irPara(somarDias(segunda, -7))}>
              <ChevronLeft size={16} aria-hidden="true" />
            </button>
            <b ref={semanaRef} tabIndex={-1} className="num px-2 font-display text-[14px] font-semibold outline-none">{`${ddmm(segunda)} a ${ddmm(somarDias(segunda, 6))}`}</b>
            <button type="button" aria-label="Próxima semana" className={SETA} disabled={!podeIr(somarDias(segunda, 7))} onClick={() => irPara(somarDias(segunda, 7))}>
              <ChevronRight size={16} aria-hidden="true" />
            </button>
          </span>
          {segunda !== semanaDeHoje && (
            <button
              type="button"
              onClick={() => {
                // O Hoje some com o clique; o foco vai para a semana.
                irPara(semanaDeHoje);
                setTimeout(() => semanaRef.current?.focus(), 0);
              }}
              className={cn(PILL, 'border-border bg-card text-slate-700 hover:bg-muted dark:text-slate-300')}
            >
              Hoje
            </button>
          )}
          {(comGrade.length > 1 || f.mod) && (
            <div role="group" aria-label="Modalidade" className="flex flex-wrap gap-1.5">
              {[{ id: '', name: 'Todas' }, ...comGrade].map((m) => {
                const on = (f.mod || '') === m.id;
                return (
                  <button
                    key={m.id || 'todas'}
                    type="button"
                    aria-pressed={on}
                    onClick={() => setF({ mod: m.id || null })}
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
        </div>
      </header>

      {semGrade ? (
        <div className={cn(CARD, 'flex flex-col items-start gap-3 p-6')}>
          <CalendarPlus className="size-6 text-muted-foreground" aria-hidden="true" />
          <p className="text-[14px] text-foreground">Nenhuma grade ativa. Monte a grade de horários para a ocupação aparecer.</p>
          {canAccess('gradeHorarios', appUser) && (
            <AppLink to={hrefFor(appUser?.tenantId, 'gradeHorarios')} className="rounded font-semibold text-brand-700 underline-offset-2 outline-none hover:underline focus-visible:anel-foco dark:text-brand-300">
              Abrir a Grade de horários
            </AppLink>
          )}
        </div>
      ) : entradas.length === 0 ? (
        <div className={cn(CARD, 'p-6 text-[14px] text-muted-foreground')}>Nenhuma aula nesta semana.</div>
      ) : (
        entradas.map((e) => (
          <CartaoModalidade key={e.modalidadeId ?? 'sem'} e={e} nomeMod={nomeMod(e.modalidadeId)} modalities={modalities} todas={todas} porChave={porChave} linkDaAula={linkDaAula} />
        ))
      )}
    </div>
  );
}

function CartaoModalidade({ e, nomeMod, modalities, todas, porChave, linkDaAula }) {
  const colunas = [...new Set(e.celulas.map((c) => c.diaSemana))].sort((a, b) => a - b);
  const horas = [...new Set(e.celulas.map((c) => c.hora))].sort();
  const celula = new Map(e.celulas.map((c) => [`${c.diaSemana}_${c.hora}`, c]));
  // Quantas aulas a célula junta ("18:00" e "18:30" caem na mesma hora cheia).
  const aulasNa = (c) => todas.filter((a) => a.modalidadeId === e.modalidadeId && a.status !== 'cancelada' && a.diaSemana === c.diaSemana && String(a.inicio).slice(0, 2) === c.hora).length;
  const item = (a, valor) => (
    <li key={a.chave} className="flex justify-between gap-2 border-t border-border py-1.5 first:border-t-0">
      {`${curto(a.diaSemana)} ${a.inicio}`}<span className="num text-muted-foreground">{valor}</span>
    </li>
  );

  return (
    <section aria-label={nomeMod} style={estiloDaModalidade(e.modalidadeId, modalities)} className={cn(CARD, 'grid gap-7 p-5 xl:grid-cols-[220px_minmax(0,1fr)]')}>
      <div>
        <h2 className="mb-3 flex items-center gap-2 font-display text-[17px] font-bold text-foreground">
          <span className="size-2.5 rounded-full bg-[var(--m)]" aria-hidden="true" />{nomeMod}
        </h2>
        <p className="num font-display text-[44px] font-bold leading-none text-[var(--mt)] dark:text-[var(--mtd)]">{e.pct}%</p>
        <p className="mt-1.5 text-[13px] text-muted-foreground">
          {`${e.tomadas} de ${plural(e.vagas, 'vaga', 'vagas')} da semana. ${plural(e.fixas, 'fixa', 'fixas')} e ${plural(e.avulsas, 'avulsa', 'avulsas')}.`}
        </p>
        {e.maisCheios.length > 0 && (
          <>
            <p className="mt-4 text-[12px] font-semibold text-foreground">Mais cheios</p>
            <ul className="mt-1 text-[13px]">{e.maisCheios.map((a) => item(a, `${a.pct}%`))}</ul>
          </>
        )}
        {e.comMaisVaga.length > 0 && (
          <>
            <p className="mt-4 text-[12px] font-semibold text-foreground">Com mais vaga</p>
            <ul className="mt-1 text-[13px]">{e.comMaisVaga.map((a) => item(a, plural(a.vagas - a.tomadas, 'livre', 'livres')))}</ul>
          </>
        )}
      </div>

      <div className="overflow-x-auto overscroll-x-contain">
        <table className="w-full min-w-[520px] border-separate border-spacing-[3px]">
          <thead>
            <tr>
              <th className="w-[46px]"><span className="sr-only">Hora</span></th>
              {colunas.map((d) => <th key={d} scope="col" className="px-1 py-0.5 text-center font-display text-[12px] font-semibold text-muted-foreground">{curto(d)}</th>)}
            </tr>
          </thead>
          <tbody>
            {horas.map((h) => (
              <tr key={h}>
                <th scope="row" className="num pr-1 text-right font-display text-[12px] font-medium text-muted-foreground">{`${h}:00`}</th>
                {colunas.map((d) => {
                  const c = celula.get(`${d}_${h}`);
                  if (!c) return <td key={d} />;
                  const n = NIVEL[c.nivel];
                  const pct = c.vagas > 0 ? Math.round((c.tomadas / c.vagas) * 100) : 0;
                  const quantas = aulasNa(c);
                  const primeira = porChave.get(c.chave);
                  const rotulo = `${nome(d)} ${Number(h)}h, ${c.tomadas} de ${plural(c.vagas, 'vaga', 'vagas')}, ${n.texto}`
                    + (quantas > 1 ? `. ${quantas} aulas nesse horário, abre a das ${primeira?.inicio}` : '');
                  return (
                    <td key={d} className="h-[26px] p-0">
                      <AppLink
                        to={linkDaAula(c.chave)}
                        aria-label={rotulo}
                        style={{ background: n.fundo }}
                        className={cn('num grid h-[26px] place-items-center rounded-md font-display text-[11px] font-semibold outline-none focus-visible:anel-foco focus-visible:ring-offset-1 focus-visible:ring-offset-card', n.cor)}
                      >
                        {pct}%
                      </AppLink>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
        <p className="mt-2.5 flex flex-wrap items-center gap-3 text-[12px] text-muted-foreground" aria-hidden="true">
          {Object.entries(NIVEL).map(([k, n]) => (
            <span key={k} className="inline-flex items-center gap-1.5"><i className="h-3 w-[18px] rounded" style={{ background: n.fundo }} />{{ livre: 'Até 69%', quase: 'De 70% a 99%', lotada: 'Lotado' }[k]}</span>
          ))}
        </p>
      </div>
    </section>
  );
}

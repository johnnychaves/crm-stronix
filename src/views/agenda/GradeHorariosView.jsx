// A tela Grade de horários do Stronilead, que só tem os horários de aula
// experimental e de visita (a da STRONIX Gestão é a gestao/GradeGestao.jsx;
// proposta A, "a semana"; mockup em
// docs/superpowers/specs/mockups/2026-12-03-grade-de-horarios-a.html): o
// quadro da semana com as aulas de todas as grades, a lista das grades ao lado
// e a gaveta que edita uma grade. Com a gaveta aberta, o quadro encolhe ao lado
// dela e só a grade aberta fica acesa, com o rascunho no lugar da gravada.
// As grades de aula experimental e de visita moram aqui também (o "Para que é"):
// os horários delas são os que o Agendar oferece.
import { useState } from 'react';
import { CalendarPlus, Plus } from 'lucide-react';
import { cn } from '../../lib/utils.js';
import { NOMES_DOS_TIPOS, TIPOS_DE_GRADE, resumoDaGrade, tipoDaGrade } from '../../lib/agenda/grades.js';
import { hrefFor } from '../../lib/routes.js';
import { VISITAS, useGradeDeHorarios } from '../../hooks/useGradeDeHorarios.js';
import { Skeleton } from '../../components/ui/Skeleton.jsx';
import { AppLink } from '../../components/nav/AppLink.jsx';
import { SettingsBtn } from '../settings/settingsBits.jsx';
import { estiloDaModalidade, previaDaEdicao } from '../../lib/agenda/quadro.js';
import { QuadroSemana } from './QuadroSemana.jsx';
import { GradeGaveta } from './GradeGaveta.jsx';

const CARD = 'rounded-2xl border border-border bg-card';
const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;
const PILL = 'h-8 rounded-full border px-3 text-[13px] font-semibold outline-none focus-visible:anel-foco';

// A falha na leitura remonta a tela pela chave, e o hook assina de novo.
export function GradeHorariosView(props) {
  const [tentativa, setTentativa] = useState(0);
  return <Tela key={tentativa} {...props} onTentar={() => setTentativa((n) => n + 1)} />;
}

function Tela({ db, appUser, modalities = [], units = [], professores = [], listenersActive, onTentar }) {
  const {
    lidas, lendo, grades, erro, fixos, edicao, novaRef, tituloRef, abrir: abrirGrade, fechar, semModalidade, comGrade, filtro: filtroValido, setFiltro, grupos,
    nomeMod, nomeUnidade, editId, doQuadro, onAula, mudar,
  } = useGradeDeHorarios({ db, appUser, modalities, units, listenersActive });
  const [hover, setHover] = useState(null);
  const abrir = (grade) => { setHover(null); abrirGrade(grade); };

  if (lendo) {
    return (
      <div className="flex flex-col gap-4" aria-busy="true">
        <Skeleton className="h-28 w-full" rounded="rounded-2xl" />
        <Skeleton className="h-[520px] w-full" rounded="rounded-2xl" />
      </div>
    );
  }
  if (erro) {
    return (
      <div className={cn(CARD, 'flex flex-col items-start gap-3 p-6')}>
        <p className="text-[14px] font-semibold text-foreground">Não deu para carregar as grades.</p>
        <SettingsBtn onClick={onTentar}>Tentar de novo</SettingsBtn>
      </div>
    );
  }

  return (
    <div className={cn('flex flex-col gap-4 motion-safe:transition-[margin]', edicao && 'xl:mr-[536px]')}>
      <header className={cn(CARD, 'flex flex-col gap-3 p-5')}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 ref={tituloRef} tabIndex={-1} className="outline-none font-display text-[22px] font-bold tracking-tight text-foreground">Grade de horários</h1>
            <p className="mt-0.5 text-[13.5px] text-muted-foreground">
              Os horários de aula experimental e de visita, com as vagas.
            </p>
          </div>
          {!semModalidade && (
            <SettingsBtn ref={novaRef} kind="primary" size={36} icon={<Plus size={15} aria-hidden="true" />} onClick={() => abrir(null)} disabled={Boolean(edicao)} className="focus-visible:ring-offset-2 focus-visible:ring-offset-background">
              Nova grade
            </SettingsBtn>
          )}
        </div>
        {comGrade.length > 1 && !edicao && (
          <div role="group" aria-label="Mostrar no quadro" className="flex flex-wrap gap-1.5">
            {[{ id: '', name: 'Todas' }, ...comGrade].map((m) => {
              const on = filtroValido === m.id;
              return (
                <button
                  key={m.id || 'todas'}
                  type="button"
                  aria-pressed={on}
                  onClick={() => setFiltro(m.id)}
                  style={m.id && m.id !== VISITAS ? estiloDaModalidade(m.id, modalities) : undefined}
                  className={cn(PILL, 'inline-flex items-center gap-1.5', on ? 'border-foreground bg-foreground text-background focus-visible:ring-offset-2 focus-visible:ring-offset-background' : 'border-border bg-card text-slate-700 hover:bg-muted dark:text-slate-300')}
                >
                  {m.id && m.id !== VISITAS && <span className="size-2 rounded-full bg-[var(--m)]" aria-hidden="true" />}
                  {m.name}
                </button>
              );
            })}
          </div>
        )}
      </header>

      {semModalidade ? (
        <div className={cn(CARD, 'p-6 text-[14px] text-foreground')}>
          <p>Cadastre uma modalidade ou uma unidade antes de montar a grade.</p>
          <AppLink to={hrefFor(appUser?.tenantId, 'settings', { sub: 'sched' })} className="mt-2 inline-block rounded font-semibold text-brand-700 underline-offset-2 outline-none hover:underline focus-visible:anel-foco dark:text-brand-300">
            Abrir Agendamento
          </AppLink>
        </div>
      ) : grades.length === 0 && !edicao ? (
        <div className={cn(CARD, 'flex flex-col items-start gap-3 p-6')}>
          <CalendarPlus className="size-6 text-muted-foreground" aria-hidden="true" />
          <p className="text-[14px] text-foreground">Nenhuma grade ainda. Monte a primeira para definir os horários da aula experimental ou da visita.</p>
          <SettingsBtn kind="primary" size={36} icon={<Plus size={15} aria-hidden="true" />} onClick={() => abrir(null)} className="focus-visible:ring-offset-2 focus-visible:ring-offset-background">
            Nova grade
          </SettingsBtn>
        </div>
      ) : (
        <div className={cn('grid grid-cols-[minmax(0,1fr)] items-start gap-4', !edicao && 'lg:grid-cols-[minmax(0,1fr)_300px]')}>
          <section aria-label="Quadro da semana" className={cn(CARD, 'p-4')}>
            <QuadroSemana
              grades={doQuadro}
              modalities={modalities}
              editId={editId}
              selId={edicao?.sel ?? null}
              hoverId={hover}
              previa={edicao ? previaDaEdicao(edicao) : []}
              onAula={onAula}
            />
          </section>
          {!edicao && (
            <aside aria-label="Grades" className={cn(CARD, 'flex flex-col gap-4 p-4')}>
              {grupos.map(({ modalidadeId, visita, grades: gs }) => (
                <div key={visita ? 'visita' : modalidadeId || 'sem'} style={estiloDaModalidade(modalidadeId, modalities)}>
                  <h2 className="mb-1.5 flex items-center gap-1.5 text-[12.5px] font-semibold text-muted-foreground">
                    <span className="size-2 rounded-full bg-[var(--m)]" aria-hidden="true" />
                    {visita ? 'Visita' : nomeMod(modalidadeId)}
                  </h2>
                  <ul className="flex flex-col gap-1">
                    {gs.map((g) => {
                      const r = resumoDaGrade(g);
                      const tipo = tipoDaGrade(g);
                      const unidade = units.length > 1 || tipo === TIPOS_DE_GRADE.VISITA ? nomeUnidade(g.unitId) : null;
                      return (
                        <li key={g.id}>
                          <button
                            type="button"
                            onClick={() => abrir(g)}
                            onMouseEnter={() => setHover(g.id)}
                            onMouseLeave={() => setHover(null)}
                            onFocus={() => setHover(g.id)}
                            onBlur={() => setHover(null)}
                            className="flex w-full flex-col gap-0.5 rounded-xl border-l-[3px] border-dashed border-[var(--m)] bg-muted/50 px-3 py-2 text-left outline-none hover:bg-muted focus-visible:anel-foco"
                          >
                            <span className="flex items-center gap-2">
                              <b className="text-[13.5px] font-semibold text-foreground">{g.name}</b>
                              {g.ativo === false && <span className="rounded-full bg-muted px-2 text-[11.5px] font-semibold text-muted-foreground">Inativa</span>}
                            </span>
                            <span className="text-[12.5px] text-muted-foreground">
                              {[NOMES_DOS_TIPOS[tipo], unidade, `${plural(r.horarios, 'horário', 'horários')} · ${plural(r.vagas, 'vaga', 'vagas')}`].filter(Boolean).join(' · ')}
                            </span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ))}
            </aside>
          )}
        </div>
      )}

      {edicao && (
        <GradeGaveta
          db={db}
          appUser={appUser}
          edicao={edicao}
          mudar={mudar}
          // Todas as grades lidas, também as de aulas que ficaram de quando a
          // academia tinha o Stronix 2.0: o nome não repete e a ordem segue a
          // maior (code review de 11/12/2026).
          grades={lidas}
          modalities={modalities}
          units={units}
          professores={professores}
          fixos={fixos}
          onClose={fechar}
        />
      )}
    </div>
  );
}

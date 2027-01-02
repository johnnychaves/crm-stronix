// A aba Frequência da ficha do cliente: as antigas abas Presenças e Aulas numa
// só (proposta A, escolhida pelo Johnny em 03/12/2026). À esquerda, um
// calendário só, com passado e futuro: a presença de cada dia (catraca e agenda
// da Next Fit), as aulas da agenda do STRONIX e o que a equipe fez, no mesmo
// balão. À direita, o estado (falta, risco ou em dia), o plano do aluno (a
// semana contra o contrato, os horários fixos com Tirar e Pôr horário, e a
// reposição) e os fatos. O "Pôr horário" troca o calendário pelo quadro da
// semana da Agenda, com as vagas de fixo de cada aula; dá para escolher várias
// aulas de uma vez, até os horários que faltam para o contrato, e confirmar uma
// vez só. A troca entre o calendário e o quadro, e a de mês, entram com efeito
// (tw-animate, desligado no movimento reduzido pelo bloco do index.css).
//
// Aqui só mora o desenho do Stronilead. As regras e as gravações são do
// useFrequenciaDaFicha, que a ficha da Gestão (FrequenciaDaFicha.jsx) também usa.
import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { hrefFor } from '../../../lib/routes.js';
import { mesAntes } from '../../../lib/faltosos/fichaPresencas.js';
import { dataCurta, ddmm, diaEmBrasilia } from '../../../lib/faltosos/dias.js';
import { diasDaSemana, segundaDe } from '../../../lib/agenda/semana.js';
import { textoDoCredito, textoDoSaldo } from '../../../lib/agenda/reposicao.js';
import { CONTRACT_STATUS } from '../../../lib/contracts.js';
import { AppLink } from '../../nav/AppLink.jsx';
import { Skeleton } from '../../ui/Skeleton.jsx';
import { SettingsBtn } from '../../../views/settings/settingsBits.jsx';
import { QuadroSemana } from '../../../views/agenda/QuadroSemana.jsx';
import { CalendarioFrequencia, LegendaDaFrequencia } from './CalendarioFrequencia.jsx';
import { capital, comArtigo, DIA_NOME, diaCurto, infoDoQuadroDeFixos, plural, tomDe } from '../../../lib/frequenciaNaFicha.js';
import { useFrequenciaDaFicha } from '../../../hooks/useFrequenciaDaFicha.js';

// A entrada de cada vista. O quadro vem do lado da lateral, que o abre; o mês
// desliza do lado para onde a seta andou.
const ENTRA = 'animate-in fade-in-0 duration-300 ease-out';
const ENTRA_QUADRO = `${ENTRA} slide-in-from-right-6`;
const ENTRA_CALENDARIO = `${ENTRA} slide-in-from-left-6`;
const ENTRA_MES = { frente: `${ENTRA} slide-in-from-right-8`, tras: `${ENTRA} slide-in-from-left-8` };
const BLOCO = 'border-t border-border pt-3.5 mt-3.5';
const ROTULO = 'text-[12.5px] font-semibold text-slate-600 dark:text-slate-300';

const TOM = {
  rose: { caixa: 'bg-rose-50 dark:bg-rose-500/10', titulo: 'text-rose-700 dark:text-rose-300' },
  amber: { caixa: 'bg-amber-50 dark:bg-amber-500/10', titulo: 'text-amber-800 dark:text-amber-300' },
  emerald: { caixa: 'bg-emerald-50 dark:bg-emerald-500/10', titulo: 'text-emerald-700 dark:text-emerald-300' },
  slate: { caixa: 'bg-slate-100 dark:bg-white/[0.05]', titulo: 'text-slate-800 dark:text-slate-100' },
};

// aria-disabled, e não disabled: na ponta a seta desliga com o foco nela, e o
// disabled jogaria o foco no body.
const Seta = ({ rotulo, disabled, onClick, children }) => (
  <button
    type="button"
    aria-label={rotulo}
    aria-disabled={disabled}
    onClick={disabled ? undefined : onClick}
    className="grid size-8 place-items-center rounded-full border border-border bg-card text-slate-700 hover:bg-slate-100 focus-visible:anel-foco aria-disabled:cursor-default aria-disabled:opacity-35 aria-disabled:hover:bg-card dark:text-slate-200 dark:hover:bg-white/[0.06]"
  >
    {children}
  </button>
);

export function FrequenciaTab({ onVerNaLinha = null, agendaOn = false, bloqueado = null, ...props }) {
  const {
    raiz, tituloRef, msg, setMsg, gravando, ocupado, entrada, hoje,
    dias, equipe, visto, hojeMes, ultimoMes, titulo, temAntes, alvo, nada, irPara, irParaAlvo, aulasPorDia, escolhido, setEscolhido, controleDoCancelar, nomeMod,
    cartao, ult, ha, em30, costuma, horario, faltas,
    agendaPronta, agendaErro, podeFixo, podeContratos, planosDoAluno, semRegra, gradeDe, tirando, setTirando, tirar, focar,
    porEm, gradesDoQuadro, opcoes, escolhidas, limiteDaEscolha, professorEsc, setProfessorEsc, escolher, abrirEscolha, voltarAoCalendario, tirarDaEscolha, por,
  } = useFrequenciaDaFicha({ ...props, agendaOn, bloqueado });
  const { presencas, hojeDia, modalities = [], appUser } = props;
  const tom = TOM[tomDe(cartao)];

  return (
    <section ref={raiz} className="rounded-2xl border border-border bg-card shadow-card" aria-label="Frequência">
      <p role="status" className={cn('px-5 pt-4 text-[12.5px] sm:px-6', msg?.erro ? 'font-semibold text-rose-600 dark:text-rose-400' : 'text-muted-foreground', !msg && 'sr-only')}>{msg?.texto ?? ''}</p>
      <div className="grid gap-8 p-5 sm:p-6 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="min-w-0">
          {porEm ? (
            <div key={`quadro-${porEm}`} className={cn(entrada === 'quadro' && ENTRA_QUADRO)}>
            <QuadroDeFixos
              mod={porEm}
              nome={nomeMod(porEm)}
              grades={gradesDoQuadro}
              opcoes={opcoes}
              modalities={modalities}
              hoje={hoje}
              escolhidas={escolhidas}
              limite={limiteDaEscolha}
              professor={professorEsc}
              onProfessor={setProfessorEsc}
              onEscolher={escolher}
              onVoltar={() => voltarAoCalendario(porEm)}
            />
            </div>
          ) : (
            <div key="calendario" className={cn(entrada === 'calendario' && ENTRA_CALENDARIO)}>
              <div className="mb-3.5 flex flex-wrap items-center gap-3">
                <Seta rotulo="Mês anterior" disabled={!temAntes && visto <= hojeMes} onClick={() => irPara(mesAntes(visto, 1))}>
                  <ChevronLeft className="size-4" aria-hidden="true" />
                </Seta>
                <h3 ref={tituloRef} tabIndex={-1} aria-live="polite" className="min-w-0 rounded font-display text-[20px] font-bold tracking-tight focus-visible:anel-foco">{titulo}</h3>
                <Seta rotulo="Próximo mês" disabled={visto >= ultimoMes} onClick={() => irPara(mesAntes(visto, -1))}>
                  <ChevronRight className="size-4" aria-hidden="true" />
                </Seta>
                {alvo && (
                  <button
                    type="button"
                    onClick={irParaAlvo}
                    className="ml-auto h-8 rounded-lg px-2.5 text-[13px] font-semibold text-brand-700 hover:bg-slate-100 focus-visible:anel-foco dark:text-brand-300 dark:hover:bg-white/[0.06]"
                  >
                    Ir para a última presença ({dataCurta(alvo, hojeDia)})
                  </button>
                )}
              </div>

              <div key={visto} className={cn((entrada === 'frente' || entrada === 'tras') && ENTRA_MES[entrada])}>
              <CalendarioFrequencia
                mes={visto}
                dias={dias}
                hojeDia={hojeDia}
                semVirDesde={cartao.semVirDesde}
                equipe={equipe}
                aulas={aulasPorDia}
                nomeMod={nomeMod}
                escolhido={escolhido}
                onEscolher={setEscolhido}
                onVer={onVerNaLinha}
                cancelar={controleDoCancelar}
              />
              </div>

              <LegendaDaFrequencia comAgenda={agendaOn} semVir={Boolean(cartao.semVirDesde)} comEquipe={equipe.size > 0} />

              {nada && aulasPorDia.size === 0 && <p className="mt-3 text-[13.5px] text-muted-foreground">Nenhuma presença registrada nestes meses.</p>}

              <p className="mt-3 text-[12.5px] text-muted-foreground">
                {agendaOn ? 'Escolha um dia para ver como o aluno veio, as aulas e o que a equipe fez.' : 'Escolha um dia para ver como o aluno veio e o que a equipe fez.'}
              </p>
            </div>
          )}
        </div>

        <div className="grid content-start gap-5">
          <div data-slot="presencas-estado" className={cn('rounded-2xl p-[18px]', tom.caixa)}>
            <h3 className={cn('font-display text-[17px] font-bold', tom.titulo)}>{cartao.titulo}</h3>
            {cartao.texto && <p className="mt-1.5 text-[13.5px] text-slate-700 dark:text-slate-300">{cartao.texto}</p>}
            {cartao.medido && <p className="mt-1 text-[12.5px] text-slate-600 dark:text-slate-400">{cartao.medido}</p>}
            {cartao.numeros && (
              <dl className="mt-3.5 grid grid-cols-3 gap-2">
                {cartao.numeros.map(([rotulo, valor]) => (
                  <div key={rotulo}>
                    <dt className="text-[11.5px] text-slate-600 dark:text-slate-400">{rotulo}</dt>
                    <dd className="font-display text-[22px] font-bold tabular-nums">{valor}</dd>
                  </div>
                ))}
              </dl>
            )}
          </div>

          {agendaOn && (
            agendaErro ? (
              <p className="rounded-2xl border border-border p-[18px] text-[13.5px] font-semibold text-foreground">Não deu para carregar as aulas. Recarregue a página.</p>
            ) : !agendaPronta ? (
              <Skeleton className="h-56 w-full" rounded="rounded-2xl" />
            ) : (
              <div className="grid gap-3">
                {planosDoAluno.map((plano) => (
                  <PlanoDaModalidade
                    key={plano.mod}
                    {...plano}
                    gradeDe={gradeDe}
                    podeFixo={podeFixo}
                    tirando={tirando}
                    gravando={gravando}
                    ocupado={ocupado}
                    onTirarAbrir={(k) => { setMsg(null); setTirando(k); }}
                    onTirarManter={(k) => { setTirando(null); focar(`[data-tirar="${k}"]`); }}
                    onTirar={tirar}
                    onPorAbrir={() => abrirEscolha(plano.mod)}
                    onPorCancelar={() => voltarAoCalendario(plano.mod)}
                    onTirarDaEscolha={(key) => tirarDaEscolha(plano.mod, key)}
                    onPor={() => por(plano.mod, plano.escolhidas)}
                  />
                ))}

                {semRegra.map((c) => (
                  <p key={c.id} className="rounded-2xl border border-border px-[18px] py-3.5 text-[13px] text-muted-foreground">
                    {c.planName && <b className="mr-1.5 font-semibold text-foreground">{c.planName}</b>}
                    Este contrato não tem regra de agenda.
                    {podeContratos && (
                      <>
                        {' '}
                        <AppLink to={hrefFor(appUser?.tenantId, 'settings', { sub: 'contratos' })} className="rounded font-semibold text-brand-700 underline-offset-2 outline-none hover:underline focus-visible:anel-foco dark:text-brand-300">
                          Abrir Contratos
                        </AppLink>
                      </>
                    )}
                  </p>
                ))}
              </div>
            )
          )}

          <dl className="grid gap-3.5">
            <div className="flex items-baseline justify-between gap-3 border-b border-border pb-3">
              <dt className="text-[13.5px] text-slate-600 dark:text-slate-300">Última presença</dt>
              <dd className="text-right font-display text-[18px] font-semibold tabular-nums">
                {ult ? (ha === 0 ? 'Hoje' : dataCurta(ult, hojeDia)) : 'Nenhuma'}
                {ha > 0 && <span className="block font-sans text-[12px] font-normal text-muted-foreground">há {ha} {ha === 1 ? 'dia' : 'dias'}</span>}
              </dd>
            </div>
            <div className="flex items-baseline justify-between gap-3 border-b border-border pb-3">
              <dt className="text-[13.5px] text-slate-600 dark:text-slate-300">Nos últimos 30 dias</dt>
              <dd className="font-display text-[18px] font-semibold tabular-nums">{em30} {em30 === 1 ? 'vez' : 'vezes'}</dd>
            </div>
            {faltas != null && (
              <div className="flex items-baseline justify-between gap-3 border-b border-border pb-3">
                <dt className="text-[13.5px] text-slate-600 dark:text-slate-300">Faltas em aula marcada</dt>
                <dd className="font-display text-[18px] font-semibold tabular-nums">{faltas} <span className="font-sans text-[12px] font-normal text-muted-foreground">em 30 dias</span></dd>
              </div>
            )}
            <div className="flex items-baseline justify-between gap-3 border-b border-border pb-3">
              <dt className="text-[13.5px] text-slate-600 dark:text-slate-300">Dias que costuma vir</dt>
              <dd className="text-right text-[14px] font-semibold">{costuma.length ? costuma.map(capital).join(', ') : 'Sem um padrão'}</dd>
            </div>
            {horario && (
              <div className="flex items-baseline justify-between gap-3 border-b border-border pb-3">
                <dt className="text-[13.5px] text-slate-600 dark:text-slate-300">Horário que costuma vir</dt>
                <dd className="text-right text-[14px] font-semibold">{horario}</dd>
              </div>
            )}
          </dl>
        </div>
      </div>

      {presencas.erro ? (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border px-5 py-3 text-[13px] sm:px-6">
          <span className="text-rose-700 dark:text-rose-300">Não deu para ler as presenças.</span>
          <button type="button" onClick={presencas.tentarDeNovo} className="h-8 rounded-lg px-2.5 font-semibold text-brand-700 hover:bg-slate-100 focus-visible:anel-foco dark:text-brand-300 dark:hover:bg-white/[0.06]">Tentar de novo</button>
        </div>
      ) : presencas.carregando && (
        <p className="border-t border-border px-5 py-3.5 text-center text-[13px] text-muted-foreground sm:px-6" role="status">Carregando as presenças…</p>
      )}
    </section>
  );
}

// O plano do aluno numa modalidade: a semana contra o contrato, os horários
// fixos (com Tirar e Pôr horário) e a reposição.
function PlanoDaModalidade({
  mod, nome, r, limite, uso, trancado, meus, gradeDe, falta, podeFixo, podePor, bloqueado, aberto, escolhidas, limiteDaEscolha, tirando, gravando, ocupado, saldo, explicarPerdido,
  onTirarAbrir, onTirarManter, onTirar, onPorAbrir, onPorCancelar, onTirarDaEscolha, onPor,
}) {
  const conta = trancado ? 'Trancado' : limite ? `${uso} de ${limite}` : plural(uso, 'aula', 'aulas');
  return (
    <div data-modalidade={mod} className="rounded-2xl border border-border p-[18px]" aria-label={`Plano do aluno: ${nome}`} role="group">
      <div className="flex items-baseline justify-between gap-3" data-semana={mod}>
        <h3 className="font-display text-[15px] font-bold text-foreground">{`${nome} esta semana`}</h3>
        <span className="font-display text-[20px] font-bold tabular-nums text-foreground">{conta}</span>
      </div>
      {limite > 0 && !trancado && (
        <div className="mt-2 flex gap-1.5" aria-hidden="true">
          {Array.from({ length: limite }, (_, i) => (
            <span key={i} className={cn('h-1.5 flex-1 rounded-full', i < uso ? 'bg-teal-500' : 'bg-slate-200 dark:bg-white/10')} />
          ))}
        </div>
      )}
      <p className="mt-1.5 text-[12px] text-muted-foreground">
        {r ? `${plural(r.regra.aulasSemana, 'aula', 'aulas')} por semana${r.contrato.planName ? ` no ${r.contrato.planName}` : ''}. ` : 'Sem regra de agenda no contrato. '}
        De segunda a domingo. Conta o horário fixo, a aula avulsa e a reposição.
      </p>

      <div className={BLOCO}>
        <h4 data-fixos={mod} tabIndex={-1} className={cn(ROTULO, 'outline-none')}>Horários fixos</h4>
        {meus.length === 0 && <p className="mt-1 text-[12.5px] text-muted-foreground">Nenhum horário fixo.</p>}
        <ul className="mt-1.5 flex flex-col gap-1.5">
          {meus.map((f) => {
            const k = `${f.gradeId}|${f.horarioId}`;
            const g = gradeDe(f.gradeId);
            return (
              <li key={k} className="rounded-xl bg-teal-50 px-3 py-2 dark:bg-teal-500/10">
                <div className="flex items-center justify-between gap-2">
                  <span className="min-w-0">
                    <span className="flex items-center gap-2 font-display text-[14px] font-bold text-teal-800 dark:text-teal-200">
                      {`${DIA_NOME(f.diaSemana)} ${f.inicio}`}
                      {trancado && <span className="rounded-full bg-amber-500/15 px-2 py-0.5 font-sans text-[11.5px] font-semibold text-amber-800 dark:text-amber-300">Trancado</span>}
                    </span>
                    <small className="block text-[12px] text-muted-foreground">
                      {[g?.professorName, f.desde ? `desde ${ddmm(f.desde)}` : null, f.ativa ? null : 'grade desligada'].filter(Boolean).join(' · ') || nome}
                    </small>
                  </span>
                  {podeFixo && tirando !== k && (
                    <SettingsBtn kind="soft" size={30} data-tirar={k} aria-label={`Tirar o horário fixo de ${DIA_NOME(f.diaSemana).toLowerCase()} às ${f.inicio}`} onClick={() => onTirarAbrir(k)}>Tirar</SettingsBtn>
                  )}
                </div>
                {podeFixo && tirando === k && (
                  <div className="mt-2">
                    <b className="block text-[13px] font-semibold text-foreground">{`Tirar o horário fixo de ${DIA_NOME(f.diaSemana).toLowerCase()} às ${f.inicio}?`}</b>
                    <small className="block text-[12px] text-muted-foreground">O aluno sai das próximas aulas deste horário.</small>
                    <span className="mt-2 flex gap-2">
                      <SettingsBtn autoFocus size={30} onClick={() => onTirarManter(k)}>Manter</SettingsBtn>
                      <SettingsBtn kind="soft" size={30} aria-disabled={ocupado} onClick={() => onTirar(f)} className="text-rose-700 dark:text-rose-300">
                        {gravando ? 'Tirando…' : 'Tirar o horário'}
                      </SettingsBtn>
                    </span>
                  </div>
                )}
              </li>
            );
          })}
        </ul>

        {r?.situacao === CONTRACT_STATUS.TRANCADO && (
          <p className="mt-2 text-[12.5px] text-muted-foreground">Contrato trancado. O horário fixo volta a ser possível quando ele for reativado.</p>
        )}
        {r?.situacao === CONTRACT_STATUS.VENCIDO && (
          <p className="mt-2 text-[12.5px] text-muted-foreground">{`Contrato vencido em ${ddmm(diaEmBrasilia(r.contrato.endsAt))}.`}</p>
        )}
        {r?.situacao === CONTRACT_STATUS.CANCELADO && (
          <p className="mt-2 text-[12.5px] text-muted-foreground">Contrato cancelado.</p>
        )}
        {r?.situacao === CONTRACT_STATUS.AGENDADO && (
          <p className="mt-2 text-[12.5px] text-muted-foreground">{`O contrato começa em ${ddmm(diaEmBrasilia(r.contrato.startsAt))}.`}</p>
        )}

        {bloqueado && (
          <p className="mt-2 text-[12.5px] font-semibold text-rose-700 dark:text-rose-300">{`${bloqueado}. Não dá para pôr horário fixo.`}</p>
        )}
        {podePor && !aberto && (
          <>
            <button
              type="button"
              data-por={mod}
              onClick={onPorAbrir}
              className="mt-2 inline-flex h-8 items-center gap-1 rounded-lg border border-dashed border-teal-500/60 px-2.5 text-[12.5px] font-semibold text-teal-700 hover:bg-teal-50 focus-visible:anel-foco dark:text-teal-300 dark:hover:bg-teal-500/10"
            >
              + Pôr horário fixo
            </button>
            {falta > 0 && (
              <p className="mt-1.5 text-[12px] text-amber-800 dark:text-amber-300">
                {`Falta ${plural(falta, 'horário fixo', 'horários fixos')} para chegar às ${plural(r.regra.aulasSemana, 'aula', 'aulas')} do contrato.`}
              </p>
            )}
          </>
        )}

        {aberto && (
          <div data-escolha={mod} className={cn('mt-2.5 rounded-xl border-[1.5px] px-3 py-3 motion-safe:transition-colors', escolhidas.length ? 'border-brand-600 bg-brand-50/60 dark:bg-brand-500/10' : 'border-dashed border-border')}>
            <div className="flex items-baseline justify-between gap-2">
              <p data-escolhidos={mod} tabIndex={-1} className="rounded text-[12px] font-semibold text-brand-700 outline-none focus-visible:anel-foco dark:text-brand-300">
                {limiteDaEscolha > 1 ? 'Novos horários fixos' : 'Novo horário fixo'}
              </p>
              {limiteDaEscolha > 1 && (
                <span className="text-[12px] font-semibold tabular-nums text-muted-foreground">{`${escolhidas.length} de ${limiteDaEscolha}`}</span>
              )}
            </div>
            {escolhidas.length > 0 ? (
              <>
                <ul className="mt-1 flex flex-col gap-1.5">
                  {escolhidas.map((o) => (
                    <li key={o.key} className="flex items-start justify-between gap-2 rounded-lg bg-card/70 px-2.5 py-2 animate-in fade-in-0 slide-in-from-top-1 duration-200 dark:bg-white/[0.04]">
                      <span className="min-w-0">
                        <b className="block font-display text-[15.5px] font-bold text-foreground">{`${DIA_NOME(o.h.diaSemana)}, ${o.h.inicio}`}</b>
                        <small className="block text-[12px] text-muted-foreground">
                          {[o.g.name, o.g.professorName, plural(o.vagas, 'vaga de fixo', 'vagas de fixo')].filter(Boolean).join(' · ')}
                        </small>
                        <small className="block text-[12px] text-slate-700 dark:text-slate-300">{`Toda semana, a partir de ${ddmm(o.desde)}`}</small>
                      </span>
                      <button
                        type="button"
                        aria-label={`Tirar da escolha: ${DIA_NOME(o.h.diaSemana).toLowerCase()} às ${o.h.inicio}`}
                        onClick={() => onTirarDaEscolha(o.key)}
                        className="grid size-7 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-slate-100 hover:text-foreground focus-visible:anel-foco dark:hover:bg-white/[0.08]"
                      >
                        <X className="size-3.5" aria-hidden="true" />
                      </button>
                    </li>
                  ))}
                </ul>
                {r && escolhidas.length === falta && (
                  <p className="mt-2 text-[12px] text-slate-700 dark:text-slate-300">
                    {`Com ${escolhidas.length === 1 ? 'ele' : 'eles'}, o contrato fecha as ${plural(r.regra.aulasSemana, 'aula', 'aulas')} por semana.`}
                  </p>
                )}
              </>
            ) : (
              <p className="mt-0.5 text-[12.5px] text-muted-foreground">
                {limiteDaEscolha > 1
                  ? `Escolha até ${limiteDaEscolha} aulas no quadro. O número de cada aula é quantas vagas de fixo sobram.`
                  : 'Escolha uma aula no quadro. O número de cada aula é quantas vagas de fixo sobram.'}
              </p>
            )}
            <div className="mt-2.5 flex justify-end gap-2">
              <SettingsBtn kind="soft" size={30} onClick={onPorCancelar}>Cancelar</SettingsBtn>
              <SettingsBtn
                kind="primary"
                size={30}
                aria-disabled={gravando || !escolhidas.length || undefined}
                onClick={onPor}
                className="aria-disabled:cursor-not-allowed aria-disabled:opacity-50"
              >
                {gravando ? 'Gravando…' : escolhidas.length > 1 ? `Pôr ${escolhidas.length} horários fixos` : 'Pôr horário fixo'}
              </SettingsBtn>
            </div>
          </div>
        )}
      </div>

      {saldo && (
        <div className={BLOCO} data-reposicao={mod}>
          <h4 className={ROTULO}>Reposição</h4>
          <p className="mt-1 text-[13px] text-foreground">{textoDoSaldo(saldo)}</p>
          {saldo.livres.length > 0 && (
            <ul className="mt-1.5 flex flex-col gap-1">
              {saldo.livres.map((c) => (
                <li key={`${c.chave}-${c.tipo}`} className="text-[12.5px] text-muted-foreground">
                  {textoDoCredito(c)}
                  {c.tipo !== 'aluno' && <small className="block text-[12px]">Não conta nas reposições do período.</small>}
                </li>
              ))}
            </ul>
          )}
          {saldo.futuros.length > 0 && (
            <p className="mt-1.5 text-[12.5px] text-muted-foreground">
              {`Mais ${saldo.futuros.length === 1 ? '1 crédito' : `${saldo.futuros.length} créditos`} a partir de ${ddmm(saldo.futuros[0].dia)}.`}
            </p>
          )}
          {saldo.perdidos.map((c) => {
            const a = explicarPerdido(c);
            return (
              <p key={`p-${c.chave}-${c.tipo}`} className="mt-1.5 text-[12.5px] text-muted-foreground">
                {a
                  ? `O crédito de ${diaCurto(c.dia)} não ficou: marcou ${comArtigo(a.dia)} na mesma semana, então só usou as aulas que tinha.`
                  : `O crédito de ${diaCurto(c.dia)} não ficou: a semana já tinha as aulas do contrato.`}
              </p>
            );
          })}
        </div>
      )}
    </div>
  );
}

// O quadro de vagas do Pôr horário fixo: o quadro da semana da Agenda com as
// aulas da modalidade, e em cada uma as vagas de fixo que sobram. A aula que já
// é fixa do aluno fica vazada, a sem vaga fica escura, a escolhida ganha o
// contorno. O clique escolhe (até `limite`) e o segundo clique tira; a
// confirmação fica na lateral.
function QuadroDeFixos({ mod, nome, grades, opcoes, modalities, hoje, escolhidas, limite, professor, onProfessor, onEscolher, onVoltar }) {
  const porKey = new Map(opcoes.map((o) => [o.key, o]));
  const professores = [...new Set(grades.map((g) => g.professorName).filter(Boolean))].sort((a, b) => a.localeCompare(b));
  const vistas = professor ? grades.filter((g) => g.professorName === professor) : grades;
  const datas = diasDaSemana(segundaDe(hoje)).map((d) => d.dia);
  const infoDaAula = infoDoQuadroDeFixos({ opcoes, escolhidas });
  return (
    <div>
      <div className="mb-3">
        <h3 data-foco="quadro" tabIndex={-1} className="rounded font-display text-[20px] font-bold tracking-tight outline-none focus-visible:anel-foco">{`Escolher horário fixo de ${nome}`}</h3>
        <p className="text-[13px] text-muted-foreground">
          {`As aulas de ${nome} da semana, com as vagas de horário fixo que sobram. `}
          {limite > 1 ? `Clique nas aulas para escolher até ${limite}, e de novo para tirar.` : 'Clique numa aula para escolher.'}
        </p>
      </div>
      <div className="mb-3 flex flex-wrap items-center gap-1.5 text-[12.5px] font-semibold">
        {professores.length > 1 && (
          <div role="group" aria-label="Professor" className="flex flex-wrap gap-1.5">
            {[null, ...professores].map((p) => (
              <button
                key={p ?? 'todos'}
                type="button"
                aria-pressed={professor === p}
                onClick={() => onProfessor(p)}
                className={cn('h-8 rounded-full px-3 focus-visible:anel-foco', professor === p ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900' : 'border border-border text-muted-foreground hover:bg-slate-100 dark:hover:bg-white/[0.06]')}
              >
                {p ?? 'Todos os professores'}
              </button>
            ))}
          </div>
        )}
        <SettingsBtn size={30} className="ml-auto" onClick={onVoltar}><ChevronLeft className="size-4" aria-hidden="true" />Voltar ao calendário</SettingsBtn>
      </div>
      {vistas.length === 0 ? (
        <p className="text-[13px] text-muted-foreground">Nenhuma grade ativa desta modalidade.</p>
      ) : (
        <QuadroSemana
          grades={vistas}
          modalities={modalities}
          datas={datas}
          infoDaAula={infoDaAula}
          onAula={(g, x) => { const o = porKey.get(`${g.id}|${x.id}`); if (o) onEscolher(o); }}
          legenda={false}
        />
      )}
      <div className="ml-[52px] mt-3 flex flex-wrap gap-x-5 gap-y-1.5 text-[12.5px] text-muted-foreground" data-quadro-de={mod}>
        <span>O número é quantas vagas de fixo sobram. A barrinha embaixo é quanto já está tomado.</span>
        <span className="inline-flex items-center gap-1.5"><i aria-hidden="true" className="h-3 w-[18px] rounded bg-teal-700" />Sem vaga de fixo</span>
        <span className="inline-flex items-center gap-1.5"><i aria-hidden="true" className="h-3 w-[18px] rounded border border-teal-200 bg-card dark:border-teal-500/40" />Já é horário fixo do aluno</span>
        <span className="inline-flex items-center gap-1.5"><i aria-hidden="true" className="h-3 w-[18px] rounded ring-2 ring-foreground" />Escolhido</span>
      </div>
    </div>
  );
}

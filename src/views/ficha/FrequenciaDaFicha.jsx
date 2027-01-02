// A aba Frequência na ficha da Gestão: o calendário de um lado; do outro, como o
// aluno está, os fatos e o plano dele (a semana contra o contrato, os horários
// fixos e a reposição). O "Pôr horário fixo" troca o calendário pelo quadro da
// semana, com as vagas de fixo de cada aula. As regras e as gravações são do
// useFrequenciaDaFicha, o mesmo da aba do Stronilead (FrequenciaTab.jsx).
import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import { AppLink } from '../../components/nav/AppLink.jsx';
import { Button } from '../../components/gestao/button.jsx';
import { useFrequenciaDaFicha } from '../../hooks/useFrequenciaDaFicha.js';
import { CONTRACT_STATUS } from '../../lib/contracts.js';
import { textoDoCredito, textoDoSaldo } from '../../lib/agenda/reposicao.js';
import { diasDaSemana, segundaDe } from '../../lib/agenda/semana.js';
import { dataCurta, ddmm, diaEmBrasilia } from '../../lib/faltosos/dias.js';
import { mesAntes } from '../../lib/faltosos/fichaPresencas.js';
import { capital, comArtigo, DIA_NOME, diaCurto, infoDoQuadroDeFixos, plural, tomDe } from '../../lib/frequenciaNaFicha.js';
import { hrefFor } from '../../lib/routes.js';
import { cn } from '../../lib/utils.js';
import { QuadroSemana } from '../agenda/QuadroSemana.jsx';
import { CalendarioDaFicha, LegendaDoCalendario } from './CalendarioDaFicha.jsx';
import { Titulo } from './PartesDaFicha.jsx';

// A entrada de cada vista: o quadro vem do lado que o abre, e o mês desliza para
// onde a seta andou. O movimento reduzido desliga (src/index.css).
const ENTRA = 'animate-in fade-in-0 duration-300 ease-out';
const ENTRA_QUADRO = `${ENTRA} slide-in-from-right-6`;
const ENTRA_CALENDARIO = `${ENTRA} slide-in-from-left-6`;
const ENTRA_MES = { frente: `${ENTRA} slide-in-from-right-8`, tras: `${ENTRA} slide-in-from-left-8` };

const ASSUNTO = { rose: 'grave', amber: 'atencao', emerald: 'tranquilo', slate: 'neutro' };
const NOTA = 'text-[14px] leading-snug text-muted-foreground';
const ROTULO = 'text-[15px] font-semibold';
const TOQUE = 'pointer-coarse:min-h-11';
const TITULO_QUE_RECEBE_FOCO = 'rounded-md outline-none focus-visible:anel-foco';

// aria-disabled, e não disabled: na ponta a seta desliga com o foco nela.
const Seta = ({ rotulo, desligada, onClick, children }) => (
  <Button size="icon-lg" variant="ghost" aria-label={rotulo} aria-disabled={desligada} onClick={desligada ? undefined : onClick}>
    {children}
  </Button>
);

const Fato = ({ nome, children }) => (
  <div className="flex items-baseline justify-between gap-4 py-2.5 text-[15px]">
    <dt className="text-muted-foreground">{nome}</dt>
    <dd className="text-right tabular-nums">{children}</dd>
  </div>
);

export function FrequenciaDaFicha({ onVerNaLinha = null, agendaOn = false, bloqueado = null, ...props }) {
  const {
    raiz, tituloRef, msg, setMsg, gravando, ocupado, entrada, hoje,
    dias, equipe, visto, hojeMes, ultimoMes, titulo, temAntes, alvo, nada, irPara, irParaAlvo, aulasPorDia, escolhido, setEscolhido, controleDoCancelar, nomeMod,
    cartao, ult, ha, em30, costuma, horario, faltas,
    agendaPronta, agendaErro, podeFixo, podeContratos, planosDoAluno, semRegra, gradeDe, tirando, setTirando, tirar, focar,
    porEm, gradesDoQuadro, opcoes, escolhidas, limiteDaEscolha, professorEsc, setProfessorEsc, escolher, abrirEscolha, voltarAoCalendario, tirarDaEscolha, por,
  } = useFrequenciaDaFicha({ ...props, agendaOn, bloqueado });
  const { presencas, hojeDia, modalities = [], appUser } = props;

  return (
    <section ref={raiz} aria-label="Frequência">
      <p role="status" className={cn('mb-5 text-[15px]', msg?.erro ? 'font-medium text-grave-texto' : 'text-muted-foreground', !msg && 'sr-only')}>{msg?.texto ?? ''}</p>

      <div className="grid gap-x-14 gap-y-9 lg:grid-cols-[minmax(0,1fr)_300px]">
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
              <div className="flex flex-wrap items-center gap-x-1 gap-y-1">
                <h3 ref={tituloRef} tabIndex={-1} aria-live="polite" className={cn('mr-auto min-w-0 text-[17px] font-semibold tracking-tight', TITULO_QUE_RECEBE_FOCO)}>{titulo}</h3>
                {alvo && (
                  <Button variant="ghost" className={cn('max-sm:order-last max-sm:-ml-2.5', TOQUE)} onClick={irParaAlvo}>
                    Ir para a última presença ({dataCurta(alvo, hojeDia)})
                  </Button>
                )}
                <Seta rotulo="Mês anterior" desligada={!temAntes && visto <= hojeMes} onClick={() => irPara(mesAntes(visto, 1))}><ChevronLeft aria-hidden="true" /></Seta>
                <Seta rotulo="Próximo mês" desligada={visto >= ultimoMes} onClick={() => irPara(mesAntes(visto, -1))}><ChevronRight aria-hidden="true" /></Seta>
              </div>

              <div key={visto} className={cn('mt-3', (entrada === 'frente' || entrada === 'tras') && ENTRA_MES[entrada])}>
                <CalendarioDaFicha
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

              <LegendaDoCalendario comAgenda={agendaOn} semVir={Boolean(cartao.semVirDesde)} comEquipe={equipe.size > 0} />

              {nada && aulasPorDia.size === 0 && <p className="mt-3 text-[15px] text-muted-foreground">Nenhuma presença registrada nestes meses.</p>}
            </div>
          )}

          {presencas.erro ? (
            <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1 text-[15px]">
              <span className="text-grave-texto">Não deu para ler as presenças.</span>
              <Button variant="secondary" className={TOQUE} onClick={presencas.tentarDeNovo}>Tentar de novo</Button>
            </div>
          ) : presencas.carregando && (
            <p className="mt-4 text-[14px] text-muted-foreground" role="status">Carregando as presenças…</p>
          )}
        </div>

        <div className="flex min-w-0 flex-col gap-9">
          <div>
            <div data-slot="presencas-estado" data-assunto={cartao.tipo === 'falta' ? 'grave' : ASSUNTO[tomDe(cartao)]} className="rounded-3xl bg-tinta px-5 py-4">
              <h3 className="text-[17px] font-semibold tracking-tight text-assunto-texto">{cartao.titulo}</h3>
              {cartao.texto && <p className="mt-1 text-[15px] leading-snug">{cartao.texto}</p>}
              {cartao.medido && <p className={cn('mt-1', NOTA)}>{cartao.medido}</p>}
              {cartao.numeros && (
                <dl className="mt-3 grid grid-cols-3 gap-2">
                  {cartao.numeros.map(([rotulo, valor]) => (
                    <div key={rotulo} className="flex flex-col">
                      <dt className="text-[13px] leading-tight text-muted-foreground">{rotulo}</dt>
                      <dd className="mt-auto pt-0.5 text-[20px] font-semibold tracking-tight tabular-nums">{valor}</dd>
                    </div>
                  ))}
                </dl>
              )}
            </div>

            <dl className="mt-3 divide-y divide-border">
              <Fato nome="Última presença">
                {ult ? (ha === 0 ? 'Hoje' : dataCurta(ult, hojeDia)) : 'Nenhuma'}
                {ha > 0 && <span className="block text-[13px] text-muted-foreground">há {ha} {ha === 1 ? 'dia' : 'dias'}</span>}
              </Fato>
              <Fato nome="Nos últimos 30 dias">{em30} {em30 === 1 ? 'vez' : 'vezes'}</Fato>
              {faltas != null && <Fato nome="Faltas em aula marcada">{faltas} <span className="text-[13px] text-muted-foreground">em 30 dias</span></Fato>}
              <Fato nome="Dias que costuma vir">{costuma.length ? costuma.map(capital).join(', ') : 'Sem um padrão'}</Fato>
              {horario && <Fato nome="Horário que costuma vir">{horario}</Fato>}
            </dl>
          </div>

          {agendaOn && (
            agendaErro ? (
              <p className="text-[15px] text-grave-texto">Não deu para carregar as aulas. Recarregue a página.</p>
            ) : !agendaPronta ? (
              <p className="text-[15px] text-muted-foreground">Carregando as aulas…</p>
            ) : (
              <>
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
                  <p key={c.id} className={NOTA}>
                    {c.planName && <b className="mr-1 font-medium text-foreground">{`${c.planName}.`}</b>}
                    Este contrato não tem regra de agenda.
                    {podeContratos && (
                      <>
                        {' '}
                        <AppLink to={hrefFor(appUser?.tenantId, 'settings', { sub: 'contratos' })} className="rounded font-medium text-foreground underline underline-offset-4 outline-none focus-visible:anel-foco">
                          Abrir Contratos
                        </AppLink>
                      </>
                    )}
                  </p>
                ))}
              </>
            )
          )}
        </div>
      </div>
    </section>
  );
}

// O que o contrato diz e que impede (ou adia) o horário fixo.
function avisoDoContrato(r) {
  switch (r?.situacao) {
    case CONTRACT_STATUS.TRANCADO: return 'Contrato trancado. O horário fixo volta a ser possível quando ele for reativado.';
    case CONTRACT_STATUS.VENCIDO: return `Contrato vencido em ${ddmm(diaEmBrasilia(r.contrato.endsAt))}.`;
    case CONTRACT_STATUS.CANCELADO: return 'Contrato cancelado.';
    case CONTRACT_STATUS.AGENDADO: return `O contrato começa em ${ddmm(diaEmBrasilia(r.contrato.startsAt))}.`;
    default: return null;
  }
}

// O plano do aluno numa modalidade: a semana contra o contrato, os horários
// fixos (com Tirar e Pôr) e a reposição.
function PlanoDaModalidade({
  mod, nome, r, limite, uso, trancado, meus, gradeDe, falta, podeFixo, podePor, bloqueado, aberto, escolhidas, limiteDaEscolha, tirando, gravando, ocupado, saldo, explicarPerdido,
  onTirarAbrir, onTirarManter, onTirar, onPorAbrir, onPorCancelar, onTirarDaEscolha, onPor,
}) {
  const conta = trancado ? 'Trancado' : limite ? `${uso} de ${limite}` : plural(uso, 'aula', 'aulas');
  const aviso = avisoDoContrato(r);
  return (
    <div data-modalidade={mod} aria-label={`Plano do aluno: ${nome}`} role="group" className="flex flex-col gap-6">
      <div>
        <div className="flex items-baseline justify-between gap-3" data-semana={mod}>
          <Titulo as="h3">{`${nome} esta semana`}</Titulo>
          <span className="shrink-0 text-[17px] font-semibold tracking-tight tabular-nums">{conta}</span>
        </div>
        {limite > 0 && !trancado && (
          <div className="mt-2.5 flex gap-1" aria-hidden="true">
            {Array.from({ length: limite }, (_, i) => <span key={i} className={cn('h-2 flex-1 rounded-full', i < uso ? 'bg-primary' : 'bg-muted')} />)}
          </div>
        )}
        <p className={cn('mt-2', NOTA)}>
          {r ? `${plural(r.regra.aulasSemana, 'aula', 'aulas')} por semana${r.contrato.planName ? ` no ${r.contrato.planName}` : ''}.` : 'Sem regra de agenda no contrato.'}
        </p>
      </div>

      <div>
        <h4 data-fixos={mod} tabIndex={-1} className={cn(ROTULO, 'outline-none')}>Horários fixos</h4>
        {meus.length === 0 && <p className={cn('mt-1', NOTA)}>Nenhum horário fixo.</p>}
        {meus.length > 0 && (
          <ul className="mt-1.5 divide-y divide-border border-y">
            {meus.map((f) => {
              const k = `${f.gradeId}|${f.horarioId}`;
              const quando = `${DIA_NOME(f.diaSemana).toLowerCase()} às ${f.inicio}`;
              return (
                <li key={k} className="py-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="min-w-0">
                      <span className="flex flex-wrap items-center gap-x-2 text-[15px] font-medium">
                        {`${DIA_NOME(f.diaSemana)} ${f.inicio}`}
                        {trancado && <span data-assunto="atencao" className="rounded-full bg-tinta-forte px-2 text-[13px] text-assunto-texto">Trancado</span>}
                      </span>
                      <small className="block text-[13px] text-muted-foreground">
                        {[gradeDe(f.gradeId)?.professorName, f.desde ? `desde ${ddmm(f.desde)}` : null, f.ativa ? null : 'grade desligada'].filter(Boolean).join(' · ') || nome}
                      </small>
                    </span>
                    {podeFixo && tirando !== k && (
                      <Button variant="ghost" className={cn('-mr-2 text-muted-foreground', TOQUE)} data-tirar={k} aria-label={`Tirar o horário fixo de ${quando}`} onClick={() => onTirarAbrir(k)}>Tirar</Button>
                    )}
                  </div>
                  {podeFixo && tirando === k && (
                    <div className="mt-2">
                      <b className="block text-[15px] font-medium">{`Tirar o horário fixo de ${quando}?`}</b>
                      <small className={cn('block', NOTA)}>O aluno sai das próximas aulas deste horário.</small>
                      <span className="mt-2.5 flex flex-wrap gap-2">
                        <Button autoFocus variant="secondary" className={TOQUE} onClick={() => onTirarManter(k)}>Manter</Button>
                        <Button variant="destructive" className={TOQUE} aria-disabled={ocupado} onClick={() => onTirar(f)}>{gravando ? 'Tirando…' : 'Tirar o horário'}</Button>
                      </span>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}

        {aviso && <p className={cn('mt-2', NOTA)}>{aviso}</p>}
        {bloqueado && <p className="mt-2 text-[14px] leading-snug font-medium text-grave-texto">{`${bloqueado}. Não dá para pôr horário fixo.`}</p>}

        {podePor && !aberto && (
          <>
            <Button size="lg" variant="secondary" data-por={mod} onClick={onPorAbrir} className={cn('mt-3', TOQUE)}>+ Pôr horário fixo</Button>
            {falta > 0 && (
              <p className="mt-2 text-[14px] leading-snug text-atencao-texto">
                {`Falta ${plural(falta, 'horário fixo', 'horários fixos')} para chegar às ${plural(r.regra.aulasSemana, 'aula', 'aulas')} do contrato.`}
              </p>
            )}
          </>
        )}

        {aberto && (
          <div data-escolha={mod} data-assunto="laranja" className="mt-3 rounded-3xl bg-tinta p-4">
            <div className="flex items-baseline justify-between gap-2">
              <p data-escolhidos={mod} tabIndex={-1} className={cn(ROTULO, TITULO_QUE_RECEBE_FOCO)}>{limiteDaEscolha > 1 ? 'Novos horários fixos' : 'Novo horário fixo'}</p>
              {limiteDaEscolha > 1 && <span className="text-[14px] text-muted-foreground tabular-nums">{`${escolhidas.length} de ${limiteDaEscolha}`}</span>}
            </div>
            {escolhidas.length > 0 ? (
              <>
                <ul className="mt-1 divide-y divide-border">
                  {escolhidas.map((o) => (
                    <li key={o.key} className="flex items-start justify-between gap-2 py-2.5 animate-in fade-in-0 slide-in-from-top-1 duration-200">
                      <span className="min-w-0">
                        <b className="block text-[15px] font-medium">{`${DIA_NOME(o.h.diaSemana)}, ${o.h.inicio}`}</b>
                        <small className="block text-[13px] text-muted-foreground">{[o.g.name, o.g.professorName, plural(o.vagas, 'vaga de fixo', 'vagas de fixo')].filter(Boolean).join(' · ')}</small>
                        <small className="block text-[13px]">{`Toda semana, a partir de ${ddmm(o.desde)}`}</small>
                      </span>
                      <Button size="icon" variant="ghost" className="-mr-1.5 pointer-coarse:size-11" aria-label={`Tirar da escolha: ${DIA_NOME(o.h.diaSemana).toLowerCase()} às ${o.h.inicio}`} onClick={() => onTirarDaEscolha(o.key)}>
                        <X aria-hidden="true" />
                      </Button>
                    </li>
                  ))}
                </ul>
                {r && escolhidas.length === falta && (
                  <p className="mt-2 text-[14px] leading-snug">{`Com ${escolhidas.length === 1 ? 'ele' : 'eles'}, o contrato fecha as ${plural(r.regra.aulasSemana, 'aula', 'aulas')} por semana.`}</p>
                )}
              </>
            ) : (
              <p className={cn('mt-1', NOTA)}>
                {limiteDaEscolha > 1
                  ? `Escolha até ${limiteDaEscolha} aulas no quadro. O número de cada aula é quantas vagas de fixo sobram.`
                  : 'Escolha uma aula no quadro. O número de cada aula é quantas vagas de fixo sobram.'}
              </p>
            )}
            <div className="mt-3 flex flex-wrap gap-2">
              <Button size="lg" className={TOQUE} aria-disabled={gravando || !escolhidas.length || undefined} onClick={onPor}>
                {gravando ? 'Gravando…' : escolhidas.length > 1 ? `Pôr ${escolhidas.length} horários fixos` : 'Pôr horário fixo'}
              </Button>
              <Button size="lg" variant="ghost" className={TOQUE} onClick={onPorCancelar}>Cancelar</Button>
            </div>
          </div>
        )}
      </div>

      {saldo && (
        <div data-reposicao={mod}>
          <h4 className={ROTULO}>Reposição</h4>
          <p className="mt-1 text-[15px] leading-snug">{textoDoSaldo(saldo)}</p>
          {saldo.livres.length > 0 && (
            <ul className="mt-1.5 flex flex-col gap-1">
              {saldo.livres.map((c) => (
                <li key={`${c.chave}-${c.tipo}`} className={NOTA}>
                  {textoDoCredito(c)}
                  {c.tipo !== 'aluno' && <small className="block text-[13px]">Não conta nas reposições do período.</small>}
                </li>
              ))}
            </ul>
          )}
          {saldo.futuros.length > 0 && (
            <p className={cn('mt-1.5', NOTA)}>
              {`Mais ${saldo.futuros.length === 1 ? '1 crédito' : `${saldo.futuros.length} créditos`} a partir de ${ddmm(saldo.futuros[0].dia)}.`}
            </p>
          )}
          {saldo.perdidos.map((c) => {
            const a = explicarPerdido(c);
            return (
              <p key={`p-${c.chave}-${c.tipo}`} className={cn('mt-1.5', NOTA)}>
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

// As vagas de fixo da semana, no quadro da Agenda. O clique escolhe até `limite`
// e o segundo clique tira; quem confirma é a lateral.
function QuadroDeFixos({ mod, nome, grades, opcoes, modalities, hoje, escolhidas, limite, professor, onProfessor, onEscolher, onVoltar }) {
  const porKey = new Map(opcoes.map((o) => [o.key, o]));
  const professores = [...new Set(grades.map((g) => g.professorName).filter(Boolean))].sort((a, b) => a.localeCompare(b));
  const vistas = professor ? grades.filter((g) => g.professorName === professor) : grades;
  return (
    <div>
      <div className="flex flex-wrap items-start gap-x-4 gap-y-2">
        <div className="min-w-0 flex-1 basis-72">
          <h3 data-foco="quadro" tabIndex={-1} className={cn('text-[17px] font-semibold tracking-tight', TITULO_QUE_RECEBE_FOCO)}>{`Escolher horário fixo de ${nome}`}</h3>
          <p className={NOTA}>{limite > 1 ? `Clique nas aulas para escolher até ${limite}, e de novo para tirar.` : 'Clique numa aula para escolher.'}</p>
        </div>
        <Button variant="secondary" className={TOQUE} onClick={onVoltar}><ChevronLeft aria-hidden="true" />Voltar ao calendário</Button>
      </div>
      {professores.length > 1 && (
        <div role="group" aria-label="Professor" className="mt-3 flex flex-wrap gap-1.5">
          {[null, ...professores].map((p) => (
            <Button key={p ?? 'todos'} variant={professor === p ? 'secondary' : 'ghost'} aria-pressed={professor === p} className={cn('rounded-full', TOQUE)} onClick={() => onProfessor(p)}>
              {p ?? 'Todos os professores'}
            </Button>
          ))}
        </div>
      )}
      <div className="mt-4">
        {vistas.length === 0 ? (
          <p className="text-[15px] text-muted-foreground">Nenhuma grade ativa desta modalidade.</p>
        ) : (
          <QuadroSemana
            grades={vistas}
            modalities={modalities}
            datas={diasDaSemana(segundaDe(hoje)).map((d) => d.dia)}
            infoDaAula={infoDoQuadroDeFixos({ opcoes, escolhidas })}
            onAula={(g, x) => { const o = porKey.get(`${g.id}|${x.id}`); if (o) onEscolher(o); }}
            legenda={false}
          />
        )}
      </div>
      <p className="mt-3 text-[13px] text-muted-foreground" data-quadro-de={mod}>
        O número é quantas vagas de fixo sobram. A aula escura não tem vaga, e a vazada já é horário fixo do aluno.
      </p>
    </div>
  );
}

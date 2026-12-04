// A aba Frequência da ficha do cliente: as antigas abas Presenças e Aulas numa
// só (proposta A, escolhida pelo Johnny em 03/12/2026). À esquerda, um
// calendário só, com passado e futuro: a presença de cada dia (catraca e agenda
// da Next Fit), as aulas da agenda do STRONIX e o que a equipe fez, no mesmo
// balão. À direita, o estado (falta, risco ou em dia), o plano do aluno (a
// semana contra o contrato, os horários fixos com Tirar e Pôr horário, e a
// reposição) e os fatos. O "Pôr horário" troca o calendário pelo quadro da
// semana da Agenda, com as vagas de fixo de cada aula.
//
// Só muda a tela: as regras e as gravações são as da Agenda (lib/agenda/) e as
// contas da presença são as de lib/faltosos/fichaPresencas.js. O plano do aluno
// e as aulas só aparecem com contrato com regra de agenda (`agendaOn`), e as
// três leituras da Agenda rodam só com a aba aberta e param com a pausa por
// inatividade.
import { useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { cn } from '@/lib/utils';
import { ACTIONS, can } from '../../../lib/acesso.js';
import { canAccess, hrefFor } from '../../../lib/routes.js';
import {
  celulasDoMes, costumaVir, equipePorDia, estadoDaAba, horarioQueCostuma, juntarDias, mesAntes, presencasEm30, ultimaPresenca,
} from '../../../lib/faltosos/fichaPresencas.js';
import { dataCurta, ddmm, diaEmBrasilia, diaValido, diasEntre, hojeEmBrasilia, maiorDia, mesDoDia } from '../../../lib/faltosos/dias.js';
import { DIAS_DA_SEMANA } from '../../../lib/agenda/grades.js';
import { aulasDaSemana, diasDaSemana, fixosVigentes, segundaDe } from '../../../lib/agenda/semana.js';
import {
  avisoDePrazo, contratoDoDia, contratosDaAgenda, fixosDoAluno, foraDaAgenda, PERMITE_POR_FIXO, proximoDiaDoHorario,
  situacaoParaFixo, usoNaSemana, vagasDeFixo,
} from '../../../lib/agenda/aluno.js';
import { FILA_FALHOU, filaAberta, quemSobe } from '../../../lib/agenda/fila.js';
import { contaNaSemana, saldoDeReposicao, textoDoCredito, textoDoSaldo } from '../../../lib/agenda/reposicao.js';
import { aulasDoMes, faltasEm30 } from '../../../lib/agenda/frequencia.js';
import { CONTRACT_STATUS } from '../../../lib/contracts.js';
import { cancelarReserva, porFixo, tirarFixo } from '../../../lib/agenda/agendaWrites.js';
import { aulasDoAluno, aulasGravadasDaSemana, aulasGravadasDoHorario } from '../../../lib/agenda/aulasGravadas.js';
import { erroConhecido, fraseDoErro } from '../../../lib/agenda/errosDaAgenda.js';
import { useGrades } from '../../../hooks/useGrades.js';
import { useFixos } from '../../../hooks/useFixos.js';
import { useAulasDoAluno } from '../../../hooks/useAulasDoAluno.js';
import { useFrozenWhileIdle, useMinuteClock } from '../../../hooks/useMinuteClock.js';
import { AppLink } from '../../nav/AppLink.jsx';
import { Skeleton } from '../../ui/Skeleton.jsx';
import { SettingsBtn } from '../../../views/settings/settingsBits.jsx';
import { QuadroSemana } from '../../../views/agenda/QuadroSemana.jsx';
import { CalendarioFrequencia, LegendaDaFrequencia } from './CalendarioFrequencia.jsx';

const lista = (v) => (Array.isArray(v) ? v : []);
const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;
const capital = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const DIA_NOME = (ds) => DIAS_DA_SEMANA.find((d) => d.id === Number(ds))?.nome ?? '';
const diaSemanaDe = (dia) => (diasEntre(segundaDe(dia), dia) ?? 0) + 1;
const quando = (dia, inicio) => `${DIA_NOME(diaSemanaDe(dia))}, ${ddmm(dia)} às ${inicio}`;
const diaCurto = (dia) => `${DIA_NOME(diaSemanaDe(dia)).toLowerCase()}, ${ddmm(dia)}`;
const comArtigo = (dia) => `${diaSemanaDe(dia) >= 6 ? 'o' : 'a'} ${diaCurto(dia)}`;
const ehDoAluno = (leadId) => (r) => r?.leadId === leadId;
const maior = (a, b) => (a && b && a > b ? a : b || a);
const BLOCO = 'border-t border-border pt-3.5 mt-3.5';
const ROTULO = 'text-[12.5px] font-semibold text-slate-600 dark:text-slate-300';

const TOM = {
  rose: { caixa: 'bg-rose-50 dark:bg-rose-500/10', titulo: 'text-rose-700 dark:text-rose-300' },
  amber: { caixa: 'bg-amber-50 dark:bg-amber-500/10', titulo: 'text-amber-800 dark:text-amber-300' },
  emerald: { caixa: 'bg-emerald-50 dark:bg-emerald-500/10', titulo: 'text-emerald-700 dark:text-emerald-300' },
  slate: { caixa: 'bg-slate-100 dark:bg-white/[0.05]', titulo: 'text-slate-800 dark:text-slate-100' },
};
const tomDe = (e) => (e.tipo === 'falta' ? (e.urgente ? 'rose' : 'amber')
  : e.tipo === 'risco' ? (e.nivel === 'alto' ? 'rose' : 'amber')
    : e.tipo === 'ok' ? 'emerald' : 'slate');

// A aula da semana do crédito que tomou o lugar dele: a primeira que conta e não
// é reposição depois do dia do crédito (ou, sem ela, a última da semana).
function quemOcupou({ c, leadId, modalidadeId, grades, fixos, docs, foraDe }) {
  const segunda = segundaDe(c.dia);
  const daSemana = aulasDaSemana({ grades, fixos, docs: docs.filter((d) => segundaDe(d?.dia) === segunda), segunda, foraDe, foraNoPassado: true })
    .filter((a) => a.modalidadeId === modalidadeId && a.status !== 'cancelada'
      && a.reservas.some((r) => ehDoAluno(leadId)(r) && !r.fora && r.origem !== 'reposicao' && contaNaSemana(r)));
  const depois = daSemana.find((a) => a.dia > c.dia || (a.dia === c.dia && String(a.inicio) > String(c.inicio)));
  return depois ?? daSemana[daSemana.length - 1] ?? null;
}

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

export function FrequenciaTab({
  estado, risco = null, presencas, hojeDia, mes = null, onMes, clienteSince = null, ultimoDia = null, interacoes = [], usuarios = [], onVerNaLinha = null,
  agendaOn = false, db, appUser, lead, contratos = [], planos = [], modalities = [], listenersActive = true,
}) {
  const leadId = lead?.id;
  const agora = useFrozenWhileIdle(useMinuteClock(), listenersActive);
  const agoraT = agora.getTime();
  const hoje = hojeEmBrasilia(agora);
  const lendo = listenersActive && agendaOn;
  const { grades, erro: erroGrades } = useGrades({ db, active: lendo });
  const { fixos, erro: erroFixos } = useFixos({ db, active: lendo });
  const { aulas: docs, erro: erroAulas } = useAulasDoAluno({ db, leadId, active: lendo });

  const [escolhido, setEscolhido] = useState(null); // o dia com o balão aberto
  const [msg, setMsg] = useState(null);
  const [gravando, setGravando] = useState(false);
  const [porEm, setPorEm] = useState(null); // a modalidade com o quadro de vagas aberto
  const [horaEsc, setHoraEsc] = useState(null); // `${gradeId}|${horarioId}`
  const [professorEsc, setProfessorEsc] = useState(null);
  const [desdeLotada, setDesdeLotada] = useState({}); // a data seguinte depois do AULA_LOTADA
  const [tirando, setTirando] = useState(null);
  const [cancelando, setCancelando] = useState(null);
  const raiz = useRef(null);
  const tituloRef = useRef(null);

  // ----- Presença -----
  const dias = useMemo(() => juntarDias(presencas.docs), [presencas.docs]);
  const equipe = useMemo(() => equipePorDia(interacoes, usuarios), [interacoes, usuarios]);
  const hojeMes = hojeDia.slice(0, 7);
  // Com agenda, o calendário vai até o mês que vem, por causa das aulas marcadas.
  const ultimoMes = agendaOn ? mesAntes(hojeMes, -1) : hojeMes;
  const visto = mes && mes !== hojeMes && mes <= ultimoMes ? mes : hojeMes;
  const cartao = estadoDaAba({ estado, risco, dias, hojeDia, clienteSince });
  const tom = TOM[tomDe(cartao)];
  const ult = maiorDia(ultimaPresenca(dias, estado), ultimoDia);
  const ha = ult ? diasEntre(ult, hojeDia) : null;
  const em30 = presencasEm30(dias, hojeDia);
  const costuma = costumaVir(dias, hojeDia);
  const horario = horarioQueCostuma(dias, hojeDia);
  // A seta para trás vale enquanto há mês mais velho com presença já lido (a
  // ficha lê três meses além do mostrado) ou presença conhecida (o estado do
  // faltoso e o resumo do lead) mais velha que a janela lida, que a seta
  // alcança um mês por clique. O atalho leva direto à mais nova dessas.
  const lidos = new Set(presencas.meses || []);
  const fora = [estado?.ultimaPresenca, ultimoDia].filter((d) => diaValido(d) && mesDoDia(d) < visto && !lidos.has(mesDoDia(d)));
  const alvo = maiorDia(...fora);
  // Com agenda, a aula gravada de um mês mais velho também deixa voltar.
  const temAntes = (presencas.comDoc || []).some((m) => m < visto) || fora.length > 0
    || (agendaOn && lista(docs).some((d) => diaValido(d?.dia) && mesDoDia(d.dia) < visto));
  const { titulo } = celulasDoMes(visto, dias, { hojeDia });
  const nada = !presencas.carregando && !presencas.erro && dias.size === 0;

  const irPara = (m) => {
    setEscolhido(null);
    onMes?.(m === hojeMes ? null : m);
  };
  const irParaAlvo = () => {
    irPara(mesDoDia(alvo));
    setTimeout(() => tituloRef.current?.focus(), 0);
  };

  // ----- Agenda -----
  const agendaPronta = agendaOn && grades !== null && fixos !== null && docs !== null;
  const agendaErro = agendaOn && Boolean(erroGrades || erroFixos || erroAulas);
  const podeFixo = can(appUser, ACTIONS.AGENDA_FIXO);
  const podeMarcar = can(appUser, ACTIONS.AGENDA_MARCAR);
  const podeContratos = can(appUser, ACTIONS.CFG_CONTRATOS) && canAccess('settings', appUser);
  const nomeMod = (id) => modalities.find((m) => m.id === id)?.name || 'Sem modalidade';
  // A ficha só abre com os contratos da academia carregados, então o foraDe vale aqui.
  const foraDe = foraDaAgenda({ contratos, planos });
  const { porDia: aulasPorDia, porChave } = agendaPronta && !agendaErro
    ? aulasDoMes({ leadId, grades, fixos, docs, mes: visto, agora, foraDe })
    : { porDia: new Map(), porChave: new Map() };

  const gradeDe = (id) => lista(grades).find((g) => g.id === id) ?? null;
  const focar = (sel) => setTimeout(() => raiz.current?.querySelector(sel)?.focus(), 0);

  async function gravar(fn, ok, onErr) {
    if (gravando) return;
    setGravando(true);
    setMsg(null);
    try {
      await fn();
      ok();
    } catch (err) {
      if (!erroConhecido(err)) console.error(err);
      onErr?.(err);
      setMsg({ texto: fraseDoErro(err), erro: true });
    } finally {
      setGravando(false);
    }
  }

  // A regra de cada modalidade vem do primeiro contrato que a tem (o que vale
  // hoje, depois o trancado, o agendado e os que acabaram). O fixo de uma
  // modalidade que saiu do contrato também aparece, para poder ser tirado.
  const doContrato = agendaPronta ? contratosDaAgenda({ contratos, planos, leadId, agora }) : [];
  const regras = new Map();
  doContrato.forEach(({ contrato, situacao, regras: r }) => Object.entries(r).forEach(([id, regra]) => { if (!regras.has(id)) regras.set(id, { regra, contrato, situacao }); }));
  const semRegra = doContrato
    .filter((x) => Object.keys(x.regras).length === 0 && (PERMITE_POR_FIXO.has(x.situacao) || x.situacao === CONTRACT_STATUS.TRANCADO))
    .map((x) => x.contrato);
  const meusFixos = agendaPronta ? fixosDoAluno({ fixos, grades, leadId }) : {};
  const mods = [...regras.keys(), ...Object.keys(meusFixos).filter((id) => !regras.has(id))];
  const segunda = segundaDe(hoje);
  const daSemana = agendaPronta ? aulasDaSemana({ grades, fixos, docs, segunda, agora, foraDe }) : [];
  const trancadoHoje = (mod) => foraDe(leadId, mod, hoje) === 'trancado';
  // O fixo sem contrato no início não segura a vaga de fixo (decisão 8 do PR 3), como na gaveta.
  const semContratoNo = (g, h, desde) => fixosVigentes(lista(fixos).find((f) => f.gradeId === g.id && f.horarioId === h.id))
    .filter((a) => foraDe(a.leadId, g.modalidadeId, desde) === 'sem-contrato').map((a) => a.leadId);
  const foraDaAula = (aula) => Object.fromEntries(aula.reservas.filter((r) => r?.status === 'marcada' && r.fora).map((r) => [r.leadId, r.fora]));

  // O `desde` do Pôr: a próxima aula do horário a partir de hoje ou, com o
  // contrato agendado, a partir do início dele.
  const desdeDe = (mod, h, instante) => {
    const r = regras.get(mod);
    const aPartirDe = r?.situacao === CONTRACT_STATUS.AGENDADO ? diaEmBrasilia(r.contrato.startsAt) : null;
    return proximoDiaDoHorario({ horario: h, hoje: hojeEmBrasilia(instante), agora: instante, aPartirDe });
  };

  const fecharEscolha = () => { setPorEm(null); setHoraEsc(null); setProfessorEsc(null); setDesdeLotada({}); };
  const abrirEscolha = (mod) => {
    setMsg(null);
    fecharEscolha();
    setEscolhido(null);
    setPorEm(mod);
    focar('[data-foco="quadro"]');
  };
  const voltarAoCalendario = (mod) => {
    fecharEscolha();
    focar(`[data-por="${mod}"]`);
  };

  // As aulas da modalidade na semana, com a situação de cada uma para o fixo.
  function opcoesDe(mod) {
    if (!agendaPronta) return [];
    return lista(grades)
      .filter((g) => g.ativo !== false && g.modalidadeId === mod)
      .flatMap((g) => lista(g.horarios).filter(Boolean).map((h) => {
        const key = `${g.id}|${h.id}`;
        const desde = maior(desdeLotada[key], desdeDe(mod, h, agora));
        const sit = situacaoParaFixo({ aluno: { leadId }, grade: g, horario: h, fixos, grades, contratos, planos, desde, modalities, foraDe });
        const vagas = vagasDeFixo({ horario: h, fixosDoc: lista(fixos).find((f) => f.gradeId === g.id && f.horarioId === h.id), semContrato: semContratoNo(g, h, desde) });
        return { key, g, h, desde, sit, vagas };
      }));
  }

  function por(mod, o) {
    if (!o?.sit.pode || gravando) return;
    // O `desde` e a situação são refeitos no clique: a tela pode ter ficado
    // aberta até a aula do horário começar.
    const desde = maior(desdeLotada[o.key], desdeDe(mod, o.h, new Date()));
    if (desde !== o.desde) {
      const sit = situacaoParaFixo({ aluno: { leadId }, grade: o.g, horario: o.h, fixos, grades, contratos, planos, desde, modalities, foraDe });
      if (!sit.pode) { setMsg({ texto: `${sit.texto}.`, erro: true }); return; }
    }
    gravar(async () => {
      const aulasGravadas = await aulasGravadasDoHorario({ db, gradeId: o.g.id, horarioId: o.h.id, desde });
      await porFixo({ db, appUser, grade: o.g, horario: o.h, aluno: { leadId, nome: lead.name ?? null }, desde, aulasGravadas, modalidadeNome: nomeMod(mod), semContrato: semContratoNo(o.g, o.h, desde) });
    }, () => {
      fecharEscolha();
      setMsg({ texto: `Horário fixo posto: ${DIA_NOME(o.h.diaSemana).toLowerCase()} às ${o.h.inicio}, a partir de ${ddmm(desde)}.` });
      focar(`[data-por="${mod}"]`);
    }, (err) => {
      if (err?.code === 'AULA_LOTADA') setDesdeLotada((m) => ({ ...m, [o.key]: err.proximoDia }));
    });
  }

  function tirar(f) {
    const grade = gradeDe(f.gradeId);
    const horario = lista(grade?.horarios).find((h) => h?.id === f.horarioId);
    if (!grade || !horario) return;
    gravar(
      () => tirarFixo({ db, appUser, grade, horario, leadId, modalidadeNome: nomeMod(f.modalidadeId) }),
      () => {
        setTirando(null);
        setMsg({ texto: `Horário fixo retirado: ${DIA_NOME(f.diaSemana).toLowerCase()} às ${f.inicio}.` });
        focar(`[data-fixos="${f.modalidadeId}"]`);
      },
    );
  }

  function cancelar(chave) {
    const aula = porChave.get(chave);
    if (!aula || gravando) return;
    // O prazo é conferido no instante do clique; o relógio do minuto só exibe.
    const instante = new Date();
    const { noPrazo } = avisoDePrazo({ aula, agora: instante, acao: 'cancelar' });
    let subiu = null;
    let filaFalhou = false;
    gravar(
      async () => {
        // Com fila, quem sobe sai da mesma conta da gaveta, sobre as aulas da
        // semana da aula (lidas agora, porque a aba só tem as do aluno).
        let promover = [];
        if (aula.fila.length > 0 && filaAberta({ aula, agora: instante })) {
          const daSemanaDaAula = aulasDaSemana({ grades, fixos, docs: await aulasGravadasDaSemana({ db, segunda: segundaDe(aula.dia) }), segunda: segundaDe(aula.dia), agora: instante, foraDe });
          ({ promover, falhou: filaFalhou } = await quemSobe({
            aula, contratos, planos, aulas: daSemanaDaAula, modalities, sai: leadId,
            lerSaldo: async (id) => saldoDeReposicao({ leadId: id, modalidadeId: aula.modalidadeId, dia: aula.dia, contratos, planos, docs: await aulasDoAluno({ db, leadId: id }), grades, fixos }),
          }));
        }
        subiu = (await cancelarReserva({ db, appUser, aula, grade: gradeDe(aula.gradeId), leadId, noPrazo, agora: instante, promover, fora: foraDaAula(aula) }))?.subiu ?? null;
      },
      () => {
        setCancelando(null);
        setEscolhido(null);
        const daFila = subiu ? ` ${String(subiu.nome || 'Um aluno').trim().split(/\s+/)[0]} saiu da fila e entrou na aula.`
          : filaFalhou ? ` ${FILA_FALHOU}` : '';
        setMsg({ texto: `Aula de ${quando(aula.dia, aula.inicio)} cancelada.${daFila}` });
      },
    );
  }

  const avisoDoCancelar = cancelando && porChave.get(cancelando)
    ? avisoDePrazo({ aula: porChave.get(cancelando), agora: agoraT, acao: 'cancelar' })
    : null;
  const controleDoCancelar = podeMarcar ? {
    pode: (chave) => porChave.has(chave),
    aberto: cancelando,
    abrir: (chave) => { setMsg(null); setCancelando(chave); },
    fechar: () => setCancelando(null),
    confirmar: cancelar,
    aviso: avisoDoCancelar && !avisoDoCancelar.noPrazo ? avisoDoCancelar.texto : null,
    gravando,
  } : null;

  const faltas = agendaPronta ? faltasEm30({ docs, leadId, hojeDia }) : null;
  const ocupado = gravando || undefined;
  const opcoes = porEm ? opcoesDe(porEm) : [];
  const escolhida = opcoes.find((o) => o.key === horaEsc && o.sit.pode) ?? null;

  return (
    <section ref={raiz} className="rounded-2xl border border-border bg-card shadow-card" aria-label="Frequência">
      <p role="status" className={cn('px-5 pt-4 text-[12.5px] sm:px-6', msg?.erro ? 'font-semibold text-rose-600 dark:text-rose-400' : 'text-muted-foreground', !msg && 'sr-only')}>{msg?.texto ?? ''}</p>
      <div className="grid gap-8 p-5 sm:p-6 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="min-w-0">
          {porEm ? (
            <QuadroDeFixos
              mod={porEm}
              nome={nomeMod(porEm)}
              grades={lista(grades).filter((g) => g.ativo !== false && g.modalidadeId === porEm)}
              opcoes={opcoes}
              modalities={modalities}
              hoje={hoje}
              escolhida={escolhida}
              professor={professorEsc}
              onProfessor={setProfessorEsc}
              onEscolher={(o) => {
                if (o.sit.pode) { setHoraEsc(o.key); setMsg(null); return; }
                setMsg({ texto: `${DIA_NOME(o.h.diaSemana)} ${o.h.inicio}: ${o.sit.motivo === 'sem-vaga' ? 'sem vaga de fixo' : o.sit.texto.charAt(0).toLowerCase() + o.sit.texto.slice(1)}.`, erro: true });
              }}
              onVoltar={() => voltarAoCalendario(porEm)}
            />
          ) : (
            <>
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

              <LegendaDaFrequencia comAgenda={agendaOn} semVir={Boolean(cartao.semVirDesde)} comEquipe={equipe.size > 0} />

              {nada && aulasPorDia.size === 0 && <p className="mt-3 text-[13.5px] text-muted-foreground">Nenhuma presença registrada nestes meses.</p>}

              <p className="mt-3 text-[12.5px] text-muted-foreground">
                {agendaOn ? 'Escolha um dia para ver como o aluno veio, as aulas e o que a equipe fez.' : 'Escolha um dia para ver como o aluno veio e o que a equipe fez.'}
              </p>
            </>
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
                {mods.map((mod) => {
                  const r = regras.get(mod);
                  // A regra é a do contrato que vale hoje na modalidade, como no marcar.
                  const limite = contratoDoDia({ contratos, planos, leadId, modalidadeId: mod, dia: hoje })?.regra.aulasSemana;
                  const uso = usoNaSemana({ aulas: daSemana, leadId, modalidadeId: mod });
                  const meus = lista(meusFixos[mod]);
                  const ativos = meus.filter((f) => f.ativa).length;
                  const falta = r ? r.regra.aulasSemana - ativos : 0;
                  const podePor = podeFixo && PERMITE_POR_FIXO.has(r?.situacao);
                  const aberto = podePor && porEm === mod;
                  const saldo = saldoDeReposicao({ leadId, modalidadeId: mod, dia: hoje, contratos, planos, docs, grades, fixos });
                  return (
                    <PlanoDaModalidade
                      key={mod}
                      mod={mod}
                      nome={nomeMod(mod)}
                      r={r}
                      limite={limite}
                      uso={uso}
                      trancado={trancadoHoje(mod)}
                      meus={meus}
                      gradeDe={gradeDe}
                      falta={falta}
                      podeFixo={podeFixo}
                      podePor={podePor}
                      aberto={aberto}
                      escolhida={aberto ? escolhida : null}
                      tirando={tirando}
                      gravando={gravando}
                      ocupado={ocupado}
                      saldo={saldo}
                      explicarPerdido={(c) => quemOcupou({ c, leadId, modalidadeId: mod, grades, fixos, docs, foraDe })}
                      onTirarAbrir={(k) => { setMsg(null); setTirando(k); }}
                      onTirarManter={(k) => { setTirando(null); focar(`[data-tirar="${k}"]`); }}
                      onTirar={tirar}
                      onPorAbrir={() => abrirEscolha(mod)}
                      onPorCancelar={() => voltarAoCalendario(mod)}
                      onPor={() => por(mod, escolhida)}
                    />
                  );
                })}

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
  mod, nome, r, limite, uso, trancado, meus, gradeDe, falta, podeFixo, podePor, aberto, escolhida, tirando, gravando, ocupado, saldo, explicarPerdido,
  onTirarAbrir, onTirarManter, onTirar, onPorAbrir, onPorCancelar, onPor,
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
          <div data-escolha={mod} className={cn('mt-2.5 rounded-xl border-[1.5px] px-3 py-3', escolhida ? 'border-brand-600 bg-brand-50/60 dark:bg-brand-500/10' : 'border-dashed border-border')}>
            {escolhida ? (
              <>
                <p className="text-[12px] font-semibold text-brand-700 dark:text-brand-300">Novo horário fixo</p>
                <p className="mt-0.5 font-display text-[17px] font-bold text-foreground">{`${DIA_NOME(escolhida.h.diaSemana)}, ${escolhida.h.inicio}`}</p>
                <p className="text-[12.5px] text-muted-foreground">
                  {[escolhida.g.name, escolhida.g.professorName, plural(escolhida.vagas, 'vaga de fixo', 'vagas de fixo')].filter(Boolean).join(' · ')}
                </p>
                <p className="mt-2 text-[12px] text-slate-700 dark:text-slate-300">
                  {`Fica com ${DIA_NOME(escolhida.h.diaSemana).toLowerCase()} às ${escolhida.h.inicio} toda semana, a partir de ${ddmm(escolhida.desde)}.`}
                  {falta === 1 && r ? ` Com ele, o contrato fecha as ${plural(r.regra.aulasSemana, 'aula', 'aulas')} por semana.` : ''}
                </p>
              </>
            ) : (
              <p className="text-[12.5px] text-muted-foreground">Escolha uma aula no quadro. O número de cada aula é quantas vagas de fixo sobram.</p>
            )}
            <div className="mt-2.5 flex justify-end gap-2">
              <SettingsBtn kind="soft" size={30} onClick={onPorCancelar}>Cancelar</SettingsBtn>
              <SettingsBtn
                kind="primary"
                size={30}
                aria-disabled={gravando || !escolhida || undefined}
                onClick={onPor}
                className="aria-disabled:cursor-not-allowed aria-disabled:opacity-50"
              >
                {gravando ? 'Gravando…' : 'Pôr horário fixo'}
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
                  {c.tipo === 'academia' && <small className="block text-[12px]">Não conta nas reposições do período.</small>}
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
// contorno. O clique escolhe; a confirmação fica na lateral.
function QuadroDeFixos({ mod, nome, grades, opcoes, modalities, hoje, escolhida, professor, onProfessor, onEscolher, onVoltar }) {
  const porKey = new Map(opcoes.map((o) => [o.key, o]));
  const professores = [...new Set(grades.map((g) => g.professorName).filter(Boolean))].sort((a, b) => a.localeCompare(b));
  const vistas = professor ? grades.filter((g) => g.professorName === professor) : grades;
  const datas = diasDaSemana(segundaDe(hoje)).map((d) => d.dia);
  const infoDaAula = (g, x) => {
    const o = porKey.get(`${g.id}|${x.id}`);
    if (!o) return null;
    const quem = `${DIA_NOME(x.diaSemana).toLowerCase()} às ${x.inicio}${g.professorName ? `, com ${g.professorName}` : ''}`;
    if (o.sit.pode) {
      const total = Number(x.vagas) || 0;
      return {
        texto: `${o.vagas} ${o.vagas === 1 ? 'livre' : 'livres'}`, curto: String(o.vagas), estado: 'livre',
        fracao: total > 0 ? (total - o.vagas) / total : 0, rotulo: `${capital(quem)}: ${plural(o.vagas, 'vaga de fixo', 'vagas de fixo')}`,
      };
    }
    if (o.sit.motivo === 'ja-fixo') return { texto: 'Já é fixo', curto: 'Fixo', estado: 'passou', fracao: 0, rotulo: `${capital(quem)}: já é horário fixo do aluno` };
    if (o.sit.motivo === 'sem-vaga') return { texto: 'Sem vaga', curto: `${x.vagas}/${x.vagas}`, estado: 'cheia', fracao: 1, rotulo: `${capital(quem)}: sem vaga de fixo` };
    return { texto: 'Indisponível', curto: '–', estado: 'passou', fracao: 0, rotulo: `${capital(quem)}: ${o.sit.texto}` };
  };
  return (
    <div>
      <div className="mb-3">
        <h3 data-foco="quadro" tabIndex={-1} className="rounded font-display text-[20px] font-bold tracking-tight outline-none focus-visible:anel-foco">{`Escolher horário fixo de ${nome}`}</h3>
        <p className="text-[13px] text-muted-foreground">{`As aulas de ${nome} da semana, com as vagas de horário fixo que sobram. Clique numa aula para escolher.`}</p>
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
          chaveSel={escolhida?.h.id ?? null}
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

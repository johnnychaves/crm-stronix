// A gaveta de uma aula da Agenda (proposta A do mockup
// docs/superpowers/specs/mockups/2026-12-03-agenda-da-semana.html), pela direita
// (o Sheet, como a da Grade de horários), sem fundo escuro e sem prender o foco:
// o quadro continua ao lado. Mostra os assentos, os marcados, a fila, quem não
// ocupa vaga e os cancelados, com a barra de pesquisa já aberta (Johnny,
// 10/12/2026: sem botão embaixo): digitar leva ao "Marcar aluno" ou, na aula
// lotada, ao "Pôr na fila". O que ela grava volta pela leitura ao vivo da Agenda
// (useAulasDaSemana e useFixos), sem cópia local.
// Planos: docs/superpowers/plans/2026-12-03-agendas-02-agenda.md, Tarefa 9, e
// 2026-12-03-agendas-03-reposicao-e-fila.md, Tarefa 9 (mockup
// 2026-12-03-agenda-reposicao-e-fila.html, proposta A, com o antes e depois da B).
import { useMemo, useRef, useState } from 'react';
import { Ban, Lock, TriangleAlert, X } from 'lucide-react';
import { cn } from '../../lib/utils.js';
import { ACTIONS, can, donoFiltro } from '../../lib/acesso.js';
import { bloqueioDoCliente, textoDoBloqueio, travaEm, vencidasPorCliente } from '../../lib/bloqueioInadimplencia.js';
import { configBloqueio } from '../../lib/financeiro/config.js';
import { leParcelas } from '../../lib/financeiro/permissoes.js';
import { isClientLead } from '../../lib/leads.js';
import { searchPeople } from '../../lib/globalSearch.js';
import { DIAS_DA_SEMANA } from '../../lib/agenda/grades.js';
import { estiloDaModalidade } from '../../lib/agenda/quadro.js';
import { aulaFutura, fixosVigentes, horarioDaAula, instanteDaAula } from '../../lib/agenda/semana.js';
import { avisoDePrazo, proximoDiaDoHorario, situacaoParaFixo, situacaoParaMarcar } from '../../lib/agenda/aluno.js';
import { FILA_FALHOU, filaAberta, filaComSituacao, filaFechaEm, quemSobe, situacaoParaFila } from '../../lib/agenda/fila.js';
import { saldoDeReposicao, textoAntesDepois, textoDoSaldo } from '../../lib/agenda/reposicao.js';
import {
  cancelarAulasDaAcademia, cancelarReserva, entrarNaFila, marcarAluno, porFixo, sairDaFila,
} from '../../lib/agenda/agendaWrites.js';
import { ddmm, diaEmBrasilia, hojeEmBrasilia, somarDias } from '../../lib/faltosos/dias.js';
import { horaDeBrasilia } from '../../../api/_horarioDeBrasilia.js';
import { aulasDoAluno, aulasGravadasDoHorario } from '../../lib/agenda/aulasGravadas.js';
import { erroConhecido, fraseDoErro } from '../../lib/agenda/errosDaAgenda.js';
import { useGeneralConfig } from '../../contexts/GeneralConfigContext.jsx';
import { useLeadSearch } from '../../hooks/useLeadSearch.js';
import { useTitulosVencidos } from '../../hooks/useTitulosFinanceiro.js';
import { LeadLink } from '../../components/nav/AppLink.jsx';
import { RadioGroup, RadioGroupOption } from '../../components/ui/radio-group.jsx';
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '../../components/ui/sheet.jsx';
import { impedeConfirmar } from '../../lib/agenda/presenca.js';
import { SettingsBtn } from '../settings/settingsBits.jsx';
import { PresencaDaAula } from './PresencaDaAula.jsx';

const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;
const OCUPA = new Set(['marcada', 'presente', 'faltou']);
const primeiroNome = (nome) => String(nome || 'Aluno').trim().split(/\s+/)[0];
const iniciais = (nome) => String(nome || '?').trim().split(/\s+/).map((p) => p[0]).slice(0, 2).join('').toUpperCase();
const comPonto = (t) => (/[.!?]$/.test(t) ? t : `${t}.`);
const MOTIVO_MAX = 200;
const H4 = 'mb-2.5 flex items-center justify-between font-display text-[14px] font-bold text-foreground';
const SECAO = 'border-b border-border py-4 last:border-b-0';
const CHIP_BASE = 'ml-1.5 inline-flex h-5 items-center rounded-md px-1.5 align-[1px] text-[11.5px] font-semibold';
const CHIP = cn(CHIP_BASE, 'text-[var(--mt)] dark:text-[var(--mtd)]');
const AVISO = 'mt-3 flex gap-2.5 rounded-xl bg-amber-500/12 px-3.5 py-2.5 text-[12.5px] text-amber-800 dark:text-amber-300';
const BARRADO = 'flex gap-2.5 rounded-xl bg-rose-500/10 px-3.5 py-2.5 text-[12.5px] text-rose-800 dark:text-rose-300';
const CAMPO = 'block w-full rounded-[10px] border border-border bg-card px-3 text-[14px] text-foreground outline-none focus-visible:anel-foco';
const LINK_ACAO = 'inline-flex items-center gap-1.5 rounded text-[13px] font-semibold outline-none hover:underline focus-visible:anel-foco';
// Os limites de semana que passam pelo saldo (situacaoParaMarcar com `saldo`).
const SEM_SALDO = new Set(['sem-credito', 'reposicoes-usadas']);

const instanteDe = (v) => {
  const t = typeof v?.toDate === 'function' ? v.toDate() : v ? new Date(v) : null;
  return t && Number.isFinite(t.getTime()) ? t : null;
};
const quandoFoi = (v) => { const t = instanteDe(v); return t ? `${ddmm(diaEmBrasilia(t))} às ${horaDeBrasilia(t)}` : null; };

function quandoCancelou(r) {
  const quando = quandoFoi(r.canceladaEm);
  if (r.canceladaComo === 'trancado') return `${quando ? `Saiu em ${quando}` : 'Saiu'}: contrato trancado.`;
  if (r.canceladaComo === 'sem-contrato' || r.canceladaComo === 'contrato') return `${quando ? `Saiu em ${quando}` : 'Saiu'}: sem contrato.`;
  if (r.canceladaComo === 'reagendada') return `${quando ? `Reagendou em ${quando}` : 'Reagendou'} para outro horário.`;
  return `${quando ? `Cancelou em ${quando}` : 'Cancelou'}, ${r.canceladaNoPrazo === false ? 'fora do prazo' : 'no prazo'}.`;
}

function Assentos({ vagas, fixas, avulsas }) {
  return (
    <span className="inline-flex flex-wrap gap-[3px]" aria-hidden="true">
      {Array.from({ length: vagas }, (_, i) => (
        <i key={i} className={cn('size-[22px] rounded-md border-2 border-[var(--m)]', i < fixas ? 'bg-[var(--m)]' : i < fixas + avulsas ? 'bg-[var(--mbg2)]' : 'bg-card')} />
      ))}
    </span>
  );
}

// `apagada` apaga só o avatar; o nome a chamada apaga, e a explicação e o botão ficam inteiros.
function Pessoa({ nome, children, acao, pos = null, apagada = false }) {
  return (
    <li className={cn('grid items-center gap-2.5 border-t border-border py-2 first:border-t-0', pos != null ? 'grid-cols-[18px_32px_minmax(0,1fr)_auto]' : 'grid-cols-[32px_minmax(0,1fr)_auto]')}>
      {pos != null && <span className="num text-center font-display text-[13px] font-bold text-muted-foreground">{pos}</span>}
      <span className={cn('grid size-8 place-items-center rounded-full bg-muted font-display text-[12px] font-semibold text-muted-foreground', apagada && 'opacity-60')} aria-hidden="true">{iniciais(nome)}</span>
      <span className="min-w-0 text-[13.5px]">{children}</span>
      {acao ?? <span />}
    </li>
  );
}

const Nome = ({ r }) => (
  <LeadLink leadId={r.leadId} className="rounded font-semibold text-foreground outline-none hover:underline focus-visible:anel-foco">{r.nome || 'Aluno'}</LeadLink>
);

// Fixo, Avulso ou Reposição, e Exceção.
function Chips({ r }) {
  const [texto, fundo] = r.origem === 'fixo' ? ['Fixo', 'bg-[var(--mbg2)]']
    : r.origem === 'reposicao' ? ['Reposição', 'bg-[var(--mbg)] ring-1 ring-inset ring-[var(--m)]']
      : ['Avulso', 'bg-[var(--mbg)]'];
  return (
    <>
      <span className={cn(CHIP, fundo)}>{texto}</span>
      {r.excecao && <span className={cn(CHIP_BASE, 'bg-amber-500/15 text-amber-800 dark:text-amber-300')}>Exceção</span>}
    </>
  );
}

const SELO_FORA = cn(CHIP_BASE, 'gap-1');
function SeloFora({ fora, vencido }) {
  if (fora === 'trancado') return <span className={cn(SELO_FORA, 'bg-amber-500/15 text-amber-800 dark:text-amber-300')}><Lock className="size-3" aria-hidden="true" />Trancado</span>;
  return <span className={cn(SELO_FORA, 'bg-rose-500/10 text-rose-800 dark:text-rose-300')}>{vencido ? 'Contrato vencido' : 'Sem contrato'}</span>;
}

const detalheDaReserva = (r) => [
  r.origem === 'reposicao' ? ({ academia: 'Com crédito da academia.', fixo: 'Com crédito do horário fixo.' }[r.creditoUsado] ?? 'Com crédito de reposição.') : null,
  r.excecao?.motivo ? `Exceção: ${comPonto(r.excecao.motivo)}` : null,
  r.daFila ? 'Entrou pela fila.' : null,
].filter(Boolean).join(' ');

// `grades` e `agora` vêm da AgendaView: as grades para o limite de horários fixos
// e o saldo, e o relógio dela, que para com a pausa por inatividade. `foraDe` é o
// da AgendaView (null enquanto os contratos não chegaram).
export function AulaGaveta({ aula, grade, grades = [], aulas, fixos, contratos, planos, modalities, appUser, db, agora, foraDe = null, onClose }) {
  const tituloRef = useRef(null);
  const corpoRef = useRef(null);
  const [tela, setTela] = useState('aula');
  const [busca, setBusca] = useState('');
  const [escolhido, setEscolhido] = useState(null);
  const [como, setComo] = useState('uma');
  const [desdeFixo, setDesdeFixo] = useState(aula.dia);
  const [confirmando, setConfirmando] = useState(null);
  const [gravando, setGravando] = useState(false);
  const [msg, setMsg] = useState(null);
  // As aulas gravadas do aluno escolhido, lidas uma vez para o saldo de reposição.
  const [creditos, setCreditos] = useState(null);
  const [excecaoAberta, setExcecaoAberta] = useState(false);
  const [motivoExc, setMotivoExc] = useState('');
  const [cancelandoAula, setCancelandoAula] = useState(false);
  const [motivoAula, setMotivoAula] = useState('');
  const [presencaAberta, setPresencaAberta] = useState(false);
  const buscando = tela === 'marcar' || tela === 'fila';
  const { candidates, loading } = useLeadSearch({ db, query: buscando ? busca : '', candidatePageSize: 60 });
  // 60 porque a busca recorta só clientes depois da leitura: com 20, um cliente
  // de nome comum podia ficar de fora entre os leads.

  const agoraT = (agora ?? new Date()).getTime();
  const modalidade = modalities.find((m) => m.id === aula.modalidadeId)?.name || 'Sem modalidade';
  const diaNome = DIAS_DA_SEMANA.find((d) => d.id === aula.diaSemana)?.nome || '';
  const quando = `${diaNome}, ${ddmm(aula.dia)} às ${aula.inicio}`;
  const toda = `${aula.diaSemana >= 6 ? 'Todo' : 'Toda'} ${diaNome.toLowerCase()} às ${aula.inicio}`;
  const reservas = aula.reservas;
  const marcados = reservas.filter((r) => OCUPA.has(r?.status) && !r.fora);
  const naoOcupam = reservas.filter((r) => r?.status === 'marcada' && r.fora);
  const cancelados = reservas.filter((r) => r?.status === 'cancelada');
  const fila = Array.isArray(aula.fila) ? aula.fila : [];
  // O mapa de quem não ocupa vaga, para a gravação liberar só o quanto precisar.
  const fora = Object.fromEntries(naoOcupam.map((r) => [r.leadId, r.fora]));
  const fixas = marcados.filter((r) => r.origem === 'fixo').length;
  const vagas = Number(aula.vagas) || 0;
  const livres = Math.max(0, vagas - marcados.length);
  const inicio = instanteDaAula(aula.dia, aula.inicio);
  const passou = inicio ? inicio.getTime() + (Number(aula.duracaoMin) || 60) * 60_000 <= agoraT : false;
  const cancelada = aula.status === 'cancelada';
  const fechada = Boolean(aula.status) && aula.status !== 'aberta';
  const podeMarcar = can(appUser, ACTIONS.AGENDA_MARCAR) && !passou && !fechada;
  const podeExcecao = can(appUser, ACTIONS.AGENDA_EXCECAO);
  const podeCancelarAula = can(appUser, ACTIONS.AGENDA_CANCELAR_AULA) && aula.status === 'aberta' && aulaFutura(aula.dia, aula.inicio, agoraT);
  // A presença: o gestor e a recepção em qualquer aula, o professor na dele
  // (as mesmas travas do servidor, em api/_aulaPresenca.js).
  const marcaAlunos = can(appUser, ACTIONS.AGENDA_MARCAR);
  const daAula = Boolean(appUser?.professorId) && appUser.professorId === aula.professorId && can(appUser, ACTIONS.TELA_AGENDA);
  const podeConfirmar = (marcaAlunos || daAula) && impedeConfirmar(aula, { agora: new Date(agoraT), corrigeDepois: marcaAlunos }) === null;
  const confirmada = Boolean(aula.concluidaEm) && !fechada;
  // Acabou e ninguém confirmou: a lista já abre. Na aula em andamento, só no botão.
  const listaDePresenca = podeConfirmar && (presencaAberta || (passou && !confirmada));
  const filaAbre = filaAberta({ aula, agora: agoraT });
  const filaFecha = filaFechaEm({ aula });
  // A busca fica aberta na gaveta (Johnny, 10/12/2026: sem botão embaixo, a
  // barra de pesquisa para procurar e pôr): com vaga ela marca, lotada põe na fila.
  const qualBusca = livres > 0 ? 'marcar' : 'fila';
  const mostraBusca = buscando || (tela === 'aula' && !cancelada && podeMarcar && (livres > 0 || filaAbre));
  const naFila = (buscando ? tela : qualBusca) === 'fila';
  const horario = horarioDaAula(grade, aula.dia, aula.chave);
  // A aula em andamento guarda as vagas gravadas, e a conferência de lotação usa
  // as da grade: o fixo começa no próximo dia do horário, pelo critério do aulaFutura.
  const desdeDoFixo = (instante) => (horario && !aulaFutura(aula.dia, aula.inicio, instante)
    ? proximoDiaDoHorario({ horario, hoje: hojeEmBrasilia(new Date(instante)), agora: instante, aPartirDe: desdeFixo })
    : desdeFixo);
  const desdeNaTela = desdeDoFixo(agoraT);
  const aulaComecou = desdeNaTela !== desdeFixo;
  // O fixo sem contrato no início não segura a vaga de fixo (decisão 8).
  const semContratoNoHorario = (desde) => {
    const doc = fixos?.find((f) => f?.gradeId === grade?.id && f?.horarioId === horario?.id);
    return foraDe ? fixosVigentes(doc).filter((a) => foraDe(a.leadId, grade?.modalidadeId, desde) === 'sem-contrato').map((a) => a.leadId) : [];
  };

  // O bloqueio por inadimplência (bloqueioInadimplencia.js), quando a academia o
  // liga para as aulas marcadas pela equipe. Quem não lê o Financeiro não
  // confere, e com a leitura fora do ar ninguém fica travado.
  const financeiro = useGeneralConfig()?.financeiro;
  const hoje = hojeEmBrasilia(new Date(agoraT));
  const regraBloqueio = configBloqueio(financeiro?.bloqueio);
  const confereParcela = regraBloqueio.ligado && regraBloqueio.equipe && leParcelas(appUser);
  const { titulos: vencidos, erro: vencidosErro } = useTitulosVencidos({
    db, hoje, dono: donoFiltro(appUser, 'financeiro'), active: confereParcela && podeMarcar, comTeste: true,
  });
  const devendo = useMemo(() => vencidasPorCliente(vencidos, hoje), [vencidos, hoje]);
  const lendoParcelas = confereParcela && !vencidos && !vencidosErro;
  const comBloqueio = (lead, sit) => {
    if (!sit.pode && sit.motivo !== 'limite' && !SEM_SALDO.has(sit.motivo)) return sit;
    const b = bloqueioDoCliente({ maisAntiga: devendo.get(lead.id)?.maisAntiga, lead, config: financeiro, hoje });
    return travaEm(b, 'equipe', financeiro) ? { pode: false, motivo: 'bloqueado', texto: textoDoBloqueio(b) } : sit;
  };

  const saldoDo = (leadId, docs) => saldoDeReposicao({ leadId, modalidadeId: aula.modalidadeId, dia: aula.dia, contratos, planos, docs, grades, fixos });
  const situacao = (leadId, saldo) => (tela === 'fila'
    ? situacaoParaFila({ aula, aluno: { leadId }, contratos, planos, aulas, modalities, agora: agoraT, saldo })
    : situacaoParaMarcar({ aula, aluno: { leadId }, contratos, planos, aulas, modalities, saldo }));
  const textoDaSituacao = (sit, ja = false) => (sit.motivo === 'limite'
    ? `Já fez ${sit.uso} de ${sit.limite} nesta semana.${ja ? '' : ' Escolha para conferir os créditos.'}`
    : sit.texto);
  const resultados = buscando
    ? searchPeople(candidates, busca, { limit: 8, include: isClientLead }).results.map(({ lead }) => ({ lead, sit: comBloqueio(lead, situacao(lead.id)) }))
    : [];
  const lidos = escolhido && creditos?.leadId === escolhido.id ? creditos : null;
  const saldoEsc = lidos?.docs ? saldoDo(escolhido.id, lidos.docs) : undefined;
  const sitEsc = escolhido ? comBloqueio(escolhido, situacao(escolhido.id, saldoEsc)) : null;
  const conferindo = sitEsc?.motivo === 'limite' && !lidos?.erro;
  const erroCreditos = sitEsc?.motivo === 'limite' && Boolean(lidos?.erro);
  const reposicao = tela === 'marcar' && sitEsc?.pode && sitEsc.motivo === 'reposicao';
  const barradoNoLimite = tela === 'marcar' && sitEsc && !sitEsc.pode && SEM_SALDO.has(sitEsc.motivo);
  const comExcecao = barradoNoLimite && sitEsc.podeExcecao && podeExcecao && excecaoAberta;
  const sitFixo = escolhido && horario && tela === 'marcar'
    ? situacaoParaFixo({ aluno: { leadId: escolhido.id }, grade, horario, fixos, grades, contratos, planos, desde: desdeNaTela, modalities, foraDe })
    : null;
  // Quem já fez todas as aulas da semana não entra nem como fixo, de propósito:
  // o fixo começa nesta aula e passaria do limite.
  const fixoMotivo = !can(appUser, ACTIONS.AGENDA_FIXO) ? 'Seu acesso não põe horário fixo.'
    : !horario ? 'Este horário não está mais na grade.'
      : reposicao ? `Já fez ${sitEsc.uso} de ${sitEsc.limite} nesta semana. Comece o fixo numa aula da semana que vem.`
        : sitFixo && !sitFixo.pode ? sitFixo.texto : null;
  // A escolha não muda sozinha: se o fixo deixou de valer com ela marcada, ela
  // fica, o motivo aparece e o botão de gravar recusa.
  const fixoBarrado = como === 'fixo' && Boolean(fixoMotivo);
  // O relógio da tela anda por minuto: só serve para mostrar. Quem grava
  // recalcula o prazo no instante do clique.
  const avisoMarcar = avisoDePrazo({ aula, agora: agoraT, acao: 'marcar' }).texto;
  const avisoCancelar = avisoDePrazo({ aula, agora: agoraT, acao: 'cancelar' });
  const nomeEsc = primeiroNome(escolhido?.name);
  const alunoPode = Boolean(escolhido && sitEsc?.pode);
  const prontoParaGravar = alunoPode && !fixoBarrado;

  const focarTitulo = () => setTimeout(() => tituloRef.current?.focus(), 0);
  const limparEscolha = () => {
    setEscolhido(null);
    setComo('uma');
    setDesdeFixo(aula.dia);
    setExcecaoAberta(false);
    setMotivoExc('');
  };
  const voltarParaAula = (texto = null) => {
    setTela('aula');
    setBusca('');
    limparEscolha();
    setMsg(texto ? { texto } : null);
    focarTitulo();
  };
  const digitarBusca = (valor) => {
    setBusca(valor);
    limparEscolha();
    setMsg(null);
    if (valor.trim() && tela === 'aula') { setConfirmando(null); setCancelandoAula(false); setTela(qualBusca); }
    else if (!valor.trim() && tela !== 'aula') setTela('aula');
  };

  function lerCreditos(leadId) {
    setCreditos({ leadId, docs: null, erro: false });
    aulasDoAluno({ db, leadId })
      .then((docs) => setCreditos((c) => (c?.leadId === leadId ? { leadId, docs, erro: false } : c)))
      .catch((err) => {
        console.error(err);
        setCreditos((c) => (c?.leadId === leadId ? { leadId, docs: null, erro: true } : c));
      });
  }

  function escolher(lead, sit) {
    limparEscolha();
    setEscolhido(lead);
    setMsg(null);
    if (sit.motivo === 'limite' && (creditos?.leadId !== lead.id || creditos.erro)) lerCreditos(lead.id);
  }

  async function gravar(fn, ok) {
    if (gravando) return;
    setGravando(true);
    setMsg(null);
    try {
      ok(await fn());
    } catch (err) {
      if (!erroConhecido(err)) console.error(err);
      if (err?.code === 'AULA_LOTADA') setDesdeFixo(err.proximoDia);
      setMsg({ texto: fraseDoErro(err), erro: true });
    } finally {
      setGravando(false);
    }
  }

  // Com o bloqueio ligado, ninguém entra antes de as parcelas chegarem.
  const esperandoParcelas = () => {
    if (lendoParcelas) setMsg({ texto: 'Conferindo as parcelas. Tente de novo em instantes.', erro: true });
    return lendoParcelas;
  };

  function marcar() {
    if (gravando || esperandoParcelas()) return;
    const aluno = { leadId: escolhido?.id, nome: escolhido?.name ?? null };
    if (comExcecao) {
      const motivo = motivoExc.trim();
      if (!motivo) { setMsg({ texto: 'Escreva o motivo.', erro: true }); return; }
      gravar(
        () => marcarAluno({
          db, appUser, aula, grade, aluno, contractId: sitEsc.contrato?.id ?? null, agora: new Date(),
          origem: 'checkin', excecao: { motivo }, fora, modalidadeNome: modalidade,
        }),
        () => voltarParaAula(`Aula marcada para ${nomeEsc}, com exceção.`),
      );
      return;
    }
    if (!prontoParaGravar) return;
    if (como === 'fixo') {
      // Refeito no clique: a aula pode ter começado com a gaveta aberta.
      const desde = desdeDoFixo(new Date());
      if (desde !== desdeNaTela) {
        const sit = situacaoParaFixo({ aluno: { leadId: escolhido.id }, grade, horario, fixos, grades, contratos, planos, desde, modalities, foraDe });
        if (!sit.pode) { setMsg({ texto: `${sit.texto}.`, erro: true }); return; }
      }
      gravar(async () => {
        // Decisão 4 do plano do PR 2: as aulas já gravadas deste horário a partir
        // do início, que o porFixo relê na transação para conferir a vaga.
        const aulasGravadas = await aulasGravadasDoHorario({ db, gradeId: grade.id, horarioId: horario.id, desde });
        await porFixo({ db, appUser, grade, horario, aluno, desde, aulasGravadas, modalidadeNome: modalidade, semContrato: semContratoNoHorario(desde) });
      }, () => voltarParaAula(`Horário fixo de ${nomeEsc}: ${toda.toLowerCase()}${desde !== aula.dia ? `, a partir de ${ddmm(desde)}` : ''}.`));
    } else {
      gravar(
        () => marcarAluno({
          db, appUser, aula, grade, aluno, contractId: sitEsc.contrato?.id ?? null, agora: new Date(),
          origem: reposicao ? 'reposicao' : 'checkin', creditoUsado: reposicao ? sitEsc.creditoUsado : null,
          excecao: null, fora, modalidadeNome: modalidade,
        }),
        () => voltarParaAula(reposicao ? `Aula marcada para ${nomeEsc}, como reposição.` : `Aula marcada para ${nomeEsc}.`),
      );
    }
  }

  function porNaFila() {
    if (gravando || !alunoPode || esperandoParcelas()) return;
    const aluno = { leadId: escolhido.id, nome: escolhido.name ?? null };
    gravar(
      () => entrarNaFila({ db, appUser, aula, grade, aluno, agora: new Date(), fora }),
      () => voltarParaAula(`${nomeEsc} entrou na fila.`),
    );
  }

  function cancelar(r) {
    if (gravando) return;
    const instante = new Date();
    const { noPrazo } = avisoDePrazo({ aula, agora: instante, acao: 'cancelar' });
    const comFila = fila.length > 0 && filaAberta({ aula, agora: instante });
    gravar(async () => {
      let conta = { promover: [], falhou: false };
      if (comFila) {
        setMsg({ texto: 'Conferindo a fila…' });
        conta = await quemSobe({
          aula, contratos, planos, aulas, modalities, sai: r.leadId,
          lerSaldo: async (leadId) => saldoDo(leadId, await aulasDoAluno({ db, leadId })),
        });
      }
      const res = await cancelarReserva({ db, appUser, aula, grade, leadId: r.leadId, noPrazo, agora: instante, promover: conta.promover, fora });
      return { ...res, filaFalhou: conta.falhou };
    }, (res) => {
      const subiu = res?.subiu;
      const daFila = subiu ? ` ${primeiroNome(subiu.nome)} saiu da fila e entrou na aula${subiu.origem === 'reposicao' ? ' como reposição' : ''}.`
        : res?.filaFalhou ? ` ${FILA_FALHOU}` : '';
      setConfirmando(null);
      setMsg({ texto: `Aula de ${primeiroNome(r.nome)} cancelada.${daFila}` });
      focarTitulo();
    });
  }

  function tirarDaFila(e) {
    gravar(
      () => sairDaFila({ db, appUser, aula, grade, leadId: e.leadId, agora: new Date() }),
      () => { setMsg({ texto: `${primeiroNome(e.nome)} saiu da fila.` }); focarTitulo(); },
    );
  }

  function cancelarEstaAula() {
    if (gravando) return;
    if (!motivoAula.trim()) { setMsg({ texto: 'Escreva o motivo.', erro: true }); return; }
    gravar(
      () => cancelarAulasDaAcademia({ db, appUser, aulas: [aula], grades, motivo: motivoAula, agora: new Date(), foraPorAula: { [aula.chave]: fora } }),
      (res) => {
        setCancelandoAula(false);
        setMotivoAula('');
        setMsg({ texto: `Aula cancelada.${res?.alunos ? ` ${plural(res.alunos, 'aluno ganhou', 'alunos ganharam')} crédito da academia.` : ''}` });
        focarTitulo();
      },
    );
  }

  const manter = (leadId) => {
    setConfirmando(null);
    setTimeout(() => corpoRef.current?.querySelector(`[data-cancelar="${leadId}"]`)?.focus(), 0);
  };

  // O fim do último contrato do aluno antes da aula: "venceu em 27/11".
  const venceuEm = (leadId) => (contratos ?? []).filter((c) => c?.leadId === leadId).map((c) => diaEmBrasilia(c.endsAt)).filter((d) => d && d < aula.dia).sort().pop() ?? null;
  const textoFora = (r) => {
    if (r.fora === 'trancado') return r.origem === 'fixo' ? 'Contrato trancado. O horário fica guardado e a vaga abriu para outro aluno.' : 'Contrato trancado. A vaga abriu para outro aluno.';
    const venceu = venceuEm(r.leadId);
    if (r.origem !== 'fixo') return venceu ? `Contrato venceu em ${ddmm(venceu)}. A vaga abriu para outro aluno.` : 'Sem contrato valendo nesta aula. A vaga abriu para outro aluno.';
    return `Horário fixo sem contrato${venceu ? ` desde ${ddmm(somarDias(venceu, 1))}` : ''}. Sai do horário quando outro aluno ocupar a vaga ou a equipe tirar.`;
  };

  const statusAula = cancelada ? 'Esta aula não aceita marcação.'
    : passou || fechada ? ''
      : livres ? `${plural(livres, 'vaga livre', 'vagas livres')}.`
        : fila.length ? `Aula lotada. ${fila.length} na fila.` : 'Aula lotada.';
  const statusMarcar = !escolhido ? 'Escolha um aluno para marcar.'
    : conferindo ? 'Conferindo os créditos…'
      : erroCreditos ? `Não deu para conferir os créditos de ${nomeEsc}. Escolha de novo para tentar.`
        : comExcecao ? (motivoExc.trim() ? `${nomeEsc} entra com exceção. O motivo vai para a ficha.` : 'Escreva o motivo.')
          : !sitEsc.pode ? textoDaSituacao(sitEsc)
            : fixoBarrado ? fixoMotivo
              : como === 'fixo' ? `Horário fixo para ${nomeEsc}: ${toda.toLowerCase()}.`
                : reposicao ? `${nomeEsc} entra como reposição e usa 1 crédito.` : `${nomeEsc} entra só nesta aula.`;
  const statusFila = !escolhido ? 'Escolha um aluno para pôr na fila.'
    : conferindo ? 'Conferindo os créditos…'
      : erroCreditos ? `Não deu para conferir os créditos de ${nomeEsc}. Escolha de novo para tentar.`
        : !sitEsc.pode ? sitEsc.texto
          : sitEsc.comoReposicao ? sitEsc.texto : `${nomeEsc} entra na fila em ${fila.length + 1}º lugar.`;
  const status = msg?.texto ?? (tela === 'marcar' ? statusMarcar : tela === 'fila' ? statusFila : statusAula);

  // O saldo depois de usar 1 crédito, para a frase da opção.
  const depois = reposicao && saldoEsc ? { ...saldoEsc, total: saldoEsc.total - 1, usadasNoPeriodo: saldoEsc.usadasNoPeriodo + (saldoEsc.proximo === 'aluno' ? 1 : 0) } : null;

  return (
    <Sheet open modal={false} onOpenChange={(o) => { if (!o) onClose(); }}>
      <SheetContent
        side="right"
        showCloseButton={false}
        onInteractOutside={(e) => e.preventDefault()}
        onOpenAutoFocus={(e) => { e.preventDefault(); tituloRef.current?.focus(); }}
        className="z-[130] w-full gap-0 border-border bg-white p-0 sm:max-w-[520px] dark:bg-ink-900"
        style={estiloDaModalidade(aula.modalidadeId, modalities)}
      >
        <header className="flex items-start justify-between gap-3 border-b border-border px-6 pb-3.5 pt-5">
          <div>
            <span className="flex items-center gap-1.5 text-[12.5px] font-semibold text-[var(--mt)] dark:text-[var(--mtd)]">
              <span className="size-2 rounded-full bg-[var(--m)]" aria-hidden="true" />
              {[modalidade, aula.professorName, aula.gradeName && aula.gradeName !== modalidade ? aula.gradeName : null].filter(Boolean).join(' · ')}
            </span>
            <SheetTitle ref={tituloRef} tabIndex={-1} className="mt-1 font-display text-[20px] font-bold leading-tight text-foreground outline-none">
              {quando}
            </SheetTitle>
            <SheetDescription className="mt-1 text-[13px] text-muted-foreground">
              {cancelada ? `Cancelada pela academia. ${plural(Number(aula.duracaoMin) || 60, 'minuto', 'minutos')}.`
                : `${marcados.length} de ${plural(vagas, 'vaga', 'vagas')}. ${plural(Number(aula.duracaoMin) || 60, 'minuto', 'minutos')}.`}
            </SheetDescription>
          </div>
          <button type="button" aria-label="Fechar" onClick={onClose} className="grid size-8 place-items-center rounded-[9px] text-muted-foreground outline-none hover:bg-muted focus-visible:anel-foco">
            <X size={18} aria-hidden="true" />
          </button>
        </header>

        <div ref={corpoRef} className="flex-1 overflow-y-auto overscroll-y-contain px-6 pb-6">
          {mostraBusca && (
            <div className={SECAO}>
              <label htmlFor="agenda-busca-aluno" className="mb-1.5 block text-[12.5px] font-semibold text-foreground">{naFila ? 'Pôr na fila' : 'Marcar aluno'}</label>
              <input
                id="agenda-busca-aluno"
                type="search"
                autoComplete="off"
                placeholder="Buscar aluno"
                value={busca}
                onChange={(e) => digitarBusca(e.target.value)}
                aria-describedby="agenda-busca-dica"
                className={cn(CAMPO, 'h-10')}
              />
              <p id="agenda-busca-dica" className="mb-2 mt-1.5 text-[12px] text-muted-foreground">
                {naFila
                  ? 'Entrar na fila pede o mesmo que marcar, menos a vaga. Estar na fila não conta nas aulas da semana.'
                  : 'Só aparecem clientes. Digite ao menos duas letras do nome.'}
              </p>
              {resultados.length > 0 ? (
                <ul aria-label="Resultados" className="flex flex-col gap-1">
                  {resultados.map(({ lead, sit }) => {
                    const escolhivel = sit.pode || sit.motivo === 'limite';
                    const conteudo = (
                      <>
                        <span className="grid size-8 place-items-center rounded-full bg-muted font-display text-[12px] font-semibold text-muted-foreground" aria-hidden="true">{iniciais(lead.name)}</span>
                        <span className="min-w-0">
                          <b className={cn('block font-semibold', escolhivel ? 'text-foreground' : 'text-muted-foreground')}>{lead.name || 'Sem nome'}</b>
                          <small className="block text-[12px] text-muted-foreground">{textoDaSituacao(sit, escolhido?.id === lead.id)}</small>
                        </span>
                      </>
                    );
                    const caixa = 'grid w-full grid-cols-[32px_minmax(0,1fr)] items-center gap-2.5 rounded-xl border-[1.5px] px-3 py-2.5 text-left text-[13.5px]';
                    return (
                      <li key={lead.id}>
                        {escolhivel ? (
                          <button
                            type="button"
                            aria-pressed={escolhido?.id === lead.id}
                            onClick={() => escolher(lead, sit)}
                            className={cn(caixa, 'outline-none focus-visible:anel-foco', escolhido?.id === lead.id ? 'border-brand-600 bg-brand-50 dark:bg-brand-500/10' : 'border-transparent hover:bg-muted')}
                          >
                            {conteudo}
                          </button>
                        ) : (
                          <div className={cn(caixa, 'border-transparent')}>{conteudo}</div>
                        )}
                      </li>
                    );
                  })}
                </ul>
              ) : busca.trim().length >= 2 && !loading ? (
                <p className="text-[12.5px] text-muted-foreground">Nenhum cliente encontrado.</p>
              ) : null}
            </div>
          )}

          {tela === 'aula' && cancelada && (
            <>
              <div className={SECAO}>
                <p className="rounded-xl bg-rose-500/10 px-3.5 py-3 text-[13px] text-rose-800 dark:text-rose-300">
                  <b className="mb-0.5 block font-semibold">Aula cancelada</b>
                  {`${aula.canceladaPor?.nome || 'A equipe'} cancelou${quandoFoi(aula.atualizadoEm) ? ` em ${quandoFoi(aula.atualizadoEm)}` : ''}.${aula.canceladaMotivo ? ` Motivo: ${comPonto(aula.canceladaMotivo)}` : ''}`}
                </p>
              </div>
              <section className={SECAO} aria-label="Estavam marcados">
                {(() => {
                  const ganharam = reservas.filter((r) => r?.creditoDaAcademia && r.origem !== 'reposicao');
                  return (
                    <>
                      <h4 className={H4}>Estavam marcados <small className="font-sans text-[12.5px] font-medium text-muted-foreground">{ganharam.length}</small></h4>
                      {/* A regra do saldoDeReposicao: o crédito cai se a semana fica completa com outras aulas. */}
                      <p className="mb-2 text-[12.5px] text-muted-foreground">Cada um ganha 1 crédito da academia, que só fica se as outras aulas da semana não completarem as aulas do contrato. Ele não conta nas reposições do período.</p>
                      {ganharam.length ? (
                        <ul className="flex flex-col">
                          {ganharam.map((r) => (
                            <Pessoa key={r.leadId} nome={r.nome}>
                              <Nome r={r} /><Chips r={r} />
                            </Pessoa>
                          ))}
                        </ul>
                      ) : <p className="text-[12.5px] text-muted-foreground">Ninguém estava marcado.</p>}
                    </>
                  );
                })()}
              </section>
            </>
          )}

          {tela === 'aula' && !cancelada && (
            <>
              <div className={SECAO}>
                <div className="flex items-center justify-between gap-3">
                  <p className="num font-display text-[28px] font-bold leading-none text-foreground">
                    {marcados.length}<small className="ml-1 font-sans text-[13px] font-medium text-muted-foreground">{`de ${plural(vagas, 'vaga', 'vagas')}`}</small>
                  </p>
                  <Assentos vagas={vagas} fixas={fixas} avulsas={marcados.length - fixas} />
                </div>
                <div className="mt-2 flex flex-wrap gap-3.5 text-[12px] text-muted-foreground" aria-hidden="true">
                  <span className="inline-flex items-center gap-1.5"><i className="size-[11px] rounded-[3px] border-[1.5px] border-[var(--m)] bg-[var(--m)]" />Horário fixo</span>
                  <span className="inline-flex items-center gap-1.5"><i className="size-[11px] rounded-[3px] border-[1.5px] border-[var(--m)] bg-[var(--mbg2)]" />Aula avulsa ou reposição</span>
                  <span className="inline-flex items-center gap-1.5"><i className="size-[11px] rounded-[3px] border-[1.5px] border-[var(--m)] bg-card" />Livre</span>
                </div>
                {fechada ? (
                  <p className="mt-3 rounded-xl bg-muted px-3 py-2.5 text-[12.5px] text-muted-foreground">Esta aula foi fechada.</p>
                ) : passou && !confirmada && !podeConfirmar && (
                  <p className="mt-3 rounded-xl bg-muted px-3 py-2.5 text-[12.5px] text-muted-foreground">Ninguém confirmou a presença desta aula.</p>
                )}
                {podeConfirmar && !confirmada && !listaDePresenca && marcados.length > 0 && (
                  <SettingsBtn kind="primary" className="mt-3" onClick={() => { setMsg(null); setConfirmando(null); setPresencaAberta(true); }}>Fazer a chamada</SettingsBtn>
                )}
              </div>

              {(listaDePresenca || confirmada) && (
                <section className={SECAO} aria-label="Presença na aula">
                  <PresencaDaAula
                    aula={aula}
                    db={db}
                    titulo={<h4 className={H4}>Presença</h4>}
                    podeConfirmar={podeConfirmar}
                    editando={listaDePresenca}
                    onEditar={() => setPresencaAberta(true)}
                    onFechar={passou && !confirmada ? null : () => setPresencaAberta(false)}
                  />
                </section>
              )}

              {!listaDePresenca && !confirmada && <section className={SECAO} aria-label="Marcados">
                <h4 className={H4}>Marcados <small className="font-sans text-[12.5px] font-medium text-muted-foreground">{marcados.length}</small></h4>
                {marcados.length ? (
                  <ul className="flex flex-col">
                    {marcados.map((r) => (
                      <Pessoa
                        key={r.leadId}
                        nome={r.nome}
                        acao={podeMarcar && confirmando !== r.leadId ? (
                          <SettingsBtn kind="soft" data-cancelar={r.leadId} aria-label={`Cancelar ${r.nome || 'Aluno'}`} onClick={() => { setMsg(null); setConfirmando(r.leadId); }}>Cancelar</SettingsBtn>
                        ) : null}
                      >
                        <Nome r={r} /><Chips r={r} />
                        {detalheDaReserva(r) && <small className="block text-[12px] text-muted-foreground">{detalheDaReserva(r)}</small>}
                        {podeMarcar && confirmando === r.leadId && (
                          <span className="mt-2 block">
                            <b className="block font-semibold text-foreground">{`Cancelar a aula de ${primeiroNome(r.nome)}?`}</b>
                            {r.origem === 'fixo' && <small className="block text-[12px] text-muted-foreground">O horário fixo continua nas outras semanas.</small>}
                            {!avisoCancelar.noPrazo && (
                              <span className={AVISO}><TriangleAlert className="mt-px size-4 shrink-0" aria-hidden="true" />{avisoCancelar.texto}</span>
                            )}
                            <span className="mt-2 flex gap-2">
                              <SettingsBtn autoFocus onClick={() => manter(r.leadId)}>Manter</SettingsBtn>
                              <SettingsBtn
                                kind="soft"
                                aria-disabled={gravando || undefined}
                                onClick={() => cancelar(r)}
                                className="text-rose-700 dark:text-rose-300"
                              >
                                {gravando ? 'Cancelando…' : 'Cancelar a aula'}
                              </SettingsBtn>
                            </span>
                          </span>
                        )}
                      </Pessoa>
                    ))}
                  </ul>
                ) : (
                  <p className="rounded-xl border-[1.5px] border-dashed border-border px-3 py-2.5 text-[12.5px] text-muted-foreground">Ninguém marcado nesta aula.</p>
                )}
              </section>}

              {(fila.length > 0 || (livres === 0 && !passou && !fechada)) && (
                <section className={SECAO} aria-label="Fila de espera">
                  <h4 className={H4}>Fila de espera <small className="font-sans text-[12.5px] font-medium text-muted-foreground">{fila.length}</small></h4>
                  {!passou && filaFecha && (
                    <p className="mb-2 text-[12.5px] text-muted-foreground">
                      {filaAbre
                        ? `Se uma vaga abrir até as ${horaDeBrasilia(filaFecha)}, o primeiro da fila que ainda couber entra sozinho.`
                        : `A fila fechou às ${horaDeBrasilia(filaFecha)}. A vaga que abrir fica para quem marcar.`}
                    </p>
                  )}
                  {fila.length ? (
                    <ul className="flex flex-col">
                      {filaComSituacao({ aula, contratos, planos, aulas, modalities }).map((e, i) => (
                        <Pessoa
                          key={e.leadId}
                          nome={e.nome}
                          pos={i + 1}
                          apagada={e.cabe === false}
                          acao={podeMarcar ? <SettingsBtn kind="soft" aria-label={`Tirar ${e.nome || 'Aluno'} da fila`} aria-disabled={gravando || undefined} onClick={() => tirarDaFila(e)}>Tirar da fila</SettingsBtn> : null}
                        >
                          <span className={cn(e.cabe === false && 'opacity-60')}><Nome r={e} /></span>
                          <small className={cn('block text-[12px]', e.cabe === true ? 'text-muted-foreground' : 'text-amber-800 dark:text-amber-300')}>
                            {e.cabe === true && quandoFoi(e.entrouEm) ? `Entrou em ${quandoFoi(e.entrouEm)} · ${e.texto}` : e.texto}
                          </small>
                        </Pessoa>
                      ))}
                    </ul>
                  ) : <p className="text-[12.5px] text-muted-foreground">Ninguém na fila.</p>}
                </section>
              )}

              {naoOcupam.length > 0 && (
                <section className={SECAO} aria-label="Não ocupam vaga">
                  <h4 className={H4}>Não ocupam vaga <small className="font-sans text-[12.5px] font-medium text-muted-foreground">{naoOcupam.length}</small></h4>
                  <ul className="flex flex-col">
                    {naoOcupam.map((r) => (
                      <Pessoa key={r.leadId} nome={r.nome}>
                        <Nome r={r} /><Chips r={r} /><SeloFora fora={r.fora} vencido={Boolean(venceuEm(r.leadId))} />
                        <small className="block text-[12px] text-muted-foreground">{textoFora(r)}</small>
                      </Pessoa>
                    ))}
                  </ul>
                </section>
              )}

              {cancelados.length > 0 && (
                <section className={SECAO} aria-label="Cancelados">
                  <h4 className={H4}>Cancelados <small className="font-sans text-[12.5px] font-medium text-muted-foreground">{cancelados.length}</small></h4>
                  <ul className="flex flex-col">
                    {cancelados.map((r, i) => (
                      <Pessoa key={`${r.leadId}_${i}`} nome={r.nome}>
                        <Nome r={r} /><Chips r={r} />
                        <small className="block text-[12px] text-muted-foreground">{quandoCancelou(r)}</small>
                      </Pessoa>
                    ))}
                  </ul>
                </section>
              )}

              {podeCancelarAula && (
                <div className={SECAO}>
                  {cancelandoAula ? (
                    <div role="group" aria-label="Cancelar esta aula" className="rounded-xl border border-rose-500/30 bg-rose-500/5 px-3.5 py-3">
                      <b className="block text-[13.5px] font-semibold text-foreground">{`Cancelar a aula de ${diaNome.toLowerCase()}, ${ddmm(aula.dia)} às ${aula.inicio}?`}</b>
                      <p className="mt-1 text-[12.5px] text-muted-foreground">
                        {marcados.length === 0 ? 'Ninguém está marcado.'
                          : `${marcados.length === 1 ? 'O aluno marcado ganha' : `Os ${marcados.length} marcados ganham`} 1 crédito da academia, que não conta nas reposições do período.`}
                        {fila.length > 0 && ` ${fila.length === 1 ? 'O 1 da fila sai dela.' : `Os ${fila.length} da fila saem dela.`}`}
                      </p>
                      <label htmlFor="agenda-motivo-aula" className="mb-1.5 mt-3 block text-[12.5px] font-semibold text-foreground">Motivo</label>
                      <input
                        id="agenda-motivo-aula"
                        type="text"
                        autoFocus
                        maxLength={MOTIVO_MAX}
                        value={motivoAula}
                        placeholder="Por exemplo: professora doente"
                        onChange={(e) => { setMotivoAula(e.target.value); setMsg(null); }}
                        className={cn(CAMPO, 'h-10')}
                      />
                      <span className="mt-3 flex justify-end gap-2">
                        <SettingsBtn onClick={() => { setCancelandoAula(false); setMotivoAula(''); setMsg(null); }}>Manter a aula</SettingsBtn>
                        <SettingsBtn kind="soft" aria-disabled={gravando || undefined} onClick={cancelarEstaAula} className="text-rose-700 dark:text-rose-300">
                          {gravando ? 'Cancelando…' : 'Cancelar a aula'}
                        </SettingsBtn>
                      </span>
                    </div>
                  ) : (
                    <>
                      <button type="button" onClick={() => { setMsg(null); setConfirmando(null); setCancelandoAula(true); }} className={cn(LINK_ACAO, 'text-rose-700 dark:text-rose-300')}>
                        <Ban size={15} aria-hidden="true" />Cancelar esta aula
                      </button>
                      <p className="mt-1 text-[12px] text-muted-foreground">Para toda a turma. Quem está marcado ganha crédito da academia.</p>
                    </>
                  )}
                </div>
              )}
            </>
          )}

          {buscando && (
            <>
              {tela === 'marcar' && alunoPode && (
                <div className={SECAO}>
                  <h4 className={H4}>{`Como ${nomeEsc} entra`}</h4>
                  {reposicao && saldoEsc && (
                    <p className="mb-2.5 rounded-xl bg-[var(--mbg)] px-3.5 py-2.5 text-[12.5px] text-foreground">
                      <b className="font-semibold">{textoDoSaldo(saldoEsc)}</b>
                      <small className="block text-[12px] text-muted-foreground">{textoAntesDepois(saldoEsc)}</small>
                    </p>
                  )}
                  <RadioGroup value={como} onValueChange={setComo} aria-label={`Como ${nomeEsc} entra`} className="gap-2">
                    {[
                      reposicao
                        ? { v: 'uma', titulo: 'Só nesta aula, como reposição', texto: `${quando}. Usa 1 crédito: fica com ${textoDoSaldo(depois)}.` }
                        : { v: 'uma', titulo: 'Só nesta aula', texto: `${quando}. Fica com ${sitEsc.uso + 1} de ${sitEsc.limite} aulas de ${modalidade} nesta semana.` },
                      { v: 'fixo', titulo: aulaComecou ? `${toda}, a partir de ${ddmm(desdeNaTela)}` : toda, texto: fixoMotivo ?? `Vira horário fixo a partir de ${ddmm(desdeNaTela)}, sem precisar marcar toda semana.`, off: Boolean(fixoMotivo) && como !== 'fixo' },
                    ].map((o) => (
                      <RadioGroupOption
                        key={o.v}
                        value={o.v}
                        disabled={o.off}
                        className={cn('flex w-full items-start gap-3 rounded-xl border-[1.5px] px-3.5 py-3 text-left', como === o.v ? 'border-brand-600 bg-brand-50 dark:bg-brand-500/10' : 'border-border bg-card')}
                      >
                        <i className={cn('mt-px size-[18px] shrink-0 rounded-full', como === o.v ? 'border-[5px] border-brand-600' : 'border-2 border-slate-400')} aria-hidden="true" />
                        <span>
                          <b className="block text-[13.5px] font-semibold text-foreground">{o.titulo}</b>
                          <small className="block text-[12.5px] text-muted-foreground">{o.texto}</small>
                        </span>
                      </RadioGroupOption>
                    ))}
                  </RadioGroup>
                  {avisoMarcar && (
                    <p className={AVISO}><TriangleAlert className="mt-px size-4 shrink-0" aria-hidden="true" />{avisoMarcar}</p>
                  )}
                </div>
              )}

              {barradoNoLimite && (
                <div className={SECAO}>
                  <h4 className={H4}>{`${nomeEsc} não cabe nesta semana`}</h4>
                  <p className={BARRADO}><TriangleAlert className="mt-px size-4 shrink-0" aria-hidden="true" />{sitEsc.texto}</p>
                  {sitEsc.podeExcecao && (podeExcecao ? (
                    excecaoAberta ? (
                      <div className="mt-3">
                        <label htmlFor="agenda-motivo-excecao" className="mb-1.5 block text-[12.5px] font-semibold text-foreground">Motivo</label>
                        <textarea
                          id="agenda-motivo-excecao"
                          autoFocus
                          rows={3}
                          maxLength={MOTIVO_MAX}
                          value={motivoExc}
                          onChange={(e) => { setMotivoExc(e.target.value); setMsg(null); }}
                          aria-describedby="agenda-motivo-excecao-dica"
                          className={cn(CAMPO, 'py-2')}
                        />
                        <p id="agenda-motivo-excecao-dica" className="mt-1.5 text-[12px] text-muted-foreground">{`Fica na linha do tempo da ficha de ${nomeEsc}, com o seu nome e o motivo. Não gasta crédito de reposição.`}</p>
                      </div>
                    ) : (
                      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                        <p className="text-[12.5px] text-muted-foreground">Dá para marcar com exceção.</p>
                        <SettingsBtn kind="soft" onClick={() => { setExcecaoAberta(true); setMsg(null); }}>Marcar com exceção</SettingsBtn>
                      </div>
                    )
                  ) : (
                    <p className="mt-3 text-[12.5px] text-muted-foreground">A exceção é de quem tem a permissão.</p>
                  ))}
                  {avisoMarcar && excecaoAberta && (
                    <p className={AVISO}><TriangleAlert className="mt-px size-4 shrink-0" aria-hidden="true" />{avisoMarcar}</p>
                  )}
                </div>
              )}

              {tela === 'fila' && alunoPode && sitEsc.comoReposicao && saldoEsc && (
                <div className={SECAO}>
                  <p className="rounded-xl bg-[var(--mbg)] px-3.5 py-2.5 text-[12.5px] text-foreground">
                    <b className="font-semibold">{textoDoSaldo(saldoEsc)}</b>
                    <small className="block text-[12px] text-muted-foreground">Entra na fila como reposição. O crédito só é gasto se a vaga abrir.</small>
                  </p>
                </div>
              )}
            </>
          )}
        </div>

        <footer className="flex items-center gap-2.5 border-t border-border px-6 py-3.5">
          <p role="status" className={cn('min-h-[18px] flex-1 text-[12.5px]', msg?.erro ? 'font-semibold text-rose-600 dark:text-rose-400' : 'text-muted-foreground')}>{status}</p>
          {tela === 'marcar' ? (
            <>
              <SettingsBtn kind="soft" onClick={() => voltarParaAula()}>Cancelar</SettingsBtn>
              {comExcecao ? (
                <SettingsBtn kind="primary" data-exc="gravar" aria-disabled={gravando || undefined} onClick={marcar} className="aria-disabled:cursor-not-allowed aria-disabled:opacity-50">
                  {gravando ? 'Marcando…' : 'Marcar com exceção'}
                </SettingsBtn>
              ) : (
                <SettingsBtn kind="primary" aria-disabled={gravando || !prontoParaGravar || undefined} onClick={marcar} className="aria-disabled:cursor-not-allowed aria-disabled:opacity-50">
                  {gravando ? 'Marcando…' : escolhido ? `Marcar ${nomeEsc}` : 'Marcar'}
                </SettingsBtn>
              )}
            </>
          ) : tela === 'fila' ? (
            <>
              <SettingsBtn kind="soft" onClick={() => voltarParaAula()}>Cancelar</SettingsBtn>
              <SettingsBtn kind="primary" aria-disabled={gravando || !alunoPode || undefined} onClick={porNaFila} className="aria-disabled:cursor-not-allowed aria-disabled:opacity-50">
                {gravando ? 'Gravando…' : escolhido ? `Pôr ${nomeEsc} na fila` : 'Pôr na fila'}
              </SettingsBtn>
            </>
          ) : (
            <SettingsBtn onClick={onClose}>Fechar</SettingsBtn>
          )}
        </footer>
      </SheetContent>
    </Sheet>
  );
}

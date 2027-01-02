// Uma aula aberta na Agenda diária: quem está marcado, a fila, marcar, pôr na
// fila, cancelar, a exceção acima do limite, o horário fixo e o cancelamento da
// aula inteira. O que grava volta pela leitura ao vivo da Agenda. Quem desenha é
// a GavetaDaAula (views/agenda).
import { useMemo, useRef, useState } from 'react';
import { ACTIONS, can, donoFiltro } from '../lib/acesso.js';
import { bloqueioDoCliente, textoDoBloqueio, travaEm, vencidasPorCliente } from '../lib/bloqueioInadimplencia.js';
import { configBloqueio } from '../lib/financeiro/config.js';
import { leParcelas } from '../lib/financeiro/permissoes.js';
import { isClientLead } from '../lib/leads.js';
import { searchPeople } from '../lib/globalSearch.js';
import { DIAS_DA_SEMANA } from '../lib/agenda/grades.js';
import { aulaFutura, fixosVigentes, horarioDaAula, instanteDaAula } from '../lib/agenda/semana.js';
import { avisoDePrazo, proximoDiaDoHorario, situacaoParaFixo, situacaoParaMarcar } from '../lib/agenda/aluno.js';
import { FILA_FALHOU, filaAberta, filaFechaEm, quemSobe, situacaoParaFila } from '../lib/agenda/fila.js';
import { saldoDeReposicao } from '../lib/agenda/reposicao.js';
import { ddmm, diaEmBrasilia, hojeEmBrasilia, somarDias } from '../lib/faltosos/dias.js';
import { aulasDoAluno, aulasGravadasDoHorario } from '../lib/agenda/aulasGravadas.js';
import { pedirCancelar, pedirMarcar } from '../lib/agenda/aulaDaEquipeApi.js';
import { erroConhecido, fraseDoErro } from '../lib/agenda/errosDaAgenda.js';
import { useGeneralConfig } from '../contexts/GeneralConfigContext.jsx';
import { useLeadSearch } from './useLeadSearch.js';
import { useTitulosVencidos } from './useTitulosFinanceiro.js';
import { impedeConfirmar } from '../lib/agenda/presenca.js';
import { cancelarAulasDaAcademia, cancelarReserva, entrarNaFila, marcarAluno, porFixo, sairDaFila } from '../lib/agenda/agendaWrites.js';

const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;
const OCUPA = new Set(['marcada', 'presente', 'faltou']);
const primeiroNome = (nome) => String(nome || 'Aluno').trim().split(/\s+/)[0];
// Os limites de semana que passam pelo saldo (situacaoParaMarcar com `saldo`).
const SEM_SALDO = new Set(['sem-credito', 'reposicoes-usadas']);

export function useAulaAberta({ aula, grade, grades = [], aulas, fixos, contratos, planos, modalities, appUser, db, agora, foraDe = null }) {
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
  const [presencaAberta, setPresencaAberta] = useState(false);
  const [reagendando, setReagendando] = useState(null);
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
  const futura = aulaFutura(aula.dia, aula.inicio, agoraT);
  const marcaAlunos = can(appUser, ACTIONS.AGENDA_MARCAR);
  const daAula = Boolean(appUser?.professorId) && appUser.professorId === aula.professorId && can(appUser, ACTIONS.TELA_AGENDA);
  // O professor marca, cancela e reagenda só nas turmas dele. As regras do Firestore
  // não o deixam gravar a aula: quem grava é o servidor, que confere de quem ela é.
  const doServidor = daAula && !marcaAlunos;
  const deOutro = Boolean(appUser?.professorId) && !marcaAlunos && !daAula;
  const podeMarcar = !passou && !fechada && (marcaAlunos || (daAula && futura));
  const podeFila = marcaAlunos && !passou && !fechada;
  const podeReagendar = (marcaAlunos || daAula) && futura && !fechada;
  const podeExcecao = can(appUser, ACTIONS.AGENDA_EXCECAO);
  const podeCancelarAula = can(appUser, ACTIONS.AGENDA_CANCELAR_AULA) && aula.status === 'aberta' && futura;
  // A presença: o gestor e a recepção em qualquer aula, o professor na dele
  // (as mesmas travas do servidor, em api/_aulaPresenca.js).
  const podeConfirmar = (marcaAlunos || daAula) && impedeConfirmar(aula, { agora: new Date(agoraT), corrigeDepois: marcaAlunos }) === null;
  const confirmada = Boolean(aula.concluidaEm) && !fechada;
  // Acabou e ninguém confirmou: a lista já abre. Na aula em andamento, só no botão.
  const listaDePresenca = podeConfirmar && (presencaAberta || (passou && !confirmada));
  const filaAbre = filaAberta({ aula, agora: agoraT });
  const filaFecha = filaFechaEm({ aula });
  // A busca fica aberta na gaveta (Johnny, 10/12/2026: sem botão embaixo, a
  // barra de pesquisa para procurar e pôr): com vaga ela marca, lotada põe na fila.
  const qualBusca = livres > 0 ? 'marcar' : 'fila';
  const mostraBusca = buscando || (tela === 'aula' && !cancelada && podeMarcar && (livres > 0 || (podeFila && filaAbre)));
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
        () => (doServidor ? pedirMarcar({ chave: aula.chave, leadId: aluno.leadId, motivo }) : marcarAluno({
          db, appUser, aula, grade, aluno, contractId: sitEsc.contrato?.id ?? null, agora: new Date(),
          origem: 'checkin', excecao: { motivo }, fora, modalidadeNome: modalidade,
        })),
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
        () => (doServidor ? pedirMarcar({ chave: aula.chave, leadId: aluno.leadId }) : marcarAluno({
          db, appUser, aula, grade, aluno, contractId: sitEsc.contrato?.id ?? null, agora: new Date(),
          origem: reposicao ? 'reposicao' : 'checkin', creditoUsado: reposicao ? sitEsc.creditoUsado : null,
          excecao: null, fora, modalidadeNome: modalidade,
        })),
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
      if (doServidor) {
        const res = await pedirCancelar({ chave: aula.chave, leadId: r.leadId, foraDoPrazo: !noPrazo });
        return { ...res, subiu: res.subiu && { nome: fila.find((e) => e.leadId === res.subiu.leadId)?.nome } };
      }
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

  // A janela Reagendar grava sozinha e devolve o que dizer.
  const reagendou = (texto) => {
    setReagendando(null);
    setMsg({ texto });
    focarTitulo();
  };

  function tirarDaFila(e) {
    gravar(
      () => sairDaFila({ db, appUser, aula, grade, leadId: e.leadId, agora: new Date() }),
      () => { setMsg({ texto: `${primeiroNome(e.nome)} saiu da fila.` }); focarTitulo(); },
    );
  }

  function cancelarEstaAula(motivo) {
    if (gravando) return;
    if (!motivo.trim()) { setMsg({ texto: 'Escreva o motivo.', erro: true }); return; }
    gravar(
      () => cancelarAulasDaAcademia({ db, appUser, aulas: [aula], grades, motivo, agora: new Date(), foraPorAula: { [aula.chave]: fora } }),
      (res) => {
        setCancelandoAula(false);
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

  return {
    tituloRef, corpoRef, tela, busca, escolhido, como, setComo, confirmando, setConfirmando, gravando, msg, setMsg, excecaoAberta, setExcecaoAberta,
    motivoExc, setMotivoExc, cancelandoAula, setCancelandoAula, setPresencaAberta, buscando, loading, modalidade, diaNome,
    quando, toda, reservas, marcados, naoOcupam, cancelados, fila, fora, fixas, vagas, livres, inicio, passou, cancelada, fechada, podeMarcar,
    podeFila, podeReagendar, deOutro, reagendando, setReagendando, reagendou, podeExcecao, podeCancelarAula, podeConfirmar, confirmada, listaDePresenca, filaAbre, filaFecha, mostraBusca, naFila, desdeNaTela, aulaComecou,
    textoDaSituacao, resultados, saldoEsc, sitEsc, reposicao, barradoNoLimite, comExcecao, fixoMotivo, avisoMarcar, avisoCancelar, nomeEsc, alunoPode,
    prontoParaGravar, voltarParaAula, digitarBusca, escolher, gravar, marcar, porNaFila, cancelar, tirarDaFila, cancelarEstaAula, manter, venceuEm,
    textoFora, status, depois,
  };
}

// A gravação da Agenda (spec 2026-12-03-agendas, seções 5, 6, 7 e 12; tarefa 6
// do plano do PR 2). Tudo em transação, regravando o documento inteiro só com as
// chaves de chavesDaAgenda.js, que são as que a regra aceita. O documento de
// fixos é a fonte do fixo (decisão 3 do plano): pôr e tirar fixo não toca aula,
// e a aula se acerta pela conciliação na leitura e na próxima gravação.
import { collection, doc, runTransaction, serverTimestamp } from 'firebase/firestore';
import { appId, AGENDA_AULAS_PATH, AGENDA_FIXOS_PATH, INTERACTIONS_PATH, LEADS_PATH } from '../firebase.js';
import { AGENDA_FIXO_TYPE, getInteractionSecurityFields } from '../leads.js';
import { ddmm, diaValido, diasEntre, hojeEmBrasilia, somarDias } from '../faltosos/dias.js';
import { contratoDoDia, proximoDiaDoHorario } from './aluno.js';
import { agendaDoContrato } from './regra.js';
import { filaAberta } from './fila.js';
import { DIAS_DA_SEMANA } from './grades.js';
import { CHAVES_AULA, CHAVES_FIXOS } from './chavesDaAgenda.js';
import { aulaFutura, camposDaGrade, conciliarFixos, ehFixoNoDia, fixosVigentes, horarioDaAula, ocupadasDe, segundaDe } from './semana.js';

const lista = (v) => (Array.isArray(v) ? v : []);
const ref = (db, path, id) => doc(db, 'artifacts', appId, 'public', 'data', path, id);
const fixosId = (gradeId, horarioId) => `${gradeId}_${horarioId}`;
// A regra confere atualizadoPorId com request.auth.uid, e o id do cadastro pode não ser o uid.
const uidDe = (appUser) => appUser?.authUid ?? null;

function erro(code, extra = {}) {
  return Object.assign(new Error(code), { code }, extra);
}

const pegar = (obj, chaves) => Object.fromEntries(chaves.filter((k) => obj[k] !== undefined).map((k) => [k, obj[k]]));

// Lê a aula e os fixos do horário e devolve o documento montado e conciliado.
// Concilia só quando a aula ainda é de um horário da grade ativa (horarioDaAula),
// a mesma regra da tela: a aula órfã fica com o que está gravado. A aula da
// grade que ainda não começou grava professor, vagas e duração da grade de agora.
async function lerAula(tx, db, aula, grade, agora) {
  const aulaRef = ref(db, AGENDA_AULAS_PATH, aula.chave);
  const horario = horarioDaAula(grade, aula.dia, aula.chave);
  const [aSnap, fSnap] = await Promise.all([
    tx.get(aulaRef),
    horario ? tx.get(ref(db, AGENDA_FIXOS_PATH, fixosId(grade.id, horario.id))) : null,
  ]);
  const gravado = aSnap.exists() ? aSnap.data() : {};
  if ((gravado.status ?? 'aberta') !== 'aberta') throw erro('AULA_FECHADA');
  const doc0 = {
    gradeId: aula.gradeId, horarioId: aula.horarioId,
    modalidadeId: aula.modalidadeId ?? grade?.modalidadeId ?? null,
    unitId: aula.unitId ?? grade?.unitId ?? null,
    professorId: aula.professorId ?? grade?.professorId ?? null,
    professorName: aula.professorName ?? grade?.professorName ?? null,
    dia: aula.dia, inicio: aula.inicio, duracaoMin: aula.duracaoMin ?? null, vagas: aula.vagas,
    status: 'aberta', fila: [],
    ...gravado,
    ...(horario && aulaFutura(aula.dia, aula.inicio, agora) ? camposDaGrade(grade, horario) : {}),
  };
  const fixosDoc = fSnap?.exists() ? fSnap.data() : null;
  const reservas = horario ? conciliarFixos(gravado.reservas, fixosDoc, doc0.dia) : lista(gravado.reservas);
  return { aulaRef, doc0, reservas, fixosDoc };
}

// `extra`: fila, exceções e os campos do cancelamento pela academia.
function gravarAula(tx, { aulaRef, doc0 }, reservas, appUser, extra = {}) {
  tx.set(aulaRef, pegar({
    ...doc0,
    ...extra,
    reservas,
    ocupadas: ocupadasDe(reservas),
    // Com as canceladas: sem elas o array-contains da ficha não acha a fixa cancelada.
    alunoIds: [...new Set(reservas.map((r) => r?.leadId).filter(Boolean))],
    tenantId: appId,
    atualizadoPorId: uidDe(appUser),
    atualizadoEm: serverTimestamp(),
  }, CHAVES_AULA));
}

const valendo = (r, leadId) => r?.leadId === leadId && r.status !== 'cancelada';

const iso = (agora) => new Date(agora ?? Date.now()).toISOString();
const instanteDe = (agora) => new Date(agora ?? Date.now());
const semCancelamento = (r) => Object.fromEntries(Object.entries(r).filter(([k]) => !k.startsWith('cancelada')));

const LIMITE_FILA = 50;
const MOTIVO_MAX = 200;
const motivoDe = (m) => String(m ?? '').trim().slice(0, MOTIVO_MAX);
const comPonto = (t) => (/[.!?]$/.test(t) ? t : `${t}.`);

// A reserva que o sistema libera (decisão 23 do plano do PR 3): `canceladaNoPrazo`
// null não conta na semana nem gera crédito do aluno.
const liberada = (r, como, agora, appUser) => ({
  ...r, status: 'cancelada', canceladaNoPrazo: null, canceladaComo: como, canceladaEm: iso(agora), canceladaPorUid: uidDe(appUser),
});

// As reservas com uma vaga livre para mais um aluno, liberando quem não ocupa
// vaga (`fora`, o mapa leadId → 'trancado' | 'sem-contrato' que a tela calculou
// para esta aula) só o quanto precisar, na ordem da lista. null se não há vaga.
function abrirVaga(reservas, vagas, fora, agora, appUser) {
  const saida = [...reservas];
  for (let i = 0; i < saida.length && ocupadasDe(saida) >= vagas; i += 1) {
    const como = saida[i]?.status === 'marcada' ? fora?.[saida[i].leadId] : null;
    if (como) saida[i] = liberada(saida[i], como, agora, appUser);
  }
  return ocupadasDe(saida) < vagas ? saida : null;
}

const nomeDoDia = (dia) => (DIAS_DA_SEMANA.find((d) => d.id === (diasEntre(segundaDe(dia), dia) ?? -2) + 1)?.nome ?? '').toLowerCase();
const semFila = (fila, leadId) => lista(fila).filter((e) => e?.leadId !== leadId);

// A fixa cancelada de quem ainda é fixo no dia volta a valer, sem o crédito que
// o cancelamento deu. Um check-in no lugar dela, se cancelado depois, deixaria a
// conciliação pôr a fixa marcada de volta. null quando não há fixa a reativar.
// O avulso do aluno sai; a fixa (que vale ou é histórico) fica.
const semAvulsoDe = (leadId) => (r) => !(r?.leadId === leadId && r.origem !== 'fixo');

function comFixaReativada(reservas, { fixosDoc, doc0 }, leadId, extra = {}) {
  const fixoHoje = lista(fixosDoc?.alunos).some((a) => a?.leadId === leadId && ehFixoNoDia(a, doc0.dia));
  const fixa = fixoHoje && reservas.find((r) => r?.leadId === leadId && r.origem === 'fixo');
  if (!fixa) return null;
  return reservas
    .filter(semAvulsoDe(leadId))
    .map((r) => (r === fixa ? { ...semCancelamento(r), status: 'marcada', ...extra } : r));
}

// `origem: 'reposicao'` com o `creditoUsado` ('academia' ou 'aluno') e `excecao`
// ({ motivo }) vêm da tela (situacaoParaMarcar); a transação não refaz o limite
// nem o saldo. A exceção vai para a lista `excecoes` (a regra só deixa mudar com
// agenda.excecao) e para a linha do tempo da ficha.
export function marcarAluno({
  db, appUser, aula, grade, aluno, contractId, agora, origem = 'checkin', creditoUsado = null, excecao = null, fora = {}, modalidadeNome,
}) {
  const motivo = excecao ? motivoDe(excecao.motivo) : null;
  if (excecao && !motivo) return Promise.reject(erro('MOTIVO_VAZIO'));
  return runTransaction(db, async (tx) => {
    const [lido, lSnap] = await Promise.all([
      lerAula(tx, db, aula, grade, instanteDe(agora)),
      excecao ? tx.get(ref(db, LEADS_PATH, aluno.leadId)) : null,
    ]);
    if (lido.reservas.some((r) => valendo(r, aluno.leadId))) throw erro('JA_MARCADO');
    const aberta = abrirVaga(lido.reservas, lido.doc0.vagas, fora, agora, appUser);
    if (!aberta) throw erro('LOTADA');
    if (excecao && !lSnap.exists()) throw erro('LEAD_SUMIU');
    const marcaExcecao = excecao ? { excecao: { porUid: uidDe(appUser), motivo } } : {};
    const reativada = comFixaReativada(aberta, lido, aluno.leadId, marcaExcecao);
    const reservas = reativada ?? aberta.filter(semAvulsoDe(aluno.leadId));
    if (!reativada) {
      const reposicao = origem === 'reposicao';
      reservas.push({
        leadId: aluno.leadId, nome: aluno.nome ?? null, contractId: contractId ?? null,
        origem: reposicao ? 'reposicao' : 'checkin', status: 'marcada', marcadaEm: iso(agora), porUid: uidDe(appUser),
        ...(reposicao ? { creditoUsado: creditoUsado ?? null } : {}), ...marcaExcecao,
      });
    }
    const extra = { fila: semFila(lido.doc0.fila, aluno.leadId) };
    if (excecao) extra.excecoes = [...new Set([...lista(lido.doc0.excecoes), aluno.leadId])];
    gravarAula(tx, lido, reservas, appUser, extra);
    if (excecao) {
      const quando = [`${nomeDoDia(lido.doc0.dia)}, ${ddmm(lido.doc0.dia)} às ${lido.doc0.inicio}`, modalidadeNome].filter(Boolean).join(', ');
      gravarInteracao(tx, db, {
        leadId: aluno.leadId, lead: lSnap.data(), appUser, gradeId: lido.doc0.gradeId, horarioId: lido.doc0.horarioId,
        text: `Aula com exceção: ${quando}. Motivo: ${comPonto(motivo)}`,
      });
    }
  });
}

// `promover` ([{ leadId, contractId, origem, creditoUsado }], o `promover` do
// quemSobe) é quem da fila cabe, na ordem da fila, conferido pela tela antes da
// transação (a transação do navegador não faz consulta). Sobe o primeiro dessa
// lista que ainda está na fila. Aqui não se refaz a conta do limite nem do saldo
// (limite conhecido). Devolve { subiu: { leadId, nome, origem } | null }.
export function cancelarReserva({ db, appUser, aula, grade, leadId, noPrazo, agora, promover = [], fora = {} }) {
  return runTransaction(db, async (tx) => {
    const instante = instanteDe(agora);
    const lido = await lerAula(tx, db, aula, grade, instante);
    const i = lido.reservas.findIndex((r) => valendo(r, leadId));
    if (i < 0) throw erro('NAO_MARCADO');
    let reservas = [...lido.reservas];
    // O avulso de quem virou fixo no mesmo dia é a reserva do fixo: cancelado como
    // fixa, a conciliação não põe a fixa marcada de volta.
    const fixoHoje = lista(lido.fixosDoc?.alunos).some((a) => a?.leadId === leadId && ehFixoNoDia(a, lido.doc0.dia));
    reservas[i] = {
      ...reservas[i], ...(fixoHoje ? { origem: 'fixo' } : {}), status: 'cancelada', canceladaNoPrazo: noPrazo === true,
      canceladaEm: iso(agora), canceladaPorUid: uidDe(appUser),
    };
    // Vagas baixadas na grade: a regra recusaria com permission-denied.
    if (ocupadasDe(reservas) > lido.doc0.vagas) throw erro('ACIMA_DAS_VAGAS');

    // A promoção acontece na mesma gravação, antes de a fila fechar (decisão 7).
    let fila = lista(lido.doc0.fila);
    let subiu = null;
    const aberta = filaAberta({ aula: lido.doc0, prazos: grade?.prazos ?? aula?.prazos, agora: instante });
    const entrada = aberta ? fila.find((e) => e?.leadId && e.leadId !== leadId && lista(promover).some((p) => p?.leadId === e.leadId)
      && !reservas.some((r) => valendo(r, e.leadId))) : null;
    const comVaga = entrada ? abrirVaga(reservas, lido.doc0.vagas, fora, agora, appUser) : null;
    if (comVaga) {
      const p = lista(promover).find((x) => x?.leadId === entrada.leadId);
      const reativada = comFixaReativada(comVaga, lido, entrada.leadId, { daFila: true });
      const reposicao = !reativada && p.origem === 'reposicao';
      const origem = reativada ? 'fixo' : reposicao ? 'reposicao' : 'checkin';
      reservas = reativada ?? [...comVaga.filter(semAvulsoDe(entrada.leadId)), {
        leadId: entrada.leadId, nome: entrada.nome ?? null, contractId: p.contractId ?? null,
        origem, status: 'marcada', marcadaEm: iso(agora), porUid: uidDe(appUser),
        daFila: true, ...(reposicao ? { creditoUsado: p.creditoUsado ?? null } : {}),
      }];
      fila = semFila(fila, entrada.leadId);
      subiu = { leadId: entrada.leadId, nome: entrada.nome ?? null, origem };
    }
    gravarAula(tx, lido, reservas, appUser, { fila });
    return { subiu };
  });
}

// Entrar na fila não gasta crédito: a tela confere a situação (situacaoParaFila).
export function entrarNaFila({ db, appUser, aula, grade, aluno, agora, fora = {} }) {
  return runTransaction(db, async (tx) => {
    const instante = instanteDe(agora);
    const lido = await lerAula(tx, db, aula, grade, instante);
    if (lido.reservas.some((r) => valendo(r, aluno.leadId))) throw erro('JA_MARCADO');
    const fila = lista(lido.doc0.fila);
    if (fila.some((e) => e?.leadId === aluno.leadId)) throw erro('JA_NA_FILA');
    // Fecha antes do início (filaFechaMin), então cobre também a aula que já começou.
    if (!filaAberta({ aula: lido.doc0, prazos: grade?.prazos ?? aula?.prazos, agora: instante })) throw erro('FILA_FECHADA');
    if (abrirVaga(lido.reservas, lido.doc0.vagas, fora, agora, appUser)) throw erro('TEM_VAGA');
    if (fila.length >= LIMITE_FILA) throw erro('FILA_CHEIA');
    gravarAula(tx, lido, lido.reservas, appUser, {
      fila: [...fila, { leadId: aluno.leadId, nome: aluno.nome ?? null, entrouEm: iso(agora), porUid: uidDe(appUser) }],
    });
  });
}

export function sairDaFila({ db, appUser, aula, grade, leadId, agora }) {
  return runTransaction(db, async (tx) => {
    const lido = await lerAula(tx, db, aula, grade, instanteDe(agora));
    const fila = lista(lido.doc0.fila);
    if (!fila.some((e) => e?.leadId === leadId)) throw erro('NAO_NA_FILA');
    gravarAula(tx, lido, lido.reservas, appUser, { fila: semFila(fila, leadId) });
  });
}

// Cancela uma aula ou as de um dia numa transação só (decisão 22). Pula a que
// já não está aberta ou já começou. O marcado ganha o crédito da academia; o
// que está fora (`foraPorAula[chave]`, o mapa da tela) só é liberado. Devolve
// { aulas, alunos }: quantas aulas e quantos alunos ganharam crédito.
export function cancelarAulasDaAcademia({ db, appUser, aulas, grades, motivo, agora, foraPorAula = {} }) {
  const m = motivoDe(motivo);
  if (!m) return Promise.reject(erro('MOTIVO_VAZIO'));
  const instante = instanteDe(agora);
  return runTransaction(db, async (tx) => {
    const lidos = await Promise.all(lista(aulas).map((a) => lerAula(tx, db, a, lista(grades).find((g) => g?.id === a.gradeId) ?? null, instante)
      .catch((e) => (e?.code === 'AULA_FECHADA' ? null : Promise.reject(e)))));
    let nAulas = 0;
    let nAlunos = 0;
    lidos.forEach((lido, i) => {
      if (!lido || !aulaFutura(lido.doc0.dia, lido.doc0.inicio, instante)) return;
      const fora = foraPorAula[aulas[i].chave] ?? {};
      const reservas = lido.reservas.map((r) => {
        if (r?.status !== 'marcada') return r;
        if (fora[r.leadId]) return liberada(r, fora[r.leadId], agora, appUser);
        // A reposição cancelada só devolve o gasto (creditoNascido, reposicao.js).
        if (r.origem !== 'reposicao') nAlunos += 1;
        return { ...liberada(r, 'academia', agora, appUser), creditoDaAcademia: true };
      });
      nAulas += 1;
      gravarAula(tx, lido, reservas, appUser, {
        fila: [], status: 'cancelada', canceladaPor: { uid: uidDe(appUser), nome: appUser?.name ?? null }, canceladaMotivo: m,
      });
    });
    return { aulas: nAulas, alunos: nAlunos };
  });
}

// A cascata do contrato cancelado (decisão 24): relê cada aula de `chaves` e
// libera a reserva marcada do aluno a partir de `aPartirDe`, quando nenhum dos
// `contratosQueFicam` cobre a modalidade no dia. A aula de modalidade que o
// `contratoCancelado` não cobria fica como está. Sem crédito. Grava só as que mudaram.
export function cancelarAulasDoContrato({ db, appUser, leadId, contratoCancelado, chaves, aPartirDe, contratosQueFicam, planos, agora }) {
  const instante = instanteDe(agora);
  const doCancelado = agendaDoContrato(contratoCancelado, lista(planos).find((p) => p?.id === contratoCancelado?.planId));
  return runTransaction(db, async (tx) => {
    const refs = lista(chaves).map((c) => ref(db, AGENDA_AULAS_PATH, c));
    const snaps = await Promise.all(refs.map((r) => tx.get(r)));
    let n = 0;
    snaps.forEach((snap, i) => {
      const d = snap.exists() ? snap.data() : null;
      if (!d || (d.status ?? 'aberta') !== 'aberta' || !(d.dia >= aPartirDe) || !aulaFutura(d.dia, d.inicio, instante)) return;
      if (!doCancelado[d.modalidadeId]) return;
      if (contratoDoDia({ contratos: contratosQueFicam, planos, leadId, modalidadeId: d.modalidadeId, dia: d.dia })) return;
      let mudou = false;
      const reservas = lista(d.reservas).map((r) => {
        if (r?.leadId !== leadId || r.status !== 'marcada') return r;
        mudou = true;
        return liberada(r, 'contrato', agora, appUser);
      });
      if (!mudou) return;
      n += 1;
      gravarAula(tx, { aulaRef: refs[i], doc0: d }, reservas, appUser);
    });
    return { aulas: n };
  });
}

function textoDoFixo(horario, modalidadeNome, fim) {
  const dia = (DIAS_DA_SEMANA.find((d) => d.id === Number(horario?.diaSemana))?.nome ?? '').toLowerCase();
  return [`${dia} às ${horario?.inicio ?? ''}`, modalidadeNome, fim].filter(Boolean).join(', ');
}

// A linha do tempo de pôr e tirar fixo e da aula com exceção: não é contato e
// não toca o lead (decisão 15 do PR 2, 19 do PR 3).
function gravarInteracao(tx, db, { leadId, lead, appUser, text, gradeId, horarioId }) {
  tx.set(doc(collection(db, 'artifacts', appId, 'public', 'data', INTERACTIONS_PATH)), {
    leadId,
    leadName: lead?.name ?? null,
    type: AGENDA_FIXO_TYPE,
    text,
    gradeId,
    horarioId,
    consultantName: appUser?.name || null,
    ...getInteractionSecurityFields(lead, appUser),
    actorId: appUser?.id || null,
    actorAuthUid: appUser?.authUid || null,
    createdAt: serverTimestamp(),
  });
}

// A regra aceita até 50 entradas: passando disso, sai o retirado mais antigo.
// shortcut: o cortado perde também as aulas passadas em que a reserva fixa dele
// ainda estava `marcada` (sem presença lançada), gravadas ou não, porque a leitura
// concilia toda aula de horário da grade. Só com mais de 50 entradas no mesmo
// horário; guardar o histórico fora do documento se isso acontecer.
const LIMITE_FIXOS = 50;
function semPassarDoLimite(alunos) {
  const saida = [...alunos];
  while (saida.length > LIMITE_FIXOS) {
    const velhos = saida.filter((a) => a?.ate).sort((a, b) => a.ate.localeCompare(b.ate));
    if (!velhos.length) break;
    saida.splice(saida.indexOf(velhos[0]), 1);
  }
  return saida;
}

function gravarFixos(tx, fixosRef, { grade, horario, alunos, appUser }) {
  tx.set(fixosRef, pegar({
    tenantId: appId,
    gradeId: grade.id,
    horarioId: horario.id,
    modalidadeId: grade.modalidadeId ?? null,
    alunos,
    alunoIds: alunos.map((a) => a.leadId),
    atualizadoPorId: uidDe(appUser),
    atualizadoEm: serverTimestamp(),
  }, CHAVES_FIXOS));
}

// `aulasGravadas`: as chaves das aulas deste horário a partir de `desde`, que a
// tela consultou antes (decisão 4). Aqui elas são relidas. `semContrato`: os
// leadId dos fixos vigentes sem contrato valendo no `desde`, que a tela calculou
// (decisão 8 do PR 3). Eles não seguram a vaga: com o horário cheio, saem até
// sobrar a vaga, os de `desde` mais antigo primeiro, com a linha na ficha.
export function porFixo({ db, appUser, grade, horario, aluno, desde, aulasGravadas = [], modalidadeNome, semContrato = [] }) {
  if (!diaValido(desde)) return Promise.reject(erro('DESDE_INVALIDO'));
  return runTransaction(db, async (tx) => {
    const fixosRef = ref(db, AGENDA_FIXOS_PATH, fixosId(grade.id, horario.id));
    const leadRef = ref(db, LEADS_PATH, aluno.leadId);
    const [fSnap, lSnap, ...aulas] = await Promise.all([
      tx.get(fixosRef), tx.get(leadRef), ...aulasGravadas.map((c) => tx.get(ref(db, AGENDA_AULAS_PATH, c))),
    ]);
    const fDoc = fSnap.exists() ? fSnap.data() : null;
    const vigentes = fixosVigentes(fDoc);
    if (vigentes.some((a) => a.leadId === aluno.leadId)) throw erro('JA_FIXO');
    const vagas = Number(horario.vagas);
    if (vigentes.filter((a) => !semContrato.includes(a.leadId)).length >= vagas) throw erro('SEM_VAGA_DE_FIXO');
    const saem = vigentes
      .filter((a) => semContrato.includes(a.leadId))
      .sort((a, b) => String(a.desde).localeCompare(String(b.desde)))
      .slice(0, Math.max(0, vigentes.length - vagas + 1));
    const leadsQueSaem = await Promise.all(saem.map((a) => tx.get(ref(db, LEADS_PATH, a.leadId))));

    // O retirado fica como histórico; pôr de novo cria outra entrada. O sem
    // contrato que começaria depois do novo sai do documento, como no tirarFixo.
    const atuais = lista(fDoc?.alunos).flatMap((a) => (!saem.includes(a) ? [a] : a.desde < desde ? [{ ...a, ate: desde }] : []));
    const alunos = semPassarDoLimite([...atuais, { leadId: aluno.leadId, nome: aluno.nome ?? null, desde, porUid: uidDe(appUser) }]);
    // As aulas daqui para a frente seguem as vagas da grade de agora.
    const lotada = aulas
      .filter((s) => s.exists())
      .map((s) => s.data())
      .filter((d) => d.dia >= desde && (d.status ?? 'aberta') === 'aberta')
      .sort((a, b) => a.dia.localeCompare(b.dia))
      .find((d) => ocupadasDe(conciliarFixos(d.reservas, { alunos }, d.dia)) > vagas);
    if (lotada) throw erro('AULA_LOTADA', { dia: lotada.dia, proximoDia: somarDias(lotada.dia, 7) });
    if (!lSnap.exists()) throw erro('LEAD_SUMIU');

    gravarFixos(tx, fixosRef, { grade, horario, alunos, appUser });
    gravarInteracao(tx, db, {
      leadId: aluno.leadId, lead: lSnap.data(), appUser, gradeId: grade.id, horarioId: horario.id,
      text: `Horário fixo: ${textoDoFixo(horario, modalidadeNome, `a partir de ${ddmm(desde)}`)}.`,
    });
    saem.forEach((a, i) => {
      if (!leadsQueSaem[i].exists()) return;
      gravarInteracao(tx, db, {
        leadId: a.leadId, lead: leadsQueSaem[i].data(), appUser, gradeId: grade.id, horarioId: horario.id,
        text: `Horário fixo retirado: ${textoDoFixo(horario, modalidadeNome, 'sem contrato valendo')}.`,
      });
    });
  });
}

// Tirar fixo não apaga o aluno: grava `ate`, a primeira aula do horário que
// ainda não começou (o mesmo critério do `desde` do Pôr, proximoDiaDoHorario).
// As aulas de antes continuam com ele e a vaga de fixo libera na hora (spec §12).
// O fixo que ainda nem tinha começado sai do documento.
export function tirarFixo({ db, appUser, grade, horario, leadId, modalidadeNome, agora }) {
  const instante = instanteDe(agora);
  const ate = proximoDiaDoHorario({ horario, hoje: hojeEmBrasilia(instante), agora: instante });
  return runTransaction(db, async (tx) => {
    const fixosRef = ref(db, AGENDA_FIXOS_PATH, fixosId(grade.id, horario.id));
    const [fSnap, lSnap] = await Promise.all([tx.get(fixosRef), tx.get(ref(db, LEADS_PATH, leadId))]);
    const atuais = lista(fSnap.exists() ? fSnap.data().alunos : []);
    const alvo = atuais.find((a) => a?.leadId === leadId && !a.ate);
    if (!alvo) throw erro('NAO_FIXO');
    const alunos = atuais.flatMap((a) => (a !== alvo ? [a] : alvo.desde < ate ? [{ ...alvo, ate }] : []));

    gravarFixos(tx, fixosRef, { grade, horario, alunos, appUser });
    // Lead apagado: tira o fixo mesmo assim, sem linha do tempo para ninguém ler.
    if (lSnap.exists()) {
      gravarInteracao(tx, db, {
        leadId, lead: lSnap.data(), appUser, gradeId: grade.id, horarioId: horario.id,
        text: `Horário fixo retirado: ${textoDoFixo(horario, modalidadeNome)}.`,
      });
    }
  });
}

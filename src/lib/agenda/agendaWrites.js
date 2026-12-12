// A gravação da Agenda (spec 2026-12-03-agendas, seções 5, 6, 7 e 12; tarefa 6
// do plano do PR 2). Tudo em transação, regravando o documento inteiro só com as
// chaves de chavesDaAgenda.js, que são as que a regra aceita. O documento de
// fixos é a fonte do fixo (decisão 3 do plano): pôr e tirar fixo não toca aula,
// e a aula se acerta pela conciliação na leitura e na próxima gravação.
// A conta de marcar, cancelar e da fila mora em reservas.js, a mesma do
// servidor que atende o app do aluno (api/_coachAgendaDados.js).
import { collection, doc, runTransaction, serverTimestamp } from 'firebase/firestore';
import { appId, AGENDA_AULAS_PATH, AGENDA_FIXOS_PATH, INTERACTIONS_PATH, LEADS_PATH } from '../firebase.js';
import { AGENDA_FIXO_TYPE, getInteractionSecurityFields } from '../leads.js';
import { ddmm, diaValido, diasEntre, hojeEmBrasilia, somarDias } from '../faltosos/dias.js';
import { contratoDoDia, proximoDiaDoHorario } from './aluno.js';
import { agendaDoContrato } from './regra.js';
import { DIAS_DA_SEMANA } from './grades.js';
import { CHAVES_FIXOS } from './chavesDaAgenda.js';
import { aulaFutura, conciliarFixos, fixosVigentes, ocupadasDe, segundaDe } from './semana.js';
import {
  cancelarNoLido, docDaAula, entrarNaFilaDoLido, erroDaAgenda as erro, horarioParaLer, instanteDe, liberada as liberadaPor,
  marcarNoLido, montarLido, pegar, sairDaFilaDoLido,
} from './reservas.js';

const lista = (v) => (Array.isArray(v) ? v : []);
const ref = (db, path, id) => doc(db, 'artifacts', appId, 'public', 'data', path, id);
const fixosId = (gradeId, horarioId) => `${gradeId}_${horarioId}`;
// A regra confere atualizadoPorId com request.auth.uid, e o id do cadastro pode não ser o uid.
const uidDe = (appUser) => appUser?.authUid ?? null;
const liberada = (r, como, agora, appUser) => liberadaPor(r, como, agora, uidDe(appUser));

// Lê a aula e os fixos do horário e devolve o documento montado e conciliado
// (montarLido, em reservas.js).
async function lerAula(tx, db, aula, grade, agora) {
  const aulaRef = ref(db, AGENDA_AULAS_PATH, aula.chave);
  const horario = horarioParaLer(aula, grade);
  const [aSnap, fSnap] = await Promise.all([
    tx.get(aulaRef),
    horario ? tx.get(ref(db, AGENDA_FIXOS_PATH, fixosId(grade.id, horario.id))) : null,
  ]);
  const lido = montarLido({
    aula, grade, gravado: aSnap.exists() ? aSnap.data() : null, fixosDoc: fSnap?.exists() ? fSnap.data() : null, agora,
  });
  return { aulaRef, ...lido };
}

// `extra`: fila, exceções e os campos do cancelamento pela academia.
function gravarAula(tx, lido, reservas, appUser, extra = {}) {
  tx.set(lido.aulaRef, docDaAula(lido, reservas, { tenantId: appId, porId: uidDe(appUser), carimbo: serverTimestamp() }, extra));
}

const MOTIVO_MAX = 200;
const motivoDe = (m) => String(m ?? '').trim().slice(0, MOTIVO_MAX);
const comPonto = (t) => (/[.!?]$/.test(t) ? t : `${t}.`);

const nomeDoDia = (dia) => (DIAS_DA_SEMANA.find((d) => d.id === (diasEntre(segundaDe(dia), dia) ?? -2) + 1)?.nome ?? '').toLowerCase();

// `origem: 'reposicao'` com o `creditoUsado` ('academia', 'fixo' ou 'aluno') e `excecao`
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
    const marca = excecao ? { excecao: { porUid: uidDe(appUser), motivo } } : {};
    const { reservas, fila } = marcarNoLido(lido, {
      aluno, contractId, agora, porUid: uidDe(appUser), origem, creditoUsado, fora, marca,
    });
    if (excecao && !lSnap.exists()) throw erro('LEAD_SUMIU');
    const extra = { fila };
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
    const lido = await lerAula(tx, db, aula, grade, instanteDe(agora));
    const { reservas, fila, subiu } = cancelarNoLido(lido, {
      leadId, noPrazo, agora, porUid: uidDe(appUser), promover, fora, prazos: grade?.prazos ?? aula?.prazos,
    });
    gravarAula(tx, lido, reservas, appUser, { fila });
    return { subiu };
  });
}

// Entrar na fila não gasta crédito: a tela confere a situação (situacaoParaFila).
export function entrarNaFila({ db, appUser, aula, grade, aluno, agora, fora = {} }) {
  return runTransaction(db, async (tx) => {
    const lido = await lerAula(tx, db, aula, grade, instanteDe(agora));
    const fila = entrarNaFilaDoLido(lido, { aluno, agora, porUid: uidDe(appUser), fora, prazos: grade?.prazos ?? aula?.prazos });
    gravarAula(tx, lido, lido.reservas, appUser, { fila });
  });
}

export function sairDaFila({ db, appUser, aula, grade, leadId, agora }) {
  return runTransaction(db, async (tx) => {
    const lido = await lerAula(tx, db, aula, grade, instanteDe(agora));
    gravarAula(tx, lido, lido.reservas, appUser, { fila: sairDaFilaDoLido(lido, leadId) });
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

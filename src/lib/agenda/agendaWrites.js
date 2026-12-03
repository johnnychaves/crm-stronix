// A gravação da Agenda (spec 2026-12-03-agendas, seções 5, 6, 7 e 12; tarefa 6
// do plano do PR 2). Tudo em transação, regravando o documento inteiro só com as
// chaves de chavesDaAgenda.js, que são as que a regra aceita. O documento de
// fixos é a fonte do fixo (decisão 3 do plano): pôr e tirar fixo não toca aula,
// e a aula se acerta pela conciliação na leitura e na próxima gravação.
import { collection, doc, runTransaction, serverTimestamp } from 'firebase/firestore';
import { appId, AGENDA_AULAS_PATH, AGENDA_FIXOS_PATH, INTERACTIONS_PATH, LEADS_PATH } from '../firebase.js';
import { AGENDA_FIXO_TYPE, getInteractionSecurityFields } from '../leads.js';
import { ddmm, diaValido, hojeEmBrasilia, somarDias } from '../faltosos/dias.js';
import { proximoDiaDoHorario } from './aluno.js';
import { DIAS_DA_SEMANA } from './grades.js';
import { CHAVES_AULA, CHAVES_FIXOS } from './chavesDaAgenda.js';
import { aulaFutura, camposDaGrade, conciliarFixos, ehFixoNoDia, fixosVigentes, horarioDaAula, ocupadasDe } from './semana.js';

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

function gravarAula(tx, { aulaRef, doc0 }, reservas, appUser) {
  tx.set(aulaRef, pegar({
    ...doc0,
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

export function marcarAluno({ db, appUser, aula, grade, aluno, contractId, agora }) {
  return runTransaction(db, async (tx) => {
    const lido = await lerAula(tx, db, aula, grade, instanteDe(agora));
    if (lido.reservas.some((r) => valendo(r, aluno.leadId))) throw erro('JA_MARCADO');
    if (ocupadasDe(lido.reservas) >= lido.doc0.vagas) throw erro('LOTADA');
    const fixoHoje = lista(lido.fixosDoc?.alunos).some((a) => a?.leadId === aluno.leadId && ehFixoNoDia(a, lido.doc0.dia));
    const fixa = fixoHoje && lido.reservas.find((r) => r?.leadId === aluno.leadId && r.origem === 'fixo');
    // A fixa cancelada de quem ainda é fixo volta a valer. Um check-in no lugar
    // dela, se cancelado depois, deixaria a conciliação pôr a fixa marcada de volta.
    const reservas = lido.reservas
      .filter((r) => !(r?.leadId === aluno.leadId && r.origem !== 'fixo'))
      .map((r) => (r === fixa ? { ...semCancelamento(r), status: 'marcada' } : r));
    if (!fixa) {
      reservas.push({
        leadId: aluno.leadId, nome: aluno.nome ?? null, contractId: contractId ?? null,
        origem: 'checkin', status: 'marcada', marcadaEm: iso(agora), porUid: uidDe(appUser),
      });
    }
    gravarAula(tx, lido, reservas, appUser);
  });
}

export function cancelarReserva({ db, appUser, aula, grade, leadId, noPrazo, agora }) {
  return runTransaction(db, async (tx) => {
    const lido = await lerAula(tx, db, aula, grade, instanteDe(agora));
    const i = lido.reservas.findIndex((r) => valendo(r, leadId));
    if (i < 0) throw erro('NAO_MARCADO');
    const reservas = [...lido.reservas];
    // O avulso de quem virou fixo no mesmo dia é a reserva do fixo: cancelado como
    // fixa, a conciliação não põe a fixa marcada de volta.
    const fixoHoje = lista(lido.fixosDoc?.alunos).some((a) => a?.leadId === leadId && ehFixoNoDia(a, lido.doc0.dia));
    reservas[i] = {
      ...reservas[i], ...(fixoHoje ? { origem: 'fixo' } : {}), status: 'cancelada', canceladaNoPrazo: noPrazo === true,
      canceladaEm: iso(agora), canceladaPorUid: uidDe(appUser),
    };
    // Vagas baixadas na grade: a regra recusaria com permission-denied.
    if (ocupadasDe(reservas) > lido.doc0.vagas) throw erro('ACIMA_DAS_VAGAS');
    gravarAula(tx, lido, reservas, appUser);
  });
}

function textoDoFixo(horario, modalidadeNome, fim) {
  const dia = (DIAS_DA_SEMANA.find((d) => d.id === Number(horario?.diaSemana))?.nome ?? '').toLowerCase();
  return [`${dia} às ${horario?.inicio ?? ''}`, modalidadeNome, fim].filter(Boolean).join(', ');
}

// A linha do tempo de pôr e tirar fixo: não é contato e não toca o lead (decisão 15).
function gravarInteracao(tx, db, { leadId, lead, appUser, text, grade, horario }) {
  tx.set(doc(collection(db, 'artifacts', appId, 'public', 'data', INTERACTIONS_PATH)), {
    leadId,
    leadName: lead?.name ?? null,
    type: AGENDA_FIXO_TYPE,
    text,
    gradeId: grade.id,
    horarioId: horario.id,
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
// tela consultou antes (decisão 4). Aqui elas são relidas.
export function porFixo({ db, appUser, grade, horario, aluno, desde, aulasGravadas = [], modalidadeNome }) {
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
    if (vigentes.length >= Number(horario.vagas)) throw erro('SEM_VAGA_DE_FIXO');

    // O retirado fica como histórico; pôr de novo cria outra entrada.
    const alunos = semPassarDoLimite([...lista(fDoc?.alunos), { leadId: aluno.leadId, nome: aluno.nome ?? null, desde, porUid: uidDe(appUser) }]);
    // As aulas daqui para a frente seguem as vagas da grade de agora.
    const lotada = aulas
      .filter((s) => s.exists())
      .map((s) => s.data())
      .filter((d) => d.dia >= desde && (d.status ?? 'aberta') === 'aberta')
      .sort((a, b) => a.dia.localeCompare(b.dia))
      .find((d) => ocupadasDe(conciliarFixos(d.reservas, { alunos }, d.dia)) > Number(horario.vagas));
    if (lotada) throw erro('AULA_LOTADA', { dia: lotada.dia, proximoDia: somarDias(lotada.dia, 7) });
    if (!lSnap.exists()) throw erro('LEAD_SUMIU');

    gravarFixos(tx, fixosRef, { grade, horario, alunos, appUser });
    gravarInteracao(tx, db, {
      leadId: aluno.leadId, lead: lSnap.data(), appUser, grade, horario,
      text: `Horário fixo: ${textoDoFixo(horario, modalidadeNome, `a partir de ${ddmm(desde)}`)}.`,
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
        leadId, lead: lSnap.data(), appUser, grade, horario,
        text: `Horário fixo retirado: ${textoDoFixo(horario, modalidadeNome)}.`,
      });
    }
  });
}

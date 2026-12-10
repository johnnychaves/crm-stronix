// src/lib/agenda/horariosExpWrites.js
// Gravação dos horários de aula experimental e de visita: o cadastro (em
// stronix_config/general) e a vaga do agendamento (stronix_exp_vagas). As
// contas moram em horariosExp.js.
import { collection, doc, getDoc, getDocs, query, serverTimestamp, setDoc, where } from 'firebase/firestore';
import { appId, AULAS_PATH, CONFIG_GENERAL_ID, CONFIG_PATH, EXP_VAGAS_PATH } from '../firebase.js';
import { TIPOS_DE_HORARIO, chaveDoDia, idDaVaga, normalizarHorariosExp, vagaParaGravar, vagaParaGravarDoc } from './horariosExp.js';

const base = (db, ...p) => ['artifacts', appId, 'public', 'data', ...p];

// O campo de cada tipo em stronix_config/general.
export const CAMPO_DOS_HORARIOS = Object.freeze({
  [TIPOS_DE_HORARIO.AULA]: 'horariosExperimental',
  [TIPOS_DE_HORARIO.VISITA]: 'horariosVisita',
});

// Grava a lista inteira do tipo (o merge troca a lista toda).
export async function salvarHorariosExp(db, tipo, horarios) {
  const campo = CAMPO_DOS_HORARIOS[tipo];
  if (!campo) throw new Error('tipo de horário desconhecido');
  await setDoc(
    doc(db, ...base(db, CONFIG_PATH, CONFIG_GENERAL_ID)),
    { [campo]: normalizarHorariosExp(horarios, tipo), updatedAt: serverTimestamp() },
    { merge: true },
  );
}

const fimDoDia = (d) => { const f = new Date(d); f.setHours(23, 59, 59, 999); return f; };
const comecoDoDia = (d) => { const f = new Date(d); f.setHours(0, 0, 0, 0); return f; };

// Lê na hora de gravar os registros do dia e as vagas do horário, e diz qual
// vaga gravar ({ n }), se o registro já tem uma ({ jaTem }) ou se o horário
// encheu (null). Os registros do dia pegam também o que encosta no horário
// vindo da véspera, porque a janela é o dia inteiro e os horários terminam no
// mesmo dia.
// No encaixe, `inicio` é o começo do horário cruzado e `inicioDoRegistro`, o do
// agendamento (encaixe.js).
export async function conferirVaga({ db, horario, inicio, inicioDoRegistro = inicio, aulaId, tipo, modalities, units }) {
  const snap = await getDocs(query(
    collection(db, ...base(db, AULAS_PATH)),
    where('scheduledFor', '>=', comecoDoDia(inicio)),
    where('scheduledFor', '<=', fimDoDia(inicio)),
  ));
  const registros = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
  const dia = chaveDoDia(inicio);
  const vagas = await Promise.all(Array.from({ length: horario.vagas }, async (_, i) => {
    const v = await getDoc(doc(db, ...base(db, EXP_VAGAS_PATH, idDaVaga(horario.id, dia, i + 1))));
    return v.exists() ? v.data() : null;
  }));
  // A vaga gravada pode apontar para um registro de outro dia (movido): ele
  // não está na leitura do dia, e a conta o trata como vencido.
  return vagaParaGravar({ horario, inicio, inicioDoRegistro, registros, vagas, aulaId, tipo, modalities, units });
}

// A vaga no mesmo lote do agendamento. Se outra pessoa gravou a mesma vaga
// antes, a regra recusa o lote inteiro.
// `inicio` é o instante do agendamento (o encaixe grava a vaga de cada horário
// que cruza com o instante dele, no mesmo dia).
export function gravarVagaNoLote(batch, { db, horario, inicio, n, aulaId, appUser }) {
  batch.set(
    doc(db, ...base(db, EXP_VAGAS_PATH, idDaVaga(horario.id, chaveDoDia(inicio), n))),
    vagaParaGravarDoc({ tenantId: appId, horario, inicio, n, aulaId, porUid: appUser?.authUid || null, em: serverTimestamp() }),
  );
}

// Renomear uma modalidade leva o nome novo a tudo que a guarda por nome. O lead
// guarda o nome em `appointmentModality`; com o Stronix 2.0, o freepass (e o
// resumo dele no lead) e os registros de aula também. `appointmentFreepassOf`
// (visitante.js) compara o nome do agendamento com o do freepass, então uma
// cópia que ficasse com o nome velho esconde o andamento do freepass do "A
// seguir", da Meta e da coluna Passe livre.
import { collection, doc, getDocs, query, where } from 'firebase/firestore';
import { appId, AULAS_PATH, FREEPASS_PATH, LEADS_PATH } from './firebase.js';
import { commitOpsInChunks } from './funnels.js';
import { leadsWhere } from './settingsLeads.js';

const col = (db, path) => collection(db, 'artifacts', appId, 'public', 'data', path);
const idsWhere = async (db, path, field, value) =>
  (await getDocs(query(col(db, path), where(field, '==', value)))).docs.map((d) => d.id);

// Os campos de cada lead que mudam juntos, numa gravação só por lead. Devolve se
// algum lead mudou, para a tela reler a lista.
export async function renameModalityCascade(db, { modalityId, oldName, newName, freepassOn = false }) {
  const leads = new Map();
  const mark = (id, data) => leads.set(id, { ...leads.get(id), ...data });
  (await leadsWhere(db, 'appointmentModality', '==', oldName)).forEach((l) => mark(l.id, { appointmentModality: newName }));

  const ops = [];
  if (freepassOn) {
    (await leadsWhere(db, 'freepassModalidadeName', '==', oldName)).forEach((l) => mark(l.id, { freepassModalidadeName: newName }));
    // O freepass tem o id da modalidade, que não muda com o nome.
    for (const id of await idsWhere(db, FREEPASS_PATH, 'modalidadeId', modalityId)) {
      ops.push({ ref: doc(col(db, FREEPASS_PATH), id), data: { modalidadeName: newName } });
    }
    for (const id of await idsWhere(db, AULAS_PATH, 'modality', oldName)) {
      ops.push({ ref: doc(col(db, AULAS_PATH), id), data: { modality: newName } });
    }
  }
  for (const [id, data] of leads) ops.push({ ref: doc(col(db, LEADS_PATH), id), data });
  if (ops.length === 0) return { leadsMudaram: false };
  await commitOpsInChunks(db, ops, 400);
  return { leadsMudaram: leads.size > 0 };
}

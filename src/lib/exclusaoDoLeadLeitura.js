// src/lib/exclusaoDoLeadLeitura.js
// Lê, na hora do Excluir, o que pode estar em aberto no lead (parcelas, aulas e
// horários fixos) e devolve a conta do exclusaoDoLead.js. Parcelas, aulas e
// fixos só existem com o Stronix 2.0 (`modulo`); os contratos e os freepasses a
// ficha já tem.
import { collection, getDocs, query, where } from 'firebase/firestore';
import { appId, TITULOS_PATH, AGENDA_FIXOS_PATH } from './firebase.js';
import { aulasDoAluno } from './agenda/aulasGravadas.js';
import { hojeEmBrasilia } from './financeiro/titulos.js';
import { pendenciasDaExclusao } from './exclusaoDoLead.js';

const colecao = (db, path) => collection(db, 'artifacts', appId, 'public', 'data', path);

export async function lerPendenciasDaExclusao({ db, lead, contratos, freepassesCorrendo, modulo, dono = null }) {
  let titulos = null, aulas = null, fixos = null;
  if (modulo) {
    const [t, a, f] = await Promise.all([
      getDocs(query(colecao(db, TITULOS_PATH), where('leadId', '==', lead.id), where('status', '==', 'aberto'),
        ...(dono ? [where('donoAuthUid', '==', dono)] : []))),
      aulasDoAluno({ db, leadId: lead.id }),
      getDocs(colecao(db, AGENDA_FIXOS_PATH)),
    ]);
    titulos = t.docs.map((d) => ({ id: d.id, ...d.data() }));
    aulas = a;
    fixos = f.docs.map((d) => ({ id: d.id, ...d.data() }));
  }
  return pendenciasDaExclusao({
    leadId: lead.id, titulos, contratos, freepassesCorrendo, aulas, fixos,
    agenda: modulo, financeiro: modulo, hoje: hojeEmBrasilia(),
  });
}

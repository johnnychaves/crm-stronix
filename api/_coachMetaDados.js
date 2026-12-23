// O banco da Meta diária do professor no STRONIX Coach. Só aqui se toca o
// Firestore: na migração para o Supabase, troca-se este arquivo.
import { adminDb, admin } from './_firebaseAdmin.js';
import { colecaoDaAcademia, PATHS } from './_catracaBase.js';
import { ehTeste } from '../src/lib/clienteTeste.js';
import { STATUS } from '../src/lib/faltosos/planoImportacao.js';
import { detalheDoCoach, chaveDaTarefa, montarContatoDoCoach, montarJaVoltou } from '../src/lib/faltosos/contatoDeFalta.js';
import { ehPendente, ehPendenteDeRisco } from '../src/lib/faltosos/metaProfessor.js';
import { papelNoCoach } from './_coachEquipe.js';
import { podeRegistrar } from './_coachMetaRegras.js';

const CAMPOS_DO_LEAD = [
  'name', 'whatsapp', 'isMinor', 'guardian', 'birthDate', 'professorId', 'presenca', 'risco', 'clienteSince', 'teste', 'lifecycleBucket',
];

// Os clientes e os estados do recorte. Com professor, só os dele. O estado
// fechado de semanas atrás não interessa, mas a semana conta a tarefa feita de
// quem já voltou, então a leitura não filtra pelo status.
export async function lerMeta(tenantId, professorId) {
  let clientes = colecaoDaAcademia(tenantId, PATHS.LEADS).where('lifecycleBucket', '==', 'cliente');
  let estados = colecaoDaAcademia(tenantId, PATHS.FALTOSOS);
  if (professorId) {
    clientes = clientes.where('professorId', '==', professorId);
    estados = estados.where('professorId', '==', professorId);
  }
  const [cs, es, cfg] = await Promise.all([
    clientes.select(...CAMPOS_DO_LEAD).get(),
    estados.get(),
    colecaoDaAcademia(tenantId, 'stronix_config').doc('faltosos').get(),
  ]);
  return {
    leads: new Map(cs.docs.map((d) => [d.id, { id: d.id, ...d.data() }]).filter(([, l]) => !ehTeste(l))),
    estados: es.docs.map((d) => ({ id: d.id, leadId: d.id, ...d.data() })),
    config: cfg.exists ? cfg.data() : null,
  };
}

// A pessoa da equipe pelo uid, com o papel que ela tem no Coach agora. null
// quando não está na equipe ou não entra no Coach.
export async function pessoaDaEquipe(tenantId, uid) {
  const snap = await colecaoDaAcademia(tenantId, 'stronix_users').where('authUid', '==', uid).limit(1).get();
  if (snap.empty) return null;
  const membro = { id: snap.docs[0].id, ...snap.docs[0].data() };
  const papel = papelNoCoach(membro);
  return papel ? { uid, id: membro.id, nome: membro.name || membro.email || 'Equipe', papel, professorId: membro.professorId || null } : null;
}

const abrir = async (tx, tenantId, { leadId, chave }, pessoa) => {
  const leadRef = colecaoDaAcademia(tenantId, PATHS.LEADS).doc(leadId);
  const estadoRef = colecaoDaAcademia(tenantId, PATHS.FALTOSOS).doc(leadId);
  const [leadSnap, estadoSnap] = [await tx.get(leadRef), await tx.get(estadoRef)];
  if (!leadSnap.exists || !estadoSnap.exists) return { erro: 'sumiu' };
  const estado = { id: leadId, leadId, ...estadoSnap.data() };
  if (!podeRegistrar(pessoa, estado)) return { erro: 'deOutro' };
  if (chaveDaTarefa(estado) !== chave || !(ehPendente(estado) || ehPendenteDeRisco(estado))) return { erro: 'mudou' };
  return { lead: { id: leadId, ...leadSnap.data() }, estado, estadoRef };
};
const quemDe = (pessoa) => ({ id: pessoa.id ?? null, authUid: pessoa.uid ?? null, name: pessoa.nome });

// O contato numa transação que relê a tarefa: a interação e a tarefa entram
// juntas, ou nada. Devolve { ok: true } ou { erro }.
export function gravarContato(tenantId, contato, pessoa, hojeDia) {
  return adminDb.runTransaction(async (tx) => {
    const r = await abrir(tx, tenantId, contato, pessoa);
    if (r.erro) return r;
    const { detalhe, problema } = detalheDoCoach({ estado: r.estado, hojeDia, ...contato });
    if (problema) return { erro: problema };
    const { interacao, estadoPatch } = montarContatoDoCoach({
      ...contato, lead: r.lead, estado: r.estado, quem: quemDe(pessoa), detalhe, agora: admin.firestore.FieldValue.serverTimestamp(),
    });
    tx.set(colecaoDaAcademia(tenantId, PATHS.INTERACOES).doc(), interacao);
    tx.update(r.estadoRef, estadoPatch);
    return { ok: true, voltaEm: detalhe.voltaEm };
  });
}

export function gravarJaVoltou(tenantId, pedido, pessoa) {
  return adminDb.runTransaction(async (tx) => {
    const r = await abrir(tx, tenantId, pedido, pessoa);
    if (r.erro) return r;
    if (r.estado.status !== STATUS.FALTANDO) return { erro: 'pedido' };
    tx.update(r.estadoRef, montarJaVoltou({ estado: r.estado, quem: quemDe(pessoa), agora: admin.firestore.FieldValue.serverTimestamp() }));
    return { ok: true };
  });
}

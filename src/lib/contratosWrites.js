// src/lib/contratosWrites.js
// A gravação da tela Contratos (spec 2026-11-28-contratos-e-configuracoes). O
// contrato grava em stronix_planos, e o freepass grava a lista inteira em
// stronix_config/general.freepassTypes, como o painel de Tipos de freepass
// gravava. As duas regras do Firestore já deixam o gestor gravar.
import { addDoc, collection, deleteDoc, doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { appId, CONFIG_GENERAL_ID, CONFIG_PATH, LEADS_PATH, PLANS_PATH } from './firebase.js';
import { commitOpsInChunks } from './funnels.js';
import { leadsWhere } from './settingsLeads.js';
import { saveAdicional } from './adicionais.js';
import { saveFreepassType } from './visitante.js';

const colecao = (db, path) => collection(db, 'artifacts', appId, 'public', 'data', path);
const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;

// O lead guarda o NOME do plano (currentPlanName): renomear leva o nome novo
// aos leads que o usam, como o diálogo de Planos dos Catálogos.
export async function gravarContrato(db, { plano, payload, planos }) {
  if (!plano?.id) {
    const order = (planos || []).reduce((mx, p) => Math.max(mx, p.order || 0), 0) + 1;
    await addDoc(colecao(db, PLANS_PATH), { ...payload, order, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
    return { leadsMudaram: false };
  }
  await setDoc(doc(colecao(db, PLANS_PATH), plano.id), { ...payload, updatedAt: serverTimestamp() }, { merge: true });
  if (plano.name === payload.name) return { leadsMudaram: false };
  const leads = await leadsWhere(db, 'currentPlanName', '==', plano.name);
  if (leads.length === 0) return { leadsMudaram: false };
  await commitOpsInChunks(db, leads.map((l) => ({
    ref: doc(colecao(db, LEADS_PATH), l.id),
    data: { currentPlanName: payload.name },
  })), 400);
  return { leadsMudaram: true };
}

// Contrato com lead usando ou com contrato vendido não se exclui: sai da venda.
// Os leads são lidos na hora, porque a lista da tela é uma foto da abertura.
export async function motivoParaNaoExcluir(db, plano, contratos) {
  const emUso = (await leadsWhere(db, 'currentPlanName', '==', plano.name)).length;
  if (emUso > 0) return `"${plano.name}" está em uso por ${plural(emUso, 'lead', 'leads')}. Tire da venda em vez de excluir.`;
  const vendidos = (contratos || []).filter((c) => c.planId === plano.id).length;
  if (vendidos > 0) return `"${plano.name}" tem ${plural(vendidos, 'contrato vendido', 'contratos vendidos')}. Tire da venda em vez de excluir.`;
  return null;
}

export const excluirContrato = (db, plano) => deleteDoc(doc(colecao(db, PLANS_PATH), plano.id));

export const gravarFreepass = (db, tipos, draft) => setDoc(
  doc(colecao(db, CONFIG_PATH), CONFIG_GENERAL_ID),
  { freepassTypes: saveFreepassType(tipos, draft), updatedAt: serverTimestamp() },
  { merge: true },
);

// A lista inteira dos adicionais fica na configuração geral, como a dos freepass.
export const gravarAdicional = (db, lista, draft) => setDoc(
  doc(colecao(db, CONFIG_PATH), CONFIG_GENERAL_ID),
  { adicionais: saveAdicional(lista, draft), updatedAt: serverTimestamp() },
  { merge: true },
);

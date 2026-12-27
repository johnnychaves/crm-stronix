// A gravação das Comissões (spec 2026-11-29-comissoes, seções 1 e 5). A regra
// vai inteira para stronix_comissao_regras, e a configuração grava um campo por
// vez em stronix_config/comissoes, com merge. As chaves são as que as regras do
// Firestore aceitam (comissoesRules.test.js): mudou aqui, muda a regra e
// publica no console.
import { collection, deleteDoc, doc, getDocs, runTransaction, serverTimestamp, setDoc } from 'firebase/firestore';
import { appId, COMISSAO_REGRAS_PATH, CONFIG_COMISSOES_ID, CONFIG_PATH, PLANS_PATH } from '../firebase.js';
import { hojeEmBrasilia } from '../financeiro/titulos.js';
import { regrasDaMigracao, trocarQuando } from './regras.js';

const colecao = (db, path) => collection(db, 'artifacts', appId, 'public', 'data', path);
const regraRef = (db, id) => doc(colecao(db, COMISSAO_REGRAS_PATH), id);
const configRef = (db) => doc(colecao(db, CONFIG_PATH), CONFIG_COMISSOES_ID);
const carimbo = (appUser) => ({ tenantId: appId, atualizadoPorId: appUser?.id ?? null, atualizadoEm: serverTimestamp() });

// `regra` já passou pelo regraParaGravar (sem o id).
export const salvarRegra = ({ db, id, regra, appUser }) => setDoc(regraRef(db, id), { ...regra, ...carimbo(appUser) });

export const excluirRegra = ({ db, id }) => deleteDoc(regraRef(db, id));

const CAMPOS_DA_CONFIG = Object.freeze({ quando: ['venda', 'recebimento'], canceladaDepois: ['descontar', 'manter'], niveisMeta: ['alto', 'soma'] });

export function gravarConfigComissoes({ db, campo, valor, appUser }) {
  if (!CAMPOS_DA_CONFIG[campo]?.includes(valor)) throw new Error(`Configuração de comissão inválida: ${campo}.`);
  if (campo === 'quando') return gravarQuando({ db, valor, appUser });
  return setDoc(configRef(db), { [campo]: valor, ...carimbo(appUser) }, { merge: true });
}

// A troca de "Quando a venda conta" guarda até que dia valeu a escolha de antes, e
// por isso lê a configuração de novo na transação.
const gravarQuando = ({ db, valor, appUser }) => runTransaction(db, async (tx) => {
  const cfg = await tx.get(configRef(db));
  const troca = trocarQuando(cfg.exists() ? cfg.data() : null, valor, hojeEmBrasilia());
  if (troca) tx.set(configRef(db), { ...troca, ...carimbo(appUser) }, { merge: true });
});

// A "Comissão por venda" dos contratos vira regra uma vez só, na primeira vez
// que o gestor abre Comissões. As regras e a marca `migrado` vão na mesma
// transação, que lê a configuração de novo: duas abas abrindo juntas não criam
// a regra duas vezes (o id também é fixo). Os planos não mudam. Devolve quantas
// regras nasceram.
// shortcut: a transação aceita até 500 gravações; acima de 499 contratos com valor, dividir em lotes.
export async function migrarComissaoDosContratos({ db, appUser }) {
  const planos = (await getDocs(colecao(db, PLANS_PATH))).docs.map((d) => ({ id: d.id, ...d.data() }));
  const regras = regrasDaMigracao(planos);
  return runTransaction(db, async (tx) => {
    const cfg = await tx.get(configRef(db));
    if (cfg.exists() && cfg.data()?.migrado === true) return 0;
    for (const { id, ...regra } of regras) tx.set(regraRef(db, id), { ...regra, ...carimbo(appUser) });
    tx.set(configRef(db), { migrado: true, ...carimbo(appUser) }, { merge: true });
    return regras.length;
  });
}

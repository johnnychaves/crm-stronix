// A gravação das réguas de follow-up dos leads. Cada régua é um documento com
// o id dela (faltou, veio, cadastro), gravado inteiro; nasce desligada, e só o
// ligarRegua muda a chave ligada. A configuração (preços e passes) é um
// documento só, stronix_mensagens_reguas_config/leads.
//
// As chaves são as que a regra aceita (mensagensReguasRules.test.js): mudou
// aqui, muda a regra e publica no console antes do merge.
import { collection, doc, runTransaction, serverTimestamp, setDoc } from 'firebase/firestore';
import { appId, MENSAGENS_REGUAS_CONFIG_ID, MENSAGENS_REGUAS_CONFIG_PATH, MENSAGENS_REGUAS_PATH } from '../firebase.js';
import { pedirAoZap } from './numeroZap.js';
import { camposParaGravar, normalizarConfig, problemaDaConfig, problemaDaRegua, rascunhoDaRegua, REGUA_IDS, reguaDoModelo } from './reguas.js';

const colecao = (db, path) => collection(db, 'artifacts', appId, 'public', 'data', path);
const refDaRegua = (db, id) => doc(colecao(db, MENSAGENS_REGUAS_PATH), id);
const refDaConfig = (db) => doc(colecao(db, MENSAGENS_REGUAS_CONFIG_PATH), MENSAGENS_REGUAS_CONFIG_ID);

const erro = (mensagem, code) => Object.assign(new Error(mensagem), { code });

const quem = (appUser) => ({
  atualizadoPorId: appUser?.id ?? null,
  atualizadoPorNome: appUser?.name ?? null,
  atualizadoEm: serverTimestamp(),
});

function conferir(rascunho, ajustes) {
  const p = problemaDaRegua(rascunho, ajustes);
  if (p) throw erro(p.texto, 'invalido');
}

// O documento novo de uma régua pronta, desligado.
function reguaNova(id, appUser) {
  const r = reguaDoModelo(id);
  conferir(r, null);
  return {
    tenantId: appId,
    ...camposParaGravar(r),
    ligada: false,
    criadoPorId: appUser?.id ?? null,
    criadoEm: serverTimestamp(),
    ...quem(appUser),
  };
}

function configParaGravar(c, appUser) {
  const n = normalizarConfig(c);
  return {
    tenantId: appId,
    precos: { ...n.precos },
    passes: { ...n.passes },
    passesSemana: n.passesSemana,
    passeEsgotado: n.passeEsgotado,
    comecou: n.comecou,
    zapCanalId: n.zapCanalId,
    zapCanalNome: n.zapCanalNome,
    atualizadoPorId: appUser?.id ?? null,
    atualizadoEm: serverTimestamp(),
  };
}

function conferirConfig(c) {
  const p = problemaDaConfig(c);
  if (p) throw erro(p, 'invalido');
}

// A primeira vez: os preços, os passes e as réguas escolhidas, todas
// desligadas, numa transação. A régua que outra aba já criou fica como está.
// Devolve quantas réguas nasceram.
export async function comecarReguas({ db, appUser, reguaIds = [], config }) {
  conferirConfig(config);
  const ids = REGUA_IDS.filter((id) => reguaIds.includes(id));
  return runTransaction(db, async (tx) => {
    const lidas = await Promise.all(ids.map((id) => tx.get(refDaRegua(db, id))));
    const novas = ids.filter((_, i) => !lidas[i].exists());
    for (const id of novas) tx.set(refDaRegua(db, id), reguaNova(id, appUser));
    tx.set(refDaConfig(db), configParaGravar({ ...config, comecou: true }, appUser));
    return novas.length;
  });
}

// Traz de volta uma régua pronta que a academia não quis na primeira vez.
export async function trazerRegua({ db, appUser, id }) {
  if (!REGUA_IDS.includes(id)) throw erro('Essa régua não existe.', 'invalido');
  const ref = refDaRegua(db, id);
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    if (snap.exists()) throw erro('Essa régua já está na lista.', 'existe');
    tx.set(ref, reguaNova(id, appUser));
  });
}

// Grava por cima a régua que existe, guardando quem e quando criou e se está
// ligada. Se ela sumiu, recusa.
export async function salvarRegua({ db, appUser, rascunho, ajustes = null }) {
  conferir(rascunho, ajustes);
  const ref = refDaRegua(db, rascunho.id);
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists()) throw erro('Essa régua não está mais na lista. Recarregue a página.', 'sumiu');
    const atual = snap.data();
    tx.set(ref, {
      tenantId: appId,
      ...camposParaGravar(rascunho),
      ligada: atual.ligada === true,
      criadoPorId: atual.criadoPorId ?? null,
      criadoEm: atual.criadoEm,
      ...quem(appUser),
    });
  });
}

// Liga ou desliga. Ligar confere a régua de novo (com a janela dos Ajustes):
// a partir daí a rodada de hora em hora manda mensagem de verdade.
export async function ligarRegua({ db, appUser, id, ligada, ajustes = null }) {
  const ref = refDaRegua(db, id);
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists()) throw erro('Essa régua não está mais na lista. Recarregue a página.', 'sumiu');
    const atual = snap.data();
    const r = rascunhoDaRegua({ ...atual, id });
    if (ligada) conferir(r, ajustes);
    tx.set(ref, {
      tenantId: appId,
      ...camposParaGravar(r),
      ligada: ligada === true,
      criadoPorId: atual.criadoPorId ?? null,
      criadoEm: atual.criadoEm,
      ...quem(appUser),
    });
  });
}

// Os preços e os passes, depois da primeira vez.
export async function salvarConfigDasReguas({ db, appUser, config }) {
  conferirConfig(config);
  await setDoc(refDaConfig(db), configParaGravar(config, appUser));
}

// Tira um lead da régua que corre para ele. O estado de cada lead nas réguas
// só o servidor grava (stronix_mensagens_reguas_leads, sem regra), então o
// pedido vai pela ação mensagens-reguas-tirar do api/zap.js. Recusa com o
// code `ja_saiu` quando a régua dele já tinha parado.
export const tirarDaRegua = (leadId) => pedirAoZap('mensagens-reguas-tirar', { leadId });

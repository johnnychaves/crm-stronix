// A gravação das mensagens automáticas. Cada automação é um documento gravado
// inteiro; nasce desligada, e só o ligarAutomacao muda a chave ligada.
// Os ajustes da academia são um documento só, stronix_mensagens_config/ajustes.
//
// As chaves são as que a regra aceita (mensagensRules.test.js): mudou aqui,
// muda a regra e publica no console antes do merge.
import { collection, deleteDoc, doc, runTransaction, serverTimestamp, setDoc, writeBatch } from 'firebase/firestore';
import { appId, MENSAGENS_AJUSTES_ID, MENSAGENS_AUTOMACOES_PATH, MENSAGENS_CONFIG_PATH } from '../firebase.js';
import { camposParaGravar, problemaDaAutomacao, rascunhoDaAutomacao, rascunhoDoModelo } from './automacoes.js';
import { canalDosAjustes, normalizarAjustes, problemaDosAjustes } from './ajustes.js';
import { modeloDe } from './modelos.js';

const colecao = (db, path) => collection(db, 'artifacts', appId, 'public', 'data', path);
const refDaAutomacao = (db, id) => doc(colecao(db, MENSAGENS_AUTOMACOES_PATH), id);
const refDosAjustes = (db) => doc(colecao(db, MENSAGENS_CONFIG_PATH), MENSAGENS_AJUSTES_ID);

const erro = (mensagem, code) => Object.assign(new Error(mensagem), { code });

const quem = (appUser) => ({
  atualizadoPorId: appUser?.id ?? null,
  atualizadoPorNome: appUser?.name ?? null,
  atualizadoEm: serverTimestamp(),
});

function conferir(rascunho, ajustes) {
  const p = problemaDaAutomacao(rascunho, ajustes);
  if (p) throw erro(p.texto, 'invalido');
}

// O documento novo de uma automação, desligado.
function novaAutomacao(rascunho, appUser) {
  return {
    tenantId: appId,
    ...camposParaGravar(rascunho),
    ligada: false,
    criadoPorId: appUser?.id ?? null,
    criadoEm: serverTimestamp(),
    ...quem(appUser),
  };
}

export async function criarAutomacao({ db, appUser, rascunho, ajustes = null }) {
  conferir(rascunho, ajustes);
  const ref = doc(colecao(db, MENSAGENS_AUTOMACOES_PATH));
  await setDoc(ref, novaAutomacao(rascunho, appUser));
  return ref.id;
}

// Grava por cima a automação que existe, guardando quem e quando criou. Se
// ela foi apagada em outra aba, recusa.
export async function salvarAutomacao({ db, appUser, id, rascunho, ajustes = null }) {
  conferir(rascunho, ajustes);
  const ref = refDaAutomacao(db, id);
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists()) throw erro('Essa automação foi apagada em outra aba.', 'sumiu');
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

// Liga ou desliga a automação, mantendo o resto como está gravado. Ligar
// confere de novo o texto, para não ligar uma automação que a regra mudou.
export async function ligarAutomacao({ db, appUser, id, ligada, ajustes = null }) {
  const ref = refDaAutomacao(db, id);
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists()) throw erro('Essa automação foi apagada em outra aba.', 'sumiu');
    const atual = snap.data();
    const r = rascunhoDaAutomacao(atual);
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

export async function apagarAutomacao({ db, id }) {
  await deleteDoc(refDaAutomacao(db, id));
}

// A primeira tela: as automações dos modelos escolhidos, todas desligadas, e
// a marca de que a academia já passou por ali, num lote só. Sem modelo é o
// "Começar em branco".
export async function comecar({ db, appUser, modeloIds = [], ajustes }) {
  const base = normalizarAjustes(ajustes);
  const modelos = modeloIds.map(modeloDe).filter(Boolean);
  for (const m of modelos) conferir(rascunhoDoModelo(m), base);
  const lote = writeBatch(db);
  for (const m of modelos) {
    lote.set(doc(colecao(db, MENSAGENS_AUTOMACOES_PATH)), novaAutomacao(rascunhoDoModelo(m), appUser));
  }
  lote.set(refDosAjustes(db), ajustesParaGravar({ ...base, comecou: true }, appUser));
  await lote.commit();
  return modelos.length;
}

function ajustesParaGravar(a, appUser) {
  return {
    tenantId: appId,
    horaInicio: a.horaInicio,
    horaFim: a.horaFim,
    dias: [...a.dias].sort((x, y) => x - y),
    maxPorAluno: a.maxPorAluno,
    comecou: a.comecou === true,
    ...canalDosAjustes(a),
    atualizadoPorId: appUser?.id ?? null,
    atualizadoEm: serverTimestamp(),
  };
}

export async function salvarAjustes({ db, appUser, ajustes }) {
  const p = problemaDosAjustes(ajustes);
  if (p) throw erro(p, 'invalido');
  await setDoc(refDosAjustes(db), ajustesParaGravar(ajustes, appUser));
}

// O WhatsApp das automações: grava os ajustes salvos com o número novo (ou
// sem número, com `canal` null). O resto dos ajustes fica como estava salvo.
export async function escolherNumero({ db, appUser, ajustes, canal }) {
  const base = normalizarAjustes(ajustes);
  const escolha = canal ? canalDosAjustes({ zapCanalId: canal.id, zapCanalNome: canal.nome }) : { zapCanalId: null, zapCanalNome: null };
  if (canal && !escolha.zapCanalId) throw erro('Esse WhatsApp não veio no formato certo.', 'invalido');
  await setDoc(refDosAjustes(db), ajustesParaGravar({ ...base, ...escolha }, appUser));
}

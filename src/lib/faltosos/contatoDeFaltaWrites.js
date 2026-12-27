// Grava o contato de falta e o "Já voltou" numa transação: relê o estado do
// aluno, confere que a tarefa é a que a pessoa viu (conferirMesmaTarefa) e
// grava a interação e a tarefa juntas, ou nada. Não toca o lead (decisão P1 do
// plano do 2B). O que se grava sai do estado relido, então uma janela aberta há
// tempo nunca põe de volta uma tarefa velha (a regra do gestor não trava isso).
//
// shortcut: a importação da Next Fit relê os estados do servidor e grava cada um
// inteiro, sem merge; um contato gravado entre a leitura dela e o fim do lote
// dela se perde no estado (a interação fica). Aceito por ser uma janela de
// segundos por semana; se acontecer, trocar a gravação da importação por
// transação.
import { collection, doc, runTransaction, serverTimestamp } from 'firebase/firestore';
import { appId, FALTOSOS_PATH, INTERACTIONS_PATH } from '../firebase.js';
import { conferirMesmaTarefa, montarContato, montarJaVoltou } from './contatoDeFalta.js';

const col = (db, path) => collection(db, 'artifacts', appId, 'public', 'data', path);

async function comEstadoAtual(db, estado, gravar) {
  const ref = doc(col(db, FALTOSOS_PATH), estado.leadId || estado.id);
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    const atual = snap.exists() ? { id: snap.id, leadId: snap.id, ...snap.data() } : null;
    conferirMesmaTarefa(estado, atual);
    gravar(tx, ref, atual);
  });
}

export function registrarContatoDeFalta(db, { lead, estado, quem, canal, resultado, motivo, observacao }) {
  const interacaoRef = doc(col(db, INTERACTIONS_PATH));
  return comEstadoAtual(db, estado, (tx, ref, atual) => {
    const { interacao, estadoPatch } = montarContato({ lead, estado: atual, quem, canal, resultado, motivo, observacao, agora: serverTimestamp() });
    tx.set(interacaoRef, interacao);
    tx.update(ref, estadoPatch);
  });
}

export function marcarJaVoltou(db, { estado, quem }) {
  return comEstadoAtual(db, estado, (tx, ref, atual) => {
    tx.update(ref, montarJaVoltou({ estado: atual, quem, agora: serverTimestamp() }));
  });
}

// As gravações da pesquisa de NPS pelo gestor (plano
// 2026-11-25-perfil-do-professor-04-pesquisas). As regras do Firestore travam
// o que importa: rascunho nasce rascunho, a pesquisa aberta não troca
// perguntas nem turmas e só vai para encerrada, e só o rascunho se apaga.
import { addDoc, collection, deleteDoc, doc, runTransaction, serverTimestamp, updateDoc } from 'firebase/firestore';
import { appId, NPS_PESQUISAS_PATH, PROFESSORS_PATH } from './firebase.js';
import { gerarNpsCode } from './npsLink.js';
import { dayKeyOf } from './operacional/month.js';
import {
  abreAPartirDe, estadoDaPesquisa, fimPassou, paraGravar, perguntasDoRascunho, PERGUNTA_ACADEMIA, podeAbrir, problemaDaPesquisa,
} from './professor/pesquisas.js';

const colecao = (db) => collection(db, 'artifacts', appId, 'public', 'data', NPS_PESQUISAS_PATH);
const refDe = (db, id) => doc(colecao(db), id);
const refProfessor = (db, id) => doc(db, 'artifacts', appId, 'public', 'data', PROFESSORS_PATH, id);

// Erro com texto para a tela (o toast mostra a mensagem).
const erroDaTela = (texto) => Object.assign(new Error(texto), { paraTela: true });

// Cria o rascunho (sem id) ou atualiza o que existe. Devolve o id.
export async function salvarRascunho(db, id, form, autorId = null) {
  const dados = { ...paraGravar(form), situacao: 'rascunho', atualizadaEm: serverTimestamp(), atualizadaPor: autorId };
  if (id) {
    await updateDoc(refDe(db, id), dados);
    return id;
  }
  const novo = await addDoc(colecao(db), { ...dados, criadaEm: serverTimestamp() });
  return novo.id;
}

// Abre o rascunho com a turma de cada professor e quantos alunos não têm
// nenhum (`semProfessor`, que responde só a nota da academia pelo app). O
// rascunho de antes sai com as perguntas de agora e a da academia. A transação relê o rascunho e
// as pesquisas que a tela conhece, e recusa se alguma está aberta pela conta.
// shortcut: uma pesquisa aberta em outra aba que a tela ainda não recebeu fica
// fora da conta, como nas rotinas; se um dia houver mais de um gestor abrindo
// pesquisa, o servidor passa a abrir.
export async function abrirPesquisa(db, id, { turmas, semProfessor = 0, conhecidas = [], agora = new Date() }) {
  if (!Object.keys(turmas || {}).length) throw erroDaTela('Nenhum professor tem aluno ativo agora.');
  const hoje = dayKeyOf(agora);
  const outras = [...new Set(conhecidas.map((p) => p.id))].filter((i) => i && i !== id);
  await runTransaction(db, async (tx) => {
    const alvo = await tx.get(refDe(db, id));
    const snaps = await Promise.all(outras.map((i) => tx.get(refDe(db, i))));
    const profs = await Promise.all(Object.keys(turmas).map((p) => tx.get(refProfessor(db, p))));
    if (!alvo.exists() || alvo.data().situacao !== 'rascunho') throw erroDaTela('Essa pesquisa não é mais um rascunho.');
    if (problemaDaPesquisa(alvo.data())) throw erroDaTela('Complete a pesquisa antes de abrir.');
    if (fimPassou(alvo.data(), hoje)) throw erroDaTela('O fim desta pesquisa já passou. Mude as datas antes de abrir.');
    if (!podeAbrir(alvo.data(), hoje)) throw erroDaTela(`A pesquisa abre a partir de ${abreAPartirDe(alvo.data().inicio).split('-').reverse().join('/')}.`);
    if (snaps.some((s) => s.exists() && estadoDaPesquisa(s.data(), hoje) === 'aberta')) {
      throw erroDaTela('Já tem uma pesquisa aberta. Encerre ela antes de abrir outra.');
    }
    tx.update(alvo.ref, {
      situacao: 'aberta',
      turmas,
      semProfessor,
      perguntas: perguntasDoRascunho(alvo.data().perguntas),
      perguntaAcademia: PERGUNTA_ACADEMIA,
      abertaEm: serverTimestamp(),
    });
    gravarLinksQueFaltam(tx, profs);
  });
}

// Quem está na turma sem link ganha um, senão o professor não tem o que
// passar aos alunos. O link que já existe fica, porque o QR pode estar impresso.
// Recebe os professores já lidos na transação (as leituras vêm antes das gravações).
function gravarLinksQueFaltam(tx, profs) {
  const faltam = profs.filter((p) => p.exists() && !p.data().npsCode);
  faltam.forEach((p) => tx.update(p.ref, { npsCode: gerarNpsCode(), npsCodeEm: serverTimestamp() }));
  return faltam.length;
}

// O aviso da pesquisa aberta: gera os links que faltam e diz quantos gerou.
export const gerarLinksQueFaltam = (db, ids) => runTransaction(db, async (tx) => (
  gravarLinksQueFaltam(tx, await Promise.all(ids.map((id) => tx.get(refProfessor(db, id)))))
));

export const encerrarPesquisa = (db, id) => updateDoc(refDe(db, id), { situacao: 'encerrada', encerradaEm: serverTimestamp() });

export const excluirRascunho = (db, id) => deleteDoc(refDe(db, id));

// O link antigo para de funcionar: o servidor acha o professor pelo código.
export async function gerarNovoLink(db, profId) {
  const npsCode = gerarNpsCode();
  await updateDoc(refProfessor(db, profId), { npsCode, npsCodeEm: serverTimestamp() });
  return npsCode;
}

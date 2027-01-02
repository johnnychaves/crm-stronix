// Gravações da ficha da equipe pelo app (o gestor, pelas regras do Firestore).
// A ficha nasce com o id da pessoa, decidida numa transação, então duas abas
// caem no mesmo documento. Spec
// docs/superpowers/specs/2026-11-26-cadastro-da-equipe-design.md.
import { arrayUnion, collection, doc, getDocs, query, runTransaction, serverTimestamp, setDoc, updateDoc, where, writeBatch } from 'firebase/firestore';
import { ref as storageRef, uploadBytes, getDownloadURL, deleteObject } from 'firebase/storage';
import { appId, EQUIPE_PATH, LEADS_PATH, PROFESSORS_PATH, USERS_PATH, storage } from '../firebase.js';
import { commitOpsInChunks } from '../funnels.js';
import { leadsWhere } from '../settingsLeads.js';
import { isValidLeadId } from '../routes.js';
import { fichaNova } from './cadastro.js';
import { MOV, ehTratamento, nomeLimpo, novaMovimentacao } from './ficha.js';

const docDe = (db, caminho, id) => doc(db, 'artifacts', appId, 'public', 'data', caminho, id);

// Grava os campos de um bloco. Se a ficha ainda não existe no banco, ela ganha
// os vínculos com o login e o professor, a função, o nome e o status. Quem
// decide é a leitura dentro da transação, e não a ficha que a tela viu: a tela
// pode estar atrasada, e uma ficha já existente nunca pode ter o status
// trocado de volta para ativo.
export async function gravarBloco(db, pessoa, campos, autor) {
  const ref = docDe(db, EQUIPE_PATH, pessoa.id);
  await runTransaction(db, async (tx) => {
    const nova = !(await tx.get(ref)).exists();
    tx.set(ref, {
      ...campos,
      ...(nova ? {
        userId: pessoa.user?.id ?? null,
        professorId: pessoa.professor?.id ?? null,
        funcao: pessoa.funcao,
        nome: campos.nome ?? pessoa.nome,
        // Professor inativo sem ficha já aparece em Desligados: a ficha nasce assim.
        status: pessoa.desligada ? 'desligado' : 'ativo',
        createdAt: serverTimestamp(),
      } : {}),
      updatedAt: serverTimestamp(),
      updatedBy: autor?.id ?? null,
    }, { merge: true });
  });
}

export const JA_VOLTOU = 'equipe/ja-voltou';

// Readmitir: a ficha volta a ativa, com a readmissão na lista, e o professor
// volta à agenda, numa transação só. Ela relê a ficha e recusa a que já não
// está desligada (outra aba readmitiu antes), para a readmissão não entrar
// duas vezes. O acesso volta pelo "Dar acesso", com um login novo. Sem ficha
// (o professor inativo do catálogo), ela nasce ativa.
export async function readmitir(db, pessoa, { data, vinculo }, autor, agora = new Date()) {
  const ref = docDe(db, EQUIPE_PATH, pessoa.id);
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    const existe = snap.exists();
    if (existe && snap.data()?.status !== 'desligado') {
      throw Object.assign(new Error('Essa pessoa já voltou para a equipe.'), { code: JA_VOLTOU });
    }
    tx.set(ref, {
      status: 'ativo', vinculo,
      movimentacoes: arrayUnion(novaMovimentacao({ tipo: MOV.READMISSAO, data, vinculo, autor, agora })),
      ...(existe ? {} : {
        userId: pessoa.user?.id ?? null, professorId: pessoa.professor?.id ?? null,
        funcao: pessoa.funcao, nome: pessoa.nome, createdAt: serverTimestamp(),
      }),
      updatedAt: serverTimestamp(),
      updatedBy: autor?.id ?? null,
    }, { merge: true });
    if (pessoa.professor) tx.set(docDe(db, PROFESSORS_PATH, pessoa.professor.id), { ativo: true, updatedAt: serverTimestamp() }, { merge: true });
  });
}

// A pessoa nova da gaveta: o professor (quando é professor) e a ficha ligada
// a ele, num lote só, para não sobrar professor sem ficha se a gravação cair.
// Devolve os ids. `ordem` é a posição do professor no catálogo (o tamanho da
// lista de hoje), como o "Cadastrar professor" de antes.
export async function criarPessoa(db, form, autor, agora, ordem) {
  const lote = writeBatch(db);
  let professorId = null;
  if (form.funcao === 'professor') {
    const p = doc(collection(db, 'artifacts', appId, 'public', 'data', PROFESSORS_PATH));
    lote.set(p, {
      nome: nomeLimpo(form.nome), modalidadeIds: [...form.modalidadeIds], ativo: true,
      ...(ehTratamento(form.tratamento) ? { tratamento: form.tratamento } : {}),
      order: ordem, createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
    });
    professorId = p.id;
  }
  const f = doc(collection(db, 'artifacts', appId, 'public', 'data', EQUIPE_PATH));
  lote.set(f, {
    ...fichaNova(form, { autor, agora, professorId }),
    createdAt: serverTimestamp(), updatedAt: serverTimestamp(), updatedBy: autor?.id ?? null,
  });
  await lote.commit();
  return { fichaId: f.id, professorId };
}

// As modalidades e a foto do professor, que moram no cadastro do professor.
export async function gravarProfessor(db, professorId, campos) {
  await setDoc(docDe(db, PROFESSORS_PATH, professorId), { ...campos, updatedAt: serverTimestamp() }, { merge: true });
}

// O nome novo vai também ao login e ao professor, com as cópias que já existem
// nos leads (consultantName e appointmentProfessorName). Devolve se algum lead
// mudou. Movido do TeamAccessSection (updateMember e saveProfessor).
export async function renomearPessoa(db, pessoa, nome) {
  let leadsMudaram = false;
  // As cópias dos leads vão antes do nome do login e do professor: se a
  // gravação cair no meio, o nome antigo continua valendo e a próxima
  // tentativa refaz a cópia, em vez de achar que não há o que renomear.
  if (pessoa.user && pessoa.user.name !== nome) {
    const snap = await getDocs(query(
      collection(db, 'artifacts', appId, 'public', 'data', LEADS_PATH),
      where('consultantId', '==', pessoa.user.id),
    ));
    if (!snap.empty) {
      await commitOpsInChunks(db, snap.docs.map((d) => ({ ref: docDe(db, LEADS_PATH, d.id), data: { consultantName: nome } })), 400);
      leadsMudaram = true;
    }
    await updateDoc(docDe(db, USERS_PATH, pessoa.user.id), { name: nome });
  }
  if (pessoa.professor && pessoa.professor.nome !== nome) {
    const leads = await leadsWhere(db, 'appointmentProfessorId', '==', pessoa.professor.id);
    if (leads.length) {
      await commitOpsInChunks(db, leads.map((l) => ({ ref: docDe(db, LEADS_PATH, l.id), data: { appointmentProfessorName: nome } })), 400);
      leadsMudaram = true;
    }
    await setDoc(docDe(db, PROFESSORS_PATH, pessoa.professor.id), { nome, updatedAt: serverTimestamp() }, { merge: true });
  }
  return leadsMudaram;
}

// Foto de quem não é professor (a do professor mora no cadastro do professor,
// pelo src/lib/professorPhoto.js). Mesmo processamento da foto do lead.
export function equipeFotoPath(id) {
  if (!appId || !isValidLeadId(id)) throw new Error('Pessoa inválida para a foto.');
  return `tenants/${appId}/equipe/${id}/avatar.jpg`;
}
export async function subirFotoDaEquipe(id, blob) {
  const caminho = equipeFotoPath(id);
  const alvo = storageRef(storage, caminho);
  await uploadBytes(alvo, blob, { contentType: 'image/jpeg' });
  return { url: await getDownloadURL(alvo), path: caminho };
}
export async function apagarFotoDaEquipe(caminho) {
  if (!caminho) return;
  try {
    await deleteObject(storageRef(storage, caminho));
  } catch (e) {
    if (e?.code !== 'storage/object-not-found') throw e;
  }
}

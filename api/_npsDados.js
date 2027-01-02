// A camada de dados da pesquisa de NPS no servidor: a página pública
// (_npsPublico.js, pelo link e pelo QR) e o app do aluno (_coachNps.js) leem e
// gravam por aqui, com o mesmo id de resposta. Quem respondeu por um caminho
// não responde pelo outro. Na migração para o Supabase, troca-se este arquivo.
import { adminDb, admin } from './_firebaseAdmin.js';
import { colecaoDaAcademia } from './_catracaBase.js';
import { diaDeBrasilia, isoDoDia } from './_horarioDeBrasilia.js';
import { somarResposta } from '../src/lib/professor/nps.js';
import { CONFIG_PESQUISAS_ID, pesquisasLigadas } from '../src/lib/pesquisasLoja.js';
import { ACADEMIA_ID, recebeRespostas } from '../src/lib/professor/pesquisas.js';

const COL = Object.freeze({
  PROFESSORES: 'stronix_professores',
  PESQUISAS: 'stronix_nps_pesquisas',
  RESPOSTAS: 'stronix_nps_respostas',
  TOTAIS: 'stronix_nps_totais',
  LEADS: 'stronix_leads',
  CONTRATOS: 'stronix_contratos',
  PLANOS: 'stronix_planos',
  MODALIDADES: 'stronix_modalities',
  CONFIG: 'stronix_config',
});

const col = (tenantId, nome) => colecaoDaAcademia(tenantId, nome);
const docs = (snap) => snap.docs.map((d) => ({ id: d.id, ...d.data() }));
const doSnap = (snap) => (snap?.exists ? { id: snap.id, ...snap.data() } : null);
const hora = () => admin.firestore.FieldValue.serverTimestamp();

export const hojeEmBrasilia = (agora) => isoDoDia(diaDeBrasilia(agora));

// As pesquisas que recebem resposta hoje (dia de Brasília), da mais nova. Com as
// Pesquisas desligadas na Loja não há nenhuma: o link, o app e os avisos leem
// daqui, então param e voltam juntos.
export async function lerPesquisasAbertas(tenantId, agora) {
  const chave = await col(tenantId, COL.CONFIG).doc(CONFIG_PESQUISAS_ID).get();
  if (!pesquisasLigadas(doSnap(chave))) return [];
  const hoje = hojeEmBrasilia(agora);
  return docs(await col(tenantId, COL.PESQUISAS).where('situacao', '==', 'aberta').get())
    .filter((p) => recebeRespostas(p, hoje))
    .sort((a, b) => String(b.inicio).localeCompare(String(a.inicio)));
}

export async function lerProfessoresDoCodigo(tenantId, codigo) {
  return docs(await col(tenantId, COL.PROFESSORES).where('npsCode', '==', codigo).limit(2).get());
}

export async function lerLeadsDoCpf(tenantId, cpf) {
  return docs(await col(tenantId, COL.LEADS).where('cpfDigits', '==', cpf).limit(10).get());
}

export const lerModalidades = async (tenantId) => docs(await col(tenantId, COL.MODALIDADES).get());

// Planos e modalidades crus, mais os contratos dos leads pedidos.
export async function lerContratosDe(tenantId, leadIds) {
  const [contratos, planos, modalidades] = await Promise.all([
    Promise.all(leadIds.map((id) => col(tenantId, COL.CONTRATOS).where('leadId', '==', id).get().then(docs))),
    col(tenantId, COL.PLANOS).get().then(docs),
    lerModalidades(tenantId),
  ]);
  return { contratos: contratos.flat(), planos, modalidades };
}

// O aluno com o professor do cadastro, os contratos dele e o catálogo.
export async function lerAlunoDaPesquisa(tenantId, leadId) {
  const lead = doSnap(await col(tenantId, COL.LEADS).doc(leadId).get());
  if (!lead) return { lead: null };
  const [professor, dados] = await Promise.all([
    lead.professorId ? col(tenantId, COL.PROFESSORES).doc(lead.professorId).get().then(doSnap) : null,
    lerContratosDe(tenantId, [leadId]),
  ]);
  return { lead, professor, ...dados };
}

// A base inteira, para o aviso no celular: roda no máximo duas vezes por pesquisa.
export async function lerBaseDaPesquisa(tenantId) {
  const [leads, professores, contratos, planos, modalidades] = await Promise.all([
    col(tenantId, COL.LEADS).where('lifecycleBucket', '==', 'cliente').get().then(docs),
    col(tenantId, COL.PROFESSORES).get().then(docs),
    col(tenantId, COL.CONTRATOS).get().then(docs),
    col(tenantId, COL.PLANOS).get().then(docs),
    lerModalidades(tenantId),
  ]);
  return { leads, professores, contratos, planos, modalidades };
}

export async function lerQuemRespondeu(tenantId, pesquisaId) {
  const snap = await col(tenantId, COL.RESPOSTAS).where('pesquisaId', '==', pesquisaId).get();
  return new Set(docs(snap).map((r) => r.leadId));
}

const respostaRef = (tenantId, pesquisaId, leadId) => col(tenantId, COL.RESPOSTAS).doc(`${pesquisaId}_${leadId}`);

export const jaRespondeu = async (tenantId, pesquisaId, leadId) => (await respostaRef(tenantId, pesquisaId, leadId).get()).exists;

// Grava a resposta e soma os totais numa transação. Devolve false quando o
// aluno já respondeu. `notas` são as do professor (vazias para quem não avalia
// um) e `notaAcademia` vai para o total da academia, que não leva professorId:
// a regra do Firestore só o mostra a quem cuida da carreira da equipe.
export async function gravarResposta(tenantId, { pesquisa, professor, aluno, notas, notaAcademia = null, comentario, via }) {
  const resp = respostaRef(tenantId, pesquisa.id, aluno.id);
  const totProf = professor ? col(tenantId, COL.TOTAIS).doc(`${pesquisa.id}_${professor.id}`) : null;
  const totAcad = notaAcademia != null ? col(tenantId, COL.TOTAIS).doc(`${pesquisa.id}_${ACADEMIA_ID}`) : null;
  return adminDb.runTransaction(async (tx) => {
    const jaSnap = await tx.get(resp);
    const profSnap = totProf ? await tx.get(totProf) : null;
    const acadSnap = totAcad ? await tx.get(totAcad) : null;
    if (jaSnap.exists) return false;
    const em = hora();
    tx.create(resp, {
      pesquisaId: pesquisa.id,
      professorId: professor?.id ?? null,
      leadId: aluno.id,
      nome: String(aluno.name || '').trim(),
      notas: professor ? notas : {},
      notaAcademia,
      comentario,
      via,
      criadaEm: em,
    });
    if (totProf) {
      tx.set(totProf, {
        ...somarResposta(profSnap.exists ? profSnap.data() : {}, notas),
        pesquisaId: pesquisa.id,
        professorId: professor.id,
        turma: Number(pesquisa.turmas[professor.id]) || 0,
        atualizadoEm: em,
      });
    }
    if (totAcad) {
      tx.set(totAcad, {
        ...somarResposta(acadSnap.exists ? acadSnap.data() : {}, { [ACADEMIA_ID]: notaAcademia }),
        pesquisaId: pesquisa.id,
        academia: true,
        atualizadoEm: em,
      });
    }
    return true;
  });
}

// Marca o aviso da pesquisa, uma vez só: devolve a pesquisa relida se foi esta
// chamada que marcou, e null se outra marcou antes ou ela mudou.
export async function marcarAvisoDaPesquisa(tenantId, pesquisaId, campo, podeAvisar) {
  const ref = col(tenantId, COL.PESQUISAS).doc(pesquisaId);
  return adminDb.runTransaction(async (tx) => {
    const p = doSnap(await tx.get(ref));
    if (!p || !podeAvisar(p)) return null;
    tx.update(ref, { [campo]: hora() });
    return p;
  });
}

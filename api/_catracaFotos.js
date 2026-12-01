// As fotos dos alunos pela catraca, em POST /api/zap:
// - catraca-fotos (programa, chave ctk_): até 10 endereços de foto da Next Fit;
//   o servidor baixa, grava no Storage e preenche a foto do aluno;
// - catraca-remover-fotos-faciais (gestor, ID token): apaga as fotos que vieram
//   do cadastro facial e desliga a foto facial.
// Spec: docs/superpowers/specs/2026-11-30-catraca-presencas-e-fotos-design.md.
import { randomUUID } from 'node:crypto';
import { admin, adminDb, adminBucket } from './_firebaseAdmin.js';
import { checkRateLimit } from './_rateLimit.js';
import { refusal, scrubbedError } from './_zapLead.js';
import { captureError } from './_sentry.js';
import { CATRACA_MENSAGENS as MSG } from './_catracaMensagens.js';
import {
  PATHS, LIMITES, abrirComoGestor, abrirPelaChave, colecaoDaAcademia, responder, somarContagens, tenantRef,
} from './_catracaBase.js';
import {
  baixarJpeg, caminhoDaFoto, decidirFoto, enderecoPermitido, lerFotos, ORIGEM_DA_FOTO, PRAZO_LOTE_MS, urlDeDownload,
} from './_catracaFoto.js';
import { hojeEmBrasilia } from '../src/lib/faltosos/dias.js';

const SERVER_TS = () => admin.firestore.FieldValue.serverTimestamp();
const LOTE_REMOCAO = 20;
const usaFacial = (tenant) => tenant?.integrations?.catraca?.usarFotoFacial !== false;

// Uma foto: vínculo, aluno, decisão, download, Storage e, numa transação que
// confere de novo a decisão, os campos do aluno. A foto posta à mão no meio do
// download vence, e a transação relê a chave da foto facial, que o gestor pode
// ter desligado no meio.
async function gravarUmaFoto({ tenantId, usarFotoFacial, bucket, item }) {
  const vinculo = await colecaoDaAcademia(tenantId, PATHS.VINCULOS).doc(String(item.idCliente)).get();
  const leadId = vinculo.exists ? vinculo.data().leadId : null;
  if (!leadId) return { resultado: 'pulada', motivo: 'sem-vinculo' };
  if (!enderecoPermitido(item.url)) return { resultado: 'pulada', motivo: 'endereco' };

  const leadRef = colecaoDaAcademia(tenantId, PATHS.LEADS).doc(leadId);
  const snap = await leadRef.get();
  if (!snap.exists) return { resultado: 'pulada', motivo: 'sem-aluno' };
  const antes = decidirFoto({ lead: snap.data(), url: item.url, origem: item.origem, usarFotoFacial });
  if (antes === 'igual') return { resultado: 'igual' };
  if (antes !== 'gravar') return { resultado: 'pulada', motivo: antes };

  const baixado = await baixarJpeg(item.url);
  if (!baixado.ok) return { resultado: 'falhou', motivo: baixado.motivo };

  const caminho = caminhoDaFoto(tenantId, leadId);
  const token = randomUUID();
  await bucket.file(caminho).save(baixado.bytes, {
    contentType: 'image/jpeg',
    resumable: false,
    metadata: { cacheControl: 'private, max-age=3600', metadata: { firebaseStorageDownloadTokens: token } },
  });

  const final = await adminDb.runTransaction(async (tx) => {
    const academia = await tx.get(tenantRef(tenantId));
    const atual = await tx.get(leadRef);
    if (!atual.exists) return 'sem-aluno';
    const decisao = decidirFoto({ lead: atual.data(), url: item.url, origem: item.origem, usarFotoFacial: usaFacial(academia.data()) });
    if (decisao !== 'gravar') return decisao;
    tx.update(leadRef, {
      photoUrl: urlDeDownload(bucket.name, caminho, token),
      photoPath: caminho,
      photoUpdatedAt: SERVER_TS(),
      photoSource: ORIGEM_DA_FOTO[item.origem],
      photoSourceUrl: item.url,
    });
    return 'gravar';
  });
  if (final === 'gravar') return { resultado: 'gravada' };
  if (final === 'igual') return { resultado: 'igual' };
  return { resultado: 'pulada', motivo: final };
}

export async function handleFotos(req, res) {
  try {
    const acesso = await abrirPelaChave(req);
    if (acesso.refusal) return responder(res, acesso.refusal);
    const { tenantId, catraca } = acesso;
    if (!process.env.FIREBASE_STORAGE_BUCKET) return responder(res, refusal(503, 'fotos_desligadas', MSG.fotosDesligadas));
    const limite = await checkRateLimit(`catraca-fotos:${tenantId}`, LIMITES.fotos);
    if (!limite.ok) return responder(res, refusal(429, 'limite', MSG.rateLimited));
    const lido = lerFotos(req.body);
    if (lido.refusal) return responder(res, lido.refusal);

    const bucket = adminBucket();
    const usarFotoFacial = catraca.usarFotoFacial !== false;
    const resultados = [];
    const prazo = Date.now() + PRAZO_LOTE_MS;
    // Uma por vez: são no máximo 10, e o download é o que demora. Passado o
    // prazo, quem não começou volta como falha e o programa manda de novo. Uma
    // foto com erro inesperado também volta como falha, e o erro vai ao Sentry
    // só com o nome da ação e o código.
    for (const item of lido.value) {
      if (Date.now() >= prazo) {
        resultados.push({ idCliente: item.idCliente, resultado: 'falhou', motivo: 'prazo' });
        continue;
      }
      try {
        resultados.push({ idCliente: item.idCliente, ...(await gravarUmaFoto({ tenantId, usarFotoFacial, bucket, item })) });
      } catch (e) {
        await captureError(scrubbedError('catraca-fotos', e), req);
        resultados.push({ idCliente: item.idCliente, resultado: 'falhou', motivo: 'erro' });
      }
    }
    const contar = (r) => resultados.filter((x) => x.resultado === r).length;
    const corpo = { ok: true, gravadas: contar('gravada'), iguais: contar('igual'), puladas: contar('pulada'), falharam: contar('falhou'), resultados };
    const doDia = {};
    if (corpo.gravadas) doDia.fotosGravadas = corpo.gravadas;
    if (corpo.puladas) doDia.fotosPuladas = corpo.puladas;
    await somarContagens(tenantId, Object.keys(doDia).length ? { [hojeEmBrasilia()]: doDia } : {});
    return res.status(200).json(corpo);
  } catch (e) {
    throw scrubbedError('catraca-fotos', e);
  }
}

// Uma transação curta por aluno: limpa os campos só se a foto ainda é a do
// cadastro facial (a posta à mão no meio fica). Devolve o caminho a apagar, ou
// null. Só se apaga o objeto que a catraca grava para este aluno: o photoPath
// pode ter sido escrito por quem edita o lead, e o Admin SDK apagaria qualquer
// arquivo do bucket.
function limparUmaFacial(tenantId, leadRef) {
  return adminDb.runTransaction(async (tx) => {
    const atual = await tx.get(leadRef);
    if (!atual.exists || atual.data().photoSource !== ORIGEM_DA_FOTO.facial) return { limpou: false };
    tx.update(leadRef, { photoUrl: null, photoPath: null, photoSource: null, photoSourceUrl: null, photoUpdatedAt: SERVER_TS() });
    const nossa = caminhoDaFoto(tenantId, leadRef.id);
    return { limpou: true, apagar: atual.data().photoPath === nossa ? nossa : null };
  });
}

// Apaga as fotos que vieram do cadastro facial (objeto e campos) e desliga a
// foto facial antes, para o programa não mandar outras no meio. A de perfil e a
// posta à mão ficam.
export async function handleRemoverFaciais(req, res) {
  try {
    const acesso = await abrirComoGestor(req);
    if (acesso.refusal) return responder(res, acesso.refusal);
    const { tenantId } = acesso;
    if (!process.env.FIREBASE_STORAGE_BUCKET) return responder(res, refusal(503, 'fotos_desligadas', MSG.fotosDesligadas));
    await tenantRef(tenantId).set({ integrations: { catraca: { usarFotoFacial: false } } }, { merge: true });

    const leads = colecaoDaAcademia(tenantId, PATHS.LEADS);
    const snap = await leads.where('photoSource', '==', ORIGEM_DA_FOTO.facial).get();
    const bucket = adminBucket();
    let removidas = 0;
    // Em grupos de 20 transações que andam juntas.
    for (let i = 0; i < snap.docs.length; i += LOTE_REMOCAO) {
      const feitas = await Promise.all(snap.docs.slice(i, i + LOTE_REMOCAO).map((d) => limparUmaFacial(tenantId, leads.doc(d.id))));
      removidas += feitas.filter((f) => f.limpou).length;
      await Promise.all(feitas.filter((f) => f.apagar).map((f) => bucket.file(f.apagar).delete({ ignoreNotFound: true })));
    }
    return res.status(200).json({ ok: true, removidas });
  } catch (e) {
    throw scrubbedError('catraca-remover-fotos-faciais', e);
  }
}

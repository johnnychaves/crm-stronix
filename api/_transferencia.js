// Transferência de carteira em lote (proposta aprovada pelo Johnny em
// 11/12/2026: https://claude.ai/artifact/CaNHLXrKGmVAtHu5QrVa49). Três ações do
// api/admin-users.js, só do gestor (decisão 2 da proposta):
// - carteira-transferir: recebe a lista marcada na tela ({ leadId, para }) e
//   passa cada lead que ainda é de quem sai. Professor pelo professorChangePatch
//   (o histórico de professor), consultor como o Migrar leads de antes (com a
//   linha do Registro geral e as parcelas e comprovantes do Financeiro). Guarda
//   a transferência em stronix_transferencias para o Desfazer.
// - carteira-desfazer: até 24 horas depois, devolve a quem saiu só os leads que
//   continuam com quem recebeu.
// - carteira-recentes: as transferências que ainda dão para desfazer.
// stronix_transferencias não tem regra no firestore.rules: só o servidor lê e
// grava. A escolha de quem vai (total, porcentagem, turno) é da tela; aqui só
// se confere e grava. Cada gravação do lead dispara o aviso do Coach
// (functions/, avisarCoach), então a troca chega lá na hora.
import { adminDb, admin, verifyRequest } from './_firebaseAdmin.js';
import { dataCollection, usersCollection } from './_auth.js';
import { podeNoServidor } from './_perfis.js';
import { captureError } from './_sentry.js';
import { erroLimpo } from './_equipe.js';
import { professorChangePatch } from '../src/lib/professorHistory.js';
import { modalidadeDoAluno } from '../src/lib/equipe/desligamento.js';
import { isSeller } from '../src/lib/acesso.js';
import { hasModule, MODULES } from '../src/lib/modules.js';
import { registroDoConsultor } from '../src/lib/registro.js';
import { atualizacoesDeDono } from '../src/lib/financeiro/donoDasParcelas.js';
import { TIPO, ehId, podeDesfazer, desfazerAte, problemaDoPedido, DESFAZER_MS } from '../src/lib/carteira/transferencia.js';

export const TRANSFERIR_ACTION = 'carteira-transferir';
export const DESFAZER_ACTION = 'carteira-desfazer';
export const RECENTES_ACTION = 'carteira-recentes';
export const TRANSFERENCIA_ACTIONS = Object.freeze([TRANSFERIR_ACTION, DESFAZER_ACTION, RECENTES_ACTION]);

export const TRANSFERENCIAS_PATH = 'stronix_transferencias';
const LEADS_PATH = 'stronix_leads';
const PROFESSORS_PATH = 'stronix_professores';
const CONTRACTS_PATH = 'stronix_contratos';
const PLANS_PATH = 'stronix_planos';
const MODALITIES_PATH = 'stronix_modalities';
const REGISTRO_PATH = 'stronix_registro';
const INTERACTIONS_PATH = 'stronix_interactions';
const TITULOS_PATH = 'stronix_titulos';
const COMPROVANTES_PATH = 'stronix_comprovantes';
const BATCH_LIMIT = 500;
const GET_ALL_LIMIT = 300;
const IN_LIMIT = 30;
// Quantos leads de cada lote levam o carimbo do sino. O aviso é um só e mostra
// quatro nomes, com o total no carimbo. Carimbar todos encheria a consulta do
// sino (30 mais novos) e esconderia as transferências de antes.
const CARIMBOS_POR_LOTE = 5;
const CARIMBO = ['consultantChangedAt', 'consultantChangedByName', 'consultantChangedByAuthUid', 'consultantChangedLote'];
const SEM_CARIMBO = Object.freeze(Object.fromEntries(CARIMBO.map((c) => [c, null])));

export const TRANSFERENCIA_MSG = Object.freeze({
  soGestor: 'Só o gestor transfere carteira.',
  deNaoAchado: 'Não achamos de quem sai a carteira. Recarregue a página.',
  paraNaoServe: 'Uma das pessoas que recebem não está ativa ou não pode receber essa carteira.',
  naoAchada: 'Não achamos essa transferência.',
  passouDoPrazo: 'Essa transferência não dá mais para desfazer: o prazo é de 24 horas.',
  jaDesfeita: 'Essa transferência já foi desfeita.',
});

// Por que um lead marcado não passou (a tela mostra a frase).
export const MOTIVO = Object.freeze({ NAO_ACHADO: 'nao_achado', MUDOU: 'mudou', MODALIDADE: 'modalidade' });

const lotes = (lista, n) => Array.from({ length: Math.ceil(lista.length / n) }, (_, i) => lista.slice(i * n, (i + 1) * n));
const agoraDoServidor = () => admin.firestore.FieldValue.serverTimestamp();

async function lerPorId(tenantId, path, ids) {
  const col = dataCollection(tenantId, path);
  const mapa = new Map();
  for (const pedaco of lotes([...new Set(ids)].filter(ehId), GET_ALL_LIMIT)) {
    const docs = await adminDb.getAll(...pedaco.map((id) => col.doc(id)));
    for (const d of docs) if (d.exists) mapa.set(d.id, { id: d.id, ref: d.ref, ...d.data() });
  }
  return mapa;
}

async function lerColecao(tenantId, path) {
  return (await dataCollection(tenantId, path).get()).docs.map((d) => ({ id: d.id, ...d.data() }));
}

// O gestor que pede, com o cadastro. null quando não é gestor.
async function abrirComoGestor(req, res) {
  const auth = await verifyRequest(req);
  if (!auth || !auth.tenantId) {
    res.status(401).json({ error: 'Não autenticado.' });
    return null;
  }
  const quem = await podeNoServidor(auth.tenantId, auth.uid, null);
  if (!quem.gestor) {
    res.status(403).json({ error: TRANSFERENCIA_MSG.soGestor });
    return null;
  }
  return { auth, membro: quem.membro };
}

// `aoGravar` recebe cada pedaço depois de gravado: a transferência que falha no
// meio sabe o que passou.
async function gravarEmLotes(ops, aoGravar) {
  for (const pedaco of lotes(ops, BATCH_LIMIT)) {
    const batch = adminDb.batch();
    for (const op of pedaco) {
      if (op.set) batch.set(op.ref, op.data);
      else batch.update(op.ref, op.data);
    }
    await batch.commit();
    aoGravar?.(pedaco);
  }
}

// O carimbo que o lead tinha antes de passar, para o Desfazer devolver.
function carimboDe(lead) {
  return lead.consultantChangedAt ? Object.fromEntries(CARIMBO.map((c) => [c, lead[c] ?? null])) : null;
}

// O aviso de quem recebeu, depois de os leads passarem: assim o total é o do que
// foi gravado, também quando a gravação falha no meio.
async function avisarQuemRecebeu({ passados, loteId, autor }) {
  const porPessoa = new Map();
  for (const p of passados) porPessoa.set(p.para, [...(porPessoa.get(p.para) || []), p.ref]);
  const ops = [...porPessoa.values()].flatMap((refs) => refs.slice(0, CARIMBOS_POR_LOTE).map((ref) => ({
    ref,
    data: {
      consultantChangedAt: agoraDoServidor(), consultantChangedByName: autor.name, consultantChangedByAuthUid: autor.authUid,
      consultantChangedLote: { id: loteId, total: refs.length },
    },
  })));
  await gravarEmLotes(ops);
}

// As parcelas e os comprovantes dos leads acompanham o dono novo (Financeiro,
// "Só os dele"), como no Migrar leads de antes. Só com o Stronix 2.0.
async function parcelasDoDono(tenantId, leadIds, uidPorLead) {
  const ops = [];
  for (const path of [TITULOS_PATH, COMPROVANTES_PATH]) {
    for (const pedaco of lotes(leadIds, IN_LIMIT)) {
      const snap = await dataCollection(tenantId, path).where('leadId', 'in', pedaco).get();
      const porLead = new Map();
      snap.docs.forEach((d) => {
        const t = { id: d.id, ref: d.ref, ...d.data() };
        if (!porLead.has(t.leadId)) porLead.set(t.leadId, []);
        porLead.get(t.leadId).push(t);
      });
      for (const [leadId, lista] of porLead) {
        const uid = uidPorLead.get(leadId) ?? null;
        const ids = new Set(atualizacoesDeDono(lista, uid));
        lista.filter((t) => ids.has(t.id)).forEach((t) => ops.push({ ref: t.ref, data: { donoAuthUid: uid } }));
      }
    }
  }
  return ops;
}

// A linha do Registro geral da troca de consultor, no formato do registroWrites.
function opRegistro(tenantId, autor, lead, deNome, paraNome) {
  const linha = registroDoConsultor({ lead: { id: lead.id, name: lead.name }, appUser: autor, deNome, paraNome, via: 'migrar' });
  if (!linha) return null;
  return { ref: dataCollection(tenantId, REGISTRO_PATH).doc(), data: { ...linha, tenantId, em: agoraDoServidor() }, set: true };
}

// Quem pode receber: professor ativo do cadastro, ou pessoa da equipe que vende.
async function lerQuemRecebe(tenantId, tipo, ids) {
  if (tipo === TIPO.PROFESSOR) {
    const profs = await lerPorId(tenantId, PROFESSORS_PATH, ids);
    return new Map([...profs].filter(([, p]) => p.ativo !== false).map(([id, p]) => [id, { id, nome: p.nome ?? null, modalidadeIds: p.modalidadeIds || [] }]));
  }
  const users = await lerPorId(tenantId, 'stronix_users', ids);
  return new Map([...users].filter(([, u]) => u.ativo !== false && isSeller(u)).map(([id, u]) => [id, { id, nome: u.name ?? null, authUid: u.authUid ?? null }]));
}

export async function handleTransferir(req, res) {
  try {
    const aberto = await abrirComoGestor(req, res);
    if (!aberto) return;
    const { auth } = aberto;
    const { tipo, de, itens } = req.body || {};
    const problema = problemaDoPedido({ tipo, de, itens });
    if (problema) return res.status(400).json({ error: problema });
    const tenantId = auth.tenantId;
    const autor = { id: aberto.membro.id, name: aberto.membro.name ?? null, authUid: auth.uid };

    const recebem = await lerQuemRecebe(tenantId, tipo, itens.map((i) => i.para));
    if (itens.some((i) => !recebem.has(i.para))) return res.status(422).json({ error: TRANSFERENCIA_MSG.paraNaoServe });

    const leads = await lerPorId(tenantId, LEADS_PATH, itens.map((i) => i.leadId));
    const campoDono = tipo === TIPO.PROFESSOR ? 'professorId' : 'consultantId';

    // Quem sai: o professor do cadastro, ou o consultor (que pode ter sido
    // excluído: a carteira dele continua na base e precisa de destino).
    let deNome = null;
    let deAuthUid = null;
    let deProfessor = null;
    if (tipo === TIPO.PROFESSOR) {
      const snap = await dataCollection(tenantId, PROFESSORS_PATH).doc(de).get();
      if (!snap.exists) return res.status(404).json({ error: TRANSFERENCIA_MSG.deNaoAchado });
      deProfessor = { id: de, ...snap.data() };
      deNome = deProfessor.nome ?? null;
    } else {
      const snap = await usersCollection(tenantId).doc(de).get();
      const primeiro = [...leads.values()].find((l) => l.consultantId === de);
      if (!snap.exists && !primeiro) return res.status(404).json({ error: TRANSFERENCIA_MSG.deNaoAchado });
      deNome = (snap.exists ? snap.data()?.name : primeiro?.consultantName) ?? null;
      deAuthUid = (snap.exists ? snap.data()?.authUid : primeiro?.consultantAuthUid) ?? null;
    }

    // Professor com mais de uma modalidade: quem recebe precisa dar a
    // modalidade do aluno (decisão 6 da proposta, a mesma conta do Desligar).
    let modalidadeDe = () => null;
    if (deProfessor && (deProfessor.modalidadeIds || []).length > 1) {
      const [planos, modalidades] = await Promise.all([lerColecao(tenantId, PLANS_PATH), lerColecao(tenantId, MODALITIES_PATH)]);
      const contratos = await lerPorId(tenantId, CONTRACTS_PATH, [...leads.values()].map((l) => l.currentContractId));
      modalidadeDe = (lead) => modalidadeDoAluno({ contrato: contratos.get(lead.currentContractId) ?? null, planos, modalidades, professor: deProfessor });
    }

    const agora = new Date();
    const ops = [];
    const feitos = [];
    const pulados = [];
    // O id nasce antes: é o do lote no carimbo do sino de quem recebe.
    const transferenciaRef = dataCollection(tenantId, TRANSFERENCIAS_PATH).doc();
    for (const it of itens) {
      const lead = leads.get(it.leadId);
      const para = recebem.get(it.para);
      if (!lead) { pulados.push({ leadId: it.leadId, motivo: MOTIVO.NAO_ACHADO }); continue; }
      if (lead[campoDono] !== de) { pulados.push({ leadId: it.leadId, motivo: MOTIVO.MUDOU }); continue; }
      if (tipo === TIPO.PROFESSOR) {
        const mod = modalidadeDe(lead);
        if (mod && !para.modalidadeIds.includes(mod)) { pulados.push({ leadId: it.leadId, motivo: MOTIVO.MODALIDADE }); continue; }
        const patch = professorChangePatch(lead, para.id, para.nome, agora);
        if (patch) ops.push({ ref: lead.ref, data: patch });
      } else {
        ops.push({
          ref: lead.ref, para: para.id,
          data: { consultantId: para.id, consultantName: para.nome || 'Consultor', consultantAuthUid: para.authUid, ...SEM_CARIMBO },
        });
        const reg = opRegistro(tenantId, autor, lead, deNome, para.nome || 'Consultor');
        if (reg) ops.push(reg);
      }
      const antes = tipo === TIPO.CONSULTOR ? carimboDe(lead) : null;
      feitos.push({ leadId: lead.id, para: para.id, ...(antes && { antes }) });
    }

    const passados = [];
    try {
      await gravarEmLotes(ops, (pedaco) => passados.push(...pedaco.filter((op) => op.para)));
    } finally {
      // Sem o aviso, a transferência vale igual: a falha dele não a derruba.
      await avisarQuemRecebeu({ passados, loteId: transferenciaRef.id, autor })
        .catch((error) => captureError(erroLimpo('carteira-transferir aviso', error), req));
    }
    if (tipo === TIPO.CONSULTOR && feitos.length) {
      if (hasModule(await lerModulos(tenantId), MODULES.FALTOSOS)) {
        const uidPorLead = new Map(feitos.map((f) => [f.leadId, recebem.get(f.para).authUid ?? null]));
        await gravarEmLotes(await parcelasDoDono(tenantId, feitos.map((f) => f.leadId), uidPorLead));
      }
    }

    let transferenciaId = null;
    if (feitos.length) {
      const nomes = Object.fromEntries([...recebem.values()].map((p) => [p.id, p.nome ?? null]));
      await transferenciaRef.set({
        tenantId, tipo, de, deNome, deAuthUid, itens: feitos, nomes, total: feitos.length,
        em: agoraDoServidor(), porId: autor.id, porNome: autor.name, porAuthUid: auth.uid, desfeitaEm: null,
      });
      transferenciaId = transferenciaRef.id;
      if (tipo === TIPO.CONSULTOR) {
        // A nota de sempre do Migrar leads, sem lead: o rastro geral da troca.
        const quem = Object.values(nomes).filter(Boolean).join(', ');
        await dataCollection(tenantId, INTERACTIONS_PATH).add({
          text: `TRANSFERÊNCIA DE CARTEIRA: ${feitos.length} lead(s) de [${deNome || 'Consultor'}] para [${quem}].`,
          consultantName: autor.name, type: 'note', createdAt: agoraDoServidor(), actorId: autor.id, actorAuthUid: auth.uid,
        });
      }
    }
    console.info('carteira-transferir', { academia: tenantId, tipo, por: auth.uid, passados: feitos.length, pulados: pulados.length });
    return res.status(200).json({ ok: true, transferenciaId, passados: feitos.length, pulados, desfazerAte: feitos.length ? agora.getTime() + DESFAZER_MS : null });
  } catch (error) {
    console.error('carteira-transferir', { codigo: error?.code ?? null });
    await captureError(erroLimpo('carteira-transferir', error), req);
    return res.status(500).json({ error: 'Não deu para transferir. Tente de novo.' });
  }
}

async function lerModulos(tenantId) {
  const t = await adminDb.collection('tenants').doc(tenantId).get();
  return t.exists ? t.data()?.modules : [];
}

export async function handleDesfazer(req, res) {
  try {
    const aberto = await abrirComoGestor(req, res);
    if (!aberto) return;
    const { auth } = aberto;
    const tenantId = auth.tenantId;
    const id = req.body?.transferenciaId;
    if (!ehId(id)) return res.status(400).json({ error: 'Pedido inválido.' });
    const ref = dataCollection(tenantId, TRANSFERENCIAS_PATH).doc(id);
    const snap = await ref.get();
    if (!snap.exists) return res.status(404).json({ error: TRANSFERENCIA_MSG.naoAchada });
    const t = snap.data() || {};
    if (t.desfeitaEm) return res.status(409).json({ error: TRANSFERENCIA_MSG.jaDesfeita });
    if (!podeDesfazer(t)) return res.status(409).json({ error: TRANSFERENCIA_MSG.passouDoPrazo });

    const autor = { id: aberto.membro.id, name: aberto.membro.name ?? null, authUid: auth.uid };
    const itens = Array.isArray(t.itens) ? t.itens : [];
    const leads = await lerPorId(tenantId, LEADS_PATH, itens.map((i) => i.leadId));
    const campoDono = t.tipo === TIPO.PROFESSOR ? 'professorId' : 'consultantId';
    // Quem saiu volta como estava, mesmo inativo ou excluído depois: é desfazer.
    let deAuthUid = t.deAuthUid ?? null;
    let deNome = t.deNome ?? null;
    if (t.tipo === TIPO.CONSULTOR) {
      const u = await usersCollection(tenantId).doc(t.de).get();
      if (u.exists) { deNome = u.data()?.name ?? deNome; deAuthUid = u.data()?.authUid ?? deAuthUid; }
    }
    const agora = new Date();
    const ops = [];
    const devolvidos = [];
    for (const it of itens) {
      const lead = leads.get(it.leadId);
      // Só quem continua com quem recebeu: se alguém já trocou de novo, fica.
      if (!lead || lead[campoDono] !== it.para) continue;
      if (t.tipo === TIPO.PROFESSOR) {
        const patch = professorChangePatch(lead, t.de, deNome, agora);
        if (patch) ops.push({ ref: lead.ref, data: patch });
      } else {
        // Voltar para quem já era o responsável não é aviso: o carimbo é o de
        // antes da transferência, que a pessoa pode ainda não ter lido.
        ops.push({
          ref: lead.ref,
          data: {
            consultantId: t.de, consultantName: deNome || 'Consultor', consultantAuthUid: deAuthUid,
            ...(it.antes ?? SEM_CARIMBO),
          },
        });
        const reg = opRegistro(tenantId, autor, lead, t.nomes?.[it.para] ?? null, deNome || 'Consultor');
        if (reg) ops.push(reg);
      }
      devolvidos.push(lead.id);
    }
    if (ops.length) await gravarEmLotes(ops);
    if (t.tipo === TIPO.CONSULTOR && devolvidos.length && hasModule(await lerModulos(tenantId), MODULES.FALTOSOS)) {
      await gravarEmLotes(await parcelasDoDono(tenantId, devolvidos, new Map(devolvidos.map((id) => [id, deAuthUid]))));
    }
    await ref.update({ desfeitaEm: agoraDoServidor(), desfeitaPorId: autor.id, desfeitaPorNome: autor.name, devolvidos: devolvidos.length });
    console.info('carteira-desfazer', { academia: tenantId, por: auth.uid, devolvidos: devolvidos.length });
    return res.status(200).json({ ok: true, devolvidos: devolvidos.length, ficaram: itens.length - devolvidos.length });
  } catch (error) {
    console.error('carteira-desfazer', { codigo: error?.code ?? null });
    await captureError(erroLimpo('carteira-desfazer', error), req);
    return res.status(500).json({ error: 'Não deu para desfazer. Tente de novo.' });
  }
}

export async function handleRecentes(req, res) {
  try {
    const aberto = await abrirComoGestor(req, res);
    if (!aberto) return;
    const desde = admin.firestore.Timestamp.fromMillis(Date.now() - DESFAZER_MS);
    const snap = await dataCollection(aberto.auth.tenantId, TRANSFERENCIAS_PATH).where('em', '>=', desde).get();
    const lista = snap.docs.map((d) => ({ id: d.id, ...d.data() }))
      .filter((t) => podeDesfazer(t))
      .map((t) => ({
        id: t.id, tipo: t.tipo, deNome: t.deNome ?? null, total: t.total ?? 0, porNome: t.porNome ?? null,
        paraNomes: Object.values(t.nomes || {}).filter(Boolean), em: t.em?.toMillis?.() ?? null, desfazerAte: desfazerAte(t),
      }))
      .sort((a, b) => (b.em ?? 0) - (a.em ?? 0));
    return res.status(200).json({ ok: true, transferencias: lista });
  } catch (error) {
    console.error('carteira-recentes', { codigo: error?.code ?? null });
    await captureError(erroLimpo('carteira-recentes', error), req);
    return res.status(500).json({ error: 'Não deu para ler as transferências.' });
  }
}

export function handleTransferencia(req, res) {
  const acao = req.body?.action;
  if (acao === TRANSFERIR_ACTION) return handleTransferir(req, res);
  if (acao === DESFAZER_ACTION) return handleDesfazer(req, res);
  return handleRecentes(req, res);
}

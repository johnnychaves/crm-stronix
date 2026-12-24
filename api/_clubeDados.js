// A camada de dados do Clube de recompensas no servidor: o app do aluno
// (_coachClube.js), a recepção e a tarefa da manhã (_clube.js) leem e gravam por
// aqui. Os pontos, o Pix e os resgates só este arquivo grava. Na migração para
// o Supabase, troca-se este arquivo.
//
// Toda gravação que depende de um saldo, de um estoque ou de uma situação relê
// tudo na transação: dois toques, ou o app e a recepção juntos, nunca gastam o
// mesmo ponto duas vezes.
import { randomInt } from 'node:crypto';
import { adminDb, admin } from './_firebaseAdmin.js';
import { colecaoDaAcademia } from './_catracaBase.js';
import { nomeCurto } from './_coachAgendaRegras.js';
import { ehTeste } from '../src/lib/clienteTeste.js';
import { somarDias } from '../src/lib/faltosos/dias.js';
import { CLUBE_PATHS } from '../src/lib/clube/caminhos.js';
import { CONFIG_CLUBE_ID, configDoClube, contaDesde } from '../src/lib/clube/config.js';
import { premioPorId, premiosDe, temNoEstoque } from '../src/lib/clube/premios.js';
import {
  ABERTOS_MAX, codigoLivre, devolver, diasNoMes, gastar, idDaAula, idDaFrequencia, idDoEmDia, idDoPlano, novaEntrada, PIX, RESGATE, resgateVenceu,
  mesSeguinte, saldoDe, TIPO, valeuEntre,
} from '../src/lib/clube/pontos.js';
import {
  acertoDoAmigo, acertoDoPix, amigoConta, cartaoDoAmigo, fatosDoAmigo, maisNovoPrimeiro, pixAindaVale, prometidasDe,
} from '../src/lib/clube/amigos.js';

const COL = Object.freeze({
  ...CLUBE_PATHS,
  CONFIG: 'stronix_config',
  LEADS: 'stronix_leads',
  CONTRATOS: 'stronix_contratos',
  TITULOS: 'stronix_titulos',
  AULAS: 'stronix_aulas',
  PLANOS: 'stronix_planos',
  MODALIDADES: 'stronix_modalities',
  PRESENCAS: 'stronix_presencas',
});

const col = (t, nome) => colecaoDaAcademia(t, nome);
const docs = (snap) => snap.docs.map((d) => ({ id: d.id, ...d.data() }));
const doSnap = (snap) => (snap?.exists ? { id: snap.id, ...snap.data() } : null);
const hora = () => admin.firestore.FieldValue.serverTimestamp();
const doLead = (t, nome, leadId) => col(t, nome).where('leadId', '==', leadId).get().then(docs);

async function porIds(t, nome, ids) {
  const unicos = [...new Set(ids.filter(Boolean))];
  const out = new Map();
  for (let i = 0; i < unicos.length; i += 300) {
    const refs = unicos.slice(i, i + 300).map((id) => col(t, nome).doc(id));
    for (const s of await adminDb.getAll(...refs)) if (s.exists) out.set(s.id, doSnap(s));
  }
  return out;
}

// Em grupos, para não abrir centenas de transações de uma vez.
async function emGrupos(itens, tamanho, fn) {
  for (let i = 0; i < itens.length; i += tamanho) await Promise.all(itens.slice(i, i + tamanho).map(fn));
}

export const lerConfigDoClube = async (t) => configDoClube(doSnap(await col(t, COL.CONFIG).doc(CONFIG_CLUBE_ID).get()));
export const lerPremios = async (t) => premiosDe(docs(await col(t, COL.PREMIOS).get()));
export const lerLead = async (t, leadId) => doSnap(await col(t, COL.LEADS).doc(leadId).get());
export const lerEntradas = (t, leadId) => doLead(t, COL.PONTOS, leadId);
export const lerResgates = (t, leadId) => doLead(t, COL.RESGATES, leadId);
export const lerTitulos = (t, leadId) => doLead(t, COL.TITULOS, leadId);
export const lerPresenca = async (t, leadId, mes) => doSnap(await col(t, COL.PRESENCAS).doc(`${leadId}_${mes}`).get());
export async function lerCatalogo(t) {
  const [planos, modalidades] = await Promise.all([col(t, COL.PLANOS).get().then(docs), col(t, COL.MODALIDADES).get().then(docs)]);
  return { planos, modalidades };
}

// ---- Indicações ----

const lerAmigos = (t, leadId) => col(t, COL.LEADS).where('referredById', '==', leadId).get().then(docs);
const refsDoAmigo = (t, amigoId) => ({
  aula: col(t, COL.PONTOS).doc(idDaAula(amigoId)),
  plano: col(t, COL.PONTOS).doc(idDoPlano(amigoId)),
  pix: col(t, COL.PIX).doc(amigoId),
});
const gravadosDe = (aula, plano, pix) => ({
  gravados: Object.fromEntries([aula, plano].filter((s) => s.exists).map((s) => [s.id, s.data()])),
  pix: doSnap(pix),
});

async function lerFatos(t, amigo, catalogo, config, { gravados, pix }) {
  const [aulas, contratos, titulos] = await Promise.all([
    doLead(t, COL.AULAS, amigo.id), doLead(t, COL.CONTRATOS, amigo.id), doLead(t, COL.TITULOS, amigo.id),
  ]);
  return fatosDoAmigo({ aulas, contratos, titulos, ...catalogo, config, prometidas: prometidasDe({ plano: gravados[idDoPlano(amigo.id)], pix }) });
}

// O acerto de um amigo dentro da transação: relê o que já foi gravado e grava
// só a diferença. Devolve o Pix como ficou.
function gravarAcerto(t, base) {
  const refs = refsDoAmigo(t, base.amigo.id);
  return adminDb.runTransaction(async (tx) => {
    const { gravados, pix } = gravadosDe(await tx.get(refs.aula), await tx.get(refs.plano), await tx.get(refs.pix));
    const { criar, tirar, passar } = acertoDoAmigo({ ...base, gravados });
    const doPix = acertoDoPix({ ...base, gravado: pix });
    for (const e of criar) tx.set(col(t, COL.PONTOS).doc(e.id), { ...e.dados, criadoEm: hora() });
    for (const id of tirar) tx.delete(col(t, COL.PONTOS).doc(id));
    for (const id of passar) tx.update(col(t, COL.PONTOS).doc(id), { leadId: base.leadId });
    if (doPix?.passar) {
      const novo = { leadId: base.leadId, leadNome: base.leadNome, teste: ehTeste(base.lead) };
      tx.update(refs.pix, { ...novo, mudouEm: hora() });
      return { ...pix, ...novo };
    }
    if (doPix?.criar) {
      tx.set(refs.pix, { ...doPix.criar, teste: ehTeste(base.lead), criadoEm: hora() });
      return doPix.criar;
    }
    if (doPix?.cancelar) {
      tx.update(refs.pix, { status: PIX.CANCELADO, canceladoEm: hora() });
      return { ...pix, status: PIX.CANCELADO };
    }
    return pix;
  });
}

const precisaAcertar = (base, gravados, pix) => {
  const a = acertoDoAmigo({ ...base, gravados });
  return Boolean(a.criar.length || a.tirar.length || a.passar.length || acertoDoPix({ ...base, gravado: pix }));
};

// Na tarefa da manhã, o amigo que já rendeu tudo não precisa ser lido de novo:
// o plano entrou, o Pix saiu do prazo em que a venda ainda podia cair, e os dois
// são deste aluno. A primeira aula que faltar entra quando ele abrir o app.
function jaRendeuTudo(leadId, amigoId, { gravados, pix }, hojeDia) {
  const plano = gravados[idDoPlano(amigoId)];
  const passou = (d) => d.leadId === leadId && Boolean(d.liberaEm) && somarDias(d.liberaEm, 7) < hojeDia;
  return Boolean(plano && pix && pix.status !== PIX.CANCELADO && passou(plano) && passou(pix));
}

// Tira do aluno os pontos de quem deixou de ser indicação dele, se ninguém
// gastou. O amigo que passou para outra pessoa fica para o acerto dela, que leva
// a entrada junto; o cadastro excluído não diz nada, e o ponto fica.
async function tirarDeQuemSaiu(t, leadId, amigos) {
  const meus = new Set(amigos.map((a) => a.id));
  const soltas = (await lerEntradas(t, leadId)).filter((e) => e.amigoId && !meus.has(e.amigoId) && e.restam === e.pontos);
  if (!soltas.length) return;
  const cadastros = await porIds(t, COL.LEADS, soltas.map((e) => e.amigoId));
  const tirar = soltas.filter((e) => cadastros.has(e.amigoId) && !cadastros.get(e.amigoId).referredById);
  await emGrupos(tirar, 5, (e) => adminDb.runTransaction(async (tx) => {
    const ref = col(t, COL.PONTOS).doc(e.id);
    const agora = doSnap(await tx.get(ref));
    if (agora?.leadId === leadId && agora.restam === agora.pontos) tx.delete(ref);
  }));
}

// Confere cada amigo do aluno, credita ou desfaz o que mudou e devolve os
// cartões do app, do amigo mais novo para o mais velho. O amigo de teste só
// conta para um aluno de teste.
export async function acertarIndicacoes({ tenantId: t, lead, config, catalogo, hojeDia, amigos = null, pularProntos = false }) {
  const leadId = lead.id;
  const todos = amigos ?? await lerAmigos(t, leadId);
  if (!amigos) await tirarDeQuemSaiu(t, leadId, todos);
  const contam = todos
    .filter((a) => amigoConta(a, leadId, config.desde) && (!ehTeste(a) || ehTeste(lead)))
    .sort(maisNovoPrimeiro);
  const cartoes = new Array(contam.length);
  await emGrupos(contam.map((amigo, i) => ({ amigo, i })), 10, async ({ amigo, i }) => {
    const refs = refsDoAmigo(t, amigo.id);
    const lidos = gravadosDe(...await adminDb.getAll(refs.aula, refs.plano, refs.pix));
    if (pularProntos && jaRendeuTudo(leadId, amigo.id, lidos, hojeDia)) return;
    const nome = nomeCurto(amigo.name);
    const base = {
      leadId, lead, leadNome: String(lead.name ?? '').trim(), amigo, nome, config,
      fatos: await lerFatos(t, amigo, catalogo, config, lidos),
    };
    const pix = precisaAcertar(base, lidos.gravados, lidos.pix) ? await gravarAcerto(t, base) : lidos.pix;
    cartoes[i] = cartaoDoAmigo({ amigo, nome, fatos: base.fatos, pix, hojeDia, leadId });
  });
  return cartoes.filter(Boolean);
}

// ---- Trocas ----

// Lê, na transação, tudo o que a volta dos pontos precisa. A leitura vem antes
// de qualquer gravação, como o Firestore pede.
async function lerVolta(tx, t, resgate) {
  const refs = [...new Set((resgate.consumiu || []).map((c) => c.id))].map((id) => col(t, COL.PONTOS).doc(id));
  const entradas = [];
  for (const ref of refs) { const e = doSnap(await tx.get(ref)); if (e) entradas.push(e); }
  const premioRef = col(t, COL.PREMIOS).doc(resgate.premioId);
  return { entradas, premioRef, premio: doSnap(await tx.get(premioRef)) };
}
function gravarVolta(tx, t, resgate, { entradas, premioRef, premio }) {
  for (const e of devolver(resgate.consumiu, entradas)) tx.update(col(t, COL.PONTOS).doc(e.id), { restam: e.restam });
  if (Number.isInteger(premio?.estoque)) tx.update(premioRef, { estoque: premio.estoque + 1 });
}

// Muda um resgate numa transação. `mudar(resgate)` devolve { recusa } ou
// { patch, volta } com o que gravar.
async function mudarResgate(t, id, mudar) {
  const ref = col(t, COL.RESGATES).doc(id);
  return adminDb.runTransaction(async (tx) => {
    const r = doSnap(await tx.get(ref));
    if (!r) return { recusa: 'nao_achado' };
    const m = mudar(r);
    if (m.recusa) return m;
    const volta = m.volta ? await lerVolta(tx, t, r) : null;
    tx.update(ref, { ...m.patch, mudouEm: hora() });
    if (volta) gravarVolta(tx, t, r, volta);
    return { resgate: { ...r, ...m.patch } };
  });
}

// O código que passou do prazo devolve os pontos.
const vencer = (t, hojeDia) => (r) => mudarResgate(t, r.id, (atual) => (resgateVenceu(atual, hojeDia)
  ? { patch: { status: RESGATE.VENCIDO }, volta: true } : { recusa: 'mudou' }));

// Devolve os pontos dos códigos vencidos desta lista e diz se algum venceu.
export async function vencerResgates(t, resgates, hojeDia) {
  const passou = resgates.filter((r) => resgateVenceu(r, hojeDia));
  await emGrupos(passou, 5, vencer(t, hojeDia));
  return passou.length > 0;
}

// A troca. `pedido` é o id que o app sorteou no toque: repetir o mesmo pedido
// (internet que caiu no meio) devolve o mesmo código, sem gastar de novo. O
// código que já foi entregue, cancelado ou vencido não volta como se fosse novo.
export async function trocarPontos({ tenantId: t, lead, premioId, pedido, config, hojeDia }) {
  const ref = col(t, COL.RESGATES).doc(pedido);
  const premioRef = col(t, COL.PREMIOS).doc(premioId);
  return adminDb.runTransaction(async (tx) => {
    const ja = doSnap(await tx.get(ref));
    if (ja) return ja.leadId === lead.id && ja.status === RESGATE.ABERTO ? { resgate: ja, repetido: true } : { recusa: 'pedido' };
    const premioDoc = doSnap(await tx.get(premioRef));
    const premio = premioPorId(premioId, premioDoc);
    if (!premio?.ativo) return { recusa: 'premio' };
    if (!temNoEstoque(premio)) return { recusa: 'acabou' };
    const abertos = docs(await tx.get(col(t, COL.RESGATES).where('status', '==', RESGATE.ABERTO)));
    if (abertos.filter((r) => r.leadId === lead.id).length >= ABERTOS_MAX) return { recusa: 'abertos' };
    const entradas = docs(await tx.get(col(t, COL.PONTOS).where('leadId', '==', lead.id)));
    const saidas = gastar(entradas, premio.pontos, hojeDia);
    if (!saidas) return { recusa: 'pontos' };
    const codigo = codigoLivre(abertos.map((r) => r.codigo), randomInt);
    if (!codigo) return { recusa: 'codigos' };
    const resgate = {
      leadId: lead.id, nome: String(lead.name ?? '').trim(), premioId, premioNome: premio.nome, desenho: premio.desenho, retirar: premio.retirar,
      pontos: premio.pontos, codigo, status: RESGATE.ABERTO, dia: hojeDia, valeAte: somarDias(hojeDia, config.prazos.diasCodigo),
      consumiu: saidas.map(({ id, pontos }) => ({ id, pontos })), entregueDia: null, entreguePorId: null, entreguePorNome: null, teste: ehTeste(lead),
    };
    tx.set(ref, { ...resgate, criadoEm: hora() });
    for (const s of saidas) tx.update(col(t, COL.PONTOS).doc(s.id), { restam: s.restam });
    if (Number.isInteger(premioDoc?.estoque)) tx.update(premioRef, { estoque: premioDoc.estoque - 1 });
    return { resgate: { id: pedido, ...resgate } };
  });
}

// ---- A recepção ----

export const entregarResgate = (t, id, { quem, hojeDia }) => mudarResgate(t, id, (r) => {
  if (r.status !== RESGATE.ABERTO) return { recusa: 'mudou' };
  if (resgateVenceu(r, hojeDia)) return { recusa: 'venceu' };
  return { patch: { status: RESGATE.ENTREGUE, entregueDia: hojeDia, entreguePorId: quem.id, entreguePorNome: quem.nome } };
});
// Só no mesmo dia, para o toque errado.
export const desfazerEntrega = (t, id, { hojeDia }) => mudarResgate(t, id, (r) => (r.status === RESGATE.ENTREGUE && r.entregueDia === hojeDia
  ? { patch: { status: RESGATE.ABERTO, entregueDia: null, entreguePorId: null, entreguePorNome: null } } : { recusa: 'mudou' }));
export const cancelarResgate = (t, id, { quem }) => mudarResgate(t, id, (r) => (r.status === RESGATE.ABERTO
  ? { patch: { status: RESGATE.CANCELADO, canceladoPorId: quem.id, canceladoPorNome: quem.nome }, volta: true } : { recusa: 'mudou' }));

// Marcar o Pix como pago confere a venda de novo: o pagamento desfeito hoje
// ainda não passou pela tarefa da manhã. O que caiu é cancelado na hora.
export async function pagarPix(t, amigoId, { quem, hojeDia }) {
  const ref = col(t, COL.PIX).doc(amigoId);
  const [antes, amigo, config] = await Promise.all([ref.get().then(doSnap), lerLead(t, amigoId), lerConfigDoClube(t)]);
  if (!antes) return { recusa: 'nao_achado' };
  const fatos = await lerFatos(t, { id: amigoId }, {}, config, { gravados: {}, pix: antes });
  return adminDb.runTransaction(async (tx) => {
    const p = doSnap(await tx.get(ref));
    if (p?.status !== PIX.A_PAGAR || p.contratoId !== antes.contratoId || p.leadId !== antes.leadId) return { recusa: 'mudou' };
    if (!pixAindaVale({ pix: p, amigo, fatos })) {
      tx.update(ref, { status: PIX.CANCELADO, canceladoEm: hora() });
      return { recusa: 'desfeito' };
    }
    if (p.liberaEm > hojeDia) return { recusa: 'cedo' };
    const patch = { status: PIX.PAGO, pagoEm: hojeDia, pagoPorId: quem.id, pagoPorNome: quem.nome };
    tx.update(ref, { ...patch, mudouEm: hora() });
    return { pix: { ...p, ...patch } };
  });
}

// Os clientes de teste da academia, que ficam fora dos números.
const lerIdsDeTeste = async (t) => new Set((await col(t, COL.LEADS).where('teste', '==', true).get()).docs.map((d) => d.id));

// Os números do mês no alto da tela. O cliente de teste fica fora.
export async function lerResumoDoMes(t, { config, hojeDia }) {
  const primeiro = `${hojeDia.slice(0, 7)}-01`;
  const inicio = config.desde && config.desde > primeiro ? config.desde : primeiro;
  const [leads, todosOsPontos, pix, entregues, estado, deTeste] = await Promise.all([
    col(t, COL.LEADS).where('createdAt', '>=', new Date(`${inicio}T00:00:00-03:00`)).get().then(docs),
    col(t, COL.PONTOS).where('dia', '>=', primeiro).get().then(docs),
    col(t, COL.PIX).where('pagoEm', '>=', primeiro).get().then(docs),
    col(t, COL.RESGATES).where('entregueDia', '>=', primeiro).get().then(docs),
    col(t, COL.ESTADO).doc('estado').get().then(doSnap),
    lerIdsDeTeste(t),
  ]);
  const pontos = todosOsPontos.filter((p) => !deTeste.has(p.leadId));
  const soma = (l, campo) => l.reduce((s, x) => s + (Number(x[campo]) || 0), 0);
  const pagos = pix.filter((p) => p.status === PIX.PAGO && !p.teste);
  const saidos = entregues.filter((r) => r.status === RESGATE.ENTREGUE && !r.teste);
  return {
    indicados: leads.filter((l) => l.referredById && amigoConta(l, l.referredById, config.desde) && !ehTeste(l)).length,
    fecharam: pontos.filter((p) => p.tipo === TIPO.PLANO).length,
    frequencia: pontos.filter((p) => p.tipo === TIPO.FREQUENCIA).length,
    pix: { pagos: pagos.length, centavos: soma(pagos, 'valorCentavos') },
    premios: { entregues: saidos.length, pontos: soma(saidos, 'pontos') },
    porPremio: saidos.reduce((m, r) => ({ ...m, [r.premioId]: (m[r.premioId] || 0) + 1 }), {}),
    comAlunos: { pontos: estado?.pontos ?? null, alunos: estado?.alunos ?? null, dia: estado?.dia ?? null },
  };
}

// ---- A tarefa da manhã ----

// As indicações da academia inteira, um aluno de cada vez. `sobraTempo` para o
// trabalho antes do limite da função, e o dia seguinte continua de onde este
// parou (`ultimo`, em ordem de id e dando a volta), para ninguém ficar sempre no
// fim da fila. Abrir o app acerta o do próprio aluno.
export async function acertarTodasAsIndicacoes({ tenantId: t, config, hojeDia, sobraTempo }) {
  const indicados = docs(await col(t, COL.LEADS).where('referredById', '>', '').get());
  const porQuem = new Map();
  for (const a of indicados) {
    if (!amigoConta(a, a.referredById, config.desde)) continue;
    porQuem.set(a.referredById, [...(porQuem.get(a.referredById) || []), a]);
  }
  if (!porQuem.size) return { alunos: 0, faltaram: 0 };
  const paradaRef = col(t, COL.ESTADO).doc('indicacoes');
  const [leads, catalogo, parada] = await Promise.all([porIds(t, COL.LEADS, [...porQuem.keys()]), lerCatalogo(t), paradaRef.get().then(doSnap)]);
  const ids = [...porQuem.keys()].sort();
  const ultimo = parada?.ultimo ?? '';
  const fila = [...ids.filter((id) => id > ultimo), ...ids.filter((id) => id <= ultimo)];
  let feitos = 0;
  for (const leadId of fila) {
    if (!sobraTempo()) break;
    const lead = leads.get(leadId);
    if (lead) await acertarIndicacoes({ tenantId: t, lead, config, catalogo, hojeDia, amigos: porQuem.get(leadId), pularProntos: true });
    feitos += 1;
  }
  if (feitos) await paradaRef.set({ ultimo: fila[feitos - 1], atualizadoEm: hora() });
  return { alunos: feitos, faltaram: porQuem.size - feitos };
}

export async function vencerCodigosDaAcademia(t, hojeDia) {
  const abertos = docs(await col(t, COL.RESGATES).where('status', '==', RESGATE.ABERTO).get());
  await vencerResgates(t, abertos, hojeDia);
  return abertos.filter((r) => resgateVenceu(r, hojeDia)).length;
}

// Grava as entradas que ainda não existem. O id fixo por aluno e mês faz rodar
// de novo no dia seguinte não creditar duas vezes.
async function creditar(t, entradas) {
  if (!entradas.length) return 0;
  const ja = await porIds(t, COL.PONTOS, entradas.map((e) => e.id));
  const novas = entradas.filter((e) => !ja.has(e.id));
  for (let i = 0; i < novas.length; i += 400) {
    const lote = adminDb.batch();
    novas.slice(i, i + 400).forEach((e) => lote.set(col(t, COL.PONTOS).doc(e.id), { ...e.dados, criadoEm: hora() }));
    await lote.commit();
  }
  return novas.length;
}

// Os contratos que podem ter valido no mês, por aluno. O trancado entra à parte,
// porque o fim gravado dele é o de antes de trancar.
async function contratosDoMes(t, mes) {
  const inicio = new Date(`${mes}-01T00:00:00-03:00`);
  const [porData, trancados] = await Promise.all([
    col(t, COL.CONTRATOS).where('endsAt', '>=', inicio).get().then(docs),
    col(t, COL.CONTRATOS).where('status', '==', 'trancado').get().then(docs),
  ]);
  const porAluno = new Map();
  for (const c of new Map([...porData, ...trancados].map((x) => [x.id, x])).values()) {
    porAluno.set(c.leadId, [...(porAluno.get(c.leadId) || []), c]);
  }
  return porAluno;
}
const ultimoDiaDo = (mes) => somarDias(`${mesSeguinte(mes)}-01`, -1);

// Quem treinou o mínimo no mês que acabou, com plano valendo naquele mês. Quem
// matriculou depois da virada não ganha pelo mês de antes.
export async function creditarFrequencia({ tenantId: t, config, mes, hojeDia }) {
  const regra = config.ganhos.frequencia;
  const { pontos, minimo } = regra;
  const presencas = docs(await col(t, COL.PRESENCAS).where('mes', '==', mes).get())
    .map((p) => ({ leadId: p.leadId, vezes: diasNoMes(p, contaDesde(config, regra)) }))
    .filter((p) => p.leadId && p.vezes >= minimo);
  if (!presencas.length) return 0;
  const contratos = await contratosDoMes(t, mes);
  return creditar(t, presencas.filter((p) => valeuEntre(contratos.get(p.leadId), `${mes}-01`, ultimoDiaDo(mes))).map((p) => ({
    id: idDaFrequencia(p.leadId, mes),
    dados: novaEntrada({ tipo: TIPO.FREQUENCIA, leadId: p.leadId, pontos, dia: hojeDia, meses: config.prazos.meses, mes, vezes: p.vezes }),
  })));
}

// Quem virou o mês com plano valendo e nenhuma parcela vencida. Conta uma vez
// por mês, na primeira rodada que der certo: quem estava devendo na virada e
// pagou nos dias seguintes não entra depois.
export async function creditarEmDia({ tenantId: t, config, mes, hojeDia }) {
  const regra = config.ganhos.emDia;
  const ultimoDia = ultimoDiaDo(mes);
  if ((contaDesde(config, regra) ?? hojeDia) > ultimoDia) return 0;
  const feitoRef = col(t, COL.ESTADO).doc('em-dia');
  if (doSnap(await feitoRef.get())?.mes === mes) return 0;
  const virada = `${mesSeguinte(mes)}-01`;
  const titulos = col(t, COL.TITULOS);
  const [clientes, contratos, abertas, pagasDepois] = await Promise.all([
    col(t, COL.LEADS).where('lifecycleBucket', '==', 'cliente').get().then(docs),
    contratosDoMes(t, mes),
    titulos.where('status', '==', 'aberto').where('vencimento', '<', virada).get().then(docs),
    titulos.where('recebimento.data', '>=', virada).get().then(docs),
  ]);
  const deviam = new Set([...abertas, ...pagasDepois.filter((p) => p.vencimento < virada)].map((p) => p.leadId));
  const n = await creditar(t, clientes.filter((l) => !deviam.has(l.id) && valeuEntre(contratos.get(l.id), ultimoDia, ultimoDia)).map((l) => ({
    id: idDoEmDia(l.id, mes),
    dados: novaEntrada({ tipo: TIPO.EM_DIA, leadId: l.id, pontos: regra.pontos, dia: hojeDia, meses: config.prazos.meses, mes }),
  })));
  await feitoRef.set({ mes, atualizadoEm: hora() });
  return n;
}

// Quantos pontos estão com os alunos: o que a academia pode ter de entregar.
export async function contarPontosComAlunos(t, hojeDia) {
  const [comSaldo, deTeste] = await Promise.all([col(t, COL.PONTOS).where('restam', '>', 0).get().then(docs), lerIdsDeTeste(t)]);
  const vivas = comSaldo.filter((e) => !deTeste.has(e.leadId));
  const porAluno = new Map();
  for (const e of vivas) porAluno.set(e.leadId, [...(porAluno.get(e.leadId) || []), e]);
  const saldos = [...porAluno.values()].map((l) => saldoDe(l, hojeDia)).filter((n) => n > 0);
  const total = { pontos: saldos.reduce((s, n) => s + n, 0), alunos: saldos.length, dia: hojeDia };
  await col(t, COL.ESTADO).doc('estado').set({ ...total, atualizadoEm: hora() });
  return total;
}


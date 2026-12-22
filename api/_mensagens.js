// O envio das mensagens automáticas aos alunos (parte 2; proposta aprovada
// pelo Johnny em 16/12/2026: https://claude.ai/artifact/RFKBdNDjJnCxJF3UQqy5Xs).
// Sem função nova na Vercel: o api/zap.js delega para cá.
//
// - GET acao=mensagens-hora: a tarefa agendada da Vercel, de hora em hora das
//   6h às 21h de Brasília (crons do vercel.json; no plano Hobby, em qualquer
//   minuto da hora), com Authorization: Bearer <CRON_SECRET>. Em cada academia
//   da Gestão com automação ligada: confere no Stronizap o que saiu e quem
//   respondeu SAIR, monta a fila da hora (src/lib/mensagens/fila.js) e manda.
//   O e-mail sai daqui, pelo Resend; o WhatsApp vai para a fila do Stronizap
//   (agendar-textos), que manda um por vez, de 30 a 60 s entre um e outro.
// - POST mensagens-teste: "Mandar um teste para mim", da equipe logada com a
//   permissão mensagens.montar. O texto vai com os valores de exemplo para o
//   e-mail de login e o celular da ficha da equipe.
//
// Nada aqui decide regra: quem recebe, o texto e o limite são do fila.js.
import { timingSafeEqual } from 'node:crypto';
import { adminDb, verifyRequest } from './_firebaseAdmin.js';
import { dataCollection } from './_auth.js';
import { podeNoServidor } from './_perfis.js';
import { checkRateLimit } from './_rateLimit.js';
import { lerAcademia } from './_coachDados.js';
import { sendMail, mailStatus } from './_mail.js';
import { chamarStronizap } from './_loja.js';
import { captureError } from './_sentry.js';
import { zapMatchKey } from './_zapPhone.js';
import { remetenteDa } from './_assinatura.js';
import { ACTIONS, can } from '../src/lib/acesso.js';
import { hasModule, MODULES } from '../src/lib/modules.js';
import { enderecoDoProdutoDe } from '../src/lib/produto.js';
import { enderecoDaAcademia } from '../src/lib/tenantSlug.js';
import { contactOf } from '../src/lib/guardian.js';
import { somarDias } from '../src/lib/faltosos/dias.js';
import { preencher, VALORES_DE_EXEMPLO } from '../src/lib/mensagens/texto.js';
import { CANAIS } from '../src/lib/mensagens/catalogo.js';
import {
  CONFIRMACAO_DO_SAIR, RODAPE_ZAP, agoraEmBrasilia, fimDaJanela, naJanela, planejarHora, recusaDaPonte,
  recusaDoStronizap, situacaoDoStronizap, venceuODia, appSemResposta,
} from '../src/lib/mensagens/fila.js';
import { assinarSaida } from './_mensagensSair.js';
import { canalDosAjustes } from '../src/lib/mensagens/ajustes.js';
import { linhaDaMensagem } from '../src/lib/mensagens/ficha.js';
import { bancoDasReguas, rodarReguas } from './_mensagensReguas.js';

export const MENSAGENS_PATHS = Object.freeze({
  AUTOMACOES: 'stronix_mensagens_automacoes',
  CONFIG: 'stronix_mensagens_config',
  FILA: 'stronix_mensagens_fila',
  SAIDAS: 'stronix_mensagens_saidas',
  LEADS: 'stronix_leads',
  TITULOS: 'stronix_titulos',
  CONTRATOS: 'stronix_contratos',
  EQUIPE: 'stronix_equipe',
  INTERACTIONS: 'stronix_interactions',
});

// O Resend grátis manda 100 por dia, dividido com o "Esqueci a senha" e o
// contrato para assinar. As automações usam no máximo 80, somando as academias.
export const EMAIL_TETO_DIA = 80;
// Depois disso não começa envio novo, para caber nos 30 s da função: o resto
// fica na fila para a próxima hora.
const PRAZO_MS = 20 * 1000;
// Textos por pedido ao Stronizap.
const LOTE_ZAP = 100;
const HORA = 60 * 60 * 1000;

const MSG = Object.freeze({
  login: 'Entre de novo na Gestão.',
  semPermissao: 'O seu acesso não monta mensagens automáticas.',
  soGestao: 'As mensagens automáticas são da STRONIX Gestão.',
  limite: 'Muitos testes seguidos. Tente de novo daqui a pouco.',
  invalido: 'Pedido inválido.',
});

function autorizado(req) {
  const esperado = Buffer.from(`Bearer ${process.env.CRON_SECRET}`);
  const veio = Buffer.from(String(req.headers?.authorization || ''));
  return Boolean(process.env.CRON_SECRET) && veio.length === esperado.length && timingSafeEqual(veio, esperado);
}

const col = (tenantId, nome) => dataCollection(tenantId, nome);
const docs = (snap) => snap.docs.map((d) => ({ id: d.id, ...d.data() }));
const comId = (d) => (d.exists ? { id: d.id, ...d.data() } : null);

// --- O banco, de verdade (o teste troca por um de memória) -------------------

export const bancoReal = {
  agora: () => new Date(),
  academias: async () => (await adminDb.collection('tenants').get()).docs.map((d) => ({ id: d.id, ...d.data() })),
  automacoesLigadas: async (t) => docs(await col(t, MENSAGENS_PATHS.AUTOMACOES).where('ligada', '==', true).get()),
  ajustes: async (t) => comId(await col(t, MENSAGENS_PATHS.CONFIG).doc('ajustes').get()),
  estado: async (t) => comId(await col(t, MENSAGENS_PATHS.CONFIG).doc('estado').get()) || {},
  gravarEstado: async (t, patch) => { await col(t, MENSAGENS_PATHS.CONFIG).doc('estado').set({ tenantId: t, ...patch }, { merge: true }); },
  filaDosDias: async (t, dias) => docs(await col(t, MENSAGENS_PATHS.FILA).where('dia', 'in', dias).get()),
  filaPorStatus: async (t, status) => docs(await col(t, MENSAGENS_PATHS.FILA).where('status', '==', status).limit(500).get()),
  // false quando o item já existe (outra rodada criou): ele não sai de novo.
  criarItem: async (t, item) => {
    const { id, ...resto } = item;
    try {
      await col(t, MENSAGENS_PATHS.FILA).doc(id).create({ tenantId: t, ...resto, criadoEm: new Date(), atualizadoEm: new Date() });
      return true;
    } catch (err) {
      if (err?.code === 6 || /already exists/i.test(String(err?.message))) return false;
      throw err;
    }
  },
  atualizarItem: async (t, id, patch) => { await col(t, MENSAGENS_PATHS.FILA).doc(id).update({ ...patch, atualizadoEm: new Date() }); },
  // O app (parte 4): os itens de hoje que o Coach pode levar, e a troca de
  // situação numa transação, só se o item ainda está como `de` diz.
  filaDoApp: async (t, dia, max) => docs(await col(t, MENSAGENS_PATHS.FILA)
    .where('status', '==', 'agendada').where('canal', '==', 'app').where('dia', '==', dia).limit(max).get()),
  trocarSeAinda: async (t, id, de, patch) => {
    const ref = col(t, MENSAGENS_PATHS.FILA).doc(id);
    return adminDb.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      const item = comId(snap);
      if (!item || !de(item)) return null;
      tx.update(ref, { ...patch, atualizadoEm: new Date() });
      return item;
    });
  },
  saidas: async (t) => Object.fromEntries(docs(await col(t, MENSAGENS_PATHS.SAIDAS).get()).map((s) => [s.leadId || s.id, s])),
  gravarSaida: async (t, leadId, canal, em, origem, nome = '') => {
    await col(t, MENSAGENS_PATHS.SAIDAS).doc(leadId).set({ tenantId: t, leadId, nome: String(nome).slice(0, 120), [canal]: em, [`${canal}Origem`]: origem, atualizadoEm: new Date() }, { merge: true });
  },
  leadsPorChave: async (t, chaves) => {
    if (!chaves.length) return [];
    const [a, b] = await Promise.all([
      col(t, MENSAGENS_PATHS.LEADS).where('zapMatchKey', 'in', chaves).get(),
      col(t, MENSAGENS_PATHS.LEADS).where('guardianZapMatchKey', 'in', chaves).get(),
    ]);
    return [...docs(a), ...docs(b)];
  },
  // O que a conta de quem recebe precisa, lido só para os gatilhos ligados.
  dados: async (t, tenant, { gatilhos, hoje, ontem }) => {
    const precisaTitulos = gatilhos.has('parcela_vencimento') || gatilhos.has('parcela_recebida');
    const precisaContratos = gatilhos.has('contrato_venda') || gatilhos.has('trancamento_volta');
    const [leads, abertos, pagos, vendidos, trancados] = await Promise.all([
      col(t, MENSAGENS_PATHS.LEADS).where('lifecycleBucket', '==', 'cliente').get().then(docs),
      gatilhos.has('parcela_vencimento') ? col(t, MENSAGENS_PATHS.TITULOS).where('status', '==', 'aberto').get().then(docs) : [],
      gatilhos.has('parcela_recebida') ? col(t, MENSAGENS_PATHS.TITULOS).where('recebimento.data', 'in', [ontem, hoje]).get().then(docs) : [],
      gatilhos.has('contrato_venda') ? col(t, MENSAGENS_PATHS.CONTRATOS).where('createdAt', '>=', new Date(`${ontem}T00:00:00-03:00`)).get().then(docs) : [],
      gatilhos.has('trancamento_volta') ? col(t, MENSAGENS_PATHS.CONTRATOS).where('voltaDia', '>=', hoje).get().then(docs) : [],
    ]);
    const contratos = new Map([...vendidos, ...trancados].map((c) => [c.id, c]));
    return {
      leads,
      titulos: precisaTitulos ? [...abertos, ...pagos] : [],
      contratos: precisaContratos ? [...contratos.values()] : [],
      academia: tenant?.displayName || t,
    };
  },
  // A mensagem na Linha do tempo da ficha: id fixo, regravada inteira quando a
  // situação muda.
  gravarLinha: async (t, id, doc) => { await col(t, MENSAGENS_PATHS.INTERACTIONS).doc(id).set(doc); },
  reservarEmail: async (dia) => {
    const ref = adminDb.collection('mensagens_emails').doc(dia);
    return adminDb.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      const n = snap.exists ? Number(snap.data().enviados || 0) : 0;
      if (n >= EMAIL_TETO_DIA) return false;
      tx.set(ref, { enviados: n + 1 }, { merge: true });
      return true;
    });
  },
  mandarEmail: (msg, from) => sendMail(msg, { from }),
  mailStatus: () => mailStatus(),
  ponte: (acao, corpo) => chamarStronizap(acao, corpo),
  // As réguas de follow-up dos leads (api/_mensagensReguas.js).
  ...bancoDasReguas,
};

// --- O e-mail -----------------------------------------------------------------

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const LINK_RE = /(https:\/\/[^\s<>"]+)/g;

// O HTML do e-mail: um parágrafo por linha, os links clicáveis e, no
// relacionamento, o "Não quero mais receber" no fim.
export function htmlDoEmail({ texto, academia, linkSair }) {
  const corpo = String(texto).split('\n').map((l) => (l.trim()
    ? `<p style="margin:0 0 12px">${esc(l).replace(LINK_RE, (u) => `<a href="${u}">${u}</a>`)}</p>`
    : '')).join('');
  const rodape = linkSair
    ? `<p style="color:#5b6b6d;font-size:12px;margin-top:24px">Você recebe este e-mail por ser aluno da ${esc(academia)}. <a href="${esc(linkSair)}" style="color:#5b6b6d">Não quero mais receber</a></p>`
    : `<p style="color:#5b6b6d;font-size:12px;margin-top:24px">Mensagem da ${esc(academia)} sobre o seu contrato.</p>`;
  return `<div style="font-family:-apple-system,Segoe UI,Roboto,Arial,sans-serif;font-size:15px;line-height:1.5;color:#0D1C1E;max-width:520px">${corpo}${rodape}</div>`;
}

export function linkDeSaida(tenantId, tenant, leadId) {
  return `${enderecoDoProdutoDe(tenant)}/sair/${enderecoDaAcademia(tenantId)}/${assinarSaida(tenantId, leadId)}`;
}

// --- Uma academia numa hora ---------------------------------------------------

// Põe as mensagens na Linha do tempo de cada um: [{ item, em, entrega, motivo }].
// `leads` é o mapa que a rodada já leu; sem ele, lê os que faltam. Uma falha
// aqui não para a rodada: a mensagem segue o caminho dela e fica na aba Enviadas.
export async function registrarNaFicha(db, tenantId, saidas, leads = new Map()) {
  if (!saidas.length) return;
  try {
    const faltam = [...new Set(saidas.map((x) => x.item.leadId).filter((id) => id && !leads.has(id)))];
    const lidos = new Map([...leads, ...(faltam.length ? await db.leadsPorIds(tenantId, faltam) : []).map((l) => [l.id, l])]);
    for (const x of saidas) {
      const linha = linhaDaMensagem({ ...x, lead: lidos.get(x.item.leadId) });
      if (linha) await db.gravarLinha(tenantId, linha.id, linha.doc);
    }
  } catch (err) {
    console.error(`mensagens na linha do tempo falhou (${err?.code ?? 'sem código'})`);
  }
}

// Confere no Stronizap o que saiu dos textos entregues à fila de lá.
async function conferirWhatsApp(db, tenantId, agora) {
  const entregues = await db.filaPorStatus(tenantId, 'no_whatsapp');
  const porId = new Map(entregues.map((x) => [x.id, x]));
  const mudaram = [];
  for (let i = 0; i < entregues.length; i += 200) {
    const lote = entregues.slice(i, i + 200);
    const r = await db.ponte('situacao-textos', { tenantId, refIds: lote.map((x) => x.id) });
    if (!r.ok || !Array.isArray(r.dados.itens)) break;
    for (const s of r.dados.itens) {
      const patch = situacaoDoStronizap(s);
      if (!patch) continue;
      await db.atualizarItem(tenantId, s.refId, patch);
      const item = porId.get(s.refId);
      if (!item) continue;
      // A que não saiu fica na hora em que foi para o WhatsApp.
      const em = patch.enviadaEm || item.atualizadoEm?.toDate?.() || agora;
      mudaram.push({ item, em, entrega: patch.status, motivo: patch.motivo });
    }
  }
  await registrarNaFicha(db, tenantId, mudaram);
}

// Quem respondeu SAIR depois de uma mensagem de relacionamento: grava a saída
// do WhatsApp do aluno e responde com a confirmação.
async function conferirSaidas(db, tenantId, agora, estado) {
  const desde = estado.saidasDesde || new Date(agora.getTime() - 2 * 24 * HORA).toISOString();
  const r = await db.ponte('saidas-textos', { tenantId, desde });
  if (!r.ok || !Array.isArray(r.dados.saidas)) return;
  const saidas = r.dados.saidas.filter((s) => typeof s?.telefone === 'string' && typeof s?.em === 'string');
  const porChave = new Map(saidas.map((s) => [zapMatchKey(s.telefone), s]).filter(([k]) => k));
  const chaves = [...porChave.keys()];
  const confirmar = [];
  for (let i = 0; i < chaves.length; i += 30) {
    for (const lead of await db.leadsPorChave(tenantId, chaves.slice(i, i + 30))) {
      const contato = contactOf(lead, agora);
      const s = porChave.get(zapMatchKey(contato.phone || ''));
      if (!s) continue;
      await db.gravarSaida(tenantId, lead.id, 'zap', s.em, 'sair', lead.name || '');
      confirmar.push({ refId: `sair:${lead.id}:${s.em.slice(0, 19)}`, telefone: s.telefone, texto: CONFIRMACAO_DO_SAIR, ate: new Date(agora.getTime() + 2 * HORA).toISOString() });
    }
  }
  if (confirmar.length) await db.ponte('agendar-textos', { tenantId, itens: confirmar.slice(0, LOTE_ZAP) });
  await db.gravarEstado(tenantId, { saidasDesde: agora.toISOString() });
}

// Manda os e-mails da fila, um por vez, até o prazo.
async function mandarEmails(db, { tenantId, tenant, itens, leads, academia, hoje, ate }) {
  for (const item of itens) {
    if (Date.now() > ate) return;
    const lead = leads.get(item.leadId);
    const para = typeof lead?.email === 'string' ? lead.email.trim() : '';
    if (!para) { await db.atualizarItem(tenantId, item.id, { status: 'pulada', motivo: 'sem_contato' }); continue; }
    if (db.mailStatus() === 'off') { await db.atualizarItem(tenantId, item.id, { status: 'pulada', motivo: 'email_desligado' }); continue; }
    if (!(await db.reservarEmail(hoje))) { await db.atualizarItem(tenantId, item.id, { status: 'pulada', motivo: 'email_limite' }); continue; }
    const linkSair = item.tipo === 'relacionamento' ? linkDeSaida(tenantId, tenant, item.leadId) : null;
    const texto = linkSair ? `${item.texto}\n\nPara não receber mais: ${linkSair}` : item.texto;
    try {
      await db.mandarEmail({
        to: para,
        subject: item.assunto || `Mensagem da ${academia}`,
        text: texto,
        html: htmlDoEmail({ texto: item.texto, academia, linkSair }),
        ...(linkSair ? { headers: { 'List-Unsubscribe': `<${linkSair}>` } } : {}),
      }, remetenteDa(academia));
      const em = new Date();
      await db.atualizarItem(tenantId, item.id, { status: 'enviada', motivo: null, enviadaEm: em.toISOString() });
      await registrarNaFicha(db, tenantId, [{ item, em, entrega: 'enviada' }], leads);
    } catch (err) {
      console.error(`mensagens e-mail falhou (${err?.status ?? 'sem status'})`);
      await db.atualizarItem(tenantId, item.id, { status: 'falhou', motivo: 'email_recusado' });
      await registrarNaFicha(db, tenantId, [{ item, em: new Date(), entrega: 'falhou', motivo: 'email_recusado' }], leads);
    }
  }
}

// Entrega os textos do WhatsApp à fila do Stronizap, em lotes.
// Com o WhatsApp escolhido nos ajustes (`canalId`), o Stronizap manda só por ele.
async function mandarWhatsApp(db, { tenantId, itens, leads, agora, fim, canalId = null }) {
  const pedidos = [];
  for (const item of itens) {
    const lead = leads.get(item.leadId);
    const telefone = String(contactOf(lead || {}, agora).phone || '').replace(/\D/g, '');
    if (!lead || telefone.length < 10) { await db.atualizarItem(tenantId, item.id, { status: 'pulada', motivo: 'sem_contato' }); continue; }
    pedidos.push({ item, corpo: { refId: item.id, telefone, texto: item.texto, relacionamento: item.tipo === 'relacionamento', ate: fim } });
  }
  for (let i = 0; i < pedidos.length; i += LOTE_ZAP) {
    const lote = pedidos.slice(i, i + LOTE_ZAP);
    const r = await db.ponte('agendar-textos', { tenantId, itens: lote.map((p) => p.corpo), ...(canalId ? { canalId } : {}) });
    if (!r.ok) {
      const patch = recusaDaPonte(r.status, r.dados?.code);
      for (const p of lote) await db.atualizarItem(tenantId, p.item.id, patch || { motivo: 'stronizap_fora' });
      if (!patch) return;
      continue;
    }
    const aceitos = [];
    const porRef = new Map((Array.isArray(r.dados.itens) ? r.dados.itens : []).map((x) => [x.refId, x]));
    for (const p of lote) {
      const x = porRef.get(p.item.id);
      if (!x) continue;
      const patch = x.aceito ? { status: 'no_whatsapp', motivo: null } : recusaDoStronizap(x.erro);
      await db.atualizarItem(tenantId, p.item.id, patch);
      // Já aparece na ficha, como "aguardando": a confirmação só vem na rodada seguinte.
      if (patch.status === 'no_whatsapp') aceitos.push({ item: p.item, em: agora, entrega: 'saindo' });
    }
    await registrarNaFicha(db, tenantId, aceitos, leads);
  }
}

// Uma academia numa rodada. Devolve o que fez, sem nome de aluno.
export async function rodarAcademia(db, { tenantId, tenant, agora, ate = Date.now() + PRAZO_MS }) {
  const automacoes = await db.automacoesLigadas(tenantId);
  const { dia: hoje } = agoraEmBrasilia(agora);
  const ontem = somarDias(hoje, -1);
  const resumo = { tenantId, criados: 0, mandados: 0 };

  // O que saiu no WhatsApp e quem pediu para sair, mesmo com tudo desligado agora.
  const estado = await db.estado(tenantId);
  await conferirWhatsApp(db, tenantId, agora);
  await conferirSaidas(db, tenantId, agora, estado);

  // O que ficou esperando de outro dia não sai mais.
  const esperando = await db.filaPorStatus(tenantId, 'agendada');
  for (const item of esperando.filter((x) => venceuODia(x, hoje))) {
    await db.atualizarItem(tenantId, item.id, { status: 'pulada', motivo: 'passou_o_dia' });
  }
  // O que foi entregue ao app num dia que passou e o Coach não confirmou.
  for (const item of (await db.filaPorStatus(tenantId, 'no_app')).filter((x) => appSemResposta(x, hoje))) {
    await db.atualizarItem(tenantId, item.id, { status: 'falhou', motivo: 'app_sem_resposta' });
  }

  const ajustes = await db.ajustes(tenantId);
  if (automacoes.length && naJanela(ajustes, agora)) {
    await rodarAutomacoes(db, { tenantId, tenant, agora, ate, automacoes, ajustes, esperando, hoje, ontem, resumo });
  }
  // As réguas dos leads, depois das automações dos alunos.
  resumo.reguas = await rodarReguas(db, { tenantId, tenant, agora, ajustes, estado, ate, mandar: mandarWhatsApp });
  return resumo;
}

// As automações dos alunos desta hora: monta a fila e manda.
async function rodarAutomacoes(db, { tenantId, tenant, agora, ate, automacoes, ajustes, esperando, hoje, ontem, resumo }) {
  const gatilhos = new Set(automacoes.map((a) => a.gatilho));
  const [dados, saidas, existentes] = await Promise.all([
    db.dados(tenantId, tenant, { gatilhos, hoje, ontem }),
    db.saidas(tenantId),
    db.filaDosDias(tenantId, [ontem, hoje]),
  ]);
  const novos = planejarHora({ automacoes, dados, agora, ajustes, saidas, existentes });
  const criados = [];
  for (const item of novos) if (await db.criarItem(tenantId, item)) criados.push(item);
  resumo.criados = criados.length;

  // Manda os novos e os que ficaram de uma rodada anterior de hoje. Os do app
  // ficam na fila: o STRONIX Coach vem buscar (api/_coachMensagens.js).
  const ids = new Set(criados.map((x) => x.id));
  const aMandar = [
    ...criados.filter((x) => x.status === 'agendada'),
    // As das réguas dos leads saem pelo caminho delas (rodarReguas).
    ...esperando.filter((x) => x.dia === hoje && x.gatilho !== 'regua' && !ids.has(x.id)),
  ];
  const leads = new Map(dados.leads.map((l) => [l.id, l]));
  await mandarWhatsApp(db, {
    tenantId, itens: aMandar.filter((x) => x.canal === 'zap'), leads, agora, fim: fimDaJanela(ajustes, hoje),
    canalId: canalDosAjustes(ajustes).zapCanalId,
  });
  await mandarEmails(db, { tenantId, tenant, itens: aMandar.filter((x) => x.canal === 'email'), leads, academia: dados.academia, hoje, ate });
  resumo.mandados = aMandar.filter((x) => x.canal !== 'app').length;
}

const daGestao = (t) => hasModule(t, MODULES.FALTOSOS) && t.status !== 'archived' && t.status !== 'suspended';

export async function handleMensagensHora(req, res, db = bancoReal) {
  if (!process.env.CRON_SECRET) return res.status(503).json({ error: 'cron_desligado' });
  if (!autorizado(req)) return res.status(401).json({ error: 'nao_autorizado' });
  const agora = db.agora();
  const fim = Date.now() + PRAZO_MS;
  const academias = (await db.academias()).filter(daGestao);
  const feitas = [];
  let falharam = 0;
  for (const t of academias) {
    if (Date.now() > fim) break;
    try {
      feitas.push(await rodarAcademia(db, { tenantId: t.id, tenant: t, agora, ate: fim }));
    } catch (err) {
      falharam += 1;
      const limpo = new Error(`mensagens-hora falhou (${err?.code ?? 'sem código'})`);
      console.error(limpo.message);
      await captureError(limpo, req);
    }
  }
  return res.status(200).json({ ok: true, academias: feitas.length, falharam, criados: feitas.reduce((s, f) => s + f.criados, 0) });
}

// --- Mandar um teste para mim -------------------------------------------------

// A frase do teste do WhatsApp que não saiu, pelo que o Stronizap respondeu.
function motivoDoTesteZap(r) {
  const codigo = r?.dados?.code || r?.dados?.error;
  if (codigo === 'sem_conta') return 'A academia não tem o Stronizap.';
  if (codigo === 'conta_desligada') return 'O Stronizap da academia está desligado.';
  if (codigo === 'sem_canal') return 'O WhatsApp da academia está desconectado.';
  if (codigo === 'canal_sumiu') return 'O WhatsApp escolhido para as automações não existe mais no Stronizap. Escolha outro nos Ajustes.';
  if (!r?.status) return 'O Stronizap ainda não está ligado à Gestão.';
  return 'O WhatsApp não mandou o teste.';
}

export const TESTE_LIMITE = Object.freeze({ limit: 20, windowMs: HORA });

export async function handleMensagensTeste(req, res, db = bancoReal) {
  try {
    const auth = await verifyRequest(req);
    if (!auth?.tenantId) return res.status(401).json({ error: 'nao_autenticado', message: MSG.login });
    const quem = await podeNoServidor(auth.tenantId, auth.uid, ACTIONS.MENSAGENS_MONTAR);
    if (!quem.membro || !can(quem.membro, ACTIONS.MENSAGENS_MONTAR)) return res.status(403).json({ error: 'sem_permissao', message: MSG.semPermissao });
    const tenant = await lerAcademia(auth.tenantId);
    if (!tenant || !hasModule(tenant, MODULES.FALTOSOS)) return res.status(403).json({ error: 'so_gestao', message: MSG.soGestao });
    const limite = await checkRateLimit(`mensagens-teste:${auth.tenantId}:${auth.uid}`, TESTE_LIMITE);
    if (!limite.ok) return res.status(429).json({ error: 'limite', message: MSG.limite });

    const a = req.body?.automacao;
    const canais = Array.isArray(req.body?.canais) ? req.body.canais.filter((c) => CANAIS.includes(c) && c !== 'app') : [];
    if (!a || typeof a !== 'object' || !canais.length) return res.status(400).json({ error: 'invalido', message: MSG.invalido });
    const academia = tenant.displayName || auth.tenantId;
    const valores = { ...VALORES_DE_EXEMPLO, academia, primeiro_nome: String(quem.membro.name || '').split(' ')[0] || VALORES_DE_EXEMPLO.primeiro_nome };
    const resultado = {};

    if (canais.includes('email')) {
      const para = typeof quem.membro.email === 'string' ? quem.membro.email.trim() : '';
      const corpo = preencher(String(a.textos?.email ?? '').slice(0, 4000), valores).texto;
      const assunto = preencher(String(a.textos?.assunto ?? '').slice(0, 200), valores).texto;
      if (!para || !corpo) resultado.email = { ok: false, motivo: 'Sem e-mail no seu login ou sem texto.' };
      else if (db.mailStatus() === 'off') resultado.email = { ok: false, motivo: 'O e-mail ainda não está ligado.' };
      else {
        const linkSair = a.tipo === 'relacionamento' ? `${enderecoDoProdutoDe(tenant)}/sair/teste` : null;
        try {
          await db.mandarEmail({ to: para, subject: `[Teste] ${assunto || `Mensagem da ${academia}`}`, text: corpo, html: htmlDoEmail({ texto: corpo, academia, linkSair }) }, remetenteDa(academia));
          resultado.email = { ok: true, para };
        } catch {
          resultado.email = { ok: false, motivo: 'O e-mail não saiu.' };
        }
      }
    }
    if (canais.includes('zap')) {
      const fichas = docs(await col(auth.tenantId, MENSAGENS_PATHS.EQUIPE).where('userId', '==', quem.membro.id).limit(1).get());
      const telefone = String(fichas[0]?.celular || '').replace(/\D/g, '');
      const corpo = preencher(String(a.textos?.zap ?? '').slice(0, 3800), valores).texto;
      if (telefone.length < 10 || !corpo) resultado.zap = { ok: false, motivo: 'Ponha o seu celular na sua ficha em Equipe & acessos.' };
      else {
        const texto = `[Teste] ${corpo}${a.tipo === 'relacionamento' ? `\n\n${RODAPE_ZAP}` : ''}`;
        const { zapCanalId } = canalDosAjustes(await db.ajustes(auth.tenantId));
        const r = await db.ponte('enviar-texto', { tenantId: auth.tenantId, telefone, texto, ...(zapCanalId ? { canalId: zapCanalId } : {}) });
        resultado.zap = r.ok ? { ok: true, para: `final ${telefone.slice(-4)}` } : { ok: false, motivo: motivoDoTesteZap(r) };
      }
    }
    return res.status(200).json({ ok: true, resultado });
  } catch (err) {
    const limpo = new Error(`mensagens-teste falhou (${err?.code ?? 'sem código'})`);
    console.error(limpo.message);
    await captureError(limpo, req);
    return res.status(500).json({ error: 'erro', message: 'Não deu para mandar o teste agora.' });
  }
}

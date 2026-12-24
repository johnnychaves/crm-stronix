// As ações do STRONIX Catraca, o app com instalador que fica no computador da
// recepção (lê a catraca) e no dos professores (só imprime treinos). Moram em
// POST /api/zap, roteadas por api/_catraca.js, sem função nova na Vercel.
// Proposta aprovada pelo Johnny em 14/12/2026:
// https://claude.ai/artifact/RXfuUTn7L4NxvV2xCPystd
//
// Pelo login de quem cuida das conexões (ID token):
//   catraca-aparelho-ligar     liga um computador e devolve a chave cta_ dele, uma vez
//   catraca-aparelhos          a lista dos computadores ligados
//   catraca-aparelho-desligar  revoga a chave de um computador
// Pela chave do computador (x-catraca-key):
//   catraca-alunos       os clientes, com a situação e os avisos (recepção e impressão)
//   catraca-chegadas     quem passou na catraca hoje (recepção e impressão)
//   catraca-liberacoes   as liberações à mão, guardadas no computador até subir (só recepção)
//   catraca-ficha        o treino do aluno, vindo do STRONIX Coach (recepção e impressão)
//   catraca-treinos-impressos  os treinos impressos, que o Coach marca como feitos (recepção e impressão)
import { adminDb, admin } from './_firebaseAdmin.js';
import { checkRateLimit } from './_rateLimit.js';
import { refusal, invalidData, scrubbedError } from './_zapLead.js';
import { CATRACA_MENSAGENS as MSG, MAXIMOS } from './_catracaMensagens.js';
import { generateAparelhoKey } from './_catracaAparelhoKey.js';
import { PATHS, LIMITES, MODOS_DO_APARELHO, abrirComoGestor, abrirPelaChave, colecaoDaAcademia, dataIso, responder } from './_catracaBase.js';
import { gravarPassagensDoAluno } from './_catracaPassagens.js';
import { hojeEmBrasilia } from '../src/lib/faltosos/dias.js';
import { horaDeBrasilia } from './_horarioDeBrasilia.js';
import { avisosDe, avisosDoAluno, situacaoDoAluno } from '../src/lib/catracaAvisos.js';
import { lerLiberacoes } from '../src/lib/catracaLiberacao.js';
import { montarRegistro } from '../src/lib/registro.js';

const SERVER_TS = () => admin.firestore.FieldValue.serverTimestamp();

async function dentroDoLimite(res, nome, tenantId) {
  const r = await checkRateLimit(`catraca-${nome}:${tenantId}`, LIMITES[nome]);
  if (r.ok) return true;
  responder(res, refusal(429, 'limite', MSG.rateLimited));
  return false;
}

const texto = (v, max) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');
const idDoAparelhoValido = (id) => typeof id === 'string' && /^[0-9a-f]{16}$/.test(id);

// ---- Computadores ----------------------------------------------------------

// Liga um computador. Quem liga é o gestor (ou quem tem cfg.conexoes), com o
// login dele no próprio app (Johnny, 14/12/2026: "Será o login de gestor"). A
// chave sai uma vez, só para o app, que a guarda cifrada pelo Windows.
async function ligarAparelho(req, res) {
  const acesso = await abrirComoGestor(req);
  if (acesso.refusal) return responder(res, acesso.refusal);
  const { auth, tenantId, tenant } = acesso;
  const nome = texto(req.body?.nome, 60);
  const modo = req.body?.modo;
  if (!nome) return responder(res, invalidData('nome', MSG.aparelhoNome));
  if (!MODOS_DO_APARELHO.includes(modo)) return responder(res, invalidData('modo', MSG.aparelhoModo));
  const { id, key, keyHash } = generateAparelhoKey();
  await colecaoDaAcademia(tenantId, PATHS.APARELHOS).doc(id).set({
    nome, modo, keyHash, criadoEm: SERVER_TS(), criadoPor: auth.uid, revogadoEm: null, vistoEm: null, versao: null,
  });
  return res.status(200).json({
    ok: true, aparelhoId: id, chave: key, tenant: tenantId, academia: tenant?.displayName || tenant?.name || tenantId, modo, nome,
  });
}

async function listarAparelhos(req, res) {
  const acesso = await abrirComoGestor(req);
  if (acesso.refusal) return responder(res, acesso.refusal);
  const snap = await colecaoDaAcademia(acesso.tenantId, PATHS.APARELHOS).get();
  const iso = (v) => (v?.toDate ? v.toDate() : v instanceof Date ? v : null)?.toISOString() ?? null;
  const aparelhos = snap.docs.map((d) => {
    const a = d.data();
    return { id: d.id, nome: a.nome, modo: a.modo, criadoEm: iso(a.criadoEm), vistoEm: iso(a.vistoEm), versao: a.versao ?? null, revogado: Boolean(a.revogadoEm) };
  }).sort((a, b) => Number(a.revogado) - Number(b.revogado) || (b.criadoEm || '').localeCompare(a.criadoEm || ''));
  return res.status(200).json({ ok: true, aparelhos });
}

async function desligarAparelho(req, res) {
  const acesso = await abrirComoGestor(req);
  if (acesso.refusal) return responder(res, acesso.refusal);
  const id = req.body?.aparelhoId;
  if (!idDoAparelhoValido(id)) return responder(res, invalidData('aparelhoId', MSG.aparelhoId));
  const ref = colecaoDaAcademia(acesso.tenantId, PATHS.APARELHOS).doc(id);
  if (!(await ref.get()).exists) return responder(res, refusal(404, 'aparelho_desconhecido', MSG.semAparelho));
  await ref.set({ revogadoEm: SERVER_TS() }, { merge: true });
  return res.status(200).json({ ok: true });
}

// ---- Alunos e chegadas -----------------------------------------------------

// Os campos do lead que a tela da recepção usa. Lista fechada: nada de CPF,
// telefone, endereço nem valor.
const CAMPOS_DO_ALUNO = [
  'name', 'photoUrl', 'currentPlanName', 'currentContractStatus', 'currentContractStartsAt', 'currentContractEndsAt',
  'currentContractSeamless', 'inUseContractId', 'inUseContractStatus', 'inUseContractEndsAt', 'presenca', 'professorName',
  'bloqueioLiberado',
];

const fotoDe = (lead) => {
  const u = typeof lead?.photoUrl === 'string' ? lead.photoUrl.trim() : '';
  return u.startsWith('https://') ? u : null;
};

const diaDe = (v) => {
  const d = v?.toDate ? v.toDate() : v instanceof Date ? v : null;
  return d ? hojeEmBrasilia(d) : null;
};

// Todos os clientes, com o que a tela precisa e os avisos pela configuração da
// academia. O app guarda a lista no computador, para a recepção continuar
// vendo nome e aviso sem internet.
async function handleAlunos(req, res) {
  const acesso = await abrirPelaChave(req, { soRecepcao: false });
  if (acesso.refusal) return responder(res, acesso.refusal);
  const { tenantId, catraca } = acesso;
  if (!(await dentroDoLimite(res, 'alunos', tenantId))) return undefined;
  const agora = new Date();
  const hoje = hojeEmBrasilia(agora);
  const [leadsSnap, vinculosSnap, titulosSnap, configSnap] = await Promise.all([
    colecaoDaAcademia(tenantId, PATHS.LEADS).where('lifecycleBucket', '==', 'cliente').select(...CAMPOS_DO_ALUNO).get(),
    colecaoDaAcademia(tenantId, PATHS.VINCULOS).select('leadId').get(),
    colecaoDaAcademia(tenantId, PATHS.TITULOS).where('status', '==', 'aberto').where('vencimento', '<', hoje).select('leadId', 'vencimento').get(),
    colecaoDaAcademia(tenantId, PATHS.CONFIG).doc('financeiro').get(),
  ]);
  const idsDoAluno = new Map();
  for (const d of vinculosSnap.docs) {
    const leadId = d.data().leadId;
    if (!leadId) continue;
    if (!idsDoAluno.has(leadId)) idsDoAluno.set(leadId, []);
    idsDoAluno.get(leadId).push(Number(d.id));
  }
  const parcela = new Map();
  for (const d of titulosSnap.docs) {
    const { leadId, vencimento } = d.data();
    if (leadId && (!parcela.has(leadId) || vencimento < parcela.get(leadId))) parcela.set(leadId, vencimento);
  }
  const avisos = avisosDe(catraca);
  const financeiro = configSnap.exists ? configSnap.data() : null;
  const alunos = leadsSnap.docs.map((d) => {
    const lead = { id: d.id, ...d.data() };
    const p = lead.presenca;
    return {
      leadId: d.id,
      nome: texto(lead.name, 100) || 'Sem nome',
      foto: fotoDe(lead),
      plano: texto(lead.currentPlanName, 80) || null,
      situacao: situacaoDoAluno(lead, agora),
      venceEm: diaDe(lead.inUseContractId ? lead.inUseContractEndsAt : lead.currentContractEndsAt),
      professor: texto(lead.professorName, 80) || null,
      ultimaPresenca: p?.ultimoDia ? { dia: p.ultimoDia, hora: p.ultimaHora ?? null } : null,
      idsCliente: idsDoAluno.get(d.id) || [],
      avisos: avisosDoAluno({ lead, parcelaMaisAntiga: parcela.get(d.id) ?? null, avisos, financeiro, hoje, agora }),
    };
  }).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  return res.status(200).json({ ok: true, geradoEm: agora.toISOString(), hoje, avisos, alunos });
}

// Quem passou na catraca hoje, do mais recente ao mais antigo. Leve, para o
// computador dos professores perguntar a cada minuto. A hora é a primeira
// entrada do dia (o resumo da presença guarda a menor).
async function handleChegadas(req, res) {
  const acesso = await abrirPelaChave(req, { soRecepcao: false });
  if (acesso.refusal) return responder(res, acesso.refusal);
  const { tenantId } = acesso;
  if (!(await dentroDoLimite(res, 'chegadas', tenantId))) return undefined;
  const hoje = hojeEmBrasilia();
  const snap = await colecaoDaAcademia(tenantId, PATHS.LEADS).where('presenca.ultimoDia', '==', hoje).select('name', 'photoUrl', 'presenca').get();
  const chegadas = snap.docs.map((d) => {
    const lead = d.data();
    return { leadId: d.id, nome: texto(lead.name, 100) || 'Sem nome', foto: fotoDe(lead), hora: lead.presenca?.ultimaHora ?? null };
  }).sort((a, b) => (b.hora || '').localeCompare(a.hora || '') || a.nome.localeCompare(b.nome, 'pt-BR'));
  return res.status(200).json({ ok: true, hoje, chegadas });
}

// ---- Liberação à mão -------------------------------------------------------

// A linha do Registro geral da ficha. Quem liberou não tem login no Gestão (o
// app entra com o do gestor), então vai o nome escolhido na tela, sem porAuthUid,
// com a origem 'catraca'.
function linhaDoRegistro({ tenantId, lead, lib, aparelho }) {
  const linha = montarRegistro({
    tipo: 'catraca_liberada',
    leadId: lead.id,
    leadNome: lead.name ?? null,
    appUser: { id: null, name: lib.porNome, authUid: 'catraca' },
    linhas: [
      { rotulo: 'Hora', valor: horaDeBrasilia(lib.em) },
      { rotulo: 'Computador', valor: aparelho?.nome ?? null },
      { rotulo: 'Observação', valor: lib.obs || null },
    ],
    motivo: lib.motivo,
  });
  return linha && { ...linha, tenantId, porAuthUid: null, origem: 'catraca', em: lib.em };
}

// As liberações à mão que a recepção fez, guardadas no computador até a internet
// voltar. Cada uma tem id próprio: reenviar não grava de novo. A do aluno também
// vale como presença do dia e vai ao Registro geral da ficha.
async function handleLiberacoes(req, res) {
  const acesso = await abrirPelaChave(req);
  if (acesso.refusal) return responder(res, acesso.refusal);
  const { tenantId, aparelho } = acesso;
  if (!(await dentroDoLimite(res, 'liberacoes', tenantId))) return undefined;
  const lidas = lerLiberacoes(req.body?.liberacoes, { maximo: MAXIMOS.liberacoes, lerData: dataIso });
  if (!lidas) return responder(res, invalidData('liberacoes', MSG.liberacoes));

  const resultado = { gravadas: 0, jaExistiam: 0, semAluno: 0 };
  const presencas = [];
  for (const lib of lidas) {
    const ref = colecaoDaAcademia(tenantId, PATHS.LIBERACOES).doc(lib.id);
    const r = await adminDb.runTransaction(async (tx) => {
      const ja = await tx.get(ref);
      if (ja.exists) return 'ja';
      let lead = null;
      if (lib.leadId) {
        const s = await tx.get(colecaoDaAcademia(tenantId, PATHS.LEADS).doc(lib.leadId));
        lead = s.exists ? { id: s.id, ...s.data() } : null;
      }
      tx.set(ref, {
        tenantId,
        leadId: lead ? lead.id : null,
        nome: lead ? texto(lead.name, 100) || null : lib.nome,
        motivo: lib.motivo,
        obs: lib.obs || null,
        porNome: lib.porNome,
        aparelhoId: aparelho?.id ?? null,
        aparelhoNome: aparelho?.nome ?? null,
        abriu: lib.abriu,
        em: lib.em,
        recebidaEm: SERVER_TS(),
      });
      const linha = lead ? linhaDoRegistro({ tenantId, lead, lib, aparelho }) : null;
      if (linha) tx.set(colecaoDaAcademia(tenantId, PATHS.REGISTRO).doc(), linha);
      if (lib.leadId && !lead) return 'semAluno';
      return lead ? { leadId: lead.id } : 'gravada';
    });
    if (r === 'ja') resultado.jaExistiam += 1;
    else {
      resultado.gravadas += 1;
      if (r === 'semAluno') resultado.semAluno += 1;
      if (r?.leadId) presencas.push({ leadId: r.leadId, dia: hojeEmBrasilia(lib.em), hora: horaDeBrasilia(lib.em) });
    }
  }
  // A presença do dia, pela mesma gravação das passagens da catraca (não
  // duplica: o dia já gravado só fica com a hora mais cedo).
  const hoje = hojeEmBrasilia();
  for (const p of presencas) {
    await gravarPassagensDoAluno({ tenantId, leadId: p.leadId, passagens: [{ dia: p.dia, hora: p.hora }], hoje });
  }
  return res.status(200).json({ ok: true, ...resultado });
}

// ---- Ficha de treino -------------------------------------------------------

const COACH_TEMPO_MS = 15_000;
const LEAD_ID_RE = /^[A-Za-z0-9_-]{1,128}$/;

// O Coach responde servidor a servidor, pela mesma ponte do "aluno-mudou"
// (segredo COACH_PONTE_SEGREDO). Sem o Coach ligado, 409; fora do ar, null.
function coachDaAcademia(tenant) {
  const coach = tenant?.integrations?.coach;
  const url = process.env.COACH_PONTE_URL;
  const segredo = process.env.COACH_PONTE_SEGREDO;
  if (!url || !segredo || !coach?.keyHash || coach.revokedAt || coach.estado !== 'ligado') return null;
  return { url, segredo };
}

async function pedirAoCoach({ url, segredo }, pedido) {
  try {
    const r = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-ponte-segredo': segredo },
      body: JSON.stringify(pedido),
      signal: AbortSignal.timeout(COACH_TEMPO_MS),
    });
    const corpo = r.ok ? await r.json().catch(() => null) : null;
    return corpo?.ok === true ? corpo : null;
  } catch {
    return null;
  }
}

// O treino do aluno vem do STRONIX Coach. Só passa o id do aluno.
async function handleFicha(req, res) {
  const acesso = await abrirPelaChave(req, { soRecepcao: false });
  if (acesso.refusal) return responder(res, acesso.refusal);
  const { tenantId, tenant } = acesso;
  if (!(await dentroDoLimite(res, 'ficha', tenantId))) return undefined;
  const leadId = req.body?.leadId;
  if (typeof leadId !== 'string' || !LEAD_ID_RE.test(leadId)) return responder(res, invalidData('leadId', MSG.ficha));
  const coach = coachDaAcademia(tenant);
  if (!coach) return responder(res, refusal(409, 'coach_desligado', MSG.fichaSemCoach));
  const corpo = await pedirAoCoach(coach, { acao: 'ficha-do-aluno', tenant: tenantId, leadId });
  if (!corpo) return responder(res, refusal(502, 'coach_fora', MSG.fichaFalhou));
  return res.status(200).json({ ok: true, ficha: corpo.ficha ?? null });
}

// Treino impresso conta como feito no Coach (decisão 070 do Coach, Johnny,
// 14/12/2026). O computador guarda cada impressão com id próprio e manda em
// lotes; aqui só passam as chaves conhecidas, e o Coach confere cada item e
// responde um a um.
export const IMPRESSOS_MAX = 100;
const CHAVES_DO_IMPRESSO = ['id', 'leadId', 'programaId', 'semana', 'dia', 'em'];

async function handleTreinosImpressos(req, res) {
  const acesso = await abrirPelaChave(req, { soRecepcao: false });
  if (acesso.refusal) return responder(res, acesso.refusal);
  const { tenantId, tenant } = acesso;
  if (!(await dentroDoLimite(res, 'impressos', tenantId))) return undefined;
  const itens = req.body?.itens;
  if (!Array.isArray(itens) || !itens.length || itens.length > IMPRESSOS_MAX || !itens.every((i) => i && typeof i === 'object' && !Array.isArray(i))) {
    return responder(res, invalidData('itens', MSG.impressos));
  }
  const coach = coachDaAcademia(tenant);
  if (!coach) return responder(res, refusal(409, 'coach_desligado', MSG.fichaSemCoach));
  const limpos = itens.map((i) => Object.fromEntries(CHAVES_DO_IMPRESSO.map((k) => [k, i[k] ?? null])));
  const corpo = await pedirAoCoach(coach, { acao: 'treinos-impressos', tenant: tenantId, itens: limpos });
  if (!corpo || !Array.isArray(corpo.resultados)) return responder(res, refusal(502, 'coach_fora', MSG.impressosFalhou));
  const resultados = corpo.resultados
    .filter((r) => typeof r?.id === 'string' && typeof r?.resultado === 'string')
    .map((r) => ({ id: r.id.slice(0, 40), resultado: r.resultado.slice(0, 40) }));
  return res.status(200).json({ ok: true, resultados });
}

const ACOES = {
  'catraca-aparelho-ligar': ligarAparelho,
  'catraca-aparelhos': listarAparelhos,
  'catraca-aparelho-desligar': desligarAparelho,
  'catraca-alunos': handleAlunos,
  'catraca-chegadas': handleChegadas,
  'catraca-liberacoes': handleLiberacoes,
  'catraca-ficha': handleFicha,
  'catraca-treinos-impressos': handleTreinosImpressos,
};

export const ACOES_DO_APP = Object.freeze(Object.keys(ACOES));

export async function handleCatracaApp(req, res, acao) {
  try {
    return await ACOES[acao](req, res);
  } catch (e) {
    throw scrubbedError(acao, e);
  }
}

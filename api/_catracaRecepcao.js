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
//                        as duas mandam só o que mudou a quem diz desde quando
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
import {
  FOLGA_DAS_CHEGADAS_MS, FOLGA_DOS_ALUNOS_MS, MUDANCAS_MAX, emLotes, lerDesde, lerRever, mudaHojeEm, versaoDaLista,
} from './_catracaMudancas.js';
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

const idsPorAluno = (vinculos) => {
  const mapa = new Map();
  for (const d of vinculos) {
    const leadId = d.data().leadId;
    if (!leadId) continue;
    if (!mapa.has(leadId)) mapa.set(leadId, []);
    mapa.get(leadId).push(Number(d.id));
  }
  return mapa;
};

// A parcela vencida mais antiga de cada aluno.
const parcelaPorAluno = (titulos, hoje) => {
  const mapa = new Map();
  for (const d of titulos) {
    const { leadId, vencimento } = d.data();
    if (leadId && vencimento < hoje && (!mapa.has(leadId) || vencimento < mapa.get(leadId))) mapa.set(leadId, vencimento);
  }
  return mapa;
};

const presencaDe = (lead) => (lead.presenca?.ultimoDia ? { dia: lead.presenca.ultimoDia, hora: lead.presenca.ultimaHora ?? null } : null);

// O aluno como o programa guarda. `mudaEm` só vai em quem muda de situação ainda hoje.
function alunoParaATela(lead, { ids, parcelas, avisos, financeiro, hoje, agora }) {
  const mudaEm = mudaHojeEm(lead, agora);
  return {
    leadId: lead.id,
    nome: texto(lead.name, 100) || 'Sem nome',
    foto: fotoDe(lead),
    plano: texto(lead.currentPlanName, 80) || null,
    situacao: situacaoDoAluno(lead, agora),
    venceEm: diaDe(lead.inUseContractId ? lead.inUseContractEndsAt : lead.currentContractEndsAt),
    professor: texto(lead.professorName, 80) || null,
    ultimaPresenca: presencaDe(lead),
    idsCliente: ids.get(lead.id) || [],
    avisos: avisosDoAluno({ lead, parcelaMaisAntiga: parcelas.get(lead.id) ?? null, avisos, financeiro, hoje, agora }),
    ...(mudaEm ? { mudaEm } : {}),
  };
}

// Só o que mudou desde a última resposta: quem teve contrato, parcela ou
// bloqueio mexido (o Registro geral grava cada mudança), quem teve o vínculo com
// a catraca trocado, quem o programa pediu para rever e a presença de quem
// entrou. Devolve null quando mudou gente demais e a lista toda sai mais barata.
// Nome, foto, professor e cadastro excluído não deixam registro: esses chegam na
// lista completa, uma vez por dia ou pelo botão Sincronizar.
async function mudancasDosAlunos({ tenantId, desde, rever, contexto }) {
  const aPartirDe = new Date(desde.getTime() - FOLGA_DOS_ALUNOS_MS);
  const leads = colecaoDaAcademia(tenantId, PATHS.LEADS);
  const [registroSnap, vinculosSnap, presencasSnap] = await Promise.all([
    colecaoDaAcademia(tenantId, PATHS.REGISTRO).where('em', '>', aPartirDe).select('leadId').limit(MUDANCAS_MAX * 2 + 1).get(),
    colecaoDaAcademia(tenantId, PATHS.VINCULOS).where('atualizadoEm', '>', aPartirDe).select('leadId').limit(MUDANCAS_MAX + 1).get(),
    leads.where('presenca.em', '>', aPartirDe.toISOString()).select('presenca').get(),
  ]);
  if (registroSnap.docs.length > MUDANCAS_MAX * 2 || vinculosSnap.docs.length > MUDANCAS_MAX) return null;
  const mudados = [...new Set([...rever, ...registroSnap.docs.map((d) => d.data().leadId), ...vinculosSnap.docs.map((d) => d.data().leadId)].filter(Boolean))];
  if (mudados.length > MUDANCAS_MAX) return null;

  const [snaps, vinculos, titulos] = await Promise.all([
    mudados.length ? adminDb.getAll(...mudados.map((id) => leads.doc(id))) : [],
    Promise.all(emLotes(mudados, 30).map((lote) => colecaoDaAcademia(tenantId, PATHS.VINCULOS).where('leadId', 'in', lote).select('leadId').get())),
    Promise.all(emLotes(mudados, 30).map((lote) => colecaoDaAcademia(tenantId, PATHS.TITULOS)
      .where('leadId', 'in', lote).where('status', '==', 'aberto').select('leadId', 'vencimento').get())),
  ]);
  const ids = idsPorAluno(vinculos.flatMap((s) => s.docs));
  const parcelas = parcelaPorAluno(titulos.flatMap((s) => s.docs), contexto.hoje);
  const clientes = snaps.filter((s) => s.exists && s.data().lifecycleBucket === 'cliente');
  const ficam = new Set(clientes.map((s) => s.id));
  return {
    alunos: clientes.map((s) => alunoParaATela({ id: s.id, ...s.data() }, { ...contexto, ids, parcelas })),
    removidos: mudados.filter((id) => !ficam.has(id)),
    vinculosMudados: vinculosSnap.docs.map((d) => Number(d.id)),
    presencas: presencasSnap.docs.filter((d) => !ficam.has(d.id) && presencaDe(d.data())).map((d) => ({ leadId: d.id, ...presencaDe(d.data()) })),
  };
}

// Os clientes, com o que a tela precisa e os avisos pela configuração da
// academia. O app guarda a lista no computador, para a recepção continuar vendo
// nome e aviso sem internet. Com `desde` e a mesma `versao`, vai só o que mudou
// (`parcial: true`, _catracaMudancas.js); sem eles, todos.
async function handleAlunos(req, res) {
  const acesso = await abrirPelaChave(req, { soRecepcao: false });
  if (acesso.refusal) return responder(res, acesso.refusal);
  const { tenantId, catraca } = acesso;
  if (!(await dentroDoLimite(res, 'alunos', tenantId))) return undefined;
  const agora = new Date();
  const hoje = hojeEmBrasilia(agora);
  const avisos = avisosDe(catraca);
  const configSnap = await colecaoDaAcademia(tenantId, PATHS.CONFIG).doc('financeiro').get();
  const financeiro = configSnap.exists ? configSnap.data() : null;
  const versao = versaoDaLista({ avisos, financeiro });
  const contexto = { avisos, financeiro, hoje, agora };
  const cabecalho = { ok: true, geradoEm: agora.toISOString(), hoje, versao, avisos };

  const desde = lerDesde(req.body, agora);
  if (desde && req.body?.versao === versao) {
    const mudancas = await mudancasDosAlunos({ tenantId, desde, rever: lerRever(req.body), contexto });
    if (mudancas) return res.status(200).json({ ...cabecalho, parcial: true, ...mudancas });
  }

  const [leadsSnap, vinculosSnap, titulosSnap] = await Promise.all([
    colecaoDaAcademia(tenantId, PATHS.LEADS).where('lifecycleBucket', '==', 'cliente').select(...CAMPOS_DO_ALUNO).get(),
    colecaoDaAcademia(tenantId, PATHS.VINCULOS).select('leadId').get(),
    colecaoDaAcademia(tenantId, PATHS.TITULOS).where('status', '==', 'aberto').where('vencimento', '<', hoje).select('leadId', 'vencimento').get(),
  ]);
  const ids = idsPorAluno(vinculosSnap.docs);
  const parcelas = parcelaPorAluno(titulosSnap.docs, hoje);
  const alunos = leadsSnap.docs
    .map((d) => alunoParaATela({ id: d.id, ...d.data() }, { ...contexto, ids, parcelas }))
    .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  return res.status(200).json({ ...cabecalho, alunos });
}

// Quem passou na catraca hoje, do mais recente ao mais antigo. A hora é a
// primeira entrada do dia (o resumo da presença guarda a menor). O computador dos
// professores pergunta a cada 20 segundos, com o `desde` da última resposta: aí
// vai só quem entrou depois dela (`parcial: true`).
async function handleChegadas(req, res) {
  const acesso = await abrirPelaChave(req, { soRecepcao: false });
  if (acesso.refusal) return responder(res, acesso.refusal);
  const { tenantId } = acesso;
  if (!(await dentroDoLimite(res, 'chegadas', tenantId))) return undefined;
  const agora = new Date();
  const hoje = hojeEmBrasilia(agora);
  const desde = lerDesde(req.body, agora);
  const leads = colecaoDaAcademia(tenantId, PATHS.LEADS);
  const consulta = desde
    ? leads.where('presenca.em', '>', new Date(desde.getTime() - FOLGA_DAS_CHEGADAS_MS).toISOString())
    : leads.where('presenca.ultimoDia', '==', hoje);
  const snap = await consulta.select('name', 'photoUrl', 'presenca').get();
  // A passagem de outro dia que subiu agora (o computador ficou sem internet) não é chegada de hoje.
  const chegadas = snap.docs.filter((d) => d.data().presenca?.ultimoDia === hoje).map((d) => {
    const lead = d.data();
    return { leadId: d.id, nome: texto(lead.name, 100) || 'Sem nome', foto: fotoDe(lead), hora: lead.presenca.ultimaHora ?? null };
  }).sort((a, b) => (b.hora || '').localeCompare(a.hora || '') || a.nome.localeCompare(b.nome, 'pt-BR'));
  return res.status(200).json({ ok: true, hoje, geradoEm: agora.toISOString(), ...(desde ? { parcial: true } : {}), chegadas });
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

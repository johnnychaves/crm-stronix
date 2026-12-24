// O Feed da academia no app do aluno do STRONIX Coach (parte 2 do Feed). A
// Gestão é a dona (caminho A, proposta https://claude.ai/artifact/1JJELamSB89rzJFYH3622T):
// postagens, curtidas e comentários moram aqui, e o app lê e grava por estas
// ações, todas do Coach, pela chave sck_, no POST do api/zap.js:
// - coach-feed: as postagens que o aluno vê (a fixada primeiro), com curtidas,
//   comentários, se ele já curtiu e se já viu. Página por `antesDe`.
// - coach-feed-vistas: marca postagens como vistas (o ponto vermelho do app e o
//   "Vista por N alunos" da Gestão).
// - coach-feed-curtir: curte ou descurte.
// - coach-feed-comentarios: os comentários de uma postagem.
// - coach-feed-comentar, coach-feed-apagar-comentario e coach-feed-denunciar.
// - coach-feed-avisos (parte 4, sem aluno): o Coach pergunta de 5 em 5 minutos
//   quais postagens com "Avisar no celular" acabaram de sair e para quais
//   alunos; cada postagem sai daqui uma vez só (avisadaEm).
// O Coach confere quem é o aluno (login, stronilead_id e liberação) antes de
// chamar; aqui chega o `leadId`. Quem vê: aluno com contrato valendo e, se a
// postagem escolheu modalidades, com uma delas (src/lib/feed/publico.js). Nada
// de outro aluno sai daqui além do nome curto ("Ana S.").
import { checkRateLimit } from './_rateLimit.js';
import { invalidData, refusal, scrubbedError } from './_zapLead.js';
import { responder } from './_catracaBase.js';
import { alunosComContrato } from '../src/lib/feed/publico.js';
import { COMENTARIO_MAX, instanteDe } from '../src/lib/feed/postagens.js';
import {
  AVISO_JANELA_MS, alunoVePostagem, comentarioParaOApp, comentarioVisivel, contarComentarios, nomeDoAluno, ordenarParaOApp,
  pedeWhatsapp, postagemParaAvisar, postagemParaOApp, quemRecebeOAviso, textoDoAviso, textoDoComentario,
} from './_coachFeedRegras.js';
import {
  apagarComentario, criarComentarioDoAluno, gravarCurtida, gravarDenuncia, gravarVistas, lerAlunoComContratos,
  lerComentario, lerComentariosDaPostagem, lerComentariosDe, lerFixadas, lerMarcasDoAluno, lerPostagem,
  lerContratosEPlanos, lerPostagens, lerPostagensAntes, lerPostagensEntre, lerWhatsappDosPedidosGravado,
  marcarAvisada,
} from './_coachFeedDados.js';

const HORA = 60 * 60 * 1000;
// Por aluno: abrir o Feed e rolar cabe folgado; curtir e comentar, menos. Por
// academia, um teto para a chave vazada não varrer o Feed.
export const FEED_LIMITES = Object.freeze({
  aluno: { limit: 300, windowMs: HORA },
  gravar: { limit: 120, windowMs: HORA },
  comentar: { limit: 20, windowMs: HORA },
  academia: { limit: 12000, windowMs: HORA },
  // o Coach pergunta 12 vezes por hora; o resto é folga para tentar de novo
  avisos: { limit: 30, windowMs: HORA },
});
// Quantas postagens um pedido de avisos devolve (as outras vão no seguinte).
export const FEED_AVISOS_MAX = 5;
export const FEED_PAGINA = 20;
export const FEED_PAGINA_MAX = 30;
// Quantas postagens se leem por vez atrás das que o aluno vê, e até quantas
// vezes por pedido (as de outra modalidade ficam de fora).
export const FEED_LOTE = 50;
export const FEED_VOLTAS = 3;
// Os comentários de uma postagem que vão ao app: os mais novos.
export const COMENTARIOS_NO_APP = 200;

const LEAD_RE = /^[A-Za-z0-9_-]{1,128}$/;
const ID_RE = /^[A-Za-z0-9_-]{1,64}$/;
const ACOES = new Set([
  'coach-feed', 'coach-feed-vistas', 'coach-feed-curtir', 'coach-feed-comentarios', 'coach-feed-comentar',
  'coach-feed-apagar-comentario', 'coach-feed-denunciar', 'coach-feed-avisos',
]);
const GRAVAM = new Set(['coach-feed-vistas', 'coach-feed-curtir', 'coach-feed-comentar', 'coach-feed-apagar-comentario', 'coach-feed-denunciar']);

export const FEED_MENSAGENS = Object.freeze({
  limite: 'Muitos pedidos. Tente de novo mais tarde.',
  aluno: 'Aluno não encontrado.',
  leadId: 'Aluno inválido.',
  postId: 'Postagem inválida.',
  comentarioId: 'Comentário inválido.',
  ids: 'Mande de 1 a 30 postagens.',
  antesDe: 'Página inválida.',
  limiteDaPagina: 'Peça de 1 a 30 postagens.',
  curtir: 'Diga se é para curtir ou descurtir.',
  texto: `Escreva o comentário, com até ${COMENTARIO_MAX} letras.`,
  postagem: 'Esta postagem não está mais no Feed.',
  fechados: 'Os comentários desta postagem estão fechados.',
  comentario: 'Este comentário não está mais no Feed.',
  proprio: 'Você não pode denunciar o seu próprio comentário.',
});

export async function handleFeed(req, res, abrirPeloCoach) {
  const acao = req.body?.action;
  if (!ACOES.has(acao)) return res.status(400).json({ error: 'Ação inválida' });
  try {
    const acesso = await abrirPeloCoach(req);
    if (acesso.refusal) return responder(res, acesso.refusal);
    const { tenantId, tenant } = acesso;
    if (acao === 'coach-feed-avisos') return await avisos({ res, tenantId, academia: tenant?.displayName || null });
    const leadId = req.body?.leadId;
    if (typeof leadId !== 'string' || !LEAD_RE.test(leadId)) return responder(res, invalidData('leadId', FEED_MENSAGENS.leadId));

    const limites = await Promise.all([
      checkRateLimit(`coach-feed:${tenantId}`, FEED_LIMITES.academia),
      checkRateLimit(`coach-feed:${tenantId}:${leadId}`, FEED_LIMITES.aluno),
      GRAVAM.has(acao) ? checkRateLimit(`coach-feed-gravar:${tenantId}:${leadId}`, FEED_LIMITES.gravar) : { ok: true },
    ]);
    if (limites.some((l) => !l.ok)) return responder(res, refusal(429, 'limite', FEED_MENSAGENS.limite));

    const { aluno, contratos, planos } = await lerAlunoComContratos(tenantId, leadId);
    if (!aluno) return responder(res, refusal(404, 'aluno_nao_encontrado', FEED_MENSAGENS.aluno));
    const agora = new Date();
    // O cliente de teste também vê o Feed: aqui é o app dele, não um painel.
    const modalidades = alunosComContrato({ contratos, planos, agora, comTeste: true }).get(leadId) ?? null;
    const c = { req, res, tenantId, leadId, aluno, modalidades, agora, academia: tenant?.displayName || null };

    if (acao === 'coach-feed') return await verFeed(c);
    if (acao === 'coach-feed-vistas') return await marcarVistas(c);
    if (acao === 'coach-feed-curtir') return await curtir(c);
    if (acao === 'coach-feed-comentarios') return await verComentarios(c);
    if (acao === 'coach-feed-comentar') return await comentar(c);
    if (acao === 'coach-feed-apagar-comentario') return await apagar(c);
    return await denunciar(c);
  } catch (e) {
    throw scrubbedError(acao, e);
  }
}

function lerLimite(v) {
  if (v == null) return FEED_PAGINA;
  return Number.isInteger(v) && v >= 1 && v <= FEED_PAGINA_MAX ? v : null;
}

function lerAntesDe(v) {
  if (v == null || v === '') return { ok: true, data: null };
  if (typeof v !== 'string' || v.length > 40) return { ok: false };
  const d = new Date(v);
  return Number.isFinite(d.getTime()) ? { ok: true, data: d } : { ok: false };
}

const iso = (v) => {
  const t = instanteDe(v);
  return t == null ? null : new Date(t).toISOString();
};

async function verFeed({ req, res, tenantId, leadId, modalidades, agora, academia }) {
  const limite = lerLimite(req.body?.limite);
  if (limite == null) return responder(res, invalidData('limite', FEED_MENSAGENS.limiteDaPagina));
  const antes = lerAntesDe(req.body?.antesDe);
  if (!antes.ok) return responder(res, invalidData('antesDe', FEED_MENSAGENS.antesDe));
  const primeira = !antes.data;
  const base = { geradoEm: agora.toISOString(), academia };
  // Ex-aluno não vê o Feed: ele é dos alunos com contrato valendo.
  if (!modalidades) return res.status(200).json({ ...base, semContrato: true, postagens: [], proximo: null, naoVistas: 0 });

  const ve = (p) => alunoVePostagem(p, modalidades, agora);
  // A fixada vai só na primeira página, no alto, e não se repete nas outras.
  const fixadas = primeira ? (await lerFixadas(tenantId)).filter(ve) : [];
  const colhidas = [];
  let cursor = antes.data;
  let acabou = false;
  for (let volta = 0; volta < FEED_VOLTAS && colhidas.length < limite && !acabou; volta += 1) {
    const lote = await lerPostagensAntes(tenantId, { ate: agora, antesDe: cursor, limite: FEED_LOTE });
    if (lote.length < FEED_LOTE) acabou = true;
    for (const p of lote) {
      cursor = p.publicarEm;
      if (p.fixada === true || !ve(p)) continue;
      colhidas.push(p);
      if (colhidas.length >= limite) break;
    }
    if (!lote.length) acabou = true;
  }
  const encheu = colhidas.length >= limite;
  const proximo = encheu ? iso(colhidas.at(-1).publicarEm) : acabou ? null : iso(cursor);

  const pagina = ordenarParaOApp(fixadas).concat(colhidas);
  const ids = pagina.map((p) => p.id);
  const [marcas, comentarios, whatsapp] = await Promise.all([
    lerMarcasDoAluno(tenantId, ids, leadId),
    lerComentariosDe(tenantId, ids),
    pedeWhatsapp(pagina) ? lerWhatsappDosPedidosGravado(tenantId) : null,
  ]);
  const contagem = contarComentarios(comentarios, leadId);
  const postagens = pagina.map((p) => postagemParaOApp(p, {
    euCurti: marcas.curtidas.has(p.id), vista: marcas.vistas.has(p.id), comentariosTotal: contagem.get(p.id) ?? 0, academia, whatsapp,
  }));
  return res.status(200).json({ ...base, postagens, proximo, naoVistas: postagens.filter((p) => !p.vista).length });
}

// A postagem que o aluno pediu, ou a recusa (sumiu, agendada ou fora do público).
async function postagemDoAluno({ req, tenantId, modalidades, agora }) {
  const postId = req.body?.postId;
  if (typeof postId !== 'string' || !ID_RE.test(postId)) return { recusa: invalidData('postId', FEED_MENSAGENS.postId) };
  const p = await lerPostagem(tenantId, postId);
  if (!p || !alunoVePostagem(p, modalidades, agora)) return { recusa: refusal(404, 'postagem_nao_encontrada', FEED_MENSAGENS.postagem) };
  return { p };
}

async function marcarVistas({ req, res, tenantId, leadId, modalidades, agora }) {
  const ids = req.body?.ids;
  if (!Array.isArray(ids) || !ids.length || ids.length > FEED_PAGINA_MAX + 1 || !ids.every((id) => typeof id === 'string' && ID_RE.test(id))) {
    return responder(res, invalidData('ids', FEED_MENSAGENS.ids));
  }
  const unicos = [...new Set(ids)];
  const vistas = (await lerPostagens(tenantId, unicos)).filter((p) => alunoVePostagem(p, modalidades, agora)).map((p) => p.id);
  const novas = await gravarVistas(tenantId, { postIds: vistas, leadId });
  return res.status(200).json({ ok: true, novas });
}

async function curtir(c) {
  const { req, res, tenantId, leadId } = c;
  if (typeof req.body?.curtir !== 'boolean') return responder(res, invalidData('curtir', FEED_MENSAGENS.curtir));
  const { p, recusa } = await postagemDoAluno(c);
  if (recusa) return responder(res, recusa);
  const r = await gravarCurtida(tenantId, { postId: p.id, leadId, curtir: req.body.curtir });
  if (!r) return responder(res, refusal(404, 'postagem_nao_encontrada', FEED_MENSAGENS.postagem));
  return res.status(200).json({ ok: true, ...r });
}

async function verComentarios(c) {
  const { res, tenantId, leadId, academia } = c;
  const { p, recusa } = await postagemDoAluno(c);
  if (recusa) return responder(res, recusa);
  if (p.comentarios === false) return res.status(200).json({ comentariosAbertos: false, comentarios: [] });
  const t = (x) => instanteDe(x.criadoEm) ?? 0;
  const lista = (await lerComentariosDaPostagem(tenantId, p.id))
    .filter((x) => comentarioVisivel(x, leadId))
    .sort((a, b) => t(a) - t(b))
    .slice(-COMENTARIOS_NO_APP)
    .map((x) => comentarioParaOApp(x, { leadId, academia }));
  return res.status(200).json({ comentariosAbertos: true, comentarios: lista });
}

async function comentar(c) {
  const { req, res, tenantId, leadId, aluno, agora, academia } = c;
  const texto = textoDoComentario(req.body?.texto);
  if (!texto) return responder(res, invalidData('texto', FEED_MENSAGENS.texto));
  const { p, recusa } = await postagemDoAluno(c);
  if (recusa) return responder(res, recusa);
  if (p.comentarios === false) return responder(res, refusal(409, 'comentarios_fechados', FEED_MENSAGENS.fechados));
  const vez = await checkRateLimit(`coach-feed-comentar:${tenantId}:${leadId}`, FEED_LIMITES.comentar);
  if (!vez.ok) return responder(res, refusal(429, 'limite', FEED_MENSAGENS.limite));
  const nome = nomeDoAluno(aluno.name);
  const id = await criarComentarioDoAluno(tenantId, { postId: p.id, texto, leadId, nome });
  const comentario = comentarioParaOApp(
    { id, texto, criadoEm: agora, autor: { tipo: 'aluno', leadId, nome }, respondeA: null },
    { leadId, academia },
  );
  return res.status(201).json({ ok: true, comentario });
}

// O comentário pedido, ou a recusa. Comentário oculto de outra pessoa conta como
// sumido, como a postagem fora do público.
async function comentarioDoAluno({ req, tenantId, leadId, modalidades, agora }) {
  const id = req.body?.comentarioId;
  if (typeof id !== 'string' || !ID_RE.test(id)) return { recusa: invalidData('comentarioId', FEED_MENSAGENS.comentarioId) };
  const sumiu = { recusa: refusal(404, 'comentario_nao_encontrado', FEED_MENSAGENS.comentario) };
  const com = await lerComentario(tenantId, id);
  if (!com || !comentarioVisivel(com, leadId)) return sumiu;
  const p = await lerPostagem(tenantId, com.postId);
  if (!p || !alunoVePostagem(p, modalidades, agora) || p.comentarios === false) return sumiu;
  return { com };
}

async function apagar(c) {
  const { res, tenantId, leadId } = c;
  const { com, recusa } = await comentarioDoAluno(c);
  if (recusa) return responder(res, recusa);
  // Só o próprio: o de outra pessoa responde como sumido.
  if (com.autor?.tipo !== 'aluno' || com.autor?.leadId !== leadId) {
    return responder(res, refusal(404, 'comentario_nao_encontrado', FEED_MENSAGENS.comentario));
  }
  await apagarComentario(tenantId, com.id);
  return res.status(200).json({ ok: true });
}

async function denunciar(c) {
  const { res, tenantId, leadId } = c;
  const { com, recusa } = await comentarioDoAluno(c);
  if (recusa) return responder(res, recusa);
  if (com.autor?.tipo === 'aluno' && com.autor?.leadId === leadId) return responder(res, refusal(409, 'proprio', FEED_MENSAGENS.proprio));
  const ok = await gravarDenuncia(tenantId, { comentarioId: com.id, leadId });
  if (!ok) return responder(res, refusal(404, 'comentario_nao_encontrado', FEED_MENSAGENS.comentario));
  return res.status(200).json({ ok: true });
}

// As postagens que acabaram de sair com o aviso ligado, cada uma com os alunos
// que a veem agora. Marca antes de devolver: se o Coach cair no meio, aquela
// postagem não avisa de novo (melhor faltar um aviso que mandar dois).
async function avisos({ res, tenantId, academia }) {
  const vez = await checkRateLimit(`coach-feed-avisos:${tenantId}`, FEED_LIMITES.avisos);
  if (!vez.ok) return responder(res, refusal(429, 'limite', FEED_MENSAGENS.limite));
  const agora = new Date();
  const candidatas = (await lerPostagensEntre(tenantId, { desde: new Date(agora.getTime() - AVISO_JANELA_MS), ate: agora }))
    .filter((p) => postagemParaAvisar(p, agora))
    .sort((a, b) => (instanteDe(a.publicarEm) ?? 0) - (instanteDe(b.publicarEm) ?? 0))
    .slice(0, FEED_AVISOS_MAX);
  if (!candidatas.length) return res.status(200).json({ academia, avisos: [] });

  const { contratos, planos } = await lerContratosEPlanos(tenantId);
  const alunos = alunosComContrato({ contratos, planos, agora, comTeste: true });
  const lista = [];
  for (const c of candidatas) {
    const p = await marcarAvisada(tenantId, c.id, (x) => postagemParaAvisar(x, agora));
    if (!p) continue;
    lista.push({ postId: p.id, texto: textoDoAviso(p), leadIds: quemRecebeOAviso(p, alunos) });
  }
  return res.status(200).json({ academia, avisos: lista });
}

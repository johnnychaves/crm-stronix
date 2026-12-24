// As regras do Feed da academia no app do aluno, puras (sem Firestore): quem vê
// cada postagem e o que vai ao app. O _coachFeed.js (rotas) e o
// _coachFeedDados.js (banco) usam estas contas. Só importa arquivos puros de
// src/lib/feed/.
import { COMENTARIO_MAX, estadoDaPostagem, instanteDe } from '../src/lib/feed/postagens.js';
import { produtoDe, produtoParaOApp } from '../src/lib/feed/produto.js';
import { alunoVe } from '../src/lib/feed/publico.js';
import { capaDoVideo, embedDoVideo, lerVideo, NOME_DA_FONTE } from '../src/lib/feed/video.js';

const iso = (v) => {
  const t = instanteDe(v);
  return t == null ? null : new Date(t).toISOString();
};

// O nome que o aluno vê nos colegas ("Ana S."). Sem nome, "Aluno".
export function nomeDoAluno(nome) {
  const partes = String(nome ?? '').trim().split(/\s+/).filter(Boolean);
  if (!partes.length) return 'Aluno';
  const primeiro = partes[0][0].toUpperCase() + partes[0].slice(1).toLowerCase();
  const ultimo = partes.length > 1 ? partes[partes.length - 1] : null;
  return ultimo ? `${primeiro} ${ultimo[0].toUpperCase()}.` : primeiro;
}

// O aluno vê a postagem: já saiu (não está agendada) e ele está no público.
// `modalidadesDoAluno` é o Set do alunosComContrato, ou null sem contrato valendo.
export function alunoVePostagem(p, modalidadesDoAluno, agora = new Date()) {
  if (!p || !p.publicarEm) return false;
  if (estadoDaPostagem(p, agora) !== 'publicada') return false;
  return alunoVe(p, modalidadesDoAluno);
}

// A mídia como o app desenha: as fotos só com o endereço e o tamanho (nunca o
// caminho do Storage) e o vídeo com o endereço para tocar dentro do app.
export function midiaParaOApp(midia) {
  const tipo = midia?.tipo;
  if (tipo === 'fotos') {
    const fotos = (Array.isArray(midia.fotos) ? midia.fotos : [])
      .filter((f) => typeof f?.url === 'string' && f.url.startsWith('https://'))
      .slice(0, 10)
      .map((f) => ({ url: f.url, largura: Number(f.largura) || null, altura: Number(f.altura) || null }));
    return fotos.length ? { tipo: 'fotos', fotos } : { tipo: 'nenhuma' };
  }
  if (tipo === 'video') {
    const v = midia.video?.url ? lerVideo(midia.video.url) : null;
    if (!v) return { tipo: 'nenhuma' };
    return {
      tipo: 'video',
      video: {
        fonte: v.fonte,
        nomeDaFonte: NOME_DA_FONTE[v.fonte] ?? v.fonte,
        url: v.url,
        embed: embedDoVideo(v),
        capa: capaDoVideo(v),
        vertical: v.vertical === true,
      },
    };
  }
  return { tipo: 'nenhuma' };
}

// Alguma destas postagens é um produto pedido pelo WhatsApp? Só aí se lê o
// número da academia.
export const pedeWhatsapp = (postagens) => postagens.some((p) => produtoDe(p)?.botao === 'whatsapp');

// A postagem como vai ao app. Nada de quem postou nem de quem curtiu. O
// `produto` é null na postagem comum; nele, o `url` já vai pronto para abrir.
export function postagemParaOApp(p, { euCurti = false, vista = false, comentariosTotal = 0, academia = null, whatsapp = null } = {}) {
  return {
    id: p.id,
    texto: typeof p.texto === 'string' ? p.texto : '',
    midia: midiaParaOApp(p.midia),
    produto: produtoParaOApp(p, whatsapp),
    publicadaEm: iso(p.publicarEm),
    fixada: p.fixada === true,
    comentariosAbertos: p.comentarios !== false,
    curtidas: Math.max(0, Number(p.curtidas) || 0),
    comentariosTotal: p.comentarios === false ? 0 : comentariosTotal,
    euCurti,
    vista,
    academia,
  };
}

// O comentário é visível para este aluno? O oculto pela academia some para
// todos, menos para quem escreveu: o aluno não é avisado de que foi ocultado.
export function comentarioVisivel(c, leadId) {
  if (!c) return false;
  if (c.oculto !== true) return true;
  return c.autor?.tipo === 'aluno' && c.autor?.leadId === leadId;
}

// O comentário como vai ao app: o nome curto do colega, nunca o id dele. A
// resposta da academia sai com o nome da academia.
export function comentarioParaOApp(c, { leadId, academia = null } = {}) {
  const meu = c.autor?.tipo === 'aluno' && c.autor?.leadId === leadId;
  const daAcademia = c.autor?.tipo === 'academia';
  return {
    id: c.id,
    texto: typeof c.texto === 'string' ? c.texto : '',
    criadoEm: iso(c.criadoEm),
    autor: daAcademia
      ? { tipo: 'academia', nome: academia || 'Academia' }
      : { tipo: 'aluno', nome: meu ? 'Você' : (c.autor?.nome || 'Aluno') },
    respondeA: c.respondeA ? { nome: typeof c.respondeA.nome === 'string' ? c.respondeA.nome : null } : null,
    meu,
  };
}

// A ordem do Feed no app: a fixada primeiro, depois a mais nova.
export function ordenarParaOApp(lista) {
  const t = (p) => instanteDe(p?.publicarEm) ?? 0;
  return [...lista].sort((a, b) => (b.fixada === true) - (a.fixada === true) || t(b) - t(a));
}

// O texto do comentário do aluno, limpo, ou null quando não serve.
export function textoDoComentario(v) {
  if (typeof v !== 'string') return null;
  const t = v.replace(/\r\n?/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  return t.length > 0 && t.length <= COMENTARIO_MAX ? t : null;
}

// Quantos comentários de cada postagem o aluno vê.
export function contarComentarios(comentarios, leadId) {
  const porPost = new Map();
  for (const c of comentarios || []) {
    if (!comentarioVisivel(c, leadId)) continue;
    porPost.set(c.postId, (porPost.get(c.postId) ?? 0) + 1);
  }
  return porPost;
}

// ---- Aviso no celular (parte 4) ----
// A postagem com "Avisar no celular" ligado avisa uma vez, quando sai. O Coach
// pergunta de 5 em 5 minutos (coach-feed-avisos); a postagem que saiu há mais
// de um dia não avisa mais (ligar o aviso numa postagem velha não manda nada).
export const AVISO_JANELA_MS = 24 * 60 * 60 * 1000;

export function postagemParaAvisar(p, agora = new Date()) {
  if (!p || p.avisar !== true || p.avisadaEm) return false;
  const t = instanteDe(p.publicarEm);
  if (t == null) return false;
  return t <= agora.getTime() && t > agora.getTime() - AVISO_JANELA_MS;
}

// O texto do aviso: o começo da postagem, o nome do produto sem descrição, ou o
// que ela tem quando não tem texto.
export function textoDoAviso(p) {
  const texto = String(p?.texto ?? '').replace(/\s+/g, ' ').trim();
  if (texto) return texto.length > 120 ? `${texto.slice(0, 119).trimEnd()}…` : texto;
  const produto = produtoDe(p);
  if (produto) return produto.nome;
  const m = p?.midia?.tipo;
  if (m === 'fotos') return (p.midia.fotos?.length ?? 0) > 1 ? 'A academia postou fotos novas.' : 'A academia postou uma foto nova.';
  if (m === 'video') return 'A academia postou um vídeo novo.';
  return 'A academia fez uma postagem nova.';
}

// Os alunos que recebem o aviso: os que veem a postagem agora.
export function quemRecebeOAviso(p, alunos) {
  const ids = [];
  for (const [leadId, modalidades] of alunos) if (alunoVe(p, modalidades)) ids.push(leadId);
  return ids.sort();
}

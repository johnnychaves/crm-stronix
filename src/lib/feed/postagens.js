// As regras das postagens do Feed da academia (proposta aprovada pelo Johnny
// em 18/12/2026): o rascunho da gaveta, o que falta para publicar, o que se
// grava e os textos da lista. Puro: só importa ./video.js e ./produto.js, que
// também são puros, porque a api/ (ponte do app do aluno) lê as mesmas regras.
import { produtoDe, problemaDoProduto, produtoParaGravar, produtoVazio, rascunhoDoProduto } from './produto.js';
import { lerVideo, NOME_DA_FONTE } from './video.js';

export const TEXTO_MAX = 2000;
export const FOTOS_MAX = 10;
export const COMENTARIO_MAX = 500;
// Até quanto tempo à frente dá para agendar.
export const AGENDAR_MAX_DIAS = 90;
export const TIPOS_DE_MIDIA = Object.freeze(['nenhuma', 'fotos', 'video']);
// O que a gaveta oferece. O Produto não é outro tipo de mídia: ele se grava com
// as fotos dele em `midia` e o resto no campo `produto`.
export const TIPOS_DA_GAVETA = Object.freeze([...TIPOS_DE_MIDIA, 'produto']);
export const usaFotos = (r) => r?.midia === 'fotos' || r?.midia === 'produto';
// O selo "Novo" do item Feed no menu.
export const FEED_NOVO_ATE = '2027-01-31';

const tempo = (v) => {
  if (v == null) return null;
  if (v instanceof Date) return v.getTime();
  if (typeof v.toMillis === 'function') return v.toMillis();
  if (typeof v.toDate === 'function') return v.toDate().getTime();
  if (typeof v.seconds === 'number') return v.seconds * 1000;
  const n = new Date(v).getTime();
  return Number.isFinite(n) ? n : null;
};
export const instanteDe = tempo;

// O rascunho de uma postagem nova. A foto já gravada é { url, path, largura,
// altura }; a escolhida agora é { arquivo, previa }.
export function rascunhoVazio() {
  return {
    texto: '',
    midia: 'nenhuma',
    fotos: [],
    videoLink: '',
    produto: produtoVazio(),
    modalidades: [],
    comentarios: true,
    fixada: false,
    avisar: false,
    quando: 'agora',
    publicarEm: null,
  };
}

// O rascunho de uma postagem que existe, para editar.
export function rascunhoDaPostagem(p, agora = Date.now()) {
  const tipo = TIPOS_DE_MIDIA.includes(p?.midia?.tipo) ? p.midia.tipo : 'nenhuma';
  const quando = tempo(p?.publicarEm);
  return {
    texto: String(p?.texto ?? ''),
    midia: produtoDe(p) ? 'produto' : tipo,
    fotos: tipo === 'fotos' && Array.isArray(p?.midia?.fotos) ? p.midia.fotos.map((f) => ({ ...f })) : [],
    videoLink: tipo === 'video' ? String(p?.midia?.video?.url ?? '') : '',
    produto: rascunhoDoProduto(p),
    modalidades: Array.isArray(p?.modalidades) ? [...p.modalidades] : [],
    comentarios: p?.comentarios !== false,
    fixada: p?.fixada === true,
    avisar: p?.avisar === true,
    quando: quando && quando > tempo(agora) ? 'agendar' : 'agora',
    publicarEm: quando && quando > tempo(agora) ? new Date(quando) : null,
  };
}

const temTexto = (r) => String(r?.texto ?? '').trim().length > 0;

// O que falta para publicar, ou null. { campo, texto }. `whatsapp` é o número
// que recebe os pedidos (null quando a academia ainda não escolheu); quem não
// passa nada não confere o número.
export function problemaDaPostagem(r, agora = Date.now(), { jaPublicada = false, whatsapp } = {}) {
  const texto = String(r?.texto ?? '');
  if (texto.length > TEXTO_MAX) return { campo: 'texto', texto: `O texto passa de ${TEXTO_MAX.toLocaleString('pt-BR')} letras.` };
  if (!TIPOS_DA_GAVETA.includes(r?.midia)) return { campo: 'midia', texto: 'Escolha fotos, vídeo, só texto ou produto.' };
  if (usaFotos(r)) {
    if (!r.fotos?.length) return { campo: 'fotos', texto: r.midia === 'produto' ? 'Ponha ao menos uma foto do produto.' : 'Ponha ao menos uma foto, ou escolha "Só texto".' };
    if (r.fotos.length > FOTOS_MAX) return { campo: 'fotos', texto: `No máximo ${FOTOS_MAX} fotos.` };
  }
  if (r.midia === 'produto') {
    const p = problemaDoProduto(r.produto);
    if (p) return p;
    if (r.produto.botao === 'whatsapp' && whatsapp === null) return { campo: 'whatsapp', texto: 'Diga qual WhatsApp recebe os pedidos.' };
  }
  if (r.midia === 'video') {
    if (!String(r.videoLink ?? '').trim()) return { campo: 'video', texto: 'Cole o link do vídeo.' };
    if (!lerVideo(r.videoLink)) return { campo: 'video', texto: 'O link precisa ser de um vídeo do YouTube, do Vimeo ou do Instagram.' };
  }
  if (!temTexto(r) && r.midia === 'nenhuma') return { campo: 'texto', texto: 'Escreva um texto ou ponha uma foto ou vídeo.' };
  if (r.quando === 'agendar' && !jaPublicada) {
    const t = tempo(r.publicarEm);
    if (!t) return { campo: 'quando', texto: 'Escolha o dia e a hora.' };
    if (t <= tempo(agora) + 60000) return { campo: 'quando', texto: 'Escolha um horário daqui a pelo menos um minuto.' };
    if (t > tempo(agora) + AGENDAR_MAX_DIAS * 86400000) return { campo: 'quando', texto: `Dá para agendar até ${AGENDAR_MAX_DIAS} dias à frente.` };
  }
  return null;
}

// A mídia como se grava. `fotos` são as já subidas ({ url, path, largura, altura }).
export function midiaParaGravar(r, fotos = []) {
  if (usaFotos(r)) {
    return { tipo: 'fotos', fotos: fotos.map((f) => ({ url: f.url, path: f.path, largura: f.largura ?? null, altura: f.altura ?? null })), video: null };
  }
  if (r.midia === 'video') {
    const v = lerVideo(r.videoLink);
    return { tipo: 'video', fotos: [], video: { fonte: v.fonte, id: v.id, url: v.url, vertical: v.vertical } };
  }
  return { tipo: 'nenhuma', fotos: [], video: null };
}

// Os campos que a gaveta edita (o resto é de quem criou ou do servidor). A
// data de publicar fica de fora: quem chama decide (agora, o dia escolhido ou
// a que já estava).
export function camposParaGravar(r, fotos = []) {
  return {
    texto: String(r.texto ?? '').trim(),
    midia: midiaParaGravar(r, fotos),
    produto: r.midia === 'produto' ? produtoParaGravar(r.produto) : null,
    modalidades: [...new Set((r.modalidades || []).filter((m) => typeof m === 'string' && m))].slice(0, 20),
    comentarios: r.comentarios !== false,
    fixada: r.fixada === true,
    avisar: r.avisar === true,
  };
}

// 'agendada' (publicarEm no futuro) ou 'publicada'. Sem data ainda (gravação
// pendente), publicada.
export function estadoDaPostagem(p, agora = Date.now()) {
  const t = tempo(p?.publicarEm);
  return t && t > tempo(agora) ? 'agendada' : 'publicada';
}

// A fixada primeiro, depois as mais novas. As agendadas vão para o alto, antes
// da fixada, na ordem de quando saem, para a academia ver o que vem.
export function ordenarPostagens(lista, agora = Date.now()) {
  const t = (p) => tempo(p?.publicarEm) ?? tempo(agora);
  const grupo = (p) => (estadoDaPostagem(p, agora) === 'agendada' ? 0 : p?.fixada ? 1 : 2);
  return [...(lista || [])].sort((a, b) => grupo(a) - grupo(b) || (grupo(a) === 0 ? t(a) - t(b) : t(b) - t(a)));
}

// Só as publicadas, como o aluno vê: a fixada primeiro, depois as mais novas.
export function feedDoAluno(lista, agora = Date.now()) {
  return ordenarPostagens((lista || []).filter((p) => estadoDaPostagem(p, agora) === 'publicada'), agora);
}

// "Todos os alunos" ou os nomes das modalidades.
export function alcanceTexto(p, modalities = []) {
  const ids = Array.isArray(p?.modalidades) ? p.modalidades : [];
  if (!ids.length) return 'Todos os alunos';
  const nomes = ids.map((id) => modalities.find((m) => m.id === id)?.name).filter(Boolean);
  return nomes.length ? nomes.join(', ') : 'Modalidade excluída';
}

export function seloDaMidia(p) {
  if (p?.midia?.tipo === 'video' && p.midia.video?.fonte) {
    return p.midia.video.fonte === 'instagram' ? 'Post do Instagram' : `Vídeo do ${NOME_DA_FONTE[p.midia.video.fonte]}`;
  }
  if (p?.midia?.tipo === 'fotos') {
    const n = p.midia.fotos?.length ?? 0;
    return n > 1 ? `${n} fotos` : null;
  }
  return null;
}

const partesSP = (ms) => {
  const f = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  const o = Object.fromEntries(f.formatToParts(new Date(ms)).map((x) => [x.type, x.value]));
  return { dia: `${o.year}-${o.month}-${o.day}`, dd: o.day, mm: o.month, hh: o.hour, mi: o.minute };
};

// "Hoje, 14:20", "Ontem, 18:05", "15/12, 09:00" (horário de Brasília). Para o
// futuro, "Amanhã, 09:00" ou "20/12, 09:00".
export function quandoTexto(v, agora = Date.now()) {
  const t = tempo(v);
  if (!t) return 'Agora';
  const a = partesSP(t);
  const hoje = partesSP(tempo(agora)).dia;
  const ontem = partesSP(tempo(agora) - 86400000).dia;
  const amanha = partesSP(tempo(agora) + 86400000).dia;
  const hora = `${a.hh}:${a.mi}`;
  if (a.dia === hoje) return `Hoje, ${hora}`;
  if (a.dia === ontem) return `Ontem, ${hora}`;
  if (a.dia === amanha) return `Amanhã, ${hora}`;
  return `${a.dd}/${a.mm}, ${hora}`;
}

// "há 12 min", "há 3 h", "ontem", "15/12" para os comentários.
export function haQuantoTempo(v, agora = Date.now()) {
  const t = tempo(v);
  if (!t) return 'agora';
  const min = Math.floor((tempo(agora) - t) / 60000);
  if (min < 1) return 'agora';
  if (min < 60) return `há ${min} min`;
  if (min < 24 * 60) return `há ${Math.floor(min / 60)} h`;
  const a = partesSP(t);
  if (a.dia === partesSP(tempo(agora) - 86400000).dia) return 'ontem';
  return `${a.dd}/${a.mm}`;
}

// O valor do campo datetime-local (horário de Brasília) e a volta. O
// navegador do gestor pode estar em outro fuso: a conta é sempre de Brasília.
export function paraCampoDeData(v) {
  const t = tempo(v);
  if (!t) return '';
  const a = partesSP(t);
  return `${a.dia}T${a.hh}:${a.mi}`;
}
export function doCampoDeData(texto) {
  const m = String(texto ?? '').match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/);
  if (!m) return null;
  // Brasília não tem horário de verão desde 2019: UTC−3 o ano inteiro.
  return new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4] + 3, +m[5]));
}

// "Ana S.": o primeiro nome e a inicial do último, como os colegas da aula.
export function nomeCurto(nome) {
  const p = String(nome ?? '').trim().split(/\s+/).filter(Boolean);
  if (!p.length) return 'Aluno';
  return p.length === 1 ? p[0] : `${p[0]} ${p[p.length - 1][0].toUpperCase()}.`;
}

export const iniciais = (nome) => String(nome ?? '').trim().split(/\s+/).filter(Boolean).map((x) => x[0]).slice(0, 2).join('').toUpperCase() || '?';

// Os comentários que o aluno vê numa postagem: sem os ocultos, do mais velho
// para o mais novo.
export function comentariosVisiveis(lista, postId) {
  return (lista || [])
    .filter((c) => c?.postId === postId && c.oculto !== true)
    .sort((a, b) => (tempo(a.criadoEm) ?? 0) - (tempo(b.criadoEm) ?? 0));
}


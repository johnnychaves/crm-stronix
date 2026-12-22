// O link de vídeo de uma postagem do Feed (proposta aprovada pelo Johnny em
// 18/12/2026): o vídeo nunca sobe para o sistema, vem por link. YouTube e Vimeo
// tocam dentro do app; o Instagram aparece embutido com a moldura dele (desde
// junho de 2026 a Meta não pede chave para isso), e às vezes manda abrir o
// Instagram. Puro e sem import: a api/ (ponte do app) também lê.

export const FONTES_DE_VIDEO = Object.freeze(['youtube', 'vimeo', 'instagram']);
export const NOME_DA_FONTE = Object.freeze({ youtube: 'YouTube', vimeo: 'Vimeo', instagram: 'Instagram' });

const YT_ID = /^[A-Za-z0-9_-]{11}$/;
const IG_CODE = /^[A-Za-z0-9_-]{5,40}$/;

function urlDe(texto) {
  const t = String(texto ?? '').trim();
  if (!t || t.length > 500 || /\s/.test(t)) return null;
  try {
    const u = new URL(/^https?:\/\//i.test(t) ? t : `https://${t}`);
    return u.protocol === 'https:' || u.protocol === 'http:' ? u : null;
  } catch {
    return null;
  }
}

const hostDe = (u) => u.hostname.toLowerCase().replace(/^(www|m|music)\./, '');
const partes = (u) => u.pathname.split('/').filter(Boolean);

function doYoutube(u) {
  const host = hostDe(u);
  let id = null;
  let vertical = false;
  if (host === 'youtu.be') {
    id = partes(u)[0];
  } else if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
    const p = partes(u);
    if (p[0] === 'watch') id = u.searchParams.get('v');
    else if (['shorts', 'embed', 'live', 'v'].includes(p[0])) { id = p[1]; vertical = p[0] === 'shorts'; }
  } else {
    return null;
  }
  if (!YT_ID.test(id || '')) return null;
  return { fonte: 'youtube', id, url: vertical ? `https://www.youtube.com/shorts/${id}` : `https://www.youtube.com/watch?v=${id}`, vertical };
}

function doVimeo(u) {
  const host = hostDe(u);
  const p = partes(u);
  let id = null;
  let hash = null;
  if (host === 'vimeo.com') {
    // vimeo.com/123, vimeo.com/123/abc (não listado), vimeo.com/channels/x/123
    const i = p.findIndex((s) => /^\d{5,12}$/.test(s));
    if (i < 0) return null;
    id = p[i];
    hash = /^[0-9a-f]{6,20}$/i.test(p[i + 1] || '') ? p[i + 1] : null;
  } else if (host === 'player.vimeo.com' && p[0] === 'video' && /^\d{5,12}$/.test(p[1] || '')) {
    id = p[1];
    const h = u.searchParams.get('h');
    hash = /^[0-9a-f]{6,20}$/i.test(h || '') ? h : null;
  } else {
    return null;
  }
  return { fonte: 'vimeo', id, url: hash ? `https://vimeo.com/${id}/${hash}` : `https://vimeo.com/${id}`, vertical: false };
}

function doInstagram(u) {
  if (hostDe(u) !== 'instagram.com') return null;
  const p = partes(u);
  // /p/CODE, /reel/CODE, /reels/CODE, /tv/CODE, também com o perfil antes.
  const i = p.findIndex((s) => ['p', 'reel', 'reels', 'tv'].includes(s));
  if (i < 0 || !IG_CODE.test(p[i + 1] || '')) return null;
  const tipo = p[i] === 'p' ? 'p' : p[i] === 'tv' ? 'tv' : 'reel';
  const id = p[i + 1];
  return { fonte: 'instagram', id, url: `https://www.instagram.com/${tipo}/${id}/`, vertical: tipo === 'reel' };
}

// { fonte, id, url, vertical } do link, ou null quando não é um vídeo que o
// Feed aceita. O `url` é o endereço limpo (sem rastreio), que é o que se grava.
export function lerVideo(texto) {
  const u = urlDe(texto);
  if (!u) return null;
  return doYoutube(u) || doVimeo(u) || doInstagram(u);
}

// O endereço do player embutido no app. Sem o link, null.
export function embedDoVideo(video) {
  const v = video?.url ? lerVideo(video.url) : null;
  if (!v) return null;
  if (v.fonte === 'youtube') return `https://www.youtube-nocookie.com/embed/${v.id}?playsinline=1&rel=0&modestbranding=1`;
  if (v.fonte === 'vimeo') {
    const hash = v.url.split('/')[4];
    return `https://player.vimeo.com/video/${v.id}?playsinline=1${hash ? `&h=${hash}` : ''}`;
  }
  return `${v.url}embed/`;
}

// A capa do vídeo, quando dá para saber sem perguntar a ninguém (só o YouTube).
export function capaDoVideo(video) {
  const v = video?.url ? lerVideo(video.url) : null;
  return v?.fonte === 'youtube' ? `https://i.ytimg.com/vi/${v.id}/hqdefault.jpg` : null;
}

// A frase que a tela mostra depois de colar o link.
export function avisoDoVideo(texto) {
  if (!String(texto ?? '').trim()) return null;
  const v = lerVideo(texto);
  if (!v) return { ok: false, texto: 'Esse link não é de um vídeo do YouTube, do Vimeo ou do Instagram.' };
  if (v.fonte === 'instagram') {
    return { ok: true, texto: 'Post do Instagram encontrado. Aparece com a moldura do Instagram, e a conta precisa ser pública. Às vezes o Instagram pede para abrir lá.' };
  }
  return { ok: true, texto: `Vídeo do ${NOME_DA_FONTE[v.fonte]} encontrado. Ele toca dentro do app.` };
}

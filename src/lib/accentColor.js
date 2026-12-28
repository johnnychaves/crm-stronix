// A cor de destaque de uma academia nas páginas públicas (hoje, o link universal de
// indicação). Puro e sem import: a api/ também lê este arquivo, para validar a cor
// que o super-admin digita e a que sai no referral-info.

// Sem cor preenchida, vale o azul do Stronilead.
export const DEFAULT_ACCENT = '#2B59FF';
// O fundo escuro da página pública (--carvao, em universalReferral.css).
const PAGE_BG = '#0E0E0D';

// '#ea5636', 'EA5636' e ' #EA5636 ' viram '#EA5636'. O que não é cor de seis dígitos vira null.
export function normalizeAccent(value) {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(value ?? '').trim());
  return m ? `#${m[1].toUpperCase()}` : null;
}

const channel = (hex, i) => parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16);
const linear = (v) => {
  const s = v / 255;
  return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
};
const luminance = (hex) => 0.2126 * linear(channel(hex, 0)) + 0.7152 * linear(channel(hex, 1)) + 0.0722 * linear(channel(hex, 2));

export function contrastRatio(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

// O texto do botão: branco, a não ser que a cor seja clara demais. O texto do botão é
// grande e em negrito, então para ele bastam 3:1 (WCAG 1.4.3).
export const readableOn = (hex) => (contrastRatio(hex, '#FFFFFF') >= 3 ? '#FFFFFF' : PAGE_BG);

// A cor usada como traço ou texto sobre o fundo escuro (barra de progresso, anel de foco,
// ícones): clareia até chegar a 4,5:1. Uma cor escura demais para o fundo da página
// sumiria nesses usos, e o botão, que usa a cor pura, não depende disso.
export function accentOnDark(hex, bg = PAGE_BG, min = 4.5) {
  let c = hex;
  for (let i = 0; i < 12 && contrastRatio(c, bg) < min; i += 1) {
    c = `#${[0, 1, 2].map((k) => Math.round(channel(c, k) + (255 - channel(c, k)) * 0.15).toString(16).padStart(2, '0')).join('').toUpperCase()}`;
  }
  return c;
}

// As variáveis que a página pública recebe no elemento raiz.
export function accentVars(value) {
  const accent = normalizeAccent(value) || DEFAULT_ACCENT;
  return { '--ur-acc': accent, '--ur-acc-ink': readableOn(accent), '--ur-acc-t': accentOnDark(accent) };
}

// As cores do link universal de indicação, em que a cor da academia desenha as peças
// sobre o preto e depois toma a tela. `cor` só clareia se sumiria no preto (3:1, WCAG
// 1.4.11), `sobre` é o desenho e o título em cima dela, e `texto` é o texto pequeno.
export function coresDaCena(value) {
  const cor = accentOnDark(normalizeAccent(value) || DEFAULT_ACCENT, '#000000', 3);
  const texto = contrastRatio(cor, '#FFFFFF') >= contrastRatio(cor, PAGE_BG) ? '#FFFFFF' : PAGE_BG;
  return { cor, sobre: readableOn(cor), texto };
}

// O botão das páginas claras por link (contrato, cartão e comprovante), com o texto a
// 4,5:1. Elas só existem na STRONIX Gestão: sem cor da academia, vale o laranja de lá.
// Cor média escurece até o branco se ler; cor muito clara fica como é, com texto escuro.
const DA_GESTAO = '#CF480F';
const INK = '#1D1D1F';
function accentOnLight(hex) {
  let c = hex;
  for (let i = 0; i < 24 && contrastRatio(c, '#FFFFFF') < 4.5; i += 1) {
    c = `#${[0, 1, 2].map((k) => Math.round(channel(c, k) * 0.96).toString(16).padStart(2, '0')).join('').toUpperCase()}`;
  }
  return c;
}
export function coresClaras(value) {
  const accent = normalizeAccent(value) || DA_GESTAO;
  const clara = contrastRatio(accent, '#FFFFFF') < 2.4;
  const bot = clara ? accent : accentOnLight(accent);
  const noEscuro = accentOnDark(bot, '#000000', 3);
  return {
    '--ur-bot': bot, '--ur-bot-ink': clara ? INK : '#FFFFFF', '--ur-link': clara ? INK : bot,
    '--ur-bot-e': noEscuro, '--ur-bot-ink-e': clara ? INK : '#FFFFFF', '--ur-link-e': accentOnDark(accent, '#1C1C1E'),
  };
}

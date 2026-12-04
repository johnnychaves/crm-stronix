// Contraste das cores de ocupação: os três níveis do mapa da tela Ocupação
// (CORES_DA_OCUPACAO) e os três estados dos blocos da Agenda (AULA_LIVRE,
// AULA_CHEIA, AULA_PASSOU e AULA_CANCELADA, no QuadroSemana.jsx), mais os dois blocos da Grade
// de horários (GRADE_POUCAS e GRADE_MUITAS, no mesmo arquivo). O texto precisa de 4,5:1
// sobre o fundo em todas as cores de modalidade do quadro.js, no claro e no
// escuro, e o anel de foco, que fica 1 px para fora (ring-offset-card), 3:1
// contra o cartão. Molde do anelDeFoco.test.js: as cores saem do index.css e
// do tema do Tailwind, e a conta é a da WCAG 2.x.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import process from 'node:process';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { CORES_DA_OCUPACAO } from '../agenda/ocupacao.js';
import { estiloDaModalidade } from '../agenda/quadro.js';

const SRC = fileURLToPath(new URL('../..', import.meta.url));
const css = readFileSync(join(SRC, 'index.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const temaTailwind = readFileSync(createRequire(import.meta.url).resolve('tailwindcss/theme.css'), 'utf8');
const quadro = readFileSync(join(SRC, 'views', 'agenda', 'QuadroSemana.jsx'), 'utf8');
const ocupacaoView = readFileSync(join(SRC, 'views', 'agenda', 'OcupacaoView.jsx'), 'utf8');

function corpo(texto, seletor) {
  const re = new RegExp(`(^|\\n)\\s*${seletor.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*\\{([^}]*)\\}`);
  const m = re.exec(texto);
  if (!m) throw new Error(`bloco ${seletor} não encontrado`);
  return m[2];
}
function variavel(bloco, nome) {
  const m = new RegExp(`${nome}\\s*:\\s*([^;]+);`).exec(bloco);
  if (!m) throw new Error(`${nome} não encontrada`);
  return m[1].trim();
}

function oklch(L, C, h) {
  const a = C * Math.cos((h * Math.PI) / 180);
  const b = C * Math.sin((h * Math.PI) / 180);
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const enc = (c) => {
    c = Math.min(1, Math.max(0, c));
    return 255 * (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);
  };
  return [
    enc(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s),
    enc(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s),
    enc(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s),
  ];
}
function cor(texto) {
  const s = texto.trim().toLowerCase();
  let m;
  if ((m = /^#([0-9a-f]{6})([0-9a-f]{2})?$/.exec(s))) {
    return { rgb: [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16)), a: m[2] ? parseInt(m[2], 16) / 255 : 1 };
  }
  if ((m = /^rgba?\(([^)]+)\)$/.exec(s))) {
    const p = m[1].split(/[\s,/]+/).filter(Boolean).map(Number);
    return { rgb: p.slice(0, 3), a: p[3] ?? 1 };
  }
  if ((m = /^oklch\(([\d.]+)%\s+([\d.]+)\s+([\d.]+)\)$/.exec(s))) {
    return { rgb: oklch(Number(m[1]) / 100, Number(m[2]), Number(m[3])), a: 1 };
  }
  throw new Error(`cor não reconhecida: ${texto}`);
}
const sobre = (frente, fundo) => ({ rgb: frente.rgb.map((v, i) => v * frente.a + fundo.rgb[i] * (1 - frente.a)), a: 1 });
const comAlfa = (c, a) => ({ rgb: c.rgb, a: c.a * a });
function luminancia({ rgb }) {
  const [r, g, b] = rgb.map((v) => {
    v /= 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contraste(frente, fundo) {
  const [a, b] = [luminancia(sobre(frente, fundo)), luminancia(fundo)].sort((x, y) => y - x);
  return (a + 0.05) / (b + 0.05);
}

const claro = corpo(css, ':root');
const escuro = corpo(css, '.dark');
const BRANCO = cor('#FFFFFF');
// O cartão no escuro é translúcido: ele é conferido sobre a página do App
// (neutral-950) e sobre o --background (ink-950), e vale o pior dos dois.
const TEMAS = {
  claro: { cartoes: [cor(variavel(claro, '--card'))], v: (n) => cor(variavel(claro, n)), escuro: false },
  escuro: {
    cartoes: [cor(variavel(temaTailwind, '--color-neutral-950')), cor(variavel(escuro, '--background'))].map((p) => sobre(cor(variavel(escuro, '--card')), p)),
    v: (n) => cor(variavel(escuro, n)),
    escuro: true,
  },
};

// As seis cores do quadro.js: as três por nome e as três da reserva.
const MODS = ['Pilates', 'Funcional', 'Musculação', 'Yoga', 'Dança', 'Luta'].map((name, i) => ({ id: `m${i}`, name }));
const CORES = MODS.map((m) => {
  const e = estiloDaModalidade(m.id, MODS);
  return { nome: m.name, m: cor(e['--m']), mt: cor(e['--mt']), mtd: cor(e['--mtd']), mbg: cor(e['--mbg']), mbg2: cor(e['--mbg2']) };
});

// O par de um nível da Ocupação: o fundo pintado sobre o cartão e o texto.
function parDaOcupacao(nivel, mod, tema, cartao) {
  const c = CORES_DA_OCUPACAO[nivel];
  const fundo = c.fundo === 'mt' ? mod.mt : sobre(comAlfa(mod.m, c.mistura / 100), cartao);
  const texto = { mt: tema.escuro ? mod.mtd : mod.mt, foreground: tema.v('--foreground'), branco: BRANCO }[c.texto];
  return { fundo, texto };
}

// O par de um estado da Agenda, lido das classes de QuadroSemana.jsx.
function classesDe(nome) {
  const m = new RegExp(`const ${nome} = '([^']+)'`).exec(quadro);
  if (!m) throw new Error(`${nome} não encontrada no QuadroSemana.jsx`);
  return m[1].split(/\s+/);
}
function parDaAgenda(nome, mod, tema, cartao) {
  const classes = classesDe(nome);
  const ler = (prefixo) => {
    const daqui = classes.filter((k) => (tema.escuro ? k.startsWith(`dark:${prefixo}`) : false));
    const k = (daqui[0] ?? classes.find((x) => x.startsWith(prefixo)))?.replace(/^dark:/, '');
    if (!k) throw new Error(`${nome}: sem ${prefixo}`);
    const valor = k.slice(prefixo.length);
    const variavelDaMod = /^\[var\(--(\w+)\)\]$/.exec(valor)?.[1];
    if (variavelDaMod) return mod[variavelDaMod];
    // A listra da aula cancelada: o texto é conferido sobre a faixa pintada, a mais escura.
    const listra = /^\[repeating-linear-gradient\(135deg,var\(--(\w+)\)/.exec(valor)?.[1];
    if (listra) return mod[listra];
    if (valor === 'card') return null;
    if (valor === 'white') return BRANCO;
    return tema.v(`--${valor}`);
  };
  const bg = ler('bg-');
  return { fundo: bg ? sobre(bg, cartao) : cartao, texto: ler('text-') };
}

function tabela(par, estados) {
  const linhas = [];
  for (const [nomeTema, tema] of Object.entries(TEMAS)) {
    for (const mod of CORES) {
      for (const estado of estados) {
        const pior = Math.min(...tema.cartoes.map((cartao) => {
          const { fundo, texto } = par(estado, mod, tema, cartao);
          return contraste(texto, fundo);
        }));
        linhas.push({ tema: nomeTema, mod: mod.nome, estado, contraste: Number(pior.toFixed(2)) });
      }
    }
  }
  // MOSTRAR_CONTRASTE=1 npx vitest run ocupacaoContraste imprime a tabela.
  if (process.env.MOSTRAR_CONTRASTE) console.table(linhas);
  return linhas;
}

describe('contraste das cores de ocupação', () => {
  it('os três níveis do mapa da Ocupação dão 4,5:1 em todas as modalidades', () => {
    const linhas = tabela(parDaOcupacao, ['livre', 'quase', 'lotada']);
    expect(linhas).toHaveLength(36);
    expect(linhas.filter((l) => l.contraste < 4.5)).toEqual([]);
  });

  it('os blocos da Agenda (livre, lotada e já passou) dão 4,5:1 em todas as modalidades', () => {
    const linhas = tabela(parDaAgenda, ['AULA_LIVRE', 'AULA_CHEIA', 'AULA_PASSOU']);
    expect(linhas).toHaveLength(36);
    expect(linhas.filter((l) => l.contraste < 4.5)).toEqual([]);
  });

  it('o bloco da aula cancelada pela academia dá 4,5:1 em todas as modalidades', () => {
    const linhas = tabela(parDaAgenda, ['AULA_CANCELADA']);
    expect(linhas).toHaveLength(12);
    expect(linhas.filter((l) => l.contraste < 4.5)).toEqual([]);
  });

  it('os blocos da Grade de horários (menos de 8 vagas e 8 ou mais) dão 4,5:1 em todas as modalidades', () => {
    const linhas = tabela(parDaAgenda, ['GRADE_POUCAS', 'GRADE_MUITAS']);
    expect(linhas).toHaveLength(24);
    expect(linhas.filter((l) => l.contraste < 4.5)).toEqual([]);
  });

  it('o anel de foco fica 1 px fora do quadrinho e dá 3:1 contra o cartão', () => {
    expect(ocupacaoView).toMatch(/focus-visible:anel-foco focus-visible:ring-offset-1 focus-visible:ring-offset-card/);
    expect(quadro).toMatch(/info && 'focus-visible:ring-offset-1 focus-visible:ring-offset-card'/);
    for (const tema of Object.values(TEMAS)) {
      for (const cartao of tema.cartoes) expect(contraste(tema.v('--ring'), cartao)).toBeGreaterThanOrEqual(3);
    }
  });

  it('nenhum texto dos blocos da Agenda e da Grade perde contraste por opacidade', () => {
    expect(quadro).not.toMatch(/estado === 'passou' && 'opacity/);
    expect(quadro).not.toMatch(/opacity-85/);
  });
});

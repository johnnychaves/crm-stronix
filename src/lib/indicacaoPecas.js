// As duas peças que se encaixam nas páginas de indicação (o link universal e o convite
// que o amigo abre) e na pesquisa do professor: uma é o aluno, a outra é o amigo. Na
// pesquisa, uma é quem dá a aula e a outra enche com a nota. Puro, sem DOM: o desenho está em src/views/public/PecasDaIndicacao.jsx.
import { idDaAcademia } from './tenantSlug.js';

// Medidas do quadro em que as peças foram desenhadas. A segunda peça é a primeira
// girada 180 graus em volta do centro dele.
export const QUADRO = { w: 1659, h: 1261 };

// `d` é o contorno da peça do aluno, `topo` e `alto` dizem onde ela começa e quanto
// mede na vertical, `letra` é o ponto e a largura em que o nome cabe, e `foto` é o círculo
// em que a foto do professor entra na pesquisa.
export const FORMAS = {
  // O símbolo da Stronix, do manual da marca de 2023: as duas peças juntas são o logo.
  stronix: {
    d: 'M740 2L1288 0A50 50 0 0 1 1324 87L534 877A51 51 0 0 1 462 877L14 426A50 50 0 0 1 51 340H320A145 145 0 0 0 422 297L703 17A52 52 0 0 1 740 2Z',
    topo: 0, alto: 892, letra: { x: 655, y: 400, largura: 590 }, foto: { x: 580, y: 445, r: 285 },
  },
  // Para as outras academias: um retângulo arredondado partido por uma curva.
  neutra: {
    d: 'M400 150H920Q970 150 970 205C970 560 629 701 629 1056Q629 1111 579 1111H400A220 220 0 0 1 180 891V370A220 220 0 0 1 400 150Z',
    topo: 150, alto: 961, letra: { x: 490, y: 560, largura: 520 }, foto: { x: 500, y: 570, r: 285 },
  },
};

const FORMA_DA_ACADEMIA = { 'stronix-crm-app': 'stronix' };

// Recebe o que veio no endereço: o id da academia ou o apelido dela.
export function formaDaAcademia(slug) {
  const id = idDaAcademia(String(slug || '').toLowerCase());
  return Object.prototype.hasOwnProperty.call(FORMA_DA_ACADEMIA, id) ? FORMA_DA_ACADEMIA[id] : 'neutra';
}

// Onde cada coisa deve chegar em cada passo. z, gx, gy e giro movem o conjunto; ax e ay
// afastam a segunda peça da primeira; contorno e cheio vão de 0 a 1; mare é a cor
// tomando a tela. cabe é o maior tamanho do conjunto em relação à altura do espaço dele:
// é o que não deixa o desenho entrar no título num celular pequeno.
//
// O convite do amigo abre na peça do aluno, com o nome dele, e depois de ABERTURA_ATE
// segundos recua para mostrar o lugar do amigo. `segundos` é o tempo no passo.
export const ABERTURA_ATE = 1.5;
export function alvosDaCena(step, { nascimento = 0, pronto = 0, segundos = Infinity } = {}) {
  const base = { z: 1, gx: 0, gy: 0, giro: 0, ax: 0, ay: 0, contorno: 1, cheio: 0, nome: 0, inicial: 0, mare: 0, cabe: 1.05 };
  switch (step) {
    case 'birth': return { ...base, z: 1.18, gx: -0.03, gy: -0.06, giro: -0.16, ax: 0.07, ay: 0.05, contorno: nascimento, cabe: 0.86 };
    case 'hello': return { ...base, z: 1.95, gx: 0.2, gy: 0.32, ax: 1.2, ay: 0.5, contorno: 0, nome: 1, cabe: 0.8 };
    case 'friend': return { ...base, z: 0.9, gy: -0.03, ax: 0.07, ay: 0.05, cheio: pronto * 0.86, inicial: 1, cabe: 1.2 };
    case 'convite': return alvosDaCena(segundos < ABERTURA_ATE ? 'hello' : 'friend', { pronto });
    case 'vencido': return { ...base, z: 0.82, gx: -0.08, gy: -0.06, giro: -0.1, ax: 0.17, ay: 0.13, cabe: 1.2 };
    case 'nota': return { ...base, z: 0.9, gy: -0.03, ax: 0.07 - pronto * 0.03, ay: 0.05 - pronto * 0.02, cheio: pronto, inicial: 1, cabe: 1.2 };
    case 'resumo': return { ...base, z: 0.9, ax: 0.035, ay: 0.028, cheio: pronto, cabe: 1.15 };
    case 'sent': return { ...base, z: 0.82, cheio: 1, mare: 1 };
    default: return { ...base, z: 1.05, ax: 0.05, ay: 0.05 };
  }
}

// O envio, em segundos: a peça do amigo recua, bate na do aluno e a cor toma a tela.
export const RECUO_ATE = 0.26;
export const MARE_DESDE = 0.5;
export function alvosDoEnvio(alvos, segundos) {
  if (segundos < RECUO_ATE) return { ...alvos, ax: 0.34, ay: 0.27, mare: 0 };
  return segundos < MARE_DESDE ? { ...alvos, mare: 0 } : alvos;
}

// Mola: força e freio de cada movimento. O encaixe é mais duro que o resto.
const MOLA = { k: 80, d: 15 };
const MOLA_DO_ENCAIXE = { k: 260, d: 22 };
const MOLA_DA_MARE = { k: 16, d: 8 };
const PASSO_MAX = 1 / 90;

export function molaDe(chave, step, segundos = 0) {
  if (step !== 'sent') return MOLA;
  if (chave === 'mare') return MOLA_DA_MARE;
  return (chave === 'ax' || chave === 'ay') && segundos >= RECUO_ATE ? MOLA_DO_ENCAIXE : MOLA;
}

export const estadoInicial = (alvos) => Object.fromEntries(Object.entries(alvos).map(([k, x]) => [k, { x, v: 0 }]));

// Anda `dt` segundos na direção dos alvos, em passos curtos para a mola não estourar
// quando o celular perde quadros. Altera o estado que recebeu.
export function avancar(estado, alvos, dt, { step, segundos } = {}) {
  const n = Math.max(1, Math.ceil(dt / PASSO_MAX));
  const h = dt / n;
  for (const chave of Object.keys(alvos)) {
    const m = estado[chave];
    const { k, d } = molaDe(chave, step, segundos);
    for (let i = 0; i < n; i += 1) {
      m.v += ((alvos[chave] - m.x) * k - m.v * d) * h;
      m.x += m.v * h;
    }
  }
  return estado;
}

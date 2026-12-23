// Onde cada rótulo da régua do placar fica (PlacarDaCarreira), sem um cair em
// cima do outro. A meta de agora e a do próximo nível com o mesmo valor viram
// um rótulo só ("Júnior e Pleno, 9,00"). Os que não cabem lado a lado descem
// uma linha, e a ponta da régua sai quando um rótulo ocupa o lugar dela. A
// largura do texto é estimada, na coluna mais estreita do placar.
export const posicaoNaRegua = (v, lo, hi) => (hi > lo ? Math.min(100, Math.max(0, ((v - lo) / (hi - lo)) * 100)) : 0);

const LARGURA_PX = 200;
const LETRA_PX = 6.5;
const FOLGA_PX = 6;
const PRIORIDADE = { atual: 0, proxima: 1, ref: 2 };
const larguraDe = (...textos) => Math.max(...textos.map((t) => String(t ?? '').length)) * LETRA_PX;
const cruzam = (a, b) => a.de < b.ate + FOLGA_PX && b.de < a.ate + FOLGA_PX;

// marcas: { v, texto, rotulo, tipo: 'atual' | 'proxima' | 'ref' }. Devolve
// { rotulos: [{ texto, rotulo, tipo, pos, linha }], linhas, pontas }.
export function rotulosDaRegua({ marcas = [], lo, hi, pontas = null }) {
  const atual = marcas.find((m) => m.tipo === 'atual');
  const juntas = Boolean(atual) && marcas.some((m) => m.tipo === 'proxima' && m.v === atual.v);
  const proxima = marcas.find((m) => m.tipo === 'proxima');
  const lista = juntas
    ? marcas.filter((m) => m.tipo !== 'proxima').map((m) => (m === atual ? { ...m, texto: `${m.texto} e ${proxima.texto}` } : m))
    : marcas;

  const linhas = [];
  const rotulos = [...lista].sort((a, b) => PRIORIDADE[a.tipo] - PRIORIDADE[b.tipo]).map((m) => {
    const pos = posicaoNaRegua(m.v, lo, hi);
    const centro = (pos / 100) * LARGURA_PX;
    const meia = larguraDe(m.texto, m.rotulo) / 2;
    const espaco = { de: centro - meia, ate: centro + meia };
    let linha = linhas.findIndex((ocupados) => !ocupados.some((o) => cruzam(o, espaco)));
    if (linha < 0) linha = linhas.push([]) - 1;
    linhas[linha].push(espaco);
    return { texto: m.texto, rotulo: m.rotulo, tipo: m.tipo, pos, linha };
  });

  const livre = (espaco) => !(linhas[0] || []).some((o) => cruzam(o, espaco));
  return {
    rotulos,
    linhas: Math.max(1, linhas.length),
    pontas: pontas && [
      livre({ de: 0, ate: larguraDe(pontas[0]) }) ? pontas[0] : null,
      livre({ de: LARGURA_PX - larguraDe(pontas[1]), ate: LARGURA_PX }) ? pontas[1] : null,
    ],
  };
}

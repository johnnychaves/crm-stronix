// A variação das contas ({ up, flat, none, text }) no formato da Variacao.
// `desceBom` é para o que melhora quando cai, como o tempo de resposta.
export function comTom(delta, desceBom = false) {
  if (!delta) return null;
  if (delta.none) return { tone: 'quiet', text: delta.text };
  if (delta.flat) return { tone: 'quiet', text: 'igual' };
  return { up: delta.up, tone: delta.up === desceBom ? 'bad' : 'good', text: String(delta.text).replace(/^[+−-]\s?/, '') };
}

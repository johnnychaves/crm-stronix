// A conta do passeio em balões (src/components/tutorial/Passeio.jsx), pura:
// onde o balão fica em relação ao que está aceso. Embaixo quando cabe, senão
// em cima, senão ao lado direito; sem nada aceso, no meio da janela. O mesmo
// jeito do tutorial do STRONIX Coach (web/src/features/tutorial/passos.ts).
const prende = (v, min, max) => Math.max(min, Math.min(v, Math.max(min, max)));

export function posicaoDoBalao(alvo, balao, janela, folga = 14) {
  if (!alvo) return { top: (janela.height - balao.height) / 2, left: (janela.width - balao.width) / 2, lado: 'meio' };
  const centro = alvo.left + alvo.width / 2 - balao.width / 2;
  const left = prende(centro, folga, janela.width - balao.width - folga);
  if (alvo.top + alvo.height + folga + balao.height <= janela.height - folga) return { top: alvo.top + alvo.height + folga, left, lado: 'baixo' };
  if (alvo.top - folga - balao.height >= folga) return { top: alvo.top - folga - balao.height, left, lado: 'cima' };
  const top = prende(alvo.top + alvo.height / 2 - balao.height / 2, folga, janela.height - balao.height - folga);
  return { top, left: prende(alvo.left + alvo.width + folga, folga, janela.width - balao.width - folga), lado: 'direita' };
}

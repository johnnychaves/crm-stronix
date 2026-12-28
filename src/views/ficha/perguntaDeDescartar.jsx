// "Descartar?" na ficha da Gestão, no lugar da caixinha do navegador. Quem
// recebe o foco depois da resposta é quem perguntou.
import { useConfirmar } from '../configuracoes/confirmar.jsx';

export function usePerguntaDeDescartar() {
  const { confirmar, pergunta } = useConfirmar();
  const perguntar = async (titulo, sim, nao) => {
    const ok = await confirmar({
      titulo, frase: 'O que você escreveu não foi salvo.', botao: 'Descartar', voltar: 'Continuar escrevendo', grave: true, focoPorFora: true,
    });
    if (ok) sim();
    else nao?.();
  };
  return { perguntar, pergunta };
}

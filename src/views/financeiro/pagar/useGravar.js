// Uma gravação por vez nas janelas do Contas a pagar: o segundo clique não faz
// nada, e a falha vira texto na própria janela. Com `onFim`, a janela fecha ao
// gravar; sem ele, segue aberta.
import { useRef, useState } from 'react';

export function useGravar(onFim) {
  const enviando = useRef(false);
  const [busy, setBusy] = useState(false);
  const [erro, setErro] = useState('');
  const gravar = async (fn) => {
    if (enviando.current) return false;
    enviando.current = true;
    setBusy(true);
    setErro('');
    try {
      await fn();
      if (onFim) { onFim(); return true; }
    } catch (e) {
      setErro(e?.code === 'invalido' || e?.code === 'mudou' ? e.message : 'Não deu para gravar. Confira a internet e tente de novo.');
      enviando.current = false;
      setBusy(false);
      return false;
    }
    enviando.current = false;
    setBusy(false);
    return true;
  };
  return { busy, erro, limparErro: () => setErro(''), gravar };
}

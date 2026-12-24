import { useState } from 'react';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '../../components/ui/dialog.jsx';
import { BOTAO_CHEIO, BOTAO_CONTORNO } from '../financeiro/estilos.js';
import { ERRO } from './estilos.js';

// A pergunta antes de uma ação que mexe em pontos ou em dinheiro. `pedido` traz
// os textos e o que fazer; a falha aparece aqui dentro, e a janela fica.
export function Confirmar({ pedido, onClose }) {
  const [gravando, setGravando] = useState(false);
  const [erro, setErro] = useState('');
  const fechar = () => { if (!gravando) { setErro(''); onClose(); } };
  async function confirmar() {
    if (gravando) return;
    setGravando(true);
    setErro('');
    try {
      await pedido.fazer();
      onClose();
    } catch (e) {
      setErro(e?.message || 'Não deu para salvar. Tente de novo.');
    } finally {
      setGravando(false);
    }
  }
  return (
    <Dialog open={Boolean(pedido)} onOpenChange={(v) => { if (!v) fechar(); }}>
      <DialogContent showCloseButton={false} overlayClassName="z-[130] bg-ink-950/35" className="z-[130] w-full gap-3 border-border bg-white px-6 py-5 dark:bg-ink-900 sm:max-w-[440px]">
        <DialogTitle className="font-display text-[19px] font-bold tracking-tight">{pedido?.titulo}</DialogTitle>
        <DialogDescription className="text-[13.5px] leading-relaxed text-muted-foreground">{pedido?.texto}</DialogDescription>
        {erro && <p role="alert" className={ERRO}>{erro}</p>}
        <div className="mt-2 flex justify-end gap-2.5">
          <button type="button" onClick={fechar} aria-disabled={gravando || undefined} className={BOTAO_CONTORNO}>Agora não</button>
          <button type="button" onClick={confirmar} aria-disabled={gravando || undefined} className={BOTAO_CHEIO}>{gravando ? 'Salvando…' : pedido?.botao}</button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

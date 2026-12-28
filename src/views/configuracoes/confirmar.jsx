// A pergunta antes do que não tem volta. `confirmar({ titulo, frase, botao,
// grave })` devolve uma promessa com o sim ou o não; a tela desenha `pergunta`.
import { useRef, useState } from 'react';
import { Button } from '../../components/gestao/button.jsx';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../../components/gestao/dialog.jsx';

export function useConfirmar() {
  const [pedido, setPedido] = useState(null);
  const [aberta, setAberta] = useState(false);
  const responder = useRef(null);

  const confirmar = (novo) => new Promise((ok) => {
    responder.current = ok;
    setPedido(novo);
    setAberta(true);
  });
  const fechar = (sim) => {
    setAberta(false);
    responder.current?.(sim);
    responder.current = null;
  };

  const pergunta = pedido && (
    <Dialog open={aberta} onOpenChange={(v) => { if (!v) fechar(false); }}>
      <DialogContent showCloseButton={false} className="sm:max-w-[420px]">
        <DialogHeader>
          <DialogTitle className="text-[19px] font-semibold tracking-[-.01em]">{pedido.titulo}</DialogTitle>
          <DialogDescription className="text-[15px]">{pedido.frase}</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="secondary" size="lg" onClick={() => fechar(false)}>{pedido.voltar || 'Voltar'}</Button>
          <Button variant={pedido.grave ? 'destructive' : 'default'} size="lg" onClick={() => fechar(true)}>{pedido.botao}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
  return { confirmar, pergunta };
}

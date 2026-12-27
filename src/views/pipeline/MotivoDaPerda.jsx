// A janela que pergunta o motivo antes de tirar alguém do quadro. Nasce sem
// nenhum marcado: motivo que já vem escolhido vira o motivo de todo mundo.
import { useState } from 'react';
import { Check } from 'lucide-react';
import { RadioGroup } from 'radix-ui';
import { cn } from '@/lib/utils';
import { Button } from '../../components/gestao/button.jsx';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../../components/gestao/dialog.jsx';

export function MotivoDaPerda({ nome, saida, motivos, onFecha, onConfirma, onCloseAutoFocus }) {
  const [motivo, setMotivo] = useState('');
  const [gravando, setGravando] = useState(false);
  const confirma = async () => {
    if (!motivo || gravando) return;
    setGravando(true);
    try {
      await onConfirma(motivo);
    } finally {
      setGravando(false);
    }
  };
  return (
    <Dialog open onOpenChange={(aberta) => { if (!aberta) onFecha(); }}>
      <DialogContent onCloseAutoFocus={onCloseAutoFocus}>
        <DialogHeader>
          <DialogTitle className="text-[18px]">{saida.pergunta}</DialogTitle>
          <DialogDescription className="text-[14px]">{nome}</DialogDescription>
        </DialogHeader>
        <RadioGroup.Root value={motivo} onValueChange={setMotivo} aria-label="Motivo" className="-mx-2 -my-2 flex max-h-[50dvh] flex-col overflow-y-auto overscroll-y-contain p-0.5">
          {motivos.map((m) => (
            <RadioGroup.Item
              key={m}
              value={m}
              className={cn('flex min-h-11 shrink-0 items-center justify-between gap-3 rounded-xl px-3 text-left text-[14px] outline-none hover:bg-muted focus-visible:ring-inset focus-visible:anel-foco', motivo === m && 'bg-secondary font-semibold hover:bg-secondary')}
            >
              {m}
              {motivo === m && <Check className="size-4 shrink-0" aria-hidden="true" />}
            </RadioGroup.Item>
          ))}
        </RadioGroup.Root>
        <DialogFooter>
          <Button size="lg" variant="secondary" onClick={onFecha}>Voltar</Button>
          <Button size="lg" aria-disabled={!motivo || gravando || undefined} className={cn((!motivo || gravando) && 'opacity-40')} onClick={confirma}>
            {gravando ? 'Salvando…' : motivo ? saida.perde : 'Escolha o motivo'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

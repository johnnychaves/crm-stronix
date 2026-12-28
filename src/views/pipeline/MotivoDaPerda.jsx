// A janela que pergunta o motivo antes de tirar alguém do quadro. Nasce sem
// nenhum marcado: motivo que já vem escolhido vira o motivo de todo mundo. Os
// motivos são os da lista única (lib/motivos.js), pelo `momento` da pergunta, e
// o "Outro" pede uma frase. Avisa `onConfirma(nome do motivo, frase)`.
import { useId, useState } from 'react';
import { Check } from 'lucide-react';
import { RadioGroup } from 'radix-ui';
import { cn } from '@/lib/utils';
import { MOMENTOS, MOTIVOS, OUTRO_PEDE_FRASE, faltaFrase, opcoesDe } from '../../lib/motivos.js';
import { Button } from '../../components/gestao/button.jsx';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../../components/gestao/dialog.jsx';
import { Label } from '../../components/gestao/label.jsx';
import { Textarea } from '../../components/gestao/textarea.jsx';

const MOTIVO_OUTRO = MOTIVOS.outro;

export function MotivoDaPerda({ nome, saida, momento, onFecha, onConfirma, onCloseAutoFocus }) {
  const [motivo, setMotivo] = useState('');
  const [frase, setFrase] = useState('');
  const [gravando, setGravando] = useState(false);
  const campo = useId();
  const pedeFrase = motivo === MOTIVO_OUTRO;
  const falta = !motivo ? 'Escolha o motivo' : faltaFrase(motivo, frase) ? 'Escreva o que aconteceu' : '';
  const confirma = async () => {
    if (falta || gravando) return;
    setGravando(true);
    try {
      await onConfirma(motivo, pedeFrase ? frase.trim() : '');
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
        <RadioGroup.Root value={motivo} onValueChange={setMotivo} aria-label={MOMENTOS[momento].pergunta} className="-mx-2 -my-2 flex max-h-[50dvh] flex-col overflow-y-auto overscroll-y-contain p-0.5">
          {opcoesDe(momento).map(({ label: m }) => (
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
        {pedeFrase && (
          <div className="flex flex-col gap-2">
            <Label htmlFor={campo}>{OUTRO_PEDE_FRASE}</Label>
            <Textarea id={campo} rows={2} maxLength={200} value={frase} onChange={(e) => setFrase(e.target.value)} />
          </div>
        )}
        <DialogFooter>
          <Button size="lg" variant="secondary" onClick={onFecha}>Voltar</Button>
          <Button size="lg" aria-disabled={Boolean(falta) || gravando || undefined} className={cn((falta || gravando) && 'opacity-40')} onClick={confirma}>
            {gravando ? 'Salvando…' : falta || saida.perde}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

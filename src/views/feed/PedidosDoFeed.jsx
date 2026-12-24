// O WhatsApp que recebe os pedidos dos produtos do Feed: um número por
// academia, escolhido aqui (nunca o do responsável, que é dado privado). O
// campo é o mesmo na janela do cabeçalho e dentro da gaveta de postar.
import { useState } from 'react';
import { MessageCircle } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '../../components/ui/dialog.jsx';
import { useToast } from '../../contexts/ToastContext.jsx';
import { cn } from '../../lib/utils.js';
import { formatPhone } from '../../lib/masks.js';
import { lerWhatsappDosPedidos } from '../../lib/feed/produto.js';
import { gravarWhatsappDosPedidos } from '../../lib/feed/feedWrites.js';
import { BOTAO_CHEIO, BOTAO_CONTORNO, CAMPO } from './partes.jsx';

// O número colado com o 55 na frente perde o 55. Digitado, não: 55 também é DDD.
const comMascara = (texto, antes) => {
  const d = texto.replace(/\D/g, '');
  const colado = d.length - antes.replace(/\D/g, '').length > 1;
  return formatPhone(colado && d.length > 11 && d.startsWith('55') ? d.slice(2) : d);
};

export function CampoDoWhatsapp({ id, value, onChange, erro, autoFocus = false }) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-[13px] font-semibold">WhatsApp que recebe os pedidos</label>
      <input
        id={id}
        type="tel"
        inputMode="tel"
        autoComplete="off"
        autoFocus={autoFocus}
        value={value}
        onChange={(e) => onChange(comMascara(e.target.value, value))}
        placeholder="(51) 9 9999-0000"
        aria-invalid={erro ? true : undefined}
        aria-describedby={erro ? `${id}-erro` : undefined}
        className={cn(CAMPO, 'num w-full max-w-[240px]')}
      />
      {erro && <p id={`${id}-erro`} className="text-[12.5px] text-red-700 dark:text-red-400">{erro}</p>}
    </div>
  );
}

export function PedidosDialogo({ whatsapp, onClose, db, appUser }) {
  const toast = useToast();
  const [valor, setValor] = useState(() => formatPhone(whatsapp || ''));
  const [tentou, setTentou] = useState(false);
  const [gravando, setGravando] = useState(false);
  const numero = lerWhatsappDosPedidos(valor);

  const salvar = async (e) => {
    e.preventDefault();
    setTentou(true);
    if (!numero || gravando) return;
    setGravando(true);
    try {
      await gravarWhatsappDosPedidos({ db, appUser, whatsapp: numero });
      toast.success('WhatsApp dos pedidos salvo.');
      onClose();
    } catch (falha) {
      console.error('feed: gravar o WhatsApp dos pedidos', falha?.code || falha);
      toast.error('Não deu para salvar o número. Tente de novo.');
      setGravando(false);
    }
  };

  return (
    <Dialog open onOpenChange={(o) => { if (!o && !gravando) onClose(); }}>
      <DialogContent className="max-w-md rounded-2xl">
        <span className="grid size-11 place-items-center rounded-2xl bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300"><MessageCircle className="size-5" aria-hidden="true" /></span>
        <DialogTitle className="font-display text-[18px] font-bold">WhatsApp dos pedidos</DialogTitle>
        <DialogDescription className="text-[13.5px]">
          Quando o aluno toca em “Quero este” num produto do Feed, o pedido chega neste número. O aluno vê o número ao abrir a conversa.
        </DialogDescription>
        <form onSubmit={salvar} noValidate className="mt-1 flex flex-col gap-4">
          <CampoDoWhatsapp id="feed-pedidos" value={valor} onChange={setValor} autoFocus erro={tentou && !numero ? 'Escreva o número com o DDD, como (51) 9 9999-0000.' : null} />
          {whatsapp && <p className="text-[12.5px] text-muted-foreground">A troca vale também para os produtos que já estão no Feed.</p>}
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => { if (!gravando) onClose(); }} className={BOTAO_CONTORNO}>Cancelar</button>
            <button type="submit" aria-disabled={gravando || undefined} className={BOTAO_CHEIO}>{gravando ? 'Salvando…' : 'Salvar'}</button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

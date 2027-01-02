// O WhatsApp que recebe os pedidos dos produtos do Feed: um número por
// academia, escolhido aqui (nunca o do responsável, que é dado privado). O
// campo é o mesmo na janela do cabeçalho e dentro da gaveta de postar.
import { useState } from 'react';
import { Button } from '../../components/gestao/button.jsx';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../../components/gestao/dialog.jsx';
import { Input } from '../../components/gestao/input.jsx';
import { useToast } from '../../contexts/ToastContext.jsx';
import { formatPhone } from '../../lib/masks.js';
import { lerWhatsappDosPedidos } from '../../lib/feed/produto.js';
import { gravarWhatsappDosPedidos } from '../../lib/feed/feedWrites.js';
import { CAMPO } from '../crm/aparencia.js';
import { Rotulado } from '../crm/pecas.jsx';

// O número colado com o 55 na frente perde o 55. Digitado, não: 55 também é DDD.
const comMascara = (texto, antes) => {
  const d = texto.replace(/\D/g, '');
  const colado = d.length - antes.replace(/\D/g, '').length > 1;
  return formatPhone(colado && d.length > 11 && d.startsWith('55') ? d.slice(2) : d);
};

export function CampoDoWhatsapp({ id, value, onChange, erro, nota, autoFocus = false }) {
  return (
    <Rotulado rotulo="WhatsApp que recebe os pedidos" htmlFor={id} erro={erro} erroId={`${id}-erro`} nota={nota}>
      <Input
        id={id} type="tel" inputMode="tel" autoComplete="off" autoFocus={autoFocus} value={value} onChange={(e) => onChange(comMascara(e.target.value, value))}
        placeholder="(51) 9 9999-0000" aria-invalid={erro ? true : undefined} aria-describedby={erro ? `${id}-erro` : undefined} className={`${CAMPO} tabular-nums`}
      />
    </Rotulado>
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
      <DialogContent className="sm:max-w-[420px]">
        <DialogHeader className="pr-10">
          <DialogTitle className="text-[19px] leading-6 font-semibold tracking-tight">WhatsApp dos pedidos</DialogTitle>
          <DialogDescription className="text-[15px] leading-[22px]">Quando o aluno toca em “Quero este” num produto do Feed, o pedido chega neste número. O aluno vê o número ao abrir a conversa.</DialogDescription>
        </DialogHeader>
        <form onSubmit={salvar} noValidate className="flex flex-col gap-6">
          <CampoDoWhatsapp
            id="feed-pedidos" value={valor} onChange={setValor} autoFocus erro={tentou && !numero ? 'Escreva o número com o DDD, como (51) 9 9999-0000.' : null}
            nota={whatsapp ? 'A troca vale também para os produtos que já estão no Feed.' : null}
          />
          <DialogFooter>
            <Button type="button" variant="secondary" size="lg" onClick={() => { if (!gravando) onClose(); }}>Cancelar</Button>
            <Button type="submit" size="lg" aria-disabled={gravando || undefined}>{gravando ? 'Salvando…' : 'Salvar'}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

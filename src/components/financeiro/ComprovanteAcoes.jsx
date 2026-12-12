// Os botões do comprovante do recebimento (Financeiro C, PR 2): Enviar, que é
// o menu do Conversar com o WhatsApp ou o Stronizap e a mensagem pronta com o
// link (nunca enviada sozinha), e Imprimir, que abre a página pública em outra
// aba. Ficam no fim do Receber e no Ver recebimento. A mensagem vai para o
// contato do aluno (contactOf): no menor, o responsável. Os dois botões têm
// 44 px de altura (h-11), o alvo de toque do app.
import { ConversarMenu } from '../profile/ConversarMenu.jsx';
import { useToast } from '../../contexts/ToastContext.jsx';
import { cn } from '../../lib/utils.js';
import { contactOf, firstName, stronizapHref, whatsappHref } from '../../lib/guardian.js';
import { linkDoComprovante, mensagemDoComprovante } from '../../lib/financeiro/comprovante.js';
import { BOTAO_CONTORNO, BOTAO_CONVERSAR } from '../../views/financeiro/estilos.js';

export function ComprovanteAcoes({ lead, appUser, comprovante }) {
  const toast = useToast();
  // A academia é a gravada no comprovante (o appId de quem gravou), e não a do appUser.
  const link = linkDoComprovante(comprovante.tenantId, comprovante.id, appUser?.tenantModules);
  const contato = contactOf(lead);
  const mensagem = mensagemDoComprovante({ primeiroNome: firstName(contato.name), comprovante, link });
  const abrir = (href) => {
    if (!href) {
      toast.warning(lead?.name ? `${lead.name} está sem WhatsApp cadastrado.` : 'Cliente sem WhatsApp cadastrado.');
      return;
    }
    window.open(href, '_blank', 'noopener,noreferrer');
  };
  return (
    <div className="flex flex-wrap items-center gap-2">
      <ConversarMenu
        rotulo="Enviar"
        triggerClassName={cn(BOTAO_CONVERSAR, 'h-11')}
        contentClassName="z-[220]"
        onWhatsapp={() => abrir(whatsappHref(contato.phone, mensagem))}
        onStronizap={appUser?.tenantZap ? () => abrir(stronizapHref(contato.phone, mensagem)) : null}
      />
      <button type="button" onClick={() => window.open(link, '_blank', 'noopener,noreferrer')} className={cn(BOTAO_CONTORNO, 'h-11')}>Imprimir</button>
    </div>
  );
}

// Os botões do comprovante do recebimento (Financeiro C, PR 2): Enviar, que é
// o menu do Conversar com o WhatsApp ou o Stronizap e a mensagem pronta com o
// link (nunca enviada sozinha), e Imprimir, que abre a página pública em outra
// aba. Ficam no fim do Receber e no Ver recebimento. A mensagem vai para o
// contato do aluno (contactOf): no menor, o responsável. Os dois botões têm
// 44 px de altura (h-11), o alvo de toque do app. Na janela Recebimento o
// `grande` deixa o Enviar como botão principal, na largura que sobra.
import { Printer } from 'lucide-react';
import { ConversarMenu } from '../profile/ConversarMenu.jsx';
import { useToast } from '../../contexts/ToastContext.jsx';
import { cn } from '../../lib/utils.js';
import { contactOf, firstName, stronizapHref, whatsappHref } from '../../lib/guardian.js';
import { linkDoComprovante, mensagemDoComprovante } from '../../lib/financeiro/comprovante.js';
import { BOTAO_CHEIO, BOTAO_CONTORNO, BOTAO_CONVERSAR, BOTAO_GRANDE } from '../../views/financeiro/estilos.js';

export function ComprovanteAcoes({ lead, appUser, comprovante, grande = false, gestao = false }) {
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
  const enviar = (rotulo, className) => (
    <ConversarMenu
      rotulo={rotulo}
      triggerClassName={className}
      contentClassName="z-[220]"
      onWhatsapp={() => abrir(whatsappHref(contato.phone, mensagem))}
      onStronizap={appUser?.tenantZap ? () => abrir(stronizapHref(contato.phone, mensagem)) : null}
    />
  );
  const imprimir = () => window.open(link, '_blank', 'noopener,noreferrer');
  // No visual da Gestão, os dois botões da janela Receber.
  if (gestao) {
    const base = 'flex h-11 flex-auto items-center justify-center gap-2 whitespace-nowrap rounded-full px-4 text-[15px] font-semibold outline-none focus-visible:anel-foco focus-visible:ring-offset-2 focus-visible:ring-offset-background';
    return (
      <div className="flex flex-wrap gap-2">
        {enviar('Enviar o comprovante', cn(base, 'bg-primary text-primary-foreground hover:bg-primary/90'))}
        <button type="button" onClick={imprimir} className={cn(base, 'bg-secondary text-secondary-foreground hover:bg-secondary/80')}><Printer className="size-[18px]" aria-hidden="true" />Imprimir</button>
      </div>
    );
  }
  if (grande) {
    return (
      <>
        {enviar(contato.viaGuardian ? 'Enviar ao responsável' : 'Enviar ao aluno', cn(BOTAO_CHEIO, BOTAO_GRANDE, 'min-w-0 flex-1 px-2.5'))}
        <button type="button" onClick={imprimir} aria-label="Imprimir" className={cn(BOTAO_CONTORNO, BOTAO_GRANDE, 'px-3.5')}><Printer size={17} aria-hidden="true" /><span className="max-[400px]:hidden">Imprimir</span></button>
      </>
    );
  }
  return (
    <div className="flex flex-wrap items-center gap-2">
      {enviar('Enviar', cn(BOTAO_CONVERSAR, 'h-11'))}
      <button type="button" onClick={imprimir} className={cn(BOTAO_CONTORNO, 'h-11')}>Imprimir</button>
    </div>
  );
}

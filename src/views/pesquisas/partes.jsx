import { cn } from '@/lib/utils';
import { LeadLink } from '../../components/nav/AppLink.jsx';
import { ConversarMenu } from '../../components/profile/ConversarMenu.jsx';
import { useToast } from '../../contexts/ToastContext.jsx';
import { contactOf, stronizapHref, whatsappHref } from '../../lib/guardian.js';
import { semNotaTexto } from '../../lib/pesquisasTela.js';
import { CONVERSAR, NOME } from '../financeiro/aparencia.js';
import { Foto } from '../financeiro/pecas.jsx';
import { notaTexto } from '../professores/criterios.js';
import { tomDaNota } from '../professores/npsTexto.js';

// As peças que mais de uma aba das Pesquisas usa.

const COR_DA_NOTA = { p: 'text-tranquilo-texto', n: 'text-atencao-texto', x: 'text-grave-texto' };
export function Nota({ valor }) {
  if (!Number.isInteger(valor)) return <span className="text-muted-foreground">–</span>;
  return <span className={cn('text-[17px] leading-6 font-semibold tabular-nums', COR_DA_NOTA[tomDaNota(valor)])}>{valor}</span>;
}

export const NotaDoProfessor = ({ linha, className = 'text-[17px]' }) => (linha.nota == null
  ? <span className="text-[13px] text-muted-foreground">{semNotaTexto(linha.progresso)}</span>
  : <b className={cn('font-semibold tabular-nums', className)}>{notaTexto(linha.nota)}</b>);

const diaCurto = (ms) => new Date(ms).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', timeZone: 'America/Sao_Paulo' });

// O comentário de um aluno, com as duas notas. `curto` é o do Resultado, sem o
// Conversar; na lista, quem deu nota baixa ganha o botão (no menor de idade, a
// conversa é com o responsável, pelo contactOf).
export function Comentario({ item, professor, cliente, comAcademia, curto = false, appUser }) {
  const de = !item.professorId ? 'sem professor' : professor?.nome ? `com ${professor.nome}` : 'professor removido';
  return (
    <li className="flex gap-x-3 gap-y-1.5 border-b border-border py-3 last:border-b-0 max-sm:flex-wrap">
      <Foto lead={cliente} nome={item.nome} className={cn(curto && 'max-sm:hidden')} />
      <div className="min-w-0 flex-1">
        <p className="text-[14px] leading-5"><LeadLink leadId={item.leadId} className={cn(NOME, 'text-[15px]')}>{item.nome}</LeadLink> <span className="text-muted-foreground">{de}{item.ms != null && `, ${diaCurto(item.ms)}`}</span></p>
        <p className={cn('mt-0.5 text-[15px] leading-[22px] [overflow-wrap:anywhere]', curto ? 'line-clamp-2' : 'whitespace-pre-line')}>{item.texto}</p>
        {!curto && item.grupo === 'baixa' && cliente && <div className="mt-2"><Conversar cliente={cliente} appUser={appUser} /></div>}
      </div>
      <dl className={cn('flex shrink-0 items-start gap-4 text-center text-[13px] leading-[18px] text-muted-foreground max-sm:basis-full max-sm:text-left max-sm:[&>div]:flex-row-reverse max-sm:[&>div]:items-center max-sm:[&>div]:gap-1.5', !curto && 'max-sm:pl-12')}>
        <div className="flex flex-col-reverse"><dt>{curto ? 'Prof.' : 'Atendimento'}</dt><dd><Nota valor={item.atendimento} /></dd></div>
        {comAcademia && <div className="flex flex-col-reverse"><dt>Academia</dt><dd><Nota valor={item.academia} /></dd></div>}
      </dl>
    </li>
  );
}

function Conversar({ cliente, appUser }) {
  const toast = useToast();
  const contato = contactOf(cliente);
  const abrir = (href) => {
    if (!href) { toast.warning(`${cliente.name || 'Esse aluno'} está sem WhatsApp cadastrado.`); return; }
    window.open(href, '_blank', 'noopener,noreferrer');
  };
  return (
    <ConversarMenu
      triggerClassName={CONVERSAR} contentClassName="gestao" onWhatsapp={() => abrir(whatsappHref(contato.phone))}
      onStronizap={appUser?.tenantZap ? () => abrir(stronizapHref(contato.phone)) : null}
    />
  );
}

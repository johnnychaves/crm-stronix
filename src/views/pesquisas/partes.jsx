import { cn } from '@/lib/utils';
import { LeadLink } from '../../components/nav/AppLink.jsx';
import { ConversarMenu } from '../../components/profile/ConversarMenu.jsx';
import { Avatar } from '../../components/ui/Avatar.jsx';
import { useToast } from '../../contexts/ToastContext.jsx';
import { contactOf, stronizapHref, whatsappHref } from '../../lib/guardian.js';
import { semNotaTexto } from '../../lib/pesquisasTela.js';
import { notaTexto } from '../professores/criterios.js';
import { Nota } from '../professores/NotaDaAcademia.jsx';
import { BOTAO_PEQUENO } from './estilos.js';

// As peças que mais de uma aba das Pesquisas usa.

export const NotaDoProfessor = ({ linha, className = 'text-[18px]' }) => (linha.nota == null
  ? <span className="text-[12.5px] text-muted-foreground">{semNotaTexto(linha.progresso)}</span>
  : <b className={cn('num font-display font-bold', className)}>{notaTexto(linha.nota)}</b>);

const diaCurto = (ms) => new Date(ms).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', timeZone: 'America/Sao_Paulo' });

// O comentário de um aluno, com as duas notas. `curto` é o do Resultado, sem o
// Conversar; na lista, quem deu nota baixa ganha o botão (no menor de idade, a
// conversa é com o responsável, pelo contactOf).
export function Comentario({ item, professor, cliente, comAcademia, curto = false, appUser }) {
  const de = !item.professorId ? 'sem professor' : professor?.nome ? `com ${professor.nome}` : 'professor removido';
  return (
    <li className={cn('flex gap-3 border-t border-border first:border-t-0 max-sm:flex-wrap', curto ? 'py-3 first:pt-1' : 'px-4 py-4 sm:px-[22px]')}>
      <span aria-hidden="true" className="flex-none"><Avatar name={item.nome} photoUrl={cliente?.photoUrl ?? null} size={34} /></span>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-x-2 text-[13.5px]">
          <LeadLink leadId={item.leadId} className="rounded font-semibold outline-none hover:text-brand-700 hover:underline focus-visible:anel-foco dark:hover:text-brand-300">{item.nome}</LeadLink>
          <span className="text-[12.5px] text-muted-foreground">{de}{item.ms != null && ` · ${diaCurto(item.ms)}`}</span>
        </div>
        <p className={cn('m-0 mt-1 text-foreground/85 [overflow-wrap:anywhere]', curto ? 'line-clamp-2 text-[13px]' : 'whitespace-pre-line text-[14px] leading-relaxed')}>{item.texto}</p>
      </div>
      <div className={cn('flex flex-none items-start max-sm:w-full max-sm:pl-[46px]', curto ? 'gap-2' : 'gap-x-5 gap-y-3 max-sm:flex-wrap')}>
        {!curto && item.grupo === 'baixa' && cliente && <span className="max-sm:order-last"><Conversar cliente={cliente} appUser={appUser} /></span>}
        <span className="grid w-[74px] justify-items-center gap-0.5 text-[11.5px] text-muted-foreground"><Nota valor={item.atendimento} />Atendimento</span>
        {comAcademia && <span className="grid w-[56px] justify-items-center gap-0.5 text-[11.5px] text-muted-foreground"><Nota valor={item.academia} />Academia</span>}
      </div>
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
      align="end"
      triggerClassName={BOTAO_PEQUENO}
      onWhatsapp={() => abrir(whatsappHref(contato.phone))}
      onStronizap={appUser?.tenantZap ? () => abrir(stronizapHref(contato.phone)) : null}
    />
  );
}

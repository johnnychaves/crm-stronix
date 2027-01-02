// A aba Indicações na ficha da Gestão: quem indicou o cliente e quem ele indicou,
// com a situação de cada um lida na hora do cadastro da pessoa (desfazer uma
// venda reflete aqui sozinho). A lista do Stronilead é a ReferralsSection.jsx.
import { ChevronRight, UserPlus } from 'lucide-react';
import { LeadLink } from '../../components/nav/AppLink.jsx';
import { Button } from '../../components/gestao/button.jsx';
import { useGeneralConfig } from '../../contexts/GeneralConfigContext.jsx';
import { getSafeDateOrNull } from '../../lib/dates.js';
import { situacaoNaFicha } from '../../lib/fichaTopo.js';
import { deriveLeadState } from '../../lib/leadState.js';
import { isReferralStudent, summarizeReferrals } from '../../lib/referrals.js';
import { isValidLeadId } from '../../lib/routes.js';
import { cn } from '../../lib/utils.js';
import { Titulo, Vazio } from './PartesDaFicha.jsx';

const LISTA = 'mt-2 divide-y divide-border border-y';
const LINHA = 'flex min-h-14 w-full items-center gap-3 rounded-lg py-3 outline-none focus-visible:anel-foco';

const data = (d) => getSafeDateOrNull(d)?.toLocaleDateString('pt-BR') ?? null;

// draggable={false}: a linha inteira é o link, e um clique com tremida viraria arrasto.
const Pessoa = ({ id, nome, nota, children }) => (
  <LeadLink leadId={id} draggable={false} className={cn(LINHA, isValidLeadId(id) && 'hover:bg-muted/60')}>
    <span className="min-w-0 flex-1">
      <span className="block truncate text-[15px] font-medium">{nome}</span>
      {nota && <span className="block text-[14px] leading-snug text-muted-foreground">{nota}</span>}
    </span>
    {children}
    {isValidLeadId(id) && <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />}
  </LeadLink>
);

function resumo({ alunos, andamento, perdidos }) {
  return [
    alunos > 0 && `${alunos} ${alunos === 1 ? 'virou aluno' : 'viraram alunos'}`,
    andamento > 0 && `${andamento} em andamento`,
    perdidos > 0 && `${perdidos} ${perdidos === 1 ? 'perdida' : 'perdidas'}`,
  ].filter(Boolean).join(', ');
}

// `onAdd` só vem quando a academia tem o funil Indicações e a pessoa pode
// cadastrar. `canRefer` diz se ela tem o botão Indicar no topo.
export function IndicacoesDaFicha({ lead, items, loading, onAdd = null, canRefer = true }) {
  const { contractThresholdDays } = useGeneralConfig();
  const agora = new Date();
  const total = items?.length ?? 0;
  const cadastrar = onAdd && <Button size="lg" variant="secondary" className="pointer-coarse:min-h-11" onClick={onAdd}><UserPlus aria-hidden="true" />Cadastrar indicação</Button>;

  return (
    <div className="flex flex-col gap-9">
      {(lead.referredById || lead.referredByName) && (
        <section>
          <Titulo>Quem indicou</Titulo>
          <div className={LISTA}><Pessoa id={lead.referredById} nome={lead.referredByName || 'Cliente'} /></div>
        </section>
      )}

      {total === 0 ? (
        loading && items == null ? <p className="py-6 text-center text-[15px] text-muted-foreground">Carregando indicações…</p> : (
          <Vazio
            titulo="Nenhuma indicação ainda"
            texto={canRefer ? 'Mande o link pelo botão Indicar, no alto da ficha. Quem se cadastrar por ele aparece aqui.' : 'Quando este cliente indicar alguém, a pessoa aparece aqui.'}
          >
            {cadastrar}
          </Vazio>
        )
      ) : (
        <section>
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
            <div>
              <Titulo>{`${total} ${total === 1 ? 'pessoa indicada' : 'pessoas indicadas'}`}</Titulo>
              <p className="text-[14px] text-muted-foreground">{resumo(summarizeReferrals(items))}</p>
            </div>
            {cadastrar}
          </div>
          <ul className={LISTA}>
            {items.map((l) => {
              const { nome, assunto } = situacaoNaFicha({ estado: deriveLeadState(l, agora, contractThresholdDays).key });
              const quando = data(l.referredAt) || data(l.createdAt);
              const aluno = isReferralStudent(l) && l.currentPlanName;
              const desde = aluno && data(l.convertedAt);
              return (
                <li key={l.id}>
                  <Pessoa
                    id={l.id}
                    nome={l.name || 'Sem nome'}
                    nota={[quando ? `Indicado em ${quando}` : 'Indicado', aluno && `${aluno}${desde ? ` desde ${desde}` : ''}`].filter(Boolean).join(' · ')}
                  >
                    <span data-assunto={assunto} className="shrink-0 text-[14px] font-medium text-assunto-texto">{nome}</span>
                  </Pessoa>
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </div>
  );
}

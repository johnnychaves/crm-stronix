import { usePaginas } from '../../hooks/usePaginas.js';
import { Alerta, Selo, Vazio } from '../financeiro/pecas.jsx';
import { reaisTexto } from './criterios.js';
import { Lista, LinhaDaPessoa } from './PerfilLista.jsx';
import { Resumo } from './pecas.jsx';

// As quatro abas do perfil do consultor (plano de carreira, PR 4). Cada nome
// abre a ficha (LeadLink). As contas vêm prontas de src/lib/carreiraConsultor.js.
// A `chave` é o período: a lista volta à página 1 quando ele muda.
const TIPO = { nova: 'Matrícula', renovacao: 'Renovação', upgrade: 'Upgrade', retorno: 'Retorno' };
const dia = (d) => (d instanceof Date ? d.toLocaleDateString('pt-BR') : '—');

export function VendasTab({ vendas, chave }) {
  const { visiveis, listaRef, pe } = usePaginas(vendas.linhas, chave);
  return (
    <div className="flex flex-col gap-4">
      <Resumo
        numeros={[
          {
            rotulo: vendas.quantidade === 1 ? 'venda' : 'vendas', valor: vendas.quantidade,
            sub: `${vendas.matriculas} ${vendas.matriculas === 1 ? 'matrícula' : 'matrículas'} e ${vendas.renovacoes} ${vendas.renovacoes === 1 ? 'renovação' : 'renovações'}`,
          },
          { rotulo: 'valor dos contratos', valor: reaisTexto(vendas.total), sub: 'não o que entrou no caixa' },
        ]}
      />
      {vendas.linhas.length === 0 ? <Vazio>Nenhuma venda no período.</Vazio> : (
        <Lista rotulo="Vendas do período" listaRef={listaRef} pe={pe}>
          {visiveis.map(({ contrato, quando, tipo, valor }) => (
            <LinhaDaPessoa
              key={contrato.id}
              leadId={contrato.leadId}
              nome={contrato.leadName || 'Cliente sem nome'}
              sub={contrato.planName || 'Sem plano'}
              meio={`${TIPO[tipo] ?? 'Matrícula'}, ${dia(quando)}`}
              fim={<span className="text-[15px] font-semibold">{reaisTexto(valor)}</span>}
            />
          ))}
        </Lista>
      )}
    </div>
  );
}

const DESFECHO_RENOVACAO = {
  renew: { texto: 'Renovou', tom: 'bom' },
  wont: { texto: 'Não vai renovar', tom: 'ruim' },
  lapsed: { texto: 'Não renovou', tom: 'ruim' },
  pending: { texto: 'Na tolerância', tom: 'aberto' },
};
const A_VENCER = { texto: 'A vencer', tom: 'cinza' };

export function RenovacaoTab({ renovacao, chave }) {
  const { visiveis, listaRef, pe } = usePaginas(renovacao.linhas, chave);
  if (!renovacao.linhas.length) return <Vazio>Nenhum contrato da carteira vence no período.</Vazio>;
  return (
    <Lista rotulo="Contratos que vencem no período" listaRef={listaRef} pe={pe}>
      {visiveis.map(({ contract, outcome, aVencer }) => {
        const desfecho = aVencer && outcome === 'pending' ? A_VENCER : DESFECHO_RENOVACAO[outcome];
        return (
          <LinhaDaPessoa
            key={contract.id}
            leadId={contract.leadId}
            nome={contract.leadName || 'Cliente sem nome'}
            sub={contract.planName || 'Sem plano'}
            meio={`${aVencer ? 'Vence' : 'Venceu'} em ${dia(contract.plannedEndsAt)}`}
            fim={<Selo tom={desfecho?.tom}>{desfecho?.texto}</Selo>}
          />
        );
      })}
    </Lista>
  );
}

const DESFECHO_LEAD = {
  enrolled: { texto: 'Matriculou', tom: 'bom' },
  lost: { texto: 'Perdido', tom: 'cinza' },
  open: { texto: 'Em aberto', tom: 'cinza' },
};

export function ConversaoTab({ conversao, chave }) {
  const { visiveis, listaRef, pe } = usePaginas(conversao.linhas, chave);
  return (
    <div className="flex flex-col gap-4">
      {conversao.incompleto && <Alerta>Algum mês do período não carregou. Recarregue a página.</Alerta>}
      {conversao.linhas.length === 0 ? <Vazio>Nenhum lead cadastrado no período.</Vazio> : (
        <Lista rotulo="Leads do período" listaRef={listaRef} pe={pe}>
          {visiveis.map(({ lead, desfecho }) => (
            <LinhaDaPessoa
              key={lead.id}
              lead={lead}
              leadId={lead.id}
              nome={lead.name || 'Lead sem nome'}
              sub={String(lead.source || '').trim() || 'Sem origem'}
              meio={dia(lead.createdAt)}
              fim={<Selo tom={DESFECHO_LEAD[desfecho]?.tom}>{DESFECHO_LEAD[desfecho]?.texto}</Selo>}
            />
          ))}
        </Lista>
      )}
    </div>
  );
}

export function MetaDiariaTab({ metaDiaria, chave }) {
  const { visiveis, listaRef, pe } = usePaginas(metaDiaria.dias, chave);
  if (!metaDiaria.dias.length) return <Vazio>Nenhum dia de meta no período ainda.</Vazio>;
  return (
    <Lista rotulo="Dias de meta do período" listaRef={listaRef} pe={pe}>
      {visiveis.map((d) => (
        <li key={d.key} className="flex min-h-12 items-center justify-between gap-4 border-b border-border px-2 text-[15px] tabular-nums last:border-b-0">
          <span className="first-letter:uppercase">{d.inicio.toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: '2-digit' })}</span>
          <Selo tom={d.bateu ? 'bom' : 'cinza'}>{d.bateu ? 'Bateu' : 'Não bateu'}</Selo>
        </li>
      ))}
    </Lista>
  );
}

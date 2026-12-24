// A aba Recorrentes da tela Financeiro (STRONIX Pay, plano com recorrência):
// quem está no cartão todo mês, quem pede atenção e o que sai nos próximos 7
// dias. Só desenha: a leitura é da casca, e as contas são de
// src/lib/pay/recorrentesTela.js.
import { cn } from '../../lib/utils.js';
import { LeadLink } from '../../components/nav/AppLink.jsx';
import { brl, ddmm, plural } from '../../lib/financeiro/telaFinanceiro.js';
import { DIAS_DA_LISTA, resumoDaAtencao } from '../../lib/pay/recorrentesTela.js';
import { FaixaFinanceiro } from './FaixaFinanceiro.jsx';
import { BOTAO_PEQUENO, CARTAO } from './estilos.js';

const SELO = {
  vermelho: 'bg-rose-100 text-rose-800 dark:bg-rose-500/15 dark:text-rose-300',
  ambar: 'bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300',
};
const ACAO = { bloqueada: 'Mandar o link', recusada: 'Mandar o link', vencido: 'Trocar cartão', semCartao: 'Mandar o link', vencendo: 'Trocar cartão' };
const LINHA = 'flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-3';

function Bloco({ id, titulo, nota, vazio, children }) {
  return (
    <section aria-labelledby={id} className={cn(CARTAO, 'overflow-hidden')}>
      <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-border px-5 py-3">
        <h3 id={id} className="text-[14px] font-semibold">{titulo}</h3>
        {nota && <p className="text-[12.5px] text-muted-foreground">{nota}</p>}
      </div>
      {vazio ? <p className="px-5 py-6 text-[13.5px] text-muted-foreground">{vazio}</p> : <ul className="divide-y divide-border">{children}</ul>}
    </section>
  );
}

function Pessoa({ contrato, nome, detalhe }) {
  return (
    <div className="min-w-[200px] flex-1">
      <LeadLink leadId={contrato.leadId} className="rounded-md text-[14px] font-semibold outline-none hover:underline focus-visible:anel-foco">{nome}</LeadLink>
      <p className="text-[12.5px] text-muted-foreground">{contrato.planName || 'Contrato'} · {detalhe}</p>
    </div>
  );
}

// `painel` é o painelDosRecorrentes, ou null enquanto lê.
export function RecorrentesAba({ painel, erro = false, leadsById, podeLink = false, onAcao }) {
  if (erro) return <p className="px-1 py-6 text-[13px] text-rose-700 dark:text-rose-300">Não deu para ler as parcelas. Recarregue a página.</p>;
  if (!painel) return <p className="px-1 py-6 text-[13px] text-muted-foreground">Carregando os recorrentes…</p>;
  const { ligados, previsto, atencao, proximos } = painel;
  const nomeDe = (c) => leadsById.get(c.leadId)?.name || c.leadName || 'Cliente';
  return (
    <div className="flex flex-col gap-5">
      <FaixaFinanceiro numeros={[
        { key: 'ligados', label: 'Cobrança automática ligada', valor: String(ligados), sub: ligados === 1 ? 'aluno' : 'alunos' },
        { key: 'previsto', label: `Previsto para ${previsto.mes}`, valor: brl(previsto.centavos), sub: plural(previsto.qtd, 'cobrança', 'cobranças') },
        { key: 'atencao', label: 'Pedem atenção', valor: String(atencao.length), sub: resumoDaAtencao(atencao) },
      ]} />
      <Bloco id="recorrentes-atencao" titulo="Pedem atenção" vazio={atencao.length ? '' : 'Ninguém precisa de você agora.'}>
        {atencao.map((a) => (
          <li key={a.contrato.id} className={LINHA}>
            <Pessoa contrato={a.contrato} nome={nomeDe(a.contrato)} detalhe={a.texto} />
            <span className={cn('whitespace-nowrap rounded-full px-2.5 py-1 text-[12px] font-semibold', SELO[a.tipo === 'bloqueada' || a.tipo === 'vencido' ? 'vermelho' : 'ambar'])}>{a.selo}</span>
            <span className="num w-[92px] text-right text-[14px] font-semibold">{a.valorCentavos == null ? '—' : brl(a.valorCentavos)}</span>
            {podeLink && (
              <button type="button" onClick={() => onAcao({ tipo: 'cartao', leadId: a.contrato.leadId, contratoId: a.contrato.id, tituloId: null })} className={cn(BOTAO_PEQUENO, 'w-[118px] justify-center')}>
                {ACAO[a.tipo]}<span className="sr-only"> de {nomeDe(a.contrato)}</span>
              </button>
            )}
          </li>
        ))}
      </Bloco>
      <Bloco id="recorrentes-proximos" titulo={`Próximos ${DIAS_DA_LISTA} dias`} nota="O cartão é cobrado sozinho no dia." vazio={proximos.length ? '' : `Nenhuma cobrança nos próximos ${DIAS_DA_LISTA} dias.`}>
        {proximos.map((p) => (
          <li key={p.contrato.id} className={LINHA}>
            <span className="num w-[46px] text-[13.5px] font-semibold text-muted-foreground">{ddmm(p.dia)}</span>
            <Pessoa contrato={p.contrato} nome={nomeDe(p.contrato)} detalhe={p.tentativa > 1 ? `${p.rotulo}, ${p.tentativa}ª tentativa` : p.rotulo} />
            <span className="num text-[14px] font-semibold">{brl(p.valorCentavos)}</span>
          </li>
        ))}
      </Bloco>
    </div>
  );
}

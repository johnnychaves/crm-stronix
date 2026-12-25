// A aba Pagamentos do STRONIX Pay (só o gestor): tudo o que passou pela conta
// num mês, com a taxa, o que fica com a academia e quando cai. A recusa aparece
// e não soma; a devolução soma tirando. Só desenha.
import { useState } from 'react';
import { cn } from '../../lib/utils.js';
import { LIMITE_LISTA, ddmm } from '../../lib/financeiro/telaFinanceiro.js';
import { dinheiro, filtrosDoMes, linhasDoMes, nomeDaVia, oQuePagou, quemPagou, situacaoDaLinha, totaisDasLinhas } from '../../lib/pay/conta.js';
import { motivoDaRecusa } from '../../lib/pay/recorrencia.js';
import { nomeDoMes } from '../../lib/pay/recorrentesTela.js';
import { Aviso, Pilulas, QuemPagou, Selo } from './payPartes.jsx';
import { BOTAO_CONTORNO, CARTAO } from './estilos.js';

const TD = 'px-3 py-2.5 first:pl-5 last:pr-5';
const COLUNAS = [['Dia'], ['Aluno'], ['Veio por'], ['Pago', 1], ['Taxa', 1], ['Fica com você', 1], ['Situação']];

export function PayPagamentosAba({ conta, mapas }) {
  const [filtro, setFiltro] = useState('todos');
  const [limite, setLimite] = useState(LIMITE_LISTA);
  if (!conta) return <Aviso>Lendo os pagamentos na Stripe…</Aviso>;
  const todas = linhasDoMes(conta);
  const mes = nomeDoMes(conta.mes);
  if (!todas.length) {
    return <div className="rounded-2xl border border-dashed border-border bg-card px-6 py-10 text-center text-[13.5px] text-muted-foreground">Nenhum pagamento pelo STRONIX Pay em {mes}.</div>;
  }
  const filtros = filtrosDoMes(todas);
  // O filtro escolhido pode sumir quando o mês muda: aí vale o Tudo.
  const atual = filtros.find((f) => f.id === filtro) || filtros[0];
  const linhas = todas.filter(atual.cabe);
  const total = totaisDasLinhas(linhas);
  const visiveis = linhas.slice(0, limite);
  return (
    <section aria-label={`Pagamentos de ${mes}`} className={cn(CARTAO, 'overflow-hidden')}>
      <Pilulas rotulo="Filtrar os pagamentos" opcoes={filtros} valor={atual.id} onValor={(id) => { setFiltro(id); setLimite(LIMITE_LISTA); }} />
      <div className="overflow-x-auto overscroll-x-contain">
        <table className="w-full min-w-[840px] border-collapse text-[13.5px]">
          <caption className="sr-only">Pagamentos de {mes}, {atual.nome}</caption>
          <thead>
            <tr className="text-left text-[12px] text-muted-foreground">
              {COLUNAS.map(([t, dir]) => <th key={t} scope="col" className={cn('border-b border-border px-3 py-2 font-semibold first:pl-5 last:pr-5', dir && 'text-right')}>{t}</th>)}
            </tr>
          </thead>
          <tbody>
            {visiveis.map((l) => {
              const s = situacaoDaLinha(l);
              return (
                <tr key={l.id} className="border-b border-border">
                  <td className={cn(TD, 'num whitespace-nowrap text-muted-foreground')}>{ddmm(l.dia)}<div className="text-[12px]">{l.hora}</div></td>
                  <td className={TD}><QuemPagou linha={l} nome={quemPagou(l, mapas)} detalhe={oQuePagou(l, mapas)} /></td>
                  <td className={cn(TD, 'whitespace-nowrap')}>{l.via ? nomeDaVia(l.via) : '—'}{l.forma && <div className="text-[12.5px] text-muted-foreground">{l.forma}</div>}</td>
                  <td className={cn(TD, 'num whitespace-nowrap text-right', l.recusado && 'text-muted-foreground line-through')}>{dinheiro(l.valorCentavos)}</td>
                  <td className={cn(TD, 'num whitespace-nowrap text-right text-muted-foreground')}>{l.taxaCentavos ? dinheiro(l.taxaCentavos) : '—'}</td>
                  <td className={cn(TD, 'num whitespace-nowrap text-right font-semibold')}>{l.recusado ? '—' : dinheiro(l.liquidoCentavos)}</td>
                  <td className={TD}><Selo tom={s.tom}>{s.texto}</Selo>{l.recusado && <div className="mt-1 text-[12px] text-muted-foreground">{motivoDaRecusa(l.motivo)}</div>}</td>
                </tr>
              );
            })}
          </tbody>
          {total.qtd > 0 && (
            <tfoot>
              <tr className="bg-muted/60 font-semibold">
                <th scope="row" colSpan={3} className={cn(TD, 'py-3 text-left font-semibold')}>Total de {mes}</th>
                {[total.valorCentavos, total.taxaCentavos, total.liquidoCentavos].map((v, i) => <td key={COLUNAS[i + 3][0]} className={cn(TD, 'num whitespace-nowrap text-right')}>{dinheiro(v)}</td>)}
                <td />
              </tr>
            </tfoot>
          )}
        </table>
      </div>
      {linhas.length > limite && (
        <div className="border-t border-border px-5 py-3 text-center">
          <button type="button" onClick={() => setLimite((n) => n + LIMITE_LISTA)} className={BOTAO_CONTORNO}>Mostrar mais</button>
        </div>
      )}
    </section>
  );
}

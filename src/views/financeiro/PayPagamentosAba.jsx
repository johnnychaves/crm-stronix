// A aba Pagamentos do STRONIX Pay (só o gestor): tudo o que passou pela conta
// num mês, com a taxa, o que fica com a academia e quando cai. A recusa aparece
// e não soma; a devolução soma tirando. O Devolver abre a janela da devolução,
// e `onDevolver(linha, motivo)` pede ao servidor.
import { useRef, useState } from 'react';
import { DevolverPagamentoModal } from '../../modals/DevolverPagamentoModal.jsx';
import { cn } from '../../lib/utils.js';
import { LIMITE_LISTA, ddmm } from '../../lib/financeiro/telaFinanceiro.js';
import { devolucaoDaLinha, dinheiro, filtrosDoMes, linhasDoMes, nomeDaVia, oQuePagou, quemPagou, situacaoDaLinha, totaisDasLinhas } from '../../lib/pay/conta.js';
import { motivoDaRecusa } from '../../lib/pay/recorrencia.js';
import { nomeDoMes } from '../../lib/pay/recorrentesTela.js';
import { MarcaDoFit } from '../../components/financeiro/MarcaDoFit.jsx';
import { Button } from '../../components/gestao/button.jsx';
import { DINHEIRO, LINHA_DA_TABELA, NO_CELULAR, SO_LARGO, TD, TH } from './aparencia.js';
import { Aviso, Pessoa, Pilulas, Selo, Tabela, Vazio } from './pecas.jsx';

const COLUNAS = [['Dia', 0, 1], ['Aluno'], ['Veio por', 0, 1], ['Pago', 1, 1], ['Taxa', 1, 1], ['Fica com você', 1], ['Situação', 0, 1], ['Ações']];

export function PayPagamentosAba({ conta, mapas, onDevolver }) {
  const [filtro, setFiltro] = useState('todos');
  const [limite, setLimite] = useState(LIMITE_LISTA);
  const [devolvendo, setDevolvendo] = useState(null);
  const botaoRef = useRef(null);
  if (!conta) return <Aviso>Lendo os pagamentos na Stripe…</Aviso>;
  const todas = linhasDoMes(conta);
  const mes = nomeDoMes(conta.mes);
  if (!todas.length) {
    return <Vazio>Nenhum pagamento pelo STRONIX Pay em {mes}.</Vazio>;
  }
  const filtros = filtrosDoMes(todas);
  // O filtro escolhido pode sumir quando o mês muda: aí vale o Tudo.
  const atual = filtros.find((f) => f.id === filtro) || filtros[0];
  const linhas = todas.filter(atual.cabe);
  const total = totaisDasLinhas(linhas);
  const visiveis = linhas.slice(0, limite);
  return (
    <section id="pagamentos-do-mes" tabIndex={-1} aria-label={`Pagamentos de ${mes}`} className="outline-none">
      <Pilulas rotulo="Filtrar os pagamentos" opcoes={filtros} valor={atual.id} onValor={(id) => { setFiltro(id); setLimite(LIMITE_LISTA); }} />
      <div className="mt-4">
        <Tabela legenda={`Pagamentos de ${mes}, ${atual.nome}`} minimo="@3xl:min-w-[940px]">
          <thead>
            <tr>
              {COLUNAS.map(([t, dir, largo]) => <th key={t} scope="col" className={cn(TH, dir && 'text-right', largo && SO_LARGO)}>{t === 'Ações' ? <span className="sr-only">{t}</span> : t}</th>)}
            </tr>
          </thead>
          <tbody>
            {visiveis.map((l) => {
              const s = situacaoDaLinha(l);
              const devolucao = devolucaoDaLinha(l);
              const quem = quemPagou(l, mapas);
              return (
                <tr key={l.id} className={LINHA_DA_TABELA}>
                  <td className={cn(TD, SO_LARGO, 'whitespace-nowrap text-muted-foreground tabular-nums')}>{ddmm(l.dia)}<div className="text-[13px]">{l.hora}</div></td>
                  <td className={TD}><Pessoa lead={mapas.leadsById.get(l.leadId)} leadId={l.leadId} nome={quem} marca={l.via === 'fit' && !l.leadId ? <MarcaDoFit /> : null}>{oQuePagou(l, mapas)}<span className={NO_CELULAR}>{ddmm(l.dia)} · {s.texto}</span></Pessoa></td>
                  <td className={cn(TD, SO_LARGO, 'whitespace-nowrap')}>{l.via ? nomeDaVia(l.via) : '—'}{l.forma && <div className="text-muted-foreground">{l.forma}</div>}</td>
                  <td className={cn(TD, DINHEIRO, SO_LARGO, l.recusado && 'text-muted-foreground line-through')}>{dinheiro(l.valorCentavos)}</td>
                  <td className={cn(TD, DINHEIRO, SO_LARGO, 'text-muted-foreground')}>{l.taxaCentavos ? dinheiro(l.taxaCentavos) : '—'}</td>
                  <td className={cn(TD, DINHEIRO, 'text-[15px] font-semibold')}>{l.recusado ? '—' : dinheiro(l.liquidoCentavos)}</td>
                  <td className={cn(TD, SO_LARGO)}><Selo tom={s.tom}>{s.texto}</Selo>{l.recusado && <div className="mt-1 text-[13px] text-muted-foreground">{motivoDaRecusa(l.motivo)}</div>}</td>
                  <td className={cn(TD, 'text-right')}>
                    {devolucao && (
                      <Button variant="ghost" onClick={(e) => { botaoRef.current = e.currentTarget; setDevolvendo({ linha: l, nome: quem, detalhe: oQuePagou(l, mapas) }); }} aria-label={`${devolucao === 'terminar' ? 'Acertar a parcela' : 'Devolver o pagamento'} de ${quem}`}>
                        {devolucao === 'terminar' ? 'Acertar parcela' : 'Devolver'}
                      </Button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
          {total.qtd > 0 && (
            <tfoot>
              <tr className="border-t border-border text-[15px] font-semibold">
                <td className={SO_LARGO} />
                <th scope="row" className={cn(TD, 'py-3 text-left text-[15px] font-semibold')}>Total de {mes}</th>
                <td className={SO_LARGO} />
                {[total.valorCentavos, total.taxaCentavos, total.liquidoCentavos].map((v, i) => <td key={COLUNAS[i + 3][0]} className={cn(TD, DINHEIRO, i < 2 && SO_LARGO, 'text-[15px]')}>{dinheiro(v)}</td>)}
                <td className={SO_LARGO} />
                <td />
              </tr>
            </tfoot>
          )}
        </Tabela>
      </div>
      {linhas.length > limite && <div className="mt-4 flex justify-center"><Button size="lg" variant="secondary" onClick={() => setLimite((n) => n + LIMITE_LISTA)}>Mostrar mais</Button></div>}
      {devolvendo && (
        <DevolverPagamentoModal
          {...devolvendo}
          livreCentavos={conta.saldo?.livreCentavos ?? null}
          onConfirmar={(motivo) => onDevolver(devolvendo.linha, motivo)}
          onClose={() => { setDevolvendo(null); (botaoRef.current?.isConnected ? botaoRef.current : document.getElementById('pagamentos-do-mes'))?.focus(); }}
        />
      )}
    </section>
  );
}

// A aba Recorrentes da tela Financeiro (STRONIX Pay, plano com recorrência):
// quem pede atenção, o que sai do cartão em cada um dos próximos 12 meses e
// todos os alunos no cartão todo mês. Só desenha: a leitura é da casca, e as
// contas são de src/lib/pay/recorrentesTela.js.
import { useState } from 'react';
import { cn } from '../../lib/utils.js';
import { LeadLink } from '../../components/nav/AppLink.jsx';
import { brl, ddmm, plural } from '../../lib/financeiro/telaFinanceiro.js';
import { FILTROS_DOS_RECORRENTES, nomeDoMes, resumoDaAtencao } from '../../lib/pay/recorrentesTela.js';
import { FaixaFinanceiro } from './FaixaFinanceiro.jsx';
import { Aviso, Bloco, Colunas, Pilulas, Selo } from './payPartes.jsx';
import { BOTAO_PEQUENO, CARTAO, COR_DA_PARTE } from './estilos.js';

const ACAO = { bloqueada: 'Mandar o link', recusada: 'Mandar o link', vencido: 'Trocar cartão', semCartao: 'Mandar o link', vencendo: 'Trocar cartão' };
const GRAVE = ['bloqueada', 'recusada', 'vencido'];
const TD = 'px-3 py-2.5 first:pl-5 last:pr-5';
const NOME = 'rounded-md font-semibold outline-none hover:underline focus-visible:anel-foco';

// Também no Resumo, onde junta os pagamentos que ninguém conferiu (`conferir`).
export function PedemAtencao({ atencao, conferir = 0, nomeDe, podeLink = false, estreito = false, onAcao, onConferir }) {
  const vazio = !atencao?.length && !conferir;
  return (
    <Bloco id="pay-atencao" titulo="Pedem atenção">
      {!atencao && !conferir ? <p className="px-5 py-6 text-[13.5px] text-muted-foreground">Carregando…</p>
        : vazio ? <p className="px-5 py-6 text-[13.5px] text-muted-foreground">Ninguém precisa de você agora.</p> : (
          <ul className="divide-y divide-border">
            {conferir > 0 && (
              <li className="flex flex-wrap items-center gap-x-3 gap-y-2 px-5 py-3 text-[13.5px]">
                <div className="min-w-[180px] flex-1">
                  <p className="font-semibold">{plural(conferir, 'pagamento para conferir', 'pagamentos para conferir')}</p>
                  <p className="text-[12.5px] text-muted-foreground">O aluno pagou, mas a parcela não ficou paga sozinha.</p>
                </div>
                <Selo tom="rosa">A conferir</Selo>
                <button type="button" onClick={onConferir} className={cn(BOTAO_PEQUENO, 'w-[118px] justify-center')}>Ver em Links</button>
              </li>
            )}
            {(atencao || []).map((a) => (
              <li key={a.contrato.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 px-5 py-3 text-[13.5px]">
                <div className="min-w-[180px] flex-1">
                  <LeadLink leadId={a.contrato.leadId} className={NOME}>{nomeDe(a.contrato)}</LeadLink>
                  <p className="text-[12.5px] text-muted-foreground">{estreito ? a.texto : `${a.contrato.planName || 'Contrato'} · ${a.texto}`}</p>
                </div>
                <Selo tom={GRAVE.includes(a.tipo) ? 'rosa' : 'ambar'}>{a.selo}</Selo>
                {podeLink && (
                  <button type="button" onClick={() => onAcao({ tipo: 'cartao', leadId: a.contrato.leadId, contratoId: a.contrato.id, tituloId: null })} className={cn(BOTAO_PEQUENO, 'w-[118px] justify-center')}>
                    {ACAO[a.tipo]}<span className="sr-only"> de {nomeDe(a.contrato)}</span>
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
    </Bloco>
  );
}

const LEGENDA = ['Parcelas já contratadas', 'Se o plano renovar, pelo valor de hoje'];

function ProximosMeses({ meses, nomeDe }) {
  // Abre no mês que vem: o que falta deste mês costuma ser pouco.
  const [mes, setMes] = useState(meses[1].mes);
  const m = meses.find((x) => x.mes === mes) || meses[1];
  const total = m.certoCentavos + m.renovaCentavos;
  const temRenovacao = meses.some((x) => x.renovaCentavos > 0);
  return (
    <Bloco id="recorrentes-meses" titulo="Próximas cobranças" nota="O cartão é cobrado sozinho no dia. Toque num mês para ver quem.">
      {temRenovacao && (
        <div className="flex flex-wrap gap-x-5 gap-y-1 px-5 pt-3 text-[12.5px] text-muted-foreground">
          {LEGENDA.map((t, i) => <span key={t} className="flex items-center gap-1.5"><span aria-hidden="true" className={cn('size-2.5 rounded-[3px]', COR_DA_PARTE[i])} />{t}</span>)}
        </div>
      )}
      <Colunas
        rotulo="Cobranças de cada mês"
        escolhida={m.mes}
        onEscolher={setMes}
        dados={meses.map((x) => ({ id: x.mes, rotulo: nomeDoMes(x.mes).slice(0, 3), texto: `${nomeDoMes(x.mes)} de ${x.mes.slice(0, 4)}, ${brl(x.certoCentavos + x.renovaCentavos)}`, partes: [x.certoCentavos, x.renovaCentavos] }))}
      />
      <p className="flex justify-between gap-3 border-t border-border bg-muted/60 px-5 py-2 text-[12.5px] font-semibold text-muted-foreground">
        <span>{nomeDoMes(m.mes).replace(/^./, (c) => c.toUpperCase())} de {m.mes.slice(0, 4)}</span>
        <span className="num">{plural(m.itens.length, 'cobrança', 'cobranças')}, {brl(total)}</span>
      </p>
      {m.itens.length === 0 ? <p className="px-5 py-5 text-[13.5px] text-muted-foreground">Nenhuma cobrança neste mês.</p> : (
        <ul className="grid gap-x-8 px-5 sm:grid-cols-2">
          {m.itens.map((x) => (
            <li key={x.id} className="flex items-center gap-3 border-b border-border py-2.5 text-[13.5px]">
              <span className="num w-[42px] flex-none font-semibold text-muted-foreground">{ddmm(x.dia)}</span>
              <div className="min-w-0">
                <LeadLink leadId={x.contrato.leadId} className={NOME}>{nomeDe(x.contrato)}</LeadLink>
                <p className="text-[12.5px] text-muted-foreground">{x.contrato.planName || 'Contrato'}, {x.rotulo}</p>
              </div>
              <span className="num ml-auto whitespace-nowrap font-semibold">{brl(x.valorCentavos)}</span>
            </li>
          ))}
        </ul>
      )}
    </Bloco>
  );
}

function Todos({ lista, nomeDe }) {
  const [filtro, setFiltro] = useState('todos');
  const filtros = FILTROS_DOS_RECORRENTES.map((f) => ({ ...f, qtd: lista.filter(f.cabe).length })).filter((f) => f.id === 'todos' || f.qtd);
  const atual = filtros.find((f) => f.id === filtro) || filtros[0];
  return (
    <section aria-labelledby="recorrentes-todos" className={cn(CARTAO, 'overflow-hidden')}>
      <h3 id="recorrentes-todos" className="px-5 pt-3 text-[14px] font-semibold">Todos os recorrentes</h3>
      <Pilulas rotulo="Filtrar os recorrentes" opcoes={filtros} valor={atual.id} onValor={setFiltro} />
      <div className="overflow-x-auto overscroll-x-contain">
        <table className="w-full min-w-[860px] border-collapse text-[13.5px]">
          <caption className="sr-only">Alunos no cartão todo mês, {atual.nome}</caption>
          <thead>
            <tr className="text-left text-[12px] text-muted-foreground">
              {['Aluno', 'Cartão', 'Já pagou', 'Próxima cobrança', 'Valor', 'No fim do plano', 'Situação'].map((t) => <th key={t} scope="col" className={cn('border-b border-border px-3 py-2 font-semibold first:pl-5 last:pr-5', t === 'Valor' && 'text-right')}>{t}</th>)}
            </tr>
          </thead>
          <tbody>
            {lista.filter(atual.cabe).map((r) => (
              <tr key={r.contrato.id} className="border-b border-border last:border-b-0">
                <td className={TD}>
                  <LeadLink leadId={r.contrato.leadId} className={NOME}>{nomeDe(r.contrato)}</LeadLink>
                  <div className="text-[12.5px] text-muted-foreground">{r.contrato.planName || 'Contrato'}</div>
                </td>
                <td className={cn(TD, 'num whitespace-nowrap text-muted-foreground')}>{r.cartao || '—'}</td>
                <td className={cn(TD, 'num whitespace-nowrap')}>
                  {r.pagas} de {r.total}
                  <div aria-hidden="true" className="mt-1 h-1.5 w-16 rounded-full bg-muted"><div className="h-1.5 rounded-full bg-brand-600 dark:bg-brand-500" style={{ width: `${r.total ? (r.pagas / r.total) * 100 : 0}%` }} /></div>
                </td>
                <td className={cn(TD, 'num whitespace-nowrap')}>{ddmm(r.proximaEm) || '—'}</td>
                <td className={cn(TD, 'num whitespace-nowrap text-right font-semibold')}>{r.valorCentavos == null ? '—' : brl(r.valorCentavos)}</td>
                <td className={cn(TD, 'whitespace-nowrap text-muted-foreground')}>{r.fim}</td>
                <td className={TD}><Selo tom={r.selo.tom}>{r.selo.texto}</Selo></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

// `painel` é o painelDosRecorrentes com os `meses`, a `lista` e o `falta` da
// casca, ou null enquanto lê.
export function RecorrentesAba({ painel, erro = false, leadsById, podeLink = false, onAcao }) {
  if (erro) return <Aviso erro>Não deu para ler as parcelas. Recarregue a página.</Aviso>;
  if (!painel) return <Aviso>Carregando os recorrentes…</Aviso>;
  const { ligados, atencao, meses, lista, faltaCentavos } = painel;
  const nomeDe = (c) => leadsById.get(c.leadId)?.name || c.leadName || 'Cliente';
  if (!lista.length) {
    return <div className="rounded-2xl border border-dashed border-border bg-card px-6 py-10 text-center text-[13.5px] text-muted-foreground">Nenhum aluno no plano com recorrência ainda. Venda um plano do tipo Com recorrência para cobrar no cartão todo mês.</div>;
  }
  return (
    <div className="flex flex-col gap-5">
      <FaixaFinanceiro numeros={[
        { key: 'ligados', label: 'Cobrança automática ligada', valor: String(ligados), sub: `${ligados === 1 ? 'aluno' : 'alunos'}. ${resumoDaAtencao(atencao)}` },
        { key: 'previsto', label: `Vai sair do cartão em ${nomeDoMes(meses[1].mes)}`, valor: brl(meses[1].certoCentavos), sub: plural(meses[1].itens.filter((x) => !x.renova).length, 'cobrança', 'cobranças') },
        { key: 'falta', label: 'Já contratado daqui para a frente', valor: brl(faltaCentavos), sub: 'Tudo o que falta cobrar' },
      ]} />
      {atencao.length > 0 && <PedemAtencao atencao={atencao} nomeDe={nomeDe} podeLink={podeLink} onAcao={onAcao} />}
      <ProximosMeses meses={meses} nomeDe={nomeDe} />
      <Todos lista={lista} nomeDe={nomeDe} />
    </div>
  );
}

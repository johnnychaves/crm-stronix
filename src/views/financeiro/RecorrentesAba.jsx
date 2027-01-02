// A aba Recorrentes da tela Financeiro (STRONIX Pay, plano com recorrência):
// quem pede atenção, o que sai do cartão em cada um dos próximos 12 meses e
// todos os alunos no cartão todo mês. Só desenha: a leitura é da casca, e as
// contas são de src/lib/pay/recorrentesTela.js.
import { useState } from 'react';
import { Button } from '../../components/gestao/button.jsx';
import { cn } from '../../lib/utils.js';
import { brl, ddmm, plural } from '../../lib/financeiro/telaFinanceiro.js';
import { dinheiro } from '../../lib/pay/conta.js';
import { FILTROS_DOS_RECORRENTES, nomeDoMes, resumoDaAtencao } from '../../lib/pay/recorrentesTela.js';
import { COR_DA_PARTE, DINHEIRO, LINHA_DA_TABELA, NOTA, TD, TH } from './aparencia.js';
import { Aviso, Bloco, Colunas, DiaDaLista, Numeros, Pessoa, Pilulas, Selo, Tabela, Vazio } from './pecas.jsx';

const ACAO = { bloqueada: 'Mandar o link', recusada: 'Mandar o link', vencido: 'Trocar cartão', semCartao: 'Mandar o link', vencendo: 'Trocar cartão' };
const GRAVE = ['bloqueada', 'recusada', 'vencido'];
const SEM_FOTOS = new Map();

// Também no Resumo, onde junta os pagamentos que ninguém conferiu (`conferir`).
export function PedemAtencao({ atencao, conferir = 0, nomeDe, leadsById = SEM_FOTOS, podeLink = false, estreito = false, onAcao, onConferir }) {
  const vazio = !atencao?.length && !conferir;
  const linha = 'flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-border py-3 last:border-b-0';
  return (
    <Bloco id="pay-atencao" titulo="Pedem atenção">
      {!atencao && !conferir ? <p className={cn(NOTA, 'py-4')}>Carregando…</p>
        : vazio ? <p className={cn(NOTA, 'py-4')}>Ninguém precisa de você agora.</p> : (
          <ul className="mt-1">
            {conferir > 0 && (
              <li className={linha}>
                <div className="min-w-[200px] flex-1">
                  <p className="text-[15px] font-semibold">{plural(conferir, 'pagamento para conferir', 'pagamentos para conferir')}</p>
                  <p className={NOTA}>O aluno pagou, mas a parcela não ficou paga sozinha.</p>
                </div>
                <Selo tom="ruim">A conferir</Selo>
                <Button variant="secondary" className="min-w-[116px]" onClick={onConferir}>Ver em Links</Button>
              </li>
            )}
            {(atencao || []).map((a) => (
              <li key={a.contrato.id} className={linha}>
                <div className="min-w-[200px] flex-1">
                  <Pessoa lead={leadsById.get(a.contrato.leadId)} leadId={a.contrato.leadId} nome={nomeDe(a.contrato)}>{estreito ? a.texto : `${a.contrato.planName || 'Contrato'} · ${a.texto}`}</Pessoa>
                </div>
                <Selo tom={GRAVE.includes(a.tipo) ? 'ruim' : 'ambar'}>{a.selo}</Selo>
                {podeLink && (
                  <Button variant="secondary" className="min-w-[116px]" onClick={() => onAcao({ tipo: 'cartao', leadId: a.contrato.leadId, contratoId: a.contrato.id, tituloId: null })}>
                    {ACAO[a.tipo]}<span className="sr-only"> de {nomeDe(a.contrato)}</span>
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
    </Bloco>
  );
}

const LEGENDA = ['Parcelas já contratadas', 'Se o plano renovar, pelo valor de hoje'];

function ProximosMeses({ meses, nomeDe, leadsById }) {
  // Abre no mês que vem: o que falta deste mês costuma ser pouco.
  const [mes, setMes] = useState(meses[1].mes);
  const m = meses.find((x) => x.mes === mes) || meses[1];
  const total = m.certoCentavos + m.renovaCentavos;
  const temRenovacao = meses.some((x) => x.renovaCentavos > 0);
  return (
    <Bloco id="recorrentes-meses" titulo="Próximas cobranças" nota="O cartão é cobrado sozinho no dia. Toque num mês para ver quem.">
      {temRenovacao && (
        <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-[14px] text-muted-foreground">
          {LEGENDA.map((t, i) => <span key={t} className="flex items-center gap-1.5"><span aria-hidden="true" className={cn('size-2.5 rounded-full', COR_DA_PARTE[i])} />{t}</span>)}
        </div>
      )}
      <Colunas
        rotulo="Cobranças de cada mês"
        valorTexto={dinheiro}
        escolhida={m.mes}
        onEscolher={setMes}
        dados={meses.map((x) => ({ id: x.mes, rotulo: nomeDoMes(x.mes).slice(0, 3), texto: `${nomeDoMes(x.mes)} de ${x.mes.slice(0, 4)}, ${brl(x.certoCentavos + x.renovaCentavos)}`, partes: [x.certoCentavos, x.renovaCentavos] }))}
      />
      <DiaDaLista className="pt-3" total={`${plural(m.itens.length, 'cobrança', 'cobranças')}, ${brl(total)}`}>{nomeDoMes(m.mes).replace(/^./, (c) => c.toUpperCase())} de {m.mes.slice(0, 4)}</DiaDaLista>
      {m.itens.length === 0 ? <p className={cn(NOTA, 'py-4')}>Nenhuma cobrança neste mês.</p> : (
        <ul className="grid gap-x-12 @3xl:grid-cols-2">
          {m.itens.map((x) => (
            <li key={x.id} className="flex items-center gap-3 border-b border-border py-2.5">
              <span className="w-[42px] flex-none text-[14px] text-muted-foreground tabular-nums">{ddmm(x.dia)}</span>
              <Pessoa lead={leadsById.get(x.contrato.leadId)} leadId={x.contrato.leadId} nome={nomeDe(x.contrato)}>{x.contrato.planName || 'Contrato'}, {x.rotulo}</Pessoa>
              <span className="ml-auto text-[15px] font-semibold whitespace-nowrap tabular-nums">{brl(x.valorCentavos)}</span>
            </li>
          ))}
        </ul>
      )}
    </Bloco>
  );
}

function Todos({ lista, nomeDe, leadsById }) {
  const [filtro, setFiltro] = useState('todos');
  const filtros = FILTROS_DOS_RECORRENTES.map((f) => ({ ...f, qtd: lista.filter(f.cabe).length })).filter((f) => f.id === 'todos' || f.qtd);
  const atual = filtros.find((f) => f.id === filtro) || filtros[0];
  return (
    <Bloco id="recorrentes-todos" titulo="Todos os recorrentes" acao={<Pilulas rotulo="Filtrar os recorrentes" opcoes={filtros} valor={atual.id} onValor={setFiltro} />}>
      <div className="mt-2">
        <Tabela legenda={`Alunos no cartão todo mês, ${atual.nome}`} minimo="min-w-[920px]">
          <thead>
            <tr>
              {['Aluno', 'Cartão', 'Já pagou', 'Próxima cobrança', 'Valor', 'No fim do plano', 'Situação'].map((t) => <th key={t} scope="col" className={cn(TH, t === 'Valor' && 'text-right')}>{t}</th>)}
            </tr>
          </thead>
          <tbody>
            {lista.filter(atual.cabe).map((r) => (
              <tr key={r.contrato.id} className={LINHA_DA_TABELA}>
                <td className={TD}><Pessoa lead={leadsById.get(r.contrato.leadId)} leadId={r.contrato.leadId} nome={nomeDe(r.contrato)}>{r.contrato.planName || 'Contrato'}</Pessoa></td>
                <td className={cn(TD, 'whitespace-nowrap text-muted-foreground tabular-nums')}>{r.cartao || '—'}</td>
                <td className={cn(TD, 'whitespace-nowrap tabular-nums')}>
                  {r.pagas} de {r.total}
                  <div aria-hidden="true" className="mt-1 h-1.5 w-16 overflow-hidden rounded-full bg-foreground/[.07]"><div className="h-full rounded-full bg-assunto" style={{ width: `${r.total ? (r.pagas / r.total) * 100 : 0}%` }} /></div>
                </td>
                <td className={cn(TD, 'whitespace-nowrap tabular-nums')}>{ddmm(r.proximaEm) || '—'}</td>
                <td className={cn(TD, DINHEIRO, 'text-[15px] font-semibold')}>{r.valorCentavos == null ? '—' : brl(r.valorCentavos)}</td>
                <td className={cn(TD, 'whitespace-nowrap text-muted-foreground')}>{r.fim}</td>
                <td className={TD}><Selo tom={r.selo.tom}>{r.selo.texto}</Selo></td>
              </tr>
            ))}
          </tbody>
        </Tabela>
      </div>
    </Bloco>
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
    return <Vazio titulo="Nenhum aluno no plano com recorrência ainda">Venda um plano do tipo Com recorrência para cobrar no cartão todo mês.</Vazio>;
  }
  return (
    <div className="flex flex-col gap-9">
      <Numeros numeros={[
        { key: 'ligados', icone: 'repete', label: 'Cobrança automática ligada', valor: String(ligados), sub: `${ligados === 1 ? 'aluno' : 'alunos'}. ${resumoDaAtencao(atencao)}` },
        { key: 'previsto', icone: 'depois', label: `Vai sair do cartão em ${nomeDoMes(meses[1].mes)}`, valor: brl(meses[1].certoCentavos), sub: plural(meses[1].itens.filter((x) => !x.renova).length, 'cobrança', 'cobranças') },
        { key: 'falta', label: 'Já contratado daqui para a frente', valor: brl(faltaCentavos), sub: 'Tudo o que falta cobrar', icone: 'contrato' },
      ]} />
      {atencao.length > 0 && <PedemAtencao atencao={atencao} nomeDe={nomeDe} leadsById={leadsById} podeLink={podeLink} onAcao={onAcao} />}
      <ProximosMeses meses={meses} nomeDe={nomeDe} leadsById={leadsById} />
      <Todos lista={lista} nomeDe={nomeDe} leadsById={leadsById} />
    </div>
  );
}

// A aba Vendas da tela Financeiro (spec 2026-12-02-financeiro-vendas; mockup
// desenho A): os três números, a barra "De onde veio" por tipo e a lista
// agrupada por dia. Só desenha: a conta é a de vendasDoPeriodo (vendas.js),
// feita pela FinanceiroView. A cor de cada tipo só reforça; o texto diz o tipo.
import { cn } from '../../lib/utils.js';
import { brl, plural } from '../../lib/financeiro/telaFinanceiro.js';
import { PERIODOS_VENDAS, PERIODO_DAS_VENDAS, TIPOS_VENDA } from '../../lib/financeiro/vendas.js';
import { MarcaDoFit } from '../../components/financeiro/MarcaDoFit.jsx';
import { PeriodoFiltro } from './filtros.jsx';
import { DINHEIRO, LINHA_DA_TABELA, NO_CELULAR, SO_LARGO, TD } from './aparencia.js';
import { Alerta, Aviso, Bloco, DiaDaLista, Numeros, Pessoa, Tabela, Vazio } from './pecas.jsx';

// O tipo não é situação, então fica fora do verde, do amarelo e do vermelho.
const COR = Object.freeze({ nova: 'azul', renovacao: 'ciano', upgrade: 'roxo', retorno: 'rosa', avulsa: 'neutro', fit: 'laranja' });
const ROTULO_ATALHO = Object.freeze({ hoje: 'Hoje', semana: 'Esta semana', mes: 'Este mês', 'mes-passado': 'Mês passado' });
const ATALHOS = PERIODOS_VENDAS.map((key) => ({ key, label: ROTULO_ATALHO[key] }));
const ROTULO_TIPO = Object.freeze(Object.fromEntries(TIPOS_VENDA.map((t) => [t.tipo, t.rotulo])));

const Tipo = ({ tipo }) => (
  <span data-assunto={COR[tipo]} className="inline-flex items-center gap-2 whitespace-nowrap">
    {tipo === 'fit' ? <MarcaDoFit className="h-3.5" /> : <i aria-hidden="true" className="size-2 rounded-full bg-assunto" />}{ROTULO_TIPO[tipo]}
  </span>
);

export function VendasAba({ vendas, erro = false, janela, onPeriodo, onIntervalo, leadsById }) {
  return (
    <div className="flex flex-col gap-5">
      <div><PeriodoFiltro rotulo="Vendido" janela={janela} atalhos={ATALHOS} padrao={PERIODO_DAS_VENDAS} onPeriodo={onPeriodo} onIntervalo={onIntervalo} /></div>
      {erro && <Alerta>Não deu para ler as avulsas e os pagamentos. Recarregue a página.</Alerta>}
      {vendas == null && <Aviso>Carregando as vendas…</Aviso>}
      {vendas && (
        <>
          <Numeros numeros={[
            {
              key: 'total', label: 'Vendido no período', valor: brl(vendas.total.centavos),
              sub: `${plural(vendas.total.qtd, 'venda', 'vendas')}${vendas.canceladosCentavos > 0 ? ` · ${brl(vendas.canceladosCentavos)} cancelados depois` : ''}`,
            },
            { key: 'contratos', icone: 'contrato', label: 'Contratos', valor: brl(vendas.contratos.centavos), sub: plural(vendas.contratos.qtd, 'venda de plano', 'vendas de plano') },
            { key: 'avulsas', icone: 'avulsa', label: 'Avulsas', valor: brl(vendas.avulsas.centavos), sub: plural(vendas.avulsas.qtd, 'cobrança lançada', 'cobranças lançadas') },
            vendas.fit.qtd > 0 && { key: 'fit', label: 'STRONIX Fit', marca: <MarcaDoFit />, valor: brl(vendas.fit.centavos), sub: plural(vendas.fit.qtd, 'mensalidade paga', 'mensalidades pagas') },
          ].filter(Boolean)} />

          {vendas.dias.length === 0 && <Vazio>{janela.tipo === 'hoje' ? 'Nada vendido hoje ainda.' : 'Nada vendido neste período.'}</Vazio>}

          {vendas.dias.length > 0 && (
            <>
              <Bloco id="vendas-origem" titulo="De onde veio" className="mt-3">
                <div aria-hidden="true" className="mt-2 flex h-2.5 gap-[3px] overflow-hidden rounded-full">
                  {vendas.porTipo.filter((t) => t.centavos > 0).map((t) => <i key={t.tipo} data-assunto={COR[t.tipo]} className="block h-full min-w-1.5 bg-assunto" style={{ flex: `${t.centavos} 1 0px` }} />)}
                </div>
                <ul className="mt-3 flex flex-wrap gap-x-7 gap-y-2 text-[14px]">
                  {vendas.porTipo.map((t) => <li key={t.tipo}><Tipo tipo={t.tipo} /><span className="block font-semibold tabular-nums">{brl(t.centavos)}<span className="font-normal text-muted-foreground"> em {t.qtd}</span></span></li>)}
                </ul>
              </Bloco>

              <section aria-label="Vendas por dia">
                {vendas.dias.map((d) => (
                  <div key={d.dia}>
                    <DiaDaLista total={brl(d.centavos)}>{d.rotulo}</DiaDaLista>
                    {/* Larguras fixas: cada dia é uma tabela, e sem elas as colunas de um dia não se alinham com as do outro. */}
                    <Tabela legenda={`Vendas de ${d.rotulo}`} className="table-fixed" minimo="">
                      <colgroup><col />{[150, 170, 140].map((w) => <col key={w} className={SO_LARGO} style={{ width: w }} />)}<col className="w-[116px]" /></colgroup>
                      <thead className="sr-only"><tr><th scope="col">Cliente</th>{['Tipo', 'Vendeu', 'Pagamento'].map((t) => <th key={t} scope="col" className={SO_LARGO}>{t}</th>)}<th scope="col">Valor</th></tr></thead>
                      <tbody>
                        {d.vendas.map((v) => {
                          const lead = leadsById?.get(v.leadId);
                          return (
                            <tr key={v.id} className={cn(LINHA_DA_TABELA, v.cancelada && 'text-muted-foreground')}>
                              <td className={TD}><Pessoa lead={lead} leadId={v.leadId} nome={lead?.name || v.nome || 'Cliente'}>{v.detalhe}<span className={NO_CELULAR}><Tipo tipo={v.tipo} /></span></Pessoa></td>
                              <td className={cn(TD, SO_LARGO)}><Tipo tipo={v.tipo} /></td>
                              <td className={cn(TD, SO_LARGO, 'truncate text-muted-foreground')} title={v.vendeu || undefined}>{v.vendeu || '—'}</td>
                              <td className={cn(TD, SO_LARGO, 'truncate text-muted-foreground')}>{v.cancelada ? 'Cancelada depois' : v.pagamento}</td>
                              <td className={cn(TD, DINHEIRO, 'text-[15px] font-semibold', v.cancelada && 'line-through')}>{brl(v.centavos)}</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </Tabela>
                  </div>
                ))}
              </section>
              <p className="text-[14px] text-muted-foreground">A venda cancelada depois continua no dia em que foi vendida e soma no total, como no Gerencial.</p>
            </>
          )}
        </>
      )}
    </div>
  );
}

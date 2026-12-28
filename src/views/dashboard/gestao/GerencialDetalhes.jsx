// O detalhe de cada quadro do Gerencial da Gestão, que abre na gaveta
// (GerencialGestao.jsx). Os números e as frases são os da
// DashboardGerencialView do Stronilead: as duas telas usam o useGerencial.
import { RotateCcw } from 'lucide-react';
import { cn } from '../../../lib/utils.js';
import { fmtMoney, fmtMoneyShort, fmtNum } from '../../../lib/format.js';
import { CASH_WARNING, HELP } from '../../../lib/gerencial/texts.js';
import { sharesOf } from '../../../lib/gerencial/viewModel.js';
import { NOTA, SO_LARGO, TD, TH } from '../../financeiro/aparencia.js';
import { Foto } from '../../financeiro/pecas.jsx';
import { TOM } from './cores.js';
import { CurvaDaVenda } from './CurvaDaVenda.jsx';
import { contratos, parteDe, pessoasDe, quantos, soma, TIPOS } from './gerencialContas.js';
import { Legenda, LinhaDaBarra, Marca, Parte, Variacao, VariacaoCheia } from './pecas.jsx';

export function Vendido({ sold, period, curve }) {
  const mix = sold?.mix || [];
  const mes = period?.monthName || '';
  return (
    <Parte titulo={period?.running ? `Vendido em ${mes}, até o dia ${period.day}` : `Vendido em ${mes}`} ajuda={HELP.sold}>
      <p className="text-[24px] leading-8 font-semibold tracking-tight tabular-nums">{fmtMoney(soma(mix, (m) => m.value))}</p>
      <p className="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-[14px]">
        <VariacaoCheia delta={sold?.delta} />
        <span className="tabular-nums">{contratos(soma(mix, (m) => m.count))}</span>
      </p>
      {curve?.days > 0 && <div className="mt-5"><CurvaDaVenda {...curve} curName={mes} /></div>}
      <p title={CASH_WARNING} className="mt-4 text-[13px] leading-[18px] text-muted-foreground">Valor de contrato fechado, não dinheiro que já entrou no caixa.</p>
    </Parte>
  );
}

export function DeOndeVeio({ mix = [], discount, clawback }) {
  const partes = sharesOf(mix.map((m) => m.value));
  const tipos = mix.map((m, i) => ({ ...m, ...(TIPOS[m.type] || { nome: m.type, tom: TOM.resto }), parte: partes[i] }));
  const pct = Number(discount?.pct) || 0;
  return (
    <Parte
      titulo="De onde veio a venda" ajuda={HELP.mix}
      nota={(
        <>
          Cada contrato entra em um tipo só. Desconto médio de{' '}
          <b title={discount?.prevPct != null ? `Mês comparado: ${fmtNum(discount.prevPct)}%` : undefined} className={cn('font-semibold', pct >= 12 ? 'text-atencao-texto' : 'text-foreground')}>
            {`${fmtNum(pct)}%`}{discount?.prevPct != null && <span className="sr-only">{` (mês comparado: ${fmtNum(discount.prevPct)}%)`}</span>}
          </b>{' '}sobre a tabela.
        </>
      )}
    >
      <div className="flex h-3 gap-[2px]">
        {tipos.map((t) => t.parte > 0 && (
          <Marca
            key={t.type} dica={`${t.nome}: ${contratos(t.count)} · ${fmtMoney(t.value)} · ${t.parte}% do vendido`}
            className={cn('block h-full min-w-1.5 first:rounded-l-full last:rounded-r-full', t.tom)} style={{ width: `${t.parte}%` }}
          />
        ))}
      </div>
      <ul className="mt-4 grid grid-cols-1 gap-x-6 gap-y-3 @md:grid-cols-2 @3xl:grid-cols-4">
        {tipos.map((t) => (
          <li key={t.type} className="flex min-w-0 items-baseline justify-between gap-3 @md:block">
            <span className="text-[14px] leading-5"><Legenda className={t.tom}>{t.nome}</Legenda></span>
            <span className="text-right @md:mt-1 @md:block @md:text-left">
              <span className="block text-[20px] leading-7 font-semibold tracking-tight tabular-nums">{fmtMoneyShort(t.value)}</span>
              <span className="block text-[13px] leading-[18px] text-muted-foreground tabular-nums">{`${contratos(t.count)} · ${t.parte}%`} <Variacao delta={t.delta} className="ml-1" /></span>
            </span>
          </li>
        ))}
      </ul>
      {clawback?.count > 0 && (
        <p className="mt-4 flex items-start gap-2 text-[14px] leading-5 text-grave-texto tabular-nums">
          <RotateCcw className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          {`${quantos(clawback.count, 'venda deste mês já foi cancelada', 'vendas deste mês já foram canceladas')}, somando ${fmtMoney(clawback.value)}.`}
        </p>
      )}
    </Parte>
  );
}

export function QuemVendeu({ rows = [] }) {
  const total = soma(rows, (r) => r.value);
  const maior = Math.max(1, ...rows.map((r) => Number(r.value) || 0));
  return (
    <Parte titulo="Quem vendeu" ajuda={HELP.sellers} nota="O responsável pela venda em cada contrato.">
      <table className="w-full border-collapse">
        <caption className="sr-only">Quem vendeu no mês</caption>
        <thead>
          <tr>
            <th scope="col" className={cn(TH, 'pt-0')}>Pessoa</th>
            <th scope="col" className={cn(TH, 'pt-0 text-right')}>Vendeu</th>
            <th scope="col" className={cn(TH, 'pt-0 text-right')}>Vendas</th>
            <th scope="col" className={cn(TH, SO_LARGO, 'pt-0 text-right')}>Ticket/mês</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id || r.name}>
              <td className={cn(TD, 'w-full')}>
                <div className="flex items-center gap-3">
                  <Foto nome={r.name} className="@max-lg:hidden" />
                  <div className="min-w-0 flex-1">
                    <span className="text-[15px] font-semibold">{r.name}</span>
                    <span className="mt-1.5 flex h-1.5 rounded-full bg-foreground/[.07]">
                      <Marca
                        dica={`${r.name}${r.role ? ` (${r.role})` : ''}: ${fmtMoney(r.value)} em ${quantos(r.count, 'venda', 'vendas')} · ${parteDe(r.value, total)}% do vendido no mês`}
                        className="block h-full rounded-full" style={{ width: `${Math.max(3, parteDe(r.value, maior))}%` }}
                      />
                    </span>
                  </div>
                </div>
              </td>
              <td className={cn(TD, 'text-right whitespace-nowrap tabular-nums')}><span className="block text-[15px] font-semibold">{fmtMoneyShort(r.value)}</span><Variacao delta={r.delta} /></td>
              <td className={cn(TD, 'text-right text-[15px] tabular-nums')}>{fmtNum(r.count)}</td>
              <td className={cn(TD, SO_LARGO, 'text-right text-[15px] whitespace-nowrap tabular-nums')}>{fmtMoney(r.monthly)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </Parte>
  );
}

export function Vence({ horizon = [] }) {
  const maior = Math.max(1, ...horizon.map((h) => Number(h.v) || 0));
  return (
    <Parte titulo="Vence nos próximos 90 dias" ajuda={HELP.expiry} nota={`${contratos(soma(horizon, pessoasDe))}, pelo valor por mês.`}>
      <ul>
        {horizon.map((h) => (
          <LinhaDaBarra
            key={h.days || h.label} nome={h.label} valor={fmtMoney(h.v)} nota={contratos(pessoasDe(h))}
            largura={parteDe(h.v, maior)} dica={`${h.label}: ${contratos(pessoasDe(h))} · ${fmtMoney(h.v)} por mês`}
          />
        ))}
      </ul>
    </Parte>
  );
}

export function Sai({ exits = [] }) {
  const maior = Math.max(1, ...exits.map((e) => Number(e.v) || 0));
  return (
    <Parte titulo="Cancelado ou trancado no mês" nota={`${fmtMoney(soma(exits, (e) => e.v))} por mês.`}>
      <ul>
        {exits.map((e) => (
          <LinhaDaBarra
            key={e.kind || e.label} nome={e.label} valor={fmtMoney(e.v)} nota={contratos(e.count)} delta={e.delta}
            tom={e.kind === 'cancelamento' ? TOM.cheio : TOM.claro} largura={parteDe(e.v, maior)}
            dica={`${e.label}: ${contratos(e.count)}, ${fmtMoney(e.v)} por mês`}
          />
        ))}
      </ul>
    </Parte>
  );
}

// Planos ou origem: `count` é o valor vendido, e `times`, o número de vendas.
export function Ranking({ titulo, nota, ajuda, items = [], total }) {
  const maior = Math.max(1, ...items.map((i) => Number(i.count) || 0));
  return (
    <Parte titulo={titulo} nota={nota} ajuda={ajuda}>
      {items.length === 0 && <p className={NOTA}>Nenhuma venda no mês.</p>}
      <ul className="-mt-2.5">
        {items.map((i) => (
          <LinhaDaBarra
            key={i.id ?? i.name} nome={i.name} valor={fmtMoneyShort(i.count)} nota={`${parteDe(i.count, total)}% do vendido`} delta={i.delta}
            largura={parteDe(i.count, maior)} dica={`${i.name}: ${fmtMoney(i.count)} em ${quantos(i.times, 'venda', 'vendas')} · ${parteDe(i.count, total)}% do vendido`}
          />
        ))}
      </ul>
    </Parte>
  );
}

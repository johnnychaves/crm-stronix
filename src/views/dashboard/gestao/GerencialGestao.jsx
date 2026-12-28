// Gerencial da STRONIX Gestão, no visual novo. Os números e as frases são os da
// DashboardGerencialView do Stronilead: as duas telas usam o useGerencial.
import { FileText, RotateCcw, Tag, UserRoundX, Wallet } from 'lucide-react';
import { cn } from '../../../lib/utils.js';
import { useGerencial } from '../../../hooks/useGerencial.js';
import { fmtMoney, fmtMoneyShort, fmtNum } from '../../../lib/format.js';
import { CASH_WARNING, HELP } from '../../../lib/gerencial/texts.js';
import { sharesOf } from '../../../lib/gerencial/viewModel.js';
import { Button } from '../../../components/gestao/button.jsx';
import { CAIXA, NOTA, SO_LARGO, TD, TH } from '../../financeiro/aparencia.js';
import { Aviso, Foto, Vazio } from '../../financeiro/pecas.jsx';
import { CurvaDaVenda } from './CurvaDaVenda.jsx';
import { PainelDaGestao } from './PainelDaGestao.jsx';
import { Ajuda, DUAS, Legenda, LinhaDaBarra, Marca, Parte, Quadros, Variacao, VariacaoCheia } from './pecas.jsx';

const quantos = (n, um, varios) => `${fmtNum(n)} ${n === 1 ? um : varios}`;
const contratos = (n) => quantos(n, 'contrato', 'contratos');
const soma = (lista, de) => lista.reduce((s, x) => s + (Number(de(x)) || 0), 0);
const parteDe = (v, total) => (total > 0 ? Math.round(((Number(v) || 0) / total) * 100) : 0);

function Vendido({ sold, period, curve }) {
  const mix = sold?.mix || [];
  const mes = period?.monthName || '';
  return (
    <section data-assunto="neutro" aria-label="Vendido no mês" className={cn(CAIXA, 'grid grid-cols-1 items-center gap-6 p-5 @2xl:p-6 @4xl:grid-cols-[minmax(0,1fr)_minmax(0,1.35fr)]')}>
      <div>
        <p className="flex items-center gap-1.5 text-[15px] text-muted-foreground">
          {period?.running ? `Vendido em ${mes}, até o dia ${period.day}` : `Vendido em ${mes}`}<Ajuda de="Vendido no mês">{HELP.sold}</Ajuda>
        </p>
        <p className="mt-1 text-[clamp(30px,5cqw,40px)] leading-tight font-bold tracking-[-.03em] tabular-nums">{fmtMoney(soma(mix, (m) => m.value))}</p>
        <p className="mt-1.5 flex flex-wrap items-baseline gap-x-3 gap-y-1 text-[14px]">
          <VariacaoCheia delta={sold?.delta} />
          <span className="tabular-nums">{contratos(soma(mix, (m) => m.count))}</span>
        </p>
        <p title={CASH_WARNING} className="mt-3 max-w-[40ch] text-[13px] leading-[18px] text-muted-foreground">Valor de contrato fechado, não dinheiro que já entrou no caixa.</p>
      </div>
      {curve?.days > 0 && <CurvaDaVenda {...curve} curName={mes} />}
    </section>
  );
}

const TIPOS = {
  nova: { nome: 'Matrícula nova', assunto: 'ciano' },
  renovacao: { nome: 'Renovação', assunto: 'roxo' },
  upgrade: { nome: 'Upgrade', assunto: 'laranja' },
  retorno: { nome: 'Retorno de ex-cliente', assunto: 'neutro' },
};

function DeOndeVeio({ mix = [], discount, clawback }) {
  const partes = sharesOf(mix.map((m) => m.value));
  const tipos = mix.map((m, i) => ({ ...m, ...(TIPOS[m.type] || { nome: m.type, assunto: 'neutro' }), parte: partes[i] }));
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
            assunto={t.assunto} className="block h-full min-w-1.5 first:rounded-l-full last:rounded-r-full" style={{ width: `${t.parte}%` }}
          />
        ))}
      </div>
      <ul className="mt-4 grid grid-cols-1 gap-x-6 gap-y-3 @md:grid-cols-2 @3xl:grid-cols-4">
        {tipos.map((t) => (
          <li key={t.type} className="flex min-w-0 items-baseline justify-between gap-3 @md:block">
            <span className="text-[14px] leading-5"><Legenda assunto={t.assunto}>{t.nome}</Legenda></span>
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

function QuemVendeu({ rows = [] }) {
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

// Contrato sem valor entra na contagem e fica fora do valor.
const pessoasDe = (h) => (Number(h.count) || 0) + (Number(h.blind) || 0);

function VenceESai({ horizon = [], exits = [] }) {
  const maiorVence = Math.max(1, ...horizon.map((h) => Number(h.v) || 0));
  const maiorSai = Math.max(1, ...exits.map((e) => Number(e.v) || 0));
  const titulo = (nome, total) => (
    <h3 className="flex items-baseline justify-between gap-3 text-[15px] font-semibold">{nome}<span className="text-[13px] font-normal text-muted-foreground tabular-nums">{total}</span></h3>
  );
  return (
    <Parte titulo="O que vence e o que sai" ajuda={HELP.expiry} nota="Próximos 90 dias, e o que foi cancelado ou trancado no mês.">
      {titulo('Vence nos próximos 90 dias', contratos(soma(horizon, pessoasDe)))}
      <ul>
        {horizon.map((h) => (
          <LinhaDaBarra
            key={h.days || h.label} nome={h.label} valor={fmtMoney(h.v)} nota={contratos(pessoasDe(h))} assunto="atencao"
            largura={parteDe(h.v, maiorVence)} dica={`${h.label}: ${contratos(pessoasDe(h))} · ${fmtMoney(h.v)} por mês`}
          />
        ))}
      </ul>
      <div className="mt-5">
        {titulo('Cancelado ou trancado no mês', `${fmtMoney(soma(exits, (e) => e.v))}/mês`)}
        <ul>
          {exits.map((e) => (
            <LinhaDaBarra
              key={e.kind || e.label} nome={e.label} valor={fmtMoney(e.v)} nota={contratos(e.count)} delta={e.delta}
              assunto={e.kind === 'cancelamento' ? 'grave' : 'atencao'} largura={parteDe(e.v, maiorSai)}
              dica={`${e.label}: ${contratos(e.count)}, ${fmtMoney(e.v)} por mês`}
            />
          ))}
        </ul>
      </div>
    </Parte>
  );
}

// Planos ou origem: `count` é o valor vendido, e `times`, o número de vendas.
function Ranking({ titulo, nota, ajuda, items = [], total }) {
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

function quadros({ wallet, risk, churn }) {
  const base = Number(churn?.base) || 0;
  const sairam = Number(churn?.exits) || 0;
  const vencidos = Number(risk?.lapsedCount) || 0;
  return [
    {
      key: 'carteira', label: 'Carteira mensal', ajuda: HELP.wallet, icone: Wallet, assunto: 'ciano', valor: fmtMoneyShort(wallet?.monthly), unidade: '/mês',
      sub: `${contratos(wallet?.count)} · ${quantos(Number(wallet?.lockedCount) || 0, 'trancado', 'trancados')}`,
    },
    { key: 'ticket', label: 'Ticket médio mensal', ajuda: HELP.ticket, icone: Tag, assunto: 'roxo', valor: fmtMoney(wallet?.ticket), unidade: '/mês', sub: 'média por contrato' },
    {
      key: 'churn', label: 'Churn', ajuda: HELP.churn, icone: UserRoundX, assunto: 'laranja', valor: churn?.pct == null ? '—' : `${churn.pct.toLocaleString('pt-BR')}%`,
      delta: <Variacao delta={churn?.delta} />,
      sub: base > 0 ? `${fmtNum(sairam)} de ${quantos(base, 'cliente', 'clientes')} ${sairam === 1 ? 'saiu' : 'saíram'}` : 'sem clientes ativos no início',
    },
    {
      key: 'vencidos', label: 'Vencidos sem renovar', ajuda: HELP.lapsed, icone: FileText, assunto: 'grave', tom: vencidos > 0 ? 'grave' : null, valor: fmtNum(vencidos),
      sub: vencidos === 1 ? 'contrato para recuperar' : 'contratos para recuperar',
    },
  ];
}

function Corpo({ period, curve, sold, wallet, risk, exits, churn, sellers, plans, sources, flags, texts, contratosEstado, onGoToPipeline }) {
  if (contratosEstado !== 'pronto') {
    return contratosEstado === 'erro'
      ? <Aviso erro>Não deu para ler os contratos. Recarregue a página para tentar de novo.</Aviso>
      : <div role="status"><Aviso>Carregando os contratos…</Aviso></div>;
  }
  if (flags?.gymEmpty) {
    return (
      <Vazio titulo="Ainda não há contratos" acao={<Button size="lg" onClick={onGoToPipeline}>Ir para o pipeline</Button>}>
        Esta tela ganha vida na primeira matrícula registrada. Enquanto isso, o funil de leads continua no painel CRM.
      </Vazio>
    );
  }
  // O mês sem venda esvazia só o que descreve a venda dele.
  const semVenda = Boolean(flags?.monthNoSales);
  return (
    <>
      <div className="flex flex-col gap-2.5">
        {semVenda ? <Vazio titulo={texts?.emptyMonth?.title}>{texts?.emptyMonth?.text}</Vazio> : <Vendido sold={sold} period={period} curve={curve} />}
        <Quadros numeros={quadros({ wallet, risk, churn })} />
      </div>
      {!semVenda && <DeOndeVeio mix={sold?.mix} discount={sold?.discount} clawback={sold?.clawback} />}
      <div className={DUAS}>
        {!semVenda && <QuemVendeu rows={sellers?.rows} />}
        <VenceESai horizon={risk?.horizon} exits={exits?.items} />
      </div>
      {!semVenda && (
        <div className={DUAS}>
          <Ranking titulo="Planos" nota="Valor vendido no mês, por plano." ajuda={HELP.plans} items={plans?.items} total={plans?.total} />
          <Ranking titulo="Origem das vendas" nota="De onde veio o lead que fechou." ajuda={HELP.sources} items={sources?.items} total={sources?.total} />
        </div>
      )}
    </>
  );
}

export function GerencialGestao(props) {
  const { barra, painel } = useGerencial(props);
  return <PainelDaGestao titulo="Gerencial" assunto="ciano" barra={barra}><Corpo {...painel} /></PainelDaGestao>;
}

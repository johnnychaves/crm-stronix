// Gerencial da STRONIX Gestão, no visual novo: um quadro por assunto, só com o
// número e um desenho, e o detalhe na gaveta. Os números são os da
// DashboardGerencialView do Stronilead: as duas usam o useGerencial.
import { CalendarClock, FileText, Layers, Megaphone, ShoppingBag, Tag, Undo2, UserRoundX, UsersRound, Wallet } from 'lucide-react';
import { useGerencial } from '../../../hooks/useGerencial.js';
import { fmtMoney, fmtMoneyShort, fmtNum } from '../../../lib/format.js';
import { HELP } from '../../../lib/gerencial/texts.js';
import { sharesOf } from '../../../lib/gerencial/viewModel.js';
import { Button } from '../../../components/gestao/button.jsx';
import { Aviso, Vazio } from '../../financeiro/pecas.jsx';
import { CurvaDaVenda } from './CurvaDaVenda.jsx';
import { contratos, parteDe, pessoasDe, quantos, soma, TIPOS } from './gerencialContas.js';
import { DeOndeVeio, QuemVendeu, Ranking, Sai, Vence, Vendido } from './GerencialDetalhes.jsx';
import { PainelDaGestao } from './PainelDaGestao.jsx';
import { Fatias, Gente, MiniColunas, Numeros, Quadro, TRES, Variacao, VariacaoCheia } from './pecas.jsx';

const maiorDe = (lista, de) => lista.reduce((a, b) => (!a || (Number(de(b)) || 0) > (Number(de(a)) || 0) ? b : a), null);

function quadrosDaVenda({ sold, period, curve, sellers, plans, sources }) {
  const mix = sold?.mix || [];
  const partes = sharesOf(mix.map((m) => m.value));
  const tipo = maiorDe(mix, (m) => m.value);
  const lider = (r) => { const i = maiorDe(r?.items || [], (x) => x.count); return { valor: i?.name || '—', unidade: i && `${parteDe(i.count, r.total)}%`, desenho: <Fatias partes={(r?.items || []).map((x) => ({ n: Number(x.count) || 0 }))} /> }; };
  return {
    alto: (
      <Quadro titulo={`Vendido em ${period?.monthName || ''}`} icone={ShoppingBag} assunto="ciano" detalhe={<Vendido sold={sold} period={period} curve={curve} />}>
        <div className="grid grid-cols-1 items-center gap-x-8 gap-y-4 @4xl:grid-cols-[auto_minmax(0,1fr)]">
          <div className="mt-3 @4xl:min-w-64">
            <p className="text-[clamp(30px,5cqw,40px)] leading-tight font-bold tracking-[-.03em] tabular-nums">{fmtMoney(soma(mix, (m) => m.value))}</p>
            <p className="mt-1"><VariacaoCheia delta={sold?.delta} /></p>
          </div>
          {curve?.days > 0 && <CurvaDaVenda {...curve} curName={period?.monthName || ''} soDesenho />}
        </div>
      </Quadro>
    ),
    quadros: (
      <>
        <Quadro
          titulo="Tipo de venda" icone={Tag} assunto="roxo" valor={tipo ? TIPOS[tipo.type]?.nome ?? tipo.type : '—'} unidade={tipo && `${partes[mix.indexOf(tipo)]}%`}
          desenho={<Fatias partes={mix.map((m) => ({ n: Number(m.value) || 0, assunto: TIPOS[m.type]?.assunto || 'neutro' }))} />}
          detalhe={<DeOndeVeio mix={sold?.mix} discount={sold?.discount} clawback={sold?.clawback} />}
        />
        <Quadro titulo="Planos" icone={Layers} assunto="azul" {...lider(plans)} detalhe={<Ranking titulo="Planos" nota="Valor vendido no mês, por plano." ajuda={HELP.plans} items={plans?.items} total={plans?.total} />} />
        <Quadro titulo="Origem" icone={Megaphone} assunto="laranja" {...lider(sources)} detalhe={<Ranking titulo="Origem das vendas" nota="De onde veio o lead que fechou." ajuda={HELP.sources} items={sources?.items} total={sources?.total} />} />
        <Quadro titulo="Quem vendeu" icone={UsersRound} assunto="ciano" detalhe={<QuemVendeu rows={sellers?.rows} />}>
          <Gente pessoas={(sellers?.rows || []).slice(0, 4).map((r) => ({ id: r.id || r.name, nome: r.name, valor: fmtMoneyShort(r.value) }))} />
        </Quadro>
      </>
    ),
  };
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
  const venda = flags?.monthNoSales ? null : quadrosDaVenda({ sold, period, curve, sellers, plans, sources });
  const horizonte = risk?.horizon || [];
  const saidas = exits?.items || [];
  const base = Number(churn?.base) || 0;
  const sairam = Number(churn?.exits) || 0;
  const vencidos = Number(risk?.lapsedCount) || 0;
  const carteira = { key: 'carteira', label: 'Carteira mensal', valor: fmtMoneyShort(wallet?.monthly), unidade: '/mês', sub: `${contratos(wallet?.count)} · ${quantos(Number(wallet?.lockedCount) || 0, 'trancado', 'trancados')}`, ajuda: HELP.wallet };
  const ticket = { key: 'ticket', label: 'Ticket médio mensal', valor: fmtMoney(wallet?.ticket), unidade: '/mês', sub: 'média por contrato', ajuda: HELP.ticket };
  const doChurn = {
    key: 'churn', label: 'Churn', valor: churn?.pct == null ? '—' : `${churn.pct.toLocaleString('pt-BR')}%`, delta: <Variacao delta={churn?.delta} />, ajuda: HELP.churn,
    sub: base > 0 ? `${fmtNum(sairam)} de ${quantos(base, 'cliente', 'clientes')} ${sairam === 1 ? 'saiu' : 'saíram'}` : 'sem clientes ativos no início',
  };
  const semRenovar = { key: 'vencidos', label: 'Vencidos sem renovar', valor: fmtNum(vencidos), tom: vencidos > 0 ? 'grave' : null, sub: vencidos === 1 ? 'contrato para recuperar' : 'contratos para recuperar', ajuda: HELP.lapsed };
  return (
    <div className="flex flex-col gap-2.5">
      {venda ? venda.alto : <Vazio titulo={texts?.emptyMonth?.title}>{texts?.emptyMonth?.text}</Vazio>}
      <div className={TRES}>
        <Quadro titulo="Carteira por mês" icone={Wallet} assunto="ciano" valor={carteira.valor} detalhe={<Numeros titulo="Carteira" numeros={[carteira, ticket]} />} unidade={`ticket de ${ticket.valor}`} />
        <Quadro
          titulo="Churn" icone={UserRoundX} assunto="laranja" valor={doChurn.valor} delta={doChurn.delta}
          detalhe={<Numeros titulo="Churn" numeros={[doChurn]} />}
        />
        <Quadro titulo="Vencidos sem renovar" icone={FileText} assunto="grave" valor={semRenovar.valor} tom={semRenovar.tom} detalhe={<Numeros titulo="Vencidos sem renovar" numeros={[semRenovar]} />} />
        {venda?.quadros}
        <Quadro
          titulo="Vence em 90 dias" icone={CalendarClock} assunto="atencao" valor={fmtNum(soma(horizonte, pessoasDe))} unidade="contratos"
          desenho={<MiniColunas valores={horizonte.map((h) => Number(h.v) || 0)} />} detalhe={<Vence horizon={horizonte} />}
        />
        <Quadro
          titulo="Cancelado ou trancado" icone={Undo2} assunto="grave" valor={fmtMoney(soma(saidas, (e) => e.v))} unidade="/mês"
          desenho={<Fatias partes={saidas.map((e) => ({ n: Number(e.v) || 0, assunto: e.kind === 'cancelamento' ? 'grave' : 'atencao' }))} />} detalhe={<Sai exits={saidas} />}
        />
      </div>
    </div>
  );
}

export function GerencialGestao(props) {
  const { barra, painel } = useGerencial(props);
  return <PainelDaGestao titulo="Gerencial" assunto="ciano" barra={barra}><Corpo {...painel} /></PainelDaGestao>;
}

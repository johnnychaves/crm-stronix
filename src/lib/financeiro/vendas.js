// A aba Vendas da tela Financeiro (spec 2026-12-02-financeiro-vendas): o que
// foi vendido no período, os contratos pela conta do Gerencial (soldContracts e
// saleTypeOf) e as avulsas lançadas à mão. Puro. As datas são texto AAAA-MM-DD
// do calendário de Brasília, como em telaFinanceiro.js.
import { instanteDeBrasilia } from '../../../api/_horarioDeBrasilia.js';
import { getSafeDateOrNull } from '../dates.js';
import { soldContracts } from '../gerencial/sales.js';
import { SALE_TYPES, saleMoment, saleTypeOf } from '../gerencial/scope.js';
import { indexContracts } from '../operacional/base.js';
import { hojeEmBrasilia, totalRecebidoCentavos } from './titulos.js';
import { ehFit, FIT_NOME, mesDaMensalidade, ORIGEM_FIT } from './fit.js';
import { ddmm, recusaDoIntervalo, somarDias } from './telaFinanceiro.js';

export const PERIODOS_VENDAS = Object.freeze(['hoje', 'semana', 'mes', 'mes-passado']);
// A aba abre sempre no dia (Johnny, 25/12/2026: "As vendas, sempre aparecer do
// dia como padrão"); a A vencer segue na semana.
export const PERIODO_DAS_VENDAS = 'hoje';
const ROTULO = Object.freeze({ hoje: 'Hoje', semana: 'Esta semana', mes: 'Este mês', 'mes-passado': 'Mês passado' });
// 0 é domingo, como o getUTCDay.
const diaDaSemana = (dia) => new Date(Date.UTC(Number(dia.slice(0, 4)), Number(dia.slice(5, 7)) - 1, Number(dia.slice(8, 10)))).getUTCDay();

// O período da aba olha para trás (no A receber ele olha para frente). O
// intervalo que vale ganha do atalho e é cortado em hoje; o que começa depois
// de hoje não tem venda e cai no padrão.
export function janelaVendas({ periodo = null, de = null, ate = null } = {}, hoje) {
  if (recusaDoIntervalo(de, ate) === null && de <= hoje) {
    const fim = ate > hoje ? hoje : ate;
    return { tipo: 'intervalo', de, ate: fim, rotulo: `${ddmm(de)} a ${ddmm(fim)}` };
  }
  const p = PERIODOS_VENDAS.includes(periodo) ? periodo : PERIODO_DAS_VENDAS;
  if (p === 'hoje') return { tipo: p, de: hoje, ate: hoje, rotulo: ROTULO[p] };
  if (p === 'semana') return { tipo: p, de: somarDias(hoje, -((diaDaSemana(hoje) + 6) % 7)), ate: hoje, rotulo: ROTULO[p] };
  if (p === 'mes') return { tipo: p, de: `${hoje.slice(0, 8)}01`, ate: hoje, rotulo: ROTULO[p] };
  const fimDoPassado = somarDias(`${hoje.slice(0, 8)}01`, -1);
  return { tipo: p, de: `${fimDoPassado.slice(0, 8)}01`, ate: fimDoPassado, rotulo: ROTULO[p] };
}

// Os tipos, na ordem da barra "De onde veio". O texto sempre diz o tipo: a cor
// (VendasAba) só reforça.
export const TIPOS_VENDA = Object.freeze([
  { tipo: SALE_TYPES.NOVA, rotulo: 'Matrícula nova' },
  { tipo: SALE_TYPES.RENOVACAO, rotulo: 'Renovação' },
  { tipo: SALE_TYPES.UPGRADE, rotulo: 'Upgrade' },
  { tipo: SALE_TYPES.RETORNO, rotulo: 'Retorno' },
  { tipo: 'avulsa', rotulo: 'Avulsa' },
  { tipo: ORIGEM_FIT, rotulo: FIT_NOME },
]);
const SEMANA = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];

// Do primeiro instante do dia `de` ao primeiro instante do dia seguinte a
// `ate`, em Brasília. É a janela do soldContracts e da leitura das parcelas.
export function instantesDaJanela(janela) {
  return { inicio: instanteDeBrasilia(janela.de, '00:00'), fim: instanteDeBrasilia(somarDias(janela.ate, 1), '00:00') };
}

// As cobranças lançadas à mão (Nova cobrança). O restante e a parcela da
// renegociação copiam a origem e não são venda nova; a cancelada quase sempre
// foi lançada por engano.
export function avulsasDoPeriodo(titulos) {
  return (titulos || []).filter((t) => t.origem === 'cobranca' && !t.restanteDe && !t.renegociadoDe && t.status !== 'cancelado');
}

// Como a venda do contrato foi organizada, pelas parcelas que ela gerou. A
// parcela cancelada (pelo gestor ou na renegociação) não conta.
export function pagamentoDaVenda(contratoId, titulos) {
  if (!titulos) return '—';
  const parcelas = titulos.filter((t) => t.contratoId === contratoId && t.origem !== 'cobranca' && !t.restanteDe && !t.renegociadoDe && t.status !== 'cancelado');
  if (parcelas.length === 0) return '—';
  if (parcelas.length === 1) return parcelas[0].status === 'pago' ? 'Paga' : 'À vista';
  return `${parcelas.length} parcelas`;
}

const rotuloDoDia = (dia) => `${SEMANA[diaDaSemana(dia)]}, ${ddmm(dia)}`;

// A conta da aba. `contratos` já passou pelo normalizeContracts (como no
// Gerencial); `titulos` são as parcelas criadas na janela (null carregando ou
// na falha); `resp` é o Consultor escolhido; `dono`, o uid de "Só os dele".
export function vendasDoPeriodo({ contratos, titulos, janela, resp = [], dono = null }) {
  const { inicio, fim } = instantesDaJanela(janela);
  const { byPerson } = indexContracts(contratos || []);
  const escolhido = (id) => !resp?.length || resp.includes(id);
  const doContrato = soldContracts(contratos || [], { start: inicio, end: fim })
    .filter((c) => escolhido(c.consultantId) && (!dono || c.consultantAuthUid === dono))
    .map((c) => {
      const momento = saleMoment(c);
      return {
        id: c.id,
        tipo: saleTypeOf(c, byPerson),
        leadId: c.leadId || null,
        nome: c.leadName || null,
        detalhe: c.planName || 'Contrato',
        vendeu: c.consultantName || null,
        pagamento: pagamentoDaVenda(c.id, titulos),
        centavos: Math.round((Number(c.value) || 0) * 100),
        cancelada: Boolean(c.cancelledAt),
        momento,
        dia: hojeEmBrasilia(momento),
      };
    });
  const avulsas = avulsasDoPeriodo(titulos)
    .filter((t) => escolhido(t.criadoPorId))
    .map((t) => {
      const momento = getSafeDateOrNull(t.criadoEm);
      return {
        id: t.id,
        tipo: 'avulsa',
        leadId: t.leadId || null,
        nome: null,
        detalhe: t.descricao || t.rotulo || 'Cobrança',
        vendeu: t.criadoPorNome || null,
        pagamento: t.status === 'pago' ? 'Paga' : 'Em aberto',
        centavos: Number(t.valorCentavos) || 0,
        cancelada: false,
        momento,
        dia: momento ? hojeEmBrasilia(momento) : null,
      };
    })
    .filter((v) => v.dia && v.dia >= janela.de && v.dia <= janela.ate);
  // A mensalidade do STRONIX Fit é venda da academia e de ninguém da equipe: sai
  // com um consultor escolhido e para quem só vê os dele.
  const doFit = (resp?.length || dono ? [] : titulos || [])
    .filter((t) => ehFit(t) && t.status === 'pago' && t.recebimento.data >= janela.de && t.recebimento.data <= janela.ate)
    .map((t) => ({
      id: t.id,
      tipo: ORIGEM_FIT,
      leadId: t.leadId || null,
      nome: null,
      detalhe: `Mensalidade de ${mesDaMensalidade(t)}`,
      vendeu: 'Academia',
      pagamento: 'Paga',
      centavos: totalRecebidoCentavos(t.recebimento),
      cancelada: false,
      momento: getSafeDateOrNull(t.criadoEm),
      dia: t.recebimento.data,
    }));
  const todas = [...doContrato, ...avulsas, ...doFit];
  const soma = (l) => l.reduce((s, v) => s + v.centavos, 0);
  const porDia = new Map();
  todas.forEach((v) => { if (!porDia.has(v.dia)) porDia.set(v.dia, []); porDia.get(v.dia).push(v); });
  const dias = [...porDia.entries()]
    .sort(([a], [b]) => (a < b ? 1 : -1))
    .map(([dia, vendas]) => ({
      dia,
      rotulo: rotuloDoDia(dia),
      centavos: soma(vendas),
      vendas: vendas.slice().sort((a, b) => (b.momento?.getTime() || 0) - (a.momento?.getTime() || 0)),
    }));
  return {
    total: { centavos: soma(todas), qtd: todas.length },
    contratos: { centavos: soma(doContrato), qtd: doContrato.length },
    avulsas: { centavos: soma(avulsas), qtd: avulsas.length },
    fit: { centavos: soma(doFit), qtd: doFit.length },
    canceladosCentavos: soma(doContrato.filter((v) => v.cancelada)),
    porTipo: TIPOS_VENDA
      .map(({ tipo, rotulo }) => { const l = todas.filter((v) => v.tipo === tipo); return { tipo, rotulo, qtd: l.length, centavos: soma(l) }; })
      .filter((t) => t.qtd > 0),
    dias,
  };
}

// src/lib/pay/conta.js
// A conta da Stripe na tela do STRONIX Pay (Johnny, 25/12/2026: "uma tela só
// para ele, completa [...] para não precisar ficar entrando no stripe"): os
// pagamentos, o que está a caminho e os repasses ao banco. Puro e sem pacote:
// o servidor (api/_payConta.js) lê a Stripe e converte por aqui, e a tela faz
// as contas em cima do que ele devolve. Nada disto é gravado.
//
// Dois relógios: o pagamento acontece num instante, no dia de Brasília; o dia
// em que a Stripe libera ou deposita é uma data, que ela manda como a
// meia-noite de Londres. Ler essa data em Brasília daria um dia a menos.
import { fmtBRL } from '../format.js';

const DIA_MS = 86400000;
const pad = (n) => String(n).padStart(2, '0');
const inteiro = (v) => (Number.isInteger(v) ? v : 0);
const obj = (v) => (v && typeof v === 'object' ? v : null);
const idDe = (v) => (typeof v === 'string' ? v : obj(v)?.id || null);
const ddmm = (iso) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}` : '');

// --- Datas da Stripe (segundos desde 1970) -----------------------------------
const emBrasilia = (seg) => (Number.isFinite(seg) && seg > 0 ? new Date(seg * 1000 - 3 * 3600000).toISOString() : null);
export const diaDoInstante = (seg) => emBrasilia(seg)?.slice(0, 10) ?? null;
const horaDoInstante = (seg) => emBrasilia(seg)?.slice(11, 16) ?? null;
export const diaDaData = (seg) => (Number.isFinite(seg) && seg > 0 ? new Date(seg * 1000).toISOString().slice(0, 10) : null);

export const MES_RE = /^\d{4}-(0[1-9]|1[0-2])$/;
// O STRONIX Pay foi ligado em dezembro de 2026: antes não há o que ler.
export const PRIMEIRO_MES = '2026-12';
export function somarMes(mes, n) {
  const [a, m] = mes.split('-').map(Number);
  const t = a * 12 + m - 1 + n;
  return `${Math.floor(t / 12)}-${pad((t % 12) + 1)}`;
}
export const mesDaConta = (mes, hoje) => {
  const atual = hoje.slice(0, 7);
  if (!MES_RE.test(mes || '') || mes > atual) return atual;
  return mes < PRIMEIRO_MES ? PRIMEIRO_MES : mes;
};

// O cartão libera em 30 dias: no mês corrente a leitura volta 40 dias, para o
// que está a caminho vir inteiro.
export const DIAS_A_CAMINHO = 40;
// Os limites da leitura, em segundos. `de` e `ate` são instantes (o dia de
// Brasília); `chegaDe` e `chegaAte`, datas de depósito. O mês corrente lê
// também o depósito que já saiu da Stripe e chega nos próximos dias.
export function janelaDaConta(mes, hoje) {
  const seg = (iso) => Date.parse(iso) / 1000;
  const atual = mes === hoje.slice(0, 7);
  const inicio = seg(`${mes}-01T00:00:00-03:00`);
  const fim = seg(`${somarMes(mes, 1)}-01T00:00:00-03:00`);
  const folga = seg(`${hoje}T00:00:00-03:00`) - DIAS_A_CAMINHO * (DIA_MS / 1000);
  return {
    atual,
    de: atual ? Math.min(inicio, folga) : inicio,
    ate: fim,
    chegaDe: seg(`${mes}-01T00:00:00Z`),
    chegaAte: seg(`${somarMes(mes, 1)}-01T00:00:00Z`) + (atual ? 10 * (DIA_MS / 1000) : 0),
  };
}

// --- Da Stripe para a Gestão ---------------------------------------------------

// De onde veio cada pagamento. Os ids não mudam: vão no filtro da tela.
export const VIAS = Object.freeze([
  { id: 'recorrente', nome: 'Recorrente', longo: 'Recorrente, no cartão todo mês' },
  { id: 'link', nome: 'Link', longo: 'Link de pagamento' },
  { id: 'recepcao', nome: 'Na recepção', longo: 'Cobrado na recepção' },
  { id: 'fit', nome: 'STRONIX Fit', longo: 'Assinatura do STRONIX Fit' },
  { id: 'coach', nome: 'STRONIX Coach', longo: 'Assinatura do STRONIX Coach' },
  { id: 'outro', nome: 'Outro', longo: 'Fora da Gestão' },
]);
const VIA = Object.fromEntries(VIAS.map((v) => [v.id, v]));
export const nomeDaVia = (id) => (VIA[id] || VIA.outro).nome;

// A parcela da Gestão leva o tituloId; a assinatura do Fit e a do Coach, que
// caem na mesma conta, são reconhecidas pela marca do cliente na Stripe.
export function viaDaCobranca(ch, produto = null) {
  const m = ch?.metadata || {};
  if (m.tituloId) return m.cartaoId ? (m.manual ? 'recepcao' : 'recorrente') : 'link';
  return produto === 'fit' || produto === 'coach' ? produto : 'outro';
}
export const produtoDoCliente = (cliente) => obj(cliente)?.metadata?.produto || null;

const FORMA = { pix: 'Pix', card: 'Cartão', boleto: 'Boleto' };

// A cobrança (ch_ ou py_) com a balance_transaction expandida. null para a que
// ainda está em andamento e para o Pix que venceu sem ninguém pagar, que não é
// recusa de cartão. Nome, e-mail e CPF que a Stripe tem não saem daqui.
export function pagamentoDaCobranca(ch, { produto = produtoDoCliente(ch?.customer), bt = obj(ch?.balance_transaction) } = {}) {
  const tipo = String(ch?.payment_method_details?.type || '');
  const recusado = ch?.status === 'failed';
  if (!ch?.id || (!recusado && ch.status !== 'succeeded') || (recusado && tipo !== 'card')) return null;
  const valor = inteiro(ch.amount_captured) || inteiro(ch.amount);
  const via = viaDaCobranca(ch, produto);
  return {
    id: ch.id,
    tipo: 'pagamento',
    dia: diaDoInstante(ch.created),
    hora: horaDoInstante(ch.created),
    via,
    forma: FORMA[tipo] || 'Outra',
    descricao: String(ch.description || '').slice(0, 160),
    valorCentavos: valor,
    taxaCentavos: recusado ? 0 : inteiro(bt?.fee),
    liquidoCentavos: recusado ? 0 : bt ? inteiro(bt.net) : valor,
    libera: recusado ? null : diaDaData(bt?.available_on),
    aCaminho: !recusado && bt?.status === 'pending',
    recusado,
    motivo: recusado ? String(ch.failure_code || '').slice(0, 60) || null : null,
    devolvidoCentavos: inteiro(ch.amount_refunded),
    contestado: ch.disputed === true,
    // A mensalidade do Fit de um aluno da casa vira a parcela fit-<cobrança>. A
    // de quem não é aluno não tem parcela, e a linha fica sem dono.
    tituloId: ch.metadata?.tituloId || (via === 'fit' ? `fit-${ch.id}` : null),
  };
}

// O que mexe no saldo e não é pagamento: a devolução ao aluno, a contestação do
// cartão e os acertos da própria Stripe. O pagamento vem da cobrança, e o
// repasse, da lista de repasses.
const PAGAMENTO = ['charge', 'payment'];
const DEVOLUCAO = ['refund', 'payment_refund', 'payment_failure_refund', 'refund_failure'];
export function movimentoDoSaldo(bt) {
  const tipo = String(bt?.type || '');
  if (!bt?.id || PAGAMENTO.includes(tipo) || tipo.startsWith('payout')) return null;
  const contestacao = /dispute/.test(String(bt.reporting_category || '')) || /^dp_/.test(idDe(bt.source) || '');
  return {
    id: bt.id,
    tipo: DEVOLUCAO.includes(tipo) ? 'devolucao' : contestacao ? 'contestacao' : 'ajuste',
    dia: diaDoInstante(bt.created),
    hora: horaDoInstante(bt.created),
    descricao: String(bt.description || '').slice(0, 160),
    valorCentavos: inteiro(bt.amount),
    taxaCentavos: inteiro(bt.fee),
    liquidoCentavos: inteiro(bt.net),
    libera: diaDaData(bt.available_on),
    aCaminho: bt.status === 'pending',
    fonteId: idDe(bt.source),
    cobrancaId: idDe(obj(bt.source)?.charge),
    tituloId: null,
    via: null,
  };
}

export function repasseDaStripe(po) {
  if (!po?.id) return null;
  const conta = obj(po.destination);
  return {
    id: po.id,
    dia: diaDaData(po.arrival_date),
    valorCentavos: inteiro(po.amount),
    status: String(po.status || ''),
    motivo: po.failure_message ? String(po.failure_message).slice(0, 160) : null,
    banco: conta?.bank_name ? String(conta.bank_name).slice(0, 60) : null,
    final: /^\d{2,6}$/.test(String(conta?.last4 || '')) ? String(conta.last4) : null,
  };
}

const somaBrl = (lista) => (Array.isArray(lista) ? lista : []).filter((x) => x?.currency === 'brl').reduce((s, x) => s + inteiro(x.amount), 0);
export const saldoDaStripe = (b) => ({ livreCentavos: somaBrl(b?.available), aCaminhoCentavos: somaBrl(b?.pending) });

// --- As contas da tela ---------------------------------------------------------

const soma = (lista, campo) => (lista || []).reduce((s, x) => s + (Number(x?.[campo]) || 0), 0);
export const pagosDe = (pagamentos) => (pagamentos || []).filter((p) => !p.recusado);
const maisNovo = (a, b) => `${b.dia}${b.hora}`.localeCompare(`${a.dia}${a.hora}`);

export const CHEGOU = ['paid'];
const VAI_CHEGAR = ['pending', 'in_transit'];
export const chegou = (r) => CHEGOU.includes(r?.status);
export const vaiChegar = (r) => VAI_CHEGAR.includes(r?.status);

// Os números do Resumo. "A caminho" é tudo o que é da academia e ainda não está
// no banco: o que a Stripe segura, o saldo livre e o depósito que já saiu.
export function numerosDaConta(conta) {
  const pagos = pagosDe(conta.pagamentos);
  const noBanco = (conta.repasses || []).filter((r) => chegou(r) && r.dia?.startsWith(conta.mes));
  const saindo = (conta.repasses || []).filter(vaiChegar);
  return {
    pagos: { qtd: pagos.length, centavos: soma(pagos, 'valorCentavos'), taxaCentavos: soma(pagos, 'taxaCentavos') },
    noBanco: { qtd: noBanco.length, centavos: soma(noBanco, 'valorCentavos') },
    aCaminho: conta.saldo ? { centavos: conta.saldo.livreCentavos + conta.saldo.aCaminhoCentavos + soma(saindo, 'valorCentavos') } : null,
  };
}

// O que ainda vai cair, por dia, do mais perto ao mais longe: primeiro os
// depósitos que já saíram da Stripe (com o valor exato), depois o que ela vai
// liberar em cada dia.
export function previsaoPorDia(conta) {
  const saindo = (conta.repasses || []).filter(vaiChegar).map((r) => ({ id: r.id, dia: r.dia, centavos: r.valorCentavos, saiu: true, itens: null }));
  const dias = new Map();
  for (const p of conta.aCaminho || []) {
    if (!p.libera) continue;
    if (!dias.has(p.libera)) dias.set(p.libera, []);
    dias.get(p.libera).push(p);
  }
  const previstos = [...dias].map(([dia, itens]) => ({ id: dia, dia, centavos: soma(itens, 'liquidoCentavos'), saiu: false, itens: itens.sort(maisNovo) }));
  return [...saindo, ...previstos].sort((a, b) => a.dia.localeCompare(b.dia) || Number(b.saiu) - Number(a.saiu));
}

// De onde veio o dinheiro do mês, do maior ao menor.
export function origensDoMes(pagamentos) {
  const pagos = pagosDe(pagamentos);
  return VIAS.map((v) => { const l = pagos.filter((p) => p.via === v.id); return { ...v, qtd: l.length, centavos: soma(l, 'valorCentavos') }; })
    .filter((v) => v.qtd).sort((a, b) => b.centavos - a.centavos);
}

// Os filtros da aba Pagamentos: só aparece o que o mês tem.
export function filtrosDoMes(linhas) {
  const opcoes = [
    { id: 'todos', nome: 'Tudo', cabe: () => true },
    ...VIAS.map((v) => ({ id: v.id, nome: v.nome, cabe: (l) => l.tipo === 'pagamento' && !l.recusado && l.via === v.id })),
    { id: 'recusados', nome: 'Recusados', cabe: (l) => l.recusado === true },
    { id: 'devolvidos', nome: 'Devolvidos', cabe: (l) => l.tipo === 'devolucao' || l.tipo === 'contestacao' },
  ];
  return opcoes.map((o) => ({ ...o, qtd: (linhas || []).filter(o.cabe).length })).filter((o) => o.id === 'todos' || o.qtd);
}
export const linhasDoMes = (conta) => [...(conta.pagamentos || []), ...(conta.movimentos || [])].sort(maisNovo);
// O total soma o que mexeu na conta: a recusa não entra, e a devolução tira.
export const totaisDasLinhas = (linhas) => {
  const l = pagosDe(linhas);
  return { qtd: l.length, valorCentavos: soma(l, 'valorCentavos'), taxaCentavos: soma(l, 'taxaCentavos'), liquidoCentavos: soma(l, 'liquidoCentavos') };
};

const MOVIMENTO = { devolucao: ['cinza', 'Devolvido ao aluno'], contestacao: ['rosa', 'Contestado no cartão'], ajuste: ['cinza', 'Acerto da Stripe'] };
export function situacaoDaLinha(l) {
  if (l.tipo !== 'pagamento') return { tom: MOVIMENTO[l.tipo][0], texto: MOVIMENTO[l.tipo][1] };
  if (l.recusado) return { tom: 'rosa', texto: 'Recusado' };
  if (l.contestado) return { tom: 'rosa', texto: 'Contestado' };
  if (l.devolvidoCentavos > 0) return { tom: 'cinza', texto: l.devolvidoCentavos >= l.valorCentavos ? 'Devolvido' : 'Devolvido em parte' };
  if (!l.libera) return { tom: 'azul', texto: 'A caminho' };
  return l.aCaminho ? { tom: 'azul', texto: `Cai em ${ddmm(l.libera)}` } : { tom: 'verde', texto: `Liberado em ${ddmm(l.libera)}` };
}
// A linha que o gestor pode devolver daqui (api/_payDevolver.js): 'devolver',
// 'terminar' (devolvida pelo painel da Stripe, com a parcela ainda paga) ou
// null. O Fit, o Coach e a cobrança sem parcela são do painel da Stripe.
export function devolucaoDaLinha(l) {
  if (l.tipo !== 'pagamento' || l.recusado || l.contestado || !l.tituloId || !l.leadId) return null;
  if (l.via === 'fit' || l.via === 'coach') return null;
  if (!(l.devolvidoCentavos > 0)) return 'devolver';
  return l.devolvidoCentavos >= l.valorCentavos && l.deixouPaga ? 'terminar' : null;
}
export const MOTIVOS_DA_DEVOLUCAO = Object.freeze([
  { id: 'errada', label: 'Cobrança errada' },
  { id: 'duplicada', label: 'Pagou duas vezes' },
  { id: 'desistencia', label: 'Aluno desistiu' },
  { id: 'outro', label: 'Outro' },
]);
// O que quem devolve precisa saber antes, na ordem da janela.
export function avisosDaDevolucao(l, { livreCentavos = null } = {}) {
  const parcela = l.deixouPaga
    ? 'A parcela volta a ficar em aberto. Se ela não for mais cobrada, cancele depois na ficha.'
    : 'A situação da parcela não muda.';
  if (l.devolvidoCentavos > 0) return ['O dinheiro já voltou para o aluno, pelo painel da Stripe. Falta só acertar a parcela.', parcela];
  const pix = l.forma === 'Pix';
  const falta = Number.isFinite(livreCentavos) && livreCentavos < l.valorCentavos;
  const saldo = !falta ? 'O dinheiro sai do seu saldo livre na Stripe.'
    : pix ? `Você tem ${dinheiro(livreCentavos)} livres na Stripe, menos que o valor. A devolução do Pix pode ser recusada até o próximo valor ser liberado.`
      : `Você tem ${dinheiro(livreCentavos)} livres na Stripe, menos que o valor. A devolução pode ficar esperando o próximo valor ser liberado.`;
  return [
    parcela,
    `${saldo}${l.taxaCentavos > 0 ? ` A taxa de ${dinheiro(l.taxaCentavos)} não volta para você.` : ''}`,
    pix ? 'O aluno recebe na conta de onde pagou.' : 'O aluno vê o valor na fatura do cartão em alguns dias.',
  ];
}
export function situacaoDoRepasse(r) {
  if (chegou(r)) return { tom: 'verde', texto: 'No banco' };
  if (vaiChegar(r)) return { tom: 'azul', texto: 'Saiu da Stripe' };
  return { tom: 'rosa', texto: r.status === 'canceled' ? 'Cancelado' : 'O banco devolveu' };
}

const SEMANA = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];
export const diaTexto = (dia, hoje) => (dia === hoje ? 'Hoje' : `${SEMANA[new Date(`${dia}T12:00:00Z`).getUTCDay()]}, ${ddmm(dia)}`);

// "− R$ 80,00", com o sinal antes do cifrão.
export const dinheiro = (centavos) => {
  const v = (Number(centavos) || 0) / 100;
  return v < 0 ? `− ${fmtBRL(-v)}` : fmtBRL(v);
};

// A planilha do mês. `nomeDe` é o da tela (o nome do aluno mora na Gestão).
export const COLUNAS_DA_PLANILHA = Object.freeze([
  ['dia', 'Dia'], ['hora', 'Hora'], ['aluno', 'Aluno'], ['descricao', 'O que é'], ['via', 'Veio por'], ['forma', 'Forma'],
  ['pago', 'Pago'], ['taxa', 'Taxa'], ['liquido', 'Fica com você'], ['situacao', 'Situação'],
].map(([key, label]) => ({ key, label })));
export function planilhaDoMes(linhas, nomeDe) {
  const numero = (c) => ((Number(c) || 0) / 100).toFixed(2).replace('.', ',');
  return (linhas || []).map((l) => ({
    dia: `${l.dia.slice(8, 10)}/${l.dia.slice(5, 7)}/${l.dia.slice(0, 4)}`, hora: l.hora, aluno: nomeDe(l), descricao: l.descricao,
    via: l.via ? nomeDaVia(l.via) : '', forma: l.forma || '', pago: numero(l.valorCentavos), taxa: numero(l.taxaCentavos),
    liquido: numero(l.liquidoCentavos), situacao: situacaoDaLinha(l).texto,
  }));
}

// Quem pagou e o quê, para a tela. A Stripe só tem o nome que a pessoa digitou
// no cartão, que pode ser de outra; vale o do cadastro.
const SEM_PARCELA = { fit: 'Assinante do STRONIX Fit', coach: 'Assinante do STRONIX Coach' };
export function quemPagou(l, { leadsById, contratosById }) {
  if (l.tipo === 'ajuste') return 'Stripe';
  return leadsById.get(l.leadId)?.name || contratosById.get(l.contratoId)?.leadName || SEM_PARCELA[l.via] || (l.leadId ? 'Cliente' : 'Fora da Gestão');
}
export function oQuePagou(l, { contratosById }) {
  if (l.tipo === 'ajuste') return l.descricao || 'Acerto da Stripe';
  const plano = contratosById.get(l.contratoId)?.planName;
  const parcela = [plano, l.rotulo].filter(Boolean).join(' · ');
  return parcela || l.descricao || (VIA[l.via] || VIA.outro).longo;
}
// Os leads que a tela precisa ler: o nome do contrato já vem com o App.
export const leadsParaLer = (linhas, contratosById) => (linhas || []).filter((l) => l.leadId && !contratosById.get(l.contratoId)?.leadName);

// As contas a pagar da academia (só na Gestão): o que é uma conta, como ela se
// divide em parcelas, em que dia cai no calendário e o que cada número da tela
// conta. Puro: quem fala com o banco é o contasWrites.js.
//
// O valor anda em centavos inteiros e o dia é texto AAAA-MM-DD, em Brasília.
// "Atrasada" nunca é gravada: é a conta em aberto com o vencimento antes de hoje.
import { gerarParcelas } from '../financeiro/titulos.js';
import { lerReais } from '../financeiro/recebimento.js';
import { brl, ddmmaaaa, diaValido, plural, somarDias } from '../financeiro/telaFinanceiro.js';

export const STATUS_CONTA = Object.freeze({ ABERTO: 'aberto', PAGO: 'pago', CANCELADO: 'cancelado' });

// Os tetos da regra de stronix_contas_pagar (contasPagarRules.test.js).
export const LIMITES_DA_CONTA = Object.freeze({
  descricao: 80, fornecedor: 80, obs: 500, codigoBarras: 60, pix: 140, motivo: 200,
  valorCentavos: 100000000, vezes: 60, documento: 20, contato: 80, categoria: 40, categorias: 40,
});
export const VEZES_MIN = 2;

// O id gravado nunca muda; o nome e a dica podem mudar.
const categoria = (id, nome, dica) => Object.freeze({ id, nome, dica });
export const CATEGORIAS = Object.freeze([
  categoria('pessoal', 'Pessoal', 'Salários, encargos, comissões e pró-labore'),
  categoria('ocupacao', 'Ocupação', 'Aluguel, condomínio e IPTU'),
  categoria('utilidades', 'Utilidades', 'Luz, água, internet e telefone'),
  categoria('equipamentos', 'Equipamentos e manutenção', 'Compra e conserto de aparelhos'),
  categoria('marketing', 'Marketing', 'Anúncios, material e eventos'),
  categoria('administrativo', 'Administrativo', 'Contador, material e limpeza'),
  categoria('impostos', 'Impostos e taxas', 'DAS, alvará e outras guias'),
  categoria('financeiro', 'Financeiro', 'Tarifas do banco e juros. A taxa da maquininha já sai do líquido: não lance aqui'),
  categoria('sistemas', 'Sistemas', 'Programas e assinaturas'),
  categoria('outros', 'Outros', 'O que não cabe nas outras'),
]);

// A lista da academia: as padrão, que ela pode renomear ou desligar, e as que
// ela criou. `gravadas` é o campo categorias de stronix_config/contasPagar.
export function categoriasDe(gravadas) {
  const lista = (Array.isArray(gravadas) ? gravadas : []).filter((c) => c?.id && c?.nome);
  const gravada = new Map(lista.map((c) => [c.id, c]));
  const completa = (c, dica) => ({ id: c.id, nome: gravada.get(c.id)?.nome || c.nome, dica, ativa: gravada.get(c.id)?.ativa !== false });
  return [
    ...CATEGORIAS.map((c) => completa(c, c.dica)),
    ...lista.filter((c) => !CATEGORIAS.some((p) => p.id === c.id)).map((c) => completa(c, '')),
  ];
}
export const nomeDaCategoria = (id, categorias = CATEGORIAS) => (categorias.find((c) => c.id === id)
  || categorias.find((c) => c.id === 'outros') || CATEGORIAS[CATEGORIAS.length - 1]).nome;

export const FORMAS_DE_PAGAR = Object.freeze(['Pix', 'Boleto', 'Transferência', 'Débito automático', 'Cartão', 'Dinheiro do caixa']);

const MES_RE = /^\d{4}-(0[1-9]|1[0-2])$/;
export const mesValido = (m) => typeof m === 'string' && MES_RE.test(m);
export const mesDoDia = (dia) => String(dia || '').slice(0, 7);
const limpo = (v, max) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const ouNull = (v) => v || null;

/* ── A situação ─────────────────────────────────────────────────────────── */

export const estaAberta = (c) => c?.status === STATUS_CONTA.ABERTO;
export const estaPaga = (c) => c?.status === STATUS_CONTA.PAGO;

// O tom é o das pílulas da tela Financeiro (Selo, em payPartes.jsx).
export const SITUACOES = Object.freeze({
  atrasada: Object.freeze({ nome: 'Atrasada', tom: 'rosa' }),
  hoje: Object.freeze({ nome: 'Vence hoje', tom: 'ambar' }),
  avencer: Object.freeze({ nome: 'A vencer', tom: 'ambar' }),
  paga: Object.freeze({ nome: 'Paga', tom: 'verde' }),
  cancelada: Object.freeze({ nome: 'Cancelada', tom: 'cinza' }),
});
export function situacaoDaConta(c, hoje) {
  if (estaPaga(c)) return 'paga';
  if (!estaAberta(c)) return 'cancelada';
  if (c.vencimento < hoje) return 'atrasada';
  return c.vencimento === hoje ? 'hoje' : 'avencer';
}

// O filtro Situação da tela. Sem escolha, tudo menos as canceladas.
export const FILTROS_DE_SITUACAO = Object.freeze([
  Object.freeze({ id: 'a-pagar', nome: 'A pagar' }),
  Object.freeze({ id: 'atrasadas', nome: 'Atrasadas' }),
  Object.freeze({ id: 'pagas', nome: 'Pagas' }),
  Object.freeze({ id: 'canceladas', nome: 'Canceladas' }),
]);
const PASSA = {
  'a-pagar': estaAberta,
  atrasadas: (c, hoje) => situacaoDaConta(c, hoje) === 'atrasada',
  pagas: estaPaga,
  canceladas: (c) => c.status === STATUS_CONTA.CANCELADO,
};
export function filtrarContas(contas, { cat = '', sit = '', hoje }) {
  const passa = PASSA[sit] || ((c) => c.status !== STATUS_CONTA.CANCELADO);
  return (contas || []).filter((c) => (!cat || c.categoriaId === cat) && passa(c, hoje));
}

const comparar = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
export const ordenarContas = (contas) => [...contas].sort((a, b) => comparar(a.vencimento, b.vencimento)
  || String(a.descricao).localeCompare(String(b.descricao), 'pt-BR') || comparar(a.id, b.id));

export const somaDasContas = (contas) => contas.reduce((s, c) => s + (Number(c.valorCentavos) || 0), 0);
// O que saiu: na paga, o valor com os juros e o desconto; nas outras, o da conta.
export const saiuDaConta = (c) => (estaPaga(c) ? Number(c.pagamento?.valorCentavos) || 0 : Number(c.valorCentavos) || 0);

/* ── Os números do alto e as listas ─────────────────────────────────────── */

export const DIAS_A_FRENTE = 7;
export const ultimoDosProximos = (hoje) => somarDias(hoje, DIAS_A_FRENTE - 1);
export const atrasadasDe = (abertas, hoje) => ordenarContas((abertas || []).filter((c) => estaAberta(c) && c.vencimento < hoje));
export const proximasDe = (abertas, hoje) => ordenarContas((abertas || [])
  .filter((c) => estaAberta(c) && c.vencimento >= hoje && c.vencimento <= ultimoDosProximos(hoje)));

// `abertas` são todas as em aberto e `pagas`, as pagas no mês da tela. Sem a
// leitura, null: a tela mostra um traço, nunca zero.
export function numerosDasContas({ abertas, pagas, hoje }) {
  const atrasadas = abertas ? atrasadasDe(abertas, hoje) : null;
  const proximas = abertas ? proximasDe(abertas, hoje) : null;
  return {
    proximas: proximas && { n: proximas.length, centavos: somaDasContas(proximas) },
    atrasadas: atrasadas && { n: atrasadas.length, centavos: somaDasContas(atrasadas) },
    pagas: pagas ? { n: pagas.length, centavos: pagas.reduce((s, c) => s + saiuDaConta(c), 0) } : null,
  };
}

// O número do submenu: o que já devia ter sido pago até hoje.
export const pedemAtencao = (abertas, hoje) => (abertas || []).filter((c) => estaAberta(c) && c.vencimento <= hoje).length;

/* ── O calendário ───────────────────────────────────────────────────────── */

const utc = (dia) => Date.UTC(Number(dia.slice(0, 4)), Number(dia.slice(5, 7)) - 1, Number(dia.slice(8, 10)));
export const DIAS_DA_SEMANA = Object.freeze(['seg', 'ter', 'qua', 'qui', 'sex', 'sáb', 'dom']);
export function limitesDoMes(mes) {
  const [a, m] = mes.split('-').map(Number);
  const ultimo = new Date(Date.UTC(a, m, 0)).getUTCDate();
  return { de: `${mes}-01`, ate: `${mes}-${String(ultimo).padStart(2, '0')}` };
}

// As semanas do mês, de segunda a domingo. O dia de fora do mês é null.
export function semanasDoMes(mes) {
  const { de, ate } = limitesDoMes(mes);
  const vazios = (new Date(utc(de)).getUTCDay() + 6) % 7;
  const dias = [...Array(vazios).fill(null)];
  for (let d = de; d <= ate; d = somarDias(d, 1)) dias.push(d);
  while (dias.length % 7) dias.push(null);
  return Array.from({ length: dias.length / 7 }, (_, i) => dias.slice(i * 7, i * 7 + 7));
}

// O dia no calendário: as contas dele, o total e a cor, que é a do que mais
// pede ação. O total soma o que falta pagar; com tudo pago, o que saiu.
const ORDEM_DA_COR = ['atrasada', 'hoje', 'avencer', 'paga', 'cancelada'];
export function diasComContas(contas, hoje) {
  const dias = new Map();
  for (const c of ordenarContas(contas || [])) dias.set(c.vencimento, [...(dias.get(c.vencimento) || []), c]);
  return new Map([...dias].map(([dia, lista]) => {
    const abertas = lista.filter(estaAberta);
    const tons = new Set(lista.map((c) => situacaoDaConta(c, hoje)));
    return [dia, {
      dia,
      contas: lista,
      situacao: ORDEM_DA_COR.find((s) => tons.has(s)),
      centavos: abertas.length ? somaDasContas(abertas) : lista.reduce((s, c) => s + saiuDaConta(c), 0),
      abertas: abertas.length,
    }];
  }));
}

// O que o leitor de tela diz do dia do calendário.
export function falaDoDia(d, hoje) {
  const oque = d.abertas ? 'para pagar' : d.situacao === 'paga' ? 'tudo pago' : 'canceladas';
  const atraso = d.abertas && d.dia < hoje ? ', atrasado' : '';
  return `${plural(d.contas.length, 'conta', 'contas')}, ${brl(d.centavos)} ${oque}${atraso}`;
}

const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
export const nomeDoMes = (mes) => (mesValido(mes) ? MESES[Number(mes.slice(5, 7)) - 1] : '');
export const mesPorExtenso = (mes) => (mesValido(mes) ? `${nomeDoMes(mes)} de ${mes.slice(0, 4)}` : '');
const SEMANA = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
export const diaPorExtenso = (dia) => (diaValido(dia)
  ? `${SEMANA[new Date(utc(dia)).getUTCDay()]}, ${Number(dia.slice(8))} de ${nomeDoMes(mesDoDia(dia))}` : '');

/* ── Lançar e editar ────────────────────────────────────────────────────── */

export const contaVazia = ({ vencimento = '' } = {}) => ({
  descricao: '', fornecedorId: null, fornecedorNome: '', categoriaId: '', valor: '', estimado: false, vencimento,
  competencia: '', repete: 'uma', vezes: '', fim: '', codigoBarras: '', pix: '', obs: '',
});
export const rascunhoDaConta = (c) => ({
  ...contaVazia(),
  descricao: c.descricao || '', fornecedorId: c.fornecedorId || null, fornecedorNome: c.fornecedorNome || '', categoriaId: c.categoriaId || '',
  valor: emReais(c.valorCentavos), estimado: c.valorEstimado === true, vencimento: c.vencimento || '',
  competencia: c.competencia && c.competencia !== mesDoDia(c.vencimento) ? c.competencia : '',
  codigoBarras: c.codigoBarras || '', pix: c.pix || '', obs: c.obs || '',
});
// O texto do campo de dinheiro: "1.234,56", sem o "R$".
export function emReais(centavos) {
  const n = Number(centavos) || 0;
  return n ? (n / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '';
}

const vezesDe = (r) => (r.repete === 'parcelas' ? Number(r.vezes) || 0 : 1);

// O que falta para lançar, na ordem da gaveta: { campo, texto } ou null.
export function problemaDaConta(r) {
  const falta = (campo, texto) => ({ campo, texto });
  if (!limpo(r.descricao, LIMITES_DA_CONTA.descricao)) return falta('descricao', 'Diga o que é a conta.');
  if (!r.categoriaId) return falta('categoria', 'Escolha a categoria.');
  const valor = lerReais(r.valor);
  if (!valor) return falta('valor', 'Digite o valor.');
  if (valor > LIMITES_DA_CONTA.valorCentavos) return falta('valor', 'O valor vai até R$ 1 milhão.');
  if (!diaValido(r.vencimento)) return falta('vencimento', 'Escolha o vencimento.');
  if (r.competencia && !mesValido(r.competencia)) return falta('competencia', 'O mês da conta não está completo.');
  if (r.repete === 'parcelas') {
    const n = vezesDe(r);
    if (!Number.isInteger(n) || n < VEZES_MIN || n > LIMITES_DA_CONTA.vezes) return falta('vezes', `Diga em quantas parcelas, de ${VEZES_MIN} a ${LIMITES_DA_CONTA.vezes}.`);
    if (valor < n) return falta('valor', 'O valor não dá para dividir em tantas parcelas.');
  }
  if (r.repete === 'mensal' && r.fim && (!mesValido(r.fim) || r.fim < mesDoDia(r.vencimento))) return falta('fim', 'O último mês não pode ser antes do primeiro.');
  return null;
}

// As parcelas de um rascunho sem problema, com o resto dos centavos na primeira.
export const parcelasDaConta = (r) => gerarParcelas({
  totalCentavos: lerReais(r.valor), vezes: vezesDe(r), primeiroVencimento: r.vencimento,
});

// "10 contas de R$ 450,00, de 10/01/2027 a 10/10/2027".
export function resumoDaConta(r) {
  if (problemaDaConta(r)) return '';
  if (r.repete === 'mensal') {
    const ate = r.fim ? `até ${mesPorExtenso(r.fim)}` : 'sem data para acabar';
    return `${r.estimado ? 'Cerca de ' : ''}${brl(lerReais(r.valor))} todo dia ${Number(r.vencimento.slice(8))}, a partir de ${ddmmaaaa(r.vencimento)}, ${ate}`;
  }
  const p = parcelasDaConta(r);
  if (p.length === 1) return `${brl(p[0].valorCentavos)}, vence em ${ddmmaaaa(p[0].vencimento)}`;
  const de = `de ${ddmmaaaa(p[0].vencimento)} a ${ddmmaaaa(p[p.length - 1].vencimento)}`;
  const iguais = p[0].valorCentavos === p[1].valorCentavos;
  return iguais
    ? `${p.length} contas de ${brl(p[0].valorCentavos)}, ${de}`
    : `${p.length} contas, a primeira de ${brl(p[0].valorCentavos)} e as outras de ${brl(p[1].valorCentavos)}, ${de}`;
}

// Os campos que a pessoa escreve, do jeito que vão para o banco. A competência
// (o mês a que a conta se refere) é o mês do vencimento quando ninguém diz outra.
export const camposDaConta = (r, { valorCentavos = lerReais(r.valor), vencimento = r.vencimento, competencia = r.competencia } = {}) => ({
  descricao: limpo(r.descricao, LIMITES_DA_CONTA.descricao),
  fornecedorId: r.fornecedorId || null,
  fornecedorNome: ouNull(limpo(r.fornecedorNome, LIMITES_DA_CONTA.fornecedor)),
  categoriaId: r.categoriaId,
  valorCentavos,
  vencimento,
  competencia: competencia || mesDoDia(vencimento),
  codigoBarras: ouNull(limpo(r.codigoBarras, LIMITES_DA_CONTA.codigoBarras)),
  pix: ouNull(limpo(r.pix, LIMITES_DA_CONTA.pix)),
  obs: ouNull(String(r.obs ?? '').trim().slice(0, LIMITES_DA_CONTA.obs)),
});

export const rotuloDaParcela = (c) => (c?.parcela ? `${c.parcela.n} de ${c.parcela.de}` : '');

// As outras parcelas em aberto que vencem depois desta (Cancelar as próximas).
export const proximasDoGrupo = (contas, c) => (c?.grupoId
  ? ordenarContas((contas || []).filter((x) => x.grupoId === c.grupoId && x.id !== c.id && estaAberta(x) && x.vencimento > c.vencimento)) : []);

/* ── Pagar ──────────────────────────────────────────────────────────────── */

// O que saiu do bolso é o valor da conta mais os juros, menos o desconto. A
// tela pede só o valor pago: a diferença vira juros ou desconto sozinha. Na
// conta de valor estimado não há diferença: o valor pago é o valor da conta.
export function pagamentoDoValor(valorCentavos, pagoCentavos, estimado = false) {
  const dif = estimado ? 0 : pagoCentavos - valorCentavos;
  return { valorCentavos: pagoCentavos, jurosCentavos: Math.max(0, dif), descontoCentavos: Math.max(0, -dif) };
}
export function textoDaDiferenca(valorCentavos, pagoCentavos, estimado = false) {
  if (estimado) return `O valor lançado era uma estimativa de ${brl(valorCentavos)}. Digite o da conta que chegou.`;
  if (!pagoCentavos || pagoCentavos === valorCentavos) return '';
  const { jurosCentavos, descontoCentavos } = pagamentoDoValor(valorCentavos, pagoCentavos);
  return jurosCentavos ? `${brl(jurosCentavos)} de juros ou multa` : `${brl(descontoCentavos)} de desconto. A conta fica paga, sem resto.`;
}

export function problemaDoPagamento({ contas, pagoCentavos, forma, data, hoje }) {
  if (!contas?.length) return 'Escolha pelo menos uma conta.';
  if (!FORMAS_DE_PAGAR.includes(forma)) return 'Escolha como foi pago.';
  const estimada = contas.length > 1 && contas.find((c) => c.valorEstimado);
  if (estimada) return `Falta confirmar o valor de ${estimada.descricao}. Pague essa sozinha.`;
  if (contas.length === 1 && !pagoCentavos) return 'Digite o valor pago.';
  if (contas.length === 1 && pagoCentavos > LIMITES_DA_CONTA.valorCentavos) return 'O valor vai até R$ 1 milhão.';
  if (!diaValido(data)) return 'Escolha o dia do pagamento.';
  return data > hoje ? 'O dia do pagamento não pode ser depois de hoje.' : '';
}

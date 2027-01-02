// Filtro de cada tela no endereço. Tabela única do que cada tela guarda na
// query, a leitura (query para os valores da tela) e a montagem (valores para
// query). Puro de propósito (sem React, sem Firebase, sem window): a tela
// deriva o filtro no render e troca filtro navegando.
//
// Regras que não podem mudar:
// - Ausente é o padrão, e o padrão nunca é escrito. A única exceção é o funil
//   das telas de lista, cujo padrão é de cada pessoa (o último funil usado):
//   omitir faria o mesmo link abrir em funis diferentes para duas pessoas.
// - Valor inválido ou que sumiu cai no padrão, sem aviso e sem erro na tela.
// - Nome, telefone, CPF e texto de busca nunca entram na query (ver routes.js).
// - Nome de parâmetro novo nunca pode ser invite, t ou ref: o App decide o
//   convite e a indicação pública por eles, antes do roteador.
// - O saneamento depende de dado que só a tela tem (usuários, funis, etapas,
//   meses comparáveis, se a pessoa vê o controle). Isso chega no `ctx`, que a
//   tela monta com useMemo e passa no render. Os Relatórios mandam também
//   `todayKey` (para o intervalo) e `origens` (o catálogo de origens).

import { CONTRACT_STATUS } from './contracts.js';
import { FOCO_ORDER, FOCO_GRUPOS } from './metaFocoCodes.js';
import { SOLO_TRAINING } from './professores.js';
import { GRUPOS_DE_NOTA } from './pesquisasTela.js';
import { addMonthsToKey, compareOptions } from './operacional/month.js';
import { FILTROS_DAS_NOTAS, MESES_A_FRENTE, MESES_ATRAS } from './notaFiscalMes.js';
import { PERIOD_SHORTCUTS, intervalRefusal } from './period.js';
import { FUNCOES, VINCULOS } from './equipe/ficha.js';
import { ACESSOS } from './equipe/equipe.js';
import { periodoDe, periodoValido } from './carreira/periodo.js';
import { PERIODO_PADRAO, diaValido, recusaDoIntervalo } from './financeiro/telaFinanceiro.js';
import { FILTROS_DE_SITUACAO } from './contasPagar/contas.js';
import { SITUACOES_FIT } from './financeiro/fit.js';
import { PERIODOS_VENDAS } from './financeiro/vendas.js';

const own = (obj, key) => typeof key === 'string' && Object.prototype.hasOwnProperty.call(obj, key);

const MES_RE = /^\d{4}-(0[1-9]|1[0-2])$/;
const DIA_RE = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;

// Lista separada por vírgula, sem vazio e sem espaço em volta.
const lista = (raw) => String(raw ?? '').split(',').map((s) => s.trim()).filter(Boolean);
const mesmaLista = (a = [], b = []) => a.length === b.length && a.every((x, i) => x === b[i]);

// Código da situação do contrato mais o sentinela de quem nunca teve contrato.
export const SEM_CONTRATO = 'sem_contrato';
export const SITUACOES = Object.freeze([...Object.values(CONTRACT_STATUS), SEM_CONTRATO]);

// As duas colunas terminais de Todos os leads não são etapa cadastrada, então
// não têm id de documento: viajam por código.
export const FASE_VENDA = 'venda';
export const FASE_PERDA = 'perda';

// Atalho de dia de Aulas e Visitas: código do endereço para o id da tela.
const DIA_POR_CODIGO = Object.freeze({ hoje: 'today', ontem: 'yesterday', amanha: 'tomorrow', andamento: 'ongoing' });
const CODIGO_POR_DIA = Object.freeze(Object.fromEntries(Object.entries(DIA_POR_CODIGO).map(([c, d]) => [d, c])));

// Categoria da Meta diária: o grupo da barra "Foco em". Visitas e aulas viram
// `compromissos`, e o resto segue as categorias do dia. Os links de antes da
// tela nova continuam valendo (visita_hoje e aula_hoje caem em compromissos) e
// `amanha`, que deixou de ser filtro, cai em "tudo". O `?meta=nova` da fase de
// testes não é mais lido e some na primeira troca de foco.
// Os códigos vêm de metaFocoCodes.js, o único lugar que lista os grupos.
const CAT_FOCO_POR_CODIGO = Object.freeze({
  ...Object.fromEntries(FOCO_ORDER.filter((v) => v !== 'all').map((v) => [v, v])),
  ...Object.fromEntries(Object.entries(FOCO_GRUPOS).flatMap(([grupo, slugs]) => slugs.map((s) => [s, grupo]))),
});
const FOCO_VALIDOS = new Set(Object.values(CAT_FOCO_POR_CODIGO));

// Definição de um parâmetro: em que campo da tela ele cai, como se lê um valor
// cru (null quando o nome não está no endereço) e como se escreve de volta
// (null quando é o padrão, ou quando não vale). As duas funções recebem o ctx
// e o que já foi lido nesta passada, porque comparar-com depende do mês.
const param = (campo, ler, escrever) => Object.freeze({ campo, ler, escrever });

// Dos últimos 12 meses ao atual. Só a tela que olha o que ainda vai vencer
// (Relatórios > Renovações) passa ctx.mesesAFrente.
const janelaDoMes = (v, ctx) =>
  MES_RE.test(v || '') && v <= addMonthsToKey(ctx.currentKey, ctx.mesesAFrente || 0) && v >= addMonthsToKey(ctx.currentKey, -11);

const mes = param(
  'monthKey',
  (raw, ctx) => (janelaDoMes(raw, ctx) ? raw : ctx.currentKey),
  (v, ctx) => (janelaDoMes(v, ctx) && v !== ctx.currentKey ? v : null),
);

// Mês de cadastro do Pipeline. Ao contrário dos painéis, o padrão é todos os
// meses (null), que é o quadro de sempre, então o mês atual também é escrito.
// Mês fora dos últimos 12 cai em todos os meses.
const mesDoQuadro = param(
  'monthKey',
  (raw, ctx) => (janelaDoMes(raw, ctx) ? raw : null),
  (v, ctx) => (janelaDoMes(v, ctx) ? v : null),
);

const comparar = param(
  'compareOn',
  (raw) => raw !== '0',
  (v) => (v === false ? '0' : null),
);

// Mês da comparação. O Gerencial passa a própria peneira (só mês com venda);
// as outras duas telas usam os doze meses anteriores ao mês exibido.
const mesesComparaveis = (ctx, monthKey) =>
  (typeof ctx.mesesComparaveis === 'function' ? ctx.mesesComparaveis(monthKey) : compareOptions(monthKey)) || [];

// O padrão é sempre o PRIMEIRO da lista de comparáveis: o mês anterior no
// Operacional e no CRM, o mês anterior com venda no Gerencial. Ele não é
// escrito, senão escolher na barra justamente a opção que já estava marcada
// sujaria o endereço com um valor que ninguém mudou.
const compararCom = param(
  'compareKey',
  (raw, ctx, ja) => (mesesComparaveis(ctx, ja.monthKey).includes(raw) ? raw : null),
  (v, ctx, ja) => {
    const opts = mesesComparaveis(ctx, ja.monthKey);
    return v && opts.includes(v) && v !== opts[0] ? v : null;
  },
);

const existe = (fonte, id) => (fonte || []).some((x) => x?.id === id);

const pessoa = param(
  'person',
  (raw, ctx) => (existe(ctx.users, raw) ? raw : 'all'),
  (v, ctx) => (v && v !== 'all' && existe(ctx.users, v) ? v : null),
);

// Funil do recorte do dashboard CRM: "todos" é o padrão, e funil apagado
// também vale "todos".
const funilRecorte = param(
  'funnel',
  (raw, ctx) => (existe(ctx.funis, raw) ? raw : 'all'),
  (v, ctx) => (v && v !== 'all' && existe(ctx.funis, v) ? v : null),
);

// Funil do Pipeline e de Todos os leads. O padrão é o último funil usado por
// esta pessoa, então ele é escrito sempre que vale, para o link querer dizer a
// mesma coisa para quem abrir do outro lado.
const funilDaTela = param(
  'funnel',
  (raw, ctx) => (existe(ctx.funis, raw) ? raw : (ctx.funilPadrao ?? null)),
  (v, ctx) => (existe(ctx.funis, v) ? v : null),
);

// Responsável, nos três estados: ausente é o padrão do papel, vazio é toda a
// equipe, e com ids é a lista escolhida. Quem não vê o controle na tela não é
// recortado por link nenhum.
const resp = param(
  'resp',
  (raw, ctx) => {
    const padrao = ctx.respPadrao || [];
    if (!ctx.podeResp || raw === null) return padrao;
    if (raw === '') return [];
    const ids = lista(raw).filter((id) => existe(ctx.users, id));
    return ids.length ? ids : padrao;
  },
  (v, ctx) => {
    if (!ctx.podeResp) return null;
    const ids = (Array.isArray(v) ? v : []).filter((id) => existe(ctx.users, id));
    return mesmaLista(ids, ctx.respPadrao || []) ? null : ids.join(',');
  },
);

const prof = param(
  'prof',
  (raw, ctx) => {
    if (!ctx.podeResp || !raw) return [];
    const podem = [SOLO_TRAINING, ...(ctx.professores || []).map((p) => p?.id)];
    return lista(raw).filter((id) => podem.includes(id));
  },
  (v, ctx) => {
    if (!ctx.podeResp) return null;
    const podem = [SOLO_TRAINING, ...(ctx.professores || []).map((p) => p?.id)];
    const ids = (Array.isArray(v) ? v : []).filter((id) => podem.includes(id));
    return ids.length ? ids.join(',') : null;
  },
);

const sit = param(
  'status',
  (raw, ctx) => (raw ? lista(raw).filter((s) => (ctx.situacoes || SITUACOES).includes(s)) : []),
  (v, ctx) => {
    const ids = (Array.isArray(v) ? v : []).filter((s) => (ctx.situacoes || SITUACOES).includes(s));
    return ids.length ? ids.join(',') : null;
  },
);

// Risco de abandono em Clientes, na ordem da lista: do mais grave ao mais
// tranquilo (riscoNaLista.js). Só com o Stronix 2.0 (ctx.riscoOn): sem o módulo
// a tela não tem o filtro, e o link não pode prender um que não se limpa.
export const RISCOS = Object.freeze(['sem_vir', 'alto', 'medio', 'baixo']);
const risco = param(
  'risco',
  (raw, ctx) => (ctx.riscoOn && raw ? RISCOS.filter((r) => lista(raw).includes(r)) : []),
  (v, ctx) => {
    const ids = ctx.riscoOn ? RISCOS.filter((r) => (Array.isArray(v) ? v : []).includes(r)) : [];
    return ids.length ? ids.join(',') : null;
  },
);

// Fase do funil. A tela guarda o NOME da etapa e o endereço leva o CÓDIGO (o id
// do documento, ou venda e perda nas duas colunas terminais), então renomear a
// etapa não quebra o link.
// A lista de etapas depende do funil, e o funil é lido antes da fase na mesma
// passada. Por isso ctx.etapas pode ser a lista pronta ou uma função que
// recebe o funil escolhido, que é como a tela de Todos os leads passa.
//
// As duas terminais vêm POR ÚLTIMO de propósito. O catálogo de etapas é livre,
// então nada impede uma academia de cadastrar uma etapa chamada "Venda". Na
// tela as duas já são a mesma opção (o filtro guarda o nome), e aqui o mapa de
// escrita é por nome, com o último ganhando: assim esse nome sempre vira o
// código `venda`, que é curto, estável e não muda se a etapa for apagada.
const codigosDeFase = (ctx, ja) => {
  const etapas = typeof ctx.etapas === 'function' ? ctx.etapas(ja?.funnel ?? null) : ctx.etapas;
  const pares = [];
  for (const e of etapas || []) if (e?.id && e?.name) pares.push([e.id, e.name]);
  pares.push([FASE_VENDA, 'Venda'], [FASE_PERDA, 'Perda']);
  return pares;
};

const fase = param(
  'stage',
  (raw, ctx, ja) => {
    if (!raw) return [];
    const por = new Map(codigosDeFase(ctx, ja));
    return lista(raw).filter((c) => por.has(c)).map((c) => por.get(c));
  },
  (v, ctx, ja) => {
    const por = new Map(codigosDeFase(ctx, ja).map(([c, nome]) => [nome, c]));
    const cods = (Array.isArray(v) ? v : []).filter((nome) => por.has(nome)).map((nome) => por.get(nome));
    return cods.length ? cods.join(',') : null;
  },
);

const ligado = (campo, quando = '1') => param(
  campo,
  (raw) => raw === quando,
  (v) => (v === true ? quando : null),
);

const dia = param(
  'day',
  (raw, ctx) => {
    const id = own(DIA_POR_CODIGO, raw) ? DIA_POR_CODIGO[raw] : null;
    if (id === 'ongoing' && !ctx.temAndamento) return 'today';
    return id || 'today';
  },
  (v, ctx) => {
    if (v === 'ongoing' && !ctx.temAndamento) return null;
    return v && v !== 'today' && own(CODIGO_POR_DIA, v) ? CODIGO_POR_DIA[v] : null;
  },
);

const dataDoPeriodo = (campo) => param(
  campo,
  (raw) => (DIA_RE.test(raw || '') ? raw : null),
  (v) => (DIA_RE.test(v || '') ? v : null),
);

// Professor visto pelo gestor na Meta diária (Meta do professor, 2B). Ausente é
// a Meta do próprio gestor e nunca se escreve.
const ativoNaMeta = (ctx, id) => Boolean(ctx.podeVerProf && id && (ctx.professoresAtivos || []).some((p) => p?.id === id));
const profMeta = param('prof', (raw, ctx) => (ativoNaMeta(ctx, raw) ? raw : null), (v, ctx) => (ativoNaMeta(ctx, v) ? v : null));

// Consultor visto pelo gestor na Meta diária, só para olhar (pedido do Johnny,
// 27/11/2026). Vale em toda academia, sem o módulo: o que depende do Stronix
// 2.0 é só o professor. Ausente é a Meta do próprio gestor.
const consultorNaMeta = (ctx, id) => Boolean(ctx.podeVerConsultor && id && (ctx.consultoresAtivos || []).some((c) => c?.id === id));
const consultorMeta = param('consultor', (raw, ctx) => (consultorNaMeta(ctx, raw) ? raw : null), (v, ctx) => (consultorNaMeta(ctx, v) ? v : null));

const cat = param(
  'cat',
  (raw) => (own(CAT_FOCO_POR_CODIGO, raw) ? CAT_FOCO_POR_CODIGO[raw] : 'all'),
  (v) => (FOCO_VALIDOS.has(v) ? v : null),
);

// Um dia em milissegundos, para o teto de largura do período. As datas são
// lidas em UTC de propósito: só interessa a distância entre elas, e assim o
// horário de verão não muda a conta.
const DIA_MS = 24 * 60 * 60 * 1000;
const emUTC = (s) => {
  const [a, m, d] = s.split('-').map(Number);
  const t = Date.UTC(a, m - 1, d);
  return new Date(t).getUTCDate() === d ? t : NaN;
};

// O dia que fica de pé quando a pessoa limpa o período. Com período ativo o dia
// é nulo (o período ganha), então cai em Hoje; sem período, a aba onde a pessoa
// está continua acesa. Mora aqui, e não dentro da tela, porque componente em
// JSX não é renderizado nos testes em node, e assim a regra tem teste.
export const diaAoLimparPeriodo = (day) => day || 'today';

// Regra que cruza dois parâmetros de Aulas e Visitas: o par de datas ganha do
// atalho de dia, e período torto (data que não existe, fim antes do início,
// mais de 30 dias, metade do par) cai fora inteiro, sem erro na tela. São as
// mesmas três recusas do popover da tela, para os dois lados negarem a mesma
// coisa.
function ajustaPeriodo(valores) {
  const ini = valores.de ? emUTC(valores.de) : NaN;
  const fim = valores.ate ? emUTC(valores.ate) : NaN;
  const vale = Number.isFinite(ini) && Number.isFinite(fim) && fim >= ini
    && (fim - ini) / DIA_MS <= 30;
  if (!vale) return { ...valores, de: null, ate: null };
  return { ...valores, day: null };
}

// Período (src/lib/period.js), por enquanto só nos Relatórios. A Visão geral
// passa a usar o mesmo quando o período personalizado dela for feito (spec
// 2026-09-25). `periodo` é um dos quatro atalhos; `de` e `ate` são o
// Personalizado e andam juntos. Precedência: `de`/`ate`, depois `periodo`,
// depois `mes`. Com período, o `mes` não vale, nem na leitura nem na escrita.
// O intervalo passa pela mesma recusa do balão (intervalRefusal), que precisa
// do dia de hoje: a tela manda `todayKey` no ctx. Sem ele, intervalo nenhum vale.
const intervaloValido = (ja, ctx) =>
  Boolean(ctx.todayKey) && intervalRefusal(ja?.de, ja?.ate, ctx.todayKey) === null;
const foraDoModoMes = (ja, ctx) => PERIOD_SHORTCUTS.includes(ja?.periodo) || intervaloValido(ja, ctx);

const periodoDoPainel = param(
  'periodo',
  (raw) => (PERIOD_SHORTCUTS.includes(raw) ? raw : null),
  (v, ctx, ja) => (PERIOD_SHORTCUTS.includes(v) && !intervaloValido(ja, ctx) ? v : null),
);

// A leitura guarda o valor cru, inclusive o torto: quem decide é o ajuste,
// que precisa saber que o intervalo foi pedido para cair no mês atual.
const dataDoPainel = (campo) => param(
  campo,
  (raw) => raw,
  (v, ctx, ja) => (intervaloValido(ja, ctx) ? v : null),
);

// Mesmo parâmetro, que só é escrito no modo mês.
const soNoModoMes = (p) => param(
  p.campo,
  p.ler,
  (v, ctx, ja) => (foraDoModoMes(ja, ctx) ? null : p.escrever(v, ctx, ja)),
);

// Regra que cruza os parâmetros do período. Intervalo pedido e recusado (data
// que não existe, fim antes do início, antes da janela de 12 meses, depois de
// hoje, metade do par) cai no mês atual, sem aviso, como o mês inválido. Com
// período que vale, o mês fica o atual e, na tela que tem mês de comparação,
// ele some.
// Não é o `ajustaPeriodo` de Aulas e Visitas (30 dias, sem a janela de 12
// meses): as duas regras são diferentes de propósito.
function ajustaPeriodoDoPainel(valores, ctx) {
  const semComparado = 'compareKey' in valores ? { compareKey: null } : {};
  if (valores.de !== null || valores.ate !== null) {
    const vale = intervaloValido(valores, ctx);
    return {
      ...valores,
      periodo: null,
      de: vale ? valores.de : null,
      ate: vale ? valores.ate : null,
      monthKey: ctx.currentKey,
      ...semComparado,
    };
  }
  if (valores.periodo) return { ...valores, monthKey: ctx.currentKey, ...semComparado };
  return valores;
}

// Origem dos Relatórios: o nome de uma origem do catálogo (o lead guarda o
// nome), ou todas. Origem que saiu do catálogo cai em todas.
const origem = param(
  'origem',
  (raw, ctx) => ((ctx.origens || []).includes(raw) ? raw : null),
  (v, ctx) => ((ctx.origens || []).includes(v) ? v : null),
);

// Plano e professor dos relatórios de Clientes: os ids escolhidos, dos que a
// tela oferece (ctx.planos e ctx.profs). O que saiu da lista é ignorado.
const escolhidos = (campo, oferta) => param(
  campo,
  (raw, ctx) => (raw ? lista(raw).filter((id) => existe(ctx[oferta], id)) : []),
  (v, ctx) => {
    const ids = (Array.isArray(v) ? v : []).filter((id) => existe(ctx[oferta], id));
    return ids.length ? ids.join(',') : null;
  },
);

// Filtro da lista dos Relatórios, no formato "tipo:valor"
// (situacao:matricularam, origem:Instagram, consultor:<id>). Aqui só se confere
// o formato; se o valor existe no submenu aberto, quem confere é a conta do
// submenu, que ignora o que não acha. Nunca leva nome, telefone ou CPF de
// lead: os tipos são fixos e os valores são códigos, ids e nomes de catálogo.
// O nome do catálogo não tem limite de tamanho, e o valor que passa do teto não
// se escreve: a linha da origem comprida clicaria sem filtrar nada. Por isso o
// teto é folgado (200 caracteres depois do tipo), só para o endereço não crescer
// sem fim.
const RECORTE_RE = /^[a-z-]+:.{1,200}$/u;
const CONTROLE_RE = /\p{Cc}/u;
const recorteValido = (v) => typeof v === 'string' && RECORTE_RE.test(v) && !CONTROLE_RE.test(v);
const recorte = param(
  'recorte',
  (raw) => (recorteValido(raw) ? raw : null),
  (v) => (recorteValido(v) ? v : null),
);

// Corte de Leads parados (Relatórios): "sem registro há mais de" 3, 7, 15 ou 30
// dias. O 7 é o padrão e não é escrito, e o que não é um desses quatro cai nele.
// Mora aqui, e não em src/lib/relatorios/, porque a conta de Leads parados
// importa o dailyGoal.js, que traz o lucide-react, e este arquivo é puro.
export const DIAS_PARADOS = Object.freeze([3, 7, 15, 30]);
export const DIAS_PARADOS_PADRAO = 7;
const diasParados = param(
  'dias',
  (raw) => (DIAS_PARADOS.map(String).includes(raw) ? Number(raw) : DIAS_PARADOS_PADRAO),
  (v) => (DIAS_PARADOS.includes(v) && v !== DIAS_PARADOS_PADRAO ? String(v) : null),
);

// Ordem da lista de Todos os leads. O cadastro mais novo primeiro é o padrão e
// não se escreve; 'acao' põe o atrasado na frente e o resto pela data da próxima
// ação, e 'contato' começa por quem está há mais tempo sem registro.
export const ORDENS_DE_LEADS = Object.freeze(['cadastro', 'acao', 'contato']);
const ordemDosLeads = param(
  'order',
  (raw) => (ORDENS_DE_LEADS.includes(raw) ? raw : 'cadastro'),
  (v) => (ORDENS_DE_LEADS.includes(v) && v !== 'cadastro' ? v : null),
);

// Tabela por tela. A ordem aqui é a ordem no endereço.
// O plano de carreira (spec 2026-11-26-plano-de-carreira-configuravel). A
// trilha da lista Carreira (`trilha`, ausente é todas) e o período (`ciclo`),
// que é a chave da trilha ('2027' ou '2027-1'), conferida pelo periodoValido.
// No perfil, a trilha vem no ctx (a da pessoa). Na lista, é a escolhida na
// pílula: sem ela, cada pessoa fica no período de agora da trilha dela e o
// `ciclo` não vale. O período de agora não se escreve.
const trilhaDaLista = param('trilha',
  (raw, ctx) => ((ctx.trilhas || []).some((t) => t.id === raw) ? raw : null),
  (v, ctx) => ((ctx.trilhas || []).some((t) => t.id === v) ? v : null));
const trilhaDoCtx = (ctx, valores) => ctx.trilha ?? (ctx.trilhas || []).find((t) => t.id === valores?.trilha) ?? null;
const ciclo = param('ciclo',
  (raw, ctx, out) => (periodoValido(trilhaDoCtx(ctx, out), raw, ctx.agora ?? new Date()) ? String(raw) : null),
  (v, ctx, valores) => {
    const t = trilhaDoCtx(ctx, valores);
    const agora = ctx.agora ?? new Date();
    if (!v || !periodoValido(t, v, agora)) return null;
    return v === periodoDe(t, agora)?.chave ? null : String(v);
  });

// Equipe & acessos (Configurações → Equipe). Ausente é Ativos e todas as
// funções, vínculos e acessos. A busca pelo nome nunca vai para o endereço.
// Os grupos da Meta do Coordenador e do Gestor (views/meta/MetaDaCoordenacao).
const GRUPOS_DA_COORDENACAO = ['voce', 'cancelar', 'renovar', 'vencidos', 'avaliacoes', 'equipe'];
const umDe = (campo, valores) => param(campo, (raw) => (valores.includes(raw) ? raw : null), (v) => (valores.includes(v) ? v : null));
const idDaCategoria = (v) => (typeof v === 'string' && /^[a-z0-9-]{1,40}$/.test(v) ? v : null);
const situacaoEquipe = param('situacao', (raw) => (raw === 'desligados' ? 'desligados' : 'ativos'), (v) => (v === 'desligados' ? 'desligados' : null));
// Tela Contratos (spec 2026-11-28-contratos-e-configuracoes): o que a tabela
// mostra (contratos ou freepass; ausente é tudo) e a modalidade, conferida
// contra as da academia (ctx.modalidades, os ids).
const tipoContrato = umDe('tipoContrato', ['contratos', 'freepass', 'adicionais']);
const modalidadeContrato = param(
  'modalidadeContrato',
  (raw, ctx) => ((ctx.modalidades || []).includes(raw) ? raw : null),
  (v, ctx) => ((ctx.modalidades || []).includes(v) ? v : null),
);

// Metas da academia (spec 2026-11-29-comissao-no-contrato-e-metas): o mês
// aberto, e ausente é o mês atual (ctx.currentKey). Vai de 12 meses para trás até
// dezembro do ano seguinte, para o gestor montar o ano seguinte inteiro (pedido
// do Johnny, 29/11/2026). As setas e o balão de mês e ano usam os mesmos
// limites (limitesDasMetas). Sem o ctx.currentKey (as outras seções), não vale.
export const limitesDasMetas = (currentKey) => ({
  primeiro: addMonthsToKey(currentKey, -12),
  ultimo: `${Number(String(currentKey).slice(0, 4)) + 1}-12`,
});
const janelaDasMetas = (v, ctx) => {
  if (!ctx.currentKey || !MES_RE.test(v || '')) return false;
  const { primeiro, ultimo } = limitesDasMetas(ctx.currentKey);
  return v >= primeiro && v <= ultimo;
};
const mesDasMetas = param(
  'mesMetas',
  (raw, ctx) => (janelaDasMetas(raw, ctx) ? raw : (ctx.currentKey || null)),
  (v, ctx) => (janelaDasMetas(v, ctx) && v !== ctx.currentKey ? v : null),
);

// A meta escolhida no acompanhamento: só um id das metas do mês aberto
// (ctx.metaIds). Sem ela, a tela mostra só a lista.
const metaEscolhida = param(
  'metaEscolhida',
  (raw, ctx) => ((ctx.metaIds || []).includes(raw) ? raw : null),
  (v, ctx) => ((ctx.metaIds || []).includes(v) ? v : null),
);

// O perfil aberto em Perfis de acesso (`novo` é o que ainda não existe). Sem
// ele, a página mostra a lista; o id que ninguém tem, quem trata é a página,
// que é quem sabe se os perfis já chegaram.
const idDePerfil = (v) => (/^[\w-]{1,80}$/.test(v || '') ? v : null);
const perfilEscolhido = param('perfilEscolhido', idDePerfil, idDePerfil);

// A aba de Comissões (spec 2026-11-29-comissoes, PR 2): ausente é Regras, e
// `mes` é a conta do mês da equipe. O mês reaproveita o `mes` das Metas.
const abaComissoes = umDe('abaComissoes', ['mes']);

// O grupo aberto na entrada das Configurações da Gestão: ausente é o primeiro
// grupo que a pessoa abre (ctx.grupos, os da sessão).
const grupoDasConfiguracoes = param(
  'grupoDasConfiguracoes',
  (raw, ctx) => ((ctx.grupos || []).slice(1).includes(raw) ? raw : null),
  (v, ctx) => ((ctx.grupos || []).slice(1).includes(v) ? v : null),
);

// A aba da configuração da nota fiscal, na Loja da Gestão (Johnny, 22/12/2026:
// "os menuzinhos no topo, um ao lado do outro"): ausente é Empresa.
export const ABAS_DA_NOTA = Object.freeze(['servico', 'texto', 'formas', 'cartao']);
const abaDaNota = umDe('abaDaNota', ABAS_DA_NOTA);

// Financeiro (spec 2026-12-01-financeiro-contas-a-receber). O `resp` é o de
// sempre, com a equipe toda como padrão para todos os papéis (a tela manda
// podeResp e respPadrao vazio). O período da aba A receber é um atalho
// (`periodo`, Esta semana é o padrão e não se escreve) ou o intervalo livre
// (`de` e `ate`, até 92 dias), que ganha do atalho. O dia do Caixa (`dia`)
// nunca passa de hoje (ctx.hoje), e hoje é o padrão. As regras do período são
// as de telaFinanceiro.js, as mesmas do balão.
const intervaloFinanceiro = (ja) => recusaDoIntervalo(ja?.de, ja?.ate) === null;
// A aba Vendas (spec 2026-12-02-financeiro-vendas) usa o mesmo período, com o
// padrão dela (ctx.periodoPadrao, o dia de hoje), e tem o Mês passado, que o A
// receber trata como o padrão dele (janelaAReceber).
const periodoPadrao = (ctx) => ctx.periodoPadrao || PERIODO_PADRAO;
const periodoAReceber = param(
  'periodoAReceber',
  (raw, ctx) => (PERIODOS_VENDAS.includes(raw) ? raw : periodoPadrao(ctx)),
  (v, ctx, ja) => (PERIODOS_VENDAS.includes(v) && v !== periodoPadrao(ctx) && !intervaloFinanceiro(ja) ? v : null),
);
// A leitura guarda o valor cru: quem decide se o par vale é o ajuste.
const dataDoFinanceiro = (campo) => param(campo, (raw) => raw, (v, ctx, ja) => (intervaloFinanceiro(ja) ? v : null));
const diaDoCaixa = param(
  'diaCaixa',
  (raw, ctx) => (diaValido(raw) && ctx.hoje && raw < ctx.hoje ? raw : (ctx.hoje || null)),
  (v, ctx) => (diaValido(v) && ctx.hoje && v < ctx.hoje ? v : null),
);
// A aba Notas fiscais (spec 2026-12-16-nota-fiscal-design): o mês das notas,
// ausente é o de hoje, e o filtro da lista por dia.
const mesDasNotas = param(
  'mesNotas',
  (raw, ctx) => (mesDeNotaValido(raw, ctx) ? raw : (ctx.hoje ? ctx.hoje.slice(0, 7) : null)),
  (v, ctx) => (mesDeNotaValido(v, ctx) && v !== ctx.hoje.slice(0, 7) ? v : null),
);
function mesDeNotaValido(v, ctx) {
  if (!ctx.hoje || !MES_RE.test(v || '')) return false;
  const atual = ctx.hoje.slice(0, 7);
  return v >= addMonthsToKey(atual, -MESES_ATRAS) && v <= addMonthsToKey(atual, MESES_A_FRENTE);
}
const FILTROS_NA_URL = FILTROS_DAS_NOTAS.map((f) => f.id).filter((id) => id !== 'todas');
const filtroDasNotas = param(
  'filtroNotas',
  (raw) => (FILTROS_NA_URL.includes(raw) ? raw : 'todas'),
  (v) => (FILTROS_NA_URL.includes(v) ? v : null),
);
const FILTROS_FIT_NA_URL = Object.keys(SITUACOES_FIT);
const filtroDoFit = param(
  'filtroFit',
  (raw) => (FILTROS_FIT_NA_URL.includes(raw) ? raw : 'todos'),
  (v) => (FILTROS_FIT_NA_URL.includes(v) ? v : null),
);
// As contas a pagar: o dia escolhido no calendário (dentro do mês da tela, que
// é o mesmo `mes` das notas), a categoria e a situação. Ausente é sem recorte.
const diaDeVencer = param(
  'diaPagar',
  (raw, ctx, ja) => (diaValido(raw) && raw.slice(0, 7) === ja?.mesNotas ? raw : null),
  (v, ctx, ja) => (diaValido(v) && v.slice(0, 7) === ja?.mesNotas ? v : null),
);
function ajustaFinanceiro(valores) {
  return intervaloFinanceiro(valores) ? valores : { ...valores, de: null, ate: null };
}

// Agenda e Ocupação (spec 2026-12-03-agendas). `semana` é a segunda-feira
// (AAAA-MM-DD) dentro de um ano para cada lado de hoje (ctx.hoje); ausente é a
// semana de hoje e não se escreve. Sem ctx.hoje, vale qualquer segunda e o
// padrão é null. `aula` é a chave {gradeId}_{AAAA-MM-DD}_{HHMM} e só vale com o
// dia dentro da semana escolhida, que a leitura já resolveu antes (ordem da tabela).
const diaMais = (s, n) => new Date(emUTC(s) + n * DIA_MS).toISOString().slice(0, 10);
const ehSegunda = (s) => DIA_RE.test(s || '') && Number.isFinite(emUTC(s)) && new Date(emUTC(s)).getUTCDay() === 1;
const segundaDe = (s) => { const d = new Date(emUTC(s)).getUTCDay(); return diaMais(s, d === 0 ? -6 : 1 - d); };
const semanaPadrao = (ctx) => (DIA_RE.test(ctx.hoje || '') && Number.isFinite(emUTC(ctx.hoje)) ? segundaDe(ctx.hoje) : null);
const semanaVale = (v, ctx) => {
  if (!ehSegunda(v)) return false;
  if (!DIA_RE.test(ctx.hoje || '') || !Number.isFinite(emUTC(ctx.hoje))) return true;
  return v >= diaMais(ctx.hoje, -366) && v <= diaMais(ctx.hoje, 366);
};
const semanaDaAgenda = param(
  'semana',
  (raw, ctx) => (semanaVale(raw, ctx) ? raw : semanaPadrao(ctx)),
  (v, ctx) => (semanaVale(v, ctx) && v !== semanaPadrao(ctx) ? v : null),
);
const modDaAgenda = param(
  'mod',
  (raw, ctx) => (existe(ctx.modalidades, raw) ? raw : null),
  (v, ctx) => (existe(ctx.modalidades, v) ? v : null),
);
const gradeDaAgenda = param(
  'grade',
  (raw, ctx) => (existe(ctx.grades, raw) ? raw : null),
  (v, ctx) => (existe(ctx.grades, v) ? v : null),
);
const profDaAgenda = param(
  'prof',
  (raw, ctx) => (existe(ctx.professores, raw) ? raw : null),
  (v, ctx) => (existe(ctx.professores, v) ? v : null),
);
const AULA_RE = /^[A-Za-z0-9-]+_(\d{4}-\d{2}-\d{2})_\d{4}$/;
const aulaDaSemana = (v, semana) => {
  const dia = AULA_RE.exec(v || '')?.[1];
  return Boolean(dia && ehSegunda(semana) && Number.isFinite(emUTC(dia)) && dia >= semana && dia <= diaMais(semana, 6));
};
const aulaAberta = param(
  'aula',
  (raw, ctx, ja) => (aulaDaSemana(raw, ja.semana) ? raw : null),
  (v, ctx, ja) => (aulaDaSemana(v, ja?.semana) ? v : null),
);

// A vista "Experimentais e visitas" da Agenda (horários de aula experimental
// e de visita, decisão do Johnny de 10/12/2026). Ausente é a das aulas da grade.
// `bloco` é o horário aberto nela (o id do horário da grade, h_ mais até 8;
// he_/hv_ são os do quadro antigo de Modalidades e unidades; ou r_ mais o id
// do agendamento fora da lista) e só vale com a vista.
const vistaDaAgenda = umDe('vista', ['exp']);
// O professor abre nas turmas dele; `todas` mostra as dos outros também.
const turmasDaAgenda = umDe('turmas', ['todas']);
const BLOCO_RE = /^(?:h[ev]?_[a-z0-9]{1,8}|r_[A-Za-z0-9]{1,40})$/;
const blocoAberto = param(
  'bloco',
  (raw, ctx, ja) => (ja.vista === 'exp' && BLOCO_RE.test(raw || '') ? raw : null),
  (v, ctx, ja) => (ja?.vista === 'exp' && BLOCO_RE.test(v || '') ? v : null),
);

// As Pesquisas dos alunos: a pesquisa que a tela mostra (ausente é a que está
// aberta ou a última com resposta), e o filtro dos comentários, pela nota e
// pelo professor.
const pesquisaDaTela = param(
  'pesquisa',
  (raw, ctx) => (existe(ctx.pesquisas, raw) ? raw : null),
  (v, ctx) => (existe(ctx.pesquisas, v) ? v : null),
);

const TABELA = {
  dashOperacional: { mes, comparar, 'comparar-com': compararCom, pessoa },
  dashCrm: { mes, comparar, 'comparar-com': compararCom, pessoa, funil: funilRecorte },
  dashGerencial: { mes, comparar, 'comparar-com': compararCom },
  kanban: { funil: funilDaTela, mes: mesDoQuadro, resp, atraso: ligado('overdue') },
  clientes: { sit, resp, risco },
  leads: { funil: funilDaTela, fase, resp, origem, ordem: ordemDosLeads },
  aulas: { dia, de: dataDoPeriodo('de'), ate: dataDoPeriodo('ate'), resp, prof },
  visitas: { dia, de: dataDoPeriodo('de'), ate: dataDoPeriodo('ate'), resp },
  dailyGoal: { cat, prof: profMeta, consultor: consultorMeta, ver: umDe('ver', ['minha']), foco: umDe('foco', GRUPOS_DA_COORDENACAO) },
  professores: { trilha: trilhaDaLista, ciclo },
  professorPerfil: { ciclo },
  consultorPerfil: { ciclo },
  settings: {
    sit: situacaoEquipe,
    funcao: umDe('funcao', FUNCOES),
    vinculo: umDe('vinculo', VINCULOS.map((v) => v.id)),
    acesso: umDe('acesso', ACESSOS),
    tipo: tipoContrato,
    mod: modalidadeContrato,
    mes: mesDasMetas,
    meta: metaEscolhida,
    aba: abaComissoes,
    perfil: perfilEscolhido,
    grupo: grupoDasConfiguracoes,
  },
  relatorios: {
    mes: soNoModoMes(mes),
    periodo: periodoDoPainel,
    de: dataDoPainel('de'),
    ate: dataDoPainel('ate'),
    dias: diasParados,
    resp,
    origem,
    funil: funilRecorte,
    plano: escolhidos('planoIds', 'planos'),
    prof: escolhidos('profIds', 'profs'),
    recorte,
    // A lista inteira de um relatório da STRONIX Gestão ("Ver todos"). Com
    // recorte, a lista já é a dele e o `lista` não precisa vir.
    lista: ligado('lista'),
  },
  agenda: { semana: semanaDaAgenda, mod: modDaAgenda, grade: gradeDaAgenda, prof: profDaAgenda, aula: aulaAberta, vista: vistaDaAgenda, turmas: turmasDaAgenda, bloco: blocoAberto },
  ocupacao: { semana: semanaDaAgenda, mod: modDaAgenda },
  loja: { aba: abaDaNota },
  pesquisas: { pesquisa: pesquisaDaTela, nota: umDe('nota', GRUPOS_DE_NOTA.map(([id]) => id)), prof: profDaAgenda },
  financeiro: {
    resp,
    periodo: periodoAReceber,
    de: dataDoFinanceiro('de'),
    ate: dataDoFinanceiro('ate'),
    dia: diaDoCaixa,
    mes: mesDasNotas,
    vence: diaDeVencer,
    // O id da categoria, que pode ser uma criada pela academia.
    cat: param('catPagar', idDaCategoria, idDaCategoria),
    sit: umDe('sitPagar', FILTROS_DE_SITUACAO.map((f) => f.id)),
    notas: filtroDasNotas,
    fit: filtroDoFit,
  },
};
// O endereço curto /<academia> é a mesma tela do Operacional.
TABELA.dashboard = TABELA.dashOperacional;
Object.freeze(TABELA);

const AJUSTES = Object.freeze({ aulas: ajustaPeriodo, visitas: ajustaPeriodo, relatorios: ajustaPeriodoDoPainel, financeiro: ajustaFinanceiro });

// Os nomes de cada tela, na ordem do endereço. Serve à varredura e ao teste.
export const SCREEN_PARAM_NAMES = Object.freeze(
  Object.fromEntries(Object.entries(TABELA).map(([tela, defs]) => [tela, Object.freeze(Object.keys(defs))])),
);

// Valores da tela a partir da query. Tela sem filtro devolve objeto vazio.
export function readScreenParams(screen, search, ctx = {}) {
  const defs = own(TABELA, screen) ? TABELA[screen] : null;
  if (!defs) return {};
  const q = new URLSearchParams(typeof search === 'string' ? search : '');
  const out = {};
  for (const [nome, def] of Object.entries(defs)) {
    out[def.campo] = def.ler(q.has(nome) ? q.get(nome) : null, ctx, out);
  }
  return own(AJUSTES, screen) ? AJUSTES[screen](out, ctx) : out;
}

// A vírgula separa lista e fica legível no endereço; o resto é codificado.
const escapa = (s) => encodeURIComponent(String(s)).replace(/%2C/g, ',');

// Query a partir dos valores da tela, na ordem da tabela e sem o que é padrão.
// Devolve '' ou '?a=b&c=d', pronto para colar depois do caminho.
export function screenParamsQuery(screen, valores, ctx = {}) {
  const defs = own(TABELA, screen) ? TABELA[screen] : null;
  if (!defs) return '';
  const v = valores || {};
  const partes = [];
  for (const [nome, def] of Object.entries(defs)) {
    const escrito = def.escrever(v[def.campo], ctx, v);
    if (escrito !== null && escrito !== undefined) partes.push(`${nome}=${escapa(escrito)}`);
  }
  return partes.length ? `?${partes.join('&')}` : '';
}

// O funil que uma tela de lista está mostrando, do endereço ou do último funil
// usado. É o único pedaço do filtro que faz sentido fora da tela: o App precisa
// dele para o cadastro rápido nascer no mesmo funil do quadro. Sem isso, abrir
// /leads?funil=<outro> por link e clicar em "Novo lead" cadastraria no funil
// de antes, porque o localStorage só muda quando alguém clica na aba de funil.
export function funnelFromSearch(screen, search, ctx = {}) {
  const defs = own(TABELA, screen) ? TABELA[screen] : null;
  if (!defs || defs.funil !== funilDaTela) return ctx.funilPadrao ?? null;
  const q = new URLSearchParams(typeof search === 'string' ? search : '');
  return funilDaTela.ler(q.has('funil') ? q.get('funil') : null, ctx);
}

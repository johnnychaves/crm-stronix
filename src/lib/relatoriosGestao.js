// O que cada relatório da STRONIX Gestão diz (desenho aprovado pelo Johnny em
// 27/12/2026: https://claude.ai/artifact/9bSWGpfQbwzXq5DBkM6LkF): o número do
// topo, a frase de achado, as divisões em barras, as linhas de pessoas e as
// colunas da lista. As contas são as de src/lib/relatorios/; aqui elas só viram
// texto. Puro, sem desenho: as telas ficam em src/views/relatorios/gestao/.
//
// Uma célula é { texto, tom, ponto, fraco, forte, segunda, tomDaSegunda }. O tom
// é a gravidade (Johnny, 27/12/2026): 'grave', 'atencao' e 'bom'; 'neutro',
// 'forte' e 'marca' não dizem gravidade.
import { fmtNum } from './format.js';
import { fmtDuration, plural } from './crm/format.js';
import { calendarDaysBetween } from './dates.js';
import { dayKeyOf, monthLabel, monthText } from './operacional/month.js';
import { shortNames } from './operacional/view.js';
import { CUT_PREFIX, fmtScreenDate, STAGE_SINCE_TEXT } from './relatorios/leads/base.js';
import { OUTCOME_LABEL as DESFECHO_DA_VISITA } from './relatorios/leads/visitas.js';
import { STAGE_NO_BASE_TEXT } from './relatorios/leads/perdas.js';
import { situacaoTexto } from './relatorios/clientes/base.js';
import { DESFECHOS } from './relatorios/clientes/renovacoes.js';
import { CUT_NOVATOS } from './relatorios/clientes/saidas.js';
import { DIAS_SEM_VIR, vezesTexto } from './relatorios/clientes/semVir.js';
import { MOTIVOS } from './relatorios/clientes/bloqueados.js';
import { reais, reaisInteiros } from './relatorios/clientes/comum.js';
import { emReais, emReaisInteiros } from './relatorios/financeiro/comum.js';

const TOM_DA_CONTA = Object.freeze({ emerald: 'bom', rose: 'grave', amber: 'atencao', brand: 'marca' });
const dias = (n) => plural(n, 'dia', 'dias');
const haQuanto = (n) => (n <= 0 ? 'Hoje' : n === 1 ? 'Ontem' : `Há ${n} dias`);
const minuscula = (t) => t.charAt(0).toLowerCase() + t.slice(1);
const hora = (d) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
const SEMANA = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];

const fraco = (texto) => ({ texto, fraco: true });
const ponto = (tom, texto) => ({ texto, tom, ponto: true });
const tinta = (tom, texto) => ({ texto, tom, forte: true });
const dinheiro = (centavos, extra) => (centavos ? { texto: emReais(centavos), forte: true, ...extra } : fraco('Nada'));

// ─── As divisões em barras ───────────────────────────────────────────────────

const parte = (n, total) => (total > 0 ? Math.round((n / total) * 100) : 0);

/** Quantos em cada linha, ou quanto dinheiro (`escreve`). */
function contagem(id, nome, rows, { escreve = fmtNum, ...extra } = {}) {
  const total = rows.reduce((s, r) => s + r.count, 0);
  const maior = Math.max(1, ...rows.map((r) => r.count));
  return {
    id, nome, ...extra,
    linhas: rows.map((r) => ({
      key: r.key, nome: r.name, nota: r.note || '', valor: escreve(r.count), antes: `${parte(r.count, total)}%`, barra: parte(r.count, maior), vazia: r.count === 0,
    })),
  };
}

/** A taxa de cada linha, com a base ao lado: "3 de 10". */
function taxa(id, nome, rows, nota) {
  return {
    id, nome, nota,
    linhas: rows.map((r) => {
      const base = r.decided ?? r.leads;
      return {
        key: r.key, nome: r.name, nota: r.note || '', vazia: r.leads === 0,
        valor: r.conv == null ? 'Sem base' : `${r.conv}%`, antes: base ? `${fmtNum(r.enrolled)} de ${fmtNum(base)}` : '', barra: r.conv ?? 0,
      };
    }),
  };
}

/**
 * Os números que não são um recorte por nome: as etapas, os desfechos, os
 * motivos. `soltos` são os que não somam o total (um cliente em dois números),
 * e por isso não levam porcentagem; `semBarra`, os que ficam à parte no fim.
 */
function numeros(id, nome, cells, { tons = {}, soltos = false, semBarra = [], escreve = fmtNum, total = null } = {}) {
  const valorDe = (c) => c.count ?? c.value;
  const comBarra = cells.filter((c) => !semBarra.includes(c.key));
  const soma = total ?? comBarra.reduce((s, c) => s + valorDe(c), 0);
  const maior = Math.max(1, ...comBarra.map(valorDe));
  return {
    id, nome,
    linhas: [...comBarra, ...cells.filter((c) => semBarra.includes(c.key))].map((c) => ({
      key: c.key,
      nome: c.name,
      nota: '',
      valor: escreve(valorDe(c)),
      antes: soltos || semBarra.includes(c.key) ? '' : `${parte(valorDe(c), soma)}%`,
      barra: semBarra.includes(c.key) ? null : parte(valorDe(c), maior),
      tom: tons[c.key] ?? TOM_DA_CONTA[c.tone] ?? 'neutro',
      vazia: valorDe(c) === 0,
    })),
  };
}

// ─── As colunas que se repetem ───────────────────────────────────────────────

const NOME = Object.freeze({ key: 'nome', label: 'Nome', w: 'minmax(0,1.5fr)', celula: (r) => ({ texto: r.name, forte: true }) });
const texto = (key, label, campo, w = 'minmax(0,1fr)', printWeight) => ({ key, label, w, printWeight, celula: (r) => (r[campo] ? { texto: r[campo] } : fraco('Não tem')) });
const pessoa = (key, label, campo, { curto }) => ({ key, label, w: '112px', celula: (r) => ({ texto: curto(r[campo]) }) });
const consultor = (aux) => pessoa('consultor', 'Consultor', 'owner', aux);
const PLANO = texto('plano', 'Plano', 'plan', 'minmax(0,1.2fr)', 1.5);
const dia = (key, label, campo, w, { ano }) => ({ key, label, w, celula: (r) => (r[campo] ? { texto: fmtScreenDate(r[campo], ano) } : fraco('Sem data')) });
const valor = (key, label, w, celula, printWeight) => ({ key, label, w, celula, direita: true, printWeight });

const SITUACAO = Object.freeze({ Cliente: 'bom', Perdido: 'grave' });
const situacaoDoLead = (nome) => ponto(SITUACAO[nome] ?? 'neutro', nome);
const DESFECHO_DO_LEAD = Object.freeze({ enrolled: 'Cliente', lost: 'Perdido', open: 'Em aberto' });
const TOM_DA_VISITA = Object.freeze({ veio: 'bom', faltou: 'grave', 'sem-desfecho': 'atencao', 'a-acontecer': 'neutro' });
const desfechoDaVisita = (r) => ponto(TOM_DA_VISITA[r.outcome], DESFECHO_DA_VISITA[r.outcome]);
const desfechoDaRenovacao = (r) => ponto(TOM_DA_CONTA[DESFECHOS[r.outcome].tone], DESFECHOS[r.outcome].pill);
const chegouAte = (r) => (r.outcome === 'enrolled' ? 'Matriculou' : r.attended ? 'Veio' : r.booked ? 'Agendou' : r.firstContactMin == null ? 'Sem contato' : 'Em contato');
const primeiroContato = (r) => (r.firstContactMin == null ? 'Sem contato' : fmtDuration(r.firstContactMin));
const oQue = (r) => (r.unit != null
  ? (r.unit === 'Sem unidade' ? 'Visita' : `Visita, ${r.unit}`)
  : (r.modality === 'Sem modalidade' ? 'Aula experimental' : `Aula de ${r.modality}`));
const proximo = (r, { ano, agora }, vazio) => {
  if (!r.next) return tinta('atencao', vazio);
  if (r.late > 0) return tinta('grave', `Atrasado ${dias(r.late)}`);
  return { texto: dayKeyOf(r.next) === dayKeyOf(agora) ? 'Hoje' : fmtScreenDate(r.next, ano) };
};
const MOVIMENTO = Object.freeze({ entraram: 'bom', voltaram: 'bom', cancelaram: 'grave', venceram: 'grave', trancados: 'neutro' });
const situacaoDoCliente = (r) => (MOVIMENTO[r.grupo] ? ponto(MOVIMENTO[r.grupo], situacaoTexto(r)) : fraco('Ativo'));
const semVirHa = (r) => tinta(r.dias > 30 ? 'grave' : null, dias(r.dias));
// Parcela vencida é sempre vermelha (Johnny, 27/12/2026).
const atraso = (r) => tinta('grave', dias(r.dias));
const motivoDoBloqueio = (r) => (r.solto ? 'Liberado' : r.motivos.map((m) => MOTIVOS[m]).join(' e '));
const tempoDoBloqueio = (r) => {
  if (r.solto) return `Volta a bloquear em ${dias(r.dias + 1)}`;
  if (!r.bloqueado) return r.dias === 0 ? 'Bloqueia ainda hoje' : `Bloqueia em ${dias(r.dias)}`;
  return r.dias === 0 ? 'Desde hoje' : haQuanto(r.dias);
};

const AVISO_AGENDAMENTOS = 'Antes de setembro de 2026 os agendamentos estão incompletos, porque a visita só tem registro desde 18/08/2026. Por isso a comparação não aparece.';
const AVISO_SO_MINHAS = 'Aqui estão só as parcelas dos seus clientes.';
const primeira = (rows) => (rows[0]?.count ? rows[0] : null);

// ─── Os 13 relatórios ────────────────────────────────────────────────────────

/**
 * O que cada relatório diz. `r` é o resultado da conta.
 * - nome, frase: o título e a pergunta (a pergunta só vai para o papel);
 * - um, dois, todos: o nome de uma linha, de várias e o da lista inteira;
 * - topo(r): { valor, rotulo } do número grande; achado(r): a frase;
 * - variacao(r): o crmDelta do número grande; menos: subir é ruim;
 * - porDia: o gráfico, com a data (e o valor) de cada linha;
 * - divisoes(r): as barras, a primeira é a que abre;
 * - ordem(r): a ordem das pessoas, quando não é a da conta;
 * - sub, lado: a linha de baixo e o que fica à direita de cada pessoa;
 * - colunas(aux, r): as da lista; avisos(r, { parcial }): o texto do fim.
 */
export const RELATORIOS_DA_GESTAO = Object.freeze({
  entrada: {
    nome: 'Entrada de leads', frase: 'Quantos leads chegaram no período, de onde e para qual consultor.',
    um: 'lead', dois: 'leads', todos: 'Todos os leads',
    topo: (r) => ({ valor: fmtNum(r.total), rotulo: r.total === 1 ? 'lead novo' : 'leads novos' }),
    variacao: (r) => r.delta,
    achado: (r) => { const p = primeira(r.bySource); return p ? `${p.name} trouxe mais: ${fmtNum(p.count)} de ${fmtNum(r.total)}` : 'Nenhum lead no período'; },
    porDia: { data: (l) => l.createdAt, melhor: 'Melhor dia' },
    divisoes: (r) => [contagem('origem', 'Origem', r.bySource), contagem('consultor', 'Consultor', r.byOwner), contagem('funil', 'Funil', r.byFunnel)],
    sub: (l, { curto }) => `${l.source} · ${curto(l.owner)}`,
    lado: (l) => situacaoDoLead(l.situation),
    colunas: (aux) => [
      NOME, texto('origem', 'Origem', 'source', 'minmax(0,1fr)', 1.25), texto('etapa', 'Etapa', 'stage'),
      { key: 'cadastro', label: 'Chegou em', w: '120px', printWeight: 1, celula: (l) => ({ texto: `${fmtScreenDate(l.createdAt, aux.ano)}, ${hora(l.createdAt)}` }) },
      consultor(aux), { key: 'situacao', label: 'Hoje', w: '112px', celula: (l) => situacaoDoLead(l.situation) },
    ],
  },
  conversao: {
    nome: 'Conversão', frase: 'Dos leads que chegaram no período, quantos agendaram, vieram e se matricularam até hoje.',
    um: 'lead', dois: 'leads', todos: 'Todos os leads do período',
    topo: (r) => ({ valor: r.conversion.value == null ? 'Sem base' : `${r.conversion.value}%`, rotulo: r.conversion.value == null ? '' : 'viraram clientes' }),
    variacao: (r) => r.conversion.delta,
    achado: (r) => (r.totals.leads ? `De ${plural(r.totals.leads, 'lead', 'leads')}, ${fmtNum(r.totals.enrolled)} ${r.totals.enrolled === 1 ? 'matriculou' : 'matricularam'}` : 'Nenhum lead no período'),
    divisoes: (r) => [
      numeros('etapa', 'Etapa', r.tiles.map((t) => (t.key ? t : { ...t, name: 'Leads' })), {
        total: r.totals.leads,
        tons: { null: 'forte', 'situacao:agendaram': 'forte', 'situacao:vieram': 'forte', 'situacao:matricularam': 'marca', 'situacao:perderam': 'grave' },
      }),
      taxa('origem', 'Origem', r.bySource, 'De quem chegou, quantos matricularam.'),
      taxa('consultor', 'Consultor', r.byOwner, 'De quem chegou, quantos matricularam.'),
      taxa('rapidez', 'Rapidez do 1º contato', r.totals.leads ? r.bySpeed : [], 'Do cadastro à primeira conversa com a equipe.'),
    ],
    sub: (l) => `${l.source} · 1º contato: ${minuscula(primeiroContato(l))}`,
    lado: (l) => situacaoDoLead(DESFECHO_DO_LEAD[l.outcome]),
    colunas: (aux) => [
      NOME, texto('origem', 'Origem', 'source', 'minmax(0,1fr)', 1.25),
      { key: 'contato', label: '1º contato em', w: '124px', printWeight: 1, celula: (l) => (l.firstContactMin == null ? fraco('Sem contato') : { texto: primeiroContato(l) }) },
      { key: 'chegou', label: 'Chegou até', w: '120px', celula: (l) => ({ texto: chegouAte(l) }) },
      consultor(aux), { key: 'desfecho', label: 'Hoje', w: '112px', printWeight: 1.1, celula: (l) => situacaoDoLead(DESFECHO_DO_LEAD[l.outcome]) },
    ],
    avisos: (r, { parcial }) => (parcial ? [AVISO_AGENDAMENTOS.replace('a comparação não aparece', 'Agendaram e Vieram podem estar menores do que foram')] : []),
  },
  'visitas-e-aulas': {
    nome: 'Visitas e aulas', frase: 'As visitas e aulas experimentais marcadas para o período e o que aconteceu em cada uma.',
    um: 'agendamento', dois: 'agendamentos', todos: 'Todos os agendamentos',
    topo: (r) => ({ valor: r.attendance.value == null ? 'Sem base' : `${r.attendance.value}%`, rotulo: r.attendance.value == null ? '' : 'compareceram' }),
    variacao: (r) => r.attendance.delta,
    achado: (r) => (r.totals.total ? `${fmtNum(r.totals.came)} ${r.totals.came === 1 ? 'veio' : 'vieram'} e ${fmtNum(r.totals.missed)} ${r.totals.missed === 1 ? 'faltou' : 'faltaram'}` : 'Nada marcado no período'),
    divisoes: (r) => [
      numeros('desfecho', 'Desfecho', r.tiles.filter((t) => t.key), {
        tons: { 'situacao:vieram': 'bom', 'situacao:faltaram': 'grave', 'situacao:sem-desfecho': 'atencao' },
      }),
      contagem('tipo', 'Visita ou aula', r.byType),
      taxa('professor', 'Professor', r.byProfessor, 'De quem veio à aula, quantos matricularam.'),
      contagem('consultor', 'Consultor', r.byOwner),
      contagem('modalidade', 'Modalidade', r.byModality, { nota: 'Só as aulas experimentais.' }),
      contagem('unidade', 'Unidade', r.byUnit, { nota: 'Só as visitas.' }),
    ],
    ordem: () => (a, b) => b.at - a.at,
    sub: (l, { ano }) => `${oQue(l)} · ${fmtScreenDate(l.at, ano)}, ${hora(l.at)}`,
    lado: desfechoDaVisita,
    colunas: (aux) => [
      NOME, { key: 'tipo', label: 'O quê', w: 'minmax(0,1.2fr)', printWeight: 1.8, celula: (l) => ({ texto: oQue(l) }) },
      { key: 'diaHora', label: 'Dia e hora', w: '164px', printWeight: 1.5, celula: (l) => ({ texto: `${SEMANA[l.at.getDay()]}, ${fmtScreenDate(l.at, aux.ano)} às ${hora(l.at)}` }) },
      { key: 'professor', label: 'Professor', w: '112px', celula: (l) => (l.professor ? { texto: aux.curto(l.professor) } : fraco('Não tem')) },
      consultor(aux), { key: 'desfecho', label: 'Desfecho', w: '128px', printWeight: 1.1, celula: desfechoDaVisita },
    ],
    avisos: (r, { parcial }) => (parcial ? [AVISO_AGENDAMENTOS] : []),
  },
  perdas: {
    nome: 'Perdas', frase: 'Os leads perdidos no período, com o motivo e a etapa em que saíram.',
    um: 'perda', dois: 'perdas', todos: 'Todas as perdas', menos: true,
    topo: (r) => ({ valor: fmtNum(r.total), rotulo: r.total === 1 ? 'lead perdido' : 'leads perdidos' }),
    variacao: (r) => r.delta,
    achado: (r) => { const p = primeira(r.byReason); return p ? `Motivo mais comum: ${minuscula(p.name)}, ${fmtNum(p.count)}` : 'Nenhuma perda no período'; },
    porDia: { data: (l) => l.lostAt, melhor: 'Pior dia' },
    divisoes: (r) => [
      contagem('motivo', 'Motivo', r.byReason),
      ...(r.stageBase === 'none' ? [] : [contagem('etapa', 'Etapa em que saiu', r.byStage)]),
      contagem('origem', 'Origem', r.bySource), contagem('consultor', 'Consultor', r.byOwner),
    ],
    sub: (l, { curto }) => `${l.reason} · ${curto(l.owner)}`,
    lado: (l, { ano }) => ({ texto: fmtScreenDate(l.lostAt, ano) }),
    colunas: (aux) => [
      NOME, texto('motivo', 'Motivo', 'reason', 'minmax(0,1.3fr)'),
      { key: 'etapa', label: 'Etapa em que saiu', w: '148px', celula: (l) => (l.stage === STAGE_NO_BASE_TEXT ? fraco(l.stage) : { texto: l.stage }) },
      dia('perda', 'Perdido em', 'lostAt', '96px', aux), consultor(aux),
    ],
    avisos: (r) => [
      'Quem foi perdido e depois voltou para o funil, ou se matriculou, não aparece aqui.',
      ...(r.stageBase === 'full' ? [] : [`A etapa da perda só é gravada desde ${STAGE_SINCE_TEXT}.`]),
    ],
  },
  parados: {
    nome: 'Leads parados', frase: 'Quem está em aberto agora sem próximo passo, com contato atrasado ou sem registro há dias.',
    um: 'lead parado', dois: 'leads parados', todos: 'Todos os parados', menos: true,
    topo: (r) => ({ valor: fmtNum(r.total), rotulo: `de ${fmtNum(r.open)} em aberto` }),
    achado: (r) => (r.total ? `${fmtNum(r.tiles[0].value)} sem próximo contato marcado` : 'Todos têm próximo passo e registro recente'),
    divisoes: (r) => [
      numeros('situacao', 'O que falta', r.tiles, { soltos: true, tons: { 'situacao:sem-proximo-passo': 'atencao', 'situacao:atrasado': 'grave' } }),
      contagem('consultor', 'Consultor', r.byOwner),
    ],
    sub: (l, { curto }) => `${l.stage} · ${curto(l.owner)}`,
    lado: (l, aux) => proximo(l, aux, 'Sem próximo'),
    colunas: (aux) => [
      NOME, texto('etapa', 'Etapa', 'stage'),
      { key: 'registro', label: 'Último registro', w: '128px', printWeight: 1, celula: (l) => (l.lastAt ? { texto: haQuanto(calendarDaysBetween(l.lastAt, aux.agora) ?? 0) } : fraco('Nenhum')) },
      { key: 'proximo', label: 'Próximo contato', w: '156px', celula: (l) => proximo(l, aux, 'Nenhum') }, consultor(aux),
    ],
    avisos: (r) => (r.total ? ['Um lead pode estar em mais de um número. Quem chegou há menos de 24 horas ainda não conta como sem próximo passo.'] : []),
  },
  base: {
    nome: 'Base de clientes', frase: 'Quem é cliente hoje e o que mudou no período.',
    um: 'cliente', dois: 'clientes', todos: 'Todos os clientes ativos',
    topo: (r) => ({ valor: fmtNum(r.total), rotulo: r.total === 1 ? 'cliente ativo' : 'clientes ativos' }),
    saldo: (r) => r.total - r.inicio,
    achado: (r) => {
      const n = (id) => r.cells.find((c) => c.key === `situacao:${id}`)?.value ?? 0;
      const e = n('entraram') + n('voltaram');
      const s = n('cancelaram') + n('venceram');
      return `${fmtNum(e)} ${e === 1 ? 'entrou' : 'entraram'} e ${fmtNum(s)} ${s === 1 ? 'saiu' : 'saíram'}`;
    },
    divisoes: (r) => [
      numeros('situacao', 'O que mudou', r.cells, { soltos: true, tons: { 'situacao:trancados': 'neutro' } }),
      contagem('plano', 'Plano', r.byPlan), contagem('consultor', 'Consultor', r.byOwner),
      contagem('professor', 'Professor', r.byProf), contagem('tempo', 'Tempo de casa', r.byTempo),
    ],
    // Quem termina antes vem primeiro. Quem saiu ou trancou fica na ordem da conta.
    ordem: (r) => (r.grupo ? null : (a, b) => (a.fim?.getTime() ?? Infinity) - (b.fim?.getTime() ?? Infinity) || 0),
    sub: (l, { curto }) => `${l.plan} · ${curto(l.owner)}`,
    lado: (l, { ano }) => (['ativos', 'entraram', 'voltaram'].includes(l.grupo) ? { texto: l.fim ? `até ${fmtScreenDate(l.fim, ano)}` : '' } : situacaoDoCliente(l)),
    colunas: (aux) => [
      NOME, PLANO, dia('contratoAte', 'Contrato até', 'fim', '108px', aux), texto('clienteHa', 'Cliente há', 'tempo', '128px'),
      consultor(aux), { key: 'situacao', label: 'Situação', w: '148px', printWeight: 1.55, celula: situacaoDoCliente },
    ],
    avisos: (r) => (r.fora ? [r.fora] : []),
  },
  renovacoes: {
    nome: 'Renovações', frase: 'Os contratos que vencem no período e o que aconteceu com cada um.',
    um: 'contrato', dois: 'contratos', todos: 'Todos os contratos',
    topo: (r) => (r.rate == null
      ? { valor: fmtNum(r.total), rotulo: r.total === 1 ? 'contrato vence' : 'contratos vencem' }
      : { valor: `${r.rate}%`, rotulo: 'renovaram' }),
    variacao: (r) => r.delta,
    achado: (r) => (!r.total ? 'Nenhum contrato vence no período' : r.decided ? `${fmtNum(r.renewed)} de ${fmtNum(r.decided)} já decididos` : 'Ninguém decidiu ainda'),
    divisoes: (r) => [
      numeros('situacao', 'Situação', r.cells.filter((c) => c.key)),
      ...[['consultor', 'Consultor', r.byOwner], ['plano', 'Plano', r.byPlan], ['professor', 'Professor', r.byProf]]
        .map(([id, nome, rows]) => taxa(id, nome, rows, 'De quem já decidiu, quantos renovaram.')),
    ],
    sub: (l, { ano }) => `${l.plan} · vence ${fmtScreenDate(l.vence, ano)}`,
    lado: desfechoDaRenovacao,
    colunas: (aux) => [
      NOME, PLANO, dia('vence', 'Vence em', 'vence', '92px', aux),
      { key: 'ultimo', label: 'Último contato', w: '124px', celula: (l) => (l.contato ? { texto: haQuanto(calendarDaysBetween(l.contato, aux.agora) ?? 0) } : fraco('Nenhum')) },
      consultor(aux), { key: 'situacao', label: 'Situação', w: '172px', printWeight: 1.5, celula: desfechoDaRenovacao },
    ],
  },
  saidas: {
    nome: 'Saídas', frase: 'Quem deixou de ser cliente no período, por que saiu e quanto pagava.',
    um: 'saída', dois: 'saídas', todos: 'Todas as saídas', menos: true,
    topo: (r) => ({ valor: fmtNum(r.total), rotulo: r.total === 1 ? 'cliente saiu' : 'clientes saíram' }),
    variacao: (r) => r.delta,
    achado: (r) => (r.total ? `${r.total === 1 ? 'Pagava' : 'Pagavam'} ${reaisInteiros(r.porMes)} por mês` : 'Ninguém saiu no período'),
    divisoes: (r) => [
      contagem('motivo', 'Motivo', r.byReason), contagem('plano', 'Plano', r.byPlan), contagem('tempo', 'Tempo de casa', r.byTempo),
      contagem('consultor', 'Consultor', r.byOwner), contagem('professor', 'Professor', r.byProf),
      numeros('situacao', 'Como saiu', r.cells.filter((c) => c.key !== CUT_NOVATOS)),
    ],
    sub: (l) => `${l.motivo} · ${l.plan}`,
    lado: (l, { ano }) => ({ texto: fmtScreenDate(l.quando, ano) }),
    colunas: (aux) => [
      NOME, texto('motivo', 'Motivo', 'motivo', 'minmax(0,1.2fr)', 1.7), PLANO, dia('saiu', 'Saiu em', 'quando', '84px', aux),
      { key: 'eraHa', label: 'Era cliente há', w: '128px', celula: (l) => ({ texto: l.tempo }) },
      valor('pagava', 'Pagava', '84px', (l) => (l.mensal ? { texto: reaisInteiros(l.mensal) } : fraco('Nada')), 0.8),
    ],
    avisos: () => ['Quem não renovou conta no dia em que o contrato venceu. O Gerencial espera a tolerância da renovação, então o número de lá pode ser diferente. Contrato trancado não é saída.'],
  },
  'sem-vir': {
    nome: 'Clientes sem vir', frase: `Clientes com contrato valendo que não passam na catraca há mais de ${DIAS_SEM_VIR} dias.`,
    um: 'cliente', dois: 'clientes', todos: 'Todos os clientes sem vir', menos: true,
    topo: (r) => ({ valor: fmtNum(r.total), rotulo: `há mais de ${DIAS_SEM_VIR} dias` }),
    achado: (r) => { const n = r.cells.find((c) => c.key === 'situacao:sem-contato')?.value ?? 0; return r.total ? `Com ${fmtNum(n)} ninguém falou ainda` : 'Todos vieram nos últimos dias'; },
    divisoes: (r) => [
      numeros('situacao', 'Tempo sem vir', r.cells, { semBarra: ['situacao:sem-contato'] }),
      contagem('professor', 'Professor', r.byProf), contagem('plano', 'Plano', r.byPlan),
      contagem('consultor', 'Consultor', r.byOwner), contagem('tempo', 'Tempo de casa', r.byTempo),
    ],
    sub: (l, { curto, agora }) => `${curto(l.prof)} · ${l.contato ? `contato ${minuscula(haQuanto(calendarDaysBetween(l.contato, agora) ?? 0))}` : 'ninguém falou'}`,
    lado: semVirHa,
    colunas: (aux) => [
      NOME, { key: 'dias', label: 'Sem vir há', w: '92px', celula: semVirHa },
      { key: 'ultima', label: 'Última vez', w: '112px', celula: (l) => (l.ultima ? { texto: fmtScreenDate(l.ultima, aux.ano) } : fraco('Ainda não veio')) },
      { key: 'vinha', label: 'Vinha por semana', w: '124px', printWeight: 1.25, celula: (l) => (l.vinha == null ? fraco('Sem registro') : { texto: vezesTexto(l.vinha) }) },
      pessoa('professor', 'Professor', 'prof', aux),
      { key: 'contato', label: 'Contato', w: '124px', celula: (l) => (l.contato ? fraco(haQuanto(calendarDaysBetween(l.contato, aux.agora) ?? 0)) : tinta(null, 'Ninguém falou')) },
    ],
    avisos: (r) => (r.semRegistro ? [r.semRegistro === 1
      ? '1 cliente ativo não tem nenhuma passagem na catraca ligada a ele e fica fora desta conta.'
      : `${fmtNum(r.semRegistro)} clientes ativos não têm nenhuma passagem na catraca ligada a eles e ficam fora desta conta.`] : []),
  },
  bloqueados: {
    nome: 'Clientes bloqueados', frase: 'Quem não deveria passar na catraca hoje, o motivo e há quanto tempo.',
    um: 'cliente', dois: 'clientes', todos: 'Todos os bloqueados', menos: true,
    topo: (r) => ({ valor: fmtNum(r.total), rotulo: r.total === 1 ? 'bloqueado hoje' : 'bloqueados hoje' }),
    achado: (r) => {
      const n = r.cells.find((c) => c.key === 'situacao:entrou')?.value ?? 0;
      return !r.total ? 'Ninguém bloqueado agora' : n ? `${fmtNum(n)} ${n === 1 ? 'entrou' : 'entraram'} mesmo assim` : 'Nenhum entrou depois do bloqueio';
    },
    divisoes: (r) => [
      numeros('situacao', 'Motivo', r.cells, {
        soltos: true,
        tons: { 'situacao:inadimplencia': 'grave', 'situacao:cartao': 'grave', 'situacao:assinatura': 'atencao' },
        semBarra: ['situacao:entrou', 'situacao:vao-bloquear', 'situacao:liberados'],
      }),
      contagem('consultor', 'Consultor', r.byOwner), contagem('plano', 'Plano', r.byPlan), contagem('professor', 'Professor', r.byProf),
    ],
    sub: (l) => `${motivoDoBloqueio(l)} · ${minuscula(tempoDoBloqueio(l))}`,
    lado: (l) => (l.atraso ? { texto: reais(l.atraso), forte: true } : { texto: '' }),
    colunas: (aux, r) => [
      NOME,
      { key: 'motivo', label: 'Motivo', w: 'minmax(0,1.9fr)', printWeight: 2.6, papel: (l) => `${motivoDoBloqueio(l)}, ${minuscula(tempoDoBloqueio(l))}`, celula: (l) => ({ texto: motivoDoBloqueio(l), segunda: [tempoDoBloqueio(l), ...l.detalhes].join('. ') }) },
      ...(r.atraso == null ? [] : [valor('atraso', 'Em atraso', '96px', (l) => (l.atraso ? { texto: reais(l.atraso), forte: true } : fraco('Nada')))]),
      {
        key: 'ultima', label: 'Última entrada', w: '120px', printWeight: 1.35,
        papel: (l) => (!l.ultima ? 'Nenhuma' : `${l.hoje ? 'Hoje' : fmtScreenDate(l.ultima, aux.ano)}${l.entrou ? ', bloqueado' : ''}`),
        celula: (l) => (!l.ultima ? fraco('Nenhuma') : { texto: l.hoje ? 'Hoje' : fmtScreenDate(l.ultima, aux.ano), ...(l.entrou ? { segunda: 'Já bloqueado', tomDaSegunda: 'grave' } : {}) }),
      },
      consultor(aux),
    ],
    avisos: (r) => [
      r.regra?.ligado && r.regra.semParcelas
        ? 'O seu acesso não lê as parcelas, então quem está bloqueado por inadimplência não aparece aqui.'
        : r.regra?.ligado
          ? `A Gestão bloqueia quem tem parcela vencida${r.regra.dias ? ` há mais de ${dias(r.regra.dias)}` : ''}.`
          : 'O bloqueio por inadimplência está desligado em Configurações, Financeiro.',
      'Quem veio bloqueado da Next Fit conta do dia em que a lista chegou, com a dívida de lá.',
      ...(r.divida === 'fora' ? ['O seu acesso não abre o Financeiro, então o valor em atraso não aparece.'] : []),
      ...(r.divida === 'minhas' ? ['O valor em atraso é só o dos seus clientes.'] : []),
    ],
  },
  recebimentos: {
    nome: 'Recebimentos', frase: 'O que entrou no período, por dia, por forma de pagamento e por quem recebeu.',
    um: 'pagamento', dois: 'pagamentos', todos: 'Todos os pagamentos',
    topo: (r) => ({ valor: emReaisInteiros(r.recebido), rotulo: 'recebidos' }),
    variacao: (r) => r.delta,
    achado: (r) => (r.total ? `${emReaisInteiros(r.liquido)} sem as taxas do cartão` : 'Nada recebido no período'),
    porDia: { data: (l) => l.dia, melhor: 'Melhor dia', valorDe: (l) => l.recebido },
    divisoes: (r) => [
      ['forma', 'Forma', r.byForma], ['quem', 'Quem recebeu', r.byQuem], ['plano', 'Plano', r.byPlan], ['consultor', 'Consultor', r.byOwner],
    ].map(([id, nome, rows]) => contagem(id, nome, rows, { escreve: emReaisInteiros })),
    sub: (l, { ano }) => `${l.forma} · ${fmtScreenDate(l.dia, ano)}`,
    lado: (l) => dinheiro(l.recebido),
    colunas: (aux) => [
      dia('dia', 'Dia', 'dia', '60px', aux), NOME,
      { key: 'parcela', label: 'O que pagou', w: 'minmax(0,1.4fr)', printWeight: 1.6, celula: (l) => ({ texto: l.parcela }) },
      texto('forma', 'Forma', 'forma', 'minmax(0,1fr)', 1.4),
      valor('recebido', 'Recebido', '104px', (l) => dinheiro(l.recebido)),
      valor('liquido', 'Sem a taxa', '104px', (l) => ({ texto: emReais(l.liquido) })),
    ],
    avisos: (r) => [
      'Entram só as parcelas lançadas no sistema, que começaram em 30/11/2026. O que foi pago pela Next Fit não aparece aqui.',
      ...(r.semTaxa ? [r.semTaxa === 1 ? 'Um pagamento está sem a taxa registrada, e vale o valor cheio.' : `${fmtNum(r.semTaxa)} pagamentos estão sem a taxa registrada, e vale o valor cheio.`] : []),
      ...(r.soMinhas ? [AVISO_SO_MINHAS] : []),
    ],
  },
  inadimplencia: {
    nome: 'Inadimplência', frase: 'As parcelas vencidas e não pagas, por tempo de atraso e por cliente.',
    um: 'cliente', dois: 'clientes', todos: 'Todos os inadimplentes', menos: true,
    topo: (r) => ({ valor: emReaisInteiros(r.vencido), rotulo: 'vencidos em aberto' }),
    achado: (r) => {
      const muito = r.rows.filter((l) => l.dias > 30).length;
      return !r.total ? 'Ninguém em atraso' : `${plural(r.total, 'cliente', 'clientes')}${muito ? `, ${fmtNum(muito)} há mais de 30 dias` : ''}`;
    },
    divisoes: (r) => [
      numeros('situacao', 'Tempo de atraso', r.cells.map((c) => ({ ...c, tone: 'rose' })), { escreve: emReaisInteiros }),
      ...[['consultor', 'Consultor', r.byOwner], ['plano', 'Plano', r.byPlan], ['tempo', 'Tempo de casa', r.byTempo]]
        .map(([id, nome, rows]) => contagem(id, nome, rows, { escreve: emReaisInteiros })),
    ],
    sub: (l, { curto }) => `${dias(l.dias)} de atraso · ${curto(l.owner)}`,
    lado: (l) => dinheiro(l.vencido),
    colunas: () => [
      NOME, { key: 'atraso', label: 'Atraso', w: '92px', celula: atraso },
      { key: 'contato', label: 'Último contato', w: '124px', celula: (l) => (l.semFalar == null ? fraco('Nenhum') : { texto: haQuanto(l.semFalar) }) },
      valor('parcelas', 'Parcelas', '76px', (l) => ({ texto: fmtNum(l.qtd) }), 0.8),
      valor('vencido', 'Vencido', '108px', (l) => dinheiro(l.vencido)),
      valor('comAcrescimo', 'Com multa e juros', '132px', (l) => ({ texto: emReais(l.comAcrescimo) }), 1.5),
    ],
    avisos: (r) => (r.soMinhas ? [AVISO_SO_MINHAS] : []),
  },
  'a-receber': {
    nome: 'A receber', frase: 'As parcelas que ainda vão vencer, mês a mês.',
    um: 'parcela', dois: 'parcelas', todos: 'Todas as parcelas',
    topo: (r) => ({ valor: emReaisInteiros(r.aVencer), rotulo: 'a vencer' }),
    achado: (r) => {
      const m = r.byMes.reduce((a, b) => (b.count > (a?.count ?? 0) ? b : a), null);
      return m ? `${emReaisInteiros(m.count)} só em ${monthLabel(m.id, { capitalized: false, withYear: false })}` : 'Nada a vencer';
    },
    divisoes: (r) => [['mes', 'Mês', r.byMes], ['plano', 'Plano', r.byPlan], ['consultor', 'Consultor', r.byOwner]]
      .map(([id, nome, rows]) => contagem(id, nome, rows, { escreve: emReaisInteiros })),
    sub: (l, { ano }) => `${l.plan} · ${fmtScreenDate(l.vence, ano)}`,
    lado: (l) => dinheiro(l.valor),
    colunas: (aux) => [
      dia('vence', 'Vence em', 'vence', '88px', aux), NOME, PLANO, texto('parcela', 'Parcela', 'parcela'), consultor(aux),
      valor('valor', 'Valor', '108px', (l) => dinheiro(l.valor)),
    ],
    avisos: (r) => (r.soMinhas ? [AVISO_SO_MINHAS] : []),
  },
});

// ─── O período e a comparação ────────────────────────────────────────────────

const mesTexto = (key, ano, capitalized) => (key.startsWith(`${ano}-`) ? monthLabel(key, { capitalized, withYear: false }) : monthText(key, { capitalized }));
const ATALHOS = Object.freeze({ hoje: 'Hoje', ontem: 'Ontem', semana: 'Esta semana', 'semana-passada': 'Semana passada' });

/** "Dezembro", "Dezembro de 2025", "Esta semana" ou "3 a 12 dez". */
export const nomeDoPeriodo = (period, ano) => (period.monthKey ? mesTexto(period.monthKey, ano, true) : ATALHOS[period.kind] ?? period.label);

/** O fim da frase da lista: "44 leads em dezembro", "3 leads, hoje". */
export const quandoDoPeriodo = (period, ano) => (period.monthKey ? ` em ${mesTexto(period.monthKey, ano, false)}` : `, ${minuscula(nomeDoPeriodo(period, ano))}`);

function comparadoTexto(period, cmp, ano) {
  if (!period.monthKey) {
    return { hoje: 'ontem, no mesmo horário', ontem: 'anteontem', semana: 'a semana passada, no mesmo ponto', 'semana-passada': 'a semana anterior' }[period.kind]
      ?? (period.days === 1 ? 'o dia anterior' : `os ${period.days} dias anteriores`);
  }
  const nome = mesTexto(cmp.monthKey, ano, false);
  const corridos = period.end.getDate();
  return period.running && corridos < cmp.days ? `até ${corridos === 1 ? '1º' : corridos} de ${nome}` : nome;
}

/**
 * A comparação em palavras, a partir do crmDelta: { sobe, bom, texto, fim } ou
 * null sem base. "14% a mais" e "que novembro".
 */
export function comparacao({ delta, saldo = null, menos = false, period, cmp, ano }) {
  if (saldo != null) return saldo === 0 ? null : { sobe: saldo > 0, bom: saldo > 0, texto: `${fmtNum(Math.abs(saldo))} no período`, fim: '' };
  if (!delta || delta.none || !cmp) return null;
  const com = comparadoTexto(period, cmp, ano);
  if (delta.flat) return { igual: true, texto: `Igual a ${com}`, fim: '' };
  const quanto = delta.text.replace(/^[+−]/, '').replace(' p.p.', delta.text.includes(' p.p.') && Math.abs(delta.value) === 1 ? ' ponto' : ' pontos');
  return { sobe: delta.up, bom: delta.up !== menos, texto: `${quanto} a ${delta.up ? 'mais' : 'menos'}`, fim: `que ${com}` };
}

// ─── A lista ─────────────────────────────────────────────────────────────────

/** O título da lista: o nome do recorte, sem o tipo ("Instagram"), ou a lista inteira. */
export function tituloDaLista(conf, cutLabel) {
  if (!cutLabel) return conf.todos;
  const tipo = Object.values(CUT_PREFIX).find((p) => cutLabel.startsWith(`${p}: `));
  return tipo ? cutLabel.slice(tipo.length + 2) : cutLabel;
}

/** As pessoas do relatório, na ordem que a tela mostra. */
export function pessoasDe(conf, r) {
  const ordem = conf.ordem?.(r);
  return ordem ? [...r.rows].sort(ordem) : r.rows;
}

/**
 * O nome de um recorte que não tem ninguém no período escolhido (Instagram num
 * mês sem lead do Instagram): a lista fica vazia com o nome certo, e não com
 * todo mundo.
 */
export function nomeDoRecorte(conf, r, recorte, { people = [], profs = [], planos = [], funis = [] } = {}) {
  const linha = conf.divisoes(r).flatMap((d) => d.linhas).find((l) => l.key === recorte);
  if (linha) return linha.nome;
  const tipo = recorte.slice(0, recorte.indexOf(':'));
  const id = recorte.slice(tipo.length + 1);
  const lista = { consultor: people, professor: profs, plano: planos, funil: funis }[tipo];
  if (lista) return lista.find((x) => x.id === id)?.name ?? CUT_PREFIX[tipo];
  if (tipo === 'mes') return /^\d{4}-\d{2}$/.test(id) ? monthText(id) : CUT_PREFIX.mes;
  return ['origem', 'motivo', 'etapa', 'forma', 'unidade', 'modalidade'].includes(tipo) ? id : CUT_PREFIX[tipo] ?? conf.todos;
}

/**
 * O nome curto de quem é da equipe ou dá aula ("Ana", ou "Ana S." quando há
 * duas). Nome que não é de ninguém daqui ("Sem responsável", quem já saiu) fica
 * inteiro.
 */
export function nomesCurtos(...grupos) {
  const curtos = new Map(grupos.flatMap((g) => { const n = shortNames(g); return g.map((p) => [p.name, n.get(p.id)]); }));
  return (nome) => {
    if (curtos.has(nome)) return curtos.get(nome);
    const partes = String(nome || '').split(' e ');
    return partes.length > 1 && partes.every((p) => curtos.has(p)) ? partes.map((p) => curtos.get(p)).join(' e ') : nome || '';
  };
}

/** Os 31 dias do mês no gráfico, com os que ainda vêm em branco. */
export function diasDoGrafico(days, period) {
  if (!days?.length || !period.monthKey) return days || [];
  const fim = period.fullEnd;
  const out = [...days];
  for (let d = new Date(out.at(-1).date); ;) {
    d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1);
    if (d >= fim) return out;
    out.push({ key: dayKeyOf(d), date: d, count: 0, today: false, vem: true });
  }
}

/** A coluna como o papel a imprime: só o texto, ou o `papel` da coluna, que cabe numa linha. */
export const colunaDoPapel = ({ key, label, printWeight, celula, papel }) => ({
  key, label, printWeight, render: (r) => (papel ? papel(r) : celula(r).texto),
});

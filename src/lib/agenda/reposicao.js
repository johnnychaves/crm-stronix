// src/lib/agenda/reposicao.js
// O saldo de reposição do aluno numa modalidade (spec 2026-12-03-agendas, seções
// 7 e 9; plano do PR 3, decisões 2 e 11 a 14). Calculado na leitura, a partir das
// aulas gravadas do aluno, dos fixos e da grade: não existe campo de saldo.
// Só importa conta pura.
import { ddmm } from '../faltosos/dias.js';
import { contratoDoDia, foraDaAgenda } from './aluno.js';
import { nomeDoPeriodo, textoDoPeriodo } from './periodo.js';
import { aulasDaSemana, segundaDe } from './semana.js';

const lista = (v) => (Array.isArray(v) ? v : []);
const CONTA = new Set(['marcada', 'presente', 'faltou']);
const porDia = (a, b) => a.dia.localeCompare(b.dia) || String(a.inicio).localeCompare(String(b.inicio));

// A reserva que conta na semana: a mesma regra do usoNaSemana.
export const contaNaSemana = (r) => CONTA.has(r?.status) || (r?.status === 'cancelada' && r.canceladaNoPrazo === false);

// A aula do horário fixo que só mudou de lugar na semana (`doFixo`, gravado pelo
// reagendar do Coach) continua sendo do fixo: cancelada depois, dá o crédito dele.
export const ehDoFixo = (r) => r?.origem === 'fixo' || (r?.doFixo === true && r.origem !== 'reposicao');

// 'academia', 'fixo', 'aluno' ou null. A reposição cancelada no prazo não gera
// crédito: ela devolve o que gastou, porque deixa de contar nos gastos. Pelo
// mesmo motivo, a reposição que a academia cancelou não gera crédito da academia.
// O horário fixo cancelado no prazo dá o crédito do fixo (Johnny, 12/12/2026:
// "poderá ser usado a qualquer momento"): não conta nas reposições do período.
export function creditoNascido(r) {
  if (r?.status !== 'cancelada') return null;
  if (r.creditoDaAcademia === true) return r.origem === 'reposicao' ? null : 'academia';
  if (r.canceladaNoPrazo === true && ehDoFixo(r)) return 'fixo';
  if (r.canceladaNoPrazo === true && r.origem !== 'reposicao') return 'aluno';
  return null;
}

// O tipo do crédito que a reposição gastou (sem o campo, o do aluno).
const TIPOS_GASTOS = new Set(['academia', 'fixo']);
const creditoDoGasto = (r) => (TIPOS_GASTOS.has(r?.creditoUsado) ? r.creditoUsado : 'aluno');

const reservasDe = (aula, leadId) => lista(aula?.reservas).filter((r) => r?.leadId === leadId);

// O saldo para uma aula da modalidade no `dia`, ou null sem contrato valendo.
// `docs` são as aulas gravadas do aluno (aulasDoAluno).
export function saldoDeReposicao({ leadId, modalidadeId, dia, contratos, planos, docs, grades, fixos } = {}) {
  const meus = lista(contratos).filter((c) => c?.leadId === leadId);
  const alvo = contratoDoDia({ contratos: meus, planos, leadId, modalidadeId, dia });
  if (!alvo) return null;
  const { contrato, regra } = alvo;
  const { quantidade, periodo } = regra.reposicoes;
  // O crédito vale só no contrato em que nasceu (decisão 2).
  const doContrato = (d) => contratoDoDia({ contratos: meus, planos, leadId, modalidadeId, dia: d })?.contrato?.id === contrato.id;
  const daMod = lista(docs).filter((a) => a?.modalidadeId === modalidadeId && doContrato(a.dia));

  // Os nascidos, por semana. Com quantidade zero, o do aluno nem entra (decisão 14).
  const porSemana = new Map();
  for (const a of daMod) {
    for (const r of reservasDe(a, leadId)) {
      const tipo = creditoNascido(r);
      if (!tipo || (tipo === 'aluno' && !(quantidade > 0))) continue;
      const s = segundaDe(a.dia);
      if (!porSemana.has(s)) porSemana.set(s, []);
      porSemana.get(s).push({ tipo, dia: a.dia, inicio: a.inicio, chave: a.id ?? a.chave, doFixo: ehDoFixo(r) });
    }
  }

  // Quantos ficam em cada semana (decisão 12): o que cabe abaixo do limite, com
  // as aulas da semana que contam e não são reposição (inclusive o fixo nunca
  // gravado). Os da academia primeiro, depois os do aluno, os mais antigos antes.
  // O fixo de período trancado ou sem contrato não conta, nem na aula que passou.
  // O crédito do horário fixo cancelado (no prazo ou pela academia) sempre fica e
  // não ocupa o que cabe (Johnny, 12/12/2026: "a qualquer momento").
  const foraDe = foraDaAgenda({ contratos: meus, planos });
  const ficaram = [];
  const perdidos = [];
  for (const [segunda, nascidos] of porSemana) {
    const daSemana = aulasDaSemana({ grades, fixos, docs: lista(docs).filter((d) => segundaDe(d?.dia) === segunda), segunda, foraDe, foraNoPassado: true });
    const usadas = daSemana.filter((a) => a.modalidadeId === modalidadeId && a.status !== 'cancelada'
      && reservasDe(a, leadId).some((r) => !r.fora && r.origem !== 'reposicao' && contaNaSemana(r))).length;
    let cabe = Math.max(0, regra.aulasSemana - usadas);
    ficaram.push(...nascidos.filter((c) => c.doFixo));
    const resto = nascidos.filter((c) => !c.doFixo);
    const ordem = [...resto.filter((c) => c.tipo === 'academia').sort(porDia), ...resto.filter((c) => c.tipo === 'aluno').sort(porDia)];
    for (const c of ordem) {
      if (cabe > 0) { ficaram.push(c); cabe -= 1; } else perdidos.push(c);
    }
  }

  // Cada gasto consome, do mais antigo para o mais novo e cada tipo no seu, um
  // crédito nascido até o dia da reposição. O gasto sem crédito anterior não
  // consome crédito futuro.
  const gastos = daMod
    .filter((a) => a.status !== 'cancelada')
    .flatMap((a) => reservasDe(a, leadId)
      .filter((r) => r.origem === 'reposicao' && contaNaSemana(r))
      .map((r) => ({ dia: a.dia, inicio: a.inicio, credito: creditoDoGasto(r) })))
    .sort(porDia);
  const consumir = (tipo) => {
    const sobra = ficaram.filter((c) => c.tipo === tipo).sort(porDia);
    for (const g of gastos) {
      if (g.credito !== tipo) continue;
      const i = sobra.findIndex((c) => c.dia <= g.dia);
      if (i >= 0) sobra.splice(i, 1);
    }
    return sobra;
  };
  // Só se oferece o crédito nascido até o dia da aula, a mesma régua do consumir:
  // o que nasce depois fica em `futuros` e não entra no total nem no próximo.
  const ate = (c) => c.dia <= dia;
  const sobraAcademia = consumir('academia');
  const sobraFixo = consumir('fixo');
  const sobraAluno = consumir('aluno');
  const livresAcademia = sobraAcademia.filter(ate);
  const livresFixo = sobraFixo.filter(ate);
  const livresAluno = sobraAluno.filter(ate);
  const futuros = [...sobraAcademia, ...sobraFixo, ...sobraAluno].filter((c) => !ate(c)).sort(porDia);

  // A quantidade do período: a semana, o mês do calendário ou o contrato inteiro.
  const noPeriodo = (d) => (periodo === 'semana' ? segundaDe(d) === segundaDe(dia) : periodo === 'mes' ? d.slice(0, 7) === dia.slice(0, 7) : true);
  const usadasNoPeriodo = gastos.filter((g) => g.credito === 'aluno' && noPeriodo(g.dia)).length;

  // O próximo crédito: o da academia e o do fixo antes, porque não gastam a
  // quantidade (decisão 13).
  const proximo = livresAcademia.length ? 'academia'
    : livresFixo.length ? 'fixo'
      : livresAluno.length && usadasNoPeriodo < quantidade ? 'aluno' : null;
  const livres = [...livresAcademia, ...livresFixo, ...livresAluno];
  return {
    contrato, regra, dia, livres, perdidos, futuros, total: livres.length,
    usadasNoPeriodo, quantidade, periodo, proximo,
    motivo: proximo ? null : livres.length ? 'reposicoes-usadas' : 'sem-credito',
  };
}

const creditos = (n) => (n === 1 ? '1 crédito' : `${n} créditos`);
const usadas = (u, q) => `${u} de ${q} ${q === 1 ? 'reposição usada' : 'reposições usadas'}`;

// "2 créditos · 1 de 2 reposições usadas em dezembro".
export function textoDoSaldo(s) {
  if (!s) return null;
  if (!s.quantidade) return s.total ? creditos(s.total) : 'O contrato não tem reposição.';
  return `${creditos(s.total)} · ${usadas(s.usadasNoPeriodo, s.quantidade)} ${textoDoPeriodo(s.periodo, s.dia)}`;
}

// "Créditos 2 → 1 · Reposições de dezembro 1 de 2 → 2 de 2" (da proposta B).
export function textoAntesDepois(s) {
  if (!s?.proximo) return null;
  const cred = `Créditos ${s.total} → ${s.total - 1}`;
  if (s.proximo === 'academia') return `${cred} · crédito da academia, não conta nas reposições`;
  if (s.proximo === 'fixo') return `${cred} · crédito do horário fixo, não conta nas reposições`;
  return `${cred} · Reposições ${nomeDoPeriodo(s.periodo, s.dia)} ${s.usadasNoPeriodo} de ${s.quantidade} → ${s.usadasNoPeriodo + 1} de ${s.quantidade}`;
}

// A origem de um crédito, para a ficha.
export function textoDoCredito(c) {
  if (c.tipo === 'academia') return `Aula de ${ddmm(c.dia)} cancelada pela academia`;
  if (c.tipo === 'fixo') return `Cancelou a aula do horário fixo de ${ddmm(c.dia)} no prazo`;
  return `Cancelou a aula de ${ddmm(c.dia)} no prazo`;
}

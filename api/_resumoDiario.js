// Contas do resumo diário que o Stronizap manda no WhatsApp.
// Tudo aqui é puro: o handler em _zapDailySummary.js lê o Firestore e passa os dados.
import { zapMatchKey } from './_zapPhone.js';
import { salesOf } from '../src/lib/gerencial/sales.js';
import { AULA_STATUS } from '../src/lib/aulas.js';
import { appointmentsOf, appointmentRowsOf } from '../src/lib/crm/appointments.js';
import { ROLES, roleOf } from '../src/lib/acesso.js';
import { valorTexto } from '../src/lib/metas/metas.js';
import { enderecoDoProdutoDe } from '../src/lib/produto.js';
import { enderecoDaAcademia } from '../src/lib/tenantSlug.js';

const BALDES = ['leads', 'clientesAtivos', 'exClientes', 'perdidos', 'semCadastro'];
const ORDEM = { clientesAtivos: 4, exClientes: 3, leads: 2, perdidos: 1, semCadastro: 0 };

export function baldeDaSituacao(key) {
  if (key === 'lead') return 'leads';
  if (['cliente_ativo', 'a_vencer', 'agendado', 'trancado'].includes(key)) return 'clientesAtivos';
  if (key === 'inativo' || key === 'cancelado') return 'exClientes';
  if (key === 'perdido') return 'perdidos';
  return 'semCadastro';
}

export const contagemVazia = () => ({ total: 0, ...Object.fromEntries(BALDES.map((b) => [b, 0])) });

function somar(c, balde) {
  c.total += 1;
  c[balde] += 1;
}

/** `estadoDe(lead)` devolve a chave de `deriveLeadState`; vem de fora para o teste não depender dela. */
export function contarConversas({ conversas, leads, estadoDe, userIdPorEmail }) {
  const baldePorChave = new Map();
  const guardar = (chave, balde) => {
    if (!chave) return;
    const atual = baldePorChave.get(chave);
    if (atual === undefined || ORDEM[balde] > ORDEM[atual]) baldePorChave.set(chave, balde);
  };
  for (const lead of leads) {
    const balde = baldeDaSituacao(estadoDe(lead));
    guardar(lead.zapMatchKey, balde);
    guardar(lead.guardianZapMatchKey, balde);
  }
  const total = contagemVazia();
  const porUserId = new Map();
  for (const c of conversas) {
    const balde = baldePorChave.get(zapMatchKey(c.telefone)) ?? 'semCadastro';
    somar(total, balde);
    const userId = c.email ? userIdPorEmail.get(String(c.email).toLowerCase()) : undefined;
    if (!userId) continue;
    if (!porUserId.has(userId)) porUserId.set(userId, contagemVazia());
    somar(porUserId.get(userId), balde);
  }
  return { total, porUserId };
}

const comoData = (v) => (v instanceof Date ? v : v?.toDate?.() ?? null);

const contarPor = (itens, chave) => {
  const m = new Map();
  for (const i of itens) {
    const k = chave(i);
    if (k) m.set(k, (m.get(k) ?? 0) + 1);
  }
  return m;
};

/** `contratos` já normalizados (normalizeContracts). Mesma conta do Gerencial. */
export function vendasDoDia(contratos, janela) {
  const { rows } = salesOf(contratos, janela);
  return { total: rows.length, porUserId: contarPor(rows, (c) => c.consultantId) };
}

/** Como a Meta Diária: o ponto da experimental é de quem agendou, no dia em que agendou. */
export function experimentaisMarcadasNoDia(aulas, { start, end }) {
  // As aulas 2..N de um freepass são gravadas junto da primeira, com o dono do lead:
  // vale só a primeira (a de data mais cedo). shortcut: a aula remarcada para antes da primeira a troca; sem marca melhor no registro.
  const primeiraDoFreepass = new Map();
  for (const a of aulas) {
    if (!a.freepassId) continue;
    const atual = primeiraDoFreepass.get(a.freepassId);
    if (!atual || comoData(a.scheduledFor) < comoData(atual.scheduledFor)) primeiraDoFreepass.set(a.freepassId, a);
  }
  const doDia = aulas.filter((a) => {
    const em = comoData(a.createdAt);
    if (a.freepassId && primeiraDoFreepass.get(a.freepassId) !== a) return false;
    return em && em >= start && em < end && a.status !== AULA_STATUS.CANCELLED;
  });
  return { total: doDia.length, porUserId: contarPor(doDia, (a) => a.consultantId) };
}

const SETE_DIAS_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * Mesma conta do painel CRM. shortcut: `visitOutcomes` vazio, porque o registro de aulas acompanha o desfecho
 * desde os PRs #237 e #241; passar visitOutcomesByLead(interações) se o número divergir da tela.
 */
export function experimentaisDos7Dias(aulas, { fim, leadOf }) {
  const start = new Date(fim.getTime() - SETE_DIAS_MS);
  const a = appointmentsOf(aulas, { start, end: fim, leadOf, inScope: () => true, visitOutcomes: new Map() });
  // Das mesmas linhas que o painel conta, para nunca passar dos que vieram.
  const viraramAlunos = appointmentRowsOf(aulas, { start, end: fim, leadOf, inScope: () => true, visitOutcomes: new Map() })
    .filter(({ record, status }) => status === AULA_STATUS.ATTENDED && record.converted).length;
  return {
    marcadas: a.total,
    vieram: a.came,
    aguardando: a.pending,
    faltaram: a.missed,
    viraramAlunos,
    comparecimento: a.decided ? Math.round((a.came / a.decided) * 100) : null,
  };
}

const PAPEL = { [ROLES.GESTOR]: 'gestor', [ROLES.CONSULTOR]: 'consultor' };

export function pessoasDoResumo(users, fichas) {
  const fichaPorUser = new Map(fichas.filter((f) => f.status !== 'desligado' && f.userId).map((f) => [f.userId, f]));
  return users
    .filter((u) => u.active !== false && PAPEL[roleOf(u)])
    .map((u) => {
      const digitos = String(fichaPorUser.get(u.id)?.celular ?? '').replace(/\D/g, '');
      const nome = String(u.name ?? '').trim();
      return {
        userId: u.id,
        nome,
        primeiroNome: nome.split(/\s+/)[0] ?? '',
        email: String(u.email ?? '').toLowerCase(),
        papel: PAPEL[roleOf(u)],
        telefone: digitos.length === 10 || digitos.length === 11 ? `55${digitos}` : null,
      };
    });
}

const linhaDaMeta = (titulo, tipo, feito, alvo) => ({
  titulo,
  tipo,
  atual: feito,
  alvo,
  percentual: alvo > 0 ? Math.floor((feito / alvo) * 100) : 0,
  textoAtual: valorTexto(tipo, feito),
  textoAlvo: valorTexto(tipo, alvo),
});

/** `tituloDe(meta)` = nomeDaMeta(meta, planos). A parte da pessoa só entra quando a meta tem divisão para ela. */
export function metasDoResumo(medidas, tituloDe) {
  const academia = [];
  const porUserId = new Map();
  for (const m of medidas) {
    const titulo = tituloDe(m);
    academia.push(linhaDaMeta(titulo, m.tipo, m.feito, m.alvo));
    for (const p of m.pessoas ?? []) {
      if (!p.alvo) continue;
      if (!porUserId.has(p.userId)) porUserId.set(p.userId, []);
      porUserId.get(p.userId).push(linhaDaMeta(titulo, m.tipo, p.feito, p.alvo));
    }
  }
  return { academia, porUserId };
}

export function montarResumo({ dia, academia, pessoas, conversas, vendas, experimentais, experimentais7d, metas }) {
  return {
    dia,
    // O link abre no endereço do produto da academia (academia.modulos, o que o
    // produtoDe aceita) e com o apelido do endereço; o slug segue o id.
    academia: { nome: academia.nome, slug: academia.slug, linkDashboard: `${enderecoDoProdutoDe(academia.modulos)}/${enderecoDaAcademia(academia.slug)}/visao-geral/crm` },
    totais: { conversas: conversas.total, experimentais: experimentais.total, vendas: vendas.total },
    metas: metas.academia,
    experimentais7d,
    // O e-mail só serve, dentro da ação, para casar o consultor do Stronizap.
    pessoas: pessoas.map(({ email, ...p }) => ({ // eslint-disable-line no-unused-vars -- descarta o e-mail
      ...p,
      bloco: {
        conversas: conversas.porUserId.get(p.userId) ?? contagemVazia(),
        experimentais: experimentais.porUserId.get(p.userId) ?? 0,
        vendas: vendas.porUserId.get(p.userId) ?? 0,
      },
      metas: metas.porUserId.get(p.userId) ?? [],
    })),
  };
}

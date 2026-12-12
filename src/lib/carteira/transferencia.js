// Transferência de carteira em lote (proposta aprovada pelo Johnny em
// 11/12/2026: https://claude.ai/artifact/CaNHLXrKGmVAtHu5QrVa49). O gestor
// passa a carteira de um professor ou de um consultor para outra pessoa, em três
// modos: total, por porcentagem e por turno. Os três só marcam a lista; a
// pessoa ajusta à mão e confirma. Puro e sem import: a api/ lê as recusas e os
// limites daqui (transferenciaCarteira.test.js trava).

export const TIPO = Object.freeze({ PROFESSOR: 'professor', CONSULTOR: 'consultor' });
export const MODO = Object.freeze({ TOTAL: 'total', PORCENTAGEM: 'porcentagem', TURNO: 'turno' });

// No máximo tantos alunos ou leads num pedido (o registro da transferência,
// com um item por lead, cabe num documento) e tantas pessoas que recebem.
export const TRANSFERENCIA_MAX = 2000;
export const FATIAS_MAX = 5;
// O Desfazer vale por 24 horas (decisão 7 da proposta).
export const DESFAZER_HORAS = 24;
export const DESFAZER_MS = DESFAZER_HORAS * 60 * 60 * 1000;

// O mesmo id de documento do isDocId (teamRoles.js): nunca vira caminho.
export const ehId = (v) => typeof v === 'string' && v.length > 0 && v.length <= 128 && !v.includes('/')
  && v !== '.' && v !== '..' && !/^__.*__$/.test(v);

// ---- Turno ----
// A mesma régua do "Horário que costuma vir" da ficha (horarioQueCostuma, em
// faltosos/fichaPresencas.js; o transferenciaCarteira.test.js confere as duas): a
// primeira entrada de cada dia nos últimos 90 dias (hoje e os 89 antes),
// manhã antes das 12h, tarde das 12h às 18h, noite das 18h em diante, e o
// turno entra com pelo menos 40% das presenças com hora. null com menos de 4.
export const TURNOS = Object.freeze([
  { id: 'manha', nome: 'manhã', ate: 12 * 60 },
  { id: 'tarde', nome: 'tarde', ate: 18 * 60 },
  { id: 'noite', nome: 'noite', ate: 24 * 60 },
]);
export const TURNO_JANELA_DIAS = 90;
export const TURNO_MIN_VEZES = 4;
export const TURNO_COSTUMA = 0.4;

const diaDoTexto = (d) => (typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d) ? Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10)) : null);

// dias: Map ou objeto { 'AAAA-MM-DD': { hora: 'HH:MM' } }. Devolve
// { turnos: ['noite'], vezes } ou null sem presenças suficientes.
export function turnosDoAluno(dias, hojeDia) {
  const hoje = diaDoTexto(hojeDia);
  if (hoje == null || !dias) return null;
  const minutos = [];
  const entradas = dias instanceof Map ? [...dias.entries()] : Object.entries(dias);
  for (const [dia, info] of entradas) {
    const t = diaDoTexto(dia);
    if (t == null) continue;
    const n = Math.round((hoje - t) / 86400000);
    const m = /^(\d{2}):(\d{2})$/.exec(info?.hora || '');
    if (n < 0 || n >= TURNO_JANELA_DIAS || !m || Number(m[1]) > 23 || Number(m[2]) > 59) continue;
    minutos.push(Number(m[1]) * 60 + Number(m[2]));
  }
  if (minutos.length < TURNO_MIN_VEZES) return null;
  const turnos = TURNOS.filter((t, i) => {
    const de = i === 0 ? 0 : TURNOS[i - 1].ate;
    return minutos.filter((x) => x >= de && x < t.ate).length / minutos.length >= TURNO_COSTUMA;
  }).map((t) => t.id);
  return { turnos, vezes: minutos.length };
}

// Os que costumam vir no turno (ids) e os sem horário suficiente.
export function marcarPorTurno(alunos, turno, turnoDe) {
  const marcados = new Set();
  const semDados = new Set();
  for (const a of alunos || []) {
    const t = turnoDe(a);
    if (!t) semDados.add(a.id);
    else if (t.turnos.includes(turno)) marcados.add(a.id);
  }
  return { marcados, semDados };
}

// ---- Porcentagem ----
// Quantos vão para cada fatia: o maior resto entre as fatias e a parte que
// fica, então cada número é o inteiro mais perto e a soma nunca passa do total.
export function alvosDasFatias(total, pcts) {
  const fica = Math.max(0, 100 - pcts.reduce((s, p) => s + p, 0));
  const partes = [...pcts, fica].map((p) => (total * p) / 100);
  const alvos = partes.map(Math.floor);
  let sobra = total - alvos.reduce((s, n) => s + n, 0);
  const ordem = partes.map((p, i) => ({ i, resto: p - Math.floor(p) })).sort((a, b) => b.resto - a.resto || a.i - b.i);
  for (const { i } of ordem) {
    if (sobra <= 0) break;
    alvos[i] += 1;
    sobra -= 1;
  }
  return alvos.slice(0, pcts.length);
}

// A escolha misturada (decisão 3 da proposta): os alunos de cada estrato
// (modalidade e situação, que a tela dá em estratoDe) entram intercalados, e
// cada um vai para a fatia mais atrasada em relação à parte dela. Assim cada
// fatia, e a parte que fica, leva um pedaço parecido de cada estrato. Sempre
// a mesma resposta para a mesma lista (desempate pelo nome e pelo id).
// fatias: [{ id, pct }]. Devolve Map leadId → id da fatia.
export function marcarPorPorcentagem(alunos, fatias, estratoDe = () => '') {
  const lista = [...(alunos || [])].sort((a, b) => String(a.nome ?? '').localeCompare(String(b.nome ?? ''), 'pt-BR') || String(a.id).localeCompare(String(b.id)));
  const grupos = new Map();
  for (const a of lista) {
    const k = String(estratoDe(a) ?? '');
    if (!grupos.has(k)) grupos.set(k, []);
    grupos.get(k).push(a);
  }
  // Intercalado: os grupos maiores soltam alunos mais vezes, na proporção.
  const filas = [...grupos.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([, g]) => ({ g, i: 0 }));
  const ordem = [];
  while (ordem.length < lista.length) {
    let melhor = null;
    for (const f of filas) {
      if (f.i >= f.g.length) continue;
      const atraso = (f.i + 0.5) / f.g.length;
      if (!melhor || atraso < melhor.atraso) melhor = { f, atraso };
    }
    ordem.push(melhor.f.g[melhor.f.i]);
    melhor.f.i += 1;
  }
  const alvos = alvosDasFatias(lista.length, fatias.map((f) => f.pct));
  const dados = fatias.map(() => 0);
  const total = alvos.reduce((s, n) => s + n, 0);
  const saida = new Map();
  // Quem fica é a parte do total que nenhuma fatia leva: entra na disputa
  // como mais uma fatia, para também ficar misturado.
  const todos = [...alvos, lista.length - total];
  const feitos = [...dados, 0];
  ordem.forEach((a, k) => {
    let escolhida = -1;
    let maior = -Infinity;
    todos.forEach((alvo, i) => {
      if (feitos[i] >= alvo) return;
      const falta = (alvo * (k + 1)) / lista.length - feitos[i];
      if (falta > maior) { maior = falta; escolhida = i; }
    });
    feitos[escolhida] += 1;
    if (escolhida < fatias.length) saida.set(a.id, fatias[escolhida].id);
  });
  return saida;
}

export function problemaDasFatias(fatias) {
  if (!Array.isArray(fatias) || !fatias.length) return 'Escolha quem recebe.';
  if (fatias.length > FATIAS_MAX) return `Divida entre no máximo ${FATIAS_MAX} pessoas.`;
  for (const f of fatias) {
    if (!Number.isInteger(f.pct) || f.pct < 1 || f.pct > 100) return 'Cada porcentagem vai de 1% a 100%.';
  }
  if (fatias.reduce((s, f) => s + f.pct, 0) > 100) return 'A soma das porcentagens passa de 100%.';
  return null;
}

// ---- O pedido ----
// itens: [{ leadId, para }]. Conferido no servidor antes de qualquer leitura.
export function problemaDoPedido({ tipo, de, itens }) {
  if (!Object.values(TIPO).includes(tipo)) return 'Tipo de carteira inválido.';
  if (!ehId(de)) return 'Escolha de quem sai a carteira.';
  if (!Array.isArray(itens) || !itens.length) return 'Marque ao menos um aluno.';
  if (itens.length > TRANSFERENCIA_MAX) return `Passe no máximo ${TRANSFERENCIA_MAX} de uma vez.`;
  const vistos = new Set();
  for (const it of itens) {
    if (!ehId(it?.leadId) || !ehId(it?.para)) return 'Pedido inválido.';
    if (it.para === de) return 'Quem recebe não pode ser quem sai.';
    if (vistos.has(it.leadId)) return 'O mesmo aluno apareceu duas vezes.';
    vistos.add(it.leadId);
  }
  return null;
}

// ---- Textos ----
const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;
export const palavraDoTipo = (tipo, n) => (tipo === TIPO.PROFESSOR ? plural(n, 'aluno', 'alunos') : plural(n, 'lead', 'leads'));
const primeiro = (nome) => String(nome || '').trim().split(/\s+/)[0] || 'alguém';

// "25 alunos de Ana vão para Bruno" ou, com mais de uma pessoa,
// "25 alunos de Ana: 15 para Bruno e 10 para Carla".
export function resumoDaTransferencia({ tipo, deNome, porPessoa }) {
  const linhas = [...porPessoa].filter(([, n]) => n > 0);
  const total = linhas.reduce((s, [, n]) => s + n, 0);
  const cab = `${palavraDoTipo(tipo, total)} de ${primeiro(deNome)}`;
  if (linhas.length === 1) return `${cab} ${total === 1 ? 'vai' : 'vão'} para ${primeiro(linhas[0][0])}`;
  const partes = linhas.map(([nome, n]) => `${n} para ${primeiro(nome)}`);
  return `${cab}: ${partes.slice(0, -1).join(', ')} e ${partes.at(-1)}`;
}

// ---- Desfazer ----
const ms = (v) => {
  if (v == null) return null;
  if (typeof v === 'number') return v;
  if (typeof v.toMillis === 'function') return v.toMillis();
  const t = new Date(v).getTime();
  return Number.isFinite(t) ? t : null;
};
export const desfazerAte = (transf) => {
  const em = ms(transf?.em);
  return em == null ? null : em + DESFAZER_MS;
};
export function podeDesfazer(transf, agora = Date.now()) {
  if (!transf || transf.desfeitaEm) return false;
  const ate = desfazerAte(transf);
  return ate != null && agora < ate;
}

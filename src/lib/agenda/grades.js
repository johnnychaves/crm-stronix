// src/lib/agenda/grades.js
// A conta pura da grade de horários (`stronix_grades/{id}`): rascunho da gaveta,
// validação, gerador do "Adicionar vários", o que se grava e os resumos da lista.
// Sem import: nada de Firestore nem de tela.

export const PRAZOS_PADRAO = Object.freeze({ checkinAbreDias: 3, checkinFechaMin: 5, cancelaAteMin: 10, filaFechaMin: 30 });
export const DIAS_DA_SEMANA = Object.freeze([
  { id: 1, curto: 'Seg', nome: 'Segunda' }, { id: 2, curto: 'Ter', nome: 'Terça' },
  { id: 3, curto: 'Qua', nome: 'Quarta' }, { id: 4, curto: 'Qui', nome: 'Quinta' },
  { id: 5, curto: 'Sex', nome: 'Sexta' }, { id: 6, curto: 'Sáb', nome: 'Sábado' },
  { id: 7, curto: 'Dom', nome: 'Domingo' },
]);
export const VAGAS_MAX = 50;
export const DURACAO_MIN = 10;
export const DURACAO_MAX = 240;
export const HORARIOS_MAX = 200;
export const NOME_MAX = 80;
export const ABRE_DIAS_MAX = 60;
export const MINUTOS_MAX = 1440;

export const novoIdDeHorario = () => `h_${Math.random().toString(36).slice(2, 10)}`;

const LIMITES_PRAZO = {
  checkinAbreDias: ABRE_DIAS_MAX, checkinFechaMin: MINUTOS_MAX, cancelaAteMin: MINUTOS_MAX, filaFechaMin: MINUTOS_MAX,
};

const vazio = (v) => v === null || v === undefined || String(v).trim() === '';
// Só número inteiro ou texto de dígitos (o que a gaveta guarda). Lixo do banco não vira número.
const inteiroEntre = (v, min, max) => {
  let n = null;
  if (typeof v === 'number') n = v;
  else if (typeof v === 'string' && /^\s*\d+\s*$/.test(v)) n = Number(v);
  return Number.isInteger(n) && n >= min && n <= max ? n : null;
};
const ehObjeto = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const lista = (v) => (Array.isArray(v) ? v.filter(ehObjeto) : []);
const texto = (v) => (typeof v === 'string' ? v : '');
const minutosDe = (hhmm) => {
  const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(hhmm);
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
};
const horaDe = (min) => `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;
const chave = (h) => `${Number(h.diaSemana)}|${h.inicio}`;

// Por dia e por hora de início.
export function ordenarHorarios(horarios) {
  return lista(horarios).slice().sort((a, b) =>
    (Number(a.diaSemana) || 0) - (Number(b.diaSemana) || 0) || texto(a.inicio).localeCompare(texto(b.inicio)));
}

// O que a gaveta mostra. Os números vão como texto (o campo de formulário os guarda assim).
export function rascunhoDaGrade(grade) {
  const g = ehObjeto(grade) ? grade : null;
  const prazos = {};
  Object.keys(LIMITES_PRAZO).forEach((k) => {
    prazos[k] = String(inteiroEntre(g?.prazos?.[k], 0, LIMITES_PRAZO[k]) ?? PRAZOS_PADRAO[k]);
  });
  const horarios = ordenarHorarios(lista(g?.horarios).map((h) => ({
    id: texto(h.id) || novoIdDeHorario(),
    diaSemana: Number(h.diaSemana),
    inicio: texto(h.inicio),
    duracaoMin: vazio(h.duracaoMin) ? '' : String(h.duracaoMin),
    vagas: vazio(h.vagas) ? '' : String(h.vagas),
    vagasExperimental: vazio(h.vagasExperimental) ? '0' : String(h.vagasExperimental),
  })));
  return {
    id: g?.id ?? null,
    name: texto(g?.name),
    modalidadeId: texto(g?.modalidadeId),
    professorId: texto(g?.professorId),
    unitId: texto(g?.unitId),
    professorIdOriginal: texto(g?.professorId),
    professorName: texto(g?.professorName),
    ativo: g ? g.ativo !== false : true,
    order: typeof g?.order === 'number' ? g.order : null,
    prazos,
    horarios,
  };
}

// Um horário por dia e por hora, de `de` até ANTES de `ate`, a cada `intervaloMin`.
export function gerarHorarios({ dias, de, ate, intervaloMin, duracaoMin, vagas, vagasExperimental = 0 } = {}, existentes = []) {
  const ini = minutosDe(de);
  const fim = minutosDe(ate);
  const passo = inteiroEntre(intervaloMin, 5, MINUTOS_MAX);
  const diasOk = [...new Set((Array.isArray(dias) ? dias : []).filter((d) => Number.isInteger(d) && d >= 1 && d <= 7))];
  if (ini == null || fim == null || ini >= fim || passo == null || !diasOk.length) return [];
  const jaTem = new Set(lista(existentes).map(chave));
  const novos = [];
  diasOk.forEach((diaSemana) => {
    for (let t = ini; t < fim; t += passo) {
      const linha = {
        id: novoIdDeHorario(), diaSemana, inicio: horaDe(t),
        duracaoMin: String(duracaoMin ?? ''), vagas: String(vagas ?? ''), vagasExperimental: String(vagasExperimental ?? 0),
      };
      if (!jaTem.has(chave(linha))) novos.push(linha);
    }
  });
  return ordenarHorarios(novos);
}

const norm = (s) => String(s ?? '').trim().toLowerCase();

function professorServe(d, professores) {
  const p = lista(professores).find((x) => x.id === d.professorId);
  const mantido = !!d.professorId && d.professorId === d.professorIdOriginal;
  if (!p) return mantido;
  const daModalidade = Array.isArray(p.modalidadeIds) && p.modalidadeIds.includes(d.modalidadeId);
  return daModalidade && (mantido || p.ativo !== false);
}

// O primeiro problema, ou null: { field, message, horarioId? }.
export function problemaDaGrade(d, { grades = [], modalities = [], professores = [] } = {}) {
  const erro = (field, message, horarioId) => (horarioId ? { field, message, horarioId } : { field, message });
  const nome = norm(d?.name);
  if (!nome) return erro('name', 'Dê um nome à grade.');
  // A regra do Firestore recusa nome acima disso (permission-denied sem explicação).
  if (String(d.name).trim().length > NOME_MAX) return erro('name', `O nome vai até ${NOME_MAX} caracteres.`);
  if (lista(grades).some((g) => g.id !== d.id && norm(g.name) === nome)) return erro('name', 'Já existe uma grade com esse nome.');
  if (!d.modalidadeId || !lista(modalities).some((m) => m.id === d.modalidadeId)) return erro('modalidadeId', 'Escolha a modalidade.');
  if (!professorServe(d, professores)) return erro('professorId', 'Escolha um professor dessa modalidade.');

  const horarios = Array.isArray(d.horarios) ? d.horarios : [];
  if (!horarios.length) return erro('horarios', 'Adicione ao menos um horário.');
  if (horarios.length > HORARIOS_MAX) return erro('horarios', `A grade aceita até ${HORARIOS_MAX} horários.`);
  for (const h of horarios) {
    const id = h?.id;
    if (inteiroEntre(h?.diaSemana, 1, 7) == null || minutosDe(h?.inicio) == null) return erro('horarios', 'Confira o dia e a hora do horário.', id);
    if (inteiroEntre(h.duracaoMin, DURACAO_MIN, DURACAO_MAX) == null) return erro('horarios', `A duração vai de ${DURACAO_MIN} a ${DURACAO_MAX} minutos.`, id);
    const vagas = inteiroEntre(h.vagas, 1, VAGAS_MAX);
    if (vagas == null) return erro('horarios', `As vagas vão de 1 a ${VAGAS_MAX}.`, id);
    if (!vazio(h.vagasExperimental) && inteiroEntre(h.vagasExperimental, 0, vagas) == null) {
      return erro('horarios', 'As vagas de aula experimental não passam das vagas do horário.', id);
    }
  }
  const vistos = new Set();
  for (const h of horarios) {
    const k = chave(h);
    if (vistos.has(k)) return erro('horarios', 'Há dois horários no mesmo dia e hora.', h.id);
    vistos.add(k);
  }
  const prazosOk = Object.keys(LIMITES_PRAZO).every((k) => inteiroEntre(d.prazos?.[k], 0, LIMITES_PRAZO[k]) != null);
  return prazosOk ? null : erro('prazos', 'Confira os prazos da grade.');
}

const primeiroNome = (a) => texto(a?.nome).trim().split(/\s+/)[0] || 'Aluno';
const juntarNomes = (nomes) => (nomes.length > 1 ? `${nomes.slice(0, -1).join(', ')} e ${nomes.at(-1)}` : nomes[0]);

// O horário com menos vagas que os alunos fixos dele, ou null: { field, message, horarioId }.
// Com vagas abaixo dos fixos, a regra de stronix_agenda_aulas (ocupadas <= vagas)
// recusa toda gravação na aula, até o cancelamento da fixa. `fixos` é a lista de
// stronix_agenda_fixos (um documento por horário, com `alunos`).
export function problemaDeVagasComFixos({ grade, fixos } = {}) {
  if (!grade?.id) return null;
  for (const h of ordenarHorarios(grade.horarios)) {
    const doc = lista(fixos).find((f) => f.gradeId === grade.id && f.horarioId === h.id);
    // Só quem ainda é fixo: o retirado (com `ate`) fica no documento como histórico.
    const alunos = lista(doc?.alunos).filter((a) => !a?.ate);
    const vagas = inteiroEntre(h.vagas, 0, Infinity);
    if (vagas == null || vagas >= alunos.length) continue;
    const nomes = alunos.map(primeiroNome);
    const quem = nomes.length > 5 ? `${nomes.slice(0, 3).join(', ')} e mais ${nomes.length - 3}` : juntarNomes(nomes);
    const dia = DIAS_DA_SEMANA.find((x) => x.id === Number(h.diaSemana))?.nome.toLowerCase() ?? 'um dia';
    const n = alunos.length === 1 ? '1 aluno fixo' : `${alunos.length} alunos fixos`;
    return {
      field: 'horarios',
      message: `O horário de ${dia} às ${h.inicio} tem ${n}: ${quem}. Tire algum antes de baixar as vagas.`,
      horarioId: h.id,
    };
  }
  return null;
}

// Quem ainda é fixo no horário (o retirado, com `ate`, fica como histórico).
const fixosNoHorario = (fixos, gradeId, horarioId) => lista(
  lista(fixos).find((f) => f.gradeId === gradeId && f.horarioId === horarioId)?.alunos,
).filter((a) => !a?.ate).length;
const SAIR_ANTES = 'pela aba Frequência da ficha ou pela gaveta da aula.';
const quantosFixos = (n) => (n === 1 ? '1 aluno fixo, que precisa sair antes' : `${n} alunos fixos, que precisam sair antes`);

// O horário que saiu da grade (de `antes` para `depois`) com aluno fixo, ou null.
// Sem o horário, a reserva fixa ficaria apontando para uma aula que não existe mais.
export function problemaDeHorarioTirado({ antes, depois, fixos } = {}) {
  if (!antes?.id) return null;
  const ficam = new Set(lista(depois?.horarios).map((h) => h.id));
  for (const h of ordenarHorarios(antes.horarios)) {
    if (ficam.has(h.id)) continue;
    const n = fixosNoHorario(fixos, antes.id, h.id);
    if (!n) continue;
    const dia = DIAS_DA_SEMANA.find((x) => x.id === Number(h.diaSemana))?.nome.toLowerCase() ?? 'um dia';
    return { field: 'horarios', message: `O horário de ${dia} às ${h.inicio} tem ${quantosFixos(n)}, ${SAIR_ANTES}`, horarioId: h.id };
  }
  return null;
}

// A grade com aluno fixo em algum horário não se exclui, ou null.
export function problemaDeExcluirComFixos({ grade, fixos } = {}) {
  if (!grade?.id) return null;
  const n = lista(grade.horarios).reduce((s, h) => s + fixosNoHorario(fixos, grade.id, h.id), 0);
  return n ? { field: null, message: `A grade tem ${quantosFixos(n)}, ${SAIR_ANTES}` } : null;
}

// O que vai para stronix_grades, sem tenantId e sem os campos de quem gravou.
// Só chamar depois do problemaDaGrade.
export function gradeDoRascunho(d, { professores = [] } = {}) {
  const prof = lista(professores).find((p) => p.id === d.professorId);
  const prazos = {};
  Object.keys(LIMITES_PRAZO).forEach((k) => { prazos[k] = Number(d.prazos[k]); });
  return {
    name: String(d.name).trim(),
    modalidadeId: d.modalidadeId,
    unitId: d.unitId || null,
    professorId: d.professorId,
    professorName: prof?.nome ?? d.professorName ?? '',
    ativo: !!d.ativo,
    order: d.order ?? null,
    prazos,
    horarios: ordenarHorarios(d.horarios).map((h) => ({
      id: h.id,
      diaSemana: Number(h.diaSemana),
      inicio: h.inicio,
      duracaoMin: Number(h.duracaoMin),
      vagas: Number(h.vagas),
      vagasExperimental: vazio(h.vagasExperimental) ? 0 : Number(h.vagasExperimental),
    })),
  };
}

// { horarios, vagas } por semana, para a lista.
export function resumoDaGrade(grade) {
  const hs = lista(grade?.horarios);
  return { horarios: hs.length, vagas: hs.reduce((s, h) => s + (inteiroEntre(h.vagas, 0, Infinity) ?? 0), 0) };
}

// [{ modalidadeId, grades }], na ordem de `modalities`; ativas antes das inativas, depois `order` e nome.
export function gradesPorModalidade(grades, modalities) {
  const ordem = (a, b) =>
    (a.ativo === false) - (b.ativo === false)
    || (typeof a.order === 'number' ? a.order : Infinity) - (typeof b.order === 'number' ? b.order : Infinity) || 0;
  const porNome = (a, b) => texto(a.name).localeCompare(texto(b.name), 'pt-BR');
  const todas = lista(grades).slice().sort((a, b) => ordem(a, b) || porNome(a, b));
  const mods = lista(modalities);
  const grupos = mods
    .map((m) => ({ modalidadeId: m.id, grades: todas.filter((g) => g.modalidadeId === m.id) }))
    .filter((g) => g.grades.length);
  const orfas = todas.filter((g) => !mods.some((m) => m.id === g.modalidadeId));
  return orfas.length ? [...grupos, { modalidadeId: null, grades: orfas }] : grupos;
}

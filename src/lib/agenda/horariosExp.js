// src/lib/agenda/horariosExp.js
// Horários de aula experimental e de visita (pedido do Johnny, 10/12/2026):
// a academia cadastra os horários uma vez, sem agenda por professor. O Agendar
// mostra só os horários livres, e a aula aceita um ou mais professores. Quando
// as vagas do horário acabam, ele fecha.
//
// Os horários moram na Grade de horários (Johnny, 10/12/2026: "Deixa tudo
// dentro da grade de horários"), numa grade de tipo Aula experimental (por
// modalidade) ou Visita (por unidade), sem professor. `horariosDasGrades` tira
// deles a lista que o resto lê; o id do horário é o da grade (h_…).
//
// A conta é pura: a lista dos horários, os horários de um dia, quem ocupa cada um (pelos registros de stronix_aulas) e
// a vaga a gravar. A vaga gravada (stronix_exp_vagas) é a trava contra dois
// agendamentos ao mesmo tempo: o id é fixo por horário, dia e número, e a regra
// do Firestore só deixa regravar a vaga cujo registro já saiu dali (cancelado,
// movido ou apagado). Por isso ninguém precisa liberar a vaga: ela vence
// sozinha quando o registro muda.
//
// As horas são as do relógio do navegador, como o resto do Agendar.
// Só importa grades.js, que também é puro: nada de Firestore nem de tela.
import { TIPOS_DE_GRADE, tipoDaGrade } from './grades.js';

export const TIPOS_DE_HORARIO = Object.freeze({ AULA: 'aula', VISITA: 'visita' });
export const VAGAS_MAX = 20;
export const DURACAO_MIN = 10;
export const DURACAO_MAX = 240;
export const DURACAO_PADRAO = 60;
export const HORARIOS_MAX = 300;
// Quanto tempo um registro de fora da lista (Remarcar, Stronizap) ocupa.
export const DURACAO_DO_REGISTRO = 60;
// Quantos dias o Agendar oferece, entre os que têm horário.
export const DIAS_NO_AGENDAR = 5;
const DIAS_PROCURADOS = 21;

// As chaves de stronix_exp_vagas, as mesmas do hasOnly da regra
// (horariosExpRules.test.js compara).
export const CHAVES_DA_VAGA = Object.freeze(['tenantId', 'horarioId', 'dia', 'n', 'inicio', 'aulaId', 'porUid', 'em']);

const ehObjeto = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const lista = (v) => (Array.isArray(v) ? v.filter(ehObjeto) : []);
const texto = (v) => (typeof v === 'string' ? v.trim() : '');
const inteiroEntre = (v, min, max) => {
  let n = null;
  if (typeof v === 'number') n = v;
  else if (typeof v === 'string' && /^\s*\d+\s*$/.test(v)) n = Number(v);
  return Number.isInteger(n) && n >= min && n <= max ? n : null;
};
const minutosDe = (hhmm) => {
  const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(String(hhmm ?? '').trim());
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
};
const norm = (s) => String(s ?? '').trim().toLowerCase();
const tempo = (d) => (d instanceof Date ? d.getTime() : d && typeof d.toDate === 'function' ? d.toDate().getTime() : NaN);

// Segunda é 1 e domingo é 7, como na Grade de horários.
export const diaSemanaDe = (data) => ((data.getDay() + 6) % 7) + 1;
const p2 = (n) => String(n).padStart(2, '0');
export const chaveDoDia = (data) => `${data.getFullYear()}-${p2(data.getMonth() + 1)}-${p2(data.getDate())}`;
export const horaDe = (data) => `${p2(data.getHours())}:${p2(data.getMinutes())}`;
const inicioDoDia = (data) => { const d = new Date(data); d.setHours(0, 0, 0, 0); return d; };
export function inicioDoHorario(dia, horario) {
  const min = minutosDe(horario?.inicio);
  if (min == null) return null;
  const d = inicioDoDia(dia);
  d.setHours(Math.floor(min / 60), min % 60, 0, 0);
  return d;
}

const ordenar = (hs) => hs.slice().sort((a, b) => a.diaSemana - b.diaSemana || a.inicio.localeCompare(b.inicio));

// O que vale do que está gravado. Horário torto (lixo, sem modalidade, sem
// unidade) fica de fora, para nunca oferecer um horário sem dono.
export function normalizarHorariosExp(v, tipo = TIPOS_DE_HORARIO.AULA) {
  const visita = tipo === TIPOS_DE_HORARIO.VISITA;
  const vistos = new Set();
  const out = [];
  lista(v).forEach((h) => {
    const id = texto(h.id);
    const diaSemana = inteiroEntre(h.diaSemana, 1, 7);
    const inicio = minutosDe(h.inicio) != null ? String(h.inicio).trim() : null;
    const duracaoMin = inteiroEntre(h.duracaoMin, DURACAO_MIN, DURACAO_MAX) ?? DURACAO_PADRAO;
    const vagas = inteiroEntre(h.vagas, 1, VAGAS_MAX) ?? 1;
    if (!id || vistos.has(id) || diaSemana == null || !inicio) return;
    if (visita) {
      const unidadeId = texto(h.unidadeId);
      if (!unidadeId) return;
      out.push({ id, diaSemana, inicio, duracaoMin, vagas, unidadeId });
    } else {
      const modalidadeIds = [...new Set((Array.isArray(h.modalidadeIds) ? h.modalidadeIds : []).map(texto).filter(Boolean))];
      if (!modalidadeIds.length) return;
      out.push({ id, diaSemana, inicio, duracaoMin, vagas, modalidadeIds });
    }
    vistos.add(id);
  });
  return ordenar(out);
}

// As listas dos horários a partir das grades de experimental e de visita
// ativas, no formato do normalizarHorariosExp: { horariosExperimental, horariosVisita }.
export function horariosDasGrades(grades) {
  const experimental = [];
  const visita = [];
  lista(grades).forEach((g) => {
    if (g.ativo === false) return;
    const tipo = tipoDaGrade(g);
    if (tipo === TIPOS_DE_GRADE.AULA) return;
    lista(g.horarios).forEach((h) => {
      const base = { id: h.id, diaSemana: h.diaSemana, inicio: h.inicio, duracaoMin: h.duracaoMin, vagas: h.vagas };
      if (tipo === TIPOS_DE_GRADE.VISITA) visita.push({ ...base, unidadeId: g.unitId });
      else experimental.push({ ...base, modalidadeIds: [g.modalidadeId] });
    });
  });
  return {
    horariosExperimental: normalizarHorariosExp(experimental, TIPOS_DE_HORARIO.AULA),
    horariosVisita: normalizarHorariosExp(visita, TIPOS_DE_HORARIO.VISITA),
  };
}

// Os horários de uma modalidade (pelo nome, que é como o Agendar a guarda) ou de uma unidade.
export function horariosPara({ horarios, tipo, modalidade = null, unidade = null, modalities = [], units = [] }) {
  const visita = tipo === TIPOS_DE_HORARIO.VISITA;
  if (visita) {
    const u = lista(units).find((x) => norm(x.name) === norm(unidade));
    return u ? normalizarHorariosExp(horarios, tipo).filter((h) => h.unidadeId === u.id) : [];
  }
  const m = lista(modalities).find((x) => norm(x.name) === norm(modalidade));
  return m ? normalizarHorariosExp(horarios, tipo).filter((h) => h.modalidadeIds.includes(m.id)) : [];
}

// Os nomes das modalidades do horário (o registro da aula guarda o nome).
const nomesDasModalidades = (h, modalities) => h.modalidadeIds
  .map((id) => lista(modalities).find((m) => m.id === id)?.name)
  .filter(Boolean)
  .map(norm);

// O registro de stronix_aulas ocupa o horário quando não foi cancelado, é do
// mesmo tipo, é da modalidade (ou unidade) do horário e encosta nele pela
// duração. O registro sem modalidade ou sem unidade conta, para não abrir
// vaga em cima de alguém.
export function registroOcupa(registro, { horario, inicio, tipo, modalities = [], units = [] }) {
  if (!registro || registro.status === 'cancelled') return false;
  const visita = tipo === TIPOS_DE_HORARIO.VISITA;
  const ehVisita = registro.type === 'visita';
  if (visita !== ehVisita) return false;
  const t = tempo(registro.scheduledFor);
  if (!Number.isFinite(t)) return false;
  const ini = inicio.getTime();
  const fim = ini + horario.duracaoMin * 60000;
  const dur = t === ini ? horario.duracaoMin : DURACAO_DO_REGISTRO;
  if (!(t < fim && ini < t + dur * 60000)) return false;
  if (visita) {
    const nome = lista(units).find((u) => u.id === horario.unidadeId)?.name;
    return !registro.unit || norm(registro.unit) === norm(nome);
  }
  return !registro.modality || nomesDasModalidades(horario, modalities).includes(norm(registro.modality));
}

// Os dias que o Agendar oferece: a partir de hoje, os que têm horário, até `quantos`.
export function diasComHorario(horarios, agora = new Date(), quantos = DIAS_NO_AGENDAR) {
  const hs = lista(horarios);
  const out = [];
  for (let k = 0; out.length < quantos && k < DIAS_PROCURADOS; k++) {
    const d = inicioDoDia(agora);
    d.setDate(d.getDate() + k);
    if (hs.some((h) => h.diaSemana === diaSemanaDe(d))) out.push({ off: k, date: d });
  }
  return out;
}

// Os horários de um dia, com quem ocupa e o estado: 'livre', 'cheio' ou 'passou'.
// `ignorarIds` são os registros que este agendamento move (a aula do próprio lead).
export function horariosDoDia({ horarios, dia, registros, agora = new Date(), tipo, modalities = [], units = [], ignorarIds = [] }) {
  const fora = new Set(ignorarIds.filter(Boolean));
  return lista(horarios)
    .filter((h) => h.diaSemana === diaSemanaDe(dia))
    .map((h) => {
      const inicio = inicioDoHorario(dia, h);
      const ocupantes = lista(registros).filter((r) => !fora.has(r.id) && registroOcupa(r, { horario: h, inicio, tipo, modalities, units }));
      const livres = Math.max(0, h.vagas - ocupantes.length);
      const estado = inicio.getTime() <= tempo(agora) ? 'passou' : livres === 0 ? 'cheio' : 'livre';
      return { horario: h, inicio, ocupantes, livres, estado };
    })
    .sort((a, b) => a.inicio - b.inicio);
}

export const livresNoDia = (linhas) => linhas.filter((l) => l.estado === 'livre').length;

// "Lucas M.": o primeiro nome e a inicial do último.
export function nomeCurto(nome) {
  const partes = String(nome ?? '').trim().split(/\s+/).filter(Boolean);
  if (!partes.length) return 'Alguém';
  return partes.length === 1 ? partes[0] : `${partes[0]} ${partes[partes.length - 1][0].toUpperCase()}.`;
}

// O texto do horário no Agendar.
export function textoDoHorario(linha) {
  if (linha.estado === 'passou') return 'Já passou';
  const nomes = linha.ocupantes.map((r) => nomeCurto(r.leadName)).join(', ');
  if (linha.estado === 'cheio') return `Ocupado · ${nomes}`;
  if (!linha.ocupantes.length) return linha.horario.vagas === 1 ? 'Livre' : `${linha.horario.vagas} vagas`;
  return `${linha.livres} de ${linha.horario.vagas} vagas · ${nomes}`;
}

export const idDaVaga = (horarioId, dia, n) => `${horarioId}_${dia}_${n}`;
// Quantas vagas se leem antes de gravar: todas as que a regra aceita (n até 20),
// para achar lugar quando uma vaga antiga ficou presa (vagaParaGravar).
export const VAGAS_LIDAS = VAGAS_MAX;

// A vaga ainda é de alguém quando o registro dela continua naquele instante e
// não foi cancelado (a mesma conta da regra do Firestore).
export function vagaValida(vaga, registrosPorId) {
  if (!vaga) return false;
  const r = registrosPorId.get(vaga.aulaId);
  return !!r && r.status !== 'cancelled' && tempo(r.scheduledFor) === tempo(vaga.inicio);
}

// Qual vaga gravar, conferida com os dados lidos na hora de gravar:
//   { n } para gravar a vaga n; { jaTem: true } quando o registro já segura
//   uma vaga do horário; null quando o horário encheu.
// `vagas` são as vagas gravadas do horário no dia (índice n-1, ou null);
// `registros` são os registros do dia; `aulaId` o registro deste agendamento.
// `inicio` é o começo do horário; `inicioDoRegistro`, o do agendamento, que só
// é outro no encaixe (a vaga guarda o instante do registro, como a regra confere).
export function vagaParaGravar({ horario, inicio, inicioDoRegistro = inicio, registros, vagas = [], aulaId, tipo, modalities = [], units = [] }) {
  const porId = new Map(lista(registros).map((r) => [r.id, r]));
  const doRegistro = (v) => v && v.aulaId === aulaId && tempo(v.inicio) === inicioDoRegistro.getTime();
  if (vagas.some((v) => doRegistro(v))) return { jaTem: true };
  const ocupantes = lista(registros).filter((r) => r.id !== aulaId && registroOcupa(r, { horario, inicio, tipo, modalities, units }));
  if (ocupantes.length >= horario.vagas) return null;
  // A vaga gravada pode continuar válida sem ocupar o horário (a grade trocou de
  // modalidade ou de unidade com gente marcada): a regra não deixa regravá-la,
  // e o número segue para a próxima livre, até VAGAS_MAX. Quem chama lê as
  // VAGAS_MAX vagas (VAGAS_LIDAS); a lotação é a dos ocupantes, acima.
  const ate = Math.min(VAGAS_MAX, Math.max(horario.vagas, vagas.length));
  for (let n = 1; n <= ate; n++) {
    if (!vagaValida(vagas[n - 1], porId)) return { n };
  }
  return null;
}

// O documento da vaga (as chaves de CHAVES_DA_VAGA). `em` é a hora do servidor.
export function vagaParaGravarDoc({ tenantId, horario, inicio, n, aulaId, porUid, em }) {
  return { tenantId, horarioId: horario.id, dia: chaveDoDia(inicio), n, inicio, aulaId, porUid, em };
}

// "Carlos Lima e Bia Rocha".
export function nomesJuntos(nomes) {
  const ns = (nomes || []).filter(Boolean);
  if (ns.length <= 1) return ns[0] || '';
  return `${ns.slice(0, -1).join(', ')} e ${ns[ns.length - 1]}`;
}

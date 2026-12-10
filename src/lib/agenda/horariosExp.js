// src/lib/agenda/horariosExp.js
// Horários de aula experimental e de visita (pedido do Johnny, 10/12/2026):
// a academia cadastra os horários uma vez, sem agenda por professor. O Agendar
// mostra só os horários livres, e a aula aceita um ou mais professores. Quando
// as vagas do horário acabam, ele fecha.
//
// A conta é pura: o cadastro (normalização, validação, o que se grava), os
// horários de um dia, quem ocupa cada um (pelos registros de stronix_aulas) e
// a vaga a gravar. A vaga gravada (stronix_exp_vagas) é a trava contra dois
// agendamentos ao mesmo tempo: o id é fixo por horário, dia e número, e a regra
// do Firestore só deixa regravar a vaga cujo registro já saiu dali (cancelado,
// movido ou apagado). Por isso ninguém precisa liberar a vaga: ela vence
// sozinha quando o registro muda.
//
// As horas são as do relógio do navegador, como o resto do Agendar.
// Sem import: nada de Firestore nem de tela.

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

export const novoIdDeHorarioExp = (tipo) => `${tipo === TIPOS_DE_HORARIO.VISITA ? 'hv' : 'he'}_${Math.random().toString(36).slice(2, 10).padEnd(8, '0')}`;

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

// O rascunho da janela de cadastro. Na edição, um dia só (o do horário).
export function rascunhoDoHorario(h = null, tipo = TIPOS_DE_HORARIO.AULA, { units = [] } = {}) {
  const unicaUnidade = lista(units).length === 1 ? units[0].id : '';
  return {
    id: h?.id || null,
    tipo,
    dias: h ? [h.diaSemana] : [1, 2, 3, 4, 5],
    inicio: h?.inicio || '',
    duracaoMin: String(h?.duracaoMin ?? DURACAO_PADRAO),
    vagas: String(h?.vagas ?? 1),
    modalidadeIds: h?.modalidadeIds ? [...h.modalidadeIds] : [],
    unidadeId: h?.unidadeId || unicaUnidade,
  };
}

const sobrepoe = (a, b) => a.some((x) => b.includes(x));
const intervalo = (h) => { const i = minutosDe(h.inicio); return [i, i + h.duracaoMin]; };
const cruza = ([a1, a2], [b1, b2]) => a1 < b2 && b1 < a2;

// O primeiro problema do rascunho, ou null: { campo, mensagem }.
// `existentes` são os horários gravados do mesmo tipo.
export function problemaDoHorarioExp(d, { existentes = [], modalities = [], units = [] } = {}) {
  const erro = (campo, mensagem) => ({ campo, mensagem });
  const visita = d?.tipo === TIPOS_DE_HORARIO.VISITA;
  const dias = [...new Set((Array.isArray(d?.dias) ? d.dias : []).filter((x) => Number.isInteger(x) && x >= 1 && x <= 7))];
  if (!dias.length) return erro('dias', 'Escolha ao menos um dia da semana.');
  if (minutosDe(d.inicio) == null) return erro('inicio', 'Informe o horário, como 14:00.');
  const dur = inteiroEntre(d.duracaoMin, DURACAO_MIN, DURACAO_MAX);
  if (dur == null) return erro('duracaoMin', `A duração vai de ${DURACAO_MIN} a ${DURACAO_MAX} minutos.`);
  if (minutosDe(d.inicio) + dur > 24 * 60) return erro('duracaoMin', 'O horário precisa terminar no mesmo dia.');
  if (inteiroEntre(d.vagas, 1, VAGAS_MAX) == null) return erro('vagas', `As vagas vão de 1 a ${VAGAS_MAX}.`);
  if (visita) {
    if (!lista(units).some((u) => u.id === d.unidadeId)) return erro('unidadeId', 'Escolha a unidade.');
  } else {
    const ids = Array.isArray(d.modalidadeIds) ? d.modalidadeIds : [];
    if (!ids.length) return erro('modalidadeIds', 'Escolha a modalidade.');
    if (ids.some((id) => !lista(modalities).some((m) => m.id === id))) return erro('modalidadeIds', 'Uma das modalidades não existe mais. Escolha de novo.');
  }
  // Dois horários que se cruzam no mesmo dia, para a mesma modalidade ou
  // unidade, dividiriam a mesma aula em duas listas de vagas.
  const novo = [minutosDe(d.inicio), minutosDe(d.inicio) + dur];
  const choque = normalizarHorariosExp(existentes, d.tipo).find((h) => h.id !== d.id
    && dias.includes(h.diaSemana)
    && cruza(intervalo(h), novo)
    && (visita ? h.unidadeId === d.unidadeId : sobrepoe(h.modalidadeIds, d.modalidadeIds)));
  if (choque) return erro('inicio', `Já existe um horário às ${choque.inicio} que cruza com esse, no mesmo dia.`);
  return null;
}

// Os horários do rascunho, um por dia. A edição mantém o id.
export function horariosDoRascunho(d) {
  const visita = d.tipo === TIPOS_DE_HORARIO.VISITA;
  const dias = [...new Set(d.dias)].sort();
  return dias.map((diaSemana, i) => ({
    id: d.id && i === 0 ? d.id : novoIdDeHorarioExp(d.tipo),
    diaSemana,
    inicio: String(d.inicio).trim(),
    duracaoMin: Number(d.duracaoMin),
    vagas: Number(d.vagas),
    ...(visita ? { unidadeId: d.unidadeId } : { modalidadeIds: [...new Set(d.modalidadeIds)] }),
  }));
}

// A lista nova depois de salvar o rascunho (troca o horário editado).
export function listaComRascunho(existentes, d) {
  const resto = normalizarHorariosExp(existentes, d.tipo).filter((h) => h.id !== d.id);
  return ordenar([...resto, ...horariosDoRascunho(d)]);
}

export const listaSemHorario = (existentes, tipo, id) => normalizarHorariosExp(existentes, tipo).filter((h) => h.id !== id);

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
  for (let n = 1; n <= horario.vagas; n++) {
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

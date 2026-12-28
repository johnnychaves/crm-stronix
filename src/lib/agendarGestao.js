// As contas do Agendar da ficha na STRONIX Gestão (AgendarDaFicha.jsx): um passo
// por vez, qualquer data para a frente e o Freepass também sozinho (Johnny,
// 27/12/2026). Aqui ficam os passos, o calendário, o que falta em "Dia e
// horário" e o pedido que vai para a ficha. Quem grava é a mesma regra do
// Agendar do Stronilead (gravarAgendamento, em agendamentoWrites.js), que
// também confere a vaga de novo na hora. Puro: nada de tela nem de Firestore.
//
// O dia é texto (AAAA-MM-DD) e a hora é HH:MM, os dois no relógio do navegador,
// como em horariosExp.js.
import { chaveDoDia, diaSemanaDe } from './agenda/horariosExp.js';
import { SOLO_TRAINING } from './professores.js';
import { FREEPASS_KINDS } from './visitante.js';

// `followUpLabel` é o nome gravado (o mesmo do ScheduleWizard).
export const TIPOS_DO_AGENDAR = Object.freeze({
  aula: { nome: 'Aula experimental', nota: 'Com ou sem freepass', followUpLabel: 'Aula Experimental', assunto: 'laranja' },
  passe: { nome: 'Freepass', nota: 'A pessoa treina uns dias ou umas aulas', followUpLabel: 'Aula Experimental', assunto: 'ciano' },
  visita: { nome: 'Visita', nota: 'Vem conhecer a academia', followUpLabel: 'Visita', assunto: 'azul' },
  mensagem: { nome: 'Mensagem', nota: 'Um lembrete para escrever', followUpLabel: 'Mensagem', assunto: 'rosa' },
  ligacao: { nome: 'Ligação', nota: 'Um lembrete para ligar', followUpLabel: 'Ligação', assunto: 'roxo' },
});
export const ehContato = (tipo) => tipo === 'mensagem' || tipo === 'ligacao';
export const NOMES_DOS_PASSOS = Object.freeze({
  tipo: 'O quê', mod: 'Modalidade', passe: 'Freepass', un: 'Unidade', quando: 'Dia e horário', inicio: 'Começo', prof: 'Professor', quem: 'Quem fala', fim: 'Conferir',
});

// Os passos, na ordem. `comPasse` falso tira o Freepass (lead em Perda), e
// `soInicio` é o freepass por dias sem aula marcada: só o dia em que começa.
export function passosDoAgendar({ tipo, comTipo = true, comPasse = true, soInicio = false, comQuem = true, soMudarAula = false }) {
  if (soMudarAula) return ['quando', 'prof', 'fim'];
  const inicio = comTipo ? ['tipo'] : [];
  if (!tipo) return ['tipo'];
  if (ehContato(tipo)) return [...inicio, 'quando', ...(comQuem ? ['quem'] : []), 'fim'];
  if (tipo === 'visita') return [...inicio, 'un', 'quando', 'fim'];
  return [...inicio, 'mod', ...(comPasse ? ['passe'] : []), ...(soInicio ? ['inicio'] : ['quando', 'prof']), 'fim'];
}

// ── O dia ──────────────────────────────────────────────────────────────────
export const dataDe = (iso) => { const [a, m, d] = iso.split('-').map(Number); return new Date(a, m - 1, d); };
export const maisDias = (iso, n) => { const d = dataDe(iso); d.setDate(d.getDate() + n); return chaveDoDia(d); };
// O mesmo dia do mês, `n` meses depois; no mês curto, o último dia.
export function maisMeses(iso, n) {
  const d = dataDe(iso);
  const alvo = new Date(d.getFullYear(), d.getMonth() + n, 1);
  const ultimo = new Date(alvo.getFullYear(), alvo.getMonth() + 1, 0).getDate();
  alvo.setDate(Math.min(d.getDate(), ultimo));
  return chaveDoDia(alvo);
}
export const instanteDe = (iso, hhmm) => {
  const [h, m] = hhmm.split(':').map(Number);
  const d = dataDe(iso);
  d.setHours(h, m, 0, 0);
  return d;
};
export const horaDe = (d) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;

// A folha do mês, começando na segunda; null é a casa vazia. No mês do primeiro
// dia que vale (`min`), as semanas que já passaram saem e o começo do mês
// seguinte completa cinco linhas, para o fim do mês não esconder a semana que vem.
export function casasDoMes(mes, min) {
  const primeiro = `${mes}-01`;
  const casas = Array.from({ length: diaSemanaDe(dataDe(primeiro)) - 1 }, () => null);
  const proximo = maisMeses(primeiro, 1);
  for (let d = primeiro; d < proximo; d = maisDias(d, 1)) casas.push(d);
  if (!min || min.slice(0, 7) !== mes) return casas;
  const folha = casas.slice(Math.floor(casas.indexOf(min) / 7) * 7);
  for (let d = proximo; folha.length < 35; d = maisDias(d, 1)) folha.push(d);
  return folha;
}

// Os horários oferecidos quando a modalidade (ou a unidade) não tem horário
// cadastrado, e na mensagem e na ligação. Qualquer outro se digita.
export const HORAS_LIVRES = Object.freeze(['09:00', '10:00', '11:00', '14:00', '15:00', '16:00', '18:00', '19:00']);
export const horasLivresDo = (iso, agora) => HORAS_LIVRES.filter((h) => instanteDe(iso, h) > agora);
export const PERIODOS = Object.freeze([
  ['Manhã', (h) => h < '12:00'], ['Tarde', (h) => h >= '12:00' && h < '18:00'], ['Noite', (h) => h >= '18:00'],
]);

// ── O que falta em "Dia e horário" ─────────────────────────────────────────
// `aulas` são [{ d, h }]. `linhasDe(iso)` devolve os horários cadastrados do
// dia (horariosDoDia), ou é null quando o horário é livre. `lendo` e `erro` são
// da leitura dos horários ocupados. `encaixe` é o instante fora da lista que a
// Agenda diária confirmou. `tomados` são os dias das outras aulas do freepass.
export function faltaNoQuando({ aulas, agora = new Date(), linhasDe = null, lendo = false, erro = false, encaixe = null, tomados = [] }) {
  const semMarcar = aulas.filter((a) => !a.d || !a.h);
  if (semMarcar.length) {
    if (aulas.length > 1) return semMarcar.length === 1 ? 'Falta marcar 1 aula.' : `Faltam ${semMarcar.length} aulas.`;
    return aulas[0].d ? 'Escolha o horário.' : 'Escolha o dia.';
  }
  const qual = (i) => (aulas.length > 1 ? `A ${i + 1}ª aula` : 'Esse horário');
  for (const [i, a] of aulas.entries()) {
    if (aulas.findIndex((b) => b.d === a.d) < i || tomados.includes(a.d)) return `${aulas.length > 1 ? `A ${i + 1}ª aula está` : 'Está'} no mesmo dia de outra aula. Escolha outro dia.`;
    const em = instanteDe(a.d, a.h);
    if (em <= agora) return `${qual(i)} já passou. Escolha outro.`;
    if (!linhasDe || encaixe?.getTime() === em.getTime()) continue;
    if (lendo) return 'Lendo os horários…';
    if (erro) return 'Não deu para ler os horários ocupados. Feche e abra de novo.';
    const linha = linhasDe(a.d).find((l) => l.horario.inicio === a.h);
    if (!linha) return `${qual(i)} não está mais na lista. Escolha outro.`;
    if (linha.estado === 'cheio') return `${qual(i)} acabou de lotar. Escolha outro.`;
  }
  return '';
}

// O passo "Dia e horário" com a primeira aula marcada: as outras no mesmo dia da
// semana e horário, uma por semana.
export const repetirPorSemana = (aulas) => aulas.map((a, i) => (i ? { ...a, d: maisDias(aulas[0].d, 7 * i), h: aulas[0].h } : a));

// ── O pedido ───────────────────────────────────────────────────────────────
// Quem dá a aula: vários ids, ou [SOLO_TRAINING]. O primeiro é o professor do
// lead, e a lista inteira vai no registro.
export function professoresDoPedido(ids) {
  const comProfessor = (ids || []).filter((id) => id !== SOLO_TRAINING);
  return { professorId: comProfessor[0] || null, professorIds: comProfessor, soloTraining: (ids || []).includes(SOLO_TRAINING) };
}

// As aulas em ordem de data, com o professor e o horário da lista de cada uma.
// `est` é o estado da janela: { aulas: [{ d, h, prof }], prof, cada }.
export function aulasDoPedido(est, horarioDe = () => null) {
  return est.aulas
    .map((a) => ({ date: instanteDe(a.d, a.h), ...professoresDoPedido(est.cada ? a.prof : est.prof), horarioId: horarioDe(a)?.id || null }))
    .sort((a, b) => a.date - b.date);
}

// O pedido do gravarAgendamento, com as chaves do onConfirm do ScheduleWizard.
// `horarioDe(aula)` dá o horário cadastrado da aula, ou null no horário livre.
export function montarPedido({ est, horarioDe = () => null, dono = null, fresh = false }) {
  const { tipo, passe } = est;
  const aula = tipo === 'aula' || tipo === 'passe';
  const contato = ehContato(tipo);
  const aulas = aula ? aulasDoPedido(est, horarioDe) : [];
  const porAulas = passe?.kind === 'launch' && passe.type.kind === FREEPASS_KINDS.AULAS;
  const primeira = aula ? aulas[0] : null;
  const horario = contato || porAulas || est.encaixe ? null : horarioDe(est.aulas[0]);
  return {
    typeId: aula ? 'aula' : tipo,
    typeLabel: TIPOS_DO_AGENDAR[tipo].followUpLabel,
    date: primeira ? primeira.date : instanteDe(est.aulas[0].d, est.aulas[0].h),
    modalidade: aula ? est.mod : null,
    professorId: primeira?.professorId || null,
    soloTraining: Boolean(primeira?.soloTraining),
    professorIds: primeira ? primeira.professorIds : null,
    horario: horario ? { ...horario, tipo: aula ? 'aula' : 'visita' } : null,
    encaixe: est.encaixe && !contato ? { tipo: aula ? 'aula' : 'visita', aceitos: est.encaixe.aceitos || [] } : null,
    quantidade: null,
    freepass: !aula ? null : {
      kind: passe?.kind || 'avulsa',
      ...(passe?.kind === 'use' && { freepassId: passe.freepassId, moving: Boolean(passe.moving) }),
      ...(passe?.kind === 'launch' && { typeId: passe.type.id }),
      ...(porAulas && { aulas }),
      ...(fresh && { fresh: true }),
    },
    unidade: tipo === 'visita' ? est.un : null,
    note: est.obs.trim(),
    contactOwnerId: contato && dono ? dono.id : null,
    contactOwnerName: contato && dono ? dono.name : null,
  };
}

// ── Como a janela nasce ────────────────────────────────────────────────────
const marcada = (em, prof = []) => (em ? { d: chaveDoDia(em), h: horaDe(em), prof } : { d: null, h: null, prof });
export const estadoVazio = (hoje) => ({
  tipo: null, mod: null, passe: null, un: null, aulas: [marcada(null)], encaixe: null, ini: hoje, prof: [], cada: false, quem: '', obs: '',
});

// O Remarcar e o cartão do freepass abrem já com o que se sabe do compromisso.
// `inicio` é o scheduleStart do useFicha; `escolha(modalidade)` é o freepassChoice
// (null no lead em Perda) e `professoresDe(modalidade)`, quem dá a modalidade.
// O que não vale mais (modalidade ou unidade apagada, professor que saiu) fica
// vazio, e a janela para no passo dele.
export function estadoInicial({ inicio, hoje, lead, pendingAula = null, modalities = [], units = [], escolha = null, professoresDe = () => [] }) {
  const est = estadoVazio(hoje);
  const { type, modalidade, freepassId, remarcar, encaixe } = inicio;
  if (!type) return est;
  est.tipo = type;
  if (encaixe?.at) {
    est.aulas = [marcada(encaixe.at)];
    if (!encaixe.horarioId) est.encaixe = { at: encaixe.at, aceitos: encaixe.aceitos || [] };
  }
  if (type === 'visita') {
    const nome = encaixe ? encaixe.unidade : remarcar ? lead.appointmentUnit : null;
    est.un = units.some((u) => u.name === nome) ? nome : null;
    return est;
  }
  if (ehContato(type)) {
    if (remarcar) est.quem = lead.nextFollowUpOwnerId || '';
    return est;
  }
  const nome = modalidade || (remarcar ? lead.appointmentModality : null);
  if (!modalities.some((m) => m.name === nome)) return est;
  est.mod = nome;
  if (!escolha) est.passe = { kind: 'avulsa' };
  else {
    const c = escolha(nome, freepassId);
    if (c?.kind === 'use' && (freepassId || c.moving)) est.passe = { kind: 'use', freepassId: c.freepass.id, moving: Boolean(c.moving), nome: c.freepass.typeName };
    else if (remarcar && pendingAula && !pendingAula.freepassId) est.passe = { kind: 'avulsa' };
  }
  if (remarcar) {
    const de = pendingAula || { professorId: lead.appointmentProfessorId, soloTraining: lead.appointmentSoloTraining };
    est.prof = professoresDoRegistro(de, professoresDe(nome));
  }
  return est;
}

// Quem dá a aula num registro, entre quem ainda dá a modalidade.
export function professoresDoRegistro(registro, lista) {
  if (registro?.soloTraining) return [SOLO_TRAINING];
  const ids = Array.isArray(registro?.professorIds) && registro.professorIds.length ? registro.professorIds : [registro?.professorId];
  return ids.filter((id) => (lista || []).some((p) => p.id === id));
}

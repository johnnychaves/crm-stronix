// O envio das réguas de follow-up dos leads (parte 2 da proposta aprovada pelo
// Johnny em 21/12/2026: https://claude.ai/artifact/R8vqeZHtkoBAF4qnLkPeXC).
// A rodada de hora em hora (api/_mensagens.js) pergunta aqui quem entra em
// cada régua, em que etapa o lead está, quando para e o texto que sai.
//
// O estado de cada lead mora em stronix_mensagens_reguas_leads/{leadId} (só o
// servidor grava): uma régua por lead, com a base de onde os dias contam, as
// etapas já feitas e o motivo de ter parado.
//
// Regras da proposta: uma régua por vez, no máximo uma mensagem por dia,
// dentro da janela dos Ajustes, pela conversa do lead no Stronizap; para
// quando o lead responde, marca aula ou visita, matricula, vai para Perda ou
// responde SAIR; a equipe falou com o lead, a régua espera 2 dias. Só sai a
// etapa mais recente que chegou na hora: as anteriores que ficaram para trás
// (a aula marcada como "Não compareceu" dias depois, a régua ligada no meio)
// não saem atrasadas. A ligação e a oferta de passe chegam nas partes 3 e 4:
// por enquanto a régua passa por elas sem fazer nada.
//
// Puro (sem pacote): a api/ lê este arquivo.
import { contactOf } from '../guardian.js';
import { isClientLead } from '../leads.js';
import { normalizeAppointmentType } from '../dates.js';
import { ehTeste } from '../clienteTeste.js';
import { somarDias } from '../faltosos/dias.js';
import { normalizarAjustes } from './ajustes.js';
import { agoraEmBrasilia } from './fila.js';
import { ordenarEtapas, preencherRegua, precoTexto, reguaDe, variaveisDaRegua } from './reguas.js';

const MIN = 60 * 1000;
const HORA = 60 * MIN;
const DIA = 24 * HORA;

// Depois que a equipe fala com o lead, a régua espera 2 dias (proposta).
export const PAUSA_DA_EQUIPE_MS = 2 * DIA;
// O "Não compareceu" grava uma interação no mesmo lote: o que a equipe fez até
// 2 minutos depois do desfecho é o próprio desfecho, não conversa.
export const FOLGA_DO_DESFECHO_MS = 2 * MIN;
// O horário oferecido começa pelo menos 2 horas depois da mensagem.
export const ANTECEDENCIA_DO_HORARIO_MS = 2 * HORA;

export const STATUS_DA_REGUA_DO_LEAD = Object.freeze(['ativa', 'parou', 'terminou']);

// Por que a régua parou, em frase para a tela.
export const PARADAS = Object.freeze({
  respondeu: 'O lead respondeu no WhatsApp.',
  marcou: 'Marcou aula ou visita.',
  matriculou: 'Matriculou.',
  perda: 'Foi para Perda.',
  saiu: 'Respondeu SAIR.',
  desligada: 'A régua foi desligada.',
  sumiu: 'O lead foi excluído.',
  desfecho_mudou: 'O desfecho da aula mudou.',
  outra_regua: 'Entrou em outra régua.',
});

// O que aconteceu com cada etapa (o mapa `feitas` do estado).
// enviada: entrou na fila do WhatsApp. atrasou: passou da hora (uma etapa
// mais nova chegou, ou a mensagem das horas não coube na janela do dia).
// sem_dado: faltou um dado no texto. adiada: ligação ou passe, que chegam nas
// próximas partes.
export const FEITAS = Object.freeze(['enviada', 'atrasou', 'sem_dado', 'adiada']);

// --------------------------------------------------------------- instantes

// O instante (ms) de um Date, de um Timestamp do Firestore, de um texto ISO ou
// de um número. Qualquer outra coisa volta null.
export function ms(v) {
  if (v === null || v === undefined || v === '') return null;
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? null : v.getTime();
  if (typeof v?.toMillis === 'function') return v.toMillis();
  if (typeof v?.toDate === 'function') return v.toDate().getTime();
  if (typeof v?.seconds === 'number') return v.seconds * 1000;
  if (typeof v === 'string') { const t = Date.parse(v); return Number.isNaN(t) ? null : t; }
  return null;
}

// O instante de um dia (AAAA-MM-DD) e uma hora (HH:MM) de Brasília.
export const instanteDe = (dia, hhmm) => Date.parse(`${dia}T${hhmm}:00-03:00`);
const diaDe = (m) => agoraEmBrasilia(new Date(m)).dia;

// --------------------------------------------------------------- quem entra

// Os funis de clientes (Renovações, Vencidos, Upgrade) nunca entram: a conta
// do isClientFunnel de src/lib/crm/scope.js, repetida aqui porque aquele
// arquivo chega ao pacote do Firebase.
const FUNIS_DE_CLIENTES = new Set(['renewal', 'expired', 'upgrade']);

// O funil do lead: sem funnelId, é o funil padrão (o marcado, ou o primeiro).
export function funilDoLead(lead, funis = []) {
  if (lead?.funnelId) return lead.funnelId;
  return (funis.find((f) => f?.isDefault === true) || funis[0])?.id ?? null;
}

// Sem funil escolhido na régua, valem todos os funis de leads.
export function funilPermitido(regua, lead, funis = []) {
  const id = funilDoLead(lead, funis);
  const escolhidos = regua?.entrada?.funis || [];
  if (escolhidos.length) return escolhidos.includes(id);
  const f = funis.find((x) => x?.id === id);
  return !f || !FUNIS_DE_CLIENTES.has(f.systemKind);
}

// O que faz qualquer régua parar, olhando só o lead.
export function paradaDoLead(lead, saidas = {}) {
  if (!lead) return 'sumiu';
  if (isClientLead(lead) || lead.lifecycleBucket === 'cliente') return 'matriculou';
  if (lead.status === 'Perda' || lead.lifecycleBucket === 'perda') return 'perda';
  if (saidas?.[lead.id]?.zap) return 'saiu';
  return null;
}

const telefoneDe = (lead, agora) => String(contactOf(lead || {}, agora).phone || '').replace(/\D/g, '');

// Lead que pode entrar numa régua: não é cliente nem Perda, não pediu SAIR, não
// é o cliente de teste (como nas automações dos alunos), tem WhatsApp e está
// num funil da régua.
export function podeEntrar(regua, lead, { agora, saidas = {}, funis = [] }) {
  if (!lead || ehTeste(lead) || paradaDoLead(lead, saidas)) return false;
  if (telefoneDe(lead, agora).length < 10) return false;
  return funilPermitido(regua, lead, funis);
}

// Aula ou visita marcada que ainda não teve desfecho (a de ontem sem desfecho
// ainda conta: a equipe pode marcar o desfecho hoje).
export function compromissoPendente(lead, agoraMs) {
  const em = ms(lead?.appointmentScheduledFor);
  if (em === null || lead?.appointmentOutcome) return false;
  return em >= agoraMs - DIA;
}

const DESFECHO_DA_REGUA = Object.freeze({ faltou: 'no_show', veio: 'attended' });
const tipoDoCompromisso = (lead) => normalizeAppointmentType(lead?.appointmentType || lead?.nextFollowUpType);

const rodadaDe = (reguaId, base) => `${reguaId}-${base.toString(36)}`;

// Faltou e Veio: entra quando a aula experimental (ou a visita) ganha o
// desfecho da régua. A base é o horário da aula. Devolve o estado novo, ou
// null. Quem já está nesta régua pela mesma aula fica como está.
export function entradaPorDesfecho(regua, lead, ctx, estado = null) {
  const quer = DESFECHO_DA_REGUA[regua?.id];
  if (!quer || lead?.appointmentOutcome !== quer) return null;
  const tipo = tipoDoCompromisso(lead);
  if (tipo === 'aula_experimental' ? !regua.entrada?.aula : tipo === 'visita' ? !regua.entrada?.visita : true) return null;
  const aulaEm = ms(lead.appointmentScheduledFor);
  const desfechoEm = ms(lead.appointmentOutcomeAt);
  if (aulaEm === null || desfechoEm === null) return null;
  if (!podeEntrar(regua, lead, ctx)) return null;
  const rodada = rodadaDe(regua.id, aulaEm);
  if (estado?.rodada === rodada) return null;
  return estadoNovo({ reguaId: regua.id, rodada, base: aulaEm, desfechoEm, aulaEm, tipoAula: tipo, agora: ctx.agora });
}

// Cadastrou e não agendou: entra quando a equipe manda mensagem no WhatsApp e
// o lead não responde. A base é a última mensagem da equipe: a linha do dia
// do Stronizap (`linhas`, os instantes das mensagens que chegaram desde a
// última rodada) ou a resposta da equipe que limpou a espera do lead
// (`zapSignalAt`, sem `awaitingReplySince`).
// - Com a régua correndo, mensagem nova da equipe sem resposta só faz a base
//   andar; resposta da equipe a uma mensagem do lead começa a régua de novo.
// - Lead que já veio à aula não entra: a régua oferece a aula experimental.
// Devolve { novo } (estado novo), { base } (a base que anda) ou null.
export function entradaDoCadastro(regua, lead, { linhas = [], ...ctx }, estado = null) {
  if (regua?.id !== 'cadastro' || !podeEntrar(regua, lead, ctx)) return null;
  const agoraMs = ctx.agora.getTime();
  if (lead.appointmentOutcome === 'attended' || compromissoPendente(lead, agoraMs)) return null;
  if (ms(lead.awaitingReplySince) !== null) return null;
  if (estado?.status === 'ativa' && estado.reguaId !== 'cadastro') return null;
  const sinal = ms(lead.zapSignalAt);
  const ultima = Math.max(-Infinity, sinal ?? -Infinity, ...linhas.filter((x) => Number.isFinite(x)));
  if (!Number.isFinite(ultima) || ultima > agoraMs) return null;
  const novo = () => ({ novo: estadoNovo({ reguaId: 'cadastro', rodada: rodadaDe('cadastro', ultima), base: ultima, agora: ctx.agora }) });
  if (estado?.status === 'ativa') {
    if (ultima <= estado.base) return null;
    return sinal !== null && sinal > estado.base ? novo() : { base: ultima };
  }
  if (estado && ultima <= (estado.base ?? -Infinity)) return null;
  return novo();
}

function estadoNovo({ reguaId, rodada, base, desfechoEm = null, aulaEm = null, tipoAula = null, agora }) {
  return {
    reguaId, rodada, status: 'ativa', motivo: null, base, desfechoEm, aulaEm, tipoAula,
    entrouEm: agora.getTime(), zapVisto: null, esperava: false, ultimoToque: null, ultimaMsgDia: null, feitas: {},
  };
}

// --------------------------------------------------------------- a etapa

// Quando a etapa chega na hora (`de`) e até quando ainda pode sair (`ate`,
// null é sem prazo). As horas contam do horário da aula e só saem na janela
// do mesmo dia ("Senti sua falta hoje" não sai no dia seguinte); os dias
// contam do dia da base, no horário da etapa; a ligação vale o dia inteiro.
export function momentoDaEtapa(etapa, base, ajustes) {
  const q = etapa?.quando || {};
  if (q.unidade === 'horas') {
    const de = base + q.n * HORA;
    return { de, ate: instanteDe(diaDe(de), normalizarAjustes(ajustes).horaFim) };
  }
  const dia = somarDias(diaDe(base), q.n);
  return { de: instanteDe(dia, etapa.tipo === 'tarefa' ? '00:00' : q.hora || '10:00'), ate: null };
}

const parar = (motivo, agora) => ({ patch: { status: 'parou', motivo, paradaEm: agora.getTime() }, etapa: null, marcar: {} });
const esperar = (patch = {}) => ({ patch, etapa: null, marcar: {} });

// O passo da régua de um lead nesta rodada. Entra o estado, a régua (null
// quando foi desligada), o lead, o agora, as saídas do SAIR, os Ajustes e os
// instantes das mensagens da equipe de ontem e de hoje (`linhasDaEquipe`).
// Devolve { patch, etapa, marcar }: o que muda no estado, a etapa de mensagem
// que sai agora (ou null) e o que marcar nas outras etapas ({ [id]: feita }).
export function passoDaRegua({ estado, regua, lead, agora, saidas = {}, ajustes = null, linhasDaEquipe = [] }) {
  if (!regua || regua.ligada !== true) return parar('desligada', agora);
  const motivo = paradaDoLead(lead, saidas);
  if (motivo) return parar(motivo, agora);
  const agoraMs = agora.getTime();
  const daAula = reguaDe(regua.id)?.base === 'aula';

  if (daAula) {
    const mesmaAula = ms(lead.appointmentScheduledFor) === estado.aulaEm;
    if (!mesmaAula || lead.appointmentOutcome !== DESFECHO_DA_REGUA[regua.id]) {
      return parar(compromissoPendente(lead, agoraMs) ? 'marcou' : 'desfecho_mudou', agora);
    }
  } else if (compromissoPendente(lead, agoraMs)) {
    return parar('marcou', agora);
  }

  // O lead respondeu? A régua só olha a marca de espera do Stronizap.
  const limite = daAula ? (estado.desfechoEm ?? estado.base) + FOLGA_DO_DESFECHO_MS : estado.base;
  const espera = ms(lead.awaitingReplySince);
  const sinal = ms(lead.zapSignalAt);
  const patch = {};
  let toqueDaConversa = null;
  if (espera !== null) {
    // Escreveu depois que a régua começou: respondeu. Antes: está esperando a
    // equipe, e a régua não manda nada por cima.
    if (espera > limite) return parar('respondeu', agora);
    return esperar(estado.esperava ? {} : { esperava: true });
  }
  if (sinal !== null && sinal > Math.max(limite, estado.zapVisto ?? -Infinity)) {
    // A espera sumiu com uma resposta da equipe. Se o lead já esperava antes
    // da régua, foi a equipe respondendo (a régua dá a pausa); senão, o lead
    // escreveu e a equipe respondeu entre uma rodada e outra.
    if (!daAula || !estado.esperava) return parar('respondeu', agora);
    toqueDaConversa = sinal;
    Object.assign(patch, { zapVisto: sinal, esperava: false });
  }

  // A equipe falou com o lead depois que a régua começou: espera 2 dias.
  if (regua.paradas?.pausaEquipe !== false) {
    const toques = [ms(lead.lastInteractionAt), toqueDaConversa, estado.ultimoToque ?? null, ...linhasDaEquipe]
      .filter((x) => x !== null && Number.isFinite(x) && x > limite + (daAula ? 0 : FOLGA_DO_DESFECHO_MS) && x <= agoraMs);
    const toque = toques.length ? Math.max(...toques) : null;
    if (toque !== null) {
      if (toque !== estado.ultimoToque) patch.ultimoToque = toque;
      if (agoraMs < toque + PAUSA_DA_EQUIPE_MS) return esperar(patch);
    }
  }

  // As etapas que chegaram na hora e ainda não foram feitas.
  const feitas = estado.feitas || {};
  const etapas = ordenarEtapas(regua.etapas || []);
  const pendentes = etapas.filter((e) => !feitas[e.id]);
  if (!pendentes.length) return { patch: { ...patch, status: 'terminou', motivo: null }, etapa: null, marcar: {} };
  const chegaram = pendentes.filter((e) => momentoDaEtapa(e, estado.base, ajustes).de <= agoraMs);
  const marcar = {};
  for (const e of chegaram) if (e.tipo !== 'zap') marcar[e.id] = 'adiada';
  const mensagens = chegaram.filter((e) => e.tipo === 'zap');
  let etapa = mensagens.length ? mensagens[mensagens.length - 1] : null;
  for (const e of mensagens) if (e !== etapa) marcar[e.id] = 'atrasou';
  if (etapa) {
    const { ate } = momentoDaEtapa(etapa, estado.base, ajustes);
    if (ate !== null && agoraMs > ate) { marcar[etapa.id] = 'atrasou'; etapa = null; }
  }
  // No máximo uma mensagem por dia: a etapa espera o dia seguinte.
  if (etapa && estado.ultimaMsgDia === agoraEmBrasilia(agora).dia) etapa = null;
  const faltam = pendentes.filter((e) => !marcar[e.id] && e !== etapa);
  if (!faltam.length && !etapa) Object.assign(patch, { status: 'terminou', motivo: null });
  return { patch, etapa, marcar };
}

// Com a etapa que saiu marcada, a régua terminou?
export function terminouCom(estado, regua, marcadas) {
  const feitas = { ...(estado.feitas || {}), ...marcadas };
  return (regua?.etapas || []).every((e) => feitas[e.id]);
}

// --------------------------------------------------------------- o texto

const primeiraPalavra = (s) => String(s ?? '').trim().split(/\s+/)[0] || '';
const igual = (a, b) => String(a ?? '').trim().toLowerCase() === String(b ?? '').trim().toLowerCase() && String(a ?? '').trim() !== '';

// Os dois próximos horários livres de aula experimental da modalidade, em dias
// diferentes, a partir de 2 horas depois de agora. `aula` é a lista do
// horariosDaPonte (api/_zapHorarios.js): [{ modality, days: [{ date, label,
// times: [{ time, livres }] }] }]. "quinta às 07:00", "amanhã às 18:30".
export function escolherHorarios(aula, modalidade, agora) {
  const item = (aula || []).find((x) => igual(x.modality, modalidade));
  if (!item) return [];
  const desde = agora.getTime() + ANTECEDENCIA_DO_HORARIO_MS;
  const out = [];
  for (const d of item.days || []) {
    if (out.some((o) => o.date === d.date)) continue;
    const t = (d.times || []).find((x) => x.livres > 0 && instanteDe(d.date, x.time) >= desde);
    if (!t) continue;
    out.push({ date: d.date, texto: `${String(d.label || '').toLowerCase()} às ${t.time}` });
    if (out.length === 2) break;
  }
  return out.map((o) => o.texto);
}

// Os valores das variáveis para um lead. `modalidades` são os documentos do
// catálogo (o lead guarda o nome; o preço é guardado pelo id).
export function valoresDoLead({ lead, config, modalidades = [], aula = [], academia = '', agora }) {
  const mod = modalidades.find((m) => igual(m.name, lead?.modalidade));
  const preco = mod ? config?.precos?.[mod.id] : null;
  const [h1, h2] = escolherHorarios(aula, lead?.modalidade, agora);
  return {
    primeiro_nome: primeiraPalavra(lead?.name),
    modalidade: String(lead?.modalidade ?? '').trim(),
    consultor: primeiraPalavra(lead?.consultantName),
    academia: String(academia ?? '').trim(),
    preco_a_partir: Number.isInteger(preco) ? precoTexto(preco) : '',
    horario_1: h1 || '',
    horario_2: h2 || '',
  };
}

// O texto da etapa preenchido, e as variáveis que ficaram sem valor (a
// mensagem não sai pela metade).
export function textoDaEtapa(etapa, valores) {
  const texto = preencherRegua(etapa?.texto ?? '', valores).trim();
  const faltam = variaveisDaRegua(texto);
  return { texto, faltam };
}

// O id do item da fila: régua, lead, rodada e etapa. Rodar de novo cai no
// mesmo documento e não manda duas vezes.
export const chaveDaFila = (estado, leadId, etapaId) => `regua:${estado.reguaId}:${leadId}:${estado.rodada}:${etapaId}`;

// O nome da linha na aba Enviadas: "Régua: Faltou à aula experimental".
export const nomeNaFila = (regua) => `Régua: ${String(regua?.nome || reguaDe(regua?.id)?.nome || '').trim()}`.slice(0, 80);

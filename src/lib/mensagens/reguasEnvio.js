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
// não saem atrasadas. A ligação (parte 4) vira tarefa "Ligação" na Meta do
// dono do lead no dia dela, quando ele não tem outra tarefa para hoje.
//
// A oferta de passe livre (parte 3): sai como mensagem, só para quem pode
// receber (a modalidade tem freepass padrão, o lead não está com passe nem já
// teve um na modalidade) e enquanto a semana tem passe (o limite é de passes
// aceitos). A resposta QUERO dentro do prazo para a régua e vira tarefa na
// Meta do dono do lead, que libera o passe pela ficha. Quem veio à aula com um
// passe correndo (o Visitante) fica com a régua Veio parada até o passe
// acabar, com uma ligação na véspera do último dia; a Faltou vale normal
// dentro do passe.
//
// Puro (sem pacote): a api/ lê este arquivo.
import { contactOf } from '../guardian.js';
import { ZAP_SIGNAL_TYPE, ZAP_VIA, getInteractionSecurityFields, isClientLead } from '../leads.js';
import { normalizeAppointmentType } from '../dates.js';
import { ehTeste } from '../clienteTeste.js';
import { somarDias } from '../faltosos/dias.js';
import { buildSchedulePatch } from '../schedulePatch.js';
import { normalizarAjustes } from './ajustes.js';
import { agoraEmBrasilia } from './fila.js';
import {
  ordenarEtapas, preencherRegua, precoTexto, reguaDe, tamanhoDoPasse, validadeTexto, variaveisDaRegua,
} from './reguas.js';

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
  quis_passe: 'Respondeu QUERO à oferta de passe livre.',
  tirado: 'Tirado da régua pela equipe.',
});

// O que aconteceu com cada etapa (o mapa `feitas` do estado).
// enviada: entrou na fila do WhatsApp. atrasou: passou da hora (uma etapa
// mais nova chegou, ou a mensagem das horas não coube na janela do dia).
// sem_dado: faltou um dado no texto. ligacao: a ligação entrou na Meta do
// dono do lead. ja_tinha: a ligação não entrou porque o lead já tinha tarefa
// para hoje (ou atrasada). adiada: a ligação de antes da parte 4, quando a
// régua passava por ela sem fazer nada. pulou: a oferta de passe que o lead
// não pode receber (MOTIVOS_DO_PASSE).
export const FEITAS = Object.freeze(['enviada', 'atrasou', 'sem_dado', 'ligacao', 'ja_tinha', 'adiada', 'pulou']);

// Por que a oferta de passe não saiu para o lead, em frase para a aba Enviadas.
export const MOTIVOS_DO_PASSE = Object.freeze({
  sem_tipo: 'A modalidade do lead não tem freepass padrão.',
  correndo: 'O lead já está com um passe livre.',
  ja_teve: 'O lead já teve passe livre nessa modalidade.',
  esgotou: 'Os passes da semana acabaram.',
});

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

// --------------------------------------------------------------- o passe livre

// O passe livre que corre no lead, pelo resumo que o freepass grava nele (a
// mesma conta do visitorOf de src/lib/visitante.js, com os dias de Brasília:
// aquele arquivo lê o dia no fuso do processo). `fimDia` é o último dia
// (AAAA-MM-DD), null no passe por aulas sem a última aula marcada.
export function passeDoLead(lead, agoraMs) {
  if (!lead?.freepassId || lead.status === 'Perda' || lead.freepassStatus !== 'correndo') return null;
  if ((lead.freepassContractAtStart || null) !== (lead.currentContractId || null)) return null;
  const fim = ms(lead.freepassEndsAt);
  const fimDia = fim === null ? null : diaDe(fim);
  if (fimDia === null && lead.freepassKind === 'dias') return null;
  if (fimDia !== null && fimDia < diaDe(agoraMs)) return null;
  return { id: lead.freepassId, fimDia, kind: lead.freepassKind ?? null };
}

// A segunda-feira da semana de um dia (AAAA-MM-DD): o limite de passes conta
// de segunda a domingo.
export function semanaDe(dia) {
  const [a, m, d] = String(dia).split('-').map(Number);
  const data = new Date(Date.UTC(a, m - 1, d));
  data.setUTCDate(data.getUTCDate() - ((data.getUTCDay() + 6) % 7));
  return data.toISOString().slice(0, 10);
}

// Os passes aceitos nesta semana, do contador da academia
// (`passesReguas` em stronix_mensagens_config/estado).
export const passesDaSemana = (contador, hoje) => (contador?.semana === semanaDe(hoje) ? Number(contador.aceitos) || 0 : 0);

// Por que a oferta não pode sair para o lead (MOTIVOS_DO_PASSE), ou null
// quando pode. `tipo` é o freepass padrão da modalidade do lead; `freepasses`,
// os que o lead já teve (um por modalidade, como no lançamento pela ficha).
export function motivoSemPasse({ lead, tipo, freepasses = [], agoraMs, aceitos = 0, limite = 0 }) {
  if (!tipo) return 'sem_tipo';
  if (passeDoLead(lead, agoraMs)) return 'correndo';
  if ((freepasses || []).some((fp) => fp?.modalidadeId === tipo.modalidadeId)) return 'ja_teve';
  if (aceitos >= limite) return 'esgotou';
  return null;
}

// A oferta de passe da régua que já chegou na hora e ainda não foi feita, ou
// null. É o aviso para a rodada ler o freepass do lead antes do passo.
export function passePendente(estado, regua, agoraMs, ajustes) {
  const e = (regua?.etapas || []).find((x) => x.tipo === 'passe');
  if (!e || estado?.feitas?.[e.id] || estado?.passeDoVisitante) return null;
  return momentoDaEtapa(e, estado.base, ajustes).de <= agoraMs ? e : null;
}

// A resposta do lead é um sim à oferta? QUERO, aceito, ou um "sim" sozinho;
// "não quero" não é.
export function ehQuero(texto) {
  const t = String(texto ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
  if (!t || /\b(nao|n|nem|agora nao)\b/.test(t)) return false;
  if (/\b(quer+o+|aceito|eu topo|topo)\b/.test(t)) return true;
  return /^(sim+|s|bora|claro|opa|pode ser|pode|quero sim|sim quero)$/.test(t);
}

export const NOTA_DO_QUERO = (oferta, dentro) => {
  const passe = [oferta?.tipoNome, oferta?.tamanho].filter(Boolean).join(', ');
  return dentro
    ? `Respondeu QUERO à régua. Liberar o passe livre${passe ? ` (${passe})` : ''} pela ficha e marcar o primeiro treino.`
    : `Respondeu QUERO à régua, mas os passes da semana já acabaram. Combine com o lead${passe ? ` (${passe})` : ''}.`;
};
export const NOTA_DA_VESPERA = 'O passe livre termina amanhã. Ligar para fechar a matrícula.';

// A tarefa que a régua deixa na Meta do dono do lead: Mensagem ou Ligação,
// agora. Só quando o lead não tem próximo contato, ou tem um contato futuro
// (mensagem ou ligação, nunca o eco de uma visita ou aula): o que já é tarefa
// hoje, ou atrasado, fica como está. null quando não grava.
export function tarefaNoLead(lead, { tipo, nota, agora }) {
  const atual = ms(lead?.nextFollowUp);
  if (atual !== null) {
    if (atual <= agora.getTime()) return null;
    if (!['Mensagem', 'Ligação'].includes(lead?.nextFollowUpType)) return null;
  }
  return buildSchedulePatch({ typeLabel: tipo, date: agora, note: nota });
}

// O texto da primeira mensagem da régua Veio para quem estava com passe: a das
// horas falava "da aula de hoje".
export const TEXTO_FIM_DO_PASSE = 'Oi, [primeiro_nome]! Seu passe livre na [academia] terminou. Como foi a experiência? Quero saber o que você achou.';

// O desfecho pode ser marcado dias depois (desfechoAtrasado.js). Depois de uma
// semana a régua não entra: a mensagem que sairia já seria a última, a de
// despedida, sem nenhuma antes.
export const DESFECHO_TARDE_MS = 7 * 24 * 60 * 60 * 1000;

// Faltou e Veio: entra quando a aula experimental (ou a visita) ganha o
// desfecho da régua. A base é o horário da aula. Devolve o estado novo, ou
// null. Quem já está nesta régua pela mesma aula fica como está.
// Veio com um passe livre correndo: a régua espera o passe acabar (a base é a
// meia-noite do dia seguinte ao último dia) e vale uma vez por passe, por mais
// aulas que o Visitante faça nele.
export function entradaPorDesfecho(regua, lead, ctx, estado = null) {
  const quer = DESFECHO_DA_REGUA[regua?.id];
  if (!quer || lead?.appointmentOutcome !== quer) return null;
  const tipo = tipoDoCompromisso(lead);
  if (tipo === 'aula_experimental' ? !regua.entrada?.aula : tipo === 'visita' ? !regua.entrada?.visita : true) return null;
  const aulaEm = ms(lead.appointmentScheduledFor);
  const desfechoEm = ms(lead.appointmentOutcomeAt);
  if (aulaEm === null || desfechoEm === null) return null;
  if (!podeEntrar(regua, lead, ctx)) return null;
  const passe = regua.id === 'veio' ? passeDoLead(lead, ctx.agora.getTime()) : null;
  if (passe?.fimDia) {
    const rodada = `veio-p-${passe.id}`;
    if (estado?.rodada === rodada) return null;
    return estadoNovo({
      reguaId: regua.id, rodada, base: instanteDe(somarDias(passe.fimDia, 1), '00:00'), desfechoEm, aulaEm, tipoAula: tipo,
      agora: ctx.agora, passeDoVisitante: { freepassId: passe.id, fimDia: passe.fimDia },
    });
  }
  if (desfechoEm - aulaEm > DESFECHO_TARDE_MS) return null;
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

function estadoNovo({ reguaId, rodada, base, desfechoEm = null, aulaEm = null, tipoAula = null, agora, passeDoVisitante = null }) {
  return {
    reguaId, rodada, status: 'ativa', motivo: null, base, desfechoEm, aulaEm, tipoAula,
    entrouEm: agora.getTime(), zapVisto: null, esperava: false, ultimoToque: null, ultimaMsgDia: null, feitas: {},
    passeDoVisitante, vesperaFeita: false, passe: null, segurouPasse: false,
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
// quando foi desligada), o lead, o agora, as saídas do SAIR, os Ajustes, os
// instantes das mensagens da equipe de ontem e de hoje (`linhasDaEquipe`) e,
// com a oferta de passe na hora (passePendente), o que a rodada decidiu dela
// (`passe`: { motivo, esperar }, com o motivo de MOTIVOS_DO_PASSE ou null
// quando a oferta pode sair; sem ele, a oferta pula).
// Devolve { patch, etapa, marcar }: o que muda no estado, a etapa de mensagem
// que sai agora (ou null) e o que marcar nas outras etapas ({ [id]: feita }).
// Pode trazer `quis: true` (o lead respondeu QUERO à oferta),
// `tarefa: 'vespera'` (o passe do Visitante termina amanhã) ou `ligacao`: a
// etapa de ligação que chegou hoje, já marcada como 'ligacao' (quem grava a
// tarefa troca para 'ja_tinha' quando o lead já tinha tarefa).
export function passoDaRegua({ estado, regua, lead, agora, saidas = {}, ajustes = null, linhasDaEquipe = [], passe = null }) {
  if (!regua || regua.ligada !== true) return parar('desligada', agora);
  const motivo = paradaDoLead(lead, saidas);
  if (motivo) return parar(motivo, agora);
  const agoraMs = agora.getTime();
  const daAula = reguaDe(regua.id)?.base === 'aula';
  const visita = daAula ? estado.passeDoVisitante || null : null;

  if (visita) {
    // O Visitante: a régua espera o passe acabar, e as aulas dele no passe não
    // param nada. Depois, só para quem marcou outra aula.
    if (agoraMs < estado.base) return esperaDoPasse(estado, visita, lead, agoraMs);
    if (compromissoPendente(lead, agoraMs)) return parar('marcou', agora);
  } else if (daAula) {
    const mesmaAula = ms(lead.appointmentScheduledFor) === estado.aulaEm;
    if (!mesmaAula || lead.appointmentOutcome !== DESFECHO_DA_REGUA[regua.id]) {
      return parar(compromissoPendente(lead, agoraMs) ? 'marcou' : 'desfecho_mudou', agora);
    }
  } else if (compromissoPendente(lead, agoraMs)) {
    return parar('marcou', agora);
  }

  // O lead respondeu? A régua só olha a marca de espera do Stronizap.
  const limite = daAula && !visita ? (estado.desfechoEm ?? estado.base) + FOLGA_DO_DESFECHO_MS : estado.base;
  const espera = ms(lead.awaitingReplySince);
  const sinal = ms(lead.zapSignalAt);
  const patch = {};
  let toqueDaConversa = null;
  if (espera !== null) {
    // Escreveu depois que a régua começou: respondeu (QUERO à oferta, dentro
    // do prazo, é o sim ao passe). Antes: está esperando a equipe, e a régua
    // não manda nada por cima.
    if (espera > limite) {
      const of = estado.passe;
      if (of && espera >= of.oferecidoEm && diaDe(espera) <= of.ate && ehQuero(lead.awaitingReplyPreview)) {
        return { ...parar('quis_passe', agora), quis: true };
      }
      return parar('respondeu', agora);
    }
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
    const folga = daAula && !visita ? 0 : FOLGA_DO_DESFECHO_MS;
    const toques = [ms(lead.lastInteractionAt), toqueDaConversa, estado.ultimoToque ?? null, ...linhasDaEquipe]
      .filter((x) => x !== null && Number.isFinite(x) && x > limite + folga && x <= agoraMs);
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
  const aberta = ofertaAberta(estado, agoraMs);
  if (!pendentes.length) return { patch: aberta ? patch : { ...patch, status: 'terminou', motivo: null }, etapa: null, marcar: {} };
  const chegaram = pendentes.filter((e) => momentoDaEtapa(e, estado.base, ajustes).de <= agoraMs);
  const marcar = {};

  // A oferta de passe: sai como mensagem quando o lead pode receber. Com a
  // semana sem passe e a academia escolhendo esperar, a régua inteira para
  // na oferta até a semana seguinte; senão a oferta pula.
  const oferta = chegaram.find((e) => e.tipo === 'passe') || null;
  let ofertaSai = false;
  if (oferta) {
    const porque = visita ? 'ja_teve' : passe ? passe.motivo : 'sem_tipo';
    if (!porque) ofertaSai = true;
    else if (porque === 'esgotou' && passe?.esperar) return esperar(estado.segurouPasse ? patch : { ...patch, segurouPasse: true });
    else { marcar[oferta.id] = 'pulou'; patch.passeMotivo = porque; }
  }
  // A ligação: vale a do dia mais recente que chegou, e só se nenhuma etapa
  // de um dia depois dela também chegou (a régua ligada no meio não liga
  // atrasado). Uma mensagem no mesmo dia não atrasa a ligação.
  const diaDaVez = (e) => diaDe(momentoDaEtapa(e, estado.base, ajustes).de);
  const ultimoDia = chegaram.reduce((d, e) => (diaDaVez(e) > d ? diaDaVez(e) : d), '');
  let ligacao = null;
  for (const e of chegaram) {
    if (e.tipo !== 'tarefa') continue;
    if (diaDaVez(e) === ultimoDia && !ligacao) { ligacao = e; marcar[e.id] = 'ligacao'; } else marcar[e.id] = 'atrasou';
  }
  const mensagens = chegaram.filter((e) => e.tipo === 'zap' || (e === oferta && ofertaSai));
  // A oferta que esperou a semana sai antes das mensagens que vieram depois
  // dela, que continuam na fila; senão vale a mais recente.
  let etapa = ofertaSai && estado.segurouPasse ? oferta : mensagens.length ? mensagens[mensagens.length - 1] : null;
  const atras = etapa ? mensagens.slice(0, mensagens.indexOf(etapa)) : [];
  for (const e of atras) marcar[e.id] = 'atrasou';
  if (etapa) {
    const { ate } = momentoDaEtapa(etapa, estado.base, ajustes);
    if (ate !== null && agoraMs > ate) { marcar[etapa.id] = 'atrasou'; etapa = null; }
  }
  // No máximo uma mensagem por dia: a etapa espera o dia seguinte.
  if (etapa && estado.ultimaMsgDia === agoraEmBrasilia(agora).dia) etapa = null;
  if (etapa === oferta && etapa && estado.segurouPasse) patch.segurouPasse = false;
  // Para o Visitante, a primeira mensagem (a das horas) fala do passe.
  if (visita && etapa?.quando?.unidade === 'horas') etapa = { ...etapa, texto: TEXTO_FIM_DO_PASSE };
  const faltam = pendentes.filter((e) => !marcar[e.id] && e.id !== etapa?.id);
  if (!faltam.length && !etapa && !aberta) Object.assign(patch, { status: 'terminou', motivo: null });
  return ligacao ? { patch, etapa, marcar, ligacao } : { patch, etapa, marcar };
}

// A nota da ligação na Meta: a régua e o texto da etapa.
export const notaDaLigacao = (regua, etapa) => {
  const nome = String(regua?.nome || reguaDe(regua?.id)?.nome || '').trim();
  const texto = String(etapa?.texto || '').trim() || 'Ligar para o lead.';
  return (nome ? `Régua ${nome}: ${texto}` : texto).slice(0, 300);
};

// O Visitante enquanto o passe corre: o último dia pode mudar (remarcou a
// última aula, encerrou o passe), a véspera dá a ligação uma vez, e o passe
// que acabou antes (encerrado à mão) solta a régua a partir de hoje.
function esperaDoPasse(estado, visita, lead, agoraMs) {
  const hoje = diaDe(agoraMs);
  const p = passeDoLead(lead, agoraMs);
  if (!p || p.id !== visita.freepassId) return esperar({ base: instanteDe(hoje, '00:00') });
  const patch = {};
  const fim = p.fimDia || visita.fimDia;
  if (p.fimDia && p.fimDia !== visita.fimDia) {
    Object.assign(patch, { passeDoVisitante: { ...visita, fimDia: p.fimDia }, base: instanteDe(somarDias(p.fimDia, 1), '00:00') });
  }
  if (!estado.vesperaFeita && hoje === somarDias(fim, -1)) {
    return { patch: { ...patch, vesperaFeita: true }, etapa: null, marcar: {}, tarefa: 'vespera' };
  }
  return esperar(patch);
}

// A oferta de passe que saiu ainda vale (até o fim do dia `ate`): a régua não
// termina antes, para o QUERO ainda contar.
export const ofertaAberta = (estado, agoraMs) => Boolean(estado?.passe) && diaDe(agoraMs) <= estado.passe.ate;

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

// A modalidade do catálogo do lead (o lead guarda o nome).
export const modalidadeDoLead = (lead, modalidades = []) => modalidades.find((m) => igual(m.name, lead?.modalidade)) || null;

// Os valores das variáveis para um lead. `modalidades` são os documentos do
// catálogo (o preço é guardado pelo id). Na oferta, `passe` traz o freepass
// padrão da modalidade (`tipo`) e os dias da validade.
export function valoresDoLead({ lead, config, modalidades = [], aula = [], academia = '', agora, passe = null }) {
  const mod = modalidadeDoLead(lead, modalidades);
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
    passes_semana: Number.isInteger(config?.passesSemana) ? String(config.passesSemana) : '',
    tamanho_passe: tamanhoDoPasse(passe?.tipo),
    validade_oferta: passe ? validadeTexto(agoraEmBrasilia(agora).dia, passe.validadeDias) : '',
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

// --------------------------------------------------------------- a ficha

// A etapa na régua, para a fila e a ficha: { etapaN, etapaTotal } (1 de 5).
export function numeroDaEtapa(regua, etapaId) {
  const etapas = ordenarEtapas(regua?.etapas || []);
  const i = etapas.findIndex((e) => e.id === etapaId);
  return i < 0 ? { etapaN: null, etapaTotal: etapas.length || null } : { etapaN: i + 1, etapaTotal: etapas.length };
}

export const SINAL_DA_REGUA = 'regua_enviou';

// A linha da mensagem da régua que saiu no WhatsApp, na Linha do tempo do lead:
// uma linha de sinal do Stronizap (type zap_signal, signal regua_enviou), então
// cai no cartão "Conversa no Stronizap" do dia e não conta como contato da
// equipe em lugar nenhum. Uma por lead e dia (a régua manda no máximo uma
// mensagem por dia), id zap-<lead>-<AAAA-MM-DD>-regua. null sem lead ou hora.
export function linhaDaMensagem({ item, lead, em }) {
  const quando = em instanceof Date ? em : new Date(em);
  if (!item?.leadId || !lead || Number.isNaN(quando.getTime())) return null;
  const nome = String(item.automacaoNome || '').replace(/^Régua:\s*/, '').trim() || null;
  return {
    id: `zap-${item.leadId}-${diaDe(quando.getTime())}-regua`,
    doc: {
      leadId: item.leadId,
      leadName: lead.name || null,
      consultantName: null,
      ...getInteractionSecurityFields(lead, null),
      actorId: null,
      actorAuthUid: null,
      type: ZAP_SIGNAL_TYPE,
      signal: SINAL_DA_REGUA,
      answering: false,
      text: String(item.texto || '').slice(0, 1000),
      via: ZAP_VIA,
      reguaId: String(item.automacaoId || '').replace(/^regua:/, '') || null,
      reguaNome: nome,
      etapaN: Number.isInteger(item.etapaN) ? item.etapaN : null,
      etapaTotal: Number.isInteger(item.etapaTotal) ? item.etapaTotal : null,
      filaId: item.id || null,
      createdAt: quando,
    },
  };
}


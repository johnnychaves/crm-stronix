// Helpers puros da LINHA DO TEMPO da ficha (lead/cliente). Extraídos do
// LeadDetailsModal para serem compartilhados pela nova LeadProfileView.
// Sem React state — só apresentação/classificação/parse de interactions.

import { dayKeyOf, monthKeyOf, monthLabel } from './operacional/month.js';
import { parseValorBRL } from './format.js';
import { PRESENCE_RETURN_TYPE, AGENDA_FIXO_TYPE, ABSENCE_CONTACT_TYPE, COORDENACAO_TYPE, FINANCEIRO_TYPE, ZAP_SIGNUP_TYPE, ZAP_SIGNAL_TYPE, ZAP_VIA, isAiInteraction, isMensagemAutomatica, isZapSignalInteraction } from './leads.js';

// Troca de responsável feita pelo cadastro completo da ficha: status_change
// com dois colchetes, "Responsável alterado de [Ana] para [Bruno]."
// (ownerChangeNote, em clientRegistration.js). Os colchetes guardam pessoas,
// não etapas, então ela não é mudança de fase. O texto gravado não muda: o
// Dashboard CRM a reconhece pelo começo (src/lib/crm/contact.js) e as trocas
// antigas já estão gravadas assim.
const OWNER_CHANGE_PREFIX = 'Responsável alterado';
export const isOwnerChangeText = (text) => typeof text === 'string' && text.startsWith(OWNER_CHANGE_PREFIX);

// O texto da linha da troca de responsável, sem os colchetes.
export const ownerChangeText = (text) => String(text || '').replace(/\[([^\]]*)\]/g, '$1');

export const extractStageNameFromInteractionText = (text = '') => {
  if (isOwnerChangeText(text)) return '';
  const match = String(text).match(/\[([^\]]+)\]/);
  return match ? match[1].trim() : '';
};

// Troca de funil na mudança de fase: a interação guarda o funil de destino em
// funnelId e, só quando o funil muda, o de origem em fromFunnelId
// (stageChangeFields, em stageMove.js). O texto gravado não diz o funil. Lead
// sem funil é do funil padrão, como no Pipeline (isItemInFunnel). Devolve
// { from, to } com os nomes, ou null. Trocas de antes de 14/09/2026 não têm os
// campos e o "Trazer um funil" das Configurações não grava interação no lead.
export const funnelChangeOf = (i, funnels = []) => {
  if (!i || i.fromFunnelId === undefined || !Array.isArray(funnels) || funnels.length === 0) return null;
  const padrao = (funnels.find((f) => f?.isDefault === true) || funnels[0])?.id ?? null;
  const fromId = i.fromFunnelId || padrao;
  const toId = i.funnelId || padrao;
  if (!fromId || !toId || fromId === toId) return null;
  const name = (id) => funnels.find((f) => f?.id === id)?.name || 'funil excluído';
  return { from: name(fromId), to: name(toId) };
};

const validDate = (d) => (d instanceof Date && !isNaN(d.getTime()) ? d : null);

// Agrupa eventos por mês, com o nome e o ano ("Setembro de 2026"), inclusive o
// mês corrente. Retorna [ [label, eventos[]], ... ] preservando a ordem de
// entrada. Os blocos eram Hoje, Ontem, Esta semana e Este mês, e a nota que
// ficava sozinha num deles aparecia sem o dia. O dia e a hora agora vão em
// cada linha (timelineStamp). A chave é o mês em horário LOCAL: 23h do dia 31
// no Brasil ainda é o mês de antes.
export const groupTimeline = (events) => {
  const map = new Map();
  (events || []).forEach((e) => {
    const d = validDate(e.createdAt);
    if (!d) return;
    const label = `${monthLabel(monthKeyOf(d), { withYear: false })} de ${d.getFullYear()}`;
    if (!map.has(label)) map.set(label, []);
    map.get(label).push(e);
  });
  return Array.from(map.entries());
};

const pad2 = (n) => String(n).padStart(2, '0');

// Dia e hora de uma linha: "28/09 14:32". O ano fica no bloco do mês.
export const timelineStamp = (date) => {
  const d = validDate(date);
  if (!d) return '';
  return `${pad2(d.getDate())}/${pad2(d.getMonth() + 1)} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
};

// ---- Cartão do dia do Stronizap (Parte B, PR 3, desenho B) ----
// A ponte grava no máximo uma linha por tipo (lead, equipe, IA), por lead e por
// dia de Brasília, com o dia no fim do id: zap-<lead>-<AAAA-MM-DD>-<lead|equipe|ia>
// (signalLineId, em api/_zapSignal.js). A mensagem das réguas dos leads entra
// do mesmo jeito, com -regua no fim (linhaDaMensagem, em
// src/lib/mensagens/ficha.js), e a das automações dos alunos leva o `dia` no
// próprio campo. A tela junta as linhas do mesmo dia num
// cartão só. O dado continua sendo uma linha por tipo.
const ZAP_SIGNAL_DAY_RE = /-(\d{4}-\d{2}-\d{2})-(?:lead|equipe|ia|regua)$/;

// O dia do cartão: o do id, que é o de Brasília. A linha sem esse id (de teste
// ou de outro formato) cai no dia local da hora gravada. Sem os dois, null.
export const zapSignalDayOf = (i) => {
  if (/^\d{4}-\d{2}-\d{2}$/.test(String(i?.dia || ''))) return i.dia;
  const m = ZAP_SIGNAL_DAY_RE.exec(String(i?.id || ''));
  if (m) return m[1];
  const d = validDate(i?.createdAt);
  return d ? dayKeyOf(d) : null;
};

// "8 min depois", "menos de 1 min depois", "1h depois" ou "2h05 depois".
export const zapReplyDelayText = (ms) => {
  const m = Math.round(ms / 60000);
  if (m < 1) return 'menos de 1 min depois';
  if (m < 60) return `${m} min depois`;
  const r = m % 60;
  return `${Math.floor(m / 60)}h${r ? pad2(r) : ''} depois`;
};

// O trecho da mensagem do lead, que a ponte grava dentro do texto, entre aspas
// curvas ('Lead escreveu: “oi”', signalText em api/_zapSignal.js). Sem trecho, null.
const zapLeadQuote = (text) => {
  const m = /“([\s\S]*)”\s*$/.exec(String(text || ''));
  const q = m ? m[1].trim() : '';
  return q ? `“${q}”` : null;
};

// O rótulo de uma linha, lido dos campos e não do texto gravado.
export const zapSignalLabel = (i) => {
  if (i?.signal === 'lead_escreveu') return 'Lead escreveu';
  if (isMensagemAutomatica(i)) {
    const nome = i.canal === 'email' ? 'E-mail automático' : i.canal === 'app' ? 'Aviso automático no app' : 'Mensagem automática';
    return i.entrega === 'falhou' ? `${nome} não saiu` : nome;
  }
  const verbo = i?.answering === true ? 'Resposta' : 'Mensagem';
  if (i?.signal === 'ia_enviou') return `${verbo} da IA`;
  const quem = String(i?.consultantName || '').trim();
  return `${verbo} ${quem ? `de ${quem}` : 'da equipe'}`;
};

// "Régua Faltou à aula experimental, etapa 2 de 5" (a mensagem automática).
export const reguaDaLinhaTexto = (r) => {
  const nome = String(r?.reguaNome || '').trim();
  const etapa = Number.isInteger(r?.etapaN) && Number.isInteger(r?.etapaTotal) ? `etapa ${r.etapaN} de ${r.etapaTotal}` : '';
  return [nome ? `Régua ${nome}` : 'Régua de follow-up', etapa].filter(Boolean).join(', ');
};

// De onde veio a mensagem automática e, enquanto não saiu, a situação dela.
const automaticaTexto = (r) => [
  r.signal === 'regua_enviou' ? reguaDaLinhaTexto(r) : String(r.automacaoNome || '').trim(),
  r.entrega === 'saindo' ? 'aguardando o WhatsApp confirmar' : null,
  r.entrega === 'falhou' ? r.motivo : null,
].filter(Boolean).join(' · ') || null;

// As linhas de dentro do cartão, da mais nova para a mais antiga: { id, time,
// label, extra }. O extra é o trecho do lead ou, na resposta de uma pessoa a
// quem esperava, há quanto tempo o lead tinha escrito. A ponte guarda só a
// PRIMEIRA mensagem do lead no dia, então o tempo conta dela, e não da última
// antes da resposta.
export const zapDayRows = (rows) => {
  const list = (rows || [])
    .filter((r) => validDate(r?.createdAt))
    .slice()
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  const leadRow = list.filter((r) => r.signal === 'lead_escreveu').at(-1) || null;
  return list.map((r) => {
    let extra = null;
    if (r.signal === 'lead_escreveu') extra = zapLeadQuote(r.text);
    else if (isMensagemAutomatica(r)) extra = automaticaTexto(r);
    else if (r.signal === 'pessoa_enviou' && r.answering === true && leadRow && leadRow.createdAt <= r.createdAt) {
      extra = zapReplyDelayText(r.createdAt.getTime() - leadRow.createdAt.getTime());
    }
    const row = { id: r.id, time: `${pad2(r.createdAt.getHours())}:${pad2(r.createdAt.getMinutes())}`, label: zapSignalLabel(r), extra };
    // A mensagem automática mostra o que foi dito, cortado. O e-mail, o assunto.
    const dito = isMensagemAutomatica(r) ? String(r.assunto || r.text || '').replace(/\s+/g, ' ').trim() : '';
    return dito ? { ...row, quote: `“${dito.length > 160 ? `${dito.slice(0, 160).trimEnd()}…` : dito}”` } : row;
  });
};

// Troca as linhas de sinal de cada dia por um cartão: { id: 'zapdia-<dia>',
// type: 'zap_signal', _kind: 'conversation', _zapDay: true, createdAt (o da
// linha mais nova), rows }. O cartão fica no lugar da linha mais nova do dia,
// e o resto não muda de lugar. Recebe e devolve a lista na ordem da tela (a
// mais nova primeiro). Sem linha de sinal, devolve a MESMA lista, e a ficha
// fica como era. O type fica no cartão para o lastRecordOf o descartar.
//
// O e-mail e o aviso do app que saíram sozinhos não são conversa do Stronizap:
// têm cartão próprio no dia ({ id: 'autodia-<dia>', _semZap: true }).
export const groupZapSignalDays = (list) => {
  const semZap = (i) => isMensagemAutomatica(i) && (i.canal === 'email' || i.canal === 'app');
  const dayOf = (i) => {
    const day = isZapSignalInteraction(i) ? zapSignalDayOf(i) : null;
    return day && `${semZap(i) ? 'autodia' : 'zapdia'}-${day}`;
  };
  const byDay = new Map();
  (list || []).forEach((i) => {
    const day = dayOf(i);
    if (!day) return;
    if (!byDay.has(day)) byDay.set(day, []);
    byDay.get(day).push(i);
  });
  if (byDay.size === 0) return list;
  const time = (i) => validDate(i?.createdAt)?.getTime() ?? 0;
  const placed = new Set();
  const out = [];
  list.forEach((i) => {
    const day = dayOf(i);
    if (!day) { out.push(i); return; }
    if (placed.has(day)) return;
    placed.add(day);
    const rows = byDay.get(day).slice().sort((a, b) => time(b) - time(a));
    out.push({ id: day, type: ZAP_SIGNAL_TYPE, _kind: 'conversation', _zapDay: true, ...(semZap(i) ? { _semZap: true } : {}), createdAt: rows[0].createdAt, rows });
  });
  return out;
};

// Textos do marco de início do lead cadastrado pelo Stronizap (modelo C da
// spec). A pílula: "cadastrado pelo Stronizap por Johnny em 28/09 às 14:32".
// O "Início" em negrito fica com o componente (ZapSignupMarker).
export const zapSignupPillText = (i) => {
  const d = validDate(i?.createdAt);
  const autor = String(i?.consultantName || '').trim();
  const ia = isAiInteraction(i);
  return [
    ia ? 'cadastrado pela IA do Stronizap' : 'cadastrado pelo Stronizap',
    autor ? (ia ? `no plantão de ${autor}` : `por ${autor}`) : null,
    d ? `em ${pad2(d.getDate())}/${pad2(d.getMonth() + 1)} às ${pad2(d.getHours())}:${pad2(d.getMinutes())}` : null
  ].filter(Boolean).join(' ');
};

// A linha de baixo do marco: o consultor responsável, só quando não é quem
// cadastrou (o ownerName só é gravado nesse caso), e o canal da conversa. Sem
// nenhum dos dois, null.
export const zapSignupDetailText = (i) => {
  const dono = String(i?.ownerName || '').trim();
  const canal = String(i?.zapChannelName || '').trim();
  const texto = [dono ? `Consultor responsável ${dono}` : null, canal ? `canal ${canal}` : null].filter(Boolean).join(' · ');
  return texto ? texto.charAt(0).toUpperCase() + texto.slice(1) : null;
};

// Agendamento gravado pelo Stronizap (api/zap.js, ação schedule): o detalhe
// que aparece ao passar o mouse no autor, com o canal da conversa. null
// quando o agendamento não veio do Stronizap.
export const zapScheduleTitle = (i) => {
  if (i?.via !== ZAP_VIA) return null;
  const canal = String(i?.zapChannelName || '').trim();
  const quem = isAiInteraction(i) ? 'Agendado pela IA do Stronizap' : 'Agendado pelo Stronizap';
  return canal ? `${quem}, canal ${canal}` : quem;
};

// O rodapé do desfecho, que aponta para o agendamento de origem: "Agendada em
// 29/09 por Ana Souza", mais ", pelo Stronizap" quando ele veio de lá. `at` é
// o horário do agendamento, `by` quem agendou, `via` a origem e `byAi` se foi
// a IA do Stronizap.
export const appointmentOriginText = ({ at, by = null, via = null, byAi = false } = {}) => {
  const d = validDate(at);
  if (!d) return '';
  const quem = String(by || '').trim();
  const origem = byAi === true ? ', pela IA do Stronizap' : via === ZAP_VIA ? ', pelo Stronizap' : '';
  return [`Agendada em ${pad2(d.getDate())}/${pad2(d.getMonth() + 1)}`, quem ? ` por ${quem}` : '', origem].join('');
};

// O Remarcar da Meta Diária (handleReschedule, em DailyGoalView.jsx) marca a
// visita ou a aula de novo. Depois do "Não veio", ou para o mesmo dia, ele grava
// uma nota ("🔄 Próxima tentativa marcada…", "🔄 Horário ajustado…") que
// classifyInteraction lê como nota, e não como agendamento. Para outro dia, a
// linha leva também o desfecho 'rescheduled' e é lida como desfecho. Nos três
// casos o que o identifica é o `rescheduledFor` junto do `volumeKind` do tipo
// marcado, 'visita' ou 'aula_experimental'. O `rescheduledFor` sozinho não
// basta: o próximo contato e o contato reagendado da Meta também o gravam, com
// o `volumeKind` do contato ('mensagem' ou 'ligacao'), e esses não marcam
// visita nem aula.
export const isAppointmentReschedule = (i) =>
  Boolean(i?.rescheduledFor) && (i.volumeKind === 'visita' || i.volumeKind === 'aula_experimental');

// O marco de início fica embaixo de quem tem o mesmo horário que ele. O
// cadastro pelo Stronizap grava o marco e a observação do cadastro na mesma
// transação, com o mesmo horário do servidor, e o Firestore desempata pelo id,
// que é aleatório: sem isto a observação às vezes vinha antes do início.
// Recebe a lista do mais novo para o mais antigo, como o useLeadTimeline, e
// só mexe dentro de um empate. Evento sem data não empata com ninguém.
// No mesmo empate, o lote do logInteractions (a nota do motivo e a marca do
// dia, gravadas juntas) sai na ordem em que foi gravado: o batchSeq maior é o
// mais novo e vem primeiro. Quem não tem o campo fica na ordem em que chegou.
export const originLastOnTies = (list) => {
  const hora = (i) => validDate(i?.createdAt)?.getTime() ?? null;
  const seq = (i) => (Number.isInteger(i?.batchSeq) ? i.batchSeq : -1);
  const out = [];
  let empate = [];
  const fechar = () => {
    const ordem = empate.slice().sort((a, b) => seq(b) - seq(a));
    out.push(...ordem.filter((i) => i._kind !== 'origin'), ...ordem.filter((i) => i._kind === 'origin'));
    empate = [];
  };
  (list || []).forEach((item) => {
    const h = hora(item);
    if (empate.length > 0 && !(h !== null && h === hora(empate[0]))) fechar();
    empate.push(item);
  });
  fechar();
  return out;
};

// Detecta eventos de CONTRATO (matrícula, renovação, cancelamento, trancamento,
// reativação, correção e ativação antes da data) pelo texto da interaction. Usado como bucket próprio
// na timeline. Só é consultado para type='status_change' (ver
// classifyInteraction) — contrato real é sempre gravado com esse type
// (contractsWrites.js); sem esse gate o regex também capturava notas/conclusões
// de sistema que só por coincidência mencionavam "renovação"/"plano" (ex:
// reagendamento de renovação na Meta Diária, RenewalOutcomeModal.jsx), fazendo
// a timeline mostrar a anotação do consultor como se fosse uma matrícula
// fechada.
const CONTRACT_RE = /matrícula|matricula|renova(ç|c)ão|contrato (cancelado|trancado|reativado|corrigido|ativado)|plano /i;

// Texto de mudança de fase: a etapa entre colchetes ("Fase alterada para
// [Plano enviado].") ou a perda ("Lead perdido. Motivo: Plano caro"). A etapa,
// a nota e o motivo são digitados, e uma palavra como "plano" ou "matrícula"
// neles fazia a mudança de fase cair em contrato (review de 02/12/2026).
const STAGE_TEXT_RE = /^lead perdido|\[[^\]]+\]/i;

// Prefixo dos eventos do funil Upgrade (src/lib/stageMove.js).
const UPGRADE_EVENT_RE = /^Upgrade: /;

// Tipo do evento de contrato pelo começo do texto que o próprio app grava
// (src/lib/contracts.js). Cada texto casa com uma regra só: "Renovação
// cancelada" cai em cancelamento, e a renovação exige "registrada".
const CONTRACT_EVENT_RULES = [
  { kind: 'cancelamento', re: /^(contrato cancelado|renova(ç|c)ão cancelada)/i },
  { kind: 'trancamento', re: /^contrato trancado/i },
  { kind: 'reativacao', re: /^contrato reativado/i },
  { kind: 'correcao', re: /^contrato corrigido/i },
  { kind: 'ativacao', re: /^contrato ativado/i },
  { kind: 'renovacao', re: /^renova(ç|c)ão registrada/i },
  { kind: 'matricula', re: /^matr(í|i)cula realizada/i }
];

// Lê um evento de contrato: o tipo, o plano e o valor DELE. A ficha mostrava o
// plano e o valor do contrato de hoje em todo evento, então a matrícula de
// junho aparecia com o valor da renovação de setembro. Aceita os textos com
// travessão (os de hoje) e com vírgula (o da renovação cancelada). Sem tipo
// reconhecido devolve null. Mudou um texto em contracts.js, mude aqui e no
// timeline.test.js junto.
export function contractEventOf(text) {
  const t = String(text || '').trim();
  const rule = CONTRACT_EVENT_RULES.find((r) => r.re.test(t));
  if (!rule) return null;
  // O plano vem logo depois de "— " (matrícula, renovação, cancelamento,
  // trancamento, correção) ou de ": " (renovação cancelada). Sem isso, um
  // texto sem plano pegaria o "Plano" de outra parte da frase.
  const plan = t.match(/(?:— |: )Plano (.+?)(?= \(R\$|, motivo | — |\. (?:Vigência|Encerrado|O contrato)|\.$|$)/);
  const money = t.match(/\((R\$\s?[\d.,]+)\)/);
  const value = money ? parseValorBRL(money[1]) : null;
  return {
    kind: rule.kind,
    planName: plan ? plan[1].trim() : null,
    value: Number.isFinite(value) ? value : null
  };
}

// Classifica uma interaction num dos buckets de filtro da timeline.
// Usa o campo `type` e prefixos injetados pelo composer.
export const classifyInteraction = (i) => {
  const t = String(i.text || '');
  // Eventos de indicação têm bucket próprio, decidido pelo type ANTES de
  // qualquer regex de texto: o 🎉 de conversão menciona "matrícula" e sem este
  // gate cairia em 'contract' (ou, pior, no 'system' oculto por padrão).
  if (i.type === 'referral') return 'referral';
  // Marco de início do lead cadastrado pelo Stronizap: bucket próprio, também
  // decidido pelo type. Entra em Marcos e aparece com o interruptor de
  // Sistema desligado.
  if (i.type === ZAP_SIGNUP_TYPE) return 'origin';
  // "Voltou a treinar", gravada pela importação das planilhas da Next Fit
  // (src/lib/faltosos/lotesImportacao.js): marco da presença do aluno,
  // decidido pelo type, e fora do 'origin', que a ficha desenha como o marco
  // de início. Entra em Marcos e aparece com o interruptor de Sistema
  // desligado.
  if (i.type === PRESENCE_RETURN_TYPE) return 'presence';
  // Contato do professor com o aluno faltoso: Conversas, com rótulo próprio.
  if (i.type === ABSENCE_CONTACT_TYPE || i.type === COORDENACAO_TYPE) return 'conversation';
  // Linha da conversa pelo Stronizap (o lead escreveu, a equipe enviou):
  // bucket Conversas, decidido pelo type. Vem antes das regras de texto, porque
  // o trecho da mensagem do lead é texto livre.
  if (i.type === ZAP_SIGNAL_TYPE) return 'conversation';
  // Lançamento e encerramento do freepass: bucket de Agendamentos, decidido
  // pelo type, porque o texto cita "aulas" e o nome do tipo é livre.
  if (i.type === 'freepass') return 'appointment';
  // Pôr e tirar horário fixo da Agenda: agendamento pelo type, fora do Sistema.
  if (i.type === AGENDA_FIXO_TYPE) return 'appointment';
  // Recebimento do Financeiro do cliente e o recebimento desfeito: balde de
  // Contrato (filtro Marcos), decidido pelo type, com o rótulo Financeiro.
  if (i.type === FINANCEIRO_TYPE) return 'contract';
  // Cadastro importado de outro sistema (clientImportWrites.js): evento de
  // sistema, atrás do interruptor. Vem antes do regex de contrato porque o
  // texto cita o plano e a vigência.
  // Crase de propósito: o leitor de imports dos testes de pureza lê "import"
  // seguido de aspas como import dinâmico.
  if (i.type === `import`) return 'system';
  // Contrato vem ANTES das demais regras: matrícula/renovação são gravadas como
  // status_change, mas pertencem ao bucket de contrato. O gate por type evita
  // que o regex capture outros types cujo texto livre só por coincidência
  // bate com essas palavras.
  // Eventos do funil Upgrade ("Upgrade: entrou na etapa Plano apresentado.")
  // são marcos de status mesmo quando a etapa ou a nota cita plano/renovação:
  // sem este gate a ficha pintava uma "matrícula fechada" com valor no meio
  // da esteira de upgrade.
  if (i.type === 'status_change' && !UPGRADE_EVENT_RE.test(t)
    && (contractEventOf(t) || (CONTRACT_RE.test(t) && !STAGE_TEXT_RE.test(t)))) return 'contract';
  // Desfecho de agendamento (compareceu/faltou) é gravado com
  // type='daily_goal_done', mas carrega o campo appointmentOutcome. É evento de
  // AGENDAMENTO: sem esta regra ele cai no balde 'system' e some do feed padrão,
  // que é justamente onde o desfecho da aula precisa aparecer.
  if (i.appointmentOutcome) return 'appointment';
  if (i.type === 'status_change') return 'status';
  if (/^📲|whatsapp enviada/i.test(t) || /^📞/.test(t)) return 'conversation';
  if (/retorno agendado|🔔/i.test(t)) return 'appointment';
  // daily_goal_done ("✅ … — Meta Diária …" / "🔄 Remarcou …") é evento de
  // sistema, mesmo gravado com type='daily_goal_done'. CSAT idem.
  if (i.type === 'daily_goal_done') return 'system';
  // A nota digitada que cita "meta diária" continua nota: a regra do texto vale
  // só para o que não é nota (o CSAT e o legado), senão a anotação do
  // consultor ia para Sistema e ficava escondida (review de 02/12/2026).
  // Observação automática do cadastro é uma NOTA normal (type='note').
  if (i.type === 'note') return 'note';
  if (/meta diária|csat/i.test(t)) return 'system';
  return 'system';
};

// Cinco filtros + um interruptor. "Marcos" funde as antigas "Mudanças" e
// "Contrato" (as duas respondem "o que mudou de estado"); "Sistema" saiu da
// lista e virou interruptor, desligado por padrão — Meta Diária, etiquetas e
// "lead criado" não têm o peso de uma conversa.
export const TIMELINE_FILTERS = [
  { id: 'all',          label: 'Tudo',         kinds: null },
  { id: 'conversation', label: 'Conversas',    kinds: ['conversation'] },
  { id: 'appointment',  label: 'Agendamentos', kinds: ['appointment'] },
  { id: 'note',         label: 'Anotações',    kinds: ['note'] },
  { id: 'milestone',    label: 'Marcos',       kinds: ['status', 'contract', 'referral', 'origin', 'presence'] }
];

export const TIMELINE_SYSTEM_KIND = 'system';

// Um evento passa no filtro quando o bucket dele está na lista do filtro
// ('all' aceita qualquer um). O interruptor de sistema é decidido pelo caller,
// ANTES daqui — assim as contagens saem da mesma lista que a tela mostra.
export const matchesTimelineFilter = (kind, filterId) => {
  const f = TIMELINE_FILTERS.find(x => x.id === filterId);
  if (!f || !f.kinds) return true;
  return f.kinds.includes(kind);
};

// Rótulo da coluna de TIPO (versalete). O corpo do evento já vem limpo dos
// prefixos, então é esta coluna que diz o que a linha é.
export const timelineTypeLabel = (i) => {
  const t = String(i?.text || '');
  // A linha da conversa pelo Stronizap é sempre WhatsApp: o trecho do lead é
  // texto livre, e uma palavra como "ligação" não pode mudar o rótulo.
  if (i?.type === ZAP_SIGNAL_TYPE) return i.canal === 'email' ? 'E-mail' : i.canal === 'app' ? 'Aviso no app' : 'WhatsApp';
  if (i?.type === 'freepass') return 'Freepass';
  if (i?.type === AGENDA_FIXO_TYPE) return 'Agenda';
  if (i?.type === ABSENCE_CONTACT_TYPE) return 'Contato de falta';
  if (i?.type === COORDENACAO_TYPE) return 'Coordenação';
  if (i?.type === FINANCEIRO_TYPE) return 'Financeiro';
  switch (i?._kind) {
    case 'contract': return 'Contrato';
    case 'status': return isOwnerChangeText(t) ? 'Responsável' : 'Fase';
    case 'referral': return 'Indicação';
    case 'origin': return 'Início';
    case 'presence': return 'Presença';
    // Só o 📞 do começo diz que é ligação: a mensagem que cita "ligação" é WhatsApp, como o ícone.
    case 'conversation': return /^📞/.test(t) ? 'Ligação' : 'WhatsApp';
    case 'note': return i?.pinned ? 'Nota fixa' : 'Nota';
    // O tipo sai do começo do texto ("🔔 Mensagem agendada"), nunca da anotação:
    // "aula" digitado no Obs de uma mensagem virava "Aula". O desfecho não tem
    // o "agendada" e continua pelo texto.
    case 'appointment': {
      const appt = parseAppointment(i);
      // Sem o "agendada", o desfecho e o Remarcar leem o tipo só antes da anotação.
      return (appt ? appt.kind === 'class' : /aula/i.test(t.split(/\bobs:/i)[0])) ? 'Aula' : 'Agenda';
    }
    default: return 'Sistema';
  }
};

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Para cada mudança de fase: de ONDE veio e há quanto tempo o lead estava lá.
 *
 * Não existe campo gravado — a origem é o destino da transição anterior e a
 * duração é a diferença entre as duas. Na primeira transição não há anterior;
 * aí a régua é o cadastro do lead (`leadCreatedAt`), que é dado real. Sem
 * cadastro conhecido devolve `days: null` e a tela omite o "após", em vez de
 * inventar um zero.
 *
 * @returns {Object} id → { from: string|null, days: number|null, fromCreation: boolean }
 */
export const buildStageTransitions = (statusInteractions, leadCreatedAt = null) => {
  const chrono = (statusInteractions || [])
    .filter(i => i.createdAt instanceof Date && !isNaN(i.createdAt.getTime()))
    .slice()
    .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());

  const created = leadCreatedAt instanceof Date && !isNaN(leadCreatedAt.getTime()) ? leadCreatedAt : null;
  const out = {};
  let prevDest = null;
  let prevAt = created;

  chrono.forEach((i) => {
    const days = prevAt ? Math.max(0, Math.floor((i.createdAt.getTime() - prevAt.getTime()) / DAY_MS)) : null;
    out[i.id] = { from: prevDest, days, fromCreation: !prevDest && Boolean(created) };
    const dest = extractStageNameFromInteractionText(i.text);
    // Evento sem etapa entre [colchetes] (reabertura, "Lead perdido…") não
    // quebra a cadeia: segue valendo a última etapa conhecida.
    if (dest) { prevDest = dest; prevAt = i.createdAt; }
  });

  return out;
};

// Detecta metadados de agendamento embutidos no texto de uma interaction.
// O composer atual grava "🔔 {Tipo} agendada (extra) p/ DD/MM, HH:MM. Obs: ..."
// (ver handleWizardConfirm); legados podem usar "Retorno agendado (...)".
// Retorna { kind, label, when, location, extra, professor, soloTraining, note, taskOwner }
// ou null. `extra` é o "(...)" que não é unidade (modalidade e aulas da aula
// experimental), e `professor` o " · <nome>" logo depois dele, na aula. `location`
// sai do bloco "(...)" só quando traz "Unidade ..." (visita) — nunca é
// fabricado. `taskOwner` é o nome do " · tarefa de <nome>" que o agendamento
// grava quando a tarefa do dia ficou com outra pessoa (taskOwnerText, em
// schedulePatch.js), na visita, na aula e no contato delegado; sem ele, null.
export const parseAppointment = (i) => {
  const t = String(i.text || '');
  if (!/retorno agendado|agendad[ao]|🔔/i.test(t)) return null;
  // Tipo: tanto o formato novo ("🔔 Visita agendada (...)") quanto o legado
  // ("Retorno agendado (...)").
  // O legado vem primeiro: no "Retorno agendado (Aula Experimental)" o tipo é o
  // do parêntese, e a regra do formato novo leria "Retorno".
  const typeMatch = t.match(/Retorno agendado \(([^)]+)\)/i)
    || t.match(/(?:🔔\s*)?([^()\n]*?)\s+agendad[ao]\b/i);
  const extraMatch = t.match(/agendad[ao]\s*\(([^)]+)\)/i);
  const dateMatch = t.match(/p\/\s*([\d/]+(?:[,\s]+[\d:]+)?)/i);
  const kindRaw = (typeMatch ? typeMatch[1] : '').replace(/^🔔\s*/, '').trim();
  const lower = kindRaw.toLowerCase();
  let kind = 'follow', label = kindRaw || 'Próximo contato';
  if (lower.includes('aula')) { kind = 'class'; label = 'Aula experimental'; }
  else if (lower.includes('visita')) { kind = 'visit'; label = 'Visita à unidade'; }
  else if (lower.includes('ligação') || lower.includes('ligacao')) { kind = 'call'; label = 'Ligação'; }
  else if (lower.includes('mensagem')) { kind = 'message'; label = 'Mensagem'; }
  // Local: só o "(Unidade ...)" da visita vira local; o extra de aula
  // (modalidade/qtd) não é endereço, então fica fora do campo location.
  let location = null, extra = null;
  if (extraMatch) {
    const ex = extraMatch[1].trim();
    if (/unidade/i.test(ex)) location = ex;
    else extra = ex;
  }
  // O parêntese da modalidade é opcional: com o freepass e sem modalidade, o
  // texto é "agendada · Carla p/ …". "Treina sozinho" ocupa o mesmo lugar e
  // não é professor.
  const professorMatch = kind === 'class' ? t.match(/agendad[ao](?:\s*\([^)]*\))?\s*·\s*([^·]+?)\s+p\//i) : null;
  const professorRaw = professorMatch ? professorMatch[1].trim() : null;
  const soloTraining = /^treina sozinho$/i.test(professorRaw || '');
  const professor = soloTraining ? null : professorRaw;
  let when = null;
  if (dateMatch) {
    const raw = dateMatch[1].trim();
    const [datePart, timePart] = raw.split(/[,\s]+/);
    const dParts = (datePart || '').split('/').map(n => parseInt(n, 10));
    // O composer grava "DD/MM, HH:MM" (sem ano — ver handleWizardConfirm), mas
    // legados podem trazer "DD/MM/AAAA". Aceitamos ambos: sem ano, assume o ano
    // corrente (o agendamento é sempre próximo).
    if (dParts.length >= 2 && dParts.slice(0, 2).every(n => Number.isFinite(n))) {
      const [day, month] = dParts;
      const year = dParts.length >= 3 && Number.isFinite(dParts[2]) ? dParts[2] : new Date().getFullYear();
      const [hh, mm] = (timePart || '00:00').split(':').map(n => parseInt(n, 10) || 0);
      when = new Date(year, month - 1, day, hh, mm);
      if (isNaN(when.getTime())) when = null;
    }
  }
  // Observação digitada no agendamento ("… Obs: <texto>") — exibida na timeline.
  // [\s\S]: a anotação vem de uma caixa de várias linhas.
  const noteMatch = t.match(/\bobs:\s*([\s\S]+)$/i);
  const note = noteMatch ? noteMatch[1].trim() : null;
  // Dono da tarefa: o " · tarefa de <nome>." vem logo antes da anotação. Só o
  // trecho antes dela conta, para um "tarefa de" digitado na anotação não
  // virar dono. O nome vai até o ponto final do trecho, então "Ana C. Souza"
  // sai inteiro.
  const head = noteMatch ? t.slice(0, noteMatch.index) : t;
  const ownerMatch = head.match(/·\s*tarefa de\s+(.+?)\.?\s*$/i);
  const taskOwner = ownerMatch ? ownerMatch[1].trim() : null;
  return { kind, label, when, location, extra, professor, soloTraining, note, taskOwner };
};

// Os números e a lista da aba Leads das réguas (parte 4 da proposta aprovada
// pelo Johnny em 21/12/2026: https://claude.ai/artifact/R8vqeZHtkoBAF4qnLkPeXC).
// O servidor (api/_mensagensReguasLeads.js) lê o estado de cada lead em
// stronix_mensagens_reguas_leads e chama estas contas; a tela só desenha.
//
// Cada lead fica em uma régua por vez. Quando entra em outra (ou de novo na
// mesma), a rodada guarda um resumo da vez anterior em `anteriores` (até 6,
// dos últimos 60 dias), para os números de 30 dias não perderem quem saiu
// de uma régua porque marcou a aula e depois faltou.
//
// Puro (sem pacote): a api/ lê este arquivo.
import { agoraEmBrasilia } from './fila.js';
import { ordenarEtapas, reguaDe } from './reguas.js';
import { PAUSA_DA_EQUIPE_MS, momentoDaEtapa, ms } from './reguasEnvio.js';
import { somarDias } from '../faltosos/dias.js';

const DIA = 24 * 60 * 60 * 1000;
export const ANTERIORES_MAX = 6;
export const ANTERIORES_DIAS = 60;
export const RESULTADOS_DIAS = 30;
export const LISTA_MAX = 500;

const RESPONDEU = new Set(['respondeu', 'quis_passe']);

// O resumo de uma vez na régua, para guardar quando o lead entra em outra.
// A régua que ainda corria quando ele entrou na outra para com outra_regua.
export function resumoDaRodada(estado) {
  return {
    reguaId: estado.reguaId,
    entrouEm: ms(estado.entrouEm),
    aulaEm: ms(estado.aulaEm),
    motivo: estado.status === 'ativa' ? 'outra_regua' : (estado.motivo ?? null),
  };
}

// O `anteriores` do estado novo: a vez de agora mais as que ela guardava.
export function historicoCom(prev, agoraMs) {
  if (!prev?.reguaId || ms(prev.entrouEm) === null) return [];
  const desde = agoraMs - ANTERIORES_DIAS * DIA;
  return [resumoDaRodada(prev), ...(Array.isArray(prev.anteriores) ? prev.anteriores : [])]
    .filter((r) => r && r.reguaId && Number.isFinite(r.entrouEm) && r.entrouEm >= desde)
    .slice(0, ANTERIORES_MAX);
}

// Todas as vezes do lead, da mais nova para a mais antiga.
const rodadasDe = (estado) => [
  { reguaId: estado.reguaId, entrouEm: ms(estado.entrouEm), aulaEm: ms(estado.aulaEm), motivo: estado.status === 'ativa' ? null : (estado.motivo ?? null) },
  ...(Array.isArray(estado.anteriores) ? estado.anteriores : []),
].filter((r) => r.reguaId && Number.isFinite(r.entrouEm));

const zerado = () => ({ entraram: 0, responderam: 0, marcaram: 0, matricularam: 0, quero: 0 });

// Os números de cada régua nos últimos 30 dias, por quem entrou nelas.
// Responderam: a régua parou porque o lead respondeu (QUERO incluído).
// Marcaram: parou porque o lead marcou aula ou visita, ou ele respondeu e
// depois marcou (o compromisso do lead, ou a aula de uma régua seguinte, é
// depois da aula ou da entrada desta vez). Matricularam: a régua parou na
// matrícula, ou o lead virou cliente depois de entrar.
export function resultadosDasReguas({ estados, leads, agoraMs, dias = RESULTADOS_DIAS }) {
  const desde = agoraMs - dias * DIA;
  const out = Object.fromEntries(['faltou', 'veio', 'cadastro'].map((id) => [id, zerado()]));
  for (const estado of estados || []) {
    const lead = leads?.get?.(estado.leadId) || null;
    const rodadas = rodadasDe(estado);
    const cliente = ms(lead?.clienteSince);
    const compromisso = ms(lead?.appointmentScheduledFor);
    rodadas.forEach((r, i) => {
      const n = out[r.reguaId];
      if (!n || r.entrouEm < desde) return;
      n.entraram += 1;
      if (RESPONDEU.has(r.motivo)) n.responderam += 1;
      if (r.motivo === 'quis_passe') n.quero += 1;
      const depois = [compromisso, ...rodadas.slice(0, i).map((x) => x.aulaEm)].filter((x) => Number.isFinite(x));
      const ref = r.aulaEm ?? r.entrouEm;
      const marcouDepois = ['respondeu', 'quis_passe', 'outra_regua'].includes(r.motivo) && depois.some((x) => x > ref);
      if (r.motivo === 'marcou' || marcouDepois) n.marcaram += 1;
      if (r.motivo === 'matriculou' || (cliente !== null && cliente >= r.entrouEm)) n.matricularam += 1;
    });
  }
  return out;
}

// Um número em cima do outro, em porcentagem inteira (null sem base).
export const pctDe = (parte, todo) => (todo > 0 ? Math.round((parte / todo) * 100) : null);

const DIAS_DA_SEMANA = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
const dataCurta = (dia) => `${dia.slice(8, 10)}/${dia.slice(5, 7)}`;

// "Hoje, 10:00", "Amanhã, 10:00", "Qui, 10:00" ou "02/01, 10:00"; sem hora
// (a ligação vale o dia), só o dia. O que já passou é "Agora" (a ligação
// de hoje continua "Hoje").
export function quandoTexto(em, agoraMs, { comHora = true } = {}) {
  if (!Number.isFinite(em)) return '';
  const hoje = agoraEmBrasilia(new Date(agoraMs)).dia;
  const { dia, hhmm, semana } = agoraEmBrasilia(new Date(em));
  if (em <= agoraMs) return !comHora && dia === hoje ? 'Hoje' : 'Agora';
  let nome;
  if (dia === hoje) nome = 'Hoje';
  else if (dia === somarDias(hoje, 1)) nome = 'Amanhã';
  else if (dia <= somarDias(hoje, 6)) nome = DIAS_DA_SEMANA[semana];
  else nome = dataCurta(dia);
  return comHora ? `${nome}, ${hhmm}` : nome;
}

const primeiroNome = (s) => String(s ?? '').trim().split(/\s+/)[0] || '';

// O nome da próxima etapa na lista: a ligação diz de quem é.
function nomeDaEtapa(etapa, lead) {
  if (etapa.tipo === 'tarefa') {
    const quem = primeiroNome(lead?.consultantName);
    return quem ? `Ligação de ${quem}` : 'Ligação';
  }
  if (etapa.tipo === 'passe') return 'Oferta de passe livre';
  return String(etapa.titulo || '').trim() || 'Mensagem';
}

// O que segura o lead agora, em frase curta (null quando nada).
export function situacaoDoLead(estado, agoraMs) {
  const visita = estado.passeDoVisitante;
  if (visita?.fimDia && agoraMs < ms(estado.base)) return `Com passe livre até ${dataCurta(visita.fimDia)}`;
  if (estado.esperava) return 'Esperando a equipe responder';
  if (Number.isFinite(estado.ultimoToque) && agoraMs < estado.ultimoToque + PAUSA_DA_EQUIPE_MS) return 'Pausa de 2 dias: a equipe falou com o lead';
  if (estado.segurouPasse) return 'Esperando passe livre na semana';
  return null;
}

// "Na régua agora": um item por lead com a régua correndo, pela próxima
// etapa (a mais cedo primeiro). Sem a régua (apagada) ou sem lead, fica de
// fora. Até 500 (LISTA_MAX), com o total.
export function naReguaAgora({ estados, reguas, leads, ajustes, agoraMs }) {
  const porId = new Map((reguas || []).map((r) => [r.id, r]));
  const linhas = [];
  for (const e of estados || []) {
    if (e.status !== 'ativa') continue;
    const regua = porId.get(e.reguaId);
    const lead = leads?.get?.(e.leadId);
    if (!regua || !lead) continue;
    const etapas = ordenarEtapas(regua.etapas || []);
    const feitas = e.feitas || {};
    const i = etapas.findIndex((x) => !feitas[x.id]);
    const etapa = i >= 0 ? etapas[i] : null;
    const base = ms(e.base);
    const em = etapa && base !== null ? momentoDaEtapa(etapa, base, ajustes).de : null;
    linhas.push({
      leadId: e.leadId,
      nome: String(lead.name || 'Lead sem nome').slice(0, 120),
      reguaId: regua.id,
      reguaNome: String(regua.nome || reguaDe(regua.id)?.nome || '').trim(),
      etapaN: etapa ? i + 1 : etapas.length,
      etapaTotal: etapas.length,
      proxima: etapa ? {
        em, tipo: etapa.tipo, nome: nomeDaEtapa(etapa, lead),
        quando: quandoTexto(em, agoraMs, { comHora: etapa.tipo !== 'tarefa' }),
      } : null,
      situacao: situacaoDoLead(e, agoraMs),
    });
  }
  linhas.sort((a, b) => (a.proxima?.em ?? Infinity) - (b.proxima?.em ?? Infinity) || a.nome.localeCompare(b.nome, 'pt-BR'));
  return { linhas: linhas.slice(0, LISTA_MAX), total: linhas.length };
}

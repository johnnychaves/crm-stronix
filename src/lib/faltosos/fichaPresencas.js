// A faixa "Sem vir" e a aba Presenças da ficha (2C, mockup B de 30/11/2026,
// plano docs/superpowers/plans/2026-11-30-professor-pr2c-ficha.md). Puro: a
// tela e os testes leem daqui. Não importa pacote nem firebase.js.
import { dataCurta, diaEmBrasilia, diaValido, diasEntre, maiorDia, numeroDoDia, somarDias } from './dias.js';
import { STATUS, TAREFA } from './planoImportacao.js';
import { diasSemVir } from './metaProfessor.js';
import { medidoTexto, motivoNaTela } from './risco.js';
import { horaDeBrasilia } from '../../../api/_horarioDeBrasilia.js';
import { getSafeDateOrNull } from '../dates.js';
import { roleLabel } from '../acesso.js';
import { isMensagemAutomatica, isZapSignalInteraction } from '../leads.js';
import { TIMELINE_SYSTEM_KIND, timelineTypeLabel, zapSignalDayOf, zapSignalLabel } from '../timeline.js';

const MESES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
const SEMANA = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
const MES_RE = /^\d{4}-(0[1-9]|1[0-2])$/;

// 01/01/1970 foi quinta: com domingo = 0, o dia n cai em (n + 4) % 7.
const diaDaSemana = (dia) => (numeroDoDia(dia) + 4) % 7;
const hhmm = (hora) => (typeof hora === 'string' && /^\d{2}:\d{2}$/.test(hora) ? hora.replace(':', 'h') : null);
const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;

// A segunda frase da faixa: de quem é o contato deste período de falta.
function quemCuida(estado, nome, hojeDia) {
  if (!estado.professorId) return 'Sem professor ligado.';
  const t = estado.tarefa;
  if (!t || t.inicioFalta !== estado.inicioFalta) return '';
  if (t.status === TAREFA.PENDENTE) return `O contato está na Meta ${nome ? `de ${nome}` : 'do professor'}.`;
  if (t.status === TAREFA.FEITA) {
    const quem = nome || 'O professor';
    const dia = diaEmBrasilia(t.feitaEm);
    return dia ? `${quem} já fez o contato em ${dataCurta(dia, hojeDia)}.` : `${quem} já fez o contato.`;
  }
  return '';
}

function fimDoContrato(estado, hojeDia) {
  const fim = estado.contratoTerminaEm;
  const faltam = diasEntre(hojeDia, fim);
  if (faltam === null) return '';
  if (faltam < 0) return `O contrato terminou em ${dataCurta(fim, hojeDia)}.`;
  if (faltam === 0) return 'O contrato termina hoje.';
  if (faltam === 1) return 'O contrato termina amanhã.';
  return `O contrato termina em ${dataCurta(fim, hojeDia)}, daqui a ${faltam} dias.`;
}

// { dias, urgente, titulo, detalhe } para o aluno faltando, ou null.
export function faixaDe(estado, hojeDia, nomeDoProfessor) {
  if (estado?.status !== STATUS.FALTANDO || !diaValido(estado.ultimaPresenca)) return null;
  const dias = diasSemVir(estado, hojeDia);
  const desde = dataCurta(estado.ultimaPresenca, hojeDia);
  const urgente = Boolean(estado.urgente);
  const titulo = dias > 0 ? `Sem vir há ${plural(dias, 'dia', 'dias')}, desde ${desde}.` : `Sem vir desde ${desde}.`;
  const detalhe = [urgente ? fimDoContrato(estado, hojeDia) : '', quemCuida(estado, nomeDoProfessor, hojeDia)].filter(Boolean).join(' ');
  return { dias, urgente, titulo, detalhe };
}

// O mês `n` meses antes ('AAAA-MM'); n negativo anda para a frente.
export const mesAntes = (mes, n) => {
  const [a, m] = mes.split('-').map(Number);
  const t = a * 12 + (m - 1) - n;
  return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}`;
};

// Quatro meses (o de hoje e os três antes) cobrem sempre os últimos 90 dias.
const MESES_MINIMOS = 4;
const distancia = (de, ate) => {
  const [a1, m1] = de.split('-').map(Number);
  const [a2, m2] = ate.split('-').map(Number);
  return (a1 * 12 + m1) - (a2 * 12 + m2);
};

// Os meses a ler, do de hoje até `ate`, do mais novo para o mais velho.
export function mesesAte(hojeDia, ate) {
  const hoje = hojeDia.slice(0, 7);
  const n = Math.max(MESES_MINIMOS, MES_RE.test(ate || '') ? distancia(hoje, ate) + 1 : 0);
  return Array.from({ length: n }, (_, i) => mesAntes(hoje, i));
}

export const idDoMes = (leadId, mes) => `${leadId}_${mes}`;

// Dia → { hora, origens, modalidades }, dos documentos por mês. O documento sem
// `mes` é o semanal antigo do script da aderência e fica de fora.
export function juntarDias(docs) {
  const out = new Map();
  for (const doc of docs || []) {
    if (!doc || !MES_RE.test(doc.mes || '') || !doc.dias || typeof doc.dias !== 'object') continue;
    for (const [dia, info] of Object.entries(doc.dias)) {
      if (!diaValido(dia) || dia.slice(0, 7) !== doc.mes) continue;
      out.set(dia, {
        hora: info?.hora || null,
        origens: Array.isArray(info?.origens) ? info.origens : [],
        modalidades: Array.isArray(info?.modalidades) ? info.modalidades : [],
      });
    }
  }
  return out;
}

// Presenças de hoje e dos 29 dias anteriores.
export const presencasEm30 = (dias, hojeDia) => [...dias.keys()].filter((d) => {
  const n = diasEntre(d, hojeDia);
  return n !== null && n >= 0 && n < 30;
}).length;

export const ultimaPresenca = (dias, estado) => maiorDia(...dias.keys(), estado?.ultimaPresenca);

// Dia sem origem gravada conta como catraca, que é o que a importação mais grava.
const tipoDe = (info) => {
  const c = info.origens.includes('catraca');
  const a = info.origens.includes('agenda');
  return c && a ? 'ambos' : a ? 'agenda' : 'catraca';
};

// O mês num calendário de segunda a domingo: `vazios` antes do dia 1 e uma
// célula por dia. `semVir` marca de depois da última presença até hoje.
export function celulasDoMes(mes, dias, { hojeDia, semVirDesde = null }) {
  const primeiro = `${mes}-01`;
  const celulas = [];
  let presencas = 0;
  for (let d = primeiro; d && d.startsWith(mes); d = somarDias(d, 1)) {
    const info = dias.get(d) || null;
    if (info) presencas += 1;
    const futuro = d > hojeDia;
    celulas.push({
      dia: d,
      n: Number(d.slice(8)),
      info,
      tipo: info ? tipoDe(info) : null,
      futuro,
      hoje: d === hojeDia,
      semVir: !info && !futuro && Boolean(semVirDesde) && d > semVirDesde,
    });
  }
  return { titulo: `${MESES[Number(mes.slice(5)) - 1]} de ${mes.slice(0, 4)}`, vazios: (diaDaSemana(primeiro) + 6) % 7, celulas, presencas };
}

const agendaTexto = (info) => (info.modalidades.length ? `${info.modalidades.join(' e ')} pela agenda` : 'aula pela agenda');

// "11/11: catraca às 07h00 e Funcional pela agenda", para o leitor de tela.
export function rotuloDoDia(dia, info, hojeDia) {
  const data = dataCurta(dia, hojeDia);
  if (!info) return `${data}: sem presença`;
  const hora = hhmm(info.hora);
  const comCatraca = tipoDe(info) !== 'agenda';
  const partes = [];
  if (comCatraca) partes.push(`catraca${hora ? ` às ${hora}` : ''}`);
  if (info.origens.includes('agenda')) partes.push(`${agendaTexto(info)}${hora && !comCatraca ? ` às ${hora}` : ''}`);
  return `${data}: ${partes.join(' e ')}`;
}

// O que a equipe fez com o aluno, por dia de Brasília: Map dia → linhas em
// ordem de hora, { id, alvo, resumo, sub }. Recebe as interações da ficha já
// classificadas (`_kind`, de classifyInteraction) e deixa de fora o que a
// Linha do tempo esconde por padrão (sistema) e a fala do lead pelo Stronizap.
// `alvo` é o id do evento na Linha do tempo (`ev-<alvo>`): a linha do
// Stronizap vive no cartão do dia.
const RESUMO_MAX = 110;
const limpar = (t) => String(t || '')
  .replace(/^📲\s*Mensagem WhatsApp enviada:\s*/i, '')
  .replace(/^📞\s*Ligação:\s*/i, '')
  .replace(/^OBSERVAÇÃO DO CADASTRO:\s*/i, '')
  .replace(/^Obs:\s*/i, '')
  .replace(/^[✅🔄🔔]\s*/u, '')
  .trim();
const cortar = (t) => (t.length > RESUMO_MAX ? `${t.slice(0, RESUMO_MAX).trimEnd()}…` : t);

export function equipePorDia(interacoes, usuarios = []) {
  const out = new Map();
  const linhas = (interacoes || [])
    .filter((i) => i && i._kind !== TIMELINE_SYSTEM_KIND && !(isZapSignalInteraction(i) && (i.signal === 'lead_escreveu' || isMensagemAutomatica(i))))
    .map((i) => ({ i, d: getSafeDateOrNull(i.createdAt) }))
    .filter(({ d }) => d)
    .sort((a, b) => a.d - b.d);
  for (const { i, d } of linhas) {
    const dia = diaEmBrasilia(d);
    const zap = isZapSignalInteraction(i);
    const user = (usuarios || []).find((u) => (i.actorId && u.id === i.actorId) || (i.actorAuthUid && u.authUid === i.actorAuthUid));
    const nome = String(i.consultantName || user?.name || '').trim();
    const papel = user ? roleLabel(user)?.toLowerCase() : null;
    const quem = zap ? '' : nome ? `, por ${nome}${papel ? ` (${papel})` : ''}` : '';
    const hora = horaDeBrasilia(d);
    if (!out.has(dia)) out.set(dia, []);
    out.get(dia).push({
      id: i.id,
      alvo: zap ? `zapdia-${zapSignalDayOf(i)}` : i.id,
      resumo: cortar(zap ? zapSignalLabel(i) : limpar(i.text) || timelineTypeLabel(i)),
      sub: `${timelineTypeLabel(i)}${quem}${hora ? `, às ${hora}` : ''}`,
    });
  }
  return out;
}

const SEMANA_LONGA = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];
const AGENDA_SUB = 'Marcada pela agenda da Next Fit';
const aulaDe = (info) => (info.modalidades.length ? `Aula de ${info.modalidades.join(' e ')}` : 'Aula pela agenda');

// O balão do dia na aba Presenças: { titulo, linhas, alvo } ou null quando o
// dia não tem nada a mostrar. As linhas são a presença (catraca, agenda ou as
// duas), as aulas da agenda do STRONIX (`aulas`, linhas prontas do linhaDaAula,
// na aba Frequência), o "sem vir" do dia listrado e o que a equipe fez. A hora guardada é a
// primeira entrada do dia: com catraca e agenda juntas não se sabe de qual veio,
// então ela vai como "primeira presença". `alvo` é o evento mais novo da equipe.
export function detalheDoDia({ dia, info = null, equipe = [], semVirDesde = null, hojeDia, aulas = [] }) {
  const linhas = [];
  if (info) {
    const hora = info.hora || null;
    const as = hora ? ` às ${hora}` : '';
    const tipo = tipoDe(info);
    if (tipo === 'catraca') linhas.push({ tom: 'catraca', titulo: `Entrou pela catraca${as}`, sub: 'Primeira entrada do dia' });
    else if (tipo === 'agenda') linhas.push({ tom: 'agenda', titulo: `${aulaDe(info)}${as}`, sub: AGENDA_SUB });
    else {
      linhas.push({ tom: 'catraca', titulo: 'Entrou pela catraca', sub: hora ? `Primeira presença do dia às ${hora}` : 'Primeira entrada do dia' });
      linhas.push({ tom: 'agenda', titulo: aulaDe(info), sub: AGENDA_SUB });
    }
  } else if (diaValido(semVirDesde) && dia > semVirDesde && dia <= hojeDia) {
    const n = diasEntre(semVirDesde, dia);
    linhas.push({ tom: 'semvir', titulo: `Sem vir há ${plural(n, 'dia', 'dias')} neste dia`, sub: `A última presença antes dele foi em ${dataCurta(semVirDesde, hojeDia)}.` });
  }
  linhas.push(...aulas);
  for (const e of equipe) linhas.push({ tom: 'equipe', titulo: e.resumo, sub: e.sub });
  if (!linhas.length) return null;
  return { titulo: `${SEMANA_LONGA[diaDaSemana(dia)]}, ${dataCurta(dia, hojeDia)}`, linhas, alvo: equipe.at(-1)?.alvo ?? null };
}

// Os dias da semana em que o aluno costuma vir: presença em pelo menos 40% das
// vezes que aquele dia da semana caiu nos últimos 90 dias (hoje e os 89 antes).
// De segunda a domingo, em 'seg', 'ter'...
const COSTUMA = 0.4;
export function costumaVir(dias, hojeDia) {
  const caiu = Array(7).fill(0);
  const veio = Array(7).fill(0);
  for (let i = 0; i < 90; i += 1) {
    const d = somarDias(hojeDia, -i);
    const w = diaDaSemana(d);
    caiu[w] += 1;
    if (dias.has(d)) veio[w] += 1;
  }
  return [1, 2, 3, 4, 5, 6, 0].filter((w) => veio[w] > 0 && veio[w] / caiu[w] >= COSTUMA).map((w) => SEMANA[w]);
}

// O horário que o aluno costuma vir, pela hora guardada em cada dia (a primeira
// entrada), nos últimos 90 dias (hoje e os 89 antes). Turnos: manhã antes das
// 12h, tarde das 12h às 18h e noite das 18h em diante. O turno entra com pelo
// menos 40% das presenças com hora, a régua do costumaVir. Um turno só diz a
// mediana das horas dele, arredondada a 5 minutos; dois ou mais dizem os turnos.
// null com menos de 4 presenças com hora.
const TURNOS = [
  { ate: 12 * 60, nome: 'manhã', frase: 'De manhã' },
  { ate: 18 * 60, nome: 'tarde', frase: 'À tarde' },
  { ate: 24 * 60, nome: 'noite', frase: 'À noite' },
];
export function horarioQueCostuma(dias, hojeDia) {
  const minutos = [];
  for (const [dia, info] of dias) {
    const n = diasEntre(dia, hojeDia);
    const m = /^(\d{2}):(\d{2})$/.exec(info?.hora || '');
    if (n === null || n < 0 || n >= 90 || !m || Number(m[1]) > 23 || Number(m[2]) > 59) continue;
    minutos.push(Number(m[1]) * 60 + Number(m[2]));
  }
  if (minutos.length < 4) return null;
  const porTurno = TURNOS.map((t, i) => minutos.filter((x) => x < t.ate && (i === 0 || x >= TURNOS[i - 1].ate)).sort((a, b) => a - b));
  const fortes = TURNOS.map((t, i) => ({ ...t, horas: porTurno[i] })).filter((t) => t.horas.length / minutos.length >= COSTUMA);
  if (!fortes.length) return 'Sem um padrão';
  if (fortes.length > 1) {
    const nomes = fortes.map((t) => t.nome);
    return `${nomes.slice(0, -1).join(', ')} e ${nomes.at(-1)}`.replace(/^./, (c) => c.toUpperCase());
  }
  const h = fortes[0].horas;
  const meio = h.length / 2;
  const mediana = h.length % 2 ? h[Math.floor(meio)] : (h[meio - 1] + h[meio]) / 2;
  const r = Math.min(Math.round(mediana / 5) * 5, 24 * 60 - 5);
  return `${fortes[0].frase}, por volta das ${String(Math.floor(r / 60)).padStart(2, '0')}:${String(r % 60).padStart(2, '0')}`;
}

// O cartão do estado da aba Presenças (proposta B de 02/12/2026): falta, risco
// de abandono, em dia ou sem presença. `semVirDesde` é de onde o calendário
// lista os dias sem vir, até hoje (só na falta e no risco).
export function estadoDaAba({ estado, risco, dias, hojeDia, clienteSince = null }) {
  const ult = ultimaPresenca(dias, estado);
  if (estado?.status === STATUS.FALTANDO && diaValido(estado.ultimaPresenca)) {
    const n = diasSemVir(estado, hojeDia);
    return {
      tipo: 'falta', urgente: Boolean(estado.urgente), semVirDesde: ult,
      titulo: n > 0 ? `Sem vir há ${plural(n, 'dia', 'dias')}` : 'Sem vir',
      texto: `A última presença foi em ${dataCurta(estado.ultimaPresenca, hojeDia)}.`,
      numeros: null,
    };
  }
  if (risco && (risco.nivel === 'alto' || risco.nivel === 'medio')) {
    const desde = diaValido(risco.desde) ? ` Em risco desde ${dataCurta(risco.desde, hojeDia)}.` : '';
    return {
      tipo: 'risco', nivel: risco.nivel, semVirDesde: ult,
      titulo: `Risco ${risco.nivel === 'alto' ? 'alto' : 'médio'} de abandono`,
      texto: `${motivoNaTela(risco, clienteSince, hojeDia)}${desde}`.trim(),
      medido: medidoTexto(risco.calculadoEm, hojeDia),
      numeros: risco.tipo === 'queda'
        ? [['Antes', String(risco.antes).replace('.', ',')], ['Agora', String(risco.agora)], ['Queda', `${risco.queda}%`]]
        : null,
    };
  }
  const n = presencasEm30(dias, hojeDia);
  if (n === 0) return { tipo: 'neutro', semVirDesde: null, titulo: 'Sem presença nos últimos 30 dias', texto: '', numeros: null };
  return { tipo: 'ok', semVirDesde: null, titulo: 'Em dia', texto: `Veio ${plural(n, 'vez', 'vezes')} nos últimos 30 dias.`, numeros: null };
}

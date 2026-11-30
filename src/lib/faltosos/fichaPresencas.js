// A faixa "Sem vir" e a aba Presenças da ficha (2C, mockup B de 30/11/2026,
// plano docs/superpowers/plans/2026-11-30-professor-pr2c-ficha.md). Puro: a
// tela e os testes leem daqui. Não importa pacote nem firebase.js.
import { dataCurta, diaEmBrasilia, diaValido, diasEntre, maiorDia, numeroDoDia, somarDias } from './dias.js';
import { STATUS, TAREFA } from './planoImportacao.js';
import { diasSemVir } from './metaProfessor.js';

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

const mesAntes = (mes, n) => {
  const [a, m] = mes.split('-').map(Number);
  const t = a * 12 + (m - 1) - n;
  return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}`;
};

// Os três meses da página `pagina` (0 = o de hoje e os dois anteriores).
export const mesesDaPagina = (hojeDia, pagina) => [0, 1, 2].map((i) => mesAntes(hojeDia.slice(0, 7), pagina * 3 + i));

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

// A linha do dia escolhido no calendário.
export function detalheDoDia(dia, info, hojeDia) {
  const cab = `${dataCurta(dia, hojeDia)}, ${SEMANA[diaDaSemana(dia)]}.`;
  if (!info) return `${cab} Sem presença neste dia.`;
  const hora = hhmm(info.hora);
  const comCatraca = tipoDe(info) !== 'agenda';
  const frases = [];
  if (comCatraca) frases.push(`Passou na catraca${hora ? ` às ${hora}` : ''}.`);
  if (info.origens.includes('agenda')) {
    const qual = info.modalidades.length ? `Aula de ${info.modalidades.join(' e ')} pela agenda` : 'Aula pela agenda';
    frases.push(`${qual}${!comCatraca && hora ? ` às ${hora}` : ''}.`);
  }
  return `${cab} ${frases.join(' ')}`;
}

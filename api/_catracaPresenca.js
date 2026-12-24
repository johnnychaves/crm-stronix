// As passagens da catraca: o pedido, o dia de presença e a volta do aluno
// faltoso. Puro, sem Firestore: o handler lê e grava.
//
// O dia de presença segue o formato da importação semanal
// (stronix_presencas/{leadId}_{AAAA-MM}, dias[dia] = { hora, origens,
// modalidades }), então a ficha e a importação convivem: a hora é a menor e as
// origens se somam. A volta usa as mesmas funções da importação (fecharComoVolta,
// montarVolta), com o mesmo id de linha, então a importação semanal não duplica.
import { diaValido, hojeEmBrasilia, somarDias } from '../src/lib/faltosos/dias.js';
import { STATUS, fecharComoVolta, idDaVolta, textoDaVolta } from '../src/lib/faltosos/planoImportacao.js';
import { montarVolta } from '../src/lib/faltosos/lotesImportacao.js';
import { invalidData } from './_zapLead.js';
import { CATRACA_MENSAGENS as MSG, MAXIMOS } from './_catracaMensagens.js';

export const DIAS_PARA_TRAS = 400;
const HORA_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

// O pedido catraca-presencas. Devolve { value: [{ idCliente, dia, hora }],
// ignoradas: [{ indice, motivo }] } ou { refusal }. Só a lista fora do formato
// (não é lista, vazia ou com mais de 500) recusa o pedido. O item ruim é pulado
// e devolvido em `ignoradas`, com o campo que falhou, para um log estranho não
// travar o lote inteiro no programa. O dia vale de 400 dias atrás até hoje, em
// Brasília: dá para recuperar o histórico dos logs, mas passagem do futuro é
// dado errado.
export function lerPassagens(body, hoje = hojeEmBrasilia()) {
  const lista = body?.passagens;
  if (!Array.isArray(lista) || lista.length === 0 || lista.length > MAXIMOS.passagens) {
    return { refusal: invalidData('passagens', MSG.passagens) };
  }
  const limite = somarDias(hoje, -DIAS_PARA_TRAS);
  const value = [];
  const ignoradas = [];
  lista.forEach((p, indice) => {
    let motivo = null;
    if (!Number.isInteger(p?.idCliente) || p.idCliente < 1 || p.idCliente > 2147483647) motivo = 'idCliente';
    else if (!diaValido(p.dia) || p.dia > hoje || p.dia < limite) motivo = 'dia';
    else if (typeof p.hora !== 'string' || !HORA_RE.test(p.hora)) motivo = 'hora';
    if (motivo) ignoradas.push({ indice, motivo });
    else value.push({ idCliente: p.idCliente, dia: p.dia, hora: p.hora });
  });
  return { value, ignoradas };
}

const menorHora = (a, b) => (a && b ? (a < b ? a : b) : a || b || null);
const ordenar = (lista) => [...lista].sort((x, y) => String(x).localeCompare(String(y), 'pt-BR'));

// Todas as passagens do dia, em ordem e sem repetir. A `hora` continua sendo só
// a primeira, e sem as outras quem treina de manhã e volta à noite para a aula
// não aparecia como tendo chegado (Johnny, 22/12/2026). O dia de antes entra com
// a hora que tem. O teto segura o documento se o log vier estranho.
const HORAS_POR_DIA = 30;
const juntarHoras = (antes, hora) => [...new Set([
  ...(Array.isArray(antes?.horas) ? antes.horas : [antes?.hora]), hora,
].filter(Boolean))].sort().slice(-HORAS_POR_DIA);

// Soma a passagem ao documento do mês. `atual` é o documento lido (ou null).
// `mudou` diz se o dia gravado é diferente do que já existia.
export function mesclarDia(atual, { leadId, dia, hora }) {
  const dias = { ...(atual?.dias || {}) };
  const antes = dias[dia] || null;
  const novo = {
    hora: menorHora(antes?.hora ?? null, hora),
    horas: juntarHoras(antes, hora),
    origens: ordenar(new Set([...(Array.isArray(antes?.origens) ? antes.origens : []), 'catraca'])),
    modalidades: Array.isArray(antes?.modalidades) ? antes.modalidades : [],
  };
  // O dia de antes das `horas` não é regravado só por a mesma passagem chegar de novo.
  const horasAntes = Array.isArray(antes?.horas) ? antes.horas : [antes?.hora].filter(Boolean);
  const igual = Boolean(antes) && antes.hora === novo.hora && JSON.stringify(horasAntes) === JSON.stringify(novo.horas)
    && JSON.stringify(antes.origens) === JSON.stringify(novo.origens);
  dias[dia] = novo;
  return { doc: { leadId, mes: dia.slice(0, 7), dias }, mudou: !igual };
}

// O resumo da presença gravado no lead, que a Meta diária lê sem consultar
// stronix_presencas (spec 2026-12-01-meta-ultima-presenca). `dias` guarda os
// dias dentro de 49 dias contados para trás do último (o próprio dia e os 48
// anteriores): as 6 semanas do risco de abandono (src/lib/faltosos/risco.js)
// cabem, e o campo não cresce.
export const JANELA_DO_RESUMO = 49;
const horaOk = (h) => (typeof h === 'string' && HORA_RE.test(h) ? h : null);

function lerResumo(r) {
  if (!r || !diaValido(r.ultimoDia) || !Array.isArray(r.dias)) return null;
  return { ultimoDia: r.ultimoDia, ultimaHora: horaOk(r.ultimaHora), dias: r.dias.filter(diaValido) };
}

// Junta as passagens ({ dia, hora }) ao resumo atual. Devolve { resumo, mudou }.
export function mesclarResumo(atual, passagens) {
  const antes = lerResumo(atual);
  const dias = new Set(antes?.dias || []);
  let ultimoDia = antes?.ultimoDia || null;
  let ultimaHora = antes?.ultimaHora || null;
  for (const p of passagens || []) {
    if (!diaValido(p?.dia)) continue;
    dias.add(p.dia);
    if (!ultimoDia || p.dia > ultimoDia) { ultimoDia = p.dia; ultimaHora = horaOk(p.hora); }
    else if (p.dia === ultimoDia) ultimaHora = menorHora(ultimaHora, horaOk(p.hora));
  }
  if (!ultimoDia) return { resumo: null, mudou: false };
  const corte = somarDias(ultimoDia, -(JANELA_DO_RESUMO - 1));
  const resumo = { ultimoDia, ultimaHora, dias: [...dias].filter((d) => d >= corte && d <= ultimoDia).sort() };
  const mudou = !antes || antes.ultimoDia !== resumo.ultimoDia || antes.ultimaHora !== resumo.ultimaHora
    || JSON.stringify([...antes.dias].sort()) !== JSON.stringify(resumo.dias);
  return { resumo: mudou ? resumo : atual, mudou };
}

// O resumo a partir dos documentos de stronix_presencas de um lead (o script de
// preenchimento). Usa todos os dias, de qualquer origem.
export function resumoDosDocs(docs) {
  const passagens = [];
  for (const d of docs || []) {
    for (const [dia, v] of Object.entries(d?.dias || {})) if (diaValido(dia)) passagens.push({ dia, hora: v?.hora });
  }
  return mesclarResumo(null, passagens).resumo;
}

// Se o aluno estava faltando e passou num dia depois da última presença, o
// período fecha como volta nesse dia. `dias` são os dias de passagem recebidos
// para este aluno. Devolve null quando não há o que fechar.
export function planejarVolta({ estado, dias, hoje }) {
  if (estado?.status !== STATUS.FALTANDO || !diaValido(estado.ultimaPresenca) || !diaValido(estado.inicioFalta)) return null;
  const novos = dias.filter((d) => diaValido(d) && d > estado.ultimaPresenca && d <= hoje).sort();
  if (novos.length === 0) return null;
  const voltouEm = novos[0];
  const fechado = fecharComoVolta(estado, { voltouEm, voltouEntre: null }, novos[novos.length - 1], null);
  return { estado: { ...fechado, atualizadoPor: 'catraca' }, voltouEm, inicioFalta: estado.inicioFalta };
}

// A linha "Voltou a treinar" da ficha. Mesmo id e mesmo desenho da importação,
// sem autor, com a marca de que veio da catraca.
export function linhaDaVolta({ lead, inicioFalta, voltouEm, carimbo }) {
  const op = montarVolta({
    volta: {
      id: idDaVolta(lead.id, inicioFalta), leadId: lead.id, lead, text: textoDaVolta({ voltouEm }), voltouEm, voltouEntre: null, inicioFalta,
    },
    importacaoId: null,
    quem: null,
    carimbo,
  });
  return { id: op.id, dados: { ...op.dados, via: 'catraca' } };
}

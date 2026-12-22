// src/lib/agenda/presenca.js
// Quem fez a aula. A catraca diz que o aluno entrou na academia, e o professor
// diz que ele estava na sala: são dois fatos separados (Johnny, 22/12/2026: "o
// aluno vai entrar na academia, só que ele vai fazer musculação ao invés da
// aula"). A passagem só deixa a lista pronta. Nada vira falta nem presença sem
// alguém confirmar a aula.
// Só importa conta pura: a api/ também lê este arquivo.
import { hojeEmBrasilia, somarDias } from '../faltosos/dias.js';
import { erroDaAgenda, iso } from './reservas.js';
import { instanteDaAula } from './semana.js';

const lista = (v) => (Array.isArray(v) ? v : []);
const HORA_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const MIN_MS = 60_000;

// A passagem que conta como "chegou para a aula": de uma hora antes do início
// até o fim dela.
export const CHEGADA_ANTES_MIN = 60;
const DURACAO_PADRAO_MIN = 60;
// Quantos dias depois a equipe ainda confirma ou corrige pela Agenda.
export const CONFERIR_DIAS = 7;
// As aulas de antes ninguém confirmou, porque não havia como: não viram pendência.
export const CONFERIR_DESDE = '2026-12-23';

const minutos = (hora) => Number(hora.slice(0, 2)) * 60 + Number(hora.slice(3));

// A hora da catraca que vale para a aula, ou null. `doDia` é o dias[dia] do
// stronix_presencas: `horas` tem todas as passagens, e o dia antigo só a `hora`
// da primeira. Entre várias vale a última até o início (quem treinou às 17h05 e
// voltou às 17h55 chegou para a aula das 18h às 17h55); sem nenhuma até o
// início, a primeira depois.
export function chegadaNaAula(doDia, { inicio, duracaoMin } = {}) {
  if (!HORA_RE.test(inicio ?? '')) return null;
  const comeco = minutos(inicio);
  const fim = comeco + (Number(duracaoMin) > 0 ? Number(duracaoMin) : DURACAO_PADRAO_MIN);
  const horas = [...new Set([...lista(doDia?.horas), doDia?.hora])]
    .filter((h) => typeof h === 'string' && HORA_RE.test(h))
    .filter((h) => minutos(h) >= comeco - CHEGADA_ANTES_MIN && minutos(h) <= fim)
    .sort();
  return horas.filter((h) => minutos(h) <= comeco).at(-1) ?? horas[0] ?? null;
}

const naAula = (r) => Boolean(r?.leadId) && r.status !== 'cancelada';
export const alunosDaAula = (aula) => lista(aula?.reservas).filter(naAula);

const fimDaAula = (aula) => {
  const inicio = instanteDaAula(aula?.dia, aula?.inicio);
  return inicio ? inicio.getTime() + (Number(aula.duracaoMin) > 0 ? Number(aula.duracaoMin) : DURACAO_PADRAO_MIN) * MIN_MS : null;
};

// 'confirmada', 'conferir' (acabou, tem aluno e ninguém confirmou) ou null.
export function conferenciaDaAula(aula, agora = new Date()) {
  if (!aula || (aula.status ?? 'aberta') !== 'aberta') return null;
  // Quem entrou depois da confirmação ainda está sem resposta.
  if (aula.concluidaEm && !alunosDaAula(aula).some((r) => r.status === 'marcada')) return 'confirmada';
  const hoje = hojeEmBrasilia(agora);
  if (aula.dia < CONFERIR_DESDE || aula.dia < somarDias(hoje, -CONFERIR_DIAS)) return null;
  const fim = fimDaAula(aula);
  return fim !== null && fim <= agora.getTime() && alunosDaAula(aula).length > 0 ? 'conferir' : null;
}

// O que impede de confirmar a aula agora, ou null. `corrigeDepois` é de quem
// marca aluno na Agenda (o gestor e a recepção): o professor corrige a aula já
// confirmada só no próprio dia.
export function impedeConfirmar(aula, { agora = new Date(), corrigeDepois = false } = {}) {
  if (!aula || (aula.status ?? 'aberta') !== 'aberta') return 'AULA_FECHADA';
  const inicio = instanteDaAula(aula.dia, aula.inicio);
  if (!inicio || inicio.getTime() > agora.getTime()) return 'AULA_NAO_COMECOU';
  const hoje = hojeEmBrasilia(agora);
  if (aula.dia < somarDias(hoje, -CONFERIR_DIAS)) return 'AULA_ANTIGA';
  if (aula.concluidaEm && aula.dia < hoje && !corrigeDepois) return 'JA_CONFIRMADA';
  return null;
}

const SEM_PRESENCA = new Set(['chegou', 'veioNaAcademia']);
const semPresenca = (r) => Object.fromEntries(Object.entries(r).filter(([k]) => !SEM_PRESENCA.has(k)));

// A aula confirmada: { reservas, extra, resultado }, no formato do gravarNaAula.
// Todo aluno da aula precisa estar em `presentes` ou em `faltas`: quem entrou
// ou saiu da lista depois que a tela abriu para a gravação (LISTA_MUDOU), para
// ninguém levar falta sem o professor ter visto o nome. `chegadas` é leadId → a
// hora da catraca. A aula continua 'aberta': quem diz que foi confirmada é o
// concluidaEm. O aluno que veio à academia e não fez a aula fica com `faltou` e
// `veioNaAcademia`: usou a aula, mas não é um aluno sumido.
export function confirmarNoLido(lido, { presentes, faltas, chegadas = {}, quem, agora }) {
  const veio = new Set(presentes);
  const faltou = new Set(faltas);
  const alunos = lido.reservas.filter(naAula);
  const ids = new Set(alunos.map((r) => r.leadId));
  if (alunos.length === 0) throw erroDaAgenda('AULA_VAZIA');
  const fechada = [...veio, ...faltou].every((id) => ids.has(id)) && [...ids].every((id) => veio.has(id) !== faltou.has(id));
  if (!fechada) throw erroDaAgenda('LISTA_MUDOU');
  const reservas = lido.reservas.map((r) => {
    if (!naAula(r)) return r;
    const chegou = chegadas[r.leadId] ?? r.chegou ?? null;
    const presente = veio.has(r.leadId);
    return {
      ...semPresenca(r), status: presente ? 'presente' : 'faltou',
      ...(chegou ? { chegou } : {}), ...(chegou && !presente ? { veioNaAcademia: true } : {}),
    };
  });
  return {
    reservas,
    extra: { concluidaEm: iso(agora), concluidaPor: quem },
    resultado: { presentes: veio.size, faltas: faltou.size },
  };
}

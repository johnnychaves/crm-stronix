// As regras do que a equipe faz na agenda pelo STRONIX Coach, sem banco: quem
// mexe em qual aula, a conta do reagendar e as linhas da ficha. Decisões do
// Johnny (27/12/2026): o professor marca, reagenda e cancela aluno nas turmas
// dele; a coordenação e o gestor, em qualquer uma; acima do limite só os dois.
import { AGENDA_FIXO_TYPE, getInteractionSecurityFields } from '../src/lib/leads.js';
import { AULA_STATUS, isAulaRecord, professoresDoRegistro } from '../src/lib/aulas.js';
import { getSafeDateOrNull } from '../src/lib/dates.js';
import { diaDaSemanaDoDia, horaDeBrasilia } from './_horarioDeBrasilia.js';
import { ddmm, diasEntre, hojeEmBrasilia, numeroDoDia } from '../src/lib/faltosos/dias.js';
import { valendo } from '../src/lib/agenda/reservas.js';
import { segundaDe } from '../src/lib/agenda/semana.js';

export const MOTIVO_MAX = 200;
export const COMO_MAX = 500;
// Até quantos dias depois o professor ainda conta como foi a experimental.
export const RECADO_DIAS = 7;

const lista = (v) => (Array.isArray(v) ? v : []);
export const mexeEmTudo = (pessoa) => pessoa?.papel === 'dono' || pessoa?.papel === 'coordenacao';

// O professor só mexe na turma dele; sem professor ligado ao login, em nenhuma.
export const mexeNaAula = (pessoa, aula) => mexeEmTudo(pessoa)
  || (pessoa?.papel === 'professor' && Boolean(pessoa.professorId) && pessoa.professorId === aula?.professorId);

// O que sai gravado na reserva antiga. Dentro da semana e no prazo é a mesma aula
// que muda de lugar: não conta duas vezes nem dá crédito. Em outra semana, ou fora
// do prazo, vale como cancelar uma e marcar a outra.
export const marcaDaSaida = ({ antiga, nova, noPrazo }) => (noPrazo && segundaDe(antiga.dia) === segundaDe(nova.dia)
  ? { canceladaNoPrazo: null, canceladaComo: 'reagendada' }
  : {});

// A aula como fica depois da saída do aluno, para conferir a nova com ela já feita.
const comSaida = (aula, leadId, saida) => ({
  ...aula,
  reservas: lista(aula.reservas).map((r) => (valendo(r, leadId) ? { ...r, status: 'cancelada', ...saida } : r)),
});

// As aulas da semana e as gravadas do aluno com a saída aplicada: { aulas, docs }.
// A aula fixa nunca tocada não tem documento, e entra em `docs` pela montada.
export function semanaDepoisDaSaida({ antiga, aulas, docs, leadId, noPrazo, marca }) {
  const saida = { canceladaNoPrazo: noPrazo, ...marca };
  const depois = comSaida(antiga, leadId, saida);
  const gravada = lista(docs).find((d) => (d.id ?? d.chave) === antiga.chave);
  return {
    aulas: lista(aulas).map((a) => (a.chave === antiga.chave ? depois : a)),
    docs: [
      ...lista(docs).filter((d) => d !== gravada),
      { ...(gravada ?? antiga), id: antiga.chave, reservas: depois.reservas },
    ],
  };
}

const nomeDoDia = (dia) => ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'][diaDaSemanaDoDia(numeroDoDia(dia))] ?? '';
const quandoTexto = (a) => `${nomeDoDia(a.dia)}, ${ddmm(a.dia)} às ${a.inicio}`;
export const aulaTexto = (a, modalidade) => `${quandoTexto(a)}${modalidade ? `, ${modalidade}` : ''}`;

export const LINHAS = Object.freeze({
  marcou: ({ aula, modalidade, motivo }) => (motivo
    ? `Aula com exceção: ${aulaTexto(aula, modalidade)}. Motivo: ${motivo}.`
    : `Aula marcada: ${aulaTexto(aula, modalidade)}.`),
  cancelou: ({ aula, modalidade, noPrazo }) => `Aula cancelada: ${aulaTexto(aula, modalidade)}.${noPrazo ? '' : ' Fora do prazo, conta como feita.'}`,
  reagendou: ({ aula, nova, modalidade, noPrazo }) => `Aula reagendada: de ${quandoTexto(aula)} para ${aulaTexto(nova, modalidade)}.${noPrazo ? '' : ' Fora do prazo, a primeira conta como feita.'}`,
});

// A linha da ficha: o tipo da Agenda é inerte (não é contato nem mexe no lead).
export const linhaDaFicha = ({ lead, quem, text, aula = null, via = 'coach' }) => ({
  leadId: lead.id, leadName: lead.name ?? null, type: AGENDA_FIXO_TYPE, text, via,
  gradeId: aula?.gradeId ?? null, horarioId: aula?.horarioId ?? null,
  consultantName: quem.name ?? null, ...getInteractionSecurityFields(lead, quem),
  actorId: quem.id ?? null, actorAuthUid: quem.authUid ?? null,
});

const texto = (v, max) => (typeof v === 'string' ? v.trim().replace(/\s+/g, ' ').slice(0, max) : '');
export const lerMotivo = (v) => texto(v, MOTIVO_MAX).replace(/\.+$/, '');

// { id, veio, como } ou null.
export function lerRecado(body) {
  const id = body?.id;
  if (typeof id !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(id) || typeof body.veio !== 'boolean') return null;
  return { id, veio: body.veio, como: texto(body.como, COMO_MAX) };
}

// { patch, linha } ou { erro: 'sumiu' | 'deOutro' | 'naoComecou' | 'antiga' }.
export function recadoDaExperimental({ registro, lead, pessoa, quem, via, pedido, agora }) {
  const inicio = getSafeDateOrNull(registro?.scheduledFor);
  if (!registro || !lead || !inicio || !isAulaRecord(registro) || registro.status === AULA_STATUS.CANCELLED) return { erro: 'sumiu' };
  const dele = pessoa.papel === 'professor' && Boolean(pessoa.professorId) && professoresDoRegistro(registro).includes(pessoa.professorId);
  if (!mexeEmTudo(pessoa) && !dele) return { erro: 'deOutro' };
  if (inicio.getTime() > agora.getTime()) return { erro: 'naoComecou' };
  const dia = hojeEmBrasilia(inicio);
  if (diasEntre(dia, hojeEmBrasilia(agora)) > RECADO_DIAS) return { erro: 'antiga' };
  const { veio, como } = pedido;
  return {
    patch: { professorDiz: { veio, como: como || null, porNome: quem.name ?? null, porUid: quem.authUid ?? null, em: agora.toISOString() } },
    linha: linhaDaFicha({
      lead, quem, via,
      text: `Recado da aula experimental de ${ddmm(dia)} às ${horaDeBrasilia(inicio)}: ${veio ? 'veio' : 'não veio'}.${como ? ` ${como}` : ''}`,
    }),
  };
}

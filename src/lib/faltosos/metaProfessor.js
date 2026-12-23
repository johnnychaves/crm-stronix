// Regra da Meta diária do professor (adendo de 27/11/2026 da spec
// 2026-10-16-professor-pr2-em-tres-partes-design.md). Pura: a tela, o sino e os
// testes leem daqui. Não importa pacote nem firebase.js.
import { diasEntre, ddmm, numeroDoDia, somarDias } from './dias.js';
import { STATUS, TAREFA } from './planoImportacao.js';

export const CANAIS = Object.freeze([
  { id: 'whatsapp', label: 'WhatsApp' },
  { id: 'ligacao', label: 'Ligação' },
  { id: 'pessoalmente', label: 'Pessoalmente' },
]);

export const RESULTADOS = Object.freeze([
  { id: 'vai_voltar', label: 'Vai voltar', desc: 'Combinou de voltar a treinar.', tone: 'ok' },
  { id: 'respondeu', label: 'Respondeu', desc: 'Conversou, mas sem data para voltar.', tone: 'later' },
  { id: 'nao_respondeu', label: 'Não respondeu', desc: 'Mandou mensagem ou ligou e ficou sem resposta.', tone: 'later' },
  { id: 'quer_cancelar', label: 'Quer cancelar', desc: 'O gestor recebe o aviso no sino.', tone: 'no' },
]);

// Os resultados do contato registrado no STRONIX Coach (22/12/2026, decisões do
// Johnny). O faltoso é para trazer de volta; o em risco, para entender o que
// mudou. `volta`: em quantos dias o aluno volta para a lista se continuar
// faltando ou em risco (planoDiario.js); `pedeDia`: volta no dia seguinte ao
// combinado; `causa` e `motivo`: a lista obrigatória de cada um.
export const RESULTADOS_DO_COACH = Object.freeze({
  falta: Object.freeze([
    { id: 'marcou_volta', label: 'Marcou a volta', pedeDia: true },
    { id: 'marcou_avaliacao', label: 'Marcou avaliação', pedeDia: true },
    { id: 'quer_treino_novo', label: 'Quer treino novo', volta: 7 },
    { id: 'respondeu', label: 'Respondeu', volta: 7 },
    { id: 'nao_respondeu', label: 'Não respondeu', volta: 3 },
    { id: 'quer_cancelar', label: 'Quer cancelar', pedeMotivo: true },
  ]),
  risco: Object.freeze([
    { id: 'ajustar_treino', label: 'Ajustar o treino', volta: 14, pedeCausa: true },
    { id: 'manter_treino', label: 'Manter o treino', volta: 14, pedeCausa: true },
    { id: 'nao_respondeu', label: 'Não respondeu', volta: 3 },
    { id: 'quer_cancelar', label: 'Quer cancelar', pedeMotivo: true },
  ]),
});
export const CAUSAS_DO_RISCO = Object.freeze({
  rotina: 'Rotina corrida', treino_puxado: 'Treino longo ou puxado', enjoou: 'Enjoou do treino', dor: 'Dor ou lesão', viagem: 'Viagem ou fase', outro: 'Outro',
});
export const MOTIVOS_DE_CANCELAR = Object.freeze({
  financeiro: 'Financeiro', tempo: 'Falta de tempo', longe: 'Ficou longe', insatisfacao: 'Insatisfação', saude: 'Saúde ou lesão', outra_academia: 'Outra academia', outro: 'Outro',
});

const TODOS_OS_RESULTADOS = [...RESULTADOS, ...RESULTADOS_DO_COACH.falta, ...RESULTADOS_DO_COACH.risco];
export const resultadoTexto = (id) => TODOS_OS_RESULTADOS.find((r) => r.id === id)?.label || '';
export const canalTexto = (id) => CANAIS.find((c) => c.id === id)?.label || '';

const ms = (v) => (v && typeof v.toMillis === 'function' ? v.toMillis() : v instanceof Date ? v.getTime() : null);

export const diasSemVir = (doc, hojeDia) => (doc?.ultimaPresenca ? diasEntre(doc.ultimaPresenca, hojeDia) : null);

// Pendente: o aluno está faltando e a tarefa é deste período e está aberta. É a
// mesma conta do planoImportacao (a tarefa de um período anterior não vale).
export const ehPendente = (d) => d?.status === STATUS.FALTANDO
  && d?.tarefa?.status === TAREFA.PENDENTE
  && d.tarefa.inicioFalta === d.inicioFalta;

// Pendente de risco de abandono: o estado `risco` (conta diária pela catraca,
// planoDiario.js) com a tarefa de risco aberta. Fica separado do pendente de
// falta: o mesmo documento nunca é os dois.
export const ehPendenteDeRisco = (d) => d?.status === STATUS.RISCO
  && d?.tarefa?.tipo === 'risco'
  && d.tarefa.status === TAREFA.PENDENTE;

// A tarefa de risco mais antiga primeiro, depois o nome.
export function pendentesDeRisco(docs, nomeDe = () => '') {
  return (docs || []).filter(ehPendenteDeRisco).sort((a, b) => (
    String(a.tarefa.criadaEm || '').localeCompare(String(b.tarefa.criadaEm || ''))
    || String(nomeDe(a.id) || '').localeCompare(String(nomeDe(b.id) || ''), 'pt-BR')
  ));
}

export function pendentesDe(docs, hojeDia, nomeDe = () => '') {
  return (docs || []).filter(ehPendente).sort((a, b) => (
    (Number(Boolean(b.urgente)) - Number(Boolean(a.urgente)))
    || ((diasSemVir(b, hojeDia) ?? 0) - (diasSemVir(a, hojeDia) ?? 0))
    || String(nomeDe(a.id) || '').localeCompare(String(nomeDe(b.id) || ''), 'pt-BR')
  ));
}

// Feitos desde a última importação, o mais recente primeiro. "Voltou" pela
// importação não tem feitaEm e não conta: ninguém fez o contato. Conta também a
// tarefa feita que já deu lugar a outra (ultimaFeita, planoImportacao.js); cada
// item é o estado com a tarefa feita no lugar da atual, e `chaveFeito` é único.
export function feitosDaSemana(docs, desde) {
  const inicio = ms(desde);
  if (inicio == null) return [];
  const feita = (t) => [TAREFA.FEITA, TAREFA.VOLTOU].includes(t?.status) && (ms(t.feitaEm) ?? -1) >= inicio;
  return (docs || [])
    .flatMap((d) => [d?.tarefa, d?.ultimaFeita].filter(feita).map((t) => ({ ...d, tarefa: t, chaveFeito: `${d.id}:${t.criadaEm}:${t.tipo || 'falta'}` })))
    .sort((a, b) => ms(b.tarefa.feitaEm) - ms(a.tarefa.feitaEm));
}

// O último contato registrado neste período da tarefa: a tarefa atual, se já
// tem contato, ou a feita que deu lugar a ela no mesmo período (o marco 7 de
// quem agora está no 14). null sem contato.
export function ultimoContatoDe(d) {
  const tipo = d?.tarefa?.tipo ?? null;
  return [d?.tarefa, d?.ultimaFeita]
    .find((t) => t?.canal && (t.tipo ?? null) === tipo && t.inicioFalta === d.tarefa.inicioFalta) || null;
}

// De quando contam os feitos: no modo catraca (a configuração tem o
// ultimaContaCatraca), a segunda-feira da semana de hoje, à meia-noite de
// Brasília; fora dele, a última importação.
export function inicioDosFeitos({ ultimaImportacao = null, ultimaContaCatraca = null } = {}, hojeDia) {
  if (!ultimaContaCatraca) return ultimaImportacao?.importadoEm ?? null;
  const n = numeroDoDia(hojeDia);
  if (!Number.isFinite(n)) return null;
  const segunda = somarDias(hojeDia, -((new Date(n * 86400000).getUTCDay() + 6) % 7));
  // Brasília sem horário de verão desde 2019: meia-noite é 03:00 UTC.
  return new Date(`${segunda}T00:00:00-03:00`);
}

export function gruposDaSemana(pendentes, marcos) {
  const lista = pendentes || [];
  return [
    { id: 'urgentes', nome: 'Urgentes', total: lista.filter((d) => d.urgente).length },
    ...[...(marcos || [])].sort((a, b) => b - a).map((m) => ({
      id: String(m), nome: `${m} dias sem vir`, total: lista.filter((d) => !d.urgente && d.tarefa?.marco === m).length,
    })),
  ];
}

export const motivoDe = (d) => (d?.urgente
  ? `Urgente: o contrato termina em ${ddmm(d.contratoTerminaEm)}`
  : `Marco dos ${d?.tarefa?.marco} dias sem vir`);

// O motivo da tarefa de risco, pelo lead.risco (o estado não guarda o nível).
export const motivoDeRisco = (risco) => (risco?.nivel === 'alto' ? 'Risco alto de abandono'
  : risco?.nivel === 'medio' ? 'Risco médio de abandono' : 'Risco de abandono');

// A frase do Agora na tarefa de risco: na queda, os dois números ("caiu de 6
// para 2 vezes"); no aluno novo, o motivo que a conta escreveu.
export function fraseDeRisco(risco) {
  if (risco?.tipo === 'queda' && Number.isFinite(risco.antes) && Number.isFinite(risco.agora)) {
    const n = (v) => String(v).replace('.', ',');
    return { queda: { antes: n(risco.antes), agora: n(risco.agora) } };
  }
  return { texto: risco?.motivo || 'Em risco de abandono.' };
}

export const fraseDe = (d, hojeDia) => ({
  dias: diasSemVir(d, hojeDia),
  desde: ddmm(d?.ultimaPresenca),
  termina: d?.urgente ? ddmm(d.contratoTerminaEm) || null : null,
});

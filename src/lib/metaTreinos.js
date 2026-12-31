// A parte da Meta diária que vem do STRONIX Coach: treinos, mensagens dos
// alunos e avaliações físicas. Puro. O Coach decide o que é tarefa
// (web/src/features/meta/paraGestao.ts); aqui só se arruma para a tela.
import { ddmm, ddmmaaaa, diaEmBrasilia, diasEntre } from './faltosos/dias.js';

export const GRUPOS_DO_PROFESSOR = ['faltosos', 'mensagens', 'vencidos', 'vencer', 'risco'];
export const GRUPOS_DO_COACH = ['mensagens', 'vencidos', 'vencer'];

const TOM = { bad: 'grave', warn: 'atencao', ok: 'tranquilo' };
export const assuntoDoTom = (tom) => TOM[tom] ?? 'neutro';

export function gruposDosTreinos(tarefas, saiu = []) {
  const grupos = { mensagens: [], vencidos: [], vencer: [], avaliacoes: [] };
  for (const t of tarefas ?? []) if (grupos[t.grupo] && !saiu.includes(t.id)) grupos[t.grupo].push(t);
  return grupos;
}

const BRASILIA = 'America/Sao_Paulo';
// "hoje às 07:42", "ontem às 19:10" ou "28/12 às 08:00".
export function quandoTexto(iso, hojeDia) {
  if (!iso || Number.isNaN(Date.parse(iso))) return '';
  const dia = diaEmBrasilia(new Date(iso));
  const hora = new Intl.DateTimeFormat('pt-BR', { timeZone: BRASILIA, hour: '2-digit', minute: '2-digit' }).format(new Date(iso));
  const faz = diasEntre(dia, hojeDia);
  return `${faz === 0 ? 'hoje' : faz === 1 ? 'ontem' : ddmm(dia)} às ${hora}`;
}

const ORIGEM = { checkin: 'Check-in da semana', observacao: 'Observação no exercício', nota: 'Nota do treino' };
export const origemDaMensagem = (m) => ORIGEM[m?.tipo] ?? 'App do aluno';

// O texto do Coach marca partes em negrito com **; a tela mostra liso.
export const textoLiso = (t) => String(t ?? '').replace(/\*\*/g, '').trim();

// **negrito** do Coach vira o <b> do Frase.
export const partesDe = (texto) => String(texto ?? '').split('**').map((t, i) => (i % 2 ? { b: t } : t)).filter((p) => p.b ?? p);

// O que o Coach precisa para achar a mensagem e saber que ela não mudou. Sem
// `resposta`, é o "Já vi".
export function corpoDaMensagem(m, resposta) {
  const texto = resposta?.trim();
  return {
    id: m.id,
    ...(m.tipo === 'observacao' && { exercicio: m.exercicio }),
    ...(m.tipo !== 'checkin' && { visto: m.visto }),
    ...(texto && { resposta: texto }),
  };
}

export function fatosDoTreino(tarefa, hojeDia) {
  const fatos = [];
  if (tarefa.fato) fatos.push(['Treinos', textoLiso(tarefa.fato)]);
  if (tarefa.vence) fatos.push([tarefa.vence < hojeDia ? 'Venceu em' : 'Vence em', ddmmaaaa(tarefa.vence)]);
  return fatos;
}

// ---- Mensagem pronta -----------------------------------------------------

export const primeiroNome = (nome) => String(nome ?? '').trim().split(/\s+/)[0] || '';

// Espelho do `preencher` do Coach (roteiros.ts): o dado que falta some com o
// espaço dele, e nunca sobra chave na mensagem.
export function preencher(texto, dados) {
  const semCasa = dados.academia?.trim() ? texto : texto.replace(/, da \{academia\}/gi, '');
  const base = dados.eu?.trim() ? semCasa : semCasa.replace(/aqui é \{eu\}(, da \{academia\})?\.?/gi, '');
  return base.replace(/\{([a-z]+)\}/g, (_, k) => dados[k]?.trim() ?? '').replace(/ {2,}/g, ' ').replace(/ ([,.!?])/g, '$1').trim();
}

// Espelho do `fimDoTreino` do Coach: o {fim} dos roteiros.
export function fraseDoFim(vence, hojeDia) {
  return vence ? `Seu treino ${vence < hojeDia ? 'terminou' : 'termina'} em ${ddmm(vence)}.` : '';
}

// O roteiro da falta, pelo marco em que o aluno está, igual ao Coach.
export function roteiroDaFalta(estado, lead) {
  const t = estado?.tarefa;
  if (!t) return null;
  if (t.tipo === 'risco') return lead?.risco?.tipo === 'novo' ? 'novo' : 'risco';
  if (estado.urgente || t.urgente) return 'urgente';
  return t.marco >= 30 ? 'falta30' : t.marco >= 14 ? 'falta14' : 'falta7';
}

// { objetivo, mensagens, respostas } já com os nomes, ou null sem roteiro.
export function mensagemPronta(roteiros, id, dados) {
  const r = id ? roteiros?.roteiros?.[id] : null;
  if (!r?.mensagens?.length) return null;
  return { objetivo: r.objetivo, mensagens: r.mensagens.map((m) => preencher(m, dados)), respostas: r.respostas ?? [] };
}

// ---- Avaliação física ----------------------------------------------------

export const RESULTADOS_DA_AVALIACAO = Object.freeze([
  { id: 'combinou', nome: 'Combinou o dia', nota: 'Se não avaliar no dia, volta para a lista.', pedeDia: true },
  { id: 'nao_respondeu', nome: 'Não respondeu', nota: 'Volta para a lista em 7 dias.' },
  { id: 'nao_quer', nome: 'Não quer agora', nota: 'Volta para a lista em 30 dias.' },
]);
export const DIAS_PARA_AVALIAR = 60;

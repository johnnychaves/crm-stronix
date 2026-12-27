// A lista única de motivos da STRONIX Gestão (Johnny, 27/12/2026): por que o
// aluno faltou, quer sair, não renovou ou cancelou, e por que o lead não
// fechou. Cada pergunta mostra só os motivos que cabem nela, e nenhum vem
// marcado. O Stronilead continua com as listas dele.
//
// Puro e sem import, porque a `api/` também lê. O id nunca muda depois de
// gravado. O que foi gravado antes não é regravado: quem lê passa pelo
// `motivoTexto`, que junta o nome antigo ao novo.

export const MOTIVOS = Object.freeze({
  preco: 'Preço',
  tempo: 'Falta de tempo',
  horario: 'Horário',
  longe: 'Ficou longe',
  vontade: 'Perdeu a vontade',
  treino: 'Não gostou do treino',
  academia: 'Não gostou da academia',
  saude: 'Saúde ou lesão',
  viagem: 'Viagem',
  outra: 'Outra academia',
  sumiu: 'Parou de responder',
  nao_disse: 'Não disse',
  outro: 'Outro',
});

const SAIDA = ['preco', 'tempo', 'horario', 'longe', 'vontade', 'treino', 'academia', 'saude', 'outra', 'nao_disse', 'outro'];

/** As perguntas e os motivos de cada uma, na ordem da tela. */
export const MOMENTOS = Object.freeze({
  falta: Object.freeze({
    pergunta: 'Por que parou de vir?',
    ids: Object.freeze(['tempo', 'horario', 'vontade', 'treino', 'viagem', 'saude', 'preco', 'nao_disse', 'outro']),
  }),
  cancelar: Object.freeze({ pergunta: 'Por que quer sair?', ids: Object.freeze(SAIDA) }),
  renovar: Object.freeze({ pergunta: 'Por que não vai renovar?', ids: Object.freeze(SAIDA) }),
  contrato: Object.freeze({ pergunta: 'Por que saiu?', ids: Object.freeze(SAIDA) }),
  lead: Object.freeze({
    pergunta: 'Por que não fechou?',
    ids: Object.freeze(['preco', 'tempo', 'horario', 'longe', 'vontade', 'academia', 'outra', 'sumiu', 'nao_disse', 'outro']),
  }),
});

/** Os motivos de um momento, prontos para os botões: `[{ id, label }]`. */
export const opcoesDe = (momento) => (MOMENTOS[momento]?.ids || []).map((id) => ({ id, label: MOTIVOS[id] }));

// Como cada motivo já foi gravado: os ids de antes (contato do professor e
// Quer cancelar) e os nomes das listas antigas (contrato, renovação e perda).
const DE_ANTES = {
  financeiro: 'preco', 'achou caro': 'preco',
  rotina: 'tempo', 'rotina corrida': 'tempo',
  'mudou de cidade': 'longe', 'mora longe': 'longe', 'mudou ou ficou longe': 'longe',
  enjoou: 'vontade', 'enjoou do treino': 'vontade', 'falta de interesse': 'vontade',
  treino_puxado: 'treino', 'treino longo ou puxado': 'treino',
  insatisfacao: 'academia', equipamentos: 'academia',
  dor: 'saude', 'dor ou lesao': 'saude',
  'viagem ou fase': 'viagem',
  outra_academia: 'outra', 'foi para outra academia': 'outra',
  bloqueou: 'sumiu',
};

const chave = (v) => String(v ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase();
const PELO_NOME = Object.fromEntries(Object.entries(MOTIVOS).map(([id, nome]) => [chave(nome), id]));

/** O id de hoje para um id ou nome, novo ou antigo. Sem par, null. */
export function motivoDe(valor) {
  const k = chave(valor);
  if (!k) return null;
  if (Object.hasOwn(MOTIVOS, k)) return k;
  if (Object.hasOwn(PELO_NOME, k)) return PELO_NOME[k];
  return Object.hasOwn(DE_ANTES, k) ? DE_ANTES[k] : null;
}

/** O nome de hoje. O motivo que a academia criou, sem par na lista, fica como está. */
export const motivoTexto = (valor) => MOTIVOS[motivoDe(valor)] || String(valor ?? '').trim();

/**
 * Os painéis e relatórios leem o motivo por aqui: na Gestão, o antigo soma com
 * o de hoje. No Stronilead (undefined), fica o que está gravado.
 */
export const nomeDoMotivoDe = (gestao) => (gestao ? motivoTexto : undefined);

/** O motivo serve para aquela pergunta? Aceita id ou nome, novo ou antigo. */
export const motivoServe = (momento, valor) => Boolean(MOMENTOS[momento]?.ids.includes(motivoDe(valor)));

/** "Outro" sozinho não diz nada: ele pede uma frase. */
export const OUTRO_PEDE_FRASE = 'Conte em uma frase o que aconteceu.';
/** O motivo e a frase numa linha só, sem o ponto do fim: "Outro. Mudou o turno". */
export const motivoComFrase = (motivo, frase) => [motivoTexto(motivo), String(frase ?? '').trim().replace(/\.+$/, '')].filter(Boolean).join('. ');
export const faltaFrase = (valor, frase) => motivoDe(valor) === 'outro' && !String(frase ?? '').trim();

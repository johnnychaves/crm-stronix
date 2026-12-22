// Os ajustes das mensagens automáticas da academia (stronix_mensagens_config/ajustes):
// a janela em que mensagem pode sair, os dias da semana e o máximo por aluno
// por dia. O padrão é o que o Johnny aprovou em 16/12/2026: das 8h às 20h, de
// segunda a sábado, no máximo 2 por aluno por dia. `comecou` marca que a
// academia já passou pela primeira escolha (modelos prontos ou em branco).
// `zapCanalId` e `zapCanalNome` são o WhatsApp do Stronizap escolhido para as
// automações (parte 3; Johnny, 16/12/2026: "Quem já tem o Stronizap escolhe um
// dos números dele"). Sem número escolhido, o Stronizap manda pelo canal onde
// o aluno já conversa, senão pelo conectado mais antigo.
// Puro, sem pacote.
const HORA_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;
// O id de um canal do Stronizap (uuid).
export const CANAL_ID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const CANAL_NOME_MAX = 60;

export const DIAS_DA_SEMANA = Object.freeze([
  [1, 'Seg'], [2, 'Ter'], [3, 'Qua'], [4, 'Qui'], [5, 'Sex'], [6, 'Sáb'], [0, 'Dom'],
]);
export const MAX_POR_ALUNO = 5;

export const AJUSTES_PADRAO = Object.freeze({
  horaInicio: '08:00',
  horaFim: '20:00',
  dias: Object.freeze([1, 2, 3, 4, 5, 6]),
  maxPorAluno: 2,
  comecou: false,
  zapCanalId: null,
  zapCanalNome: null,
});

const minutos = (h) => { const [hh, mm] = h.split(':').map(Number); return hh * 60 + mm; };

// O documento lido, com o padrão no que falta ou está fora do formato.
export function normalizarAjustes(d) {
  const x = d && typeof d === 'object' ? d : {};
  const horaInicio = HORA_RE.test(x.horaInicio) ? x.horaInicio : AJUSTES_PADRAO.horaInicio;
  const horaFim = HORA_RE.test(x.horaFim) ? x.horaFim : AJUSTES_PADRAO.horaFim;
  const janelaOk = minutos(horaInicio) < minutos(horaFim);
  const dias = Array.isArray(x.dias) ? [...new Set(x.dias.filter((n) => Number.isInteger(n) && n >= 0 && n <= 6))].sort() : null;
  return {
    horaInicio: janelaOk ? horaInicio : AJUSTES_PADRAO.horaInicio,
    horaFim: janelaOk ? horaFim : AJUSTES_PADRAO.horaFim,
    dias: dias && dias.length ? dias : [...AJUSTES_PADRAO.dias],
    maxPorAluno: Number.isInteger(x.maxPorAluno) && x.maxPorAluno >= 1 && x.maxPorAluno <= MAX_POR_ALUNO ? x.maxPorAluno : AJUSTES_PADRAO.maxPorAluno,
    comecou: x.comecou === true,
    ...canalDosAjustes(x),
  };
}

// O número escolhido, só com o id no formato certo; o nome vai junto, cortado.
export function canalDosAjustes(x) {
  const id = typeof x?.zapCanalId === 'string' && CANAL_ID_RE.test(x.zapCanalId) ? x.zapCanalId : null;
  const nome = id && typeof x.zapCanalNome === 'string' ? x.zapCanalNome.trim().slice(0, CANAL_NOME_MAX) : '';
  return { zapCanalId: id, zapCanalNome: id ? nome || 'WhatsApp' : null };
}

export function problemaDosAjustes(a) {
  if (!HORA_RE.test(a?.horaInicio ?? '') || !HORA_RE.test(a?.horaFim ?? '')) return 'Escolha o horário de início e de fim.';
  if (minutos(a.horaInicio) >= minutos(a.horaFim)) return 'O fim precisa ser depois do início.';
  if (!Array.isArray(a.dias) || !a.dias.length) return 'Marque ao menos um dia da semana.';
  if (!Number.isInteger(a.maxPorAluno) || a.maxPorAluno < 1 || a.maxPorAluno > MAX_POR_ALUNO) return `O máximo por aluno vai de 1 a ${MAX_POR_ALUNO}.`;
  return null;
}

// "de segunda a sábado, das 08:00 às 20:00"
export function janelaTexto(a) {
  const nomes = { 0: 'domingo', 1: 'segunda', 2: 'terça', 3: 'quarta', 4: 'quinta', 5: 'sexta', 6: 'sábado' };
  const ordem = [1, 2, 3, 4, 5, 6, 0].filter((d) => a.dias.includes(d));
  const seguidos = ordem.length > 2 && ordem.every((d, i) => i === 0 || [1, 2, 3, 4, 5, 6, 0].indexOf(d) === [1, 2, 3, 4, 5, 6, 0].indexOf(ordem[i - 1]) + 1);
  const dias = ordem.length === 7 ? 'todos os dias'
    : seguidos ? `de ${nomes[ordem[0]]} a ${nomes[ordem[ordem.length - 1]]}`
      : ordem.length > 1 ? `${ordem.slice(0, -1).map((d) => nomes[d]).join(', ')} e ${nomes[ordem[ordem.length - 1]]}` : `só ${nomes[ordem[0]]}`;
  return `${dias}, das ${a.horaInicio} às ${a.horaFim}`;
}

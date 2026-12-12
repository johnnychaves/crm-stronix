// A situação da catraca, o horário de funcionamento e o aviso de "sem sinal".
// Puro e sem import: a tela de Configurações, o sino e a api (validação da
// configuração) leem daqui. O dia e a hora são sempre os de Brasília.
export const HORA_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
export const FUNCIONAMENTO_PADRAO = Object.freeze({ dias: Object.freeze([1, 2, 3, 4, 5, 6]), de: '06:00', ate: '22:00' });
// Passou disso sem sinal, dentro do horário, a tela e o sino avisam.
export const SEM_SINAL_MINUTOS = 15;

export const ESTADO_CATRACA = Object.freeze({
  SEM_CHAVE: 'sem-chave',
  REVOGADA: 'revogada',
  AGUARDANDO: 'aguardando',
  CONECTADA: 'conectada',
  SEM_SINAL: 'sem-sinal',
  FORMATO: 'formato',
});

export const ESTADO_CATRACA_TEXTO = Object.freeze({
  'sem-chave': 'Sem chave',
  revogada: 'Chave revogada',
  aguardando: 'Aguardando o programa',
  conectada: 'Conectada',
  'sem-sinal': 'Sem sinal',
  formato: 'Log não entendido',
});

// O corpo do catraca-config (usarFotoFacial e funcionamento, juntos ou um só).
// Devolve o que vai gravar, ou null se algum campo estiver fora do formato ou se
// não houver nada a gravar.
export function lerConfigDaCatraca(corpo) {
  const saida = {};
  if (corpo && 'usarFotoFacial' in corpo) {
    if (typeof corpo.usarFotoFacial !== 'boolean') return null;
    saida.usarFotoFacial = corpo.usarFotoFacial;
  }
  if (corpo && 'funcionamento' in corpo) {
    const f = corpo.funcionamento;
    const dias = Array.isArray(f?.dias) ? f.dias : null;
    if (!dias || dias.length < 1 || dias.length > 7) return null;
    if (!dias.every((d) => Number.isInteger(d) && d >= 0 && d <= 6) || new Set(dias).size !== dias.length) return null;
    if (!HORA_RE.test(f.de ?? '') || !HORA_RE.test(f.ate ?? '') || f.de >= f.ate) return null;
    saida.funcionamento = { dias: [...dias].sort((a, b) => a - b), de: f.de, ate: f.ate };
  }
  return Object.keys(saida).length ? saida : null;
}

export function funcionamentoDe(integracao) {
  const f = integracao?.funcionamento;
  if (Array.isArray(f?.dias) && HORA_RE.test(f.de ?? '') && HORA_RE.test(f.ate ?? '')) return { dias: f.dias, de: f.de, ate: f.ate };
  return { dias: [...FUNCIONAMENTO_PADRAO.dias], de: FUNCIONAMENTO_PADRAO.de, ate: FUNCIONAMENTO_PADRAO.ate };
}

const paraData = (v) => (v?.toDate ? v.toDate() : v instanceof Date ? v : null);

const SEMANA = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const formatador = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/Sao_Paulo', weekday: 'short', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});

// O dia (AAAA-MM-DD), o dia da semana (0 = domingo) e a hora (HH:MM) em Brasília.
function emBrasilia(agora) {
  const p = Object.fromEntries(formatador.formatToParts(agora).map((x) => [x.type, x.value]));
  return { dia: `${p.year}-${p.month}-${p.day}`, semana: SEMANA.indexOf(p.weekday), hora: `${p.hour}:${p.minute}` };
}

export function dentroDoFuncionamento(agora, funcionamento) {
  const b = emBrasilia(agora);
  return funcionamento.dias.includes(b.semana) && b.hora >= funcionamento.de && b.hora < funcionamento.ate;
}

export function catracaEstado(integracao, agora = new Date()) {
  if (!integracao?.keyHash) return ESTADO_CATRACA.SEM_CHAVE;
  if (integracao.revokedAt) return ESTADO_CATRACA.REVOGADA;
  const visto = paraData(integracao.lastSeenAt);
  if (!visto) return ESTADO_CATRACA.AGUARDANDO;
  if (integracao.formatChanged === true) return ESTADO_CATRACA.FORMATO;
  const minutos = (agora.getTime() - visto.getTime()) / 60000;
  if (minutos > SEM_SINAL_MINUTOS && dentroDoFuncionamento(agora, funcionamentoDe(integracao))) return ESTADO_CATRACA.SEM_SINAL;
  return ESTADO_CATRACA.CONECTADA;
}

const tempoTexto = (min) => (min < 60 ? `${Math.floor(min)} min` : `${Math.floor(min / 60)} h`);

// O aviso do sino e do Início, ou null. O id leva o dia, então o "já li" vale
// até a virada.
export function avisoDaCatraca({ integracao, agora = new Date() }) {
  const estado = catracaEstado(integracao, agora);
  const dia = emBrasilia(agora).dia;
  if (estado === ESTADO_CATRACA.FORMATO) {
    return {
      id: `catraca-formato:${dia}`,
      estado,
      titulo: 'A catraca mandou um log que o programa não entendeu',
      subtitulo: 'Pode ter sido uma atualização da Next Fit. Veja em Configurações, Conexões, Catraca.',
      at: agora,
    };
  }
  if (estado !== ESTADO_CATRACA.SEM_SINAL) return null;
  const minutos = (agora.getTime() - paraData(integracao.lastSeenAt).getTime()) / 60000;
  return {
    id: `catraca-sem-sinal:${dia}`,
    estado,
    titulo: 'A catraca parou de enviar presenças',
    subtitulo: `Sem sinal há ${tempoTexto(minutos)}.`,
    at: agora,
  };
}

export function contagemDoDia(integracao, dia) {
  const c = integracao?.contagens?.[dia] || {};
  const n = (v) => (Number.isFinite(v) ? v : 0);
  return { pessoas: n(c.pessoas), semVinculo: n(c.semVinculo), fotosGravadas: n(c.fotosGravadas), fotosPuladas: n(c.fotosPuladas) };
}

// Por que um cliente da Next Fit ficou em conflito (o campo `motivo` de
// stronix_catraca_vinculos, gravado pelo casarClientes de
// api/_catracaVinculo.js). A tela diz onde acertar o cadastro.
export const MOTIVO_CONFLITO = Object.freeze({
  // O mesmo CPF em mais de um cadastro da Next Fit, sem um único com contrato
  // valendo (com um só valendo, ele é ligado).
  CPF_NA_NEXTFIT: 'cpf-nextfit',
  // O mesmo CPF em mais de um aluno daqui.
  CPF_NOS_ALUNOS: 'cpf-alunos',
  // O nome combina com mais de um cadastro, de um lado ou do outro.
  NOME: 'nome',
});

const TEXTO_DO_CONFLITO = Object.freeze({
  [MOTIVO_CONFLITO.CPF_NA_NEXTFIT]: 'Este CPF está em mais de um cadastro com contrato na Next Fit.',
  [MOTIVO_CONFLITO.CPF_NOS_ALUNOS]: 'Há mais de um aluno aqui com este CPF.',
  [MOTIVO_CONFLITO.NOME]: 'O nome combina com mais de um cadastro.',
});

// O texto do conflito na lista dos sem vínculo. A lista só mostra quem tem
// contrato valendo, então o CPF repetido na Next Fit que aparece nela está em
// dois ou mais cadastros com contrato (com um só, ele é ligado). Sem motivo
// gravado (vínculo de antes do campo), uma frase que não aponta lado nenhum.
export function textoDoConflito(motivo) {
  return TEXTO_DO_CONFLITO[motivo] || 'Mais de um cadastro combina.';
}

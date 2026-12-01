// Dia e hora no calendário de Brasília, seja qual for o fuso do Windows da
// recepção. O node.exe oficial vem com o ICU completo, então o Intl conhece
// America/Sao_Paulo.
const FORMATO = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Sao_Paulo',
  year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});

// segundos desde 1970 (o campo UTC do leitor) -> { dia: 'AAAA-MM-DD', hora: 'HH:MM' }
export function diaEHora(segundos) {
  const p = Object.fromEntries(FORMATO.formatToParts(new Date(segundos * 1000)).map((x) => [x.type, x.value]));
  return { dia: `${p.year}-${p.month}-${p.day}`, hora: `${p.hour}:${p.minute}` };
}

const COM_SEGUNDOS = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Sao_Paulo',
  year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
});

// 'AAAA-MM-DD HH:MM:SS' no horário de Brasília (para o catraca.log).
export function dataHoraEmBrasilia(data = new Date()) {
  const p = Object.fromEntries(COM_SEGUNDOS.formatToParts(data).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}:${p.second}`;
}

export const hojeEmBrasilia = (agora = new Date()) => diaEHora(Math.floor(agora.getTime() / 1000)).dia;

// O dia `n` dias depois (ou antes) de 'AAAA-MM-DD', contado sobre o texto.
export function somarDias(dia, n) {
  const [a, m, d] = dia.split('-').map(Number);
  return new Date(Date.UTC(a, m - 1, d + n)).toISOString().slice(0, 10);
}

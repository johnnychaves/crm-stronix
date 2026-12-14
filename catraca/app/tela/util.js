// Contas e textos da tela, fora dos componentes.
import { clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';

export const cn = (...a) => twMerge(clsx(a));

export const ENTRADA = 'h-10 rounded-xl border border-border bg-background px-3 text-[13.5px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

const DIAS = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];
export function hojePorExtenso(d = new Date()) {
  const mes = new Intl.DateTimeFormat('pt-BR', { month: 'long', timeZone: 'America/Sao_Paulo' }).format(d);
  const dia = Number(new Intl.DateTimeFormat('pt-BR', { day: 'numeric', timeZone: 'America/Sao_Paulo' }).format(d));
  const sem = new Intl.DateTimeFormat('en-US', { weekday: 'short', timeZone: 'America/Sao_Paulo' }).format(d);
  return `${DIAS[['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(sem)]}, ${dia} de ${mes}`;
}

export function horaDe(iso) {
  if (!iso) return '';
  return new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' }).format(new Date(iso));
}

export const diaBr = (dia) => (dia ? `${dia.slice(8, 10)}/${dia.slice(5, 7)}` : '');

// Os valores do deriveLeadContractStatus (src/lib/contracts.js) e o
// 'sem-contrato' do servidor (api/_catracaRecepcao.js).
export const SITUACAO = {
  ativo: 'Em dia', a_vencer: 'A vencer', vencido: 'Vencido', trancado: 'Trancado',
  cancelado: 'Cancelado', agendado: 'Ainda não começou', 'sem-contrato': 'Sem contrato',
};

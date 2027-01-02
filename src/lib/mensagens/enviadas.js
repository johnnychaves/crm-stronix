// As contas da aba Enviadas, puras: o dia em texto, a hora de cada linha e os
// números do dia.
import { somarDias } from '../faltosos/dias.js';

// Quantos dias para trás a aba deixa ver.
export const DIAS_PARA_TRAS = 30;

// O dia AAAA-MM-DD em texto, com Hoje e Ontem.
export function diaTexto(dia, hoje) {
  const [a, m, d] = dia.split('-');
  if (dia === hoje) return `Hoje, ${d}/${m}`;
  if (dia === somarDias(hoje, -1)) return `Ontem, ${d}/${m}`;
  return `${d}/${m}/${a}`;
}

export function instante(v) {
  if (!v) return null;
  if (typeof v.toDate === 'function') return v.toDate();
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : d;
}

// A hora que a linha mostra: a do envio quando saiu, senão a de quando entrou.
export const horaDoItem = (item) => instante(item.enviadaEm) || instante(item.criadoEm);

// As linhas do dia, a mais nova primeiro.
export const ordenarDoDia = (itens) => [...itens].sort((a, b) => (horaDoItem(b)?.getTime() ?? 0) - (horaDoItem(a)?.getTime() ?? 0));

// Os números do dia: enviadas, esperando a vez (na fila ou saindo no
// WhatsApp ou no app) e as que não saíram (falhou ou não vai sair).
export function resumoDoDia(itens) {
  const n = { enviada: 0, esperando: 0, naoSaiu: 0 };
  for (const i of itens) {
    if (i.status === 'enviada') n.enviada += 1;
    else if (i.status === 'agendada' || i.status === 'no_whatsapp' || i.status === 'no_app') n.esperando += 1;
    else n.naoSaiu += 1;
  }
  return n;
}

// A sincronização só do que mudou, do STRONIX Catraca (Johnny, 24/12/2026: "não
// baixar tudo por completo, mas fazer meio que uma sincronização dos dados para
// ver o que só mudou e pronto"). O programa manda a hora da última resposta
// (`desde`), e o Gestão devolve só o que mudou dali em diante. Antes disso ele
// baixava os clientes todos a cada 10 minutos e as chegadas do dia a cada 20
// segundos, e foi o que fez as leituras do Firebase dispararem.
//
// Quem não manda `desde` (o programa de antes, a primeira do dia, o botão
// Sincronizar) recebe tudo, como sempre.
//
// Aqui fica a conta do pedido e da versão, sem ler o banco. As leituras ficam no _catracaRecepcao.js.
import { createHash } from 'node:crypto';
import { dataIso } from './_catracaBase.js';
import { hojeEmBrasilia } from '../src/lib/faltosos/dias.js';
import { getSafeDateOrNull } from '../src/lib/dates.js';
import { configBloqueio } from '../src/lib/financeiro/config.js';

// A leitura volta um pouco no tempo: uma gravação que começou antes da última
// resposta e terminou depois não pode se perder. Receber duas vezes não muda nada.
export const FOLGA_DOS_ALUNOS_MS = 2 * 60_000;
export const FOLGA_DAS_CHEGADAS_MS = 15_000;

// Mudou gente demais de uma vez (uma carteira inteira transferida): sai mais
// barato mandar a lista toda.
export const MUDANCAS_MAX = 150;
export const REVER_MAX = 300;

// Sobe quando muda o que vai em cada aluno: todo computador baixa a lista de novo.
const FORMATO = 1;

const LEAD_ID_RE = /^[A-Za-z0-9_-]{1,128}$/;

// O que muda o aviso de todo mundo sem mexer em aluno nenhum: os avisos da
// recepção e o bloqueio por inadimplência. Mudou, a lista vai inteira.
export function versaoDaLista({ avisos, financeiro }) {
  const base = JSON.stringify([FORMATO, avisos, configBloqueio(financeiro?.bloqueio)]);
  return createHash('sha256').update(base).digest('hex').slice(0, 12);
}

// O `desde` do pedido, quando dá para responder só com as mudanças: um instante
// de hoje em Brasília e que não passou de agora. Na virada do dia os avisos são
// refeitos (o contrato venceu, a parcela atrasou), e a resposta é a completa.
export function lerDesde(corpo, agora) {
  const desde = dataIso(corpo?.desde);
  if (!desde || desde > agora) return null;
  return hojeEmBrasilia(desde) === hojeEmBrasilia(agora) ? desde : null;
}

// Os alunos que o programa pede para conferir de novo (ver mudaHojeEm).
export function lerRever(corpo) {
  const lista = Array.isArray(corpo?.rever) ? corpo.rever : [];
  return [...new Set(lista.filter((id) => typeof id === 'string' && LEAD_ID_RE.test(id)))].slice(0, REVER_MAX);
}

// O contrato que começa ou termina ainda hoje muda a situação sozinho, no meio
// do dia, sem ninguém gravar nada. O aluno leva essa hora, e o programa pede
// para conferi-lo de novo quando ela passa.
export function mudaHojeEm(lead, agora) {
  const hoje = hojeEmBrasilia(agora);
  const instantes = [lead?.currentContractStartsAt, lead?.currentContractEndsAt, lead?.inUseContractEndsAt]
    .map(getSafeDateOrNull)
    .filter((d) => d && d > agora && hojeEmBrasilia(d) === hoje)
    .sort((a, b) => a - b);
  return instantes[0]?.toISOString() ?? null;
}

export const emLotes = (lista, n) => Array.from({ length: Math.ceil(lista.length / n) }, (_, i) => lista.slice(i * n, i * n + n));

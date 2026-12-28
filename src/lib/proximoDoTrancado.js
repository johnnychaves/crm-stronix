// O contrato agendado acompanha o trancamento do contrato em uso (decisão do
// Johnny, 28/12/2026: "As parcelas não, mas a data de início sim"). Antes ele
// começava na data marcada e os dois corriam juntos (decisão de 30/09/2026,
// que continua valendo para o sucessor que já começou).
//
// A regra é uma conta só: o próximo começa no dia seguinte ao fim previsto do
// trancado, e nunca antes do dia em que já estava marcado. Por isso o intervalo
// que sobra é aproveitado, a volta antes da hora devolve os dias, e quem já
// corrigiu a data à mão não é empurrado duas vezes. O fim anda junto com o
// início. O valor e as parcelas do próximo nunca mudam.
//
// O contrato trancado guarda `proximoMovido { id, inicioDia, paraDia }`: o
// início de antes e o que o trancamento pôs. Início diferente do `paraDia` quer
// dizer que alguém corrigiu à mão, e esse passa a ser o de antes.
//
// Puro e sem pacote: a api/ lê (api/_trancamentoDiario.js).
import { CLEAR_IN_USE_BLOCK, CONTRACT_STATUS, computeEndsAt, neverTookEffect } from './contracts.js';
import { addDays, fromDateInputValue, toDateInputValue } from './dates.js';
import { ddmmaaaa, diaEmBrasilia, diaValido, diasEntre, maiorDia, somarDias } from './faltosos/dias.js';
import { instanteDeBrasilia } from '../../api/_horarioDeBrasilia.js';

// Como ler e montar os dias: a tela usa o relógio do navegador, como o resto da
// aba Contratos; o servidor roda em UTC e usa o de Brasília.
export const RELOGIO_DA_TELA = Object.freeze({
  dia: (v) => toDateInputValue(v) || null,
  instante: (dia) => fromDateInputValue(dia),
});
export const RELOGIO_DE_BRASILIA = Object.freeze({
  dia: (v) => diaEmBrasilia(v) || null,
  instante: (dia) => instanteDeBrasilia(dia, '00:00'),
});

const ligadoA = (proximo, contrato) => Boolean(contrato?.id && proximo?.renewedFromId === contrato.id);

// O próximo contrato de `contrato`, ainda por começar: o que o trancamento já
// moveu, a renovação dele ou, sem renovação ligada, o primeiro que começa
// depois do fim dele. O que foi marcado para começar antes do fim é paralelo, e
// fica como está. `incluirHoje`: a tarefa da manhã ainda acerta o que começa
// hoje.
export function proximoDoContrato({ contratos, contrato, agora = new Date(), relogio = RELOGIO_DA_TELA, incluirHoje = false } = {}) {
  if (!contrato?.id || !contrato.leadId) return null;
  const hojeDia = relogio.dia(agora);
  const fim = relogio.dia(contrato.endsAt);
  const lista = (Array.isArray(contratos) ? contratos : [])
    .filter((c) => c && c.id !== contrato.id && c.leadId === contrato.leadId
      && c.status !== CONTRACT_STATUS.CANCELADO && !neverTookEffect(c))
    .map((c) => ({ c, dia: relogio.dia(c.startsAt) }))
    .filter(({ dia }) => dia && (dia > hojeDia || (incluirHoje && dia === hojeDia)))
    .sort((a, b) => (a.dia < b.dia ? -1 : a.dia > b.dia ? 1 : 0));
  const achado = lista.find(({ c }) => c.id === contrato.proximoMovido?.id)
    || lista.find(({ c }) => ligadoA(c, contrato))
    || lista.find(({ dia }) => fim && dia > fim);
  return achado?.c || null;
}

// O fim do próximo com o início novo. Fim que é a conta de sempre (a duração
// vendida mais os dias parados e os ajustados) refaz a conta, para o mês curto
// não comer nem dar dia; outro fim anda o mesmo tanto de dias que o início.
function fimComInicio(proximo, deDia, paraDia, relogio) {
  const fim = relogio.dia(proximo.endsAt);
  if (!fim) return null;
  const extras = (Number(proximo.pausedDaysTotal) || 0) + (Number(proximo.diasAjustados) || 0);
  const conta = (dia) => {
    const base = computeEndsAt(relogio.instante(dia), proximo.durationMonths);
    return base ? addDays(base, extras) : null;
  };
  const deSempre = conta(deDia);
  return deSempre && relogio.dia(deSempre) === fim
    ? conta(paraDia)
    : relogio.instante(somarDias(fim, diasEntre(deDia, paraDia)));
}

const nomeDo = (proximo) => (proximo.planName ? `O próximo contrato (Plano ${proximo.planName})` : 'O próximo contrato');

// O que muda no próximo quando o contrato trancado passa a terminar em
// `fimPrevistoDia`. `desfazer`: o trancamento não vale mais, e o próximo volta
// ao dia de antes. Null sem próximo. `patch` null quando a data não muda;
// `movido` é o que o trancado guarda; `frase` vai na linha do tempo.
export function moverProximo({ contrato, proximo, lead, fimPrevistoDia, desfazer = false, agora = new Date(), relogio = RELOGIO_DA_TELA } = {}) {
  if (!proximo?.id || !diaValido(fimPrevistoDia)) return null;
  const deDia = relogio.dia(proximo.startsAt);
  if (!deDia) return null;
  const antes = contrato?.proximoMovido;
  const inicioDia = antes?.id === proximo.id && antes.paraDia === deDia && diaValido(antes.inicioDia) ? antes.inicioDia : deDia;
  const paraDia = desfazer ? inicioDia : maiorDia(inicioDia, somarDias(fimPrevistoDia, 1));
  const movido = paraDia === inicioDia ? null : { id: proximo.id, inicioDia, paraDia };
  const base = { id: proximo.id, planName: proximo.planName || null, deDia, paraDia, movido, patch: null, leadPatch: {}, frase: '' };
  if (paraDia === deDia) return base;

  const startsAt = relogio.instante(paraDia);
  const endsAt = fimComInicio(proximo, deDia, paraDia, relogio);
  // Emendado é o que começa no dia seguinte ao fim do contrato que renova.
  const seamless = ligadoA(proximo, contrato) ? { seamless: diasEntre(fimPrevistoDia, paraDia) <= 1 } : {};
  const ehOUltimo = lead?.currentContractId === proximo.id;
  return {
    ...base,
    patch: { startsAt, ...(endsAt ? { endsAt } : {}), ...seamless },
    leadPatch: ehOUltimo ? {
      currentContractStartsAt: startsAt,
      ...(endsAt ? { currentContractEndsAt: endsAt } : {}),
      ...('seamless' in seamless ? { currentContractSeamless: seamless.seamless } : {}),
      // Devolvido a um dia que já chegou, ele passa a ser o contrato em uso.
      ...(paraDia <= relogio.dia(agora) ? CLEAR_IN_USE_BLOCK : {}),
    } : {},
    frase: paraDia === inicioDia
      ? ` ${nomeDo(proximo)} volta a começar em ${ddmmaaaa(paraDia)}.`
      : ` ${nomeDo(proximo)} passa a começar em ${ddmmaaaa(paraDia)}, em vez de ${ddmmaaaa(deDia)}.`,
  };
}

// O que o contrato trancado grava: o que foi movido, ou nada quando a data
// deste trancamento não é conhecida. `limparMovido` é da volta e do desfazer.
export const guardarMovido = (contrato, mov) => (
  mov && (mov.movido || contrato?.proximoMovido) ? { proximoMovido: mov.movido } : {}
);
export const limparMovido = (contrato) => (contrato?.proximoMovido ? { proximoMovido: null } : {});

// A frase das janelas (Trancar, Mudar a volta, Desfazer, Desmarcar, Reativar).
// `semData`: o trancado não tem data de volta, e o próximo anda no dia.
const AS_PARCELAS = 'As parcelas dele não mudam.';
export function avisoDoProximo(mov, { proximo = null, semData = false } = {}) {
  if (semData && proximo) {
    return ` ${nomeDo(proximo)} só começa quando este terminar: enquanto este estiver trancado, a data de início dele anda junto. ${AS_PARCELAS}`;
  }
  return mov?.patch ? `${mov.frase} ${AS_PARCELAS}` : '';
}

// O fim previsto do contrato trancado: o de hoje mais os dias do trancamento,
// até a volta marcada ou, sem ela, até `hojeDia`.
export function fimPrevistoDoTrancado(contrato, { hojeDia, relogio = RELOGIO_DA_TELA } = {}) {
  const fim = relogio.dia(contrato?.endsAt);
  const desde = relogio.dia(contrato?.pausedAt);
  const ate = contrato?.voltaDia || hojeDia;
  if (!fim || !desde || !diaValido(ate)) return null;
  return somarDias(fim, Math.max(0, diasEntre(desde, ate)));
}

// Junta o próximo contrato a um desfecho do trancamento já montado (trancar,
// mudar a volta, reativar, desfazer, desmarcar): o patch dele (`nextPatch`), o
// resumo do lead e a frase na linha do tempo. `acabou`: o trancamento terminou,
// e o contrato não guarda mais o que moveu. `nextLeadPatch` é só a parte do
// próximo, para o servidor quando o resumo do lead não é do trancado.
export function comProximo(built, { contrato, proximo, lead, fimPrevistoDia, desfazer = false, acabou = false, agora, relogio }) {
  const mov = moverProximo({ contrato, proximo, lead, fimPrevistoDia, desfazer, agora, relogio });
  return {
    ...built,
    contractPatch: { ...built.contractPatch, ...(acabou ? limparMovido(contrato) : guardarMovido(contrato, mov)) },
    leadPatch: { ...built.leadPatch, ...(mov?.leadPatch || {}) },
    interactionText: `${built.interactionText}${mov?.frase || ''}`,
    nextId: mov?.patch ? mov.id : null,
    nextPatch: mov?.patch || null,
    nextLeadPatch: mov?.leadPatch || {},
  };
}

// O trancamento do contrato com data de volta (spec
// docs/superpowers/specs/2026-12-04-trancamento-design.md). As regras do
// Johnny (04/12/2026): o trancamento respeita a regra do contrato; tem data de
// volta ou fica sem data até o limite que resta; e só tranca cliente em dia
// (pode ter parcela em aberto, nenhuma vencida). O gestor passa do limite de
// dias ou de vezes com um motivo; a parcela vencida barra todo mundo.
//
// Puro, com os dias em texto AAAA-MM-DD de Brasília (faltosos/dias.js). A
// api/ lê este arquivo na volta automática (api/_trancamentoDiario.js), então
// ele só importa arquivos que não importam pacote.
import { diaValido, diasEntre, ddmmaaaa, somarDias } from './faltosos/dias.js';
import { instanteDeBrasilia } from '../../api/_horarioDeBrasilia.js';
import { getSafeDateOrNull, toDateInputValue } from './dates.js';
import { buildContractPause, buildContractResume, CONTRACT_STATUS } from './contracts.js';
import { regraDoContrato, trancamentoDisponivel } from './contratosRegras.js';
import { buildSchedulePatch } from './schedulePatch.js';
import { RELOGIO_DA_TELA, comProximo } from './proximoDoTrancado.js';

// O dia de um instante gravado no contrato (início, fim, trancamento). O
// navegador grava essas datas à meia-noite do relógio dele (fromDateInputValue),
// que no Brasil é a de Brasília, e as lê do mesmo jeito, como o resto da aba
// Contratos. A volta automática do servidor não lê esses instantes: usa os dias
// em texto (voltaDia, trancaMarcadaDia) e o hoje de Brasília.
export const diaDoInstante = (v) => toDateInputValue(v) || null;

export const VOLTA = Object.freeze({ DATA: 'data', LIMITE: 'limite' });

// Os campos da pausa que saem quando o contrato volta (reativar, desfazer).
export const LIMPA_PAUSA = Object.freeze({ voltaDia: null, voltaTipo: null, pauseNote: null, adiamento: null });
// O trancamento marcado para uma data futura, que sai quando começa ou é desmarcado.
export const LIMPA_MARCADO = Object.freeze({ trancaMarcadaDia: null, trancaMarcada: null });

// O motivo da troca de vencimento das parcelas adiadas (trocasVencimento).
export const MOTIVO_ADIAMENTO = 'Trancamento do contrato';
// A nota do contato que o dono do lead recebe no dia da volta.
export const NOTA_DA_VOLTA = 'Volta do trancamento';
export const HORA_DO_CONTATO = '09:00';

const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;
const diasTexto = (n) => plural(n, 'dia', 'dias');

// As parcelas vencidas do cliente, de qualquer contrato ou avulsas: em aberto
// e com o vencimento antes de hoje. A mais antiga primeiro.
export function parcelasVencidas(titulos, hojeDia) {
  return (Array.isArray(titulos) ? titulos : [])
    .filter((t) => t?.status === 'aberto' && diaValido(t.vencimento) && t.vencimento < hojeDia)
    .sort((a, b) => (a.vencimento < b.vencimento ? -1 : a.vencimento > b.vencimento ? 1 : 0));
}

// As parcelas em aberto do contrato que vencem a partir do dia do trancamento:
// as que o adiamento empurra.
export function parcelasParaAdiar(titulos, contratoId, trancaDia) {
  return (Array.isArray(titulos) ? titulos : [])
    .filter((t) => t?.contratoId === contratoId && t.status === 'aberto' && diaValido(t.vencimento) && t.vencimento >= trancaDia)
    .sort((a, b) => (a.vencimento < b.vencimento ? -1 : a.vencimento > b.vencimento ? 1 : 0));
}

// A troca de vencimento de cada parcela: `delta` dias para frente (ou para
// trás). Só as parcelas de `ids` que continuam em aberto. Vazio com delta 0.
export function trocasDasParcelas(titulos, ids, delta) {
  if (!Number.isInteger(delta) || delta === 0) return [];
  const quais = new Set(ids || []);
  return (Array.isArray(titulos) ? titulos : [])
    .filter((t) => quais.has(t?.id) && t.status === 'aberto' && diaValido(t.vencimento))
    .map((t) => ({ id: t.id, de: t.vencimento, para: somarDias(t.vencimento, delta), trocasVencimento: t.trocasVencimento || [] }));
}

// Quanto mexer nas parcelas adiadas quando a pausa termina com `diasReais`
// dias (0 no Desfazer): a diferença para o que o trancamento adiou.
export function ajusteDoAdiamento(adiamento, titulos, diasReais) {
  if (!adiamento || !Array.isArray(adiamento.ids) || !adiamento.ids.length) return [];
  return trocasDasParcelas(titulos, adiamento.ids, (Number(diasReais) || 0) - (Number(adiamento.dias) || 0));
}

// O dia de hoje está entre o início e o fim? Os dias que contam no contrato.
const inicioDia = (c) => diaDoInstante(c?.startsAt);
const fimDia = (c) => diaDoInstante(c?.endsAt);

const usouDias = (max) => (max ? `Este contrato já usou os ${diasTexto(max)} de trancamento.` : 'Este contrato já usou os dias de trancamento.');
const usouVezes = (max) => (max === 1 ? 'Este contrato já usou a vez de trancamento.'
  : max ? `Este contrato já usou as ${max} vezes de trancamento.` : 'Este contrato já usou as vezes de trancamento.');

// Confere a volta (a data e o limite) para um trancamento que começa em
// `trancaDia` com `restante` dias e `vezesRestantes` vezes sobrando (null é
// sem limite). Devolve a volta efetiva, os dias e o problema, se houver.
// `liberavel` diz que o problema é só o limite, que o gestor passa com motivo.
function conferirVolta({ trancaDia, voltaTipo, voltaDia, hojeDia, restante, vezesRestantes, podePassar, motivoAcima, regra = {} }) {
  const out = { voltaTipo, voltaDia: null, dias: null, acimaDias: 0, acimaVezes: false, problema: null, liberavel: false };
  const amanha = somarDias(hojeDia, 1);
  if (voltaTipo === VOLTA.LIMITE) {
    if (restante === 0) {
      out.problema = `${usouDias(regra.maxDias)}${podePassar ? ' Para passar do limite, escolha a data de volta e explique o motivo.' : ''}`;
      out.liberavel = Boolean(podePassar);
      return out;
    }
    if (restante != null) {
      out.voltaDia = somarDias(trancaDia, restante);
      out.dias = restante;
      if (out.voltaDia < amanha) {
        out.problema = `Os dias que restam acabam em ${ddmmaaaa(out.voltaDia)}, antes de hoje. Escolha a data de volta.`;
        return out;
      }
    }
  } else {
    if (!diaValido(voltaDia)) { out.problema = 'Informe a data de volta.'; return out; }
    if (voltaDia <= trancaDia) { out.problema = 'A volta vem depois do dia do trancamento.'; return out; }
    if (voltaDia < amanha) { out.problema = 'A volta precisa ser a partir de amanhã.'; return out; }
    out.voltaDia = voltaDia;
    out.dias = diasEntre(trancaDia, voltaDia);
    if (restante != null && out.dias > restante) out.acimaDias = out.dias - restante;
  }
  if (vezesRestantes === 0) out.acimaVezes = true;
  if (out.acimaDias > 0 || out.acimaVezes) {
    const partes = [];
    if (out.acimaVezes) partes.push(usouVezes(regra.maxVezes));
    if (out.acimaDias > 0) {
      partes.push(`Passa ${diasTexto(out.acimaDias)} do limite.${restante > 0 ? ` A volta pode ser até ${ddmmaaaa(somarDias(trancaDia, restante))}.` : ''}`);
    }
    if (!(podePassar && String(motivoAcima || '').trim())) {
      out.problema = partes.join(' ');
      out.liberavel = Boolean(podePassar);
    }
  }
  return out;
}

// O plano do trancamento: confere tudo, nesta ordem, e diz o que vai
// acontecer. `titulos` são as parcelas do cliente (null sem o Stronix 2.0, e
// aí a regra da parcela vencida não vale); `titulosErro`, a leitura falhou.
// `podePassar` é a permissão de trancar acima do limite (gestor).
export function planoDoTrancamento({
  contrato, trancaDia, voltaTipo = VOLTA.LIMITE, voltaDia = null, hojeDia, agora = new Date(),
  titulos = null, titulosErro = false, podePassar = false, motivoAcima = '', nome = 'O cliente',
} = {}) {
  const disp = trancamentoDisponivel(contrato, agora);
  const base = {
    regra: disp.regra, diasRestantes: disp.diasRestantes, vezesRestantes: disp.vezesRestantes,
    diasUsados: disp.diasUsados, vezesUsadas: disp.vezesUsadas,
    vencidas: [], marcado: false, voltaTipo, voltaDia: null, dias: null,
    acimaDias: 0, acimaVezes: false, problema: null, liberavel: false, fimNovoDia: null,
  };
  const barra = (problema, extra = {}) => ({ ...base, ...extra, problema, liberavel: false });

  if (titulosErro) return barra('Não deu para ler as parcelas do cliente. Recarregue a página antes de trancar.');
  if (titulos) {
    const vencidas = parcelasVencidas(titulos, hojeDia);
    if (vencidas.length) {
      return barra(`${nome} tem ${plural(vencidas.length, 'parcela vencida', 'parcelas vencidas')} e só pode trancar em dia.`, { vencidas });
    }
  }
  if (!disp.regra.permite) return barra('Este contrato não permite trancamento.');
  if (!diaValido(trancaDia)) return barra('Informe a data do trancamento.');
  const ini = inicioDia(contrato);
  if (ini && trancaDia < ini) return barra(`O trancamento começa a partir do início do contrato, ${ddmmaaaa(ini)}.`);
  const reativado = diaDoInstante(contrato?.resumedAt);
  if (reativado && trancaDia < reativado) return barra(`O contrato foi reativado em ${ddmmaaaa(reativado)}. O trancamento começa a partir dessa data.`);
  const fim = fimDia(contrato);
  if (fim && trancaDia > fim) return barra(`O contrato termina em ${ddmmaaaa(fim)}. Não dá para trancar depois do fim.`);

  const volta = conferirVolta({
    trancaDia, voltaTipo, voltaDia, hojeDia,
    restante: disp.diasRestantes, vezesRestantes: disp.vezesRestantes, podePassar, motivoAcima, regra: disp.regra,
  });
  return {
    ...base,
    ...volta,
    marcado: trancaDia > hojeDia,
    fimNovoDia: fim && volta.dias != null ? somarDias(fim, volta.dias) : null,
  };
}

// O mesmo para mudar a volta de um contrato já trancado. Os dias que restam
// são os do limite menos as pausas encerradas: a pausa aberta é a que muda.
export function planoDaVolta({ contrato, voltaTipo = VOLTA.DATA, voltaDia = null, hojeDia, podePassar = false, motivoAcima = '' } = {}) {
  const regra = regraDoContrato(contrato);
  const trancaDia = diaDoInstante(contrato?.pausedAt);
  const restante = regra.maxDias == null ? null : Math.max(0, regra.maxDias - (Number(contrato?.pausedDaysTotal) || 0));
  // As vezes já contam esta pausa: mudar a volta não usa vez nova.
  const volta = conferirVolta({ trancaDia, voltaTipo, voltaDia, hojeDia, restante, vezesRestantes: null, podePassar, motivoAcima, regra });
  const fim = fimDia(contrato);
  return { ...volta, regra, trancaDia, diasRestantes: restante, fimNovoDia: fim && volta.dias != null ? somarDias(fim, volta.dias) : null };
}

// --- O contato do dia da volta ---------------------------------------------

// O dono do lead recebe "Contato hoje" na Meta no dia da volta, às 9h, quando
// o lead não tem outro próximo contato marcado.
export function contatoDaVolta(lead, voltaDia) {
  if (!diaValido(voltaDia) || getSafeDateOrNull(lead?.nextFollowUp)) return {};
  const date = instanteDeBrasilia(voltaDia, HORA_DO_CONTATO);
  return date ? buildSchedulePatch({ typeLabel: 'Mensagem', date, note: NOTA_DA_VOLTA }) : {};
}

export const ehContatoDaVolta = (lead) => Boolean(getSafeDateOrNull(lead?.nextFollowUp))
  && lead?.nextFollowUpNote === NOTA_DA_VOLTA && lead?.nextFollowUpType === 'Mensagem';

// O contato da volta acompanha a data nova; sem ele, nada.
export function contatoMovido(lead, voltaDia) {
  if (!ehContatoDaVolta(lead) || !diaValido(voltaDia)) return {};
  const date = instanteDeBrasilia(voltaDia, HORA_DO_CONTATO);
  return date ? { nextFollowUp: date } : {};
}

// O contato da volta que ainda não chegou sai (desfazer, desmarcar, voltar
// antes da data). O de hoje ou o que já passou fica: é tarefa da Meta.
export function contatoLimpo(lead, agora = new Date()) {
  const quando = getSafeDateOrNull(lead?.nextFollowUp);
  if (!ehContatoDaVolta(lead) || !quando || diaDoInstante(quando) <= diaDoInstante(agora)) return {};
  return { nextFollowUp: null, nextFollowUpType: null, nextFollowUpNote: null, nextFollowUpOwnerId: null, nextFollowUpOwnerName: null };
}

// --- Os textos ---------------------------------------------------------------

// O que vai depois do texto de sempre do trancamento (o contractEventOf lê o
// plano até o " — " e não muda).
export function voltaFrase({ voltaTipo, voltaDia }) {
  if (!diaValido(voltaDia)) return ' Sem data de volta.';
  return voltaTipo === VOLTA.LIMITE
    ? ` Sem data de volta: volta sozinho em ${ddmmaaaa(voltaDia)}, no fim do limite.`
    : ` Volta marcada para ${ddmmaaaa(voltaDia)}.`;
}

const semPonto = (t) => String(t || '').trim().replace(/[.\s]+$/, '');
const obsFrase = (obs) => (semPonto(obs) ? ` Observação: ${semPonto(obs)}.` : '');
const adiadasFrase = (n, dias) => (n > 0 && dias > 0
  ? ` ${plural(n, 'parcela em aberto adiada', 'parcelas em aberto adiadas')} em ${diasTexto(dias)}.`
  : n > 0 ? ` ${plural(n, 'parcela em aberto anda', 'parcelas em aberto andam')} pelos dias trancados, na volta.` : '');
const acimaFrase = (motivo) => (semPonto(motivo) ? ` Acima do limite de trancamento: ${semPonto(motivo)}.` : '');

// --- As gravações ------------------------------------------------------------

// Trancar (ou marcar para uma data futura). `plano` é o planoDoTrancamento já
// sem problema. `parcelas` são as parcelas em aberto do contrato a partir do
// dia do trancamento (parcelasParaAdiar), adiadas só com `adiar`. `quando` é o
// instante do dia do trancamento (meia-noite), que o navegador e o servidor
// calculam cada um do seu jeito.
export function montarTrancamento({
  contrato, lead, plano, trancaDia, quando, motivo, obs = '', adiar = false, parcelas = [],
  role = 'current', motivoAcima = '', por = null, proximo = null, agora = new Date(),
}) {
  const planName = contrato?.planName || lead?.currentPlanName || null;
  const ids = adiar ? (parcelas || []).map((t) => t.id) : [];
  const diasAdiados = adiar && plano.dias != null ? plano.dias : 0;
  const adiamento = ids.length ? { dias: diasAdiados, ids } : null;
  const titulosAdiados = adiamento ? trocasDasParcelas(parcelas, ids, diasAdiados) : [];
  const contato = contatoDaVolta(lead, plano.voltaDia);
  const nota = String(obs || '').trim() || null;
  const acima = plano.acimaDias > 0 || plano.acimaVezes ? acimaFrase(motivoAcima) : '';
  const cauda = `${voltaFrase(plano)}${obsFrase(nota)}${adiadasFrase(ids.length, diasAdiados)}${acima}`;
  const comO = (built) => comProximo(built, { contrato, proximo, lead, fimPrevistoDia: plano.fimNovoDia, agora });

  if (plano.marcado) {
    return comO({
      marcado: true,
      contractPatch: {
        trancaMarcadaDia: trancaDia,
        trancaMarcada: {
          voltaDia: plano.voltaDia, voltaTipo: plano.voltaTipo, motivo: motivo || null, obs: nota,
          acimaMotivo: acima ? semPonto(motivoAcima) : null, porId: por?.id ?? null, porNome: por?.name ?? null,
        },
        adiamento,
      },
      leadPatch: contato,
      titulosAdiados,
      interactionText: `Trancamento marcado para ${ddmmaaaa(trancaDia)}${planName ? ` — Plano ${planName}` : ''}${motivo ? ` — ${motivo}` : ''}.${cauda}`,
    });
  }
  const built = buildContractPause({ planName, pausedAt: quando, reason: motivo, role, contract: contrato });
  return comO({
    marcado: false,
    contractPatch: {
      ...built.contractPatch, voltaDia: plano.voltaDia, voltaTipo: plano.voltaTipo,
      pauseNote: nota, adiamento, ...LIMPA_MARCADO,
    },
    leadPatch: { ...built.leadPatch, ...contato },
    titulosAdiados,
    interactionText: `${built.interactionText}${cauda}`,
  });
}

// O trancamento marcado que começa no dia (a volta automática do servidor).
export function iniciarMarcado({ contrato, lead, quando, role = 'current', proximo = null, agora = new Date(), relogio = RELOGIO_DA_TELA }) {
  const m = contrato?.trancaMarcada || {};
  const planName = contrato?.planName || lead?.currentPlanName || null;
  const built = buildContractPause({ planName, pausedAt: quando, reason: m.motivo || null, role, contract: contrato });
  const fim = relogio.dia(contrato?.endsAt);
  const dias = diaValido(m.voltaDia) ? diasEntre(contrato.trancaMarcadaDia, m.voltaDia) : null;
  return comProximo({
    contractPatch: {
      ...built.contractPatch, voltaDia: m.voltaDia || null, voltaTipo: m.voltaTipo || null,
      pauseNote: m.obs || null, adiamento: contrato?.adiamento || null, ...LIMPA_MARCADO,
    },
    leadPatch: built.leadPatch,
    interactionText: `${built.interactionText}${voltaFrase(m)} Trancamento marcado antes, começou na data.`,
  }, { contrato, proximo, lead, fimPrevistoDia: fim && dias != null ? somarDias(fim, dias) : null, agora, relogio });
}

// Reativar (na tela ou sozinho na volta). As parcelas adiadas andam a
// diferença entre os dias parados e os adiados. `ajustarParcelas` falso deixa
// as parcelas como estão (quem reativa sem a permissão de trocar vencimento).
export function montarReativacao({ contrato, lead, quando, role = 'current', titulos = [], automatico = false, ajustarParcelas = true, agora = new Date(), proximo = null, relogio = RELOGIO_DA_TELA }) {
  const built = buildContractResume({ contract: contrato, resumedAt: quando, role });
  const titulosAdiados = ajustarParcelas ? ajusteDoAdiamento(contrato?.adiamento, titulos, built.pausedDays) : [];
  const contato = automatico ? {} : contatoLimpo(lead, agora);
  const parcelas = titulosAdiados.length
    ? ` ${plural(titulosAdiados.length, 'parcela adiada ajustada', 'parcelas adiadas ajustadas')} aos dias trancados.` : '';
  return comProximo({
    pausedDays: built.pausedDays,
    newEndsAt: built.newEndsAt,
    contractPatch: { ...built.contractPatch, ...LIMPA_PAUSA },
    leadPatch: { ...built.leadPatch, ...contato },
    titulosAdiados,
    interactionText: `${built.interactionText}${automatico ? ' Voltou sozinho na data marcada.' : ''}${parcelas}`,
  }, { contrato, proximo, lead, fimPrevistoDia: relogio.dia(built.newEndsAt), acabou: true, agora, relogio });
}

// Desfazer (só o gestor): o contrato volta como se não tivesse trancado. Os
// dias e a vez não contam, o fim não anda e as parcelas adiadas voltam.
export function montarDesfazer({ contrato, lead, motivo, role = 'current', titulos = [], agora = new Date(), proximo = null }) {
  const planName = contrato?.planName || lead?.currentPlanName || null;
  const titulosAdiados = ajusteDoAdiamento(contrato?.adiamento, titulos, 0);
  const desde = diaDoInstante(contrato?.pausedAt);
  return comProximo({
    contractPatch: { status: CONTRACT_STATUS.ATIVO, pausedAt: null, pauseReason: null, ...LIMPA_PAUSA },
    leadPatch: {
      ...(role === 'inUse'
        ? { inUseContractStatus: CONTRACT_STATUS.ATIVO }
        : { currentContractStatus: CONTRACT_STATUS.ATIVO }),
      ...contatoLimpo(lead, agora),
    },
    titulosAdiados,
    interactionText: `Trancamento desfeito${planName ? ` — Plano ${planName}` : ''}. O trancamento de ${ddmmaaaa(desde)} não conta: a vigência e o limite ficam como antes.${titulosAdiados.length ? ` ${plural(titulosAdiados.length, 'parcela voltou', 'parcelas voltaram')} à data de antes.` : ''} Motivo: ${semPonto(motivo)}.`,
  }, { contrato, proximo, lead, fimPrevistoDia: fimDia(contrato), desfazer: true, acabou: true, agora });
}

// Mudar a volta de um contrato trancado. As parcelas adiadas acompanham a data
// nova; o contato da volta também.
export function montarVoltaMudada({ contrato, lead, plano, titulos = [], ajustarParcelas = true, motivoAcima = '', proximo = null, agora = new Date() }) {
  const planName = contrato?.planName || lead?.currentPlanName || null;
  const ad = contrato?.adiamento;
  const diasNovos = plano.dias != null ? plano.dias : 0;
  const titulosAdiados = ajustarParcelas && ad ? ajusteDoAdiamento(ad, titulos, diasNovos) : [];
  const antes = contrato?.voltaDia ? ddmmaaaa(contrato.voltaDia) : 'sem data';
  const depois = plano.voltaDia ? ddmmaaaa(plano.voltaDia) : 'sem data';
  const acima = plano.acimaDias > 0 ? acimaFrase(motivoAcima) : '';
  return comProximo({
    contractPatch: {
      voltaDia: plano.voltaDia, voltaTipo: plano.voltaTipo,
      ...(ad && ajustarParcelas ? { adiamento: { ...ad, dias: diasNovos } } : {}),
    },
    leadPatch: !plano.voltaDia ? contatoLimpo(lead)
      : ehContatoDaVolta(lead) ? contatoMovido(lead, plano.voltaDia) : contatoDaVolta(lead, plano.voltaDia),
    titulosAdiados,
    interactionText: `Volta do trancamento mudada de ${antes} para ${depois}${planName ? ` — Plano ${planName}` : ''}.${titulosAdiados.length ? ` ${plural(titulosAdiados.length, 'parcela adiada acompanhou', 'parcelas adiadas acompanharam')} a data nova.` : ''}${acima}`,
  }, { contrato, proximo, lead, fimPrevistoDia: plano.fimNovoDia, agora });
}

// Desmarcar o trancamento que ainda não começou: as parcelas adiadas voltam.
export function montarDesmarcar({ contrato, lead, titulos = [], agora = new Date(), proximo = null }) {
  const planName = contrato?.planName || lead?.currentPlanName || null;
  const titulosAdiados = ajusteDoAdiamento(contrato?.adiamento, titulos, 0);
  return comProximo({
    contractPatch: { ...LIMPA_MARCADO, adiamento: null },
    leadPatch: contatoLimpo(lead, agora),
    titulosAdiados,
    interactionText: `Trancamento marcado para ${ddmmaaaa(contrato?.trancaMarcadaDia)} desmarcado${planName ? ` — Plano ${planName}` : ''}.${titulosAdiados.length ? ` ${plural(titulosAdiados.length, 'parcela voltou', 'parcelas voltaram')} à data de antes.` : ''}`,
  }, { contrato, proximo, lead, fimPrevistoDia: fimDia(contrato), desfazer: true, acabou: true, agora });
}

// --- O card ------------------------------------------------------------------

// A contagem do card do trancado com volta: "Volta em N dias".
export function contagemDaVolta(contrato, hojeDia) {
  if (contrato?.status !== CONTRACT_STATUS.TRANCADO || !diaValido(contrato?.voltaDia)) return null;
  const n = diasEntre(hojeDia, contrato.voltaDia);
  const desde = diaDoInstante(contrato.pausedAt);
  const quando = contrato.voltaTipo === VOLTA.LIMITE ? `${ddmmaaaa(contrato.voltaDia)}, no fim do limite` : ddmmaaaa(contrato.voltaDia);
  if (n <= 0) return { label: 'Volta hoje', days: 0, note: `${quando} · trancado desde ${ddmmaaaa(desde)}` };
  return { label: 'Volta em', days: n, note: `${quando} · trancado desde ${ddmmaaaa(desde)}` };
}

// A faixa do trancamento marcado, no card do contrato ativo.
export function faixaDoMarcado(contrato) {
  const dia = contrato?.trancaMarcadaDia;
  if (!diaValido(dia)) return null;
  const m = contrato.trancaMarcada || {};
  const fim = fimDia(contrato);
  const dias = diaValido(m.voltaDia) ? diasEntre(dia, m.voltaDia) : null;
  const volta = dias != null
    ? ` a ${ddmmaaaa(m.voltaDia)}, ${diasTexto(dias)}. Tranca e volta sozinho${fim ? `, e o término vai para ${ddmmaaaa(somarDias(fim, dias))}` : ''}.`
    : ', sem data de volta. Tranca sozinho no dia.';
  return { texto: `Trancamento marcado de ${ddmmaaaa(dia)}${volta}`, dia };
}


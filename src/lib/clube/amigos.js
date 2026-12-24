// O que cada amigo indicado rende no Clube de recompensas: a primeira aula, o
// plano fechado e o Pix de quem fechou 12 meses. Cada amigo conta uma vez, e só
// o cadastro novo, feito depois que o clube ligou.
//
// Puro: a api/ lê.
import { diaEmBrasilia, ddmm, diasEntre, somarDias } from '../faltosos/dias.js';
import { getSafeDateOrNull } from '../dates.js';
import { isImportedContract, neverTookEffect, recebidoPorTransferencia } from '../contracts.js';
import { AULA_STATUS, isAulaRecord } from '../aulas.js';
import { modalidadesDoContrato } from '../planos.js';
import { origemDaParcela } from '../financeiro/cobranca.js';
import { pixDaModalidade, PIX_MESES, regraValeNoDia } from './config.js';
import { idDaAula, idDoPlano, novaEntrada, PIX, TIPO } from './pontos.js';

const lista = (v) => (Array.isArray(v) ? v : []);

// O lead criado pela importação de planilha não é indicação nova (a regra do
// isImportCreatedLead, que mora num arquivo que a api/ não pode ler).
const veioDaPlanilha = (l) => Boolean(l?.importBatchId || l?.importSource) && String(l?.source ?? '').startsWith('Importação');

export function amigoConta(amigo, leadId, desde) {
  if (!amigo?.id || amigo.referredById !== leadId || amigo.id === leadId || veioDaPlanilha(amigo)) return false;
  const dia = diaEmBrasilia(amigo.createdAt);
  return Boolean(dia && desde && dia >= desde);
}

// O dia da primeira aula com "Compareceu". Visita não é aula.
export function diaDaPrimeiraAula(aulas) {
  const dias = lista(aulas).filter((a) => isAulaRecord(a) && a.status === AULA_STATUS.ATTENDED)
    .map((a) => diaEmBrasilia(a.scheduledFor)).filter(Boolean).sort();
  return dias[0] ?? null;
}

// O dia do primeiro pagamento da venda deste contrato, ou null. Parcela trazida
// da Next Fit e cobrança avulsa não são o pagamento do plano.
function diaDoPagamento(contrato, titulos) {
  const dias = lista(titulos)
    .filter((t) => t?.contratoId === contrato.id && t.status === 'pago' && origemDaParcela(t) === 'venda' && t.recebimento?.data)
    .map((t) => t.recebimento.data).sort();
  return dias[0] ?? null;
}

// As vendas do amigo que valem, da primeira paga para a última. Fica de fora a
// importada, a renovação, a que veio por transferência, a que nunca valeu e a
// cancelada antes do fim do prazo do Pix. O prazo é o do dia em que o amigo
// pagou: `prometidas` traz o que já foi gravado ({ contratoId, pagoEm, liberaEm }),
// para o prazo trocado depois na configuração não desfazer uma venda antiga.
export function vendasDoAmigo({ contratos, titulos, diasPix, prometidas = [] }) {
  const prazoDe = (id, pagoEm) => lista(prometidas).find((p) => p.liberaEm && p.contratoId === id && p.pagoEm === pagoEm)?.liberaEm
    ?? somarDias(pagoEm, diasPix);
  return lista(contratos)
    .filter((c) => c?.id && !isImportedContract(c) && !recebidoPorTransferencia(c) && !c.renewedFromId && !neverTookEffect(c))
    .map((contrato) => {
      const pagoEm = diaDoPagamento(contrato, titulos);
      return pagoEm ? { contrato, pagoEm, liberaEm: prazoDe(contrato.id, pagoEm) } : null;
    })
    .filter(Boolean)
    .filter(({ contrato, liberaEm }) => {
      const cancelado = contrato.status === 'cancelado' ? diaEmBrasilia(contrato.cancelledAt) : null;
      return contrato.status !== 'cancelado' || Boolean(cancelado && cancelado >= liberaEm);
    })
    .sort((a, b) => (a.pagoEm < b.pagoEm ? -1 : a.pagoEm > b.pagoEm ? 1 : String(a.contrato.id).localeCompare(String(b.contrato.id))));
}

// A modalidade de maior Pix do contrato: { id, nome, centavos } ou null. O Pix
// ligado depois do pagamento não vale para ele.
export function pixDoContrato({ contrato, plano, modalidades, config, pagoEm }) {
  if (!(Number(contrato?.durationMonths) >= PIX_MESES)) return null;
  const porId = new Map(lista(modalidades).map((m) => [m.id, m]));
  return modalidadesDoContrato(contrato, plano).map((id) => porId.get(id)).filter(Boolean)
    .map((m) => ({ id: m.id, nome: String(m.name ?? '').trim(), ...pixDaModalidade(config, m) }))
    .filter((p) => p.ligado && p.centavos > 0 && regraValeNoDia(p, pagoEm))
    .sort((a, b) => b.centavos - a.centavos)[0] ?? null;
}

// O que aconteceu com um amigo, já em dias.
export function fatosDoAmigo({ aulas, contratos, titulos, planos, modalidades, config, prometidas }) {
  const vendas = vendasDoAmigo({ contratos, titulos, diasPix: config.prazos.diasPix, prometidas });
  const porPlano = new Map(lista(planos).map((p) => [p.id, p]));
  let pix = null;
  for (const v of vendas) {
    const p = pixDoContrato({ contrato: v.contrato, plano: porPlano.get(v.contrato.planId), modalidades, config, pagoEm: v.pagoEm });
    if (p) { pix = { ...p, meses: Number(v.contrato.durationMonths), contratoId: v.contrato.id, pagoEm: v.pagoEm, liberaEm: v.liberaEm }; break; }
  }
  const venda = vendas[0] ?? null;
  return {
    aulaEm: diaDaPrimeiraAula(aulas),
    plano: venda ? { contratoId: venda.contrato.id, pagoEm: venda.pagoEm, liberaEm: venda.liberaEm, meses: Number(venda.contrato.durationMonths) || null } : null,
    pix,
    // As vendas que continuam valendo, para não cancelar um Pix prometido só
    // porque o valor mudou na configuração.
    vendas: vendas.map((v) => v.contrato.id),
  };
}

// O acerto dos pontos de um amigo contra o que já foi gravado. O fato que
// chegou cria a entrada; o que foi desfeito tira a entrada que ninguém gastou.
// O que já foi gasto fica, e a mudança de valor na configuração não mexe no que
// já entrou. O amigo que passou para outra pessoa leva a entrada que ninguém
// gastou (`passar`); a gasta fica com quem gastou, porque cada amigo rende uma vez.
const deOutro = (doc, leadId) => Boolean(doc?.leadId) && doc.leadId !== leadId;

export function acertoDoAmigo({ leadId, amigo, nome, fatos, config, gravados = {} }) {
  const criar = [];
  const tirar = [];
  const passar = [];
  const um = (id, dia, regra, tipo, mais = {}) => {
    const ja = gravados[id];
    if (!ja) {
      if (!regra.ligada || !regraValeNoDia(regra, dia)) return;
      criar.push({ id, dados: { ...novaEntrada({ tipo, leadId, pontos: regra.pontos, dia, meses: config.prazos.meses, amigoId: amigo.id, amigoNome: nome }), ...mais } });
    } else if (ja.restam === ja.pontos) {
      if (!dia) tirar.push(id);
      else if (deOutro(ja, leadId)) passar.push(id);
    }
  };
  um(idDaAula(amigo.id), fatos.aulaEm, config.ganhos.primeiraAula, TIPO.AULA);
  um(idDoPlano(amigo.id), fatos.plano?.pagoEm ?? null, config.ganhos.fechouPlano, TIPO.PLANO,
    { contratoId: fatos.plano?.contratoId ?? null, liberaEm: fatos.plano?.liberaEm ?? null });
  return { criar, tirar, passar };
}

// O Pix deste amigo: { criar }, { passar: true }, { cancelar: true } ou null. O pago nunca muda, e
// o prometido só cai quando a venda dele cai: desligar o Pix ou mudar o valor
// vale para os próximos. O cancelado volta quando o amigo paga de novo.
export function acertoDoPix({ leadId, leadNome, amigo, nome, fatos, gravado = null }) {
  const p = fatos.pix;
  if (gravado?.status === PIX.PAGO) return null;
  if (gravado?.status === PIX.A_PAGAR && fatos.vendas.includes(gravado.contratoId)) return deOutro(gravado, leadId) ? { passar: true } : null;
  if (!p) return gravado?.status === PIX.A_PAGAR ? { cancelar: true } : null;
  return {
    criar: {
      leadId, leadNome, amigoId: amigo.id, amigoNome: nome, valorCentavos: p.centavos, modalidadeId: p.id, modalidadeNome: p.nome,
      contratoId: p.contratoId, meses: p.meses, pagoPeloAmigoEm: p.pagoEm, liberaEm: p.liberaEm, status: PIX.A_PAGAR, pagoEm: null, pagoPorId: null, pagoPorNome: null,
    },
  };
}

// O que já foi prometido para este amigo, com o prazo de quando ele pagou.
export function prometidasDe({ plano, pix }) {
  return [
    plano?.contratoId && { contratoId: plano.contratoId, pagoEm: plano.dia, liberaEm: plano.liberaEm },
    pix?.contratoId && { contratoId: pix.contratoId, pagoEm: pix.pagoPeloAmigoEm, liberaEm: pix.liberaEm },
  ].filter(Boolean);
}

// O Pix a pagar ainda vale: o amigo continua sendo indicação de quem vai
// receber, e a venda dele não foi desfeita.
export const pixAindaVale = ({ pix, amigo, fatos }) => Boolean(amigo) && amigo.referredById === pix.leadId && fatos.vendas.includes(pix.contratoId);

// O cartão do amigo no app: quanto andou, a frase e o Pix. Do amigo só sai o
// nome curto.
export function cartaoDoAmigo({ amigo, nome, fatos, pix = null, hojeDia, leadId = null }) {
  const cadastro = diaEmBrasilia(amigo.createdAt);
  const passo = fatos.plano ? 2 : fatos.aulaEm ? 1 : 0;
  let linha;
  if (passo === 2) {
    linha = fatos.pix ? `Fechou o plano de ${fatos.pix.meses} meses de ${fatos.pix.nome}.` : 'Fechou um plano.';
  } else if (passo === 1) {
    linha = `Fez a primeira aula no dia ${ddmm(fatos.aulaEm)}.`;
  } else {
    const novo = diasEntre(cadastro, hojeDia) <= 7;
    linha = `Cadastrou no dia ${ddmm(cadastro)}.${novo ? ' A academia vai chamar.' : ''}`;
  }
  const vale = pix && pix.status !== PIX.CANCELADO && !(leadId && deOutro(pix, leadId));
  return {
    id: amigo.id,
    nome: nome || 'Amigo',
    passo,
    linha,
    desde: cadastro,
    pix: vale ? { centavos: pix.valorCentavos, status: pix.status, liberaEm: pix.liberaEm, pagoEm: pix.pagoEm ?? null } : null,
  };
}

// O amigo criado depois, primeiro.
export const maisNovoPrimeiro = (a, b) => (getSafeDateOrNull(b?.createdAt)?.getTime() || 0) - (getSafeDateOrNull(a?.createdAt)?.getTime() || 0);

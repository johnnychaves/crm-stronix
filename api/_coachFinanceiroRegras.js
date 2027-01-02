// O financeiro do aluno no app do STRONIX Coach: o contrato que vale, as
// parcelas em aberto e as pagas. Puro: recebe o que o _coachFinanceiroDados.js
// leu e devolve a resposta da ação coach-financeiro (rotas no _coachFinanceiro.js).
// Proposta aprovada pelo Johnny em 18/12/2026: https://claude.ai/artifact/DCyAJZpaKUnAsFhNh9MhpY
// Com o plano recorrente (STRONIX Pay), vai junto a cobrança no cartão.
// O que nunca sai: CPF, telefone, quem recebeu, motivos, taxa da maquininha,
// autorização e NSU do cartão. O Coach não guarda nada disso: pede a cada abertura.
import { CONTRACT_STATUS, deriveContractStatus } from '../src/lib/contracts.js';
import { getSafeDateOrNull } from '../src/lib/dates.js';
import { modalidadesDoContrato } from '../src/lib/planos.js';
import { adicionaisDoContrato } from '../src/lib/adicionais.js';
import { trancamentoDisponivel } from '../src/lib/contratosRegras.js';
import {
  STATUS_TITULO, diasDeAtraso, hojeEmBrasilia, situacaoDoTitulo, somarMeses, tituloLegivel, totalRecebidoCentavos,
} from '../src/lib/financeiro/titulos.js';
import { ehFit } from '../src/lib/financeiro/fit.js';
import { acrescimoDe } from '../src/lib/financeiro/acrescimo.js';
import { configFinanceiro } from '../src/lib/financeiro/config.js';
import { STATUS_COMPROVANTE, linkDoComprovante } from '../src/lib/financeiro/comprovante.js';
import { STATUS as STATUS_ASSINATURA, termosMudaram } from '../src/lib/contratoModelos/assinatura.js';
import { normalizarBlocos } from '../src/lib/contratoModelos/documento.js';
import { linkDaParcela } from '../src/lib/mensagens/publico.js';
import { cobrancaParaOApp, vaiNoCartao } from '../src/lib/pay/recorrencia.js';
import { enderecoDaAcademia } from '../src/lib/tenantSlug.js';
import { enderecoDoProdutoDe } from '../src/lib/produto.js';
import { contratoEmUsoDe } from './_coachAlunos.js';
import { diaDeBrasilia, isoDoDia } from './_horarioDeBrasilia.js';

// As pagas dos últimos 12 meses, pela data do recebimento (Johnny, 18/12/2026).
export const PAGAS_MESES = 12;
// O link de assinatura vale 7 dias (LINK_DIAS da assinatura).
const LINK_MS = 7 * 24 * 60 * 60 * 1000;

const texto = (v) => (typeof v === 'string' && v.trim() ? v.trim() : null);
const inteiro = (v) => (Number.isFinite(Number(v)) ? Math.round(Number(v)) : 0);
const centavosDeReais = (v) => (Number.isFinite(Number(v)) ? Math.round(Number(v) * 100) : null);
const diaIso = (v) => {
  const d = getSafeDateOrNull(v);
  return d ? isoDoDia(diaDeBrasilia(d)) : null;
};
const instanteIso = (v) => {
  const d = getSafeDateOrNull(v);
  return d ? d.toISOString() : null;
};

// O nome da parcela como o aluno lê: "Parcela 2 de 10", "Entrada"; a avulsa
// pela descrição ("Camiseta da academia").
export const nomeDaParcela = (t) => (t?.contratoId ? tituloLegivel(t.rotulo) : texto(t?.descricao) || tituloLegivel(t?.rotulo));

// A assinatura do contrato no app: assinada (o "Ver" abre o texto pela ação
// coach-financeiro-contrato), esperando o aluno (com o link, que é dele) ou nada.
export function assinaturaDoContrato(contrato, { tenantId, tenant, agora }) {
  const r = contrato?.assinatura;
  if (!r || typeof r !== 'object') return null;
  if (r.assinadoId) return { assinada: true, em: instanteIso(r.assinadoEm) };
  if (r.ultimoId && r.ultimoStatus === STATUS_ASSINATURA.ENVIADO) {
    const enviado = getSafeDateOrNull(r.enviadoEm);
    // O contrato corrigido depois do envio: o link não abre mais (409 `mudou`).
    const valendo = enviado && agora.getTime() - enviado.getTime() <= LINK_MS && !termosMudaram(r.ultimosTermos, contrato);
    const link = valendo ? `${enderecoDoProdutoDe(tenant)}/assinar/${enderecoDaAcademia(tenantId)}/${r.ultimoId}` : null;
    return { assinada: false, link };
  }
  return null;
}

function contratoParaOApp(contrato, { planos, modalidades, agora, tenantId, tenant }) {
  const plano = contrato.planId ? planos.get(contrato.planId) || null : null;
  const status = deriveContractStatus(contrato, agora);
  const tranca = trancamentoDisponivel(contrato, agora);
  return {
    id: contrato.id,
    plano: texto(plano?.name) || texto(contrato.planName),
    modalidades: modalidadesDoContrato(contrato, plano).map((id) => texto(modalidades.get(id)?.name)).filter(Boolean),
    status,
    inicio: diaIso(contrato.startsAt),
    fim: diaIso(contrato.endsAt),
    valorCentavos: centavosDeReais(contrato.value),
    duracaoMeses: Number.isInteger(contrato.durationMonths) ? contrato.durationMonths : null,
    adicionais: adicionaisDoContrato(contrato).map((l) => ({ nome: texto(l.nome), valorMensalCentavos: centavosDeReais(l.valorMensal) })),
    trancamento: tranca.regra.permite ? { diasRestantes: tranca.diasRestantes, vezesRestantes: tranca.vezesRestantes } : null,
    volta: status === CONTRACT_STATUS.TRANCADO && typeof contrato.voltaDia === 'string' ? contrato.voltaDia : null,
    assinatura: assinaturaDoContrato(contrato, { tenantId, tenant, agora }),
  };
}

// O comprovante válido mais novo de cada parcela paga.
function comprovantesPorTitulo(comprovantes) {
  const porId = new Map();
  for (const c of comprovantes || []) {
    if (c?.status !== STATUS_COMPROVANTE.VALIDO || !Array.isArray(c.tituloIds)) continue;
    for (const id of c.tituloIds) {
      const atual = porId.get(id);
      if (!atual || String(c.data || '') > String(atual.data || '')) porId.set(id, c);
    }
  }
  return porId;
}

// A resposta inteira da coach-financeiro. contratos, titulos e comprovantes são
// listas do aluno; planos e modalidades, mapas por id; config, o documento
// stronix_config/financeiro (ou null).
export function financeiroDoAluno({ lead, contratos, planos, modalidades, titulos, comprovantes, config, agora, tenantId, tenant }) {
  const hoje = hojeEmBrasilia(agora);
  const porId = new Map((contratos || []).filter((c) => c?.id && c.leadId === lead.id).map((c) => [c.id, c]));
  const ctx = { planos, modalidades, agora, tenantId, tenant };

  const emUso = contratoEmUsoDe(lead, agora);
  const atual = emUso.id ? porId.get(emUso.id) || null : null;
  // A renovação marcada: o último contrato, que ainda não começou.
  const proximo = atual && lead.currentContractId && lead.currentContractId !== atual.id ? porId.get(lead.currentContractId) : null;
  const renovacao = proximo && proximo.status !== CONTRACT_STATUS.CANCELADO
    ? { plano: contratoParaOApp(proximo, ctx).plano, inicio: diaIso(proximo.startsAt) }
    : null;

  const cfg = configFinanceiro(config);
  // A mensalidade do STRONIX Fit fica de fora: o app já mostra essa assinatura no
  // próprio Financeiro.
  const doAluno = (titulos || []).filter((t) => t?.id && t.leadId === lead.id && !ehFit(t));
  // A cobrança automática no cartão (STRONIX Pay, plano com recorrência).
  const { noCartao = [], ...cobranca } = (atual && cobrancaParaOApp({ contrato: atual, titulos: doAluno, hoje, fimDia: diaIso(atual.endsAt) })) || {};
  const sozinhas = new Set(noCartao);
  // Com o STRONIX Pay ligado, o app paga a parcela na hora (coach-financeiro-pagar).
  const payLigado = tenant?.integrations?.pay?.ligado === true;

  const abertas = doAluno
    .filter((t) => t.status === STATUS_TITULO.ABERTO)
    .sort((a, b) => String(a.vencimento).localeCompare(String(b.vencimento)) || inteiro(a.ordem) - inteiro(b.ordem))
    .map((t) => {
      const vencida = situacaoDoTitulo(t, hoje) === 'vencido';
      // A que vai no cartão é cobrada pelo valor dela, sem multa nem juros.
      const a = vencida && !sozinhas.has(t.id) ? acrescimoDe({ valorCentavos: t.valorCentavos, vencimento: t.vencimento, hoje, config: cfg }) : null;
      return {
        id: t.id,
        nome: nomeDaParcela(t),
        vencimento: t.vencimento,
        valorCentavos: inteiro(t.valorCentavos),
        multaCentavos: a?.multaCentavos ?? 0,
        jurosCentavos: a?.jurosCentavos ?? 0,
        vencida,
        diasDeAtraso: diasDeAtraso(t, hoje),
        pagar: linkDaParcela(t.pagamentoLink, hoje),
        podePagar: payLigado && !vaiNoCartao(t, porId.get(t.contratoId)),
        noCartao: sozinhas.has(t.id),
      };
    });

  const desde = somarMeses(hoje, -PAGAS_MESES);
  const comprovantePor = comprovantesPorTitulo((comprovantes || []).filter((c) => c?.leadId === lead.id));
  const pagas = doAluno
    .filter((t) => t.status === STATUS_TITULO.PAGO && typeof t.recebimento?.data === 'string' && t.recebimento.data >= desde)
    .sort((a, b) => b.recebimento.data.localeCompare(a.recebimento.data) || inteiro(b.ordem) - inteiro(a.ordem))
    .map((t) => {
      const r = t.recebimento;
      const c = comprovantePor.get(t.id);
      return {
        id: t.id,
        nome: nomeDaParcela(t),
        vencimento: t.vencimento,
        pagoEm: r.data,
        valorCentavos: totalRecebidoCentavos(r) || inteiro(t.valorCentavos),
        forma: texto(r.forma),
        vezesCartao: Number.isInteger(r.vezesCartao) ? r.vezesCartao : null,
        comprovante: c ? { codigo: texto(c.codigo), link: linkDoComprovante(tenantId, c.id, tenant) } : null,
      };
    });

  const vencidas = abertas.filter((p) => p.vencida);
  return {
    geradoEm: agora.toISOString(),
    hoje,
    contrato: atual ? contratoParaOApp(atual, ctx) : null,
    renovacao,
    cobranca: cobranca.situacao ? cobranca : null,
    abertas,
    pagas,
    totais: {
      abertoCentavos: abertas.reduce((s, p) => s + p.valorCentavos, 0),
      vencidas: vencidas.length,
      // O que o aluno paga hoje pelas vencidas, com a multa e os juros do dia.
      vencidoHojeCentavos: vencidas.reduce((s, p) => s + p.valorCentavos + p.multaCentavos + p.jurosCentavos, 0),
    },
  };
}

// O texto do contrato assinado, como o aluno assinou. null quando a assinatura
// não é deste aluno, deste contrato ou não está assinada.
export function contratoAssinadoParaOApp(doc, { leadId, contratoId }) {
  if (!doc || doc.leadId !== leadId || doc.contratoId !== contratoId) return null;
  if (doc.status !== STATUS_ASSINATURA.ASSINADO || !doc.assinatura) return null;
  return {
    codigo: texto(doc.codigo),
    plano: texto(doc.planoNome),
    assinatura: {
      nome: texto(doc.assinatura.nome),
      papel: doc.assinatura.papel === 'responsavel' ? 'responsavel' : 'aluno',
      em: instanteIso(doc.assinatura.em),
    },
    blocos: normalizarBlocos(doc.blocos),
  };
}

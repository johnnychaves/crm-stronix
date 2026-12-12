// src/lib/financeiro/comprovante.js
// O comprovante do recebimento (Financeiro C, PR 2; spec
// 2026-12-01-financeiro-c-comprovante-acrescimo-taxa, Parte 2): a cópia que
// não muda, gravada em stronix_comprovantes na mesma transação do Receber, o
// código, o link público e a mensagem do Enviar. Nunca leva CPF, telefone nem
// endereço do aluno. Puro e sem pacote: a gravação, as telas e a api/ leem daqui.
import { enderecoDoProdutoDe } from '../produto.js';
import { fmtBRL } from '../format.js';
import { enderecoDaAcademia } from '../tenantSlug.js';
import { tituloLegivel } from './titulos.js';

export const STATUS_COMPROVANTE = Object.freeze({ VALIDO: 'valido', CANCELADO: 'cancelado' });

// As chaves do documento, na ordem da spec. A regra de stronix_comprovantes
// aceita exatamente estas (comprovantesRules.test.js).
export const CHAVES_DO_COMPROVANTE = Object.freeze([
  'tenantId', 'leadId', 'contratoId', 'codigo', 'status', 'aluno', 'plano', 'itens', 'acrescimoDispensado',
  'totalCentavos', 'forma', 'vezesCartao', 'bandeira', 'autorizacao', 'nsu', 'data', 'recebidoPorId', 'recebidoPorNome', 'tituloIds',
  'criadoEm', 'cancelamento', 'donoAuthUid',
]);

// O id automático do Firestore: 20 letras e números. É a chave do link público.
export const ID_COMPROVANTE_RE = /^[A-Za-z0-9]{20}$/;

// O id do comprovante do "Gerar comprovante": sai do título, para duas abas
// caírem no mesmo documento. O id do título já é o automático de 20 letras e
// números; o importado da Next Fit ("nf-" e o SHA-1) perde o hífen e fica com
// os 20 primeiros. Assim o id cabe no link público e o código não leva hífen.
export const idDoComprovanteGerado = (tituloId) => String(tituloId ?? '').replace(/[^A-Za-z0-9]/g, '').slice(0, 20).padEnd(20, '0');
// Os tamanhos são os da regra de stronix_comprovantes.
export const NOME_MAX = 120;
export const MOTIVO_MAX = 200;

const brl = (centavos) => fmtBRL((Number(centavos) || 0) / 100);
const num = (v) => Number(v) || 0;
const corta = (v, max = NOME_MAX) => String(v ?? '').trim().slice(0, max) || null;

// "REC-20261201-X7K2": a data do recebimento e os 4 primeiros caracteres do id.
export const codigoDoComprovante = (data, id) => `REC-${String(data || '').replace(/-/g, '')}-${String(id || '').slice(0, 4).toUpperCase()}`;

// O endereço oficial, igual para todas as academias (ver zapIntegration.js).
// tenantModules diz o produto e, com ele, o domínio (produto.js).
export const linkDoComprovante = (tenantId, id, tenantModules) => `${enderecoDoProdutoDe(tenantModules)}/c/${enderecoDaAcademia(tenantId)}/${id}`;

// Uma linha do comprovante: o título lido e o que a distribuição pagou nele.
export const itemDoComprovante = (titulo, { pagoCentavos, multaCentavos = 0, jurosCentavos = 0 }) => ({
  tituloId: titulo.id,
  rotulo: titulo.rotulo ?? null,
  descricao: titulo.descricao ?? null,
  vencimento: titulo.vencimento ?? null,
  valorCentavos: num(pagoCentavos),
  multaCentavos: num(multaCentavos),
  jurosCentavos: num(jurosCentavos),
});

export const totalDosItens = (itens) => (itens || []).reduce((s, i) => s + num(i.valorCentavos) + num(i.multaCentavos) + num(i.jurosCentavos), 0);

// O documento, sem o criadoEm: a hora do servidor fica com quem grava.
export function montarComprovante({
  id, tenantId, leadId, contratoId = null, aluno, plano = null, itens, forma, vezesCartao = null, bandeira = null,
  autorizacao = null, nsu = null, data, recebidoPorId = null, recebidoPorNome = null, dispensaMotivo = null, donoAuthUid = null,
}) {
  return {
    tenantId,
    leadId,
    contratoId: contratoId ?? null,
    codigo: codigoDoComprovante(data, id),
    status: STATUS_COMPROVANTE.VALIDO,
    aluno: corta(aluno) ?? '',
    plano: corta(plano),
    itens,
    acrescimoDispensado: corta(dispensaMotivo, MOTIVO_MAX) ? { motivo: corta(dispensaMotivo, MOTIVO_MAX) } : null,
    totalCentavos: totalDosItens(itens),
    forma,
    vezesCartao: vezesCartao ?? null,
    bandeira: bandeira ?? null,
    // O código de autorização e o NSU do cartão, para conferir com a maquininha.
    autorizacao: autorizacao || null,
    nsu: nsu || null,
    data,
    recebidoPorId: recebidoPorId ?? null,
    recebidoPorNome: recebidoPorNome ?? null,
    tituloIds: itens.map((i) => i.tituloId),
    cancelamento: null,
    // O dono das parcelas (o do lead), para o "Só os dele" no Financeiro ler só
    // os comprovantes da pessoa, como as parcelas. Nunca vai à página pública.
    donoAuthUid: donoAuthUid ?? null,
  };
}

// O "Gerar comprovante" de um recebimento feito antes do comprovante: um título
// só, com os dados do recebimento gravado. "Recebido por" é quem está no
// recebimento, e não quem gera.
export function comprovanteDoRecebimento({ id, tenantId, lead, plano = null, titulo }) {
  const r = titulo.recebimento || {};
  return montarComprovante({
    id,
    tenantId,
    leadId: titulo.leadId,
    contratoId: titulo.contratoId ?? null,
    aluno: lead?.name,
    plano,
    itens: [itemDoComprovante(titulo, { pagoCentavos: r.valorCentavos, multaCentavos: r.multaCentavos, jurosCentavos: r.jurosCentavos })],
    forma: r.forma,
    vezesCartao: r.vezesCartao,
    bandeira: r.bandeira,
    autorizacao: r.autorizacao ?? null,
    nsu: r.nsu ?? null,
    data: r.data,
    recebidoPorId: r.porId,
    recebidoPorNome: r.porNome,
    dispensaMotivo: r.acrescimoDispensado?.motivo || null,
    donoAuthUid: titulo.donoAuthUid ?? null,
  });
}

// O nome da linha: no contrato, "Parcela 2 de 10"; na avulsa, a descrição.
export const nomeDoItem = (item, comContrato) => (comContrato ? tituloLegivel(item.rotulo) : item.descricao || tituloLegivel(item.rotulo));

// "Cartão de crédito Visa, 3x", "Cartão de débito Elo", "Pix".
export function formaTexto({ forma, vezesCartao, bandeira }) {
  const marca = bandeira ? ` ${bandeira}` : '';
  if (forma === 'Cartão de crédito') return `${forma}${marca}, ${vezesCartao || 1}x`;
  return `${forma || 'Não informada'}${marca}`;
}

// O texto curto do Enviar. Pelo navegador, o WhatsApp e o /chamar só levam
// texto, então o aluno recebe o link.
export function mensagemDoComprovante({ primeiroNome, comprovante, link }) {
  const itens = comprovante.itens || [];
  const comContrato = Boolean(comprovante.contratoId);
  const primeiro = itens[0] || {};
  let oQue;
  if (itens.length > 1) oQue = `de ${itens.length} parcelas`;
  else if (!comContrato) oQue = `referente a ${nomeDoItem(primeiro, false)}`;
  else oQue = `${primeiro.rotulo === 'Restante' ? 'do' : 'da'} ${nomeDoItem(primeiro, true)}`;
  const doPlano = comContrato && comprovante.plano ? ` do ${comprovante.plano}` : '';
  const ola = primeiroNome ? `Olá, ${primeiroNome}!` : 'Olá!';
  return `${ola} Recebemos ${brl(comprovante.totalCentavos)} ${oQue}${doPlano}. Seu comprovante: ${link}`;
}

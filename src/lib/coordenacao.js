// A Meta diária do coordenador e do gestor no STRONIX Coach: renovações,
// vencidos e quem quer cancelar (aprovado pelo Johnny em 23/12/2026,
// https://claude.ai/artifact/ASJukkFcUtudEDYvXfWT7Q). Puro: a api/ lê este
// arquivo, então nada de pacote. O banco mora no api/_coordenacaoDados.js.
//
// O estado fica em dois mapas do lead, que só o servidor grava:
// - `pedidoCancelar`: a conversa de quem disse que quer cancelar;
// - `contatoDaCoordenacao`: o último contato da renovação ou do vencido, preso
//   ao contrato (contrato novo, conversa nova).
// O que sai da lista sai na leitura: contrato renovado, trancado ou encerrado
// na ficha tira o aluno sozinho, sem gravar nada.
import { CONTRACT_STATUS, deriveLeadContractStatus } from './contracts.js';
import { getSafeDateOrNull } from './dates.js';
import { ddmm, diaEmBrasilia, diaValido, diasEntre, somarDias } from './faltosos/dias.js';
import { CANAIS, canalTexto } from './faltosos/metaProfessor.js';
import { motivoDe, motivoServe, motivoTexto } from './motivos.js';

export const RENOVACAO_DIAS = 60;
export const ACOMPANHAR_DIAS = 90;
export const TENTATIVAS_MAX = 3;
// Conversa em que ninguém mexe há 60 dias deixa de segurar o aluno.
export const CONVERSA_VENCE_DIAS = 60;
export const CONFERE_DIAS = 15;
export const AREAS = Object.freeze(['renovacao', 'vencido', 'cancelamento']);

// `volta`: em quantos dias o aluno volta para a lista se nada mudar.
// `consultor`: o recado que vira contato na Meta do consultor do aluno.
// `gestor`: o gestor é avisado no sino.
export const RESULTADOS_DA_COORDENACAO = Object.freeze({
  renovacao: Object.freeze([
    { id: 'vai_renovar', label: 'Vai renovar', consultor: 'Vai renovar. Feche a renovação com o aluno.' },
    { id: 'pensando', label: 'Está pensando', volta: 7 },
    { id: 'nao_respondeu', label: 'Não respondeu', volta: 7 },
    { id: 'nao_quer', label: 'Não quer renovar', consultor: 'Disse que não quer renovar.', gestor: true },
  ]),
  vencido: Object.freeze([
    { id: 'vai_renovar', label: 'Vai renovar', consultor: 'Contrato vencido: vai renovar. Feche com o aluno.' },
    { id: 'pensando', label: 'Está pensando', volta: 3 },
    { id: 'nao_respondeu', label: 'Não respondeu', volta: 3 },
    { id: 'nao_quer', label: 'Não vai voltar', consultor: 'Contrato vencido: disse que não vai voltar.', gestor: true },
  ]),
  cancelamento: Object.freeze([
    { id: 'ficou', label: 'Vai ficar' },
    { id: 'pensando', label: 'Está pensando', volta: 3 },
    { id: 'nao_respondeu', label: 'Não respondeu', volta: 2 },
    { id: 'trancar', label: 'Quer trancar', consultor: 'Quer trancar. Tranque o contrato na ficha.' },
    { id: 'encerrar', label: 'Vai cancelar mesmo', consultor: 'Vai cancelar mesmo. Encerre o contrato na ficha.' },
  ]),
});
export const NOME_DA_AREA = Object.freeze({ renovacao: 'Renovação', vencido: 'Contrato vencido', cancelamento: 'Quer cancelar' });
export const resultadoDaArea = (area, id) => RESULTADOS_DA_COORDENACAO[area]?.find((r) => r.id === id) || null;

const ms = (v) => getSafeDateOrNull(v)?.getTime() ?? null;
const texto = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const VALENDO = new Set([CONTRACT_STATUS.ATIVO, CONTRACT_STATUS.A_VENCER]);
export const temContratoValendo = (lead, agora) => VALENDO.has(deriveLeadContractStatus(lead, agora));

// O fim do próximo dia útil (segunda a sexta): o prazo da primeira conversa.
export function prazoDaConversa(abertoDia) {
  let dia = somarDias(abertoDia, 1);
  while ([0, 6].includes(new Date(`${dia}T12:00:00Z`).getUTCDay())) dia = somarDias(dia, 1);
  return dia;
}

// ---- Quer cancelar -------------------------------------------------------

export function pedidoNovo({ origem, quem, motivo, observacao = '', agora, hojeDia }) {
  return {
    estado: 'aberto', abertoEm: agora, abertoDia: hojeDia, origem,
    porId: quem?.id ?? null, porNome: quem?.name ?? null,
    motivo: motivoDe(motivo) ?? motivo ?? null, observacao: texto(observacao, 500),
    tentativas: 0, voltaEm: null, confereEm: null, ultimo: null, gestor: null,
  };
}

// A conversa que vale. O professor que marca pela Meta daqui grava só no
// estado dos faltosos (o navegador não grava este mapa): esse pedido, quando é
// mais novo que a conversa do lead, abre uma nova.
export function pedidoDe(lead, estado = null) {
  const gravado = lead?.pedidoCancelar || null;
  const doProfessor = ms(estado?.querCancelarEm);
  if (doProfessor !== null && doProfessor > (ms(gravado?.abertoEm) ?? -1)) {
    return pedidoNovo({
      origem: 'professor', quem: { name: estado.querCancelarPorNome ?? null }, motivo: null,
      agora: getSafeDateOrNull(estado.querCancelarEm), hojeDia: diaEmBrasilia(new Date(doProfessor)),
    });
  }
  return gravado;
}

// Onde a conversa está:
// - conversar: hoje é dia de falar com o aluno;
// - esperando: já falou, volta no dia marcado;
// - gestor: 3 tentativas sem resposta, ou um pedido que só o gestor decide;
// - consultor: vai trancar ou encerrar, falta fazer na ficha;
// - conferindo: disse que fica, e o sistema confere se está vindo;
// - null: acabou.
export function situacaoDoPedido(pedido, { valendo, ultimaPresenca = null, hojeDia }) {
  if (!pedido?.abertoDia || !valendo) return null;
  const mexido = [pedido.abertoDia, pedido.ultimo?.dia, pedido.gestor?.dia, pedido.gestor?.resposta?.dia].filter(Boolean).sort().at(-1);
  if (pedido.estado === 'ficou') {
    if (hojeDia < pedido.confereEm) return 'conferindo';
    const veio = ultimaPresenca && ultimaPresenca >= somarDias(pedido.confereEm, -7);
    return veio || diasEntre(mexido, hojeDia) > CONVERSA_VENCE_DIAS ? null : 'conversar';
  }
  if (diasEntre(mexido, hojeDia) > CONVERSA_VENCE_DIAS) return null;
  if (pedido.estado === 'trancar' || pedido.estado === 'encerrar') return 'consultor';
  if (pedido.gestor && !pedido.gestor.resposta) return 'gestor';
  if (pedido.tentativas >= TENTATIVAS_MAX) return 'gestor';
  return pedido.voltaEm && pedido.voltaEm > hojeDia ? 'esperando' : 'conversar';
}

// Uma conversa por vez: enquanto esta corre, o aluno sai de Faltosos, Em risco,
// Renovações e Vencidos, e não recebe mensagem automática de relacionamento.
export const seguraOAluno = (situacao) => Boolean(situacao) && situacao !== 'conferindo';
export function emConversaDeCancelar(lead, { estado = null, agora = new Date(), hojeDia = diaEmBrasilia(agora) } = {}) {
  const pedido = pedidoDe(lead, estado);
  if (!pedido) return false;
  return seguraOAluno(situacaoDoPedido(pedido, {
    valendo: temContratoValendo(lead, agora), ultimaPresenca: lead?.presenca?.ultimoDia ?? null, hojeDia,
  }));
}

// O motivo que o aluno já disse no Quer cancelar, enquanto a conversa corre: a
// janela de cancelar o contrato já abre com ele. A frase só vem no "Outro".
export function motivoJaDito(lead, agora = new Date()) {
  const pedido = lead?.pedidoCancelar;
  if (!motivoDe(pedido?.motivo) || !emConversaDeCancelar(lead, { agora })) return null;
  const motivo = motivoDe(pedido.motivo);
  return { motivo, frase: motivo === 'outro' ? texto(pedido.observacao, 500) : '' };
}

// Ninguém da coordenação falou até o fim do próximo dia útil.
export const passouDoPrazo = (pedido, situacao, hojeDia) => situacao === 'conversar' && !pedido.ultimo
  && pedido.estado === 'aberto' && !pedido.gestor && hojeDia > prazoDaConversa(pedido.abertoDia);

export function podeMarcarPedido(lead, { estado = null, agora, hojeDia }) {
  if (!temContratoValendo(lead, agora)) return 'semContrato';
  return emConversaDeCancelar(lead, { estado, agora, hojeDia }) ? 'jaAberto' : null;
}

// ---- Renovação e vencido -------------------------------------------------

// { area, faltam, fimDia, contratoId } ou null. O fim do contrato é o do
// último: quem já renovou tem o fim novo e não aparece.
export function vencimentoDe(lead, { agora, hojeDia, tolerancia }) {
  if (!lead || lead.renewalDeclined || !lead.currentContractId) return null;
  const fim = getSafeDateOrNull(lead.currentContractEndsAt);
  if (!fim) return null;
  const status = deriveLeadContractStatus(lead, agora);
  const fimDia = diaEmBrasilia(fim);
  const faltam = diasEntre(hojeDia, fimDia);
  const base = { faltam, fimDia, contratoId: lead.currentContractId };
  if (status === CONTRACT_STATUS.VENCIDO) return faltam >= -tolerancia ? { area: 'vencido', ...base } : null;
  if (!VALENDO.has(status) || faltam < 0 || faltam > ACOMPANHAR_DIAS) return null;
  // Com um contrato em uso antes do último, o último já é a renovação.
  if (lead.inUseContractId) return null;
  // Renova sozinho no cartão (STRONIX Pay): só volta à lista se vencer sem renovar.
  if (lead.renovacaoAutomatica && lead.renovacaoAutomatica === lead.currentContractId) return null;
  return { area: faltam > RENOVACAO_DIAS ? 'depois' : 'renovacao', ...base };
}

// O contato gravado, só quando é deste contrato e desta lista.
export const contatoDoVencimento = (lead, v) => {
  const c = lead?.contatoDaCoordenacao;
  return c && c.contratoId === v.contratoId && c.area === v.area ? c : null;
};

// Entra hoje na lista? Quem disse que não quer renovar não é chamado de novo
// quando o contrato vence.
export function chamarHoje(lead, v, hojeDia) {
  const c = lead?.contatoDaCoordenacao;
  if (!c || c.contratoId !== v.contratoId) return true;
  if (c.resultado === 'nao_quer') return false;
  if (c.area !== v.area) return true;
  return Boolean(c.voltaEm) && c.voltaEm <= hojeDia;
}

// ---- O que se grava ------------------------------------------------------

export const chaveDoVencimento = (lead, v) => [v.area, v.contratoId, ms(contatoDoVencimento(lead, v)?.em) ?? ''].join('|');
export const chaveDoPedido = (p) => ['cancelamento', ms(p.abertoEm), ms(p.ultimo?.em) ?? '', ms(p.gestor?.em) ?? '', ms(p.gestor?.resposta?.em) ?? ''].join('|');

export const canalValido = (canal) => CANAIS.some((c) => c.id === canal);
export const motivoValido = (motivo) => typeof motivo === 'string' && motivoServe('cancelar', motivo);
export const motivoDeNaoRenovar = (motivo) => typeof motivo === 'string' && motivoServe('renovar', motivo);

const ultimoDe = ({ canal, resultado, observacao, quem, agora, hojeDia }) => ({
  canal, resultado, observacao: texto(observacao, 500), dia: hojeDia, em: agora, porId: quem?.id ?? null, porNome: quem?.name ?? null,
});

export function contatoNoVencimento(lead, v, dados) {
  const r = resultadoDaArea(v.area, dados.resultado);
  return {
    area: v.area, contratoId: v.contratoId, voltaEm: r.volta ? somarDias(dados.hojeDia, r.volta) : null,
    tentativas: dados.resultado === 'nao_respondeu' ? (contatoDoVencimento(lead, v)?.tentativas || 0) + 1 : 0,
    desistiuEm: r.gestor ? dados.agora : null, ...ultimoDe(dados),
  };
}

// `pedirAoGestor`: o que a coordenação não pode oferecer sozinha (desconto,
// por exemplo). A conversa espera a resposta do gestor.
export function contatoNoPedido(pedido, dados) {
  const r = resultadoDaArea('cancelamento', dados.resultado);
  const pedir = texto(dados.pedirAoGestor, 300);
  return {
    ...pedido,
    estado: ['ficou', 'trancar', 'encerrar'].includes(r.id) ? r.id : 'aberto',
    tentativas: r.id === 'nao_respondeu' ? (pedido.tentativas || 0) + 1 : 0,
    voltaEm: r.volta ? somarDias(dados.hojeDia, r.volta) : null,
    confereEm: r.id === 'ficou' ? somarDias(dados.hojeDia, CONFERE_DIAS) : null,
    ultimo: ultimoDe(dados),
    gestor: pedir && r.id === 'pensando'
      ? { texto: pedir, dia: dados.hojeDia, em: dados.agora, porNome: dados.quem?.name ?? null, resposta: null }
      : pedido.gestor,
  };
}

// A resposta do gestor: ao pedido (sim ou não) ou às 3 tentativas (tentar de
// novo ou encerrar). Volta para a coordenação no mesmo dia, menos o encerrar.
export const DECISOES = Object.freeze({ sim: 'Pode oferecer', nao: 'Não pode', tentar: 'Tentar de novo', encerrar: 'Encerrar o contrato' });
export function decisaoDoGestor(pedido, { decisao, resposta = '', quem, agora, hojeDia }) {
  const pendente = Boolean(pedido.gestor && !pedido.gestor.resposta);
  if (!Object.hasOwn(DECISOES, decisao) || pendente !== ['sim', 'nao'].includes(decisao)) return null;
  const r = { decisao, texto: texto(resposta, 300), dia: hojeDia, em: agora, porNome: quem?.name ?? null };
  return {
    ...pedido,
    estado: decisao === 'encerrar' ? 'encerrar' : 'aberto', tentativas: 0, voltaEm: null,
    gestor: { ...(pendente ? pedido.gestor : { texto: null, dia: hojeDia, em: agora, porNome: null }), resposta: r },
  };
}

// O texto da linha na ficha: "Renovação, WhatsApp: está pensando. <obs>".
export function textoDaCoordenacao({ area, canal, resultado, observacao, motivo = null, pedirAoGestor = '' }) {
  const obs = texto(observacao, 500);
  const pedir = texto(pedirAoGestor, 300);
  const cabeca = canal
    ? `${NOME_DA_AREA[area]}, ${canalTexto(canal)}: ${resultadoDaArea(area, resultado)?.label.toLowerCase() ?? ''}.`
    : `${NOME_DA_AREA[area]}${motivo ? `: ${motivoTexto(motivo).toLowerCase()}` : ''}.`;
  return [cabeca, canal && motivo && `Motivo: ${motivoTexto(motivo).toLowerCase()}.`, obs, pedir && `Pedido ao gestor: ${pedir}`].filter(Boolean).join(' ');
}
export const textoDaDecisao = ({ decisao, resposta }) => `Quer cancelar, resposta do gestor: ${DECISOES[decisao].toLowerCase()}.${texto(resposta, 300) ? ` ${texto(resposta, 300)}` : ''}`;

// A segunda-feira da semana, gravada na linha para a lista "O que o time fez"
// ler só a semana pedida.
export function semanaDoTime(dia) {
  if (!diaValido(dia)) return null;
  return somarDias(dia, -((new Date(`${dia}T12:00:00Z`).getUTCDay() + 6) % 7));
}
export const notaDoConsultor = (r, quem, hojeDia) => `${r.consultor} (${quem?.name || 'Coordenação'}, ${ddmm(hojeDia)})`;

// As linhas do sino do gestor, uma por aluno.
export function juntarPedidos(estados, leads) {
  const porAluno = new Map(estados.map((e) => [e.id, e]));
  for (const l of leads) {
    porAluno.set(l.id, { id: l.id, querCancelarEm: l.pedidoCancelar.abertoEm, querCancelarAluno: l.name, querCancelarPorNome: l.pedidoCancelar.porNome });
  }
  return [...porAluno.values()];
}

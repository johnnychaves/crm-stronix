// Transferência de contrato e Dar dias (Registro geral, fase 2). Puro: a tela
// (TransferirContratoModal, DarDiasModal) pergunta aqui o que pode e o que
// muda, e a gravação (transferenciaWrites.js) grava o que sai daqui.
// Regras aprovadas pelo Johnny em 04/12/2026 sobre o mockup
// https://claude.ai/artifact/XmEasVoaZLuN2JVtdvo7sQ:
// - só contrato ativo ou a vencer, sem renovação marcada, sem trancamento e em
//   dia (parcela vencida barra, como no trancamento);
// - vai para um lead ou cliente cadastrado; quem não está entra antes pelo
//   Cadastrar lead;
// - passa todos os dias que restam, contando de hoje, ou só uma parte. Com
//   todos, o contrato de origem termina hoje como Transferido; com uma parte,
//   ele encurta e continua;
// - quem recebe ganha um contrato novo do mesmo plano, sem valor (fora de
//   faturamento, metas de venda e comissão), que começa hoje ou no dia
//   seguinte ao fim do contrato que ele já tem;
// - as parcelas em aberto ficam com quem passou ou, passando todos os dias,
//   passam para quem recebeu com as mesmas datas;
// - a taxa é opcional e vira uma cobrança avulsa de quem pagar;
// - Dar dias soma dias ao fim do contrato, com motivo, sem mexer nas parcelas.
import {
  CONTRACT_STATUS, buildContractCancel, buildMatriculaWrites, deriveContractStatus,
} from './contracts.js';
import { addDays, calendarDaysBetween, getSafeDateOrNull, startOfLocalDay, toDateInputValue } from './dates.js';
import { parcelasVencidas } from './trancamento.js';
import { isClientLead } from './leads.js';
import { fmtBRL } from './format.js';
import {
  centavosTexto, dataTexto, montarRegistro, mudanca, registroDaParcela,
} from './registro.js';

export const MOTIVO_TRANSFERENCIA = 'Transferência';
export const MOTIVOS_DOS_DIAS = Object.freeze(['Cortesia', 'Compensação', 'Indicação', 'Campanha', 'Outro']);
export const DIAS_SUGERIDOS = Object.freeze([7, 15, 30]);
export const DESCRICAO_DA_TAXA = 'Taxa de transferência';
// O teto de dias do Dar dias: um ano, para um erro de digitação não virar
// contrato de dez anos.
export const MAX_DIAS_DADOS = 366;
// O teto da taxa, em centavos (R$ 10.000,00).
export const MAX_TAXA_CENTAVOS = 1000000;
// Os dois problemas que só pedem um campo preenchido (a tela não os mostra
// como aviso).
export const SEM_DESTINO = 'Escolha para quem vai o contrato.';
export const SEM_MOTIVO = 'Escreva o motivo da transferência.';

const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;
const fmtDia = (d) => (getSafeDateOrNull(d) ? getSafeDateOrNull(d).toLocaleDateString('pt-BR') : '');
const primeiroNome = (nome) => (String(nome || '').trim().split(/\s+/)[0]) || 'O cliente';
const brl = (c) => fmtBRL((Number(c) || 0) / 100);

// Os dias que restam ao contrato contando de hoje: do dia de hoje ao dia do
// fim, no calendário (o mesmo "Restam" do card).
export function diasRestantes(contrato, agora = new Date()) {
  const fim = getSafeDateOrNull(contrato?.endsAt);
  if (!fim) return 0;
  return Math.max(0, calendarDaysBetween(agora, fim) || 0);
}

// O contrato que dá para mexer: o último do lead (sem renovação marcada nem
// outro em uso) e não importado sem data de fim. `estados` são os status em que
// a ação vale.
function problemaDoContrato({ contrato, lead, agora, estados, nomeDaAcao }) {
  if (!contrato?.id) return 'Contrato não encontrado.';
  if (lead?.currentContractId && contrato.id !== lead.currentContractId) {
    return `Este contrato tem uma renovação marcada. ${nomeDaAcao} só no último contrato.`;
  }
  if (!getSafeDateOrNull(contrato.endsAt)) return 'Este contrato não tem data de fim.';
  const status = deriveContractStatus(contrato, agora);
  if (!status) return 'Este contrato não tem vigência.';
  if (!estados.includes(status)) return `Contrato ${rotuloDoStatus(status)} não ${nomeDaAcao === 'Transferir' ? 'se transfere' : 'ganha dias'}.`;
  return null;
}

const ROTULOS = {
  [CONTRACT_STATUS.TRANCADO]: 'trancado',
  [CONTRACT_STATUS.CANCELADO]: 'cancelado',
  [CONTRACT_STATUS.VENCIDO]: 'vencido',
  [CONTRACT_STATUS.AGENDADO]: 'que ainda não começou',
};
const rotuloDoStatus = (s) => ROTULOS[s] || s;

// Pode transferir este contrato? null quando pode; senão, a frase da tela.
export function problemaParaTransferir({ contrato, lead, agora = new Date() }) {
  const base = problemaDoContrato({
    contrato, lead, agora, nomeDaAcao: 'Transferir', estados: [CONTRACT_STATUS.ATIVO, CONTRACT_STATUS.A_VENCER],
  });
  if (base) return base;
  if (contrato.trancaMarcadaDia) return 'Este contrato tem um trancamento marcado. Desmarque antes de transferir.';
  if (diasRestantes(contrato, agora) < 1) return 'Este contrato não tem dias para transferir.';
  return null;
}

// Pode dar dias a este contrato? Vale no ativo, a vencer, trancado e no que
// ainda não começou.
export function problemaParaDarDias({ contrato, lead, agora = new Date() }) {
  return problemaDoContrato({
    contrato, lead, agora, nomeDaAcao: 'Dar dias',
    estados: [CONTRACT_STATUS.ATIVO, CONTRACT_STATUS.A_VENCER, CONTRACT_STATUS.TRANCADO, CONTRACT_STATUS.AGENDADO],
  });
}

// Onde começa o contrato de quem recebe: hoje, ou no dia seguinte ao fim do
// contrato que ele já tem valendo (ativo, a vencer ou marcado para começar).
// Contrato trancado de quem recebe barra: o fim dele ainda anda.
export function inicioDoDestino({ destinoLead, destinoContrato, agora = new Date() }) {
  const hoje = startOfLocalDay(agora);
  if (!destinoLead?.currentContractId || !destinoContrato || destinoContrato.id !== destinoLead.currentContractId) {
    return { inicio: hoje, emendado: false, problema: null };
  }
  const status = deriveContractStatus(destinoContrato, agora);
  if (status === CONTRACT_STATUS.TRANCADO) {
    return { inicio: null, emendado: false, problema: `${primeiroNome(destinoLead.name)} tem contrato trancado. Reative antes de transferir.` };
  }
  if (status === CONTRACT_STATUS.ATIVO || status === CONTRACT_STATUS.A_VENCER || status === CONTRACT_STATUS.AGENDADO) {
    const fim = startOfLocalDay(destinoContrato.endsAt);
    if (fim && fim.getTime() >= hoje.getTime()) return { inicio: addDays(fim, 1), emendado: true, problema: null };
  }
  return { inicio: hoje, emendado: false, problema: null };
}

// As parcelas em aberto do contrato, da mais próxima para a mais distante.
export function parcelasAbertasDoContrato(titulos, contratoId) {
  return (Array.isArray(titulos) ? titulos : [])
    .filter((t) => t?.contratoId === contratoId && t.status === 'aberto')
    .sort((a, b) => (a.vencimento < b.vencimento ? -1 : a.vencimento > b.vencimento ? 1 : (a.ordem || 0) - (b.ordem || 0)));
}

// O plano da transferência, refeito a cada escolha da tela. `titulos` são as
// parcelas de quem passa (null sem o Stronix 2.0: não confere vencida nem
// passa parcela). `modo`: 'todos' ou 'parte'. `parcelas`: 'ficam' ou
// 'passam'. `taxa`: { ligada, centavos, quem: 'origem' | 'destino' }.
// `podePassarParcelas`: quem passa parcelas cancela as de quem passou, que é a
// permissão do Cancelar parcela.
export function planoDaTransferencia({
  contrato, lead, destinoLead = null, destinoContrato = null, modo = 'todos', diasParte = null,
  parcelas = 'ficam', taxa = null, motivo = '', titulos = null, titulosErro = false,
  podePassarParcelas = false, agora = new Date(),
}) {
  const hojeDia = toDateInputValue(agora);
  const restantes = diasRestantes(contrato, agora);
  const vencidas = Array.isArray(titulos) ? parcelasVencidas(titulos, hojeDia) : [];
  const abertas = Array.isArray(titulos) ? parcelasAbertasDoContrato(titulos, contrato?.id) : [];
  const saida = { restantes, vencidas, abertas, dias: null, inicio: null, fim: null, emendado: false, origemFimNovo: null };
  const com = (problema, extra = {}) => ({ ...saida, ...extra, problema });

  if (titulosErro) return com('Não deu para ler as parcelas do cliente. Feche e abra de novo.');
  if (vencidas.length) return com(`${primeiroNome(lead?.name)} tem parcela vencida. Para transferir, o contrato precisa estar em dia.`);
  const doContrato = problemaParaTransferir({ contrato, lead, agora });
  if (doContrato) return com(doContrato);

  const parte = modo === 'parte';
  const n = parte ? Number(diasParte) : restantes;
  const dias = Number.isInteger(n) ? n : null;
  const origemFimNovo = parte && dias ? addDays(contrato.endsAt, -dias) : null;
  const extra = { dias, origemFimNovo };

  if (!destinoLead?.id) return com(SEM_DESTINO, extra);
  if (destinoLead.id === lead?.id) return com('Escolha outra pessoa. O contrato já é dela.', extra);
  const destino = inicioDoDestino({ destinoLead, destinoContrato, agora });
  if (destino.problema) return com(destino.problema, extra);
  const fim = dias ? addDays(destino.inicio, dias) : null;
  const comDestino = { ...extra, inicio: destino.inicio, fim, emendado: destino.emendado };

  if (parte && (!dias || dias < 1 || dias >= restantes)) {
    return com(restantes > 1 ? `Escolha de 1 a ${restantes - 1} dias. Para passar todos, use "Todos os ${restantes} dias".` : 'Este contrato só tem 1 dia: passe todos.', comDestino);
  }
  if (!parte && parcelas === 'passam' && abertas.length && !podePassarParcelas) {
    return com('Só quem cancela parcela passa as parcelas para outra pessoa.', comDestino);
  }
  if (taxa?.ligada) {
    const c = Number(taxa.centavos);
    if (!Number.isInteger(c) || c <= 0) return com('Informe o valor da taxa.', comDestino);
    if (c > MAX_TAXA_CENTAVOS) return com(`A taxa passa do limite de ${brl(MAX_TAXA_CENTAVOS)}.`, comDestino);
    if (taxa.quem !== 'origem' && taxa.quem !== 'destino') return com('Escolha quem paga a taxa.', comDestino);
  }
  if (!String(motivo || '').trim()) return com(SEM_MOTIVO, comDestino);
  return { ...saida, ...comDestino, problema: null };
}

// A frase de baixo da janela: o que acontece, com as datas.
export function fraseDaTransferencia({ plano, contrato, lead, destinoLead, modo, parcelas, taxa, agora = new Date() }) {
  if (!plano || !plano.inicio || !plano.dias) return null;
  const de = primeiroNome(lead?.name);
  const para = primeiroNome(destinoLead?.name);
  const planName = contrato?.planName || 'Plano';
  const recebe = `${para} ganha o ${planName} de ${fmtDia(plano.inicio)} a ${fmtDia(plano.fim)} (${plural(plano.dias, 'dia', 'dias')})${plano.emendado ? ', começando no dia seguinte ao fim do contrato que já tem' : ''}, sem valor: não entra no faturamento, nas metas de venda nem na comissão.`;
  const pagador = taxa?.quem === 'destino' ? para : de;
  const taxaFrase = taxa?.ligada && Number(taxa.centavos) > 0 ? ` A taxa de ${brl(taxa.centavos)} vira uma cobrança avulsa de ${pagador}.` : '';
  const n = plano.abertas.length;
  if (modo === 'parte') {
    return `${de} continua com o contrato, que passa a terminar em ${fmtDia(plano.origemFimNovo)} (−${plural(plano.dias, 'dia', 'dias')}). ${recebe}${n ? ` As parcelas continuam com ${de}.` : ''}${taxaFrase} Fica no Registro geral das duas fichas.`;
  }
  const parcelasFrase = !n ? '' : parcelas === 'passam'
    ? ` ${n === 1 ? 'A parcela em aberto passa' : `As ${n} parcelas em aberto passam`} para ${para}, com as mesmas datas.`
    : ` ${n === 1 ? 'A parcela em aberto continua' : `As ${n} parcelas em aberto continuam`} com ${de}.`;
  return `O contrato de ${de} termina hoje, ${fmtDia(agora)}, como Transferido. ${recebe}${parcelasFrase}${taxaFrase} Fica no Registro geral das duas fichas.`;
}

// O que a transferência grava, a partir de um plano sem problema. `novoContratoId`
// é o id do contrato de quem recebe, gerado antes pela gravação. Devolve:
// - origem: { contractPatch, leadPatch, interactionText }
// - destino: { contract, leadPatch, interactionText, setStatusVenda, stampConvertedAt, stampClienteSince }
// - parcelasCanceladas: ids das parcelas de quem passou que passam
// - parcelasNovas: as mesmas parcelas para quem recebe (sem as chaves do SDK)
// - taxa: { lado: 'origem' | 'destino', valorCentavos, vencimento } ou null
// - motivoDasParcelas: o motivo do cancelamento das que passam
export function montarTransferencia({
  plano, contrato, lead, destinoLead, destinoContrato = null, modo = 'todos', parcelas = 'ficam',
  taxa = null, motivo, appUser, agora = new Date(), novoContratoId,
}) {
  if (!plano || plano.problema) throw new Error(plano?.problema || 'Transferência inválida.');
  if (!novoContratoId) throw new Error('Contrato novo sem id.');
  const dias = plano.dias;
  const parte = modo === 'parte';
  const motivoLimpo = String(motivo || '').trim();
  const planName = contrato.planName || lead?.currentPlanName || null;
  const plano$ = planName ? ` — Plano ${planName}` : '';
  const destinoNome = destinoLead?.name || null;
  const origemNome = lead?.name || null;
  const marca = { leadId: destinoLead.id, leadNome: destinoNome, contratoId: novoContratoId, dias, em: agora };

  let origem;
  if (parte) {
    origem = {
      contractPatch: {
        endsAt: plano.origemFimNovo,
        diasAjustados: (Number.isInteger(contrato.diasAjustados) ? contrato.diasAjustados : 0) - dias,
        transferencias: [...(Array.isArray(contrato.transferencias) ? contrato.transferencias : []), marca],
      },
      leadPatch: { currentContractEndsAt: plano.origemFimNovo },
      interactionText: `Dias transferidos${plano$} — ${plural(dias, 'dia', 'dias')} para ${destinoNome || 'outra pessoa'}. O término vai de ${fmtDia(contrato.endsAt)} para ${fmtDia(plano.origemFimNovo)}. Motivo: ${motivoLimpo}.`,
    };
  } else {
    const cancel = buildContractCancel({ planName, cancelledAt: agora, reason: MOTIVO_TRANSFERENCIA, note: motivoLimpo, role: 'current', contract: contrato });
    origem = {
      contractPatch: { ...cancel.contractPatch, transferidoPara: marca },
      leadPatch: cancel.leadPatch,
      interactionText: `Contrato transferido${plano$} — ${plural(dias, 'dia', 'dias')} para ${destinoNome || 'outra pessoa'}. Encerrado em ${fmtDia(agora)}. Motivo: ${motivoLimpo}.`,
    };
  }

  // O contrato de quem recebe sai do mesmo construtor da matrícula (resumo do
  // lead, bloco "em uso" quando começa depois do contrato que ele já tem,
  // limpeza dos funis de cliente), sem valor, sem duração em meses e com o fim
  // pelos dias. O dono do contrato é o dono do lead que recebe.
  const venda = buildMatriculaWrites({
    lead: destinoLead,
    plan: { id: contrato.planId || null, name: planName, value: 0, durationMonths: 0 },
    value: 0,
    startsAt: plano.inicio,
    appUser,
    mode: 'matricula',
    previousContract: destinoContrato,
    now: agora,
  });
  const regras = {};
  for (const k of ['trancamentoRegra', 'agendaRegra', 'parcelasRegra']) {
    if (k in (contrato || {})) regras[k] = contrato[k];
  }
  const novo = {
    ...venda.contract,
    value: 0,
    listValue: 0,
    durationMonths: 0,
    endsAt: plano.fim,
    closedFromUpgrade: false,
    ...regras,
    transferidoDe: { leadId: lead.id, leadNome: origemNome, contratoId: contrato.id, dias, em: agora },
  };
  const ehCliente = isClientLead(destinoLead);
  const destino = {
    contract: novo,
    leadPatch: { ...venda.leadPatch, currentContractValue: 0, currentContractEndsAt: plano.fim },
    interactionText: `Contrato recebido por transferência${plano$} — ${plural(dias, 'dia', 'dias')} de ${origemNome || 'outra pessoa'}, sem valor. Vigência de ${fmtDia(plano.inicio)} a ${fmtDia(plano.fim)}. Motivo: ${motivoLimpo}.`,
    setStatusVenda: !ehCliente,
    stampConvertedAt: !ehCliente,
    stampClienteSince: !destinoLead?.clienteSince,
  };

  const passam = !parte && parcelas === 'passam' ? plano.abertas : [];
  const parcelasNovas = passam.map((t) => ({
    rotulo: t.rotulo,
    ordem: t.ordem,
    valorCentavos: t.valorCentavos,
    vencimento: t.vencimento,
    descricao: `Transferida de ${primeiroNome(origemNome)}`.slice(0, 80),
    // A importada continua sendo da Next Fit: a nota fiscal do plano já saiu lá.
    ...(t.origem === 'nextfit' ? { origem: t.origem } : {}),
  }));
  const taxaSai = taxa?.ligada && Number(taxa.centavos) > 0
    ? { lado: taxa.quem === 'destino' ? 'destino' : 'origem', valorCentavos: Number(taxa.centavos), vencimento: toDateInputValue(agora) }
    : null;

  return {
    origem,
    destino,
    parcelasCanceladas: passam.map((t) => t.id),
    parcelasNovas,
    taxa: taxaSai,
    motivoDasParcelas: `Transferida para ${destinoNome || 'outra pessoa'}`.slice(0, 200),
  };
}

// As linhas do Registro geral da transferência: uma em cada ficha e, com a
// taxa, a cobrança na ficha de quem paga. `taxaId` é o id da cobrança.
export function registroDaTransferencia({
  montado, plano, contrato, lead, destinoLead, modo, parcelas, appUser, motivo, novoContratoId, taxaId = null, agora = new Date(),
}) {
  const dias = plano.dias;
  const planName = contrato.planName || lead?.currentPlanName || null;
  const parte = modo === 'parte';
  const n = plano.abertas.length;
  const de = lead?.name || null;
  const para = destinoLead?.name || null;
  const taxa = montado.taxa;
  const taxaTexto = taxa ? `${centavosTexto(taxa.valorCentavos)}, paga por ${taxa.lado === 'destino' ? para : de}` : null;
  const parcelasTexto = !n || parte ? null : parcelas === 'passam'
    ? `${plural(n, 'parcela passou', 'parcelas passaram')} para ${para}`
    : `${plural(n, 'parcela ficou', 'parcelas ficaram')} com ${de}`;
  const linhas = [];
  linhas.push(
    montarRegistro({
      tipo: 'contrato_transferido',
      leadId: lead?.id,
      leadNome: de,
      appUser,
      alvo: planName,
      mudancas: parte
        ? [mudanca('Fim do contrato', dataTexto(contrato.endsAt), dataTexto(plano.origemFimNovo))]
        : [mudanca('Situação', 'Ativo', 'Transferido'), mudanca('Fim do contrato', dataTexto(contrato.endsAt), dataTexto(agora))],
      linhas: [
        { rotulo: 'Para quem', valor: para },
        { rotulo: 'Dias transferidos', valor: plural(dias, 'dia', 'dias') },
        { rotulo: 'Parcelas em aberto', valor: parcelasTexto },
        { rotulo: 'Taxa de transferência', valor: taxaTexto },
      ],
      dias: -dias,
      motivo,
      contratoId: contrato.id,
      tituloIds: montado.parcelasCanceladas,
    }),
    montarRegistro({
      tipo: 'contrato_recebido',
      leadId: destinoLead?.id,
      leadNome: para,
      appUser,
      alvo: planName,
      linhas: [
        { rotulo: 'De quem', valor: de },
        { rotulo: 'Vigência', valor: `${dataTexto(plano.inicio)} a ${dataTexto(plano.fim)}` },
        { rotulo: 'Valor', valor: 'Sem valor' },
        { rotulo: 'Parcelas em aberto', valor: parcelas === 'passam' && !parte && n ? `${plural(n, 'parcela veio', 'parcelas vieram')} de ${de}` : null },
        { rotulo: 'Taxa de transferência', valor: taxaTexto },
      ],
      dias,
      motivo,
      contratoId: novoContratoId,
    }),
  );
  if (taxa && taxaId) {
    const pagador = taxa.lado === 'destino' ? destinoLead : lead;
    linhas.push(registroDaParcela({
      tipo: 'cobranca_lancada',
      lead: pagador,
      appUser,
      titulo: { id: taxaId, contratoId: null, rotulo: 'Avulsa', descricao: DESCRICAO_DA_TAXA },
      linhas: [
        { rotulo: 'Valor', valor: centavosTexto(taxa.valorCentavos) },
        { rotulo: 'Vencimento', valor: dataTexto(taxa.vencimento) },
      ],
    }));
  }
  return linhas;
}

// O Dar dias: quantos dias somar e o motivo. null quando pode.
export function problemaDosDias({ contrato, lead, dias, motivo, agora = new Date() }) {
  const doContrato = problemaParaDarDias({ contrato, lead, agora });
  if (doContrato) return doContrato;
  const n = Number(dias);
  if (!Number.isInteger(n) || n < 1) return 'Escolha quantos dias.';
  if (n > MAX_DIAS_DADOS) return `Dá para dar até ${MAX_DIAS_DADOS} dias de uma vez.`;
  if (!MOTIVOS_DOS_DIAS.includes(motivo)) return 'Escolha o motivo.';
  return null;
}

// O fim novo do contrato com os dias dados.
export const fimComDias = (contrato, dias) => addDays(contrato?.endsAt, Number(dias));

// O que o Dar dias grava. `role` 'current' grava o fim no resumo do lead.
export function montarDarDias({ contrato, lead, dias, motivo, obs = '', appUser, agora = new Date() }) {
  const problema = problemaDosDias({ contrato, lead, dias, motivo, agora });
  if (problema) throw new Error(problema);
  const n = Number(dias);
  const fim = fimComDias(contrato, n);
  const nota = String(obs || '').trim().slice(0, 200) || null;
  const planName = contrato.planName || lead?.currentPlanName || null;
  return {
    contractPatch: {
      endsAt: fim,
      diasAjustados: (Number.isInteger(contrato.diasAjustados) ? contrato.diasAjustados : 0) + n,
      diasDados: [
        ...(Array.isArray(contrato.diasDados) ? contrato.diasDados : []),
        { dias: n, motivo, obs: nota, porId: appUser?.id ?? null, porNome: appUser?.name ?? null, em: agora },
      ],
    },
    leadPatch: { currentContractEndsAt: fim },
    interactionText: `Dias de bônus${planName ? ` — Plano ${planName}` : ''} — +${plural(n, 'dia', 'dias')}, ${motivo}${nota ? ` (${nota})` : ''}. O término vai de ${fmtDia(contrato.endsAt)} para ${fmtDia(fim)}.`,
    motivoDoRegistro: [motivo, nota].filter(Boolean).join(' · '),
  };
}

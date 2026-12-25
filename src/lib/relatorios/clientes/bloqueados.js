// Clientes bloqueados: quem não deveria passar na catraca hoje, por quê e desde
// quando. Retrato de agora, só na Gestão. Os motivos:
// - inadimplência: quem a Gestão bloqueia por parcela vencida além da folga
//   (bloqueioInadimplencia.js, Johnny, 24/12/2026), também o trancado. Quem está
//   liberado por alguns dias não conta e tem a célula dele;
// - contrato não assinado depois do prazo do plano (listaDeBloqueados);
// - cartão do plano recorrente recusado até a última tentativa (STRONIX Pay,
//   Johnny, 24/12/2026). Sai quando a parcela é paga ou quando a equipe libera
//   por alguns dias;
// - Next Fit: quem veio de lá bloqueado (bloqueioNextFit.js), com a dívida de lá,
//   que não vira parcela.
// Contrato vencido não bloqueia ninguém: fica em Renovações. O relatório é o
// único lugar da lista desde 25/12/2026 (Johnny: "Tire o clientes bloqueados do
// menu lateral, eles só irão ficar nos relatórios"), por isso cada linha leva
// também o que o Liberar precisa (`devendo` e `naNextFit`). Puro.
import { indexContracts, personStatesAt } from '../../operacional/base.js';
import { vigentesMaisRecentesAt } from '../../metas/medir.js';
import { CONTRACT_STATUS, deriveContractStatus, neverTookEffect } from '../../contracts.js';
import { listaDeBloqueados } from '../../contratoModelos/assinatura.js';
import { bloqueadosNoCartao } from '../../pay/recorrencia.js';
import { bloqueadosNaNextFit } from '../../bloqueioNextFit.js';
import { ddmm, diaEmBrasilia, diaValido, diasEntre, hojeEmBrasilia, somarDias } from '../../faltosos/dias.js';
import { applyCut, cutCode, cutLabelOf, fmtDate } from '../leads/base.js';
import {
  nomesDosClientes, linhaDoCliente, passaNosFiltros, cortesDoCliente, porPlano, porConsultor, porProfessor, porNome,
  dataDoDia, celulasDoCliente, reaisDaPlanilha, COLUNAS_DO_CLIENTE, COLUNAS_DE_QUEM_CUIDA,
} from './comum.js';

export const DIAS_ANTES = 3;
export const MOTIVOS = Object.freeze({
  inadimplencia: 'Inadimplência',
  cartao: 'Cartão recusado',
  assinatura: 'Contrato não assinado',
  nextfit: 'Bloqueado na Next Fit',
});
const ORDEM = Object.keys(MOTIVOS);
const situacao = (id) => cutCode('situacao', id);
const ENTROU = situacao('entrou');
const VAO = situacao('vao-bloquear');
const SOLTOS = situacao('liberados');
const textoDoLink = (a) => (a.linkVencido ? 'Link vencido: mande de novo pela ficha' : a.abriu ? 'Abriu o link e não assinou' : 'Ainda não abriu o link');
const textoDasParcelas = (l) => (l.parcelas === 1 ? `Parcela vencida em ${ddmm(l.bloqueio.vencimento)}` : `${l.parcelas} parcelas vencidas, a mais antiga em ${ddmm(l.bloqueio.vencimento)}`);
const horaEmBrasilia = (ms) => new Intl.DateTimeFormat('pt-BR', {
  timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
}).format(new Date(ms));

/**
 * Quem tem motivo para ser bloqueado hoje ou nos próximos 3 dias, antes dos
 * filtros e sem precisar dos leads: é daqui que sai a lista de leads para ler.
 * Cada motivo tem o dia em que passa a bloquear (`desde`).
 *
 * @returns {Map<string, {leadId, contract, atraso: number, deveDesde: string|null, motivos: {tipo, desde, hora?, detalhe?}[], devendo?: object, naNextFit?: object}>} Pela pessoa.
 *   `devendo` é a linha da parcela vencida, bloqueada ou liberada por alguns dias.
 */
export function candidatosDoBloqueio({ contracts = [], assinaturas = [], inadimplentes = [], nextFit = [], veDivida = false, dono = null, now }) {
  const hoje = hojeEmBrasilia(now);
  const { byPerson } = indexContracts(contracts);
  const estados = personStatesAt(contracts, now);
  const porContrato = new Map(contracts.map((c) => [c.id, c]));
  const vigente = new Map(vigentesMaisRecentesAt(contracts, now).map((c) => [c.personKey, c]));
  const limite = somarDias(hoje, DIAS_ANTES);
  const gente = new Map();

  const pessoa = (key, leadId, contract = null) => {
    if (!gente.has(key)) {
      const lista = (byPerson.get(key) || []).filter((c) => !neverTookEffect(c));
      gente.set(key, {
        leadId, motivos: [], atraso: 0, deveDesde: null,
        // O contrato que explica a linha: o que vale, o do motivo ou o último.
        contract: vigente.get(key) || contract || lista.at(-1) || { id: key, leadId, personKey: key },
      });
    }
    return gente.get(key);
  };
  const motivo = (key, leadId, contract, novo) => {
    // Trancado não treina e não é bloqueio: aparece na Base de clientes.
    if (novo.desde > limite || estados.get(key) === 'trancado') return;
    const p = pessoa(key, leadId, contract);
    const antes = p.motivos.find((m) => m.tipo === novo.tipo);
    if (!antes) p.motivos.push(novo);
    else if (novo.desde < antes.desde) Object.assign(antes, novo);
  };

  // Contrato cancelado ou vencido não prende mais ninguém pela assinatura. O que
  // não está na lista é o do cliente de teste ou o apagado.
  const vale = (id) => {
    const c = porContrato.get(id);
    return Boolean(c) && ![CONTRACT_STATUS.CANCELADO, CONTRACT_STATUS.VENCIDO].includes(deriveContractStatus(c, now));
  };
  const envios = listaDeBloqueados(assinaturas, now.getTime(), DIAS_ANTES + 1, vale);
  [...envios.bloqueados, ...envios.vaoBloquear].forEach((a) => {
    const c = porContrato.get(a.contratoId);
    // O prazo termina na hora do envio: hoje mais tarde ainda não bloqueia.
    const ainda = a.bloqueiaEm > now.getTime();
    motivo(c.personKey, c.leadId, c, {
      tipo: 'assinatura', desde: diaEmBrasilia(new Date(a.bloqueiaEm)), hora: horaEmBrasilia(a.bloqueiaEm), ainda, detalhe: textoDoLink(a),
    });
  });

  // O cartão acaba as tentativas de manhã, depois de quem treina cedo: a
  // passagem do próprio dia não conta como entrada de bloqueado.
  const liberados = new Set(inadimplentes.filter((l) => !l.bloqueio.bloqueado).map((l) => l.lead.id));
  bloqueadosNoCartao(contracts).forEach((b) => {
    const c = porContrato.get(b.id);
    if (liberados.has(c.leadId)) return;
    motivo(c.personKey, c.leadId, c, { tipo: 'cartao', desde: b.desde, hora: '24:00', detalhe: b.motivo });
  });

  bloqueadosNaNextFit(nextFit).forEach(({ lead, bloqueio }) => {
    const p = pessoa(lead.id, lead.id);
    // Só se sabe o dia da lista: a passagem daquele mesmo dia não conta como
    // entrada de bloqueado (hora depois de qualquer passagem do dia).
    p.motivos.push({ tipo: 'nextfit', desde: bloqueio.em, hora: '24:00' });
    p.naNextFit = lead;
    // Quem não vê parcela não vê a dívida; com "Só os dele", só a dos clientes da pessoa.
    if (!veDivida || (dono && lead.consultantAuthUid !== dono)) return;
    p.deveDesde = bloqueio.devendoDesde;
    p.atraso = bloqueio.valorCentavos / 100;
  });
  // As linhas do useBloqueadosPorInadimplencia. A dívida da Gestão vence a cópia
  // da Next Fit: seria o mesmo dinheiro somado duas vezes.
  inadimplentes.forEach((l) => {
    const { lead, bloqueio, centavos } = l;
    const p = pessoa(lead.id, lead.id);
    p.devendo = l;
    if (bloqueio.bloqueado) p.motivos.push({ tipo: 'inadimplencia', desde: bloqueio.desde, detalhe: textoDasParcelas(l) });
    if (!veDivida) return;
    p.deveDesde = bloqueio.vencimento;
    p.atraso = centavos / 100;
  });
  return gente;
}

export const leadIdsDosBloqueados = (ctx) => [...candidatosDoBloqueio(ctx).values()].map((p) => p.leadId).filter(Boolean);

// Passou na catraca depois de bloqueado. A catraca guarda a hora da primeira
// passagem do dia: no dia do próprio bloqueio, só conta o que veio depois.
const passouDepois = (presenca, m) => diaValido(presenca?.ultimoDia)
  && (presenca.ultimoDia > m.desde || (presenca.ultimoDia === m.desde && (!m.hora || (presenca.ultimaHora || '') >= m.hora)));

export const BLOQUEADOS_COLUMNS = Object.freeze([
  ...COLUNAS_DO_CLIENTE,
  Object.freeze({ key: 'motivo', label: 'Motivo' }),
  Object.freeze({ key: 'desde', label: 'Bloqueado desde' }),
  Object.freeze({ key: 'dias', label: 'Dias de bloqueio' }),
  Object.freeze({ key: 'atraso', label: 'Em atraso' }),
  Object.freeze({ key: 'deveDesde', label: 'Deve desde' }),
  Object.freeze({ key: 'ultimaEntrada', label: 'Última entrada' }),
  Object.freeze({ key: 'entrou', label: 'Entrou bloqueado' }),
  ...COLUNAS_DE_QUEM_CUIDA,
]);

export function bloqueadosReport(ctx, { userIds = [], planoIds = [], profIds = [], recorte = null }) {
  const names = nomesDosClientes(ctx);
  const hoje = hojeEmBrasilia(ctx.now);
  const veDivida = ctx.veDivida === true;
  const todos = [...candidatosDoBloqueio(ctx).values()].map((p) => {
    const base = linhaDoCliente(p.contract, { ctx, names, ate: ctx.now });
    const valendo = p.motivos.filter((m) => m.desde <= hoje && !m.ainda);
    const motivos = (valendo.length ? valendo : p.motivos)
      .sort((a, b) => ORDEM.indexOf(a.tipo) - ORDEM.indexOf(b.tipo));
    // Quem só está liberado por alguns dias não tem motivo valendo.
    const desde = motivos.map((m) => m.desde).sort()[0] ?? p.devendo.bloqueio.desde;
    const presenca = base.lead?.presenca;
    return {
      ...base,
      leadId: p.leadId,
      motivos: motivos.map((m) => m.tipo),
      detalhes: motivos.map((m) => m.detalhe).filter(Boolean),
      devendo: p.devendo || null,
      naNextFit: p.naNextFit || null,
      bloqueado: valendo.length > 0,
      desde: dataDoDia(desde),
      dias: Math.abs(diasEntre(desde, hoje)),
      atraso: veDivida ? p.atraso : null,
      deveDesde: dataDoDia(p.deveDesde),
      ultima: dataDoDia(presenca?.ultimoDia),
      hoje: presenca?.ultimoDia === hoje,
      entrou: valendo.some((m) => passouDepois(presenca, m)),
    };
  }).filter(passaNosFiltros({ userIds, planoIds, profIds }));

  const bloqueados = todos.filter((r) => r.bloqueado)
    .map((r) => ({ ...r, cuts: [...cortesDoCliente(r), ...r.motivos.map(situacao), ...(r.entrou ? [ENTROU] : [])] }))
    .sort((a, b) => a.dias - b.dias || porNome(a, b));
  const vao = todos.filter((r) => !r.bloqueado && r.motivos.length > 0).sort((a, b) => a.dias - b.dias || porNome(a, b));
  // Liberados por alguns dias: voltam a ficar bloqueados sozinhos. A linha é a
  // da parcela vencida, com até quando e o motivo de quem liberou.
  const soltos = todos.filter((r) => r.devendo && !r.devendo.bloqueio.bloqueado).map((r) => {
    const { bloqueio, lead } = r.devendo;
    return {
      ...r,
      motivos: ['inadimplencia'],
      detalhes: [textoDasParcelas(r.devendo), ...(lead.bloqueioLiberado?.motivo ? [`Liberado: ${lead.bloqueioLiberado.motivo}`] : [])],
      bloqueado: false,
      solto: true,
      desde: dataDoDia(bloqueio.desde),
      liberadoAte: dataDoDia(bloqueio.liberadoAte),
      dias: diasEntre(hoje, bloqueio.liberadoAte),
      entrou: false,
    };
  }).sort((a, b) => a.dias - b.dias || porNome(a, b));
  const quantos = (cut) => bloqueados.filter((r) => r.cuts.includes(cut)).length;
  const doMotivo = (id, note) => ({ key: situacao(id), name: MOTIVOS[id], value: quantos(situacao(id)), ...(note ? { note } : {}) });
  const cells = [
    doMotivo('inadimplencia', 'parcela vencida'),
    // Só na academia que já cobra algum plano no cartão todo mês.
    ...(ctx.contracts.some((c) => c.recorrencia) ? [doMotivo('cartao', 'as tentativas acabaram')] : []),
    doMotivo('assinatura'),
    doMotivo('nextfit', 'vieram de lá'),
    { key: ENTROU, name: 'Entraram mesmo assim', value: quantos(ENTROU), tone: 'rose', note: 'passaram na catraca', rule: true },
    { key: VAO, name: 'Bloqueiam em até 3 dias', value: vao.length, tone: 'amber' },
    ...(soltos.length ? [{ key: SOLTOS, name: 'Liberados', value: soltos.length, note: 'por alguns dias' }] : []),
  ];
  const byOwner = porConsultor(bloqueados, names);
  const byPlan = porPlano(bloqueados);
  const byProf = porProfessor(bloqueados);
  const items = [...cells, ...byOwner, ...byPlan, ...byProf];
  const aParte = { [VAO]: vao, [SOLTOS]: soltos };
  const grupo = Boolean(Object.hasOwn(aParte, recorte) && aParte[recorte].length);
  const { cut, rows } = grupo
    ? { cut: recorte, rows: aParte[recorte] }
    : applyCut(bloqueados, recorte, new Set(items.map((i) => i.key).filter((k) => !Object.hasOwn(aParte, k))));
  return {
    at: ctx.now,
    total: bloqueados.length,
    atraso: veDivida ? bloqueados.reduce((s, r) => s + r.atraso, 0) : null,
    // De quem é a dívida que aparece: de todos, só dos clientes da pessoa ('Só os dele') ou de ninguém.
    regra: ctx.regraDoBloqueio || null,
    divida: veDivida ? (ctx.dono ? 'minhas' : 'todas') : 'fora',
    cells,
    byOwner,
    byPlan,
    byProf,
    cut,
    cutLabel: cut ? cutLabelOf(cut, items) : null,
    baseTotal: bloqueados.length,
    // Quem ainda vai bloquear e quem está liberado não são um pedaço dos bloqueados.
    grupo,
    soltos: cut === SOLTOS,
    rows,
    exportColumns: BLOQUEADOS_COLUMNS,
    exportRows: rows.map((r) => ({
      ...celulasDoCliente(r, ctx.now),
      motivo: r.solto ? `Liberado até ${fmtDate(r.liberadoAte)}` : r.motivos.map((m) => MOTIVOS[m]).join(' e '),
      desde: fmtDate(r.desde),
      dias: r.bloqueado ? r.dias : '',
      atraso: r.atraso ? reaisDaPlanilha(r.atraso) : '',
      deveDesde: fmtDate(r.deveDesde),
      ultimaEntrada: fmtDate(r.ultima),
      entrou: r.entrou ? 'Sim' : 'Não',
    })),
  };
}

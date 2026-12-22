// Clientes bloqueados: quem não deveria passar na catraca hoje, por quê e desde
// quando. Retrato de agora, só na Gestão. Decisão do Johnny (22/12/2026):
// - contrato não assinado depois do prazo do plano (listaDeBloqueados, a conta
//   da tela Clientes bloqueados);
// - parcela em atraso além da folga dos avisos da recepção (5 dias no padrão);
// - contrato vencido além da folga dos mesmos avisos, por até 90 dias;
// - trancado fica de fora, e o aviso desligado em Conexões não bloqueia;
// - bloqueado na Next Fit: a marca de quem já estava bloqueado lá quando a lista
//   veio para cá (bloqueioNextFit.js). Vale até alguém liberar, também para o
//   trancado, e a dívida de lá entra no "Em atraso" sem virar parcela.
// Enquanto a catraca obedece à Next Fit, isto diz quem a recepção bloqueia lá.
// Puro.
import { contractStateAt, indexContracts, personStatesAt } from '../../operacional/base.js';
import { vigentesMaisRecentesAt } from '../../metas/medir.js';
import { CONTRACT_STATUS, deriveContractStatus, neverTookEffect } from '../../contracts.js';
import { listaDeBloqueados } from '../../contratoModelos/assinatura.js';
import { avisosDe } from '../../catracaAvisos.js';
import { bloqueadosNaNextFit } from '../../bloqueioNextFit.js';
import { diaEmBrasilia, diaValido, diasEntre, hojeEmBrasilia, somarDias } from '../../faltosos/dias.js';
import { applyCut, cutCode, cutLabelOf, fmtDate } from '../leads/base.js';
import {
  nomesDosClientes, linhaDoCliente, passaNosFiltros, cortesDoCliente, porPlano, porConsultor, porProfessor, porNome,
  dataDoDia, celulasDoCliente, reaisDaPlanilha, COLUNAS_DO_CLIENTE, COLUNAS_DE_QUEM_CUIDA,
} from './comum.js';

export const DIAS_DO_VENCIDO = 90;
export const DIAS_ANTES = 3;
export const MOTIVOS = Object.freeze({
  assinatura: 'Contrato não assinado',
  parcela: 'Parcela em atraso',
  vencido: 'Contrato vencido',
  nextfit: 'Bloqueado na Next Fit',
});
const ORDEM = Object.keys(MOTIVOS);
const situacao = (id) => cutCode('situacao', id);
const ENTROU = situacao('entrou');
const VAO = situacao('vao-bloquear');
const meioDia = (dia) => new Date(`${dia}T12:00:00-03:00`);
const horaEmBrasilia = (ms) => new Intl.DateTimeFormat('pt-BR', {
  timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
}).format(new Date(ms));

/**
 * Até que vencimento (sem incluir) as parcelas em aberto interessam: as
 * vencidas e, com folga menor que 3 dias, as que vão bloquear logo e ainda nem
 * venceram.
 */
export function parcelasAntesDe(catraca, hoje) {
  return somarDias(hoje, Math.max(0, DIAS_ANTES - avisosDe(catraca).parcela.dias));
}

/**
 * Quem tem motivo para ser bloqueado hoje ou nos próximos 3 dias, antes dos
 * filtros e sem precisar dos leads: é daqui que sai a lista de leads para ler.
 * Cada motivo tem o dia em que passa a bloquear (`desde`).
 *
 * @returns {Map<string, {leadId, contract, atraso: number, deveDesde: string|null, motivos: {tipo, desde, hora?}[]}>} Pela pessoa.
 */
export function candidatosDoBloqueio({ contracts = [], assinaturas = [], titulos = null, catraca = null, nextFit = [], dono = null, now }) {
  const hoje = hojeEmBrasilia(now);
  const avisos = avisosDe(catraca);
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
      tipo: 'assinatura', desde: diaEmBrasilia(new Date(a.bloqueiaEm)), hora: horaEmBrasilia(a.bloqueiaEm), ainda,
    });
  });

  (titulos || []).forEach((t) => {
    if (!t?.leadId || !diaValido(t.vencimento)) return;
    if (avisos.parcela.ligado) {
      motivo(t.leadId, t.leadId, null, { tipo: 'parcela', desde: somarDias(t.vencimento, avisos.parcela.dias + 1) });
    }
  });

  if (avisos.vencido.ligado) {
    byPerson.forEach((lista, key) => {
      if (estados.get(key) === 'trancado') return;
      const c = vigente.get(key)
        || lista.filter((x) => !neverTookEffect(x) && x.startsAt && x.startsAt <= now && x.endsAt && x.endsAt <= now)
          .sort((a, b) => b.endsAt - a.endsAt)[0];
      // Quem cancelou não venceu: saiu.
      if (!c?.endsAt || c.cancelledAt) return;
      const fim = diaEmBrasilia(c.endsAt);
      if (diasEntre(fim, hoje) > DIAS_DO_VENCIDO) return;
      const desde = somarDias(fim, avisos.vencido.dias + 1);
      if (desde > limite) return;
      // Renovou: no dia do bloqueio já há outro contrato valendo.
      const dia = desde > hoje ? desde : hoje;
      if (lista.some((x) => x !== c && contractStateAt(x, meioDia(dia)))) return;
      motivo(key, c.leadId, c, { tipo: 'vencido', desde });
    });
  }

  // O que a pessoa deve: tudo o que já venceu, também o que está na folga.
  (titulos || []).forEach((t) => {
    if (gente.has(t?.leadId) && t.vencimento < hoje) gente.get(t.leadId).atraso += (Number(t.valorCentavos) || 0) / 100;
  });

  bloqueadosNaNextFit(nextFit).forEach(({ lead, bloqueio }) => {
    const p = pessoa(lead.id, lead.id);
    // Só se sabe o dia da lista: a passagem daquele mesmo dia não conta como
    // entrada de bloqueado (hora depois de qualquer passagem do dia).
    p.motivos.push({ tipo: 'nextfit', desde: bloqueio.em, hora: '24:00' });
    // Quem não vê parcela não vê a dívida; com "Só os dele", só a dos clientes da pessoa.
    if (!titulos || (dono && lead.consultantAuthUid !== dono)) return;
    p.deveDesde = bloqueio.devendoDesde;
    // A mesma dívida pode estar nos dois sistemas: vale a maior, nunca a soma.
    p.atraso = Math.max(p.atraso, bloqueio.valorCentavos / 100);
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
  Object.freeze({ key: 'deveDesde', label: 'Deve na Next Fit desde' }),
  Object.freeze({ key: 'ultimaEntrada', label: 'Última entrada' }),
  Object.freeze({ key: 'entrou', label: 'Entrou bloqueado' }),
  ...COLUNAS_DE_QUEM_CUIDA,
]);

export function bloqueadosReport(ctx, { userIds = [], planoIds = [], profIds = [], recorte = null }) {
  const names = nomesDosClientes(ctx);
  const hoje = hojeEmBrasilia(ctx.now);
  const avisos = avisosDe(ctx.catraca);
  const veParcelas = Array.isArray(ctx.titulos);
  const todos = [...candidatosDoBloqueio(ctx).values()].map((p) => {
    const base = linhaDoCliente(p.contract, { ctx, names, ate: ctx.now });
    const valendo = p.motivos.filter((m) => m.desde <= hoje && !m.ainda);
    const motivos = (valendo.length ? valendo : p.motivos)
      .sort((a, b) => ORDEM.indexOf(a.tipo) - ORDEM.indexOf(b.tipo));
    const desde = motivos.map((m) => m.desde).sort()[0];
    const presenca = base.lead?.presenca;
    return {
      ...base,
      leadId: p.leadId,
      motivos: motivos.map((m) => m.tipo),
      bloqueado: valendo.length > 0,
      desde: dataDoDia(desde),
      dias: Math.abs(diasEntre(desde, hoje)),
      atraso: veParcelas ? p.atraso : null,
      deveDesde: dataDoDia(p.deveDesde),
      ultima: dataDoDia(presenca?.ultimoDia),
      hoje: presenca?.ultimoDia === hoje,
      entrou: valendo.some((m) => passouDepois(presenca, m)),
    };
  }).filter(passaNosFiltros({ userIds, planoIds, profIds }));

  const bloqueados = todos.filter((r) => r.bloqueado)
    .map((r) => ({ ...r, cuts: [...cortesDoCliente(r), ...r.motivos.map(situacao), ...(r.entrou ? [ENTROU] : [])] }))
    .sort((a, b) => a.dias - b.dias || porNome(a, b));
  const vao = todos.filter((r) => !r.bloqueado).sort((a, b) => a.dias - b.dias || porNome(a, b));
  const quantos = (cut) => bloqueados.filter((r) => r.cuts.includes(cut)).length;
  const doMotivo = (id, ligado = true) => ({
    key: situacao(id), name: MOTIVOS[id], value: quantos(situacao(id)), ...(ligado ? {} : { note: 'aviso desligado' }),
  });
  const cells = [
    doMotivo('assinatura'),
    // Sem acesso ao Financeiro, a parcela não é lida: a tela não diz zero.
    ...(veParcelas ? [doMotivo('parcela', avisos.parcela.ligado)] : []),
    doMotivo('vencido', avisos.vencido.ligado),
    // Só na academia que trouxe a lista de lá, e some quando o último é liberado.
    ...(ctx.nextFit?.length ? [doMotivo('nextfit')] : []),
    { key: ENTROU, name: 'Entraram mesmo assim', value: quantos(ENTROU), tone: 'rose', note: 'passaram na catraca', rule: true },
    { key: VAO, name: 'Bloqueiam em até 3 dias', value: vao.length, tone: 'amber' },
  ];
  const byOwner = porConsultor(bloqueados, names);
  const byPlan = porPlano(bloqueados);
  const byProf = porProfessor(bloqueados);
  const items = [...cells, ...byOwner, ...byPlan, ...byProf];
  const grupo = recorte === VAO && vao.length > 0;
  const { cut, rows } = grupo
    ? { cut: VAO, rows: vao }
    : applyCut(bloqueados, recorte, new Set(items.map((i) => i.key).filter((k) => k !== VAO)));
  return {
    at: ctx.now,
    total: bloqueados.length,
    atraso: veParcelas ? bloqueados.reduce((s, r) => s + r.atraso, 0) : null,
    // De quem são as parcelas lidas: de todos, só as da pessoa ('Só os dele') ou nenhuma.
    parcelas: veParcelas ? (ctx.soOsDele ? 'minhas' : 'todas') : 'fora',
    temNextFit: Boolean(ctx.nextFit?.length),
    cells,
    byOwner,
    byPlan,
    byProf,
    cut,
    cutLabel: cut ? cutLabelOf(cut, items) : null,
    baseTotal: bloqueados.length,
    // Quem ainda vai bloquear não é um pedaço dos bloqueados.
    grupo,
    rows,
    exportColumns: BLOQUEADOS_COLUMNS,
    exportRows: rows.map((r) => ({
      ...celulasDoCliente(r, ctx.now),
      motivo: r.motivos.map((m) => MOTIVOS[m]).join(' e '),
      desde: fmtDate(r.desde),
      dias: r.bloqueado ? r.dias : '',
      atraso: r.atraso ? reaisDaPlanilha(r.atraso) : '',
      deveDesde: fmtDate(r.deveDesde),
      ultimaEntrada: fmtDate(r.ultima),
      entrou: r.entrou ? 'Sim' : 'Não',
    })),
  };
}

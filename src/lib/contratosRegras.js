// src/lib/contratosRegras.js
// Os campos de venda do contrato (spec
// docs/superpowers/specs/2026-11-28-contratos-e-configuracoes-design.md, seção
// 3): o tipo, a regra de trancamento e o parcelamento no cartão, e a comissão
// (spec 2026-11-29-comissao-no-contrato-e-metas, Parte 1). Todos são opcionais
// em stronix_planos, e o ausente é o de antes: sem recorrência, tranca sem
// limite, à vista, gera comissão sem valor por venda e 100% na meta. Aqui também mora o que a tela Contratos lê e
// grava (rascunho, validação e linhas da tabela), e a conta do trancamento do
// contrato vendido (PR 3: regraDoContrato e trancamentoDisponivel). Puro: só
// importa format.js, planos.js, dates.js e agenda/regra.js, que não importam nada.
import { daysBetween, getSafeDateOrNull, startOfLocalDay } from './dates.js';
import { parseValorBRL, valorToInput } from './format.js';
import { planModalityIds } from './planos.js';
import { agendaDoRascunho, problemaDaAgenda, rascunhoDaAgenda } from './agenda/regra.js';

export const TIPOS_CONTRATO = Object.freeze({ SEM_RECORRENCIA: 'sem_recorrencia', COM_RECORRENCIA: 'com_recorrencia' });
export const TIPO_TEXTO = Object.freeze({ sem_recorrencia: 'Sem recorrência', com_recorrencia: 'Com recorrência' });
export const TRANCA_MAX_DIAS = 365;
export const TRANCA_MAX_VEZES = 12;
export const PARCELAS_MIN = 2;
export const PARCELAS_MAX = 24;
export const DURACAO_MAX = 120;
// Plano com recorrência: uma cobrança por mês no cartão do aluno.
export const RECORRENCIA_MIN = 2;
export const RECORRENCIA_MAX = 24;
export const RECORRENCIA_VALOR_MIN = 5;
export const AVISO_RENOVACAO_PADRAO = 30;
export const AVISO_RENOVACAO_MIN = 7;
export const AVISO_RENOVACAO_MAX = 60;

const vazio = (v) => v === null || v === undefined || String(v).trim() === '';
const inteiroEntre = (v, min, max) => {
  if (vazio(v)) return null;
  const n = Number(v);
  return Number.isInteger(n) && n >= min && n <= max ? n : null;
};
const fold = (s) => String(s || '').trim().toLocaleLowerCase('pt-BR');
const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;

export const tipoDoPlano = (plano) => (plano?.tipo === TIPOS_CONTRATO.COM_RECORRENCIA
  ? TIPOS_CONTRATO.COM_RECORRENCIA : TIPOS_CONTRATO.SEM_RECORRENCIA);
export const ehRecorrente = (plano) => tipoDoPlano(plano) === TIPOS_CONTRATO.COM_RECORRENCIA;

// O que o plano manda fazer quando os meses acabam. null no plano que não é
// recorrente. A venda copia isto para o contrato (recorrenciaRegra).
export function regraDeRecorrencia(plano) {
  if (!ehRecorrente(plano)) return null;
  return {
    renova: plano.recorrencia?.renova === true,
    avisoDias: inteiroEntre(plano.recorrencia?.avisoDias, AVISO_RENOVACAO_MIN, AVISO_RENOVACAO_MAX) ?? AVISO_RENOVACAO_PADRAO,
  };
}

// O valor de cada mês, em centavos. O plano guarda o total em reais.
export function mensalidadeCentavos(plano) {
  const meses = inteiroEntre(plano?.durationMonths, 1, DURACAO_MAX) ?? 1;
  return Math.round((Math.round((Number(plano?.value) || 0) * 100)) / meses);
}

export function recorrenciaTexto(plano) {
  const regra = regraDeRecorrencia(plano);
  if (!regra) return null;
  return `${Number(plano.durationMonths) || 1}x no cartão, ${regra.renova ? 'renova sozinho' : 'não renova'}`;
}

// A regra de trancamento do plano. Ausente é permite sem limite; número fora da
// faixa é sem limite naquele número.
export function regraDeTrancamento(plano) {
  const t = plano?.trancamento;
  if (!t || typeof t !== 'object') return { permite: true, maxDias: null, maxVezes: null };
  if (t.permite === false) return { permite: false, maxDias: null, maxVezes: null };
  return { permite: true, maxDias: inteiroEntre(t.maxDias, 1, TRANCA_MAX_DIAS), maxVezes: inteiroEntre(t.maxVezes, 1, TRANCA_MAX_VEZES) };
}

// Em quantas vezes no cartão o contrato pode ser pago. 1 é à vista.
export const parcelasNoCartao = (plano) => inteiroEntre(plano?.parcelasCartao, PARCELAS_MIN, PARCELAS_MAX) ?? 1;

export function trancamentoTexto(regra) {
  if (!regra?.permite) return 'Não tranca';
  const partes = [
    regra.maxDias ? plural(regra.maxDias, 'dia', 'dias') : null,
    regra.maxVezes ? plural(regra.maxVezes, 'vez', 'vezes') : null,
  ].filter(Boolean);
  return partes.length ? `Até ${partes.join(', ')}` : 'Sem limite';
}

// A comissão do plano (spec 2026-11-29-comissao-no-contrato-e-metas, Parte 1):
// se a venda gera comissão, quanto paga por venda (centavos) e quanto do valor
// entra para a meta de faturamento (0 a 100). Ausente, ou fora da faixa, é o
// padrão: gera, sem valor por venda e 100% na meta.
export function regraDeComissao(plano) {
  const c = Number(plano?.comissaoPorVendaCentavos);
  return {
    geraComissao: plano?.geraComissao !== false,
    comissaoPorVendaCentavos: Number.isInteger(c) && c > 0 ? c : 0,
    percentualMeta: inteiroEntre(plano?.percentualMeta, 0, 100) ?? 100,
  };
}
// O contrato vendido lê a cópia (comissaoRegra). Sem ela (os de antes, os
// importados e os das academias sem o módulo), vale o padrão: 100% na meta.
export const comissaoDoContrato = (contrato) => regraDeComissao(contrato?.comissaoRegra);

// A coluna Comissão: "50% na meta" ou "Não gera". O valor por venda mora nas
// regras de Comissões desde a spec 2026-11-29-comissoes, e o campo antigo do
// plano só serve à migração (regrasDaMigracao).
export function comissaoTexto(regra) {
  const meta = `${regra.percentualMeta}% na meta`;
  if (!regra.geraComissao) return regra.percentualMeta === 100 ? 'Não gera' : `Não gera, ${meta}`;
  return meta;
}

export const parcelamentoTexto = (n) => (n > 1 ? `Em até ${n}x no cartão` : 'À vista');
export const duracaoTexto = (meses) => plural(meses, 'mês', 'meses');

// O que o editor mostra. Os números vão como texto, como o campo os guarda.
export function rascunhoDoPlano(plano) {
  const regra = regraDeTrancamento(plano);
  const parcelas = parcelasNoCartao(plano);
  const comissao = regraDeComissao(plano);
  const recorrencia = regraDeRecorrencia(plano);
  return {
    id: plano?.id || null,
    tipo: tipoDoPlano(plano),
    valorMensal: recorrencia ? valorToInput(mensalidadeCentavos(plano) / 100) : '',
    renova: recorrencia?.renova === true,
    avisoDias: String(recorrencia?.avisoDias ?? AVISO_RENOVACAO_PADRAO),
    name: plano?.name || '',
    value: plano ? valorToInput(plano.value) : '',
    durationMonths: String(plano?.durationMonths ?? 1),
    modalityIds: plano ? planModalityIds(plano) : [],
    active: plano ? plano.active !== false : true,
    trancaPermite: regra.permite,
    trancaDias: regra.maxDias ? String(regra.maxDias) : '',
    trancaVezes: regra.maxVezes ? String(regra.maxVezes) : '',
    parcelaPermite: parcelas > 1,
    parcelas: parcelas > 1 ? String(parcelas) : '',
    geraComissao: comissao.geraComissao,
    percentualMeta: String(comissao.percentualMeta),
    adicionaisAceitos: Array.isArray(plano?.adicionaisAceitos) ? plano.adicionaisAceitos.filter((id) => typeof id === 'string') : [],
    agenda: rascunhoDaAgenda(plano, plano ? planModalityIds(plano) : []),
  };
}

// Os adicionais que a gaveta do plano oferece: os ativos do catálogo cuja
// modalidade o plano ainda não tem (o Flow já traz pilates, então não oferece
// o adicional de pilates).
export function adicionaisParaPlano(catalogo, modalityIds) {
  const tem = new Set(modalityIds || []);
  return (Array.isArray(catalogo) ? catalogo : []).filter((a) => a.ativo !== false && !tem.has(a.modalidadeId));
}

// Os planos que marcam o adicional, para o "Aceito por" da gaveta e da tabela.
export const planosQueAceitam = (adicionalId, planos) => (adicionalId
  ? (planos || []).filter((p) => Array.isArray(p.adicionaisAceitos) && p.adicionaisAceitos.includes(adicionalId))
  : []);

// O primeiro problema do rascunho, na ordem dos campos, ou null.
export function problemaDoContrato(d, planos) {
  const name = String(d?.name || '').trim();
  if (!name) return { field: 'name', message: 'Dê um nome ao contrato.' };
  if ((planos || []).some((p) => p.id !== d.id && fold(p.name) === fold(name))) {
    return { field: 'name', message: 'Já existe um contrato com esse nome.' };
  }
  if (!inteiroEntre(d.durationMonths, 1, DURACAO_MAX)) {
    return { field: 'durationMonths', message: `A duração vai de 1 a ${DURACAO_MAX} meses.` };
  }
  const recorrente = ehRecorrente(d);
  if (recorrente) {
    if (!inteiroEntre(d.durationMonths, RECORRENCIA_MIN, RECORRENCIA_MAX)) {
      return { field: 'durationMonths', message: `Com recorrência, a duração vai de ${RECORRENCIA_MIN} a ${RECORRENCIA_MAX} meses.` };
    }
    if (!(parseValorBRL(d.valorMensal) >= RECORRENCIA_VALOR_MIN)) {
      return { field: 'valorMensal', message: 'Informe o valor cobrado por mês, de R$ 5,00 para cima.' };
    }
    if (d.renova && !inteiroEntre(d.avisoDias, AVISO_RENOVACAO_MIN, AVISO_RENOVACAO_MAX)) {
      return { field: 'avisoDias', message: `O aviso vai de ${AVISO_RENOVACAO_MIN} a ${AVISO_RENOVACAO_MAX} dias antes da renovação.` };
    }
  } else {
    const valor = parseValorBRL(d.value);
    if (valor == null || valor < 0) return { field: 'value', message: 'Informe o valor total do contrato.' };
  }
  if (d.trancaPermite) {
    if (!vazio(d.trancaDias) && !inteiroEntre(d.trancaDias, 1, TRANCA_MAX_DIAS)) {
      return { field: 'trancaDias', message: `Os dias de trancamento vão de 1 a ${TRANCA_MAX_DIAS}. Vazio é sem limite.` };
    }
    if (!vazio(d.trancaVezes) && !inteiroEntre(d.trancaVezes, 1, TRANCA_MAX_VEZES)) {
      return { field: 'trancaVezes', message: `As vezes de trancamento vão de 1 a ${TRANCA_MAX_VEZES}. Vazio é sem limite.` };
    }
  }
  if (!recorrente && d.parcelaPermite && !inteiroEntre(d.parcelas, PARCELAS_MIN, PARCELAS_MAX)) {
    return { field: 'parcelas', message: `O parcelamento vai de ${PARCELAS_MIN}x a ${PARCELAS_MAX}x.` };
  }
  if (inteiroEntre(d.percentualMeta, 0, 100) == null) return { field: 'percentualMeta', message: 'O percentual da meta vai de 0 a 100.' };
  return problemaDaAgenda(d.agenda, d.modalityIds);
}

// O que vai para stronix_planos. Só chamar depois do problemaDoContrato. O
// adicional aceito só sai do plano quando o catálogo o conhece e o plano já
// cobre a modalidade dele (marca redundante). O desligado e o que o catálogo
// não conhece (ainda não carregou, ou a leitura falhou) ficam: salvar o plano
// não é o lugar de apagar a escolha.
export function planoDoRascunho(d, catalogo = []) {
  const conhecidos = new Map((Array.isArray(catalogo) ? catalogo : []).map((a) => [a.id, a]));
  const tem = new Set(d.modalityIds || []);
  const recorrente = ehRecorrente(d);
  return {
    name: d.name.trim(),
    value: recorrente
      ? Math.round(parseValorBRL(d.valorMensal) * 100) * Number(d.durationMonths) / 100
      : parseValorBRL(d.value),
    durationMonths: Number(d.durationMonths),
    modalityIds: d.modalityIds,
    active: d.active,
    tipo: tipoDoPlano(d),
    ...(recorrente ? {
      recorrencia: { renova: d.renova === true, avisoDias: inteiroEntre(d.avisoDias, AVISO_RENOVACAO_MIN, AVISO_RENOVACAO_MAX) ?? AVISO_RENOVACAO_PADRAO },
    } : {}),
    trancamento: d.trancaPermite
      ? { permite: true, maxDias: inteiroEntre(d.trancaDias, 1, TRANCA_MAX_DIAS), maxVezes: inteiroEntre(d.trancaVezes, 1, TRANCA_MAX_VEZES) }
      : { permite: false, maxDias: null, maxVezes: null },
    parcelasCartao: !recorrente && d.parcelaPermite ? Number(d.parcelas) : 1,
    // Sem comissaoPorVendaCentavos: a gravação é com merge, e o valor antigo
    // fica no plano até a migração das Comissões levá-lo para uma regra.
    geraComissao: d.geraComissao !== false,
    percentualMeta: Number(d.percentualMeta),
    agenda: agendaDoRascunho(d.agenda, d.modalityIds),
    adicionaisAceitos: [...new Set((d.adicionaisAceitos || []).filter((id) => {
      const a = conhecidos.get(id);
      return !a || !tem.has(a.modalidadeId);
    }))],
  };
}

// As linhas da tabela: os contratos (na ordem do App, os fora da venda por
// último), os freepass (os desligados por último) e os adicionais (os fora da
// venda por último), filtrados pelo tipo ('contratos', 'freepass',
// 'adicionais' ou null) e pela modalidade. A contagem das pílulas segue a
// modalidade e não o tipo.
export function linhasDeContratos(planos, freepassTypes, { tipo = null, modalidade = null, adicionais = [] } = {}) {
  const daModalidade = (ids) => !modalidade || ids.includes(modalidade);
  const ligadosPrimeiro = (a, b) => Number(b.ligado) - Number(a.ligado);
  const contratos = (planos || [])
    .filter((p) => daModalidade(planModalityIds(p)))
    .map((p) => ({ x: p, ligado: p.active !== false })).sort(ligadosPrimeiro).map((l) => l.x);
  const freepass = (freepassTypes || [])
    .filter((t) => daModalidade([t.modalidadeId]))
    .map((t) => ({ x: t, ligado: t.ativo !== false })).sort(ligadosPrimeiro).map((l) => l.x);
  const extras = (Array.isArray(adicionais) ? adicionais : [])
    .filter((a) => daModalidade([a.modalidadeId]))
    .map((a) => ({ x: a, ligado: a.ativo !== false })).sort(ligadosPrimeiro).map((l) => l.x);
  return {
    contagem: {
      todos: contratos.length + freepass.length + extras.length,
      contratos: contratos.length, freepass: freepass.length, adicionais: extras.length,
    },
    contratos: tipo === 'freepass' || tipo === 'adicionais' ? [] : contratos,
    freepass: tipo === 'contratos' || tipo === 'adicionais' ? [] : freepass,
    adicionais: tipo === 'contratos' || tipo === 'freepass' ? [] : extras,
  };
}

// O aviso da venda (ContractModal): se o plano parcela no cartão. Nada de
// pagamento é gravado: as parcelas vêm com o Financeiro.
export function parcelasAvisoTexto(plano) {
  const n = parcelasNoCartao(plano);
  return n > 1 ? `Pode parcelar em até ${n}x no cartão` : 'Só à vista';
}

// --- O trancamento do contrato vendido (spec, seção 5) ---------------------
// A venda copia a regra do plano para o contrato (trancamentoRegra, com o
// Stronix 2.0). O contrato sem ela (os vendidos antes, os importados e os das
// academias sem o módulo) tranca sem limite, como antes.
export const regraDoContrato = (contrato) => regraDeTrancamento({ trancamento: contrato?.trancamentoRegra });

// O que o contrato já usou e o que resta. Os dias usados seguem a conta que o
// Reativar grava (buildContractResume, em contracts.js) e a contagem "Trancado
// há" do card: o pausedDaysTotal mais os dias da pausa aberta até o início do
// dia de hoje. As vezes são as pausas encerradas (pauseHistory), mais a aberta.
// Só barra quando não sobra dia ou vez: com dia sobrando, a pausa pode passar
// do limite, e o card e o Reativar avisam (passouDias).
export function trancamentoDisponivel(contrato, agora = new Date()) {
  const regra = regraDoContrato(contrato);
  const pausadoEm = contrato?.status === 'trancado' ? getSafeDateOrNull(contrato?.pausedAt) : null;
  const aberta = pausadoEm ? Math.max(0, daysBetween(pausadoEm, startOfLocalDay(agora)) || 0) : 0;
  const diasUsados = (Number(contrato?.pausedDaysTotal) || 0) + aberta;
  const vezesUsadas = (Array.isArray(contrato?.pauseHistory) ? contrato.pauseHistory.length : 0) + (pausadoEm ? 1 : 0);
  const sobraDias = regra.maxDias == null ? null : regra.maxDias - diasUsados;
  const vezesRestantes = regra.maxVezes == null ? null : Math.max(0, regra.maxVezes - vezesUsadas);
  let motivo = null;
  if (!regra.permite) motivo = 'Este contrato não permite trancamento.';
  else if (sobraDias != null && sobraDias <= 0) motivo = `Este contrato já usou os ${plural(regra.maxDias, 'dia', 'dias')} de trancamento.`;
  else if (vezesRestantes === 0) motivo = regra.maxVezes === 1 ? 'Este contrato já usou a vez de trancamento.' : `Este contrato já usou as ${regra.maxVezes} vezes de trancamento.`;
  return {
    regra,
    diasUsados,
    vezesUsadas,
    diasRestantes: sobraDias == null ? null : Math.max(0, sobraDias),
    vezesRestantes,
    passouDias: sobraDias == null ? 0 : Math.max(0, -sobraDias),
    pode: !motivo,
    motivo,
  };
}

// "Restam 60 dias e 1 vez de trancamento." O verbo concorda com o primeiro
// número. Sem limite, null.
export function restaTrancamentoTexto(disponivel) {
  if (!disponivel?.regra?.permite) return null;
  const partes = [];
  if (disponivel.diasRestantes != null) partes.push([disponivel.diasRestantes, plural(disponivel.diasRestantes, 'dia', 'dias')]);
  if (disponivel.vezesRestantes != null) partes.push([disponivel.vezesRestantes, plural(disponivel.vezesRestantes, 'vez', 'vezes')]);
  if (!partes.length) return null;
  return `${partes[0][0] === 1 ? 'Resta' : 'Restam'} ${partes.map((p) => p[1]).join(' e ')} de trancamento.`;
}

// O aviso do card enquanto o contrato está trancado, só com limite de dias.
export function avisoDoTrancado(disponivel) {
  if (disponivel?.diasRestantes == null) return null;
  if (disponivel.passouDias > 0) return { texto: `Passou do limite de trancamento há ${plural(disponivel.passouDias, 'dia', 'dias')}`, alerta: true };
  if (disponivel.diasRestantes === 0) return { texto: 'Chega ao limite de trancamento hoje', alerta: false };
  return { texto: `${disponivel.diasRestantes === 1 ? 'Resta' : 'Restam'} ${plural(disponivel.diasRestantes, 'dia', 'dias')} de trancamento`, alerta: false };
}

// Na reativação (que nunca bloqueia), quanto o total de dias parados passa do
// limite, contando os `diasParados` desta pausa (o pausedDays do
// buildContractResume). 0 quando não passa ou não há limite de dias.
export function passouDoLimiteNaReativacao(contrato, diasParados) {
  const { permite, maxDias } = regraDoContrato(contrato);
  if (!permite || maxDias == null) return 0;
  return Math.max(0, (Number(contrato?.pausedDaysTotal) || 0) + (Number(diasParados) || 0) - maxDias);
}

export const passouDoLimiteTexto = (dias) => `Passou ${plural(dias, 'dia', 'dias')} do limite de trancamento.`;

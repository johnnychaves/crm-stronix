// O topo da ficha na STRONIX Gestão (Johnny, 27/12/2026): a situação ao lado do
// nome e os quadros, cada um com um número, uma linha e um desenho pequeno.
// Puro: os números saem das mesmas contas das abas, para o quadro nunca dizer
// outra coisa. A cor é o `data-assunto` do tema, e nunca vai sem o texto.
import { CONTRACT_STATUS } from './contracts.js';
import { getSafeDateOrNull, toDateInputValue, calendarDaysBetween } from './dates.js';
import { contractHeroOf, contractStartOf } from './contractsTab.js';
import { contagemDaVolta } from './trancamento.js';
import { totaisDoCliente } from './financeiro/titulos.js';
import { riscoNaLista } from './riscoNaLista.js';
import { resumoDaPresenca } from './presencaResumo.js';
import { diasEntre, diaValido, dataCurta, ddmm } from './faltosos/dias.js';
import { fmtBRL } from './format.js';

const reais = (centavos) => fmtBRL((Number(centavos) || 0) / 100);
const unidade = (n, uma, varias) => (n === 1 ? uma : varias);
const maiuscula = (t) => (t ? t.charAt(0).toUpperCase() + t.slice(1) : t);
const quadro = (id, rotulo, assunto, resto) => ({ id, rotulo, assunto, numero: '', unidade: '', nota: '', desenho: null, ...resto });

// ── A situação ao lado do nome ─────────────────────────────────────────────
const SITUACOES = Object.freeze({
  cliente_ativo: ['Ativo', 'tranquilo'],
  a_vencer: ['Ativo', 'tranquilo'],
  agendado: ['Ainda vai começar', 'azul'],
  trancado: ['Suspenso', 'atencao'],
  inativo: ['Inativo', 'neutro'],
  cancelado: ['Inativo', 'neutro'],
  perdido: ['Perdido', 'neutro'],
  visitante: ['Visitante', 'ciano'],
  lead: ['Lead', 'azul'],
});

// O bloqueio por inadimplência vem antes da situação do contrato. `visitante` é
// o passe livre correndo de quem ainda não é cliente.
export function situacaoNaFicha({ estado, bloqueio = null, visitante = false } = {}) {
  if (bloqueio?.bloqueado) return { id: 'bloqueado', nome: 'Bloqueado', assunto: 'grave' };
  const id = visitante && estado === 'lead' ? 'visitante' : SITUACOES[estado] ? estado : 'lead';
  const [nome, assunto] = SITUACOES[id];
  return { id, nome, assunto };
}

// ── Contrato ───────────────────────────────────────────────────────────────
const parte = (feito, total) => (total > 0 ? Math.min(100, Math.max(0, Math.round((feito / total) * 100))) : 0);

export function quadroDoContrato({ lead, contracts = [], thresholdDays, now = new Date(), hojeDia }) {
  const { hero, hasContract, closed, status, heroStatus } = contractHeroOf({ lead, contracts, now, thresholdDays });
  if (!hasContract) return quadro('contrato', 'Contrato', 'neutro', { numero: 'Sem contrato', nota: 'Nenhum plano ativo', desenho: { tipo: 'icone', icone: 'mais' } });
  const inicio = contractStartOf(hero);
  const fim = getSafeDateOrNull(hero.endsAt);
  const plano = hero.planName || 'Plano';
  const ate = Math.max(0, calendarDaysBetween(now, fim) ?? 0);

  if (closed) {
    if (status === CONTRACT_STATUS.CANCELADO) return quadro('contrato', 'Contrato', 'neutro', { numero: 'Cancelado', nota: plano, desenho: { tipo: 'icone', icone: 'contrato' } });
    const passou = Math.max(0, calendarDaysBetween(fim, now) ?? 0);
    return quadro('contrato', 'Contrato', 'neutro', {
      numero: passou === 0 ? 'Venceu hoje' : passou, unidade: passou === 0 ? '' : unidade(passou, 'dia', 'dias'),
      nota: passou === 0 ? plano : `desde que venceu, em ${dataCurta(toDateInputValue(fim), hojeDia)}`, desenho: { tipo: 'icone', icone: 'contrato' },
    });
  }
  if (heroStatus === CONTRACT_STATUS.TRANCADO) {
    const volta = contagemDaVolta(hero, hojeDia);
    if (volta) {
      const n = volta.days;
      return quadro('contrato', 'Contrato', 'atencao', {
        numero: n === 0 ? 'Volta hoje' : n, unidade: n === 0 ? '' : unidade(n, 'dia', 'dias'),
        nota: n === 0 ? 'Suspenso até hoje' : `para voltar, em ${dataCurta(hero.voltaDia, hojeDia)}`, desenho: { tipo: 'icone', icone: 'pausa' },
      });
    }
    const n = Math.max(0, calendarDaysBetween(getSafeDateOrNull(hero.pausedAt), now) ?? 0);
    return quadro('contrato', 'Contrato', 'atencao', { numero: n, unidade: unidade(n, 'dia', 'dias'), nota: 'suspenso, sem data de volta', desenho: { tipo: 'icone', icone: 'pausa' } });
  }
  if (heroStatus === CONTRACT_STATUS.AGENDADO) {
    const n = Math.max(0, calendarDaysBetween(now, inicio) ?? 0);
    return quadro('contrato', 'Contrato', 'azul', {
      numero: n === 0 ? 'Hoje' : n, unidade: n === 0 ? '' : unidade(n, 'dia', 'dias'),
      nota: `para começar, em ${dataCurta(toDateInputValue(inicio), hojeDia)}`, desenho: { tipo: 'icone', icone: 'contrato' },
    });
  }
  const aVencer = heroStatus === CONTRACT_STATUS.A_VENCER;
  return quadro('contrato', 'Contrato', aVencer ? 'laranja' : 'azul', {
    numero: ate === 0 ? 'Vence hoje' : ate, unidade: ate === 0 ? '' : unidade(ate, 'dia', 'dias'),
    nota: ate === 0 ? plano : `para vencer, em ${dataCurta(toDateInputValue(fim), hojeDia)}`,
    desenho: { tipo: 'anel', pct: parte(ate, calendarDaysBetween(inicio, fim) ?? 0) },
  });
}

// ── Financeiro ─────────────────────────────────────────────────────────────
// O total em aberto aqui NÃO conta o vencido: cada real aparece uma vez só, em
// verde, amarelo ou vermelho (Johnny, 27/12/2026).
export function totaisEmCores(titulos, hojeDia) {
  const t = totaisDoCliente(titulos, hojeDia);
  return {
    recebido: { centavos: t.pago.centavos, qtd: t.pago.qtd },
    aberto: { centavos: t.aberto.centavos - t.vencido.centavos, qtd: t.aberto.qtd - t.vencido.qtd },
    vencido: { ...t.vencido },
  };
}

export function quadroFinanceiro({ titulos, erro = false, hojeDia }) {
  if (erro) return quadro('financeiro', 'Financeiro', 'neutro', { numero: '—', nota: 'Não deu para ler as parcelas', desenho: { tipo: 'icone', icone: 'dinheiro' } });
  if (!titulos) return quadro('financeiro', 'Financeiro', 'neutro', { numero: '—', nota: 'Lendo as parcelas…', desenho: { tipo: 'icone', icone: 'dinheiro' } });
  const { aberto, vencido, recebido } = totaisEmCores(titulos, hojeDia);
  if (vencido.qtd > 0) {
    const n = diasEntre(vencido.desde, hojeDia);
    return quadro('financeiro', 'Financeiro', 'grave', { numero: reais(vencido.centavos), nota: `${vencido.qtd === 1 ? 'vencido' : `em ${vencido.qtd} parcelas, vencido`} há ${n} ${unidade(n, 'dia', 'dias')}`, desenho: { tipo: 'icone', icone: 'alerta' } });
  }
  if (aberto.qtd > 0) {
    const proxima = titulos.filter((x) => x.status === 'aberto' && diaValido(x.vencimento)).map((x) => x.vencimento).sort()[0];
    return quadro('financeiro', 'Financeiro', 'tranquilo', { numero: 'Em dia', nota: proxima === hojeDia ? 'Uma parcela vence hoje' : `Próxima em ${dataCurta(proxima, hojeDia)}`, desenho: { tipo: 'icone', icone: 'certo' } });
  }
  if (recebido.qtd > 0) return quadro('financeiro', 'Financeiro', 'tranquilo', { numero: 'Quitado', nota: 'Nada em aberto', desenho: { tipo: 'icone', icone: 'certo' } });
  return quadro('financeiro', 'Financeiro', 'neutro', { numero: 'Sem parcelas', nota: 'Nada lançado ainda', desenho: { tipo: 'icone', icone: 'dinheiro' } });
}

// ── Frequência ─────────────────────────────────────────────────────────────
const COR_DO_RISCO = Object.freeze({ sem_vir: 'grave', alto: 'grave', medio: 'atencao', baixo: 'tranquilo' });

// `parada` é a catraca sem leitura (catracaParada): sem ela não há risco nem cor.
export function quadroDaFrequencia({ lead, situacao, faltoso = null, hojeDia, parada = false }) {
  const presenca = resumoDaPresenca(lead, hojeDia);
  if (parada) return quadro('frequencia', 'Frequência', 'neutro', { numero: '—', nota: 'A leitura da catraca parou', desenho: { tipo: 'icone', icone: 'presenca' } });
  const barras = (semanas) => ({ tipo: 'barras', semanas });
  if (situacao === CONTRACT_STATUS.TRANCADO) return quadro('frequencia', 'Frequência', 'neutro', { numero: 'Em pausa', nota: presenca ? `Última vez: ${presenca.longo.toLowerCase()}` : 'O contrato está suspenso', desenho: { tipo: 'icone', icone: 'pausa' } });
  const risco = riscoNaLista(lead, situacao, hojeDia);
  if (!risco) {
    // Nunca passou na catraca: o que se sabe é desde quando falta.
    const desde = faltoso?.status === 'faltando' ? [faltoso.ultimaPresenca, faltoso.inicioFalta].find(diaValido) : null;
    if (!presenca && desde) {
      const n = diasEntre(desde, hojeDia);
      return quadro('frequencia', 'Frequência', 'grave', { numero: n, unidade: unidade(n, 'dia', 'dias'), nota: desde === faltoso.ultimaPresenca ? `sem vir, desde ${dataCurta(desde, hojeDia)}` : 'sem nenhuma presença', desenho: barras([0, 0, 0, 0, 0, 0]) });
    }
    return quadro('frequencia', 'Frequência', 'neutro', { numero: presenca ? presenca.vezes30 : '—', unidade: presenca ? unidade(presenca.vezes30, 'vez em 30 dias', 'vezes em 30 dias') : '', nota: presenca ? maiuscula(presenca.curto) : 'Nenhuma presença ainda', desenho: { tipo: 'icone', icone: 'presenca' } });
  }
  const assunto = COR_DO_RISCO[risco.id];
  if (risco.id === 'sem_vir') return quadro('frequencia', 'Frequência', assunto, { numero: presenca.diasSemVir, unidade: 'dias', nota: `sem vir, desde ${dataCurta(lead.presenca.ultimoDia, hojeDia)}`, desenho: barras(risco.semanas) });
  // A média das 4 semanas fechadas mais novas, a mesma janela que o risco compara.
  const media = Math.round(risco.semanas.slice(-4).reduce((s, n) => s + n, 0) / 4);
  const veio = presenca ? maiuscula(presenca.curto) : 'Sem leitura recente';
  return quadro('frequencia', 'Frequência', assunto, {
    numero: media < 1 ? 'Menos de 1' : media, unidade: 'por semana', nota: `${veio}, risco ${risco.nome.toLowerCase()}`, desenho: barras(risco.semanas),
  });
}

// O ponto na aba Frequência: a falta vem antes do risco. `faixa` é a do faixaDe.
export function avisoDaFrequencia(faixa, risco) {
  if (faixa) return { assunto: 'grave', texto: faixa.dias > 0 ? `sem vir há ${faixa.dias} ${unidade(faixa.dias, 'dia', 'dias')}` : 'sem vir' };
  if (risco?.nivel === 'alto' || risco?.nivel === 'medio') return { assunto: risco.nivel === 'alto' ? 'grave' : 'atencao', texto: `risco ${risco.nivel === 'alto' ? 'alto' : 'médio'} de abandono` };
  return null;
}

// ── Próximo passo ──────────────────────────────────────────────────────────
// Só o que está agendado (upNext.js). O que fazer com cada situação da pessoa é
// um projeto à parte.
const hm = (d) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;

export function quadroDoProximo(proximo, now = new Date()) {
  const item = proximo?.item;
  if (!item) return quadro('proximo', 'Próximo passo', 'neutro', { numero: 'Sem data', nota: proximo?.detail || 'Marque o próximo contato', desenho: { tipo: 'icone', icone: 'mais', vazio: true } });
  const n = calendarDaysBetween(now, item.when) ?? 0;
  const dia = ddmm(toDateInputValue(item.when));
  const quando = n === 0 ? 'hoje' : n === 1 ? 'amanhã' : n === -1 ? 'ontem' : dia;
  const assunto = proximo.overdue ? 'grave' : n === 0 ? 'atencao' : 'roxo';
  const nome = [item.title, proximo.overdue ? 'atrasado' : ''].filter(Boolean).join(', ');
  return quadro('proximo', 'Próximo passo', assunto, { numero: hm(item.when), unidade: quando, nota: nome, desenho: { tipo: 'folha', dia: item.when.getDate() } });
}

// ── Lead: etapa e último contato ───────────────────────────────────────────
export function quadroDaEtapa(etapa, status) {
  if (status === 'Perda') return quadro('etapa', 'Etapa', 'neutro', { numero: 'Perdido', nota: 'Fora do funil', desenho: { tipo: 'etapas', total: 0, atual: -1 } });
  const n = etapa?.days;
  return quadro('etapa', 'Etapa', 'azul', {
    numero: etapa?.name || '—', nota: n == null ? 'No funil' : n === 0 ? 'Entrou nesta etapa hoje' : `${n} ${unidade(n, 'dia', 'dias')} nesta etapa`,
    desenho: { tipo: 'etapas', total: etapa?.total || 0, atual: etapa?.index ?? -1 },
  });
}

export function quadroDoContato(etapa) {
  const n = etapa?.silence;
  if (n == null) return quadro('contato', 'Último contato', 'neutro', { numero: 'Nenhum', nota: 'Ninguém falou ainda', desenho: { tipo: 'icone', icone: 'conversa' } });
  return quadro('contato', 'Último contato', etapa.silent ? 'atencao' : 'ciano', {
    numero: n === 0 ? 'Hoje' : n === 1 ? 'Ontem' : n, unidade: n > 1 ? 'dias' : '',
    nota: n > 1 ? 'desde o último registro' : 'O último registro da ficha',
    desenho: { tipo: 'icone', icone: 'conversa' },
  });
}

// O que o sino, o Início e o pop-up mostram, montado do buildNotificationFeed
// (lib/notifications.js). Puro: sem React, sem ícone e sem Firestore.
//
// A ordem é a que o Johnny pediu em 24/12/2026: parcelas a vencer, parcelas
// vencidas, indicações, transferência de carteira e, por fim, os outros avisos.
// As parcelas viram duas pilhas (uma linha com o total, que abre a lista), para
// 40 vencidas não esconderem a indicação que acabou de chegar.

import { ACTIONS, can } from './acesso.js';
import { hrefFor } from './routes.js';
import { fmtBRL } from './format.js';
import { limiteAVencer, tituloDaMetaBatida } from './inicio/avisosNovos.js';
import { somarDias } from './financeiro/telaFinanceiro.js';

const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;
const reais = (parcelas) => fmtBRL(parcelas.reduce((s, p) => s + (p.valorCentavos || 0), 0) / 100);
const meiaNoite = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();

export function tempoRelativo(data, agora = new Date()) {
  if (!data) return '';
  const min = Math.floor((agora.getTime() - data.getTime()) / 60000);
  if (min < 1) return 'agora';
  if (min < 60) return `há ${min} min`;
  const dias = Math.round((meiaNoite(agora) - meiaNoite(data)) / 86_400_000);
  if (dias < 1) return `há ${Math.floor(min / 60)} h`;
  if (dias === 1) return 'ontem';
  return dias < 30 ? `há ${dias} dias` : data.toLocaleDateString('pt-BR');
}

// '2026-12-27' vira '27/12', com o ano só quando não é o de hoje.
function diaCurto(iso, hoje) {
  const [a, m, d] = iso.split('-');
  return a === String(hoje).slice(0, 4) ? `${d}/${m}` : `${d}/${m}/${a}`;
}
function vencimentoTexto(iso, hoje) {
  if (iso === hoje) return 'vence hoje';
  if (iso === somarDias(hoje, 1)) return 'vence amanhã';
  if (iso === somarDias(hoje, -1)) return 'venceu ontem';
  return `${iso > hoje ? 'vence' : 'venceu'} em ${diaCurto(iso, hoje)}`;
}

function pilha({ tipo, parcelas, titulo, texto, href, acao, hoje }) {
  return {
    key: tipo, tipo, titulo, texto, acao, at: null,
    nova: parcelas.some((p) => p.unread),
    // Quem não abre o Financeiro vai à ficha quando a parcela é uma só; com mais
    // de uma, a lista da pilha leva a cada ficha.
    href: href || (parcelas.length === 1 ? parcelas[0].href : null),
    hrefDaLista: href,
    itens: parcelas.map((p) => ({
      id: p.id, nome: p.nome, detalhe: `${p.rotulo}, ${vencimentoTexto(p.vencimento, hoje)}`,
      valor: fmtBRL((p.valorCentavos || 0) / 100), href: p.href,
    })),
  };
}

function pilhasDasParcelas({ aVencer, parcelas }, { appUser, tenantId, hoje }) {
  const abreFinanceiro = can(appUser, ACTIONS.TELA_FINANCEIRO);
  const pilhas = [];
  if (aVencer.length) {
    const ate = limiteAVencer(hoje);
    const vencemHoje = aVencer.filter((p) => p.vencimento === hoje).length;
    const depois = aVencer.length - vencemHoje;
    const quando = !depois ? 'para hoje' : `${vencemHoje ? `${vencemHoje} hoje e ${depois} ` : ''}até ${diaCurto(ate, hoje)}`;
    pilhas.push(pilha({
      tipo: 'a-vencer', parcelas: aVencer, hoje,
      titulo: plural(aVencer.length, 'parcela a vencer', 'parcelas a vencer'),
      texto: `${quando} · ${reais(aVencer)}`.replace(/^./, (c) => c.toUpperCase()),
      href: abreFinanceiro ? `${hrefFor(tenantId, 'financeiro', { sub: 'a-receber' })}?de=${hoje}&ate=${ate}` : null,
      acao: 'Ver em A receber',
    }));
  }
  if (parcelas.length) {
    pilhas.push(pilha({
      tipo: 'vencida', parcelas, hoje,
      titulo: plural(parcelas.length, 'parcela vencida', 'parcelas vencidas'),
      texto: `${reais(parcelas)} para receber`,
      href: abreFinanceiro ? hrefFor(tenantId, 'financeiro') : null,
      acao: 'Cobrar no Financeiro',
    }));
  }
  return pilhas;
}

const indicacaoTexto = (r) => [
  r.referredByName ? `Indicação de ${r.referredByName}` : 'Chegou pelo link de indicação',
  r.modalidade,
].filter(Boolean).join(' · ');

const pessoas = (n) => plural(n, 'pessoa', 'pessoas');

// Os grupos do sino, já na ordem e sem os vazios. `hoje` é o dia de Brasília
// (AAAA-MM-DD). Cada aviso: { key, tipo, titulo, texto, at, nova } mais o
// destino (`leadId` ou `href`) ou, na pilha e na transferência em lote, `itens`.
export function gruposDosAvisos(feed, ctx) {
  const outros = [
    ...feed.cancelamentos.map((c) => ({ key: `qc-${c.id}`, tipo: 'cancelar', titulo: `${c.name} quer cancelar`, texto: c.por ? `Contou a ${c.por}` : null, at: c.at, nova: c.unread, leadId: c.id })),
    ...feed.catraca.map((c) => ({ key: c.id, tipo: 'catraca', titulo: c.titulo, texto: c.subtitulo, at: c.at, nova: c.unread, href: c.href })),
    ...feed.vendasTrocadas.map((v) => ({ key: v.id, tipo: 'venda', titulo: `Venda de ${v.nome} registrada para ${v.para}`, texto: v.motivo ? `Motivo: ${v.motivo}` : null, at: v.at, nova: v.unread, href: v.href })),
    ...feed.metas.map((m) => ({ key: m.id, tipo: 'meta', titulo: tituloDaMetaBatida(m), texto: null, at: m.at, nova: m.unread, href: m.href })),
    ...feed.aniversarios.map((a) => ({ key: a.id, tipo: 'aniversario', titulo: `${a.nome} faz aniversário hoje`, texto: a.idade ? `${a.idade} anos` : null, at: null, nova: a.unread, href: a.href })),
  ];
  return [
    { id: 'parcelas', titulo: 'Parcelas', itens: pilhasDasParcelas(feed, ctx) },
    { id: 'indicacoes', titulo: 'Indicações', itens: feed.referrals.map((r) => ({ key: `r-${r.id}`, tipo: 'indicacao', titulo: r.name, texto: indicacaoTexto(r), at: r.at, nova: r.unread, leadId: r.id })) },
    { id: 'transferencias', titulo: 'Transferência de carteira', itens: feed.handoffs.map(transferencia) },
    { id: 'outros', titulo: 'Outros avisos', itens: outros },
  ].filter((g) => g.itens.length > 0);
}

function transferencia(h) {
  const base = { key: `h-${h.id}`, tipo: 'transferencia', at: h.at, nova: h.unread };
  if (h.total === 1) {
    return { ...base, titulo: `${h.name} passou para você`, texto: [h.byName && `Passado por ${h.byName}`, h.isClient && 'Aluno'].filter(Boolean).join(' · ') || null, leadId: h.leadId };
  }
  const nomes = h.pessoas.map((p) => ({ id: p.id, nome: p.name, detalhe: p.isClient ? 'Aluno' : 'Lead', leadId: p.id }));
  return { ...base, titulo: `${pessoas(h.total)} na sua carteira`, texto: h.byName ? `Passadas por ${h.byName}` : null, total: h.total, itens: nomes };
}

// ---------------------------------------------------------------------------
// O POP-UP
// ---------------------------------------------------------------------------
// Aparece o que chegou com o sistema aberto: indicação e transferência de
// carteira ainda não lidas, de `desde` em diante. `fechados` são as chaves que
// já saíram da tela. O que chega em quantidade vira um aviso só.
const JUNTA_A_PARTIR_DE = 3;

export function bannersDosAvisos({ feed, desde, fechados = new Set() }) {
  const chegou = (x, prefixo) => x.unread && x.at.getTime() >= desde && !fechados.has(`${prefixo}${x.id}`);
  const indicacoes = feed.referrals.filter((r) => chegou(r, 'r-'));
  const transferidos = feed.handoffs.filter((h) => chegou(h, 'h-'));
  const banners = [];

  if (indicacoes.length >= JUNTA_A_PARTIR_DE) {
    banners.push({
      key: 'indicacoes', chaves: indicacoes.map((r) => `r-${r.id}`), tipo: 'indicacao', at: indicacoes[0].at,
      titulo: `${indicacoes.length} novas indicações`, texto: 'Chegaram pelo link de indicação. Abra para ver.', leadId: null,
    });
  } else {
    banners.push(...indicacoes.map((r) => ({
      key: `r-${r.id}`, chaves: [`r-${r.id}`], tipo: 'indicacao', at: r.at, titulo: 'Nova indicação', leadId: r.id,
      texto: `${r.referredByName ? `${r.referredByName} indicou ${r.name}` : `${r.name} chegou pelo link de indicação`}${r.modalidade ? `, para ${r.modalidade}` : ''}.`,
    })));
  }

  if (transferidos.length >= JUNTA_A_PARTIR_DE) {
    const total = transferidos.reduce((s, h) => s + h.total, 0);
    banners.push({
      key: 'transferencias', chaves: transferidos.map((h) => `h-${h.id}`), tipo: 'transferencia', at: transferidos[0].at,
      titulo: 'Transferência de carteira', texto: `${pessoas(total)} passaram para você.`, leadId: null,
    });
  } else {
    banners.push(...transferidos.map((h) => {
      const quem = h.total > 1 ? pessoas(h.total) : h.name;
      return {
        key: `h-${h.id}`, chaves: [`h-${h.id}`], tipo: 'transferencia', at: h.at, titulo: 'Transferência de carteira', leadId: h.leadId,
        texto: h.byName ? `${h.byName} passou ${quem} para você.` : `${quem} ${h.total > 1 ? 'passaram' : 'passou'} para você.`,
      };
    }));
  }
  // O mais antigo primeiro: a tela mostra três por vez, e o resto espera a vez.
  return banners.sort((a, b) => a.at - b.at);
}

// O resumo das parcelas, um por dia, quando a pessoa abre o sistema. Fala do
// que vence hoje; sem nenhuma hoje, das próximas; sem nenhuma a vencer, das
// vencidas. null sem parcela nenhuma.
export function resumoDasParcelas({ aVencer = [], parcelas = [], hoje }) {
  const deHoje = aVencer.filter((p) => p.vencimento === hoje);
  const foco = deHoje.length ? deHoje : aVencer;
  if (!foco.length) {
    if (!parcelas.length) return null;
    return { tipo: 'vencida', titulo: plural(parcelas.length, 'parcela vencida', 'parcelas vencidas'), texto: `${reais(parcelas)} para receber.` };
  }
  const titulo = deHoje.length
    ? plural(foco.length, 'parcela vence hoje', 'parcelas vencem hoje')
    : `${plural(foco.length, 'parcela vence', 'parcelas vencem')} até ${diaCurto(limiteAVencer(hoje), hoje)}`;
  const vencidas = parcelas.length ? ` ${plural(parcelas.length, 'outra já venceu', 'outras já venceram')}.` : '';
  return { tipo: 'a-vencer', titulo, texto: `${reais(foco)} para receber.${vencidas}` };
}

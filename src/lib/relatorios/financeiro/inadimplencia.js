// Inadimplência: as parcelas vencidas e não pagas, por tempo de atraso e por
// cliente. Retrato de agora. Vencida é a em aberto com vencimento antes de hoje
// em Brasília, a regra da tela Financeiro; a multa e os juros são os do dia, pela
// configuração da academia (acrescimoDe). Só na Gestão. Puro.
import { STATUS_TITULO, diasDeAtraso, hojeEmBrasilia } from '../../financeiro/titulos.js';
import { acrescimoDe } from '../../financeiro/acrescimo.js';
import { plural } from '../../crm/format.js';
import { diaEmBrasilia, diasEntre } from '../../faltosos/dias.js';
import { applyCut, contactCells, cutCode, cutLabelOf, fmtDate, CONTACT_COLUMNS } from '../leads/base.js';
import { dataDoDia, passaNosFiltros, porNome, porTempo } from '../clientes/comum.js';
import { contatoDepoisDe } from '../clientes/semVir.js';
import {
  cortesDaParcela, emReaisInteiros, linhaDaParcela, naPlanilha, nomesDoFinanceiro, somaDe, somaPorConsultor, somaPorPlano, soMinhas,
} from './comum.js';

// As faixas do atraso, em dias. O id vai para o recorte do endereço e nunca muda.
export const FAIXAS_DO_ATRASO = Object.freeze([
  Object.freeze({ id: 'ate-7', name: 'Até 7 dias', ate: 7 }),
  Object.freeze({ id: '8-a-30', name: '8 a 30 dias', ate: 30, tone: 'amber' }),
  Object.freeze({ id: '31-a-60', name: '31 a 60 dias', ate: 60, tone: 'rose' }),
  Object.freeze({ id: 'mais-60', name: 'Mais de 60 dias', ate: Infinity, tone: 'rose' }),
]);

export const INADIMPLENCIA_COLUMNS = Object.freeze([
  Object.freeze({ key: 'nome', label: 'Nome' }),
  ...CONTACT_COLUMNS,
  Object.freeze({ key: 'parcelas', label: 'Parcelas' }),
  Object.freeze({ key: 'maisAntiga', label: 'Mais antiga' }),
  Object.freeze({ key: 'dias', label: 'Dias de atraso' }),
  Object.freeze({ key: 'vencido', label: 'Vencido' }),
  Object.freeze({ key: 'comAcrescimo', label: 'Com multa e juros' }),
  Object.freeze({ key: 'contato', label: 'Último contato' }),
  Object.freeze({ key: 'plano', label: 'Plano' }),
  Object.freeze({ key: 'consultor', label: 'Consultor' }),
]);

const juntos = (parcelas, campo) => [...new Set(parcelas.map((p) => p[campo]))].join(' e ');

// Uma linha por cliente, com as parcelas dele que entraram na lista.
function porCliente(parcelas, hoje) {
  const gente = new Map();
  parcelas.forEach((p) => {
    const chave = p.leadId || p.id;
    if (!gente.has(chave)) gente.set(chave, []);
    gente.get(chave).push(p);
  });
  return [...gente].map(([id, lista]) => {
    const antiga = lista.reduce((a, b) => (b.dias > a.dias ? b : a));
    const contato = contatoDepoisDe(antiga.lead, null, '');
    return {
      ...antiga,
      id,
      qtd: lista.length,
      vencido: somaDe(lista, 'vencido'),
      comAcrescimo: somaDe(lista, 'vencido') + somaDe(lista, 'acrescimo'),
      owner: juntos(lista, 'owner'),
      plan: juntos(lista, 'plan'),
      contato,
      semFalar: contato ? diasEntre(diaEmBrasilia(contato), hoje) : null,
    };
  }).sort((a, b) => b.dias - a.dias || b.vencido - a.vencido || porNome(a, b));
}

export function inadimplenciaReport(ctx, { userIds = [], planoIds = [], profIds = [], recorte = null }) {
  const names = nomesDoFinanceiro(ctx);
  const hoje = hojeEmBrasilia(ctx.now);
  const parcelas = (ctx.titulos || [])
    .filter((t) => t.status === STATUS_TITULO.ABERTO && t.vencimento < hoje)
    .map((t) => {
      const linha = linhaDaParcela(t, { ctx, names });
      const dias = diasDeAtraso(t, hoje);
      const { multaCentavos, jurosCentavos } = acrescimoDe({ valorCentavos: t.valorCentavos, vencimento: t.vencimento, hoje, config: ctx.financeiro });
      const faixa = FAIXAS_DO_ATRASO.find((f) => dias <= f.ate);
      return {
        ...linha,
        dias,
        desde: dataDoDia(t.vencimento),
        vencido: Number(t.valorCentavos) || 0,
        acrescimo: multaCentavos + jurosCentavos,
        cuts: [...cortesDaParcela(linha), cutCode('situacao', faixa.id)],
      };
    })
    .filter(passaNosFiltros({ userIds, planoIds, profIds }));

  const cells = FAIXAS_DO_ATRASO.map(({ id, name, tone }) => {
    const key = cutCode('situacao', id);
    const lista = parcelas.filter((p) => p.cuts.includes(key));
    return { key, name, tone, count: somaDe(lista, 'vencido'), value: emReaisInteiros(somaDe(lista, 'vencido')), note: plural(new Set(lista.map((p) => p.leadId)).size, 'cliente', 'clientes') };
  });
  const byOwner = somaPorConsultor(parcelas, names, 'vencido');
  const byPlan = somaPorPlano(parcelas, 'vencido');
  const byTempo = porTempo(parcelas, (r) => r.vencido);
  const items = [...cells, ...byOwner, ...byPlan, ...byTempo];
  // O filtro corta parcela, e não cliente: a soma da lista é a do número clicado.
  const { cut, rows: cortadas } = applyCut(parcelas, recorte, new Set(items.map((i) => i.key)));
  const rows = porCliente(cortadas, hoje);
  return {
    at: ctx.now,
    total: new Set(parcelas.map((p) => p.leadId || p.id)).size,
    parcelas: parcelas.length,
    vencido: somaDe(parcelas, 'vencido'),
    comAcrescimo: somaDe(parcelas, 'vencido') + somaDe(parcelas, 'acrescimo'),
    soMinhas: soMinhas(ctx),
    cells,
    byOwner,
    byPlan,
    byTempo,
    cut,
    cutLabel: cut ? cutLabelOf(cut, items) : null,
    rows,
    exportColumns: INADIMPLENCIA_COLUMNS,
    exportRows: rows.map((r) => ({
      nome: r.name,
      ...contactCells(r.lead, ctx.now),
      parcelas: r.qtd,
      maisAntiga: fmtDate(r.desde),
      dias: r.dias,
      vencido: naPlanilha(r.vencido),
      comAcrescimo: naPlanilha(r.comAcrescimo),
      contato: fmtDate(r.contato),
      plano: r.plan,
      consultor: r.owner,
    })),
  };
}

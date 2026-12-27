// O fechamento do mês das Comissões (spec 2026-11-29-comissoes, seções 4 e 5).
// Puro: o que se grava no mês (stronix_comissao_fechamentos/AAAA-MM) e em cada
// pessoa (.../pessoas/{userId}), a leitura de volta e a ficha do extrato em
// PDF. A gravação mora em fechamentoWrites.js, que junta a academia e a hora do
// servidor. As chaves são as que as regras do Firestore aceitam
// (comissoesFechamentoRules.test.js).
import { getSafeDateOrNull } from '../dates.js';
import { fmtBRL } from '../format.js';
import { monthText } from '../operacional/month.js';
import { formaDoPremioTexto, metaDaLinhaTexto, parteDaEquipeTexto, regraDaLinhaDeMetaTexto } from './regras.js';

export const STATUS_FECHAMENTO = Object.freeze({ FECHADO: 'fechado', REABERTO: 'reaberto' });

// Sem undefined e sem Date: o Firestore recusa o undefined, e as linhas da conta
// guardam datas em texto.
const limpo = (x) => JSON.parse(JSON.stringify(x ?? null));
const lista = (x) => (Array.isArray(x) ? x : []);
const num = (x) => (Number.isFinite(Number(x)) ? Number(x) : 0);
const vazia = (userId) => ({ userId, vendas: [], metas: [], premios: [], descontos: [], porVenda: 0, porMeta: 0, porPremio: 0, descontoTotal: 0, total: 0 });

// O documento do mês, sem a academia e sem a hora (a gravação junta).
export function fechamentoParaGravar({ mes, regras, config, appUser, reaberturas = [] }) {
  return {
    mes,
    status: STATUS_FECHAMENTO.FECHADO,
    regras: limpo(regras || []),
    config: { quando: config?.quando ?? 'venda', canceladaDepois: config?.canceladaDepois ?? 'descontar', niveisMeta: config?.niveisMeta ?? 'alto', quandoAntes: limpo(config?.quandoAntes || []) },
    fechadoPorId: appUser?.id ?? null,
    fechadoPorNome: appUser?.name ?? null,
    reaberturas: limpo(reaberturas || []),
  };
}

// O documento de uma pessoa, sem a academia e sem a hora.
export function pessoaParaGravar({ mes, pessoa, nome, authUid }) {
  return {
    mes,
    userId: pessoa.userId,
    nome: nome || null,
    authUid: authUid || null,
    status: STATUS_FECHAMENTO.FECHADO,
    vendas: limpo(lista(pessoa.vendas)),
    metas: limpo(lista(pessoa.metas)),
    premios: limpo(lista(pessoa.premios)),
    descontos: limpo(lista(pessoa.descontos)),
    porVenda: num(pessoa.porVenda),
    porMeta: num(pessoa.porMeta),
    porPremio: num(pessoa.porPremio),
    descontoTotal: num(pessoa.descontoTotal),
    total: num(pessoa.total),
  };
}

// O documento de uma pessoa fechado antes do prêmio da equipe não tem as chaves
// do prêmio, que a regra do Firestore exige: o "Reabrir" grava as duas vazias,
// que valem o mesmo que a falta delas (prêmio zero).
export const chavesDoPremioQueFaltam = (data) => ({
  ...(Array.isArray(data?.premios) ? {} : { premios: [] }),
  ...(typeof data?.porPremio === 'number' ? {} : { porPremio: 0 }),
});

// Quem ganha documento ao fechar: quem teve comissão, quem vende e está ativo
// (com zero) e quem já tinha documento de um fechamento anterior (zerado, se
// saiu da conta). Assim o consultor sempre sabe se o mês está fechado.
// `existentes` são os documentos de antes (pessoaFechada): guardam o nome e o
// login de quem já não está na equipe.
export function pessoasDoFechamento({ resultado, vendedores = [], existentes = [], usersList = [] }) {
  const pessoas = resultado?.pessoas || [];
  const ids = [...new Set([...pessoas.map((p) => p.userId), ...vendedores.map((u) => u.id), ...existentes.map((p) => p.userId)])].filter(Boolean);
  return ids.map((id) => {
    const u = (usersList || []).find((x) => x.id === id);
    const antes = existentes.find((p) => p.userId === id);
    return { pessoa: pessoas.find((p) => p.userId === id) || vazia(id), nome: u?.name || antes?.nome || null, authUid: u?.authUid || antes?.authUid || null };
  });
}

// A equipe com quem saiu: o nome e o login de quem vendeu e já não tem cadastro
// vêm do contrato. Sem isso, a comissão dele fecharia sem dizer de quem é.
export function equipeComQuemSaiu(usersList, contratos) {
  const equipe = new Map((usersList || []).map((u) => [u.id, u]));
  (contratos || []).forEach((c) => {
    if (c?.consultantId && c.consultantName && !equipe.has(c.consultantId)) {
      equipe.set(c.consultantId, { id: c.consultantId, name: c.consultantName, authUid: c.consultantAuthUid || null });
    }
  });
  return [...equipe.values()];
}

// A leitura de volta.
export function pessoaFechada(id, data) {
  return {
    userId: data?.userId || id,
    mes: data?.mes || null,
    nome: data?.nome || null,
    authUid: data?.authUid || null,
    fechadoEm: getSafeDateOrNull(data?.fechadoEm),
    status: data?.status === STATUS_FECHAMENTO.FECHADO ? STATUS_FECHAMENTO.FECHADO : STATUS_FECHAMENTO.REABERTO,
    vendas: lista(data?.vendas),
    metas: lista(data?.metas),
    // O fechamento de antes do prêmio da equipe não tem as chaves: prêmio zero.
    premios: lista(data?.premios),
    descontos: lista(data?.descontos),
    porVenda: num(data?.porVenda),
    porMeta: num(data?.porMeta),
    porPremio: num(data?.porPremio),
    descontoTotal: num(data?.descontoTotal),
    total: num(data?.total),
  };
}

export function fechamentoLido(data) {
  if (!data) return null;
  return {
    status: data.status === STATUS_FECHAMENTO.FECHADO ? STATUS_FECHAMENTO.FECHADO : STATUS_FECHAMENTO.REABERTO,
    fechadoPorNome: data.fechadoPorNome || null,
    fechadoEm: getSafeDateOrNull(data.fechadoEm),
    reaberturas: lista(data.reaberturas),
  };
}

const reais = (c) => fmtBRL(c / 100);
const dataCurta = (d) => (d ? d.toLocaleDateString('pt-BR') : '');
const hhmm = (d) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;

// As linhas do extrato, na ordem: prêmios da equipe, metas, vendas e descontos. `tipoDe` dá o rótulo
// do tipo de venda. A linha por meta diz a meta e o nível ("Faturamento ·
// Supermeta"); a congelada antes dos níveis é da Meta.
export function linhasDoExtrato(pessoa, tipoDe) {
  return [
    ...lista(pessoa.premios).map((l) => ({
      id: l.chave, origem: l.nome, detalhe: ['Prêmio da equipe', metaDaLinhaTexto(l), formaDoPremioTexto(l)].filter(Boolean).join(' · '), regras: parteDaEquipeTexto(l), valor: l.valor,
    })),
    ...pessoa.metas.map((l) => ({ id: l.chave, origem: l.nome, detalhe: metaDaLinhaTexto(l), regras: regraDaLinhaDeMetaTexto(l), valor: l.valor })),
    ...pessoa.vendas.map((l) => ({
      id: l.chave,
      origem: l.cliente || 'Cliente',
      detalhe: [tipoDe(l.tipoVenda), l.parcela || l.plano].filter(Boolean).join(' · '),
      regras: (l.regras || []).map((r) => r.nome).join(' + '),
      valor: l.valor,
    })),
    ...pessoa.descontos.map((l) => ({
      id: l.chave,
      origem: l.cliente || 'Cliente',
      detalhe: descontoTexto(l),
      regras: 'Desconto',
      valor: -l.valor,
    })),
  ];
}

// O que diz a linha de desconto: a venda cancelada (na venda) ou o recebimento
// desfeito (no recebimento), com o mês que fechou com ela.
export const descontoTexto = (l) => (l.tipo === 'estorno'
  ? `Recebimento desfeito, recebido em ${monthText(l.mesDaVenda, { capitalized: false })}`
  : `Cancelada, vendida em ${monthText(l.mesDaVenda, { capitalized: false })}`);

// A ficha da folha do extrato (o ReportPrint dos Relatórios).
export function fichaDoExtrato({ pessoa, mes, fechamento, academy, author, at }) {
  const quem = fechamento?.fechadoPorNome ? ` por ${fechamento.fechadoPorNome}` : '';
  return {
    fields: [
      { label: 'Consultor', value: pessoa.nome || 'Pessoa fora da equipe' },
      { label: 'Mês', value: monthText(mes) },
      { label: 'Por venda e meta', value: reais(pessoa.porVenda + pessoa.porMeta) },
      ...(pessoa.porPremio ? [{ label: 'Prêmio da equipe', value: reais(pessoa.porPremio) }] : []),
      { label: 'Total', value: reais(pessoa.total), note: pessoa.descontoTotal ? `com ${reais(pessoa.descontoTotal)} de descontos` : null },
    ],
    cutLine: null,
    listNote: `Fechado em ${dataCurta(fechamento?.fechadoEm)}${quem}`,
    generated: `Gerado pelo STRONIX Gestão em ${dataCurta(at)} às ${hhmm(at)}${author ? ` por ${author}` : ''}`,
    academy: academy || '',
  };
}

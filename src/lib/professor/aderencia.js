// Aderência da carteira: por aluno-semana, de segunda a sexta, pelos dias com
// presença que a importação das planilhas da Next Fit grava
// (stronix_presencas/{leadId}_{AAAA-MM}: { leadId, mes, dias }, Professor e
// faltosos, PR 2A). O presencasPorSemana soma os dias de cada semana e entrega
// ao aderenciaPorSemana [{ leadId, semana: 'AAAA-MM-DD', presencas }]. A
// semana é aderente com presenças iguais ou acima da barra (2).
// O aluno conta na semana quando:
//   - o professor dele na segunda-feira (professorAt) é o professor;
//   - ele tem contrato da modalidade vigente na segunda às 00:00;
//   - ele já tinha contrato da modalidade (vigente ou trancado) no fim da
//     sexta anterior: é assim que a primeira semana do contrato fica fora, e a
//     renovação emendada não perde semana;
//   - nenhum dia de segunda a sexta, ao meio-dia, o encontra trancado.
// Só entram as semanas que já têm registro importado e que acabaram (sábado
// às 00:00 até o corte). Aluno sem registro na semana teve nenhuma presença.
// A lista começa na primeira semana com presença de alguém da turma, porque
// antes dela o registro não cobria a modalidade do professor. Sem nenhuma, volta
// vazia.
import { pct } from '../crm/stats.js';
import { fromDateInputValue, toDateInputValue } from '../dates.js';
import { professorAt } from '../professorHistory.js';
import { contratosDaModalidade, estadoEm } from './carteira.js';

export const BARRA_PADRAO = 2;

// As presenças por aluno e semana, a partir dos documentos por mês da
// importação. Cada dia de segunda a sexta com presença conta uma vez, pela
// catraca ou pela agenda, em qualquer modalidade. Sábado e domingo não contam.
// A semana é a segunda-feira ('AAAA-MM-DD'), e a que atravessa o fim do mês
// junta os dois documentos.
export function presencasPorSemana(docs) {
  const porChave = new Map();
  (docs || []).forEach((d) => {
    if (!d?.leadId || !d.dias) return;
    Object.keys(d.dias).forEach((iso) => {
      const data = fromDateInputValue(iso);
      if (!data || data.getDay() === 0 || data.getDay() === 6) return;
      const semana = toDateInputValue(new Date(data.getFullYear(), data.getMonth(), data.getDate() - ((data.getDay() + 6) % 7)));
      const chave = `${d.leadId}_${semana}`;
      const linha = porChave.get(chave) || { leadId: d.leadId, semana, presencas: 0 };
      linha.presencas += 1;
      porChave.set(chave, linha);
    });
  });
  return [...porChave.values()];
}

const dia = (segunda, n, hora = 0) => new Date(segunda.getFullYear(), segunda.getMonth(), segunda.getDate() + n, hora);

function contaNaSemana(contratos, segunda) {
  if (estadoEm(contratos, segunda) !== 'vigente') return false;
  if (!estadoEm(contratos, new Date(dia(segunda, -2).getTime() - 1))) return false;
  for (let n = 0; n < 5; n += 1) {
    if (estadoEm(contratos, dia(segunda, n, 12)) === 'trancado') return false;
  }
  return true;
}

// [{ semana, contam, aderentes, umaPresenca, nenhuma, taxa, umaIds, nenhumaIds }],
// da semana mais nova para a mais antiga. umaIds e nenhumaIds são os leads que
// vieram uma vez (com a barra acima de 2, os que vieram menos que ela) e os que
// não vieram: o "Ver quem chamar" da aba.
export function aderenciaPorSemana({ presencas, leads, contratos, planos, professor, asOf = new Date(), barra = BARRA_PADRAO }) {
  const porChave = new Map();
  const semanas = new Set();
  (presencas || []).forEach((p) => {
    if (!p?.leadId || !p?.semana) return;
    semanas.add(p.semana);
    porChave.set(`${p.leadId}_${p.semana}`, Number(p.presencas) || 0);
  });
  const leadsById = new Map((leads || []).map((l) => [l.id, l]));
  const daModalidade = contratosDaModalidade(contratos, professor, planos);
  const linhas = [];
  // Quantas linhas valem: até a semana mais antiga com presença de alguém da
  // turma. Antes dela o registro ainda não cobria a modalidade.
  let ateOnde = 0;
  [...semanas].sort().reverse().forEach((semana) => {
    const segunda = fromDateInputValue(semana);
    if (!segunda || dia(segunda, 5) > asOf) return;
    let algumRegistro = false;
    const linha = { semana, contam: 0, aderentes: 0, umaPresenca: 0, nenhuma: 0, umaIds: [], nenhumaIds: [] };
    daModalidade.forEach((lista, leadId) => {
      const lead = leadsById.get(leadId);
      if (!lead || professorAt(lead, segunda) !== professor?.id || !contaNaSemana(lista, segunda)) return;
      const n = porChave.get(`${leadId}_${semana}`) || 0;
      if (n > 0) algumRegistro = true;
      linha.contam += 1;
      if (n >= barra) linha.aderentes += 1;
      else if (n > 0) { linha.umaPresenca += 1; linha.umaIds.push(leadId); } else { linha.nenhuma += 1; linha.nenhumaIds.push(leadId); }
    });
    linhas.push({ ...linha, taxa: pct(linha.aderentes, linha.contam) });
    if (algumRegistro) ateOnde = linhas.length;
  });
  // O relatório da Next Fit cobria só o funcional, e a catraca começou depois:
  // as semanas de antes não têm registro da turma de musculação, e isso é "sem
  // dados", não 0%. Sem presença em semana nenhuma, a lista é vazia.
  return linhas.slice(0, ateOnde);
}

// Aluno-semanas aderentes ÷ que contam, nas semanas com a segunda-feira em
// [inicio, fim).
export function aderenciaDoSemestre(linhas, { inicio, fim }) {
  let contam = 0;
  let aderentes = 0;
  (linhas || []).forEach((l) => {
    const segunda = fromDateInputValue(l?.semana);
    if (!segunda || segunda < inicio || segunda >= fim) return;
    contam += l.contam;
    aderentes += l.aderentes;
  });
  return { contam, aderentes, taxa: pct(aderentes, contam) };
}

// Os pedaços do período (pecasDaAderencia, em src/lib/carreira/periodo.js) e
// a nota: a média das taxas dos pedaços fechados (fim até o corte). Com um só
// fechado, vale ele.
export function aderenciaDoAno(linhas, pecas, asOf = new Date()) {
  const semestres = (pecas || []).map((s) => ({ ...s, fechado: s.fim <= asOf, ...aderenciaDoSemestre(linhas, s) }));
  const taxas = semestres.filter((s) => s.fechado && s.taxa != null).map((s) => s.taxa);
  return { semestres, nota: taxas.length ? Math.round(taxas.reduce((a, b) => a + b, 0) / taxas.length) : null };
}

// O número da lista e do placar: a nota quando já há pedaço fechado; antes
// disso, a taxa do pedaço em andamento (emAndamento). Null sem semana.
export function aderenciaResumo(linhas, pecas, asOf = new Date()) {
  const ano = aderenciaDoAno(linhas, pecas, asOf);
  if (ano.nota != null) return { ...ano, taxa: ano.nota, emAndamento: false };
  const atual = [...ano.semestres].reverse().find((sm) => sm.inicio <= asOf && sm.taxa != null) ?? null;
  return { ...ano, taxa: atual?.taxa ?? null, emAndamento: atual != null };
}

// O semestral (plano de carreira, PR 3): o período inteiro é a unidade. Soma
// as semanas de todos os pedaços, porque no semestral de junho e dezembro o
// segundo período tem o pedaço de junho (um mês) e o de julho a novembro, e a
// média dos dois daria a junho o peso de cinco meses. A nota sai quando todos
// os pedaços fecham; antes disso, a taxa até agora com `emAndamento`.
export function aderenciaSomada(linhas, pecas, asOf = new Date()) {
  const semestres = (pecas || []).map((s) => ({ ...s, fechado: s.fim <= asOf, ...aderenciaDoSemestre(linhas, s) }));
  const contam = semestres.reduce((a, s) => a + s.contam, 0);
  const aderentes = semestres.reduce((a, s) => a + s.aderentes, 0);
  const taxa = pct(aderentes, contam);
  const fechado = semestres.length > 0 && semestres.every((s) => s.fechado);
  return { semestres, nota: fechado ? taxa : null, taxa, emAndamento: !fechado && taxa != null };
}

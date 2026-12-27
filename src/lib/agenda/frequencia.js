// src/lib/agenda/frequencia.js
// A aba Frequência da ficha (Presenças e Aulas numa aba só, mockup A de
// 03/12/2026): as aulas do aluno em cada dia do mês que o calendário mostra,
// com um estado só por aula, e os textos do balão do dia. Conta pura: nada de
// Firestore nem de tela.
import { aulasDaSemana, instanteDaAula, segundaDe } from './semana.js';
import { somarDias, diasEntre, diaValido } from '../faltosos/dias.js';

const lista = (v) => (Array.isArray(v) ? v : []);
const tempo = (agora) => (agora instanceof Date ? agora.getTime() : Number.isFinite(agora) ? agora : Date.now());

// Como cada reserva entra no calendário:
// presente e faltou (o professor confirmou a aula), veio (passou na catraca, mas
// o professor disse que não fez a aula), cancelou (o aluno),
// academia (a aula ou a reserva cancelada pela academia), liberada (a vaga que o
// sistema soltou: trancado, sem contrato ou contrato cancelado), passou (a aula
// gravada que já aconteceu sem desfecho) e marcada (a que ainda vem).
export const ESTADOS_DA_AULA = Object.freeze(['presente', 'faltou', 'veio', 'cancelou', 'academia', 'liberada', 'passou', 'marcada']);

function estadoDe(aula, r, passou) {
  if (aula.status === 'cancelada' || r.canceladaComo === 'academia') return 'academia';
  if (r.status === 'presente') return 'presente';
  if (r.status === 'faltou') return r.veioNaAcademia ? 'veio' : 'faltou';
  if (r.status === 'cancelada') return r.canceladaComo ? 'liberada' : 'cancelou';
  return passou ? 'passou' : 'marcada';
}

// As aulas do aluno nas semanas que cobrem o mês `mes` (AAAA-MM), por dia, e
// cada aula da semana pela chave (para o Cancelar do balão). A aula que já
// começou só entra se foi gravada (decisão 17 do PR 2: a fixa que ninguém tocou
// não vira histórico). A futura vem da grade de agora com os fixos, como nas
// próximas aulas; a reserva de quem não ocupa vaga (`fora`) não aparece.
export function aulasDoMes({ leadId, grades, fixos, docs, mes, agora, foraDe = null } = {}) {
  const porDia = new Map();
  const porChave = new Map();
  if (!leadId || !/^\d{4}-\d{2}$/.test(String(mes ?? ''))) return { porDia, porChave };
  const t = tempo(agora);
  const primeiro = `${mes}-01`;
  let fim = primeiro;
  for (let d = primeiro; d && d.startsWith(mes); d = somarDias(d, 1)) fim = d;
  for (let segunda = segundaDe(primeiro); segunda && segunda <= fim; segunda = somarDias(segunda, 7)) {
    for (const a of aulasDaSemana({ grades, fixos, docs, segunda, agora, foraDe })) {
      porChave.set(a.chave, a);
      if (!a.dia.startsWith(mes)) continue;
      const passou = (instanteDaAula(a.dia, a.inicio)?.getTime() ?? Infinity) <= t;
      if (passou && !a.gravada) continue;
      const doAluno = lista(a.reservas).filter((r) => r?.leadId === leadId);
      if (!doAluno.length) continue;
      const r = a.status === 'cancelada'
        ? (doAluno.find((x) => x.creditoDaAcademia === true) ?? doAluno[0])
        : (doAluno.find((x) => x.status !== 'cancelada') ?? doAluno[0]);
      if (r.fora && !passou) continue;
      const item = {
        chave: a.chave, dia: a.dia, inicio: a.inicio, modalidadeId: a.modalidadeId, gradeId: a.gradeId,
        professorName: a.professorName ?? null, origem: r.origem ?? null, estado: estadoDe(a, r, passou),
        noPrazo: typeof r.canceladaNoPrazo === 'boolean' ? r.canceladaNoPrazo : null,
        canceladaComo: r.canceladaComo ?? null, excecao: Boolean(r.excecao),
      };
      if (!porDia.has(a.dia)) porDia.set(a.dia, []);
      porDia.get(a.dia).push(item);
    }
  }
  for (const v of porDia.values()) v.sort((x, y) => String(x.inicio).localeCompare(String(y.inicio)));
  return { porDia, porChave };
}

const ORIGEM = { fixo: 'Horário fixo', reposicao: 'Reposição', checkin: 'Aula avulsa', avulsa: 'Aula avulsa' };
export const origemTexto = (origem) => ORIGEM[origem] ?? 'Aula avulsa';
const LIBERADA = { trancado: 'Contrato trancado.', 'sem-contrato': 'Sem contrato no dia.', contrato: 'Contrato cancelado.', reagendada: 'Reagendada para outro horário.' };

// A linha do balão do dia para uma aula: { tom, titulo, sub }. `nomeMod` dá o
// nome da modalidade.
export function linhaDaAula(a, nomeMod = () => '') {
  const t = `${nomeMod(a.modalidadeId) || 'aula'} às ${a.inicio}`;
  const origem = `${origemTexto(a.origem)}${a.excecao ? ', com exceção' : ''}`;
  const com = a.professorName ? `, com ${a.professorName}` : '';
  switch (a.estado) {
    case 'presente': return { tom: 'aula', titulo: `Fez a aula de ${t}`, sub: `${origem}${com}.` };
    case 'faltou': return { tom: 'faltou', titulo: `Faltou à aula de ${t}`, sub: `${origem}${com}.` };
    case 'veio': return { tom: 'veio', titulo: `Veio à academia, mas não fez a aula de ${t}`, sub: `${origem}${com}. Contou na semana.` };
    case 'cancelou': return {
      tom: 'cancelada', titulo: `Cancelou a aula de ${t}`,
      sub: a.noPrazo === true ? 'Cancelada no prazo.' : a.noPrazo === false ? 'Cancelada fora do prazo. Contou na semana.' : 'Cancelada.',
    };
    case 'academia': return { tom: 'cancelada', titulo: `Aula de ${t} cancelada pela academia`, sub: `${origem}.` };
    case 'liberada': return { tom: 'cancelada', titulo: `Aula de ${t} liberada`, sub: LIBERADA[a.canceladaComo] ?? 'Vaga liberada.' };
    case 'passou': return { tom: 'aula', titulo: `Aula de ${t}`, sub: `${origem}${com}.` };
    default: return { tom: 'marcada', titulo: `Aula marcada: ${t}`, sub: `${origem}${com}.` };
  }
}

// "aula de Pilates às 07:00 marcada", para o nome do dia no leitor de tela.
const FALA = {
  presente: 'feita', faltou: 'com falta', veio: 'não feita, mas veio à academia', cancelou: 'cancelada', academia: 'cancelada pela academia',
  liberada: 'liberada', passou: '', marcada: 'marcada',
};
export function falaDasAulas(aulas, nomeMod = () => '') {
  return lista(aulas).map((a) => `aula de ${nomeMod(a.modalidadeId) || 'agenda'} às ${a.inicio}${FALA[a.estado] ? ` ${FALA[a.estado]}` : ''}`).join(', ');
}

// Faltas em aula marcada nos últimos 30 dias (hoje e os 29 antes). Conta só a
// falta; o cancelamento fora do prazo e quem veio à academia sem fazer a aula não
// entram. `null` enquanto nenhuma aula do aluno foi confirmada, para a tela não
// mostrar um zero que não foi medido.
export function faltasEm30({ docs, leadId, hojeDia } = {}) {
  if (!diaValido(hojeDia)) return null;
  let comDesfecho = false;
  let faltas = 0;
  for (const d of lista(docs)) {
    for (const r of lista(d?.reservas)) {
      if (r?.leadId !== leadId) continue;
      if (r.status === 'presente' || r.status === 'faltou') comDesfecho = true;
      const n = diasEntre(d.dia, hojeDia);
      if (r.status === 'faltou' && !r.veioNaAcademia && n != null && n >= 0 && n < 30) faltas += 1;
    }
  }
  return comDesfecho ? faltas : null;
}

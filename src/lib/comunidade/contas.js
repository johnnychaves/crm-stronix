// As contas da Comunidade: quem treinou, quantos dias contam, as semanas
// seguidas, o ranking e quem bateu a própria meta. Tudo sai da presença da
// catraca. Puro: a api/ lê.
import { diasEntre, somarDias } from '../faltosos/dias.js';
import { somarMes, ultimoDiaDoMes } from './config.js';

// Um treino por dia e, no ranking, até 5 por semana: descansar não custa lugar.
export const TETO_DA_SEMANA = 5;
export const LUGARES = 10;
export const MURAL_MAX = 60;
// Quem não tem treino montado no STRONIX Coach entra com 2 dias por semana.
export const META_PADRAO = 2;
const MAIOR_DE_IDADE = 18;
// 04/01/2027 foi uma segunda-feira: serve de régua para achar as outras.
const UMA_SEGUNDA = '2027-01-04';

export function segundaDe(dia) {
  const passou = diasEntre(UMA_SEGUNDA, dia) % 7;
  return somarDias(dia, -((passou + 7) % 7));
}

const porSemana = (dias) => {
  const m = new Map();
  for (const d of new Set(dias)) m.set(segundaDe(d), (m.get(segundaDe(d)) ?? 0) + 1);
  return m;
};

export const diasQueContam = (dias) => [...porSemana(dias).values()].reduce((s, n) => s + Math.min(TETO_DA_SEMANA, n), 0);

// Semanas seguidas com pelo menos um treino, terminando em `ate` (uma segunda).
function seguidasAte(semanas, ate) {
  let n = 0;
  for (let s = ate; semanas.has(s); s = somarDias(s, -7)) n += 1;
  return n;
}

// O que muda uma vez por mês, guardado para não reler meses inteiros a cada
// conta: as semanas seguidas até o domingo antes da semana do dia 1º, e os dias
// de lá até o fim do mês passado.
export function baseDoAluno(diasDeAntes, mes) {
  const corte = segundaDe(`${mes}-01`);
  const semanaPassada = somarDias(corte, -7);
  return {
    seguidas: seguidasAte(porSemana(diasDeAntes), semanaPassada),
    cauda: [...new Set(diasDeAntes)].filter((d) => d >= semanaPassada).sort(),
  };
}

// A semana de hoje soma quando a pessoa treina, e não quebra nada antes disso.
export function semanasSeguidas({ base, dias, mes, hoje }) {
  const corte = segundaDe(`${mes}-01`);
  const semanas = porSemana([...(base?.cauda ?? []), ...dias]);
  const agora = segundaDe(hoje);
  let n = 0;
  let s = semanas.has(agora) ? agora : somarDias(agora, -7);
  for (; s >= corte && semanas.has(s); s = somarDias(s, -7)) n += 1;
  return s < corte ? n + (base?.seguidas ?? 0) : n;
}

// Bateu a própria meta na semana passada ou já bateu nesta.
export function bateuAPropriaMeta({ base, dias, hoje, alvo }) {
  const semanas = porSemana([...(base?.cauda ?? []), ...dias]);
  const agora = segundaDe(hoje);
  const meta = Number.isInteger(alvo) && alvo >= 1 && alvo <= 7 ? alvo : META_PADRAO;
  return Math.max(semanas.get(agora) ?? 0, semanas.get(somarDias(agora, -7)) ?? 0) >= meta;
}

// Menor de idade pela marca do cadastro ou pela data de nascimento, porque o
// cadastro pode ter só uma das duas.
export function ehMenor(lead, hoje) {
  const n = lead?.nascimento;
  if (n) return `${Number(n.slice(0, 4)) + MAIOR_DE_IDADE}${n.slice(4)}` > hoje;
  return lead?.isMinor === true;
}

export const MOTIVO_SEM_NOME = Object.freeze({ PEDIU: 'pediu', MENOR: 'menor' });
// Por que o nome não aparece para os colegas; null quando aparece.
export function motivoSemNome(lead, hoje) {
  if (lead?.comunidadeSemNome === true) return MOTIVO_SEM_NOME.PEDIU;
  if (ehMenor(lead, hoje) && lead?.comunidadeResponsavelOk !== true) return MOTIVO_SEM_NOME.MENOR;
  return null;
}

const melhorQue = (a, b) => a.dias > b.dias || (a.dias === b.dias && a.semanas > b.semanas);

// O retrato do mês: o que todos veem. `alunos` são os clientes de agora
// ({ id, nome, foto } com nome null para quem não aparece e `foto` só com a versão) e `presencas`, os dias do mês
// de todo mundo que passou na catraca, menos o cliente de teste.
export function montarRetrato({ mes, hoje, alunos, presencas, bases = {}, metas = {} }) {
  const ultimo = Number((hoje.slice(0, 7) === mes ? hoje : ultimoDiaDoMes(mes)).slice(8));
  const porDia = Array(ultimo).fill(0);
  const diasDe = new Map();
  for (const { leadId, dias } of presencas) {
    const validos = [...new Set(dias)].filter((d) => d.slice(0, 7) === mes && d <= hoje).sort();
    for (const d of validos) porDia[Number(d.slice(8)) - 1] += 1;
    if (validos.length) diasDe.set(leadId, validos);
  }
  const pessoas = [];
  const mural = [];
  for (const { id, nome } of alunos) {
    const dias = diasDe.get(id) ?? [];
    const conta = { base: bases[id], dias, hoje };
    if (nome && bateuAPropriaMeta({ ...conta, alvo: metas[id] })) mural.push({ id, nome });
    if (dias.length) pessoas.push({ id, nome, dias: diasQueContam(dias), semanas: semanasSeguidas({ ...conta, mes }) });
  }
  const noRanking = pessoas.filter((p) => p.nome)
    .sort((a, b) => b.dias - a.dias || b.semanas - a.semanas || a.nome.localeCompare(b.nome, 'pt-BR'))
    .map(({ id, nome, dias, semanas }) => ({ id, nome, dias, semanas }));
  return { mes, hoje, porDia, total: porDia.reduce((s, n) => s + n, 0), noRanking, mural: mural.sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')).map((p) => p.id), nomes: porId(alunos, 'nome'), fotos: porId(alunos, 'foto') };
}
const porId = (alunos, campo) => Object.fromEntries(alunos.filter((a) => a.nome && a[campo]).map((a) => [a.id, a[campo]]));

const lugarDe = (lista, p) => 1 + lista.filter((o) => melhorQue(o, p)).length;

// Os primeiros lugares. Empate em dias e em semanas divide o lugar; quem empata
// com o último da lista e não coube aparece na conta `empatados`.
export function primeirosLugares(noRanking) {
  const lista = noRanking.slice(0, LUGARES).map((p) => ({ id: p.id, lugar: lugarDe(noRanking, p), nome: p.nome, dias: p.dias, semanas: p.semanas }));
  const fim = lista.at(-1);
  const empatados = fim ? noRanking.slice(LUGARES).filter((p) => p.dias === fim.dias && p.semanas === fim.semanas).length : 0;
  return { lista, empatados };
}

// O que só a própria pessoa vê. O lugar vem apenas na metade de cima; na outra,
// ficam os dias dela e quantas pessoas ela passa treinando hoje.
export function meuLugar({ leadId, noRanking, dias, base, mes, hoje }) {
  const outros = noRanking.filter((p) => p.id !== leadId);
  const eu = { dias: diasQueContam(dias), semanas: semanasSeguidas({ base, dias, mes, hoje }) };
  const treinouHoje = dias.includes(hoje);
  const lugar = eu.dias ? lugarDe(outros, eu) : null;
  const comHoje = [...dias, hoje];
  const depois = { dias: diasQueContam(comHoje), semanas: semanasSeguidas({ base, dias: comHoje, mes, hoje }) };
  const passa = treinouHoje ? 0 : (lugar ?? outros.length + 1) - lugarDe(outros, depois);
  return {
    dias: eu.dias,
    treinos: dias.length,
    semanas: eu.semanas,
    treinouHoje,
    lugar: lugar && lugar <= Math.ceil((outros.length + 1) / 2) ? lugar : null,
    passa: Math.max(0, passa),
  };
}

// O dia em que a soma chegou na meta; null enquanto não chegou.
export function diaDaMeta(porDia, alvo, mes) {
  if (!alvo) return null;
  let soma = 0;
  for (let i = 0; i < porDia.length; i += 1) {
    soma += porDia[i];
    if (soma >= alvo) return `${mes}-${String(i + 1).padStart(2, '0')}`;
  }
  return null;
}

export const mesesDaBase = (mes) => Array.from({ length: 12 }, (_, i) => somarMes(mes, i - 12));

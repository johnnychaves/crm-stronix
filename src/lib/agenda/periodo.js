// src/lib/agenda/periodo.js
// O período das reposições em texto. Puro, sem import: o aluno.js e o
// reposicao.js usam, e o reposicao.js importa o aluno.js.
const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const mes = (dia) => MESES[Number(String(dia).slice(5, 7)) - 1];

// "nesta semana", "em dezembro", "no contrato".
export const textoDoPeriodo = (periodo, dia) => (periodo === 'semana' ? 'nesta semana' : periodo === 'contrato' ? 'no contrato' : `em ${mes(dia)}`);
// "da semana", "de dezembro", "do contrato".
export const nomeDoPeriodo = (periodo, dia) => (periodo === 'semana' ? 'da semana' : periodo === 'contrato' ? 'do contrato' : `de ${mes(dia)}`);

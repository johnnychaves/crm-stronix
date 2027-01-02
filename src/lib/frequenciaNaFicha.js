// O que a aba Frequência da ficha escreve e mostra, sem tela e sem banco: os
// textos dos dias e dos horários e a situação de cada aula no quadro do Pôr
// horário fixo. As duas fichas (a do Stronilead e a da Gestão) leem daqui.
import { ddmm, diasEntre } from './faltosos/dias.js';
import { DIAS_DA_SEMANA } from './agenda/grades.js';
import { aulasDaSemana, segundaDe } from './agenda/semana.js';
import { contaNaSemana } from './agenda/reposicao.js';

export const lista = (v) => (Array.isArray(v) ? v : []);
export const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;
export const capital = (s) => s.charAt(0).toUpperCase() + s.slice(1);
export const DIA_NOME = (ds) => DIAS_DA_SEMANA.find((d) => d.id === Number(ds))?.nome ?? '';
export const diaSemanaDe = (dia) => (diasEntre(segundaDe(dia), dia) ?? 0) + 1;
export const quando = (dia, inicio) => `${DIA_NOME(diaSemanaDe(dia))}, ${ddmm(dia)} às ${inicio}`;
export const diaCurto = (dia) => `${DIA_NOME(diaSemanaDe(dia)).toLowerCase()}, ${ddmm(dia)}`;
export const comArtigo = (dia) => `${diaSemanaDe(dia) >= 6 ? 'o' : 'a'} ${diaCurto(dia)}`;
export const ehDoAluno = (leadId) => (r) => r?.leadId === leadId;
export const maior = (a, b) => (a && b && a > b ? a : b || a);
// "segunda às 07:00, quarta às 07:00 e sexta às 07:00".
export const emLista = (xs) => (xs.length <= 1 ? xs.join('') : `${xs.slice(0, -1).join(', ')} e ${xs[xs.length - 1]}`);
export const horaTexto = (h) => `${DIA_NOME(h.diaSemana).toLowerCase()} às ${h.inicio}`;
export const tomDe = (e) => (e.tipo === 'falta' ? (e.urgente ? 'rose' : 'amber')
  : e.tipo === 'risco' ? (e.nivel === 'alto' ? 'rose' : 'amber')
    : e.tipo === 'ok' ? 'emerald' : 'slate');

// A aula da semana do crédito que tomou o lugar dele: a primeira que conta e não
// é reposição depois do dia do crédito (ou, sem ela, a última da semana).
export function quemOcupou({ c, leadId, modalidadeId, grades, fixos, docs, foraDe }) {
  const segunda = segundaDe(c.dia);
  const daSemana = aulasDaSemana({ grades, fixos, docs: docs.filter((d) => segundaDe(d?.dia) === segunda), segunda, foraDe, foraNoPassado: true })
    .filter((a) => a.modalidadeId === modalidadeId && a.status !== 'cancelada'
      && a.reservas.some((r) => ehDoAluno(leadId)(r) && !r.fora && r.origem !== 'reposicao' && contaNaSemana(r)));
  const depois = daSemana.find((a) => a.dia > c.dia || (a.dia === c.dia && String(a.inicio) > String(c.inicio)));
  return depois ?? daSemana[daSemana.length - 1] ?? null;
}

// O que cada aula do quadro do Pôr horário fixo diz: as vagas de fixo que
// sobram, a que já é do aluno, a sem vaga e a que não serve. Devolve a função
// que o QuadroSemana chama em cada aula.
export function infoDoQuadroDeFixos({ opcoes, escolhidas }) {
  const marcadas = new Set(escolhidas.map((o) => o.key));
  const porKey = new Map(opcoes.map((o) => [o.key, o]));
  return (g, x) => {
    const o = porKey.get(`${g.id}|${x.id}`);
    if (!o) return null;
    const quem = `${DIA_NOME(x.diaSemana).toLowerCase()} às ${x.inicio}${g.professorName ? `, com ${g.professorName}` : ''}`;
    if (o.sit.pode) {
      const total = Number(x.vagas) || 0;
      return {
        texto: `${o.vagas} ${o.vagas === 1 ? 'livre' : 'livres'}`, curto: String(o.vagas), estado: 'livre',
        fracao: total > 0 ? (total - o.vagas) / total : 0, rotulo: `${capital(quem)}: ${plural(o.vagas, 'vaga de fixo', 'vagas de fixo')}`,
        selecionada: marcadas.has(o.key),
      };
    }
    if (o.sit.motivo === 'ja-fixo') return { texto: 'Já é fixo', curto: 'Fixo', estado: 'passou', fracao: 0, rotulo: `${capital(quem)}: já é horário fixo do aluno` };
    if (o.sit.motivo === 'sem-vaga') return { texto: 'Sem vaga', curto: `${x.vagas}/${x.vagas}`, estado: 'cheia', fracao: 1, rotulo: `${capital(quem)}: sem vaga de fixo` };
    return { texto: 'Indisponível', curto: '–', estado: 'passou', fracao: 0, rotulo: `${capital(quem)}: ${o.sit.texto}` };
  };
}

// As contas da tela Pesquisas (src/views/pesquisas/, proposta aprovada pelo
// Johnny em 22/12/2026). Puro: recebe as pesquisas, os totais e as respostas já
// lidos. As notas saem das mesmas contas da carreira do professor
// (src/lib/professor/), então o número daqui é o que entra no plano de carreira.
import { npsDe } from './professor/nps.js';
import { estadoDaPesquisa, notaDaAcademia, nuncaRecebeu, pesquisaEmCurso, principalDe, progressoDaTurma, respostasDaPesquisa } from './professor/pesquisas.js';

// As pesquisas que têm o que mostrar, da mais nova para a mais antiga: saem o
// rascunho e a encerrada antes de começar.
export const pesquisasDaTela = (pesquisas, hoje) => (pesquisas || [])
  .filter((p) => estadoDaPesquisa(p, hoje) !== 'rascunho' && !nuncaRecebeu(p))
  .sort((a, b) => String(b.inicio).localeCompare(String(a.inicio)));

// A que a tela abre: a que está aberta, quando já começou; senão a última com
// resposta; senão a mais nova. `lista` é a do pesquisasDaTela.
export function pesquisaPadrao(lista, totais, hoje) {
  const aberta = pesquisaEmCurso(lista, hoje);
  if (aberta && hoje >= aberta.inicio) return aberta;
  return lista.find((p) => respostasDaPesquisa(p, totais).respostas > 0) ?? lista[0] ?? null;
}

// A nota da academia em cada pesquisa até a escolhida, da mais antiga para a
// mais nova. A que não perguntou da academia, ou não teve resposta, fica fora.
export const PONTOS_DA_EVOLUCAO = 6;
export const evolucaoDaAcademia = (lista, totais, escolhida) => lista
  .filter((p) => p.inicio <= escolhida.inicio)
  .map((p) => ({ id: p.id, nome: p.nome, nps: notaDaAcademia(p, totais)?.nps ?? null }))
  .filter((p) => p.nps != null)
  .slice(0, PONTOS_DA_EVOLUCAO)
  .reverse();

const medida = (pesquisa, total) => npsDe({ ...total, turma: pesquisa.turmas[total?.professorId] }, { principalId: principalDe(pesquisa)?.id });
const totalDoProfessor = (totais, pesquisaId, professorId) => (totais || []).find((t) => t.pesquisaId === pesquisaId && t.professorId === professorId) ?? null;

// A pesquisa anterior à escolhida, para a coluna de comparação.
export const pesquisaAnterior = (lista, escolhida) => lista.find((p) => p.inicio < escolhida.inicio) ?? null;

// Uma linha por professor com turma na pesquisa: a nota (null enquanto não
// vale), a da pesquisa anterior, quantos deram cada faixa de nota e quem
// respondeu. A nota mais alta primeiro, e sem nota no fim, pelo nome.
export function linhasDosProfessores({ pesquisa, anterior, totais, professores }) {
  const porId = new Map((professores || []).map((p) => [p.id, p]));
  const nomeDe = (l) => String(l.prof?.nome || '');
  return Object.entries(pesquisa?.turmas || {})
    .filter(([, n]) => Number(n) > 0)
    .map(([id, n]) => {
      const total = totalDoProfessor(totais, pesquisa.id, id);
      const antes = anterior ? totalDoProfessor(totais, anterior.id, id) : null;
      const faixas = total?.porPergunta?.[principalDe(pesquisa)?.id];
      const respostas = Number(total?.respostas) || 0;
      return {
        id,
        prof: porId.get(id) ?? null,
        turma: Number(n),
        respostas,
        nota: total ? medida(pesquisa, total).nota : null,
        antes: antes && Number(anterior.turmas?.[id]) > 0 ? medida(anterior, antes).nota : null,
        promotores: Number(faixas?.promotores) || 0,
        neutros: Number(faixas?.neutros) || 0,
        detratores: Number(faixas?.detratores) || 0,
        progresso: progressoDaTurma(n, respostas),
      };
    })
    .sort((a, b) => (b.nota ?? -1) - (a.nota ?? -1) || nomeDe(a).localeCompare(nomeDe(b), 'pt-BR'));
}

// Por que o professor ainda está sem nota.
export const semNotaTexto = ({ nuncaVale, faltam }) => (nuncaVale
  ? 'Turma com menos de 10 alunos'
  : `${faltam === 1 ? 'Falta 1 resposta' : `Faltam ${faltam} respostas`}`);

// Os grupos do filtro de comentários, pela nota mais baixa que o aluno deu.
export const GRUPOS_DE_NOTA = Object.freeze([
  ['baixa', 'Nota baixa'],
  ['neutros', 'Neutros'],
  ['alta', 'Nota alta'],
]);
export function grupoDaResposta(atendimento, academia) {
  const notas = [atendimento, academia].filter(Number.isInteger);
  if (!notas.length) return null;
  const menor = Math.min(...notas);
  return menor <= 6 ? 'baixa' : menor <= 8 ? 'neutros' : 'alta';
}

const instante = (r) => r.criadaEm?.toMillis?.() ?? null;

// As respostas que têm comentário, da mais nova para a mais antiga.
export function comentariosDaPesquisa(respostas, pesquisa) {
  const principalId = principalDe(pesquisa)?.id;
  return (respostas || [])
    .filter((r) => String(r.comentario || '').trim())
    .map((r) => {
      const atendimento = Number.isInteger(r.notas?.[principalId]) ? r.notas[principalId] : null;
      const academia = Number.isInteger(r.notaAcademia) ? r.notaAcademia : null;
      return {
        id: r.id,
        leadId: r.leadId,
        nome: r.nome || 'Aluno',
        professorId: r.professorId || null,
        texto: String(r.comentario).trim(),
        atendimento,
        academia,
        grupo: grupoDaResposta(atendimento, academia),
        ms: instante(r),
      };
    })
    .sort((a, b) => (b.ms ?? 0) - (a.ms ?? 0));
}

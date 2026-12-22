// A pesquisa de NPS dos alunos (spec 2026-11-24-perfil-do-professor, plano do
// PR 4). Início e fim são o dia inteiro, em texto 'AAAA-MM-DD', sem fuso: o
// navegador compara com o dia local e o servidor, com o dia de Brasília. A
// situação gravada só muda pelo gestor, e a pesquisa aberta cujo fim passou
// conta como encerrada sem ninguém gravar nada.
import { getSafeDateOrNull } from '../dates.js';
import { dayKeyOf } from '../operacional/month.js';
import { chaveDaPesquisa } from '../carreira/periodo.js';
import { carteiraAt, estadoEm } from './carteira.js';
import { npsDe, npsDoAno, RESPOSTAS_MINIMAS } from './nps.js';
import { pct } from '../crm/stats.js';

// A pergunta principal fala do atendimento, com o nome de quem dá a aula
// (Johnny, 22/12/2026). O [professor] vira o nome na hora de mostrar.
export const PERGUNTA_PRINCIPAL_PADRAO = 'De 0 a 10, como você avalia o atendimento de [professor]?';
const PERGUNTA_ANTIGA = 'De 0 a 10, quanto você recomendaria essas aulas a um amigo?';
export const MAX_PERGUNTAS = 5;

// A segunda avaliação é a da academia, com o texto fixo. A nota tem total
// próprio, sem professorId: nunca entra na conta de nenhum professor.
export const PERGUNTA_ACADEMIA = 'De 0 a 10, quanto você recomendaria a academia a um amigo?';
export const ACADEMIA_ID = 'academia';
export const COMENTARIO_MAX = 500;

// Como a frase chama quem dá a aula, pelo `tratamento` do cadastro (as opções
// da tela são o TRATAMENTOS de `equipe/ficha.js`). Sem escolha, só o nome.
const ehTratamento = (t) => t === 'professor' || t === 'professora';

// A palavra antes do [professor] acompanha quem dá a aula, porque o gestor pode
// escrever "de", "do" ou "do professor [professor]" na pergunta dele.
const DE = Object.freeze({ professor: 'do ', professora: 'da ', soNome: 'de ' });
const LIGACAO = Object.freeze({
  de: DE, do: DE, da: DE,
  o: { professor: 'o ', professora: 'a ', soNome: '' },
  ao: { professor: 'ao ', professora: 'à ', soNome: 'a ' },
  com: { professor: 'com o ', professora: 'com a ', soNome: 'com ' },
});
// Sem lookbehind, que derruba o Safari antigo.
const ANTES_DO_NOME = /(^|[^\p{L}])(de|do|da|o|ao|com) (?:professora? )?\[professor\]/gu;

// O texto que o aluno lê: "o atendimento do professor Bruno", "da professora
// Ana" ou, sem o tratamento no cadastro, "de Bruno". Sem professor (a lista da
// gestão), "do professor".
export function textoDaPergunta(texto, professor) {
  const nome = String(professor?.nome || '').trim().split(/\s+/)[0];
  const trato = ehTratamento(professor?.tratamento) ? professor.tratamento : null;
  const quem = !nome ? 'professor' : trato ? `${trato} ${nome}` : nome;
  const forma = nome && !trato ? 'soNome' : nome && trato === 'professora' ? 'professora' : 'professor';
  return String(texto || '')
    .replace(ANTES_DO_NOME, (_, borda, palavra) => `${borda}${LIGACAO[palavra][forma]}${quem}`)
    .replaceAll('[professor]', () => quem);
}

// O rascunho feito com a pergunta padrão de antes passa a ter a de agora. Quem
// escreveu a própria pergunta fica com ela, e a pesquisa aberta não muda.
export const perguntasDoRascunho = (perguntas) =>
  (perguntas || []).map((q) => (q?.texto === PERGUNTA_ANTIGA ? { ...q, texto: PERGUNTA_PRINCIPAL_PADRAO } : q));

// As perguntas que um aluno responde, com o nome do professor no texto e a da
// academia por último. Sem professor, só a da academia.
export function perguntasDoAluno(pesquisa, professor) {
  const doProfessor = professor
    ? (pesquisa?.perguntas || []).map((q) => ({ id: q.id, texto: textoDaPergunta(q.texto, professor) }))
    : [];
  return pesquisa?.perguntaAcademia ? [...doProfessor, { id: ACADEMIA_ID, texto: pesquisa.perguntaAcademia }] : doProfessor;
}

// As notas que chegaram, separadas em { notas, notaAcademia }. Null quando não
// cobrem exatamente as perguntas ou alguma não é inteira de 0 a 10.
export function notasDaResposta(recebidas, perguntas) {
  if (!recebidas || typeof recebidas !== 'object' || Array.isArray(recebidas)) return null;
  const ids = (perguntas || []).map((q) => q.id);
  const valem = ids.length > 0 && Object.keys(recebidas).length === ids.length
    && ids.every((id) => Object.hasOwn(recebidas, id) && Number.isInteger(recebidas[id]) && recebidas[id] >= 0 && recebidas[id] <= 10);
  if (!valem) return null;
  const { [ACADEMIA_ID]: notaAcademia = null, ...notas } = recebidas;
  return { notas, notaAcademia };
}

const ehDaAcademia = (total) => total?.academia === true;

// Date local do dia 'AAAA-MM-DD', ou null quando o texto não é um dia que existe.
function diaDe(texto) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(texto || '')) return null;
  const [a, m, d] = texto.split('-').map(Number);
  const dt = new Date(a, m - 1, d);
  return dt.getFullYear() === a && dt.getMonth() === m - 1 && dt.getDate() === d ? dt : null;
}

export const novaPesquisa = () => ({
  nome: '',
  inicio: '',
  fim: '',
  perguntas: [{ texto: PERGUNTA_PRINCIPAL_PADRAO, principal: true }],
});

// { campo, texto } do primeiro problema do formulário, ou null.
export function problemaDaPesquisa(f) {
  if (!String(f?.nome || '').trim()) return { campo: 'nome', texto: 'Dê um nome à pesquisa.' };
  if (!diaDe(f.inicio)) return { campo: 'inicio', texto: 'Escolha o dia em que a pesquisa começa.' };
  if (!diaDe(f.fim)) return { campo: 'fim', texto: 'Escolha o dia em que a pesquisa termina.' };
  if (f.fim < f.inicio) return { campo: 'fim', texto: 'O fim vem antes do começo.' };
  const perguntas = f.perguntas || [];
  if (perguntas.length < 1 || perguntas.length > MAX_PERGUNTAS) return { campo: 'perguntas', texto: 'A pesquisa tem de 1 a 5 perguntas.' };
  const vazia = perguntas.findIndex((p) => !String(p?.texto || '').trim());
  if (vazia >= 0) return { campo: `pergunta-${vazia}`, texto: `Escreva a pergunta ${vazia + 1} ou tire ela.` };
  if (perguntas.filter((p) => p.principal).length !== 1) return { campo: 'perguntas', texto: 'Marque uma pergunta como principal.' };
  return null;
}

// O que vai para o banco. As perguntas ganham o id pela posição: elas só mudam
// em rascunho, antes de qualquer resposta, então o id fica estável depois de
// aberta.
export function paraGravar(f) {
  return {
    nome: f.nome.trim(),
    inicio: f.inicio,
    fim: f.fim,
    // Ninguém lê: a pesquisa conta pela data em que abre (chaveDaPesquisa). O
    // campo fica porque a regra da pesquisa encerrada compara o ciclo.
    ciclo: Number(f.inicio.slice(0, 4)),
    perguntas: f.perguntas.map((p, i) => ({ id: `p${i + 1}`, texto: p.texto.trim(), principal: Boolean(p.principal) })),
    perguntaAcademia: PERGUNTA_ACADEMIA,
  };
}

export const principalDe = (pesquisa) => (pesquisa?.perguntas || []).find((q) => q.principal) ?? null;

// 'rascunho', 'aberta' ou 'encerrada', pelo dia `hoje` ('AAAA-MM-DD').
export function estadoDaPesquisa(p, hoje) {
  if (p?.situacao === 'encerrada') return 'encerrada';
  if (p?.situacao === 'aberta') return p.fim && hoje > p.fim ? 'encerrada' : 'aberta';
  return 'rascunho';
}

// A pesquisa abre no máximo DIAS_PARA_ABRIR dias antes do início. A turma de
// cada professor fica gravada no dia em que abre; aberta meses antes, ela seria
// a carteira de outra época (a SEMESTRE 1 foi aberta em novembro para junho).
export const DIAS_PARA_ABRIR = 7;
export function abreAPartirDe(inicio) {
  const d = diaDe(inicio);
  if (!d) return null;
  d.setDate(d.getDate() - DIAS_PARA_ABRIR);
  return dayKeyOf(d);
}
// O fim que já passou também trava: a pesquisa nasceria encerrada, com as
// turmas gravadas e os links gerados à toa.
export const fimPassou = (p, hoje) => Boolean(p?.fim) && hoje > p.fim;
export const podeAbrir = (p, hoje) => {
  const desde = abreAPartirDe(p?.inicio);
  return desde != null && hoje >= desde && !fimPassou(p, hoje);
};

// Encerrada antes do dia do início, a pesquisa nunca recebeu resposta e não
// conta no ciclo.
const nuncaRecebeu = (p) => {
  const fechou = getSafeDateOrNull(p?.encerradaEm);
  return p?.situacao === 'encerrada' && fechou != null && dayKeyOf(fechou) < p.inicio;
};

// Aberta antes do início, a pesquisa ainda não recebe resposta.
export const recebeRespostas = (p, hoje) => estadoDaPesquisa(p, hoje) === 'aberta' && hoje >= p.inicio;

// Só uma fica aberta por vez; a vencida não conta.
export const pesquisaEmCurso = (pesquisas, hoje) =>
  (pesquisas || []).find((p) => estadoDaPesquisa(p, hoje) === 'aberta') ?? null;

// A turma de cada professor ativo no instante de abrir: a carteira com contrato
// em vigor (o trancado fica fora). Professor sem aluno não entra.
export function turmasDoDia({ clientes, contratos, planos, professores, agora }) {
  const turmas = {};
  (professores || []).forEach((professor) => {
    if (!professor?.id || professor.ativo === false) return;
    const n = carteiraAt({ leads: clientes, contratos, planos, professor, data: agora })
      .filter((a) => a.estado === 'vigente').length;
    if (n > 0) turmas[professor.id] = n;
  });
  return turmas;
}

// Quantos alunos com contrato em vigor não estão em turma nenhuma: pelo app,
// eles respondem só a nota da academia.
export function semProfessorNoDia({ clientes, contratos, agora, turmas }) {
  const vigentes = new Set((contratos || []).filter((c) => estadoEm([c], agora) === 'vigente').map((c) => c.leadId));
  const total = (clientes || []).filter((l) => l?.id && vigentes.has(l.id)).length;
  const comProfessor = Object.values(turmas || {}).reduce((a, n) => a + (Number(n) || 0), 0);
  return Math.max(0, total - comProfessor);
}

// O que um aluno avalia nesta pesquisa: { professor, academia }, ou null quando
// ele não responde. Só responde quem tem contrato em vigor. O professor entra
// quando está ativo, tem turma na pesquisa e o aluno está na carteira dele; os
// outros avaliam só a academia. `contratos` são os do aluno, normalizados.
export function oQueAvalia({ pesquisa, lead, professor, contratos, planos, agora }) {
  if (estadoEm(contratos, agora) !== 'vigente') return null;
  const naTurma = Boolean(professor) && professor.ativo !== false && Number(pesquisa?.turmas?.[professor.id]) > 0
    && carteiraAt({ leads: [lead], contratos, planos, professor, data: agora }).some((a) => a.estado === 'vigente');
  const academia = Boolean(pesquisa?.perguntaAcademia);
  return naTurma || academia ? { professor: naTurma ? professor : null, academia } : null;
}

// Quanto falta para a nota da turma valer (10 respostas e metade da turma).
// A turma de menos de 10 alunos nunca vale.
export function progressoDaTurma(turma, respostas) {
  const t = Number(turma) || 0;
  const r = Number(respostas) || 0;
  const precisa = Math.max(RESPOSTAS_MINIMAS, Math.ceil(t / 2));
  return { pct: pct(r, t) ?? 0, vale: t > 0 && r >= precisa, faltam: Math.max(0, precisa - r), nuncaVale: t < RESPOSTAS_MINIMAS };
}

// O NPS do professor no período: as pesquisas que contam na avaliação da
// chave (pela data em que abrem, chaveDaPesquisa), que já abriram e têm turma
// dele, cada uma com o npsDe (a turma é a da pesquisa), a nota do período e a
// porcentagem de promotores da principal, somada das pesquisas válidas.
// `totais` é a lista de stronix_nps_totais ({ pesquisaId, professorId, ... }).
export function npsDoCiclo({ pesquisas, totais, professorId, trilha, chave, meta = 9 }) {
  const porId = new Map((totais || []).map((t) => [`${t.pesquisaId}_${t.professorId}`, t]));
  const itens = (pesquisas || [])
    .filter((p) => chaveDaPesquisa(trilha, p.inicio) === chave && p.situacao !== 'rascunho' && !nuncaRecebeu(p) && Number(p.turmas?.[professorId]) > 0)
    .sort((a, b) => String(a.inicio).localeCompare(String(b.inicio)))
    .map((pesquisa) => {
      const t = porId.get(`${pesquisa.id}_${professorId}`) ?? null;
      const resultado = npsDe({ ...t, turma: pesquisa.turmas[professorId] }, { principalId: principalDe(pesquisa)?.id, meta });
      return { pesquisa, totais: t, resultado };
    });
  let promotores = 0;
  let respostas = 0;
  itens.forEach(({ pesquisa, totais: t, resultado }) => {
    if (!resultado.valida) return;
    promotores += Number(t?.porPergunta?.[principalDe(pesquisa)?.id]?.promotores) || 0;
    respostas += resultado.respostas;
  });
  return { itens, ...npsDoAno(itens.map((i) => i.resultado), { meta }), promotores: pct(promotores, respostas) };
}

// A nota da academia numa pesquisa: o NPS, a média e as três contagens. Null
// quando a pesquisa não pergunta da academia. Sem resposta, `respostas` é 0.
export function notaDaAcademia(pesquisa, totais) {
  if (!pesquisa?.perguntaAcademia) return null;
  const total = (totais || []).find((t) => ehDaAcademia(t) && t.pesquisaId === pesquisa.id);
  const q = total?.porPergunta?.[ACADEMIA_ID];
  const respostas = Number(total?.respostas) || 0;
  return {
    respostas,
    nps: respostas > 0 ? npsDe({ respostas, porPergunta: total.porPergunta }).perguntas[ACADEMIA_ID].nps : null,
    media: respostas > 0 ? (Number(q?.soma) || 0) / respostas : null,
    promotores: Number(q?.promotores) || 0,
    neutros: Number(q?.neutros) || 0,
    detratores: Number(q?.detratores) || 0,
  };
}

// Quantas pessoas responderam e quantas podiam. Com a nota da academia, toda
// resposta passa pelo total dela, e quem não tem professor também conta. Sem
// ela, vale a soma dos professores.
export function respostasDaPesquisa(pesquisa, totais) {
  const daPesquisa = (totais || []).filter((t) => t.pesquisaId === pesquisa?.id);
  const soma = (lista) => lista.reduce((a, t) => a + (Number(t.respostas) || 0), 0);
  const turma = Object.values(pesquisa?.turmas || {}).reduce((a, n) => a + (Number(n) || 0), 0);
  if (!pesquisa?.perguntaAcademia) return { respostas: soma(daPesquisa.filter((t) => !ehDaAcademia(t))), turma };
  return { respostas: soma(daPesquisa.filter(ehDaAcademia)), turma: turma + (Number(pesquisa.semProfessor) || 0) };
}

// A pesquisa em curso com as respostas e quem podia responder, para o cartão da
// lista de professores. Null sem pesquisa aberta.
export function resumoDaPesquisa(pesquisas, totais, hoje) {
  const pesquisa = pesquisaEmCurso(pesquisas, hoje);
  return pesquisa ? { pesquisa, ...respostasDaPesquisa(pesquisa, totais) } : null;
}

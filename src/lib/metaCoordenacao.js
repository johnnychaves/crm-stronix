// O que a Meta do Coordenador e a do Gestor mostram (Johnny, 31/12/2026),
// tirado da resposta da `meta-coordenacao` (api/_coordenacao.js). Puro: quem lê e
// grava é o useMetaDaCoordenacao. As mesmas contas da tela do STRONIX Coach.
import { DECISOES, TENTATIVAS_MAX } from './coordenacao.js';
import { ddmm, diaEmBrasilia, diasEntre, diaValido } from './faltosos/dias.js';
import { motivoTexto } from './motivos.js';

// A tarefa do professor que espera há mais de 3 dias está parada, e quem tem
// mais de 5 paradas entra em "Precisa de você".
export const DIAS_PARADO = 3;
export const PARADOS_DEMAIS = 5;

const DO_PROFESSOR = new Set(['falta', 'risco']);
const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;
const CINCO_MIN = 5 * 60 * 1000;

const diaDe = (valor) => (diaValido(valor) ? valor : diaEmBrasilia(valor));

// Uma linha por professor ativo ou com aluno na lista, mesmo sem tarefa. O
// contato que já está no "time" não conta de novo pelos feitos da Meta dele.
export function montarEquipe({ itens = [], feitos = [], time = [], professores = [], hoje }) {
  const linhas = new Map();
  const nomes = new Map(professores.map((p) => [p.id, p.name || p.nome || 'Professor']));
  const linha = (id) => {
    if (!linhas.has(id)) linhas.set(id, { id, nome: nomes.get(id) ?? 'Professor fora do cadastro', feitos: 0, fazer: 0, parados: 0 });
    return linhas.get(id);
  };
  for (const p of professores) if (p.ativo !== false) linha(p.id);

  const semProfessor = [];
  for (const i of itens) {
    if (!i.professorId) { semProfessor.push(i); continue; }
    const l = linha(i.professorId);
    const desde = diaDe(i.desde);
    l.fazer += 1;
    if (desde && diasEntre(desde, hoje) > DIAS_PARADO) l.parados += 1;
  }

  const contatos = time.filter((t) => DO_PROFESSOR.has(t.tarefa));
  const jaContado = (f) => contatos.some((t) => t.leadId === f.leadId && Math.abs(new Date(t.em) - new Date(f.em)) < CINCO_MIN);
  for (const f of [...contatos, ...feitos.filter((f) => !jaContado(f))]) if (f.professorId) linha(f.professorId).feitos += 1;

  const equipe = [...linhas.values()]
    .map((l) => ({ ...l, total: l.feitos + l.fazer }))
    .sort((a, b) => b.parados - a.parados || b.total - a.total || a.nome.localeCompare(b.nome, 'pt-BR'));
  return { equipe, semProfessor };
}

// Os quatro números de "O que o time fez nesta semana".
export const numerosDaSemana = (time = [], feitos = []) => ({
  contatos: time.length,
  voltaram: feitos.filter((f) => f.voltou).length,
  vaoRenovar: time.filter((t) => t.codigo === 'vai_renovar').length,
  ficaram: time.filter((t) => t.codigo === 'ficou').length,
});

const nomeCurto = (nome) => String(nome ?? '').trim().split(/\s+/)[0] || 'O professor';
const decisaoTexto = (id) => (DECISOES[id] ?? '').toLowerCase();

// O que só o gestor resolve, na ordem: conversa que passou do prazo, decisão
// pedida, professor com muita tarefa parada e faltoso sem professor.
export function precisaDeVoce(itens = [], { equipe = [], semProfessor = [] } = {}) {
  const cancelar = itens.filter((i) => i.area === 'cancelamento');
  const passou = cancelar.filter((i) => i.situacao !== 'gestor' && i.pedido?.passouDoPrazo).map((i) => ({
    id: `prazo:${i.leadId}`, tipo: 'prazo', item: i, nome: i.nome, etiqueta: { texto: 'Passou do prazo', assunto: 'grave' },
    frase: [`Quer cancelar desde ${ddmm(i.pedido.abertoDia)}. O prazo da conversa era ${ddmm(i.pedido.prazo)}, e `, { b: 'ninguém registrou contato', u: true }, '.'],
    nota: 'Com a coordenação', botao: 'Ver a conversa',
  }));
  const decidir = cancelar.filter((i) => i.situacao === 'gestor').map((i) => {
    const pediu = pedidoPendente(i);
    return {
      id: `decidir:${i.leadId}`, tipo: 'decidir', item: i, nome: i.nome, etiqueta: { texto: 'Você decide', assunto: 'atencao' },
      frase: pediu ? ['A coordenação pede: ', { b: `“${pediu.texto}”` }]
        : ['Quer cancelar e ', { b: `não respondeu depois de ${plural(i.pedido?.tentativas ?? TENTATIVAS_MAX, 'tentativa', 'tentativas')}` }, '.'],
      nota: pediu ? [pediu.por && `Pedido de ${nomeCurto(pediu.por)}`, pediu.dia && `em ${ddmm(pediu.dia)}`].filter(Boolean).join(', ')
        : i.ultimo?.dia ? `Última tentativa em ${ddmm(i.ultimo.dia)}` : '',
      botao: pediu ? 'Responder' : 'Decidir',
    };
  });
  const parados = equipe.filter((e) => e.parados > PARADOS_DEMAIS).map((e) => ({
    id: `parado:${e.id}`, tipo: 'parado', professor: e, nome: `${nomeCurto(e.nome)} tem ${e.parados} alunos parados`,
    etiqueta: { texto: 'Equipe', assunto: 'neutro' },
    frase: ['Esperam ', { b: `há mais de ${DIAS_PARADO} dias` }, `. Nesta semana, fez ${e.feitos} de ${e.total}.`],
    nota: '', botao: 'Ver as tarefas',
  }));
  const sem = semProfessor.length ? [{
    id: 'sem-professor', tipo: 'sem-professor', alunos: semProfessor, nome: `${plural(semProfessor.length, 'faltoso', 'faltosos')} sem professor`,
    etiqueta: { texto: 'Equipe', assunto: 'neutro' },
    frase: ['Ninguém é cobrado por eles até alguém ', { b: 'escolher o professor' }, '. O professor se escolhe na ficha do aluno.'],
    nota: '', botao: null,
  }] : [];
  return [...passou, ...decidir, ...parados, ...sem];
}

// O pedido ao gestor que ainda não teve resposta.
export function pedidoPendente(item) {
  const g = item?.pedido?.gestor;
  return g?.texto && !g.resposta ? g : null;
}

// As respostas que o servidor aceita: ao pedido, sim ou não; sem pedido, tentar
// de novo ou encerrar.
export const decisoesDe = (item) => (pedidoPendente(item) ? ['sim', 'nao'] : ['tentar', 'encerrar']);

// Quem está em andamento e o que se espera.
export function espera(item) {
  const p = item.pedido;
  if (item.situacao === 'gestor') return pedidoPendente(item) ? 'Esperando a resposta do gestor' : `Não respondeu ${TENTATIVAS_MAX} vezes, esperando o gestor`;
  if (item.situacao === 'consultor') return `${p?.estado === 'trancar' ? 'Quer trancar' : 'Vai cancelar'}, falta o consultor fazer no contrato`;
  if (item.situacao === 'conferindo') return `Vai ficar. O sistema confere em ${ddmm(p?.confereEm)}`;
  return p?.voltaEm ? `Voltar a falar em ${ddmm(p.voltaEm)}` : 'Já falaram';
}

// Dias até o fim do contrato: negativo depois do fim.
const faltamDias = (item, hoje) => item.faltam ?? (item.fimDia ? diasEntre(hoje, item.fimDia) : null);

const quando = (n) => (n === 0 ? 'hoje' : n === 1 ? 'amanhã' : `em ${n} dias`);

export function etiquetaDoItem(item, hoje) {
  if (item.area === 'cancelamento') {
    const p = item.pedido ?? {};
    if (p.passouDoPrazo) return { texto: 'Passou do prazo', assunto: 'grave' };
    if (p.sumiuDeNovo) return { texto: 'Sumiu de novo', assunto: 'grave' };
    if (!p.prazo) return { texto: 'Conversar', assunto: 'atencao' };
    const n = diasEntre(hoje, p.prazo);
    return { texto: `Conversar ${n <= 0 ? 'hoje' : n === 1 ? 'até amanhã' : `até ${ddmm(p.prazo)}`}`, assunto: 'atencao' };
  }
  const n = faltamDias(item, hoje);
  if (n === null) return null;
  if (n < 0) return { texto: `Venceu há ${plural(-n, 'dia', 'dias')}`, assunto: 'grave' };
  return { texto: n === 0 ? 'Vence hoje' : n === 1 ? 'Vence amanhã' : `Vence em ${n} dias`, assunto: n <= 7 ? 'grave' : n <= 30 ? 'atencao' : 'neutro' };
}

// A frase do Agora, em pedaços ({ b } é negrito, com `u` em vermelho).
export function fraseDoItem(item, hoje) {
  if (item.area !== 'cancelamento') {
    const n = faltamDias(item, hoje);
    if (n === null) return [];
    return n < 0 ? ['O contrato venceu ', { b: `há ${plural(-n, 'dia', 'dias')}`, u: true }, `, em ${ddmm(item.fimDia)}.`]
      : ['O contrato termina ', { b: quando(n), u: n <= 7 }, `, em ${ddmm(item.fimDia)}.`];
  }
  const p = item.pedido ?? {};
  const partes = p.sumiuDeNovo ? ['Tinha dito que ', { b: 'ia ficar' }, ', mas não veio treinar.']
    : [`${p.por ? `Contou a ${nomeCurto(p.por)}` : 'Contou'} em ${ddmm(p.abertoDia)} que `, { b: 'quer cancelar' }, '.'];
  const motivo = p.motivo && motivoTexto(p.motivo);
  if (motivo && !p.sumiuDeNovo) partes.push(' Motivo: ', { b: motivo.toLowerCase() }, '.');
  if (p.observacao && !p.sumiuDeNovo) partes.push(` “${p.observacao}”`);
  const r = p.gestor?.resposta;
  if (r?.decisao === 'tentar') partes.push(' O gestor pediu para ', { b: 'tentar de novo' }, '.');
  else if (r?.decisao) partes.push(' O gestor respondeu: ', { b: decisaoTexto(r.decisao) }, '.');
  if (r?.texto) partes.push(` “${r.texto}”`);
  if (p.passouDoPrazo) partes.push(' ', { b: `O prazo da conversa era ${ddmm(p.prazo)}`, u: true }, '.');
  else if (p.prazo) partes.push(` Converse até ${ddmm(p.prazo)}.`);
  return partes;
}

// Os grupos da Meta. A tarefa que espera o gestor sai da fila da coordenação.
export function gruposDaMeta(itens = []) {
  const fila = itens.filter((i) => i.situacao !== 'gestor');
  const de = (area) => fila.filter((i) => i.area === area);
  return { cancelar: de('cancelamento'), renovar: de('renovacao'), vencidos: de('vencido') };
}

export const emAndamento = (itens = [], esperando = []) => [...itens.filter((i) => i.situacao === 'gestor'), ...esperando];

// Quantas tarefas da coordenação já saíram nesta semana, para a barra do alto.
// Quem voltou para a fila conta como a fazer, e a decisão do gestor não conta.
export function progressoDaSemana(time = [], grupos) {
  const naFila = [...grupos.cancelar, ...grupos.renovar, ...grupos.vencidos];
  const esperando = new Set(naFila.map((i) => i.leadId));
  const feitos = new Set(time.filter((t) => !DO_PROFESSOR.has(t.tarefa) && !DECISOES[t.codigo] && !esperando.has(t.leadId)).map((t) => t.leadId));
  return { feitas: feitos.size, total: feitos.size + naFila.length };
}

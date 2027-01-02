// As réguas de follow-up dos leads (proposta aprovada pelo Johnny em
// 21/12/2026: https://claude.ai/artifact/R8vqeZHtkoBAF4qnLkPeXC). Três réguas
// prontas, com id fixo: quem faltou à aula experimental, quem veio e não
// fechou e quem cadastrou e não agendou. Cada régua é uma lista curta de
// etapas: mensagem no WhatsApp, ligação na Meta diária do consultor ou oferta
// de passe livre.
//
// Aqui moram os modelos, o rascunho do editor, a validação, o que se grava e
// os textos da tela. Puro (só importa o ajustes.js, também sem pacote): a
// api/ lê este arquivo para montar a fila.
//
// As chaves gravadas são as da regra de stronix_mensagens_reguas
// (mensagensReguasRules.test.js): mudou aqui, muda a regra e publica antes do
// merge. Os ids gravados (régua, tipo de etapa, unidade) nunca mudam.

import { canalDosAjustes } from './ajustes.js';

export const REGUA_IDS = Object.freeze(['faltou', 'veio', 'cadastro']);
export const TIPOS_DE_ETAPA = Object.freeze(['zap', 'tarefa', 'passe']);
export const UNIDADES = Object.freeze(['horas', 'dias']);
export const FIM_SEM_RESPOSTA = Object.freeze(['deixar', 'perda']);
export const PASSE_ESGOTADO = Object.freeze(['pular', 'esperar']);

export const NOME_MAX = 80;
export const TITULO_MAX = 60;
export const TEXTO_MAX = 1500;
export const TAREFA_MAX = 200;
export const ETAPAS_MAX = 8;
export const HORAS_MAX = 12;
export const DIAS_MAX = 60;
export const VALIDADE_MAX = 7;
export const FUNIS_MAX = 30;
export const PASSES_SEMANA_MAX = 100;
export const PRECOS_MAX = 60;
export const PRECO_MAX_CENTAVOS = 10_000_000;

// `base` diz de onde os dias contam: do horário da aula ou da última mensagem
// da equipe que ficou sem resposta (recomendação 6 da proposta).
export const REGUAS = Object.freeze({
  faltou: Object.freeze({ id: 'faltou', nome: 'Faltou à aula experimental', base: 'aula' }),
  veio: Object.freeze({ id: 'veio', nome: 'Veio e não fechou', base: 'aula' }),
  cadastro: Object.freeze({ id: 'cadastro', nome: 'Cadastrou e não agendou', base: 'sem_resposta' }),
});
export const reguaDe = (id) => REGUAS[id] || null;

// As variáveis do texto. Os horários são os dois próximos horários livres de
// aula experimental da modalidade do lead na Grade, em dias diferentes; o
// preço é o "a partir de" que a academia escreve por modalidade; as do passe
// vêm do limite da semana, do freepass padrão da modalidade e da validade da
// oferta.
const v = (id, rotulo, exemplo, grupo) => Object.freeze({ id, rotulo, exemplo, grupo });
export const VARIAVEIS_DA_REGUA = Object.freeze({
  primeiro_nome: v('primeiro_nome', 'Primeiro nome do lead', 'Bruna', 'lead'),
  modalidade: v('modalidade', 'Modalidade do lead', 'Funcional', 'lead'),
  horario_1: v('horario_1', 'Primeiro horário livre de aula experimental', 'quinta às 07:00', 'grade'),
  horario_2: v('horario_2', 'Segundo horário livre, em outro dia', 'sexta às 18:30', 'grade'),
  preco_a_partir: v('preco_a_partir', 'Preço "a partir de" da modalidade', 'R$ 109 por mês', 'preco'),
  consultor: v('consultor', 'Consultor do lead', 'Ana', 'lead'),
  academia: v('academia', 'Nome da academia', 'STRONIX', 'lead'),
  passes_semana: v('passes_semana', 'Passes que as réguas dão por semana', '10', 'passe'),
  tamanho_passe: v('tamanho_passe', 'O passe (7 dias ou 3 aulas)', '7 dias', 'passe'),
  validade_oferta: v('validade_oferta', 'Até quando vale a oferta', 'sexta', 'passe'),
});
const VARS_DA_MENSAGEM = Object.freeze(['primeiro_nome', 'modalidade', 'horario_1', 'horario_2', 'preco_a_partir', 'consultor', 'academia']);
export const VARIAVEIS_DA_ETAPA = Object.freeze({
  zap: VARS_DA_MENSAGEM,
  passe: Object.freeze([...VARS_DA_MENSAGEM, 'passes_semana', 'tamanho_passe', 'validade_oferta']),
  tarefa: Object.freeze([]),
});

// ------------------------------------------------------------------ modelos

const zap = (id, unidade, n, hora, titulo, texto) => ({ id, titulo, tipo: 'zap', quando: { unidade, n, hora }, texto, validadeDias: null });
const tarefa = (id, n, titulo, texto) => ({ id, titulo, tipo: 'tarefa', quando: { unidade: 'dias', n, hora: null }, texto, validadeDias: null });
const passe = (id, n, hora, texto) => ({ id, titulo: 'Passe livre', tipo: 'passe', quando: { unidade: 'dias', n, hora }, texto, validadeDias: 3 });

const TEXTO_PASSE = 'Oi, [primeiro_nome]! Esta semana a [academia] liberou só [passes_semana] passes livres de [tamanho_passe] para quem ainda não treina aqui, e eu guardei um para você. Vale até [validade_oferta].\n\nQuer? É só responder QUERO que eu libero e já marco seu primeiro treino.';

// As etapas de cada régua pronta, tiradas da análise das conversas do
// Pré-vendas: motivo e dois horários, preço "a partir de" com convite na
// mesma mensagem, ligação, a oferta de passe e uma despedida.
const MODELOS = Object.freeze({
  faltou: [
    zap('f1', 'horas', 2, null, 'Remarcar com 2 horários', 'Oi, [primeiro_nome]! Senti sua falta hoje na aula de [modalidade]. Imprevisto acontece 🙂\n\nQuer remarcar? Tenho [horario_1] ou [horario_2]. Qual fica melhor?\n\n[consultor], da [academia]'),
    zap('f2', 'dias', 2, '10:00', 'Segunda chance, sem custo', 'Oi, [primeiro_nome], tudo bem? Ainda dá tempo de conhecer a [academia] com uma aula experimental sem custo. Separei duas vagas para você: [horario_1] ou [horario_2]. Me diz qual que eu já deixo reservado.'),
    tarefa('f3', 4, 'Ligar para remarcar', 'Faltou à aula. Ligar para remarcar.'),
    passe('f4', 6, '10:00', TEXTO_PASSE),
    zap('f5', 'dias', 10, '10:00', 'Despedida', 'Oi, [primeiro_nome]! Não quero ficar te incomodando, então essa é minha última mensagem por aqui. Quando quiser fazer a aula, é só responder esta conversa que eu encaixo você no melhor horário.'),
  ],
  veio: [
    zap('v1', 'horas', 3, null, 'Como foi a aula?', 'Oi, [primeiro_nome]! Que bom que você veio hoje. O que achou da aula de [modalidade]?'),
    zap('v2', 'dias', 2, '10:00', 'Preço e convite', '[primeiro_nome], os planos de [modalidade] começam em [preco_a_partir], sem fidelidade e sem precisar de cartão. Se quiser, eu já deixo sua matrícula pronta. Posso?'),
    tarefa('v3', 4, 'Ligar: entender o que faltou', 'Veio à aula e não fechou. Ligar para entender o que faltou.'),
    passe('v4', 6, '10:00', 'Oi, [primeiro_nome]! Uma aula só é pouco para sentir a diferença, né? Esta semana a [academia] liberou só [passes_semana] passes livres de [tamanho_passe], e eu guardei um para você. Vale até [validade_oferta].\n\nQuer? É só responder QUERO que eu libero.'),
    zap('v5', 'dias', 10, '10:00', 'Despedida', 'Oi, [primeiro_nome]! Vou encerrar seu atendimento por aqui para não te encher de mensagem. Se quiser voltar a treinar com a gente, é só responder. A condição de [preco_a_partir] continua valendo.'),
  ],
  cadastro: [
    zap('c1', 'dias', 1, '10:00', 'Motivo e 2 horários', 'Oi, [primeiro_nome]! Vi que você tinha interesse em [modalidade]. Essa semana tenho [horario_1] ou [horario_2] para sua aula experimental, sem custo. Qual fica melhor?'),
    zap('c2', 'dias', 3, '18:00', 'Preço e convite', '[primeiro_nome], muita gente me pergunta o valor: os planos começam em [preco_a_partir], sem fidelidade. Quer experimentar antes? Tenho [horario_1] ou [horario_2].'),
    tarefa('c3', 5, 'Ligar', 'Cadastrou e não respondeu. Ligar.'),
    passe('c4', 7, '10:00', TEXTO_PASSE),
    zap('c5', 'dias', 12, '10:00', 'Despedida', 'Oi, [primeiro_nome]! Vou parar de te mandar mensagem para não incomodar. Quando quiser conhecer a [academia], é só responder aqui.'),
    zap('c6', 'dias', 30, '10:00', 'Reativar', 'Oi, [primeiro_nome]! Faz um tempo que conversamos sobre treinar na [academia]. Tenho horários de [modalidade]: [horario_1] ou [horario_2]. Quer aproveitar?'),
  ],
});

const ENTRADA_PADRAO = Object.freeze({
  faltou: Object.freeze({ aula: true, visita: true }),
  veio: Object.freeze({ aula: true, visita: false }),
  cadastro: Object.freeze({ aula: false, visita: false }),
});
export const PARADAS_PADRAO = Object.freeze({ pausaEquipe: true, fimSemResposta: 'deixar' });

const copiaDaEtapa = (e) => ({ ...e, quando: { ...e.quando } });

// O rascunho de uma régua pronta, como nasce.
export function reguaDoModelo(id) {
  const def = reguaDe(id);
  if (!def) return null;
  return {
    id,
    nome: def.nome,
    entrada: { ...ENTRADA_PADRAO[id], funis: [] },
    etapas: MODELOS[id].map(copiaDaEtapa),
    paradas: { ...PARADAS_PADRAO },
  };
}

const ehTexto = (x) => typeof x === 'string';
const inteiro = (x) => (Number.isInteger(x) ? x : null);

// O rascunho de uma régua gravada, para o editor. O que não fecha vira o vazio
// do campo, e a validação aponta.
export function rascunhoDaRegua(d) {
  const id = REGUA_IDS.includes(d?.id) ? d.id : null;
  const entrada = d?.entrada || {};
  const paradas = d?.paradas || {};
  return {
    id,
    nome: ehTexto(d?.nome) ? d.nome : (reguaDe(id)?.nome ?? ''),
    entrada: {
      aula: entrada.aula === true,
      visita: entrada.visita === true,
      funis: Array.isArray(entrada.funis) ? entrada.funis.filter(ehTexto) : [],
    },
    etapas: (Array.isArray(d?.etapas) ? d.etapas : []).map((e) => ({
      id: ehTexto(e?.id) ? e.id : novoIdDeEtapa(),
      titulo: ehTexto(e?.titulo) ? e.titulo : '',
      tipo: TIPOS_DE_ETAPA.includes(e?.tipo) ? e.tipo : 'zap',
      quando: {
        unidade: UNIDADES.includes(e?.quando?.unidade) ? e.quando.unidade : 'dias',
        n: inteiro(e?.quando?.n),
        hora: ehTexto(e?.quando?.hora) ? e.quando.hora : null,
      },
      texto: ehTexto(e?.texto) ? e.texto : '',
      validadeDias: inteiro(e?.validadeDias),
    })),
    paradas: {
      pausaEquipe: paradas.pausaEquipe !== false,
      fimSemResposta: FIM_SEM_RESPOSTA.includes(paradas.fimSemResposta) ? paradas.fimSemResposta : 'deixar',
    },
  };
}

export function novoIdDeEtapa() {
  return `e_${Math.random().toString(36).slice(2, 8).padEnd(6, '0')}`;
}

// ------------------------------------------------------------------ etapas

const HORA_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;
export const horaValida = (h) => HORA_RE.test(String(h ?? ''));
const minutos = (h) => { const [hh, mm] = h.split(':').map(Number); return hh * 60 + mm; };

export const ehMensagem = (e) => e?.tipo === 'zap' || e?.tipo === 'passe';

// O dia da etapa contado da base: as horas depois da aula caem no dia 0.
export const diaDaEtapa = (e) => (e?.quando?.unidade === 'horas' ? 0 : (e?.quando?.n ?? 0));

// A ordem do tempo: dia, depois as horas ou o horário.
function chaveDeTempo(e) {
  const q = e.quando || {};
  if (q.unidade === 'horas') return (q.n ?? 0) * 60;
  return (q.n ?? 0) * 1440 + (horaValida(q.hora) ? minutos(q.hora) : 0);
}
export const ordenarEtapas = (etapas) => [...etapas].sort((a, b) => chaveDeTempo(a) - chaveDeTempo(b));

// A etapa nova do "Adicionar etapa": uma mensagem um dia depois da última.
export function etapaNova(etapas) {
  const ultimo = etapas.length ? Math.max(...etapas.map(diaDaEtapa)) : 0;
  return { id: novoIdDeEtapa(), titulo: 'Nova mensagem', tipo: 'zap', quando: { unidade: 'dias', n: Math.min(ultimo + 1, DIAS_MAX), hora: '10:00' }, texto: '', validadeDias: null };
}

// Trocar o tipo leva o "quando" e a validade ao que o tipo aceita. A tarefa é
// do dia (a Meta diária não tem hora); a mensagem que estava sem hora ganha
// as 10:00.
export function trocarTipo(e, tipo) {
  const quando = { ...e.quando };
  if (tipo === 'tarefa') {
    if (quando.unidade === 'horas') { quando.unidade = 'dias'; quando.n = 1; }
    quando.hora = null;
  } else if (quando.unidade === 'dias' && !horaValida(quando.hora)) {
    quando.hora = '10:00';
  }
  return { ...e, tipo, quando, validadeDias: tipo === 'passe' ? (e.validadeDias ?? 3) : null };
}

export function trocarUnidade(e, unidade) {
  if (unidade === e.quando.unidade) return e;
  return unidade === 'horas'
    ? { ...e, quando: { unidade, n: 2, hora: null } }
    : { ...e, quando: { unidade, n: 1, hora: e.tipo === 'tarefa' ? null : '10:00' } };
}

// ------------------------------------------------------------------ validação

// As variáveis citadas no texto da régua, sem repetir. As da régua têm número
// ([horario_1]), que o variaveisDoTexto das automações dos alunos não lê.
export function variaveisDaRegua(texto) {
  const achadas = [];
  for (const m of String(texto ?? '').matchAll(/\[([a-z_0-9]+)\]/g)) if (!achadas.includes(m[1])) achadas.push(m[1]);
  return achadas;
}

const erradasDoTexto = (texto, tipo) => {
  const validas = new Set(VARIAVEIS_DA_ETAPA[tipo] || []);
  return variaveisDaRegua(texto).filter((id) => !validas.has(id));
};

// O que impede gravar, com o campo do editor, ou null. Problema de etapa vem
// com `etapaId`. `ajustes` (opcional) confere o horário contra a janela da
// academia (aba Ajustes).
export function problemaDaRegua(r, ajustes = null) {
  const def = reguaDe(r?.id);
  if (!def) return { campo: 'regua', texto: 'Essa régua não existe.' };
  const nome = String(r.nome ?? '').trim();
  if (!nome) return { campo: 'nome', texto: 'Dê um nome à régua.' };
  if (nome.length > NOME_MAX) return { campo: 'nome', texto: `O nome passa de ${NOME_MAX} letras.` };
  if (def.base === 'aula' && !r.entrada?.aula && !r.entrada?.visita) return { campo: 'entrada', texto: 'Marque aula experimental, visita ou as duas.' };
  const funis = r.entrada?.funis || [];
  if (!Array.isArray(funis) || funis.length > FUNIS_MAX || funis.some((f) => !ehTexto(f) || !f)) return { campo: 'entrada', texto: 'Os funis não vieram no formato certo.' };
  const etapas = Array.isArray(r.etapas) ? r.etapas : [];
  if (!etapas.length) return { campo: 'etapas', texto: 'A régua precisa de ao menos uma etapa.' };
  if (etapas.length > ETAPAS_MAX) return { campo: 'etapas', texto: `No máximo ${ETAPAS_MAX} etapas.` };
  if (new Set(etapas.map((e) => e.id)).size !== etapas.length) return { campo: 'etapas', texto: 'Tem etapa repetida.' };
  if (etapas.filter((e) => e.tipo === 'passe').length > 1) return { campo: 'etapas', texto: 'A régua tem no máximo uma oferta de passe livre.' };

  for (const [i, e] of etapas.entries()) {
    const p = (texto) => ({ campo: 'etapa', etapaId: e.id, texto: `Etapa ${i + 1}: ${texto}` });
    const titulo = String(e.titulo ?? '').trim();
    if (!titulo) return p('dê um nome.');
    if (titulo.length > TITULO_MAX) return p(`o nome passa de ${TITULO_MAX} letras.`);
    if (!TIPOS_DE_ETAPA.includes(e.tipo)) return p('escolha o tipo.');
    const q = e.quando || {};
    if (!UNIDADES.includes(q.unidade)) return p('escolha quando.');
    if (q.unidade === 'horas') {
      if (def.base !== 'aula') return p('nesta régua os dias contam da última mensagem sem resposta.');
      if (e.tipo === 'tarefa') return p('a ligação vai para a Meta diária, que é por dia.');
      if (!Number.isInteger(q.n) || q.n < 1 || q.n > HORAS_MAX) return p(`as horas vão de 1 a ${HORAS_MAX}.`);
      if (q.hora !== null) return p('com horas, não tem horário.');
    } else {
      if (!Number.isInteger(q.n) || q.n < 1 || q.n > DIAS_MAX) return p(`os dias vão de 1 a ${DIAS_MAX}.`);
      if (e.tipo === 'tarefa') {
        if (q.hora !== null) return p('a ligação não tem horário.');
      } else {
        if (!horaValida(q.hora)) return p('escolha o horário.');
        if (ajustes && (minutos(q.hora) < minutos(ajustes.horaInicio) || minutos(q.hora) > minutos(ajustes.horaFim))) {
          return p(`o horário fica entre ${ajustes.horaInicio} e ${ajustes.horaFim} (aba Ajustes).`);
        }
      }
    }
    const texto = String(e.texto ?? '').trim();
    if (e.tipo === 'tarefa') {
      if (!texto) return p('escreva o que o consultor vê na tarefa.');
      if (texto.length > TAREFA_MAX) return p(`a tarefa passa de ${TAREFA_MAX} letras.`);
      if (variaveisDaRegua(texto).length) return p('a tarefa não usa variáveis entre colchetes.');
    } else {
      if (!texto) return p('escreva o texto do WhatsApp.');
      if (texto.length > TEXTO_MAX) return p(`o texto passa de ${TEXTO_MAX} letras.`);
      const erradas = erradasDoTexto(texto, e.tipo);
      if (erradas.length) {
        const x = erradas[0];
        const soNoPasse = e.tipo === 'zap' && VARIAVEIS_DA_ETAPA.passe.includes(x);
        return p(`o texto tem [${x}], que ${soNoPasse ? 'só a oferta de passe conhece' : 'a régua não conhece'}.`);
      }
    }
    if (e.tipo === 'passe') {
      if (!Number.isInteger(e.validadeDias) || e.validadeDias < 1 || e.validadeDias > VALIDADE_MAX) return p(`a oferta vale de 1 a ${VALIDADE_MAX} dias.`);
    } else if (e.validadeDias !== null && e.validadeDias !== undefined) {
      return p('só a oferta de passe tem validade.');
    }
  }

  // No máximo uma mensagem automática por dia para o lead.
  const dias = new Map();
  for (const [i, e] of ordenarEtapas(etapas).entries()) {
    if (!ehMensagem(e)) continue;
    const d = diaDaEtapa(e);
    if (dias.has(d)) {
      const nomeDoDia = d === 0 ? 'no dia da aula' : `no dia ${d}`;
      return { campo: 'etapa', etapaId: e.id, texto: `Duas mensagens ${nomeDoDia} (${dias.get(d)} e ${String(e.titulo).trim()}). Sai no máximo uma por dia.`, ordem: i };
    }
    dias.set(d, String(e.titulo).trim());
  }
  if (!r.paradas || typeof r.paradas.pausaEquipe !== 'boolean' || !FIM_SEM_RESPOSTA.includes(r.paradas.fimSemResposta)) {
    return { campo: 'paradas', texto: 'Escolha o que acontece no fim da régua.' };
  }
  return null;
}

// Os campos da régua que vão ao banco (sem quem, quando, tenant e a ligada).
// As etapas vão na ordem do tempo.
export function camposParaGravar(r) {
  const def = reguaDe(r.id);
  const t = (x, max) => String(x ?? '').trim().slice(0, max);
  return {
    nome: t(r.nome, NOME_MAX),
    entrada: {
      aula: def.base === 'aula' && r.entrada.aula === true,
      visita: def.base === 'aula' && r.entrada.visita === true,
      funis: [...new Set(r.entrada.funis)].slice(0, FUNIS_MAX),
    },
    etapas: ordenarEtapas(r.etapas).map((e) => ({
      id: e.id,
      titulo: t(e.titulo, TITULO_MAX),
      tipo: e.tipo,
      quando: { unidade: e.quando.unidade, n: e.quando.n, hora: e.quando.unidade === 'horas' || e.tipo === 'tarefa' ? null : e.quando.hora },
      texto: t(e.texto, e.tipo === 'tarefa' ? TAREFA_MAX : TEXTO_MAX),
      validadeDias: e.tipo === 'passe' ? e.validadeDias : null,
    })),
    paradas: { pausaEquipe: r.paradas.pausaEquipe === true, fimSemResposta: r.paradas.fimSemResposta },
  };
}

// ------------------------------------------------------------------ textos

const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;

// "2 horas depois da aula", "2 dias depois, às 10:00", "4 dias depois" (a
// ligação), "1 dia sem resposta, às 10:00".
export function quandoDaEtapa(e, base) {
  const q = e?.quando || {};
  if (!Number.isInteger(q.n)) return '';
  if (q.unidade === 'horas') return `${plural(q.n, 'hora', 'horas')} depois da aula`;
  const dias = base === 'sem_resposta' ? `${plural(q.n, 'dia', 'dias')} sem resposta` : `${plural(q.n, 'dia', 'dias')} depois`;
  return e.tipo !== 'tarefa' && horaValida(q.hora) ? `${dias}, às ${q.hora}` : dias;
}

// O rótulo curto da linha do tempo da régua: "+2 h", "4 dias".
export function quandoCurto(e) {
  const q = e?.quando || {};
  if (!Number.isInteger(q.n)) return '';
  return q.unidade === 'horas' ? `+${q.n} h` : plural(q.n, 'dia', 'dias');
}

// "3 mensagens e 1 ligação em 10 dias, com uma oferta de passe livre."
export function resumoDaRegua(r) {
  const etapas = r?.etapas || [];
  if (!etapas.length) return 'Sem etapas.';
  const msgs = etapas.filter(ehMensagem).length;
  const lig = etapas.length - msgs;
  const partes = [msgs && plural(msgs, 'mensagem', 'mensagens'), lig && plural(lig, 'ligação', 'ligações')].filter(Boolean);
  const ultimo = Math.max(...etapas.map(diaDaEtapa));
  const prazo = ultimo === 0 ? 'no dia da aula' : `em ${plural(ultimo, 'dia', 'dias')}`;
  const passe = etapas.some((e) => e.tipo === 'passe') ? ', com uma oferta de passe livre' : '';
  return `${partes.join(' e ')} ${prazo}${passe}.`;
}

// O "Quem entra" da régua, conforme o que está marcado.
export function entraTexto(r) {
  const def = reguaDe(r?.id);
  if (!def) return '';
  if (def.base === 'sem_resposta') return 'Lead sem aula ou visita marcada que não responde à última mensagem da equipe. Os dias contam dessa mensagem.';
  const oque = r.entrada?.aula && r.entrada?.visita ? 'a aula experimental ou a visita' : r.entrada?.visita ? 'a visita' : 'a aula experimental';
  return r.id === 'faltou'
    ? `Quando ${oque} é marcada como "Não compareceu".`
    : `Quando ${oque} é marcada como "Compareceu" e o lead não matricula no mesmo dia.`;
}

// ------------------------------------------------------------------ prévia

const VAR_RE = /\[([a-z_0-9]+)\]/g;

// Troca as variáveis pelos valores; a que não tem valor fica como está, para
// a prévia mostrar o que falta.
export function preencherRegua(texto, valores = {}) {
  return String(texto ?? '').replace(VAR_RE, (bruto, id) => {
    const x = valores[id];
    return x !== null && x !== undefined && String(x).trim() !== '' ? String(x) : bruto;
  });
}

const DIAS_DA_SEMANA = Object.freeze(['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado']);

// O dia da semana em que a oferta vence: hoje (AAAA-MM-DD de Brasília) mais
// os dias da validade. "sexta".
export function validadeTexto(hoje, dias) {
  const [a, m, d] = String(hoje).split('-').map(Number);
  if (!a || !m || !d || !Number.isInteger(dias)) return '';
  return DIAS_DA_SEMANA[new Date(Date.UTC(a, m - 1, d + dias)).getUTCDay()];
}

// "7 dias" ou "3 aulas", do freepass.
export function tamanhoDoPasse(tipo) {
  if (!tipo || !Number.isInteger(tipo.quantity)) return '';
  return tipo.kind === 'aulas' ? plural(tipo.quantity, 'aula', 'aulas') : plural(tipo.quantity, 'dia', 'dias');
}

// O freepass que a oferta usa: o padrão ativo da modalidade (Configurações →
// Contratos). Sem padrão, a etapa pula o lead.
// O freepass que a régua oferece a quem é da modalidade: o escolhido em
// "Preços e passes" (`passes`: id da modalidade → id do freepass), quando
// ainda existe, está ligado e é da modalidade; senão o padrão da modalidade.
export function passeDaModalidade(freepassTypes, modalidadeId, passes = null) {
  const tipos = freepassTypes || [];
  const escolhido = passes?.[modalidadeId];
  const ok = (t) => t.modalidadeId === modalidadeId && t.ativo !== false;
  return (escolhido && tipos.find((t) => t.id === escolhido && ok(t))) || tipos.find((t) => ok(t) && t.padrao) || null;
}

// Os freepass que dá para escolher numa modalidade: os ligados dela.
export const passesDaModalidade = (freepassTypes, modalidadeId) =>
  (freepassTypes || []).filter((t) => t.modalidadeId === modalidadeId && t.ativo !== false);

// Os valores da prévia: a primeira modalidade com preço (ou a primeira), com
// o preço dela, o passe dela e o limite da semana.
export function valoresDeExemplo({ config, modalidades = [], freepassTypes = [], academia = '', hoje, validadeDias = 3 }) {
  const precos = config?.precos || {};
  const mod = modalidades.find((m) => Number.isInteger(precos[m.id])) || modalidades[0] || null;
  const exemplo = Object.fromEntries(Object.values(VARIAVEIS_DA_REGUA).map((x) => [x.id, x.exemplo]));
  return {
    ...exemplo,
    modalidade: mod?.name || exemplo.modalidade,
    academia: String(academia || '').trim() || exemplo.academia,
    preco_a_partir: mod && Number.isInteger(precos[mod.id]) ? precoTexto(precos[mod.id]) : null,
    passes_semana: String(config?.passesSemana ?? CONFIG_PADRAO.passesSemana),
    tamanho_passe: mod ? (tamanhoDoPasse(passeDaModalidade(freepassTypes, mod.id, config?.passes)) || null) : exemplo.tamanho_passe,
    validade_oferta: hoje ? validadeTexto(hoje, validadeDias) : exemplo.validade_oferta,
  };
}

// ------------------------------------------------------------------ preços e passes

// A configuração das réguas da academia (stronix_mensagens_reguas_config/leads):
// o preço "a partir de" por modalidade (id da modalidade → centavos), quantos
// passes livres as réguas dão por semana e o que acontece quando acabam.
// `zapCanalId` e `zapCanalNome` são o WhatsApp do Stronizap por onde as réguas
// saem (Johnny, 21/12/2026: os leads conversam pelo Pré-vendas, e os clientes
// pelo Pós-vendas). Sem número escolhido, sai pelo WhatsApp em que o lead já
// conversa ou, sem conversa, pelo primeiro conectado.
export const CONFIG_PADRAO = Object.freeze({
  precos: Object.freeze({}), passes: Object.freeze({}), passesSemana: 10, passeEsgotado: 'pular', comecou: false,
  zapCanalId: null, zapCanalNome: null,
});
const ID_DO_PASSE_RE = /^[A-Za-z0-9_-]{1,64}$/;

export function normalizarConfig(d) {
  const precos = {};
  if (d?.precos && typeof d.precos === 'object') {
    for (const [k, x] of Object.entries(d.precos)) if (k && Number.isInteger(x) && x > 0 && x <= PRECO_MAX_CENTAVOS) precos[k] = x;
  }
  const escolhas = {};
  if (d?.passes && typeof d.passes === 'object' && !Array.isArray(d.passes)) {
    for (const [k, x] of Object.entries(d.passes)) if (k && typeof x === 'string' && ID_DO_PASSE_RE.test(x)) escolhas[k] = x;
  }
  const passes = Number.isInteger(d?.passesSemana) && d.passesSemana >= 1 && d.passesSemana <= PASSES_SEMANA_MAX ? d.passesSemana : CONFIG_PADRAO.passesSemana;
  return {
    precos,
    passes: escolhas,
    passesSemana: passes,
    passeEsgotado: PASSE_ESGOTADO.includes(d?.passeEsgotado) ? d.passeEsgotado : CONFIG_PADRAO.passeEsgotado,
    comecou: d?.comecou === true,
    ...canalDosAjustes(d),
  };
}

export function problemaDaConfig(c) {
  const precos = c?.precos || {};
  if (typeof precos !== 'object' || Array.isArray(precos)) return 'Os preços não vieram no formato certo.';
  const lista = Object.entries(precos);
  if (lista.length > PRECOS_MAX) return `No máximo ${PRECOS_MAX} modalidades com preço.`;
  if (lista.some(([k, x]) => !k || !Number.isInteger(x) || x <= 0 || x > PRECO_MAX_CENTAVOS)) return 'Tem preço que não fecha. Escreva só o valor, como 109 ou 109,90.';
  if (!Number.isInteger(c?.passesSemana) || c.passesSemana < 1 || c.passesSemana > PASSES_SEMANA_MAX) return `Os passes por semana vão de 1 a ${PASSES_SEMANA_MAX}.`;
  if (!PASSE_ESGOTADO.includes(c?.passeEsgotado)) return 'Escolha o que acontece quando os passes da semana acabam.';
  const escolhas = c?.passes ?? {};
  if (typeof escolhas !== 'object' || Array.isArray(escolhas)) return 'Os passes não vieram no formato certo.';
  const lista2 = Object.entries(escolhas);
  if (lista2.length > PRECOS_MAX) return `No máximo ${PRECOS_MAX} modalidades com passe escolhido.`;
  if (lista2.some(([k, x]) => !k || typeof x !== 'string' || !ID_DO_PASSE_RE.test(x))) return 'Tem passe escolhido que não existe mais. Escolha de novo.';
  return null;
}

// "109" → 10900, "109,90" → 10990, "R$ 1.234,5" → 123450. Vazio é null (sem
// preço); o que não fecha é NaN.
export function lerPreco(texto) {
  const s = String(texto ?? '').replace(/r\$/i, '').replace(/\s/g, '');
  if (!s) return null;
  if (!/^\d{1,3}(\.\d{3})*(,\d{1,2})?$|^\d+(,\d{1,2})?$/.test(s)) return Number.NaN;
  const [inteira, frac = ''] = s.replace(/\./g, '').split(',');
  const centavos = Number(inteira) * 100 + Number(frac.padEnd(2, '0'));
  return centavos > 0 && centavos <= PRECO_MAX_CENTAVOS ? centavos : Number.NaN;
}

const milhar = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, '.');

// 10900 → "109", 10990 → "109,90" (para o campo).
export function precoParaCampo(centavos) {
  if (!Number.isInteger(centavos)) return '';
  const r = Math.floor(centavos / 100);
  const c = centavos % 100;
  return c ? `${milhar(r)},${String(c).padStart(2, '0')}` : milhar(r);
}

// 10900 → "R$ 109 por mês" (o [preco_a_partir] da mensagem).
export const precoTexto = (centavos) => (Number.isInteger(centavos) ? `R$ ${precoParaCampo(centavos)} por mês` : '');

// src/lib/agenda/encaixe.js
// O encaixe fora dos horários de aula experimental e de visita (decisão do
// Johnny, 10/12/2026, opção A): fora da lista, a pessoa só marca pela Agenda
// diária, arrastando o lead para o dia e a hora. O encaixe ocupa uma vaga de
// cada horário que ele cruza pela duração, e soltar em cima de um horário
// cheio é aceito com aviso e confirmação ("Encaixar assim mesmo").
//
// Aqui mora a conta pura: que horários o encaixe cruza, quais estão cheios, o
// texto da confirmação, a hora do ponto em que o lead foi solto e o quadro da
// semana da vista "Experimentais e visitas" da Agenda. A gravação é a do
// Agendar da ficha (handleWizardConfirm), com as vagas de vagasDoEncaixe.
// Só importa a conta pura dos horários.
import {
  DURACAO_DO_REGISTRO, TIPOS_DE_HORARIO, diaSemanaDe, horaDe, horariosPara, inicioDoHorario,
  nomeCurto, normalizarHorariosExp, registroOcupa,
} from './horariosExp.js';

// De quantos em quantos minutos o encaixe arrastado cai.
export const ENCAIXE_PASSO_MIN = 15;
// A altura de uma hora no quadro da semana (QuadroSemana, H).
export const ALTURA_DA_HORA = 32;
// As faixas de mentira do quadro: a visita e os encaixes.
export const FAIXA_VISITA = '__visita';
export const FAIXA_ENCAIXE = '__encaixe';

const lista = (v) => (Array.isArray(v) ? v.filter((x) => x && typeof x === 'object') : []);
const norm = (s) => String(s ?? '').trim().toLowerCase();
const tempo = (d) => (d instanceof Date ? d.getTime() : d && typeof d.toDate === 'function' ? d.toDate().getTime() : NaN);
const dataDe = (d) => (d instanceof Date ? d : d && typeof d.toDate === 'function' ? d.toDate() : null);
const NOMES_DIA = ['', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado', 'domingo'];
const p2 = (n) => String(n).padStart(2, '0');
const ddmm = (d) => `${p2(d.getDate())}/${p2(d.getMonth() + 1)}`;
const mesmoDia = (a, b) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();

// O minuto do dia em que o lead foi solto: `y` é a distância, em px, do topo da
// coluna do dia; `de` a primeira hora do quadro. Arredonda para o passo e não
// sai do quadro (de `de` até `ate`, menos a duração).
export function minutoDoPonto({ y, de, ate, alturaHora = ALTURA_DA_HORA, passo = ENCAIXE_PASSO_MIN, duracaoMin = DURACAO_DO_REGISTRO }) {
  if (!Number.isFinite(y)) return null;
  const bruto = de * 60 + (y / alturaHora) * 60;
  const certo = Math.round(bruto / passo) * passo;
  const max = Math.max(de * 60, ate * 60 - duracaoMin);
  return Math.min(max, Math.max(de * 60, certo));
}

// "15:30" a partir dos minutos do dia.
export const horaDoMinuto = (m) => `${p2(Math.floor(m / 60))}:${p2(m % 60)}`;

// O instante do encaixe: o dia (Date) com a hora do minuto.
export function instanteDoEncaixe(dia, minuto) {
  if (!(dia instanceof Date) || !Number.isFinite(minuto)) return null;
  const d = new Date(dia);
  d.setHours(Math.floor(minuto / 60), minuto % 60, 0, 0);
  return d;
}

// O registro que o encaixe vai virar, só com o que a conta da ocupação lê.
function registroDoEncaixe({ tipo, at, modalidade, unidade }) {
  return tipo === TIPOS_DE_HORARIO.VISITA
    ? { id: '__encaixe', type: 'visita', status: 'agendada', scheduledFor: at, unit: unidade || null }
    : { id: '__encaixe', type: 'aula', status: 'agendada', scheduledFor: at, modality: modalidade || null };
}

// Os horários da modalidade (ou unidade) que o encaixe cruza no dia dele, com
// quem já ocupa cada um. `ignorarIds` são os agendamentos do próprio lead, que
// o Agendar move.
export function planoDoEncaixe({ horarios, tipo, at, modalidade = null, unidade = null, registros = [], agora = new Date(), modalities = [], units = [], ignorarIds = [] }) {
  if (!(at instanceof Date) || Number.isNaN(at.getTime())) return null;
  const fora = new Set((Array.isArray(ignorarIds) ? ignorarIds : []).filter(Boolean));
  const meus = horariosPara({ horarios, tipo, modalidade, unidade, modalities, units })
    .filter((h) => h.diaSemana === diaSemanaDe(at));
  const novo = registroDoEncaixe({ tipo, at, modalidade, unidade });
  const cruzados = meus
    .map((h) => ({ horario: h, inicio: inicioDoHorario(at, h) }))
    .filter(({ horario, inicio }) => inicio && registroOcupa(novo, { horario, inicio, tipo, modalities, units }))
    .map(({ horario, inicio }) => {
      const ocupantes = lista(registros).filter((r) => !fora.has(r.id) && registroOcupa(r, { horario, inicio, tipo, modalities, units }));
      const livres = Math.max(0, horario.vagas - ocupantes.length);
      return { horario, inicio, ocupantes, livres, cheio: livres === 0 };
    })
    .sort((a, b) => a.inicio - b.inicio);
  const fim = new Date(at.getTime() + DURACAO_DO_REGISTRO * 60000);
  return {
    at, fim, tipo, cruzados,
    cheios: cruzados.filter((c) => c.cheio),
    passou: at.getTime() <= tempo(agora),
    // Solto em cima do começo de um horário: é o horário da lista, não um encaixe.
    naLista: cruzados.some((c) => c.inicio.getTime() === at.getTime()),
  };
}

// "Hoje", "Amanhã" ou "sexta 11/12".
export function diaPorExtenso(data, agora = new Date()) {
  const hoje = new Date(tempo(agora));
  const amanha = new Date(hoje); amanha.setDate(amanha.getDate() + 1);
  if (mesmoDia(data, hoje)) return 'Hoje';
  if (mesmoDia(data, amanha)) return 'Amanhã';
  return `${NOMES_DIA[diaSemanaDe(data)]} ${ddmm(data)}`;
}

const juntar = (xs) => (xs.length <= 1 ? xs[0] || '' : `${xs.slice(0, -1).join(', ')} e ${xs[xs.length - 1]}`);
const doHorario = (c) => `do ${c.horario.inicio}`;

// O texto da confirmação: { quando, ocupa, aviso }. `aviso` só quando cruza
// horário cheio, com quem já está nele.
export function textoDoEncaixe(plano, agora = new Date()) {
  if (!plano) return null;
  const quando = `${diaPorExtenso(plano.at, agora)}, ${horaDe(plano.at)} a ${horaDe(plano.fim)}.`;
  const livres = plano.cruzados.filter((c) => !c.cheio);
  let ocupa = '';
  if (!plano.cruzados.length) ocupa = 'Não cruza nenhum horário da lista.';
  else if (livres.length === 1) ocupa = `Ocupa uma vaga ${doHorario(livres[0])}${plano.cheios.length ? '' : ', que está livre'}.`;
  else if (livres.length > 1) ocupa = `Ocupa uma vaga ${juntar(livres.map(doHorario))}${plano.cheios.length ? '' : ', que estão livres'}.`;
  const aviso = plano.cheios.length
    ? plano.cheios.map((c) => {
      const nomes = juntar(c.ocupantes.map((r) => nomeCurto(r.leadName)));
      return `O horário das ${c.horario.inicio} já está com ${nomes.endsWith(".") ? nomes : `${nomes}.`}`;
    }).join(' ') + ' O encaixe passa da vaga. Confirme só se a academia consegue atender.'
    : '';
  return { quando, ocupa, aviso };
}

// As vagas a gravar no lote do encaixe, conferidas na hora de gravar.
// `conferencias` é [{ horario, inicio, conferida }], com o que conferirVaga
// devolveu para cada horário cruzado ({ n }, { jaTem } ou null quando cheio).
// `aceitos` são os ids dos horários que a pessoa viu cheios e confirmou.
// Devolve { vagas: [{ horario, inicio, n }], encheu: [horario] }: `encheu` são
// os horários que encheram depois da confirmação, e aí nada é gravado.
export function vagasDoEncaixe(conferencias, aceitos = []) {
  const ok = new Set((Array.isArray(aceitos) ? aceitos : []).filter(Boolean));
  const vagas = [];
  const encheu = [];
  for (const c of lista(conferencias)) {
    if (c.conferida?.n) vagas.push({ horario: c.horario, inicio: c.inicio, n: c.conferida.n });
    else if (!c.conferida && !ok.has(c.horario.id)) encheu.push(c.horario);
  }
  return { vagas, encheu };
}

// O quadro da semana da vista "Experimentais e visitas" da Agenda. `datas` são
// os sete dias (Date, de segunda a domingo). Cada modalidade com horário vira
// uma faixa (o horário de várias modalidades aparece em cada uma, com a mesma
// ocupação), a visita outra, e o agendamento fora da lista (o encaixe, o
// Remarcar, o Stronizap) a faixa dos encaixes. Devolve { grades, faixas, info,
// semHorario, totais }: `info` é o Map do id do bloco para o que o quadro
// desenha (QuadroSemana, infoDaAula) e o que o detalhe mostra.
export function quadroDosHorarios({ horariosExperimental, horariosVisita, datas, registros = [], modalities = [], units = [], agora = new Date() }) {
  const aulas = normalizarHorariosExp(horariosExperimental, TIPOS_DE_HORARIO.AULA);
  const visitas = normalizarHorariosExp(horariosVisita, TIPOS_DE_HORARIO.VISITA);
  const dias = Array.isArray(datas) ? datas : [];
  const regs = lista(registros).filter((r) => r.status !== 'cancelled' && Number.isFinite(tempo(r.scheduledFor)));
  const info = new Map();
  const grades = [];
  const agoraMs = tempo(agora);

  const nomeDaModalidade = (id) => lista(modalities).find((m) => m.id === id)?.name || '';
  const nomeDaUnidade = (id) => lista(units).find((u) => u.id === id)?.name || '';
  const nomeDoDia = (d) => `${NOMES_DIA[diaSemanaDe(d)]} ${ddmm(d)}`;
  // `escolha` é o nome da modalidade (aula) ou da unidade (visita): o "Marcar
  // pessoa" da gaveta leva o Agendar da ficha já nela.
  const infoDoHorario = (h, tipo, titulo, escolha = '') => {
    const dia = dias[h.diaSemana - 1];
    if (!(dia instanceof Date)) return null;
    const inicio = inicioDoHorario(dia, h);
    const ocupantes = regs.filter((r) => registroOcupa(r, { horario: h, inicio, tipo, modalities, units }))
      .sort((a, b) => tempo(a.scheduledFor) - tempo(b.scheduledFor));
    const vagas = h.vagas;
    const n = ocupantes.length;
    const passou = inicio.getTime() + h.duracaoMin * 60000 <= agoraMs;
    const cheia = n >= vagas;
    const primeiro = ocupantes[0] ? nomeCurto(ocupantes[0].leadName) : '';
    const curtoNome = primeiro ? primeiro.split(' ')[0] : '';
    const base = `${titulo}, ${nomeDoDia(dia)} às ${h.inicio}`;
    let estado; let textoB; let curto; let fala;
    if (passou) {
      estado = 'passou';
      // O horário que passou vazio fica só com o contorno apagado, sem texto.
      textoB = n === 1 ? primeiro : n > 1 ? `${n}/${vagas}` : '';
      curto = n === 1 ? curtoNome : n > 1 ? `${n}/${vagas}` : '';
      fala = n ? `${n} de ${vagas}, já passou` : 'ninguém marcado, já passou';
    } else if (cheia) {
      estado = 'cheia';
      textoB = vagas === 1 ? primeiro : 'Cheio';
      curto = vagas === 1 ? curtoNome : `${n}/${vagas}`;
      fala = `cheio, com ${juntar(ocupantes.map((r) => nomeCurto(r.leadName)))}`;
    } else {
      estado = 'livre';
      textoB = n ? `${n}/${vagas}` : 'Livre';
      curto = textoB;
      fala = n ? `${n} de ${vagas} vagas ocupadas` : (vagas === 1 ? 'livre' : `${vagas} vagas livres`);
    }
    return {
      texto: textoB, curto, estado, rotulo: `${base}, ${fala}`, fracao: vagas ? Math.min(1, n / vagas) : 0,
      tipo, titulo, horario: h, inicio, ocupantes, vagas,
      modalidade: tipo === TIPOS_DE_HORARIO.AULA ? escolha : null,
      unidade: tipo === TIPOS_DE_HORARIO.VISITA ? escolha : null,
    };
  };

  // Aulas: uma faixa por modalidade com horário.
  for (const m of lista(modalities)) {
    const doM = aulas.filter((h) => h.modalidadeIds.includes(m.id));
    if (!doM.length) continue;
    const titulo = `Experimental de ${m.name}`;
    const hs = [];
    for (const h of doM) {
      const i = info.get(h.id) || infoDoHorario(h, TIPOS_DE_HORARIO.AULA, titulo, m.name);
      if (!i) continue;
      // O horário de várias modalidades guarda o título da primeira.
      if (!info.has(h.id)) info.set(h.id, i);
      hs.push({ id: h.id, diaSemana: h.diaSemana, inicio: h.inicio, duracaoMin: h.duracaoMin, vagas: h.vagas });
    }
    grades.push({ id: `exp-${m.id}`, name: titulo, modalidadeId: m.id, ativo: true, horarios: hs });
  }
  // Visitas: uma faixa só, de todas as unidades.
  if (visitas.length) {
    const hs = [];
    for (const h of visitas) {
      const un = nomeDaUnidade(h.unidadeId);
      const i = infoDoHorario(h, TIPOS_DE_HORARIO.VISITA, un ? `Visita na unidade ${un}` : 'Visita', un);
      if (!i) continue;
      info.set(h.id, i);
      hs.push({ id: h.id, diaSemana: h.diaSemana, inicio: h.inicio, duracaoMin: h.duracaoMin, vagas: h.vagas });
    }
    grades.push({ id: 'exp-visita', name: 'Visita', modalidadeId: FAIXA_VISITA, ativo: true, horarios: hs });
  }

  // Os agendamentos fora da lista: os que não começam junto de um horário da
  // modalidade (ou unidade) deles, só das que têm horário.
  const modsComHorario = new Set(aulas.flatMap((h) => h.modalidadeIds).map((id) => norm(nomeDaModalidade(id))).filter(Boolean));
  const unsComHorario = new Set(visitas.map((h) => norm(nomeDaUnidade(h.unidadeId))).filter(Boolean));
  const encaixes = [];
  for (const r of regs) {
    const at = dataDe(r.scheduledFor);
    const iDia = dias.findIndex((d) => d instanceof Date && mesmoDia(d, at));
    if (iDia < 0) continue;
    const visita = r.type === 'visita';
    const chave = norm(visita ? r.unit : r.modality);
    if (!chave || !(visita ? unsComHorario : modsComHorario).has(chave)) continue;
    const tipo = visita ? TIPOS_DE_HORARIO.VISITA : TIPOS_DE_HORARIO.AULA;
    const meus = horariosPara({ horarios: visita ? visitas : aulas, tipo, modalidade: r.modality, unidade: r.unit, modalities, units });
    const naLista = meus.some((h) => h.diaSemana === diaSemanaDe(at) && inicioDoHorario(at, h)?.getTime() === at.getTime());
    if (naLista) continue;
    const id = `r_${r.id}`;
    const nome = nomeCurto(r.leadName);
    const passou = at.getTime() + DURACAO_DO_REGISTRO * 60000 <= agoraMs;
    const titulo = visita ? `Encaixe de visita${r.unit ? ` na unidade ${r.unit}` : ''}` : `Encaixe de ${r.modality}`;
    info.set(id, {
      texto: nome, curto: nome.split(' ')[0], estado: passou ? 'passou' : 'cheia',
      rotulo: `${titulo}, ${nomeDoDia(at)} às ${horaDe(at)}, ${nome}${passou ? ', já passou' : ''}`,
      fracao: 0, tipo, titulo, horario: null, inicio: at, ocupantes: [r], vagas: 1, encaixe: true,
    });
    encaixes.push({ id, diaSemana: iDia + 1, inicio: horaDe(at), duracaoMin: DURACAO_DO_REGISTRO, vagas: 1 });
  }
  if (encaixes.length) grades.push({ id: 'exp-encaixe', name: 'Encaixes', modalidadeId: FAIXA_ENCAIXE, ativo: true, horarios: encaixes });

  // As faixas na ordem: as modalidades com horário, a visita e os encaixes.
  const faixas = [
    ...lista(modalities).filter((m) => grades.some((g) => g.modalidadeId === m.id)),
    ...(visitas.length ? [{ id: FAIXA_VISITA, name: 'Visita' }] : []),
    ...(encaixes.length ? [{ id: FAIXA_ENCAIXE, name: 'Encaixe' }] : []),
  ];
  const doHorarioDaSemana = [...info.values()].filter((i) => !i.encaixe);
  const totais = {
    agendamentos: new Set([...info.values()].flatMap((i) => i.ocupantes.map((r) => r.id))).size,
    ocupados: doHorarioDaSemana.filter((i) => i.ocupantes.length > 0).length,
  };
  return { grades, faixas, info, semHorario: !aulas.length && !visitas.length, totais };
}

// O encaixe que a ficha manda para a Agenda (state `encaixe` da navegação):
// sem lead, tipo e modalidade (ou unidade), nada.
// O state da entrada sem o pedido de encaixe, para o replace que o esquece. É
// o `location.state` repassado, só sem a chave `encaixe`: o `from` da ficha e
// o resto continuam, então a premissa do backTarget se mantém (a varredura do
// filtrosNoEndereco aceita este nome por isso).
export function semEncaixe(state) {
  if (!state || typeof state !== 'object') return null;
  const { encaixe: _fora, ...resto } = state;
  return Object.keys(resto).length ? resto : null;
}

export function encaixeDoState(state) {
  const e = state?.encaixe;
  if (!e || typeof e !== 'object' || typeof e.leadId !== 'string' || !e.leadId) return null;
  const tipo = e.tipo === TIPOS_DE_HORARIO.VISITA ? TIPOS_DE_HORARIO.VISITA : e.tipo === TIPOS_DE_HORARIO.AULA ? TIPOS_DE_HORARIO.AULA : null;
  if (!tipo) return null;
  const escolha = tipo === TIPOS_DE_HORARIO.VISITA ? e.unidade : e.modalidade;
  if (typeof escolha !== 'string' || !escolha) return null;
  return {
    leadId: e.leadId,
    nome: typeof e.nome === 'string' ? e.nome : '',
    tipo,
    modalidade: tipo === TIPOS_DE_HORARIO.AULA ? escolha : null,
    unidade: tipo === TIPOS_DE_HORARIO.VISITA ? escolha : null,
    ignorarIds: Array.isArray(e.ignorarIds) ? e.ignorarIds.filter((x) => typeof x === 'string') : [],
  };
}

// O "Marcar pessoa" da gaveta do horário (Johnny, 10/12/2026: "colocar alguém
// direto por ali"): leva a pessoa escolhida para a ficha com o Agendar aberto
// neste horário da lista, pelo mesmo state da volta do encaixe, com o
// `horarioId` no lugar dos `aceitos`. Só o horário livre que ainda não começou
// (o Agendar recusa o que já começou). `info` é um bloco do quadroDosHorarios.
export function pedidoDoHorario(info, agora = new Date()) {
  if (!info || info.estado !== 'livre' || !info.horario?.id || !(info.inicio instanceof Date)) return null;
  if (info.inicio.getTime() <= tempo(agora)) return null;
  const visita = info.tipo === TIPOS_DE_HORARIO.VISITA;
  const escolha = visita ? info.unidade : info.modalidade;
  if (typeof escolha !== 'string' || !escolha) return null;
  return {
    tipo: info.tipo,
    modalidade: visita ? null : escolha,
    unidade: visita ? escolha : null,
    at: info.inicio.toISOString(),
    horarioId: info.horario.id,
  };
}

// Mudar o horário arrastando (proposta de 18/12/2026): os professores do
// agendamento que já têm outra aula experimental no novo horário, pela duração
// do registro. Só avisa, não barra. Devolve [{ nome, com, hora }].
export function professoresOcupados({ registro, at, registros = [] }) {
  if (!registro || registro.type === 'visita' || !(at instanceof Date)) return [];
  const idsDe = (r) => (Array.isArray(r.professorIds) && r.professorIds.length ? r.professorIds : [r.professorId]).filter(Boolean);
  const meus = idsDe(registro);
  if (!meus.length) return [];
  const comLista = Array.isArray(registro.professorIds) && registro.professorIds.length > 0;
  const nomeDe = (id) => (comLista ? (registro.professorNames || [])[registro.professorIds.indexOf(id)] : registro.professorName) || '';
  const ini = at.getTime();
  const fim = ini + DURACAO_DO_REGISTRO * 60000;
  const saida = [];
  for (const r of lista(registros)) {
    if (r.id === registro.id || r.type === 'visita' || r.status !== 'agendada') continue;
    const t = tempo(r.scheduledFor);
    if (!Number.isFinite(t) || t >= fim || t + DURACAO_DO_REGISTRO * 60000 <= ini) continue;
    for (const id of idsDe(r)) if (meus.includes(id)) saida.push({ nome: nomeDe(id), com: nomeCurto(r.leadName), hora: horaDe(dataDe(r.scheduledFor)) });
  }
  return saida;
}

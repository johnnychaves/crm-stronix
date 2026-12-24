// O que o aluno pode fazer na Agenda pelo app do STRONIX Coach. Puro: recebe a
// semana já montada (aulasDaSemana) e os contratos do aluno, e diz, aula por
// aula, o que o app mostra e o que o aluno pode fazer. As ações de gravar
// (_coachAgenda.js) rodam a mesma conta antes de gravar, então o app nunca
// oferece o que o servidor recusa.
//
// Diferenças para a equipe (decisões do Johnny, 04/12/2026, no plano da agenda
// do aluno):
// - os prazos da grade barram o aluno (para a equipe eles só avisam);
// - o aluno nunca entra com exceção acima do limite;
// - só marca a modalidade do contrato, e só se o contrato deixa marcar pelo app
//   (`noApp` da regra de agenda);
// - cancelar fora do prazo pode, com aviso: a aula conta como feita e não gera
//   reposição;
// - a grade só aparece para quem tem contrato da modalidade, a não ser que a
//   grade diga `apareceNoApp: 'todos'` (quem vê sem contrato não marca);
// - com o bloqueio por inadimplência valendo para o app (`bloqueado`), ele não
//   marca nem entra na fila. O que já está marcado continua dele, e cancelar pode.
import { horaDeBrasilia, instanteDeBrasilia } from './_horarioDeBrasilia.js';
import { ddmm, somarDias } from '../src/lib/faltosos/dias.js';
import { contratoDoDia, prazoDe, situacaoNoDia, situacaoParaMarcar, usoNaSemana } from '../src/lib/agenda/aluno.js';
import { cabeNaAula, filaAberta, filaFechaEm, situacaoParaFila } from '../src/lib/agenda/fila.js';
import { instanteDaAula, ocupadasDe } from '../src/lib/agenda/semana.js';
import { textoDoSaldo } from '../src/lib/agenda/reposicao.js';
import { agendaDoContrato } from '../src/lib/agenda/regra.js';

const lista = (v) => (Array.isArray(v) ? v : []);
const MIN_MS = 60000;
const OCUPA = new Set(['marcada', 'presente', 'faltou']);

// Quem aparece no app: 'contrato' (padrão) ou 'todos'.
export const APARECE = Object.freeze({ CONTRATO: 'contrato', TODOS: 'todos' });
export const apareceDaGrade = (grade) => (grade?.apareceNoApp === APARECE.TODOS ? APARECE.TODOS : APARECE.CONTRATO);

export const TEXTOS = Object.freeze({
  soRecepcao: 'Esta aula é marcada pela recepção.',
  bloqueado: 'Você tem parcela vencida. Para marcar aulas, regularize com a recepção.',
  comecou: 'Esta aula já começou.',
  passou: 'Esta aula já aconteceu.',
  cancelada: 'Aula cancelada pela academia.',
  lotadaFila: 'Aula lotada. Entre na fila: se abrir uma vaga, você entra sozinho e recebe um aviso.',
  foraTrancado: 'Seu contrato está trancado neste dia. Esta aula não fica guardada para você.',
  foraSemContrato: 'Seu contrato não vale neste dia. Esta aula não fica guardada para você.',
});

// A reserva que o aluno tem e que conta como dele: a de quem está trancado ou
// sem contrato no dia (`fora`) não ocupa vaga e é liberada quando outro aluno
// precisa (abrirVaga), então o app não a mostra como "Sua aula".
const reservaDoAluno = (aula, leadId) => lista(aula?.reservas).find((r) => r?.leadId === leadId && r.status !== 'cancelada' && !r.fora) ?? null;

// "Ana S." O nome do colega vai só com a inicial do sobrenome.
export function nomeCurto(nome) {
  const partes = String(nome ?? '').trim().split(/\s+/).filter(Boolean);
  if (!partes.length) return null;
  const primeiro = partes[0][0].toUpperCase() + partes[0].slice(1).toLowerCase();
  const ultimo = partes.length > 1 ? partes[partes.length - 1] : null;
  return ultimo ? `${primeiro} ${ultimo[0].toUpperCase()}.` : primeiro;
}

const reservaValendo = (aula, leadId) => lista(aula?.reservas).find((r) => r?.leadId === leadId && r.status !== 'cancelada') ?? null;
const naFila = (aula, leadId) => lista(aula?.fila).findIndex((e) => e?.leadId === leadId);

// Os instantes da aula para o aluno: início, quando abre e fecha a marcação,
// até quando cancela no prazo e quando a fila fecha.
export function prazosDoAluno(aula, agora) {
  const inicio = instanteDaAula(aula?.dia, aula?.inicio);
  if (!inicio) return null;
  const p = aula?.prazos;
  const abre = instanteDeBrasilia(somarDias(aula.dia, -prazoDe(p, 'checkinAbreDias')), '00:00');
  const fecha = new Date(inicio.getTime() - prazoDe(p, 'checkinFechaMin') * MIN_MS);
  const cancelaAte = new Date(inicio.getTime() - prazoDe(p, 'cancelaAteMin') * MIN_MS);
  const filaFecha = filaFechaEm({ aula });
  const t = new Date(agora).getTime();
  const fim = inicio.getTime() + (Number(aula?.duracaoMin) || 0) * MIN_MS;
  return { inicio, abre, fecha, cancelaAte, filaFecha, comecou: t >= inicio.getTime(), terminou: t >= fim };
}

// A aula aparece para o aluno? A que ele está marcado ou na fila sempre
// aparece; a outra, pela grade e pelo contrato do dia.
export function aulaVisivel({ aula, grade, leadId, contratos, planos }) {
  if (lista(aula?.reservas).some((r) => r?.leadId === leadId) || naFila(aula, leadId) >= 0) return true;
  if (apareceDaGrade(grade) === APARECE.TODOS) return true;
  return situacaoNoDia({ contratos, planos, leadId, modalidadeId: aula?.modalidadeId, dia: aula?.dia }) !== 'sem-contrato';
}

const nao = (motivo, texto) => ({ tipo: null, pode: false, motivo, texto });
const jaComecou = (prazos) => nao('comecou', prazos.terminou ? TEXTOS.passou : TEXTOS.comecou);

// O que o aluno pode fazer na aula: { tipo, pode, motivo, texto, ...}. `tipo`:
// 'marcar', 'fila', 'cancelar', 'sair-da-fila' ou null. Com `pode` e tipo
// 'marcar', vêm `origem` ('checkin' ou 'reposicao'), `creditoUsado` e o
// `contractId`; no 'cancelar', `noPrazo`. `saldoDe(modalidadeId, dia)` devolve o
// saldo de reposição do aluno (saldoDeReposicao) ou null.
export function acaoDoAluno({ aula, leadId, contratos, planos, aulasDaSemana, modalities, saldoDe, agora, bloqueado = false }) {
  if (aula?.status === 'cancelada') return nao('cancelada', TEXTOS.cancelada);
  const prazos = prazosDoAluno(aula, agora);
  if (!prazos) return nao('sem-horario', TEXTOS.comecou);
  const t = new Date(agora).getTime();

  const reserva = reservaValendo(aula, leadId);
  if (reserva) {
    if (prazos.comecou) return jaComecou(prazos);
    if (reserva.fora) return nao(reserva.fora, reserva.fora === 'trancado' ? TEXTOS.foraTrancado : TEXTOS.foraSemContrato);
    const noPrazo = t <= prazos.cancelaAte.getTime();
    const ate = horaDeBrasilia(prazos.cancelaAte);
    return {
      tipo: 'cancelar', pode: true, motivo: null, noPrazo,
      texto: noPrazo
        ? `Dá para cancelar sem perder a aula até ${ate}.`
        : `Passou do prazo de cancelamento (${ate}). Se cancelar, a aula conta como feita e não gera reposição.`,
    };
  }
  if (prazos.comecou) return jaComecou(prazos);

  const livre = marcarOuFila({ aula, leadId, contratos, planos, aulasDaSemana, modalities, saldoDe, agora, prazos, t, bloqueado });
  const posicao = naFila(aula, leadId);
  if (posicao < 0) return livre;
  // Na fila e com vaga sem ninguém ter subido (vagas aumentadas na grade, vaga
  // de quem não ocupa, cancelamento depois que a fila fechou): marca direto,
  // senão quem nem estava na fila passa na frente.
  if (livre.tipo === 'marcar') return { ...livre, posicao: posicao + 1 };
  if (filaAberta({ aula, agora })) {
    const saida = { tipo: 'sair-da-fila', pode: true, posicao: posicao + 1 };
    // Quem entrou na fila e depois chegou ao limite da semana sem crédito (ou
    // perdeu o contrato do dia) é pulado quando a vaga abre (quemSobe): avisa.
    const cabe = cabeNaAula({ aula, aluno: { leadId }, contratos, planos, aulas: aulasDaSemana, modalities, saldo: saldoDe(aula.modalidadeId, aula.dia) });
    if (!cabe.pode) {
      return { ...saida, motivo: cabe.motivo, naoSobe: true, texto: `${String(cabe.texto ?? '').replace(/\.$/, '')}. Se abrir vaga, você não sobe.` };
    }
    return { ...saida, motivo: null, texto: `Sua posição na fila: ${posicao + 1}.` };
  }
  return nao('fila-fechada', `A fila desta aula fechou às ${horaDeBrasilia(prazos.filaFecha)} sem abrir vaga.`);
}

// Marcar, entrar na fila ou o motivo, para quem não está na aula.
function marcarOuFila({ aula, leadId, contratos, planos, aulasDaSemana, modalities, saldoDe, agora, prazos, t, bloqueado }) {
  const dia = aula.dia;
  const contrato = contratoDoDia({ contratos, planos, leadId, modalidadeId: aula.modalidadeId, dia });
  const aluno = { leadId };
  const comSaldo = { aula, aluno, contratos, planos, aulas: aulasDaSemana, modalities };
  if (!contrato) {
    const s = situacaoParaMarcar({ ...comSaldo, saldo: null });
    return nao(s.motivo, s.texto);
  }
  if (contrato.regra.noApp === false) return nao('so-recepcao', TEXTOS.soRecepcao);
  if (bloqueado) return nao('bloqueado', TEXTOS.bloqueado);
  if (t < prazos.abre.getTime()) return nao('ainda-nao-abriu', `As marcações desta aula abrem em ${ddmm(somarDias(dia, -prazoDe(aula.prazos, 'checkinAbreDias')))}.`);
  if (t > prazos.fecha.getTime()) return nao('fechou', `As marcações desta aula fecharam às ${horaDeBrasilia(prazos.fecha)}.`);

  const saldo = saldoDe(aula.modalidadeId, dia);
  const s = situacaoParaMarcar({ ...comSaldo, saldo });
  if (s.pode) {
    return {
      tipo: 'marcar', pode: true, motivo: null, texto: s.texto, contractId: s.contrato?.id ?? null,
      origem: s.origem === 'reposicao' ? 'reposicao' : 'checkin', creditoUsado: s.creditoUsado ?? null,
    };
  }
  if (s.motivo !== 'lotada') return nao(s.motivo, s.texto);

  const f = situacaoParaFila({ ...comSaldo, agora, saldo });
  if (!f.pode) return nao(f.motivo, f.texto);
  return { tipo: 'fila', pode: true, motivo: null, comoReposicao: f.comoReposicao, texto: f.comoReposicao ? f.texto : TEXTOS.lotadaFila };
}

const iso = (d) => (d instanceof Date ? d.toISOString() : null);

// A aula como o app desenha. Só nomes curtos dos colegas; nunca id, telefone
// nem nada da ficha deles.
export function aulaParaOApp({ aula, acao, leadId, modalidadeNome, prazos }) {
  const minha = reservaDoAluno(aula, leadId);
  // Na fila só enquanto ela vale: a da aula que começou ou cuja fila fechou
  // sem vaga não aparece mais em Minhas aulas nem no Hoje.
  const posicao = ['sair-da-fila', 'marcar'].includes(acao?.tipo) ? naFila(aula, leadId) : -1;
  const creditada = aula.status === 'cancelada' && lista(aula.reservas).some((r) => r?.leadId === leadId && r.creditoDaAcademia === true);
  const colegas = lista(aula.reservas)
    .filter((r) => r?.leadId !== leadId && OCUPA.has(r?.status) && !r.fora)
    .map((r) => nomeCurto(r.nome))
    .filter(Boolean)
    .sort((a, b) => a.localeCompare(b, 'pt-BR'));
  const ocupadas = ocupadasDe(aula.reservas);
  return {
    chave: aula.chave,
    dia: aula.dia,
    inicio: aula.inicio,
    duracaoMin: aula.duracaoMin ?? null,
    modalidade: { id: aula.modalidadeId ?? null, nome: modalidadeNome ?? null },
    professor: aula.professorName ?? null,
    grade: aula.gradeName ?? null,
    vagas: Number(aula.vagas) || 0,
    ocupadas,
    livres: Math.max(0, (Number(aula.vagas) || 0) - ocupadas),
    status: aula.status,
    ...(aula.status === 'cancelada' ? { motivoDoCancelamento: aula.canceladaMotivo ?? null } : {}),
    eu: minha
      ? { situacao: 'marcada', origem: minha.origem ?? null }
      : posicao >= 0 ? { situacao: 'fila', posicao: posicao + 1 }
        : creditada ? { situacao: 'cancelada-pela-academia' } : null,
    colegas,
    naFila: lista(aula.fila).length,
    prazos: prazos ? {
      abre: iso(prazos.abre), fecha: iso(prazos.fecha), cancelaAte: iso(prazos.cancelaAte), filaFecha: iso(prazos.filaFecha),
    } : null,
    acao,
  };
}

// As modalidades em que o aluno tem agenda na semana, com o uso e o saldo.
export function modalidadesDoAluno({ dias, leadId, contratos, planos, aulasDaSemana, modalities, saldoDe }) {
  const porId = new Map();
  for (const dia of dias) {
    for (const c of lista(contratos)) {
      const plano = lista(planos).find((p) => p?.id === c?.planId);
      for (const modalidadeId of Object.keys(agendaDoContrato(c, plano))) {
        if (porId.has(modalidadeId)) continue;
        const achado = contratoDoDia({ contratos, planos, leadId, modalidadeId, dia });
        if (achado) porId.set(modalidadeId, { dia, ...achado });
      }
    }
  }
  return [...porId.entries()].map(([id, { dia, regra }]) => {
    const saldo = saldoDe(id, dia);
    return {
      id,
      nome: lista(modalities).find((m) => m?.id === id)?.name ?? null,
      aulasPorSemana: regra.aulasSemana,
      usadasNaSemana: usoNaSemana({ aulas: aulasDaSemana, leadId, modalidadeId: id }),
      marcaPeloApp: regra.noApp !== false,
      reposicao: saldo ? { creditos: saldo.total, proximo: saldo.proximo, texto: textoDoSaldo(saldo) } : null,
    };
  }).sort((a, b) => String(a.nome).localeCompare(String(b.nome), 'pt-BR'));
}

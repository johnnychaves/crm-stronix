// src/lib/agenda/reservas.js
// O que marcar, cancelar e a fila fazem com o documento da aula, sem banco.
// A gravação do navegador (agendaWrites.js) e a do servidor para o app do aluno
// (api/_coachAgendaDados.js) leem a aula e os fixos cada uma com o seu SDK e
// passam por aqui, para as duas fazerem exatamente a mesma conta.
// Só importa conta pura: a api/ também lê este arquivo.
import { filaAberta } from './fila.js';
import { aulaFutura, camposDaGrade, conciliarFixos, ehFixoNoDia, horarioDaAula, ocupadasDe } from './semana.js';
import { CHAVES_AULA } from './chavesDaAgenda.js';

const lista = (v) => (Array.isArray(v) ? v : []);

export function erroDaAgenda(code, extra = {}) {
  return Object.assign(new Error(code), { code }, extra);
}

export const pegar = (obj, chaves) => Object.fromEntries(chaves.filter((k) => obj[k] !== undefined).map((k) => [k, obj[k]]));

export const valendo = (r, leadId) => r?.leadId === leadId && r.status !== 'cancelada';
export const iso = (agora) => new Date(agora ?? Date.now()).toISOString();
export const instanteDe = (agora) => new Date(agora ?? Date.now());
export const semCancelamento = (r) => Object.fromEntries(Object.entries(r).filter(([k]) => !k.startsWith('cancelada')));
export const semFila = (fila, leadId) => lista(fila).filter((e) => e?.leadId !== leadId);
// O avulso do aluno sai; a fixa (que vale ou é histórico) fica.
export const semAvulsoDe = (leadId) => (r) => !(r?.leadId === leadId && r.origem !== 'fixo');

export const LIMITE_FILA = 50;

// O horário da grade que dá a aula, para ler o documento de fixos dele. null na
// aula órfã, que não se concilia.
export const horarioParaLer = (aula, grade) => horarioDaAula(grade, aula?.dia, aula?.chave);

// O documento montado e conciliado a partir do que foi lido (`gravado` é o
// documento da aula, ou null, e `fixosDoc` o dos fixos do horário). Concilia
// só quando a aula ainda é de um horário da grade ativa, a mesma regra da tela:
// a aula órfã fica com o que está gravado. A aula da grade que ainda não começou
// grava professor, vagas e duração da grade de agora.
export function montarLido({ aula, grade, gravado, fixosDoc, agora }) {
  const g = gravado ?? {};
  if ((g.status ?? 'aberta') !== 'aberta') throw erroDaAgenda('AULA_FECHADA');
  const horario = horarioParaLer(aula, grade);
  const doc0 = {
    gradeId: aula.gradeId, horarioId: aula.horarioId,
    modalidadeId: aula.modalidadeId ?? grade?.modalidadeId ?? null,
    unitId: aula.unitId ?? grade?.unitId ?? null,
    professorId: aula.professorId ?? grade?.professorId ?? null,
    professorName: aula.professorName ?? grade?.professorName ?? null,
    dia: aula.dia, inicio: aula.inicio, duracaoMin: aula.duracaoMin ?? null, vagas: aula.vagas,
    status: 'aberta', fila: [],
    ...g,
    ...(horario && aulaFutura(aula.dia, aula.inicio, agora) ? camposDaGrade(grade, horario) : {}),
  };
  const reservas = horario ? conciliarFixos(g.reservas, fixosDoc, doc0.dia) : lista(g.reservas);
  return { doc0, reservas, fixosDoc: fixosDoc ?? null };
}

// O documento inteiro que se grava, só com as chaves que a regra aceita.
// `carimbo` é a hora do servidor de cada SDK.
export function docDaAula({ doc0 }, reservas, { tenantId, porId, carimbo }, extra = {}) {
  return pegar({
    ...doc0,
    ...extra,
    reservas,
    ocupadas: ocupadasDe(reservas),
    // Com as canceladas: sem elas o array-contains da ficha não acha a fixa cancelada.
    alunoIds: [...new Set(reservas.map((r) => r?.leadId).filter(Boolean))],
    tenantId,
    atualizadoPorId: porId,
    atualizadoEm: carimbo,
  }, CHAVES_AULA);
}

// A reserva que o sistema libera (decisão 23 do plano do PR 3): `canceladaNoPrazo`
// null não conta na semana nem gera crédito do aluno.
export const liberada = (r, como, agora, porUid) => ({
  ...r, status: 'cancelada', canceladaNoPrazo: null, canceladaComo: como, canceladaEm: iso(agora), canceladaPorUid: porUid,
});

// As reservas com uma vaga livre para mais um aluno, liberando quem não ocupa
// vaga (`fora`, o mapa leadId → 'trancado' | 'sem-contrato' calculado para esta
// aula) só o quanto precisar, na ordem da lista. null se não há vaga.
export function abrirVaga(reservas, vagas, fora, agora, porUid) {
  const saida = [...reservas];
  for (let i = 0; i < saida.length && ocupadasDe(saida) >= vagas; i += 1) {
    const como = saida[i]?.status === 'marcada' ? fora?.[saida[i].leadId] : null;
    if (como) saida[i] = liberada(saida[i], como, agora, porUid);
  }
  return ocupadasDe(saida) < vagas ? saida : null;
}

// A fixa cancelada de quem ainda é fixo no dia volta a valer, sem o crédito que
// o cancelamento deu. Um check-in no lugar dela, se cancelado depois, deixaria a
// conciliação pôr a fixa marcada de volta. null quando não há fixa a reativar.
export function comFixaReativada(reservas, { fixosDoc, doc0 }, leadId, extra = {}) {
  const fixoHoje = lista(fixosDoc?.alunos).some((a) => a?.leadId === leadId && ehFixoNoDia(a, doc0.dia));
  const fixa = fixoHoje && reservas.find((r) => r?.leadId === leadId && r.origem === 'fixo');
  if (!fixa) return null;
  return reservas
    .filter(semAvulsoDe(leadId))
    .map((r) => (r === fixa ? { ...semCancelamento(r), status: 'marcada', ...extra } : r));
}

// Marcar: { reservas, fila }. `marca` são campos a mais na reserva nova ou
// reativada (a exceção da equipe, o `via` do app).
export function marcarNoLido(lido, { aluno, contractId, agora, porUid, origem = 'checkin', creditoUsado = null, fora = {}, marca = {} }) {
  if (lido.reservas.some((r) => valendo(r, aluno.leadId))) throw erroDaAgenda('JA_MARCADO');
  const aberta = abrirVaga(lido.reservas, lido.doc0.vagas, fora, agora, porUid);
  if (!aberta) throw erroDaAgenda('LOTADA');
  const reativada = comFixaReativada(aberta, lido, aluno.leadId, marca);
  const reservas = reativada ?? aberta.filter(semAvulsoDe(aluno.leadId));
  if (!reativada) {
    const reposicao = origem === 'reposicao';
    reservas.push({
      leadId: aluno.leadId, nome: aluno.nome ?? null, contractId: contractId ?? null,
      origem: reposicao ? 'reposicao' : 'checkin', status: 'marcada', marcadaEm: iso(agora), porUid,
      ...(reposicao ? { creditoUsado: creditoUsado ?? null } : {}), ...marca,
    });
  }
  return { reservas, fila: semFila(lido.doc0.fila, aluno.leadId), reativada: Boolean(reativada) };
}

// Cancelar e, com vaga e fila aberta, subir o primeiro de `promover` que ainda
// está na fila: { reservas, fila, subiu: { leadId, nome, origem } | null }.
// `promover` ([{ leadId, contractId, origem, creditoUsado }]) vem do quemSobe,
// conferido antes. `marcaDeQuemSobe` são campos a mais na reserva de quem sobe.
export function cancelarNoLido(lido, { leadId, noPrazo, agora, porUid, promover = [], fora = {}, prazos, marca = {}, marcaDeQuemSobe = {} }) {
  const instante = instanteDe(agora);
  const i = lido.reservas.findIndex((r) => valendo(r, leadId));
  if (i < 0) throw erroDaAgenda('NAO_MARCADO');
  let reservas = [...lido.reservas];
  // O avulso de quem virou fixo no mesmo dia é a reserva do fixo: cancelado como
  // fixa, a conciliação não põe a fixa marcada de volta.
  const fixoHoje = lista(lido.fixosDoc?.alunos).some((a) => a?.leadId === leadId && ehFixoNoDia(a, lido.doc0.dia));
  reservas[i] = {
    ...reservas[i], ...(fixoHoje ? { origem: 'fixo' } : {}), status: 'cancelada', canceladaNoPrazo: noPrazo === true,
    canceladaEm: iso(agora), canceladaPorUid: porUid, ...marca,
  };
  // Vagas baixadas na grade: a regra recusaria com permission-denied.
  if (ocupadasDe(reservas) > lido.doc0.vagas) throw erroDaAgenda('ACIMA_DAS_VAGAS');

  // A promoção acontece na mesma gravação, antes de a fila fechar (decisão 7).
  let fila = lista(lido.doc0.fila);
  let subiu = null;
  const aberta = filaAberta({ aula: lido.doc0, prazos, agora: instante });
  const entrada = aberta ? fila.find((e) => e?.leadId && e.leadId !== leadId && lista(promover).some((p) => p?.leadId === e.leadId)
    && !reservas.some((r) => valendo(r, e.leadId))) : null;
  const comVaga = entrada ? abrirVaga(reservas, lido.doc0.vagas, fora, agora, porUid) : null;
  if (comVaga) {
    const p = lista(promover).find((x) => x?.leadId === entrada.leadId);
    const reativada = comFixaReativada(comVaga, lido, entrada.leadId, { daFila: true });
    const reposicao = !reativada && p.origem === 'reposicao';
    const origem = reativada ? 'fixo' : reposicao ? 'reposicao' : 'checkin';
    reservas = reativada ?? [...comVaga.filter(semAvulsoDe(entrada.leadId)), {
      leadId: entrada.leadId, nome: entrada.nome ?? null, contractId: p.contractId ?? null,
      origem, status: 'marcada', marcadaEm: iso(agora), porUid,
      daFila: true, ...(reposicao ? { creditoUsado: p.creditoUsado ?? null } : {}), ...marcaDeQuemSobe,
    }];
    fila = semFila(fila, entrada.leadId);
    subiu = { leadId: entrada.leadId, nome: entrada.nome ?? null, origem };
  }
  return { reservas, fila, subiu };
}

// Entrar na fila não gasta crédito: quem chama confere a situação antes
// (situacaoParaFila). Devolve a fila nova.
export function entrarNaFilaDoLido(lido, { aluno, agora, porUid, fora = {}, prazos, marca = {} }) {
  const instante = instanteDe(agora);
  if (lido.reservas.some((r) => valendo(r, aluno.leadId))) throw erroDaAgenda('JA_MARCADO');
  const fila = lista(lido.doc0.fila);
  if (fila.some((e) => e?.leadId === aluno.leadId)) throw erroDaAgenda('JA_NA_FILA');
  // Fecha antes do início (filaFechaMin), então cobre também a aula que já começou.
  if (!filaAberta({ aula: lido.doc0, prazos, agora: instante })) throw erroDaAgenda('FILA_FECHADA');
  if (abrirVaga(lido.reservas, lido.doc0.vagas, fora, agora, porUid)) throw erroDaAgenda('TEM_VAGA');
  if (fila.length >= LIMITE_FILA) throw erroDaAgenda('FILA_CHEIA');
  return [...fila, { leadId: aluno.leadId, nome: aluno.nome ?? null, entrouEm: iso(agora), porUid, ...marca }];
}

export function sairDaFilaDoLido(lido, leadId) {
  const fila = lista(lido.doc0.fila);
  if (!fila.some((e) => e?.leadId === leadId)) throw erroDaAgenda('NAO_NA_FILA');
  return semFila(fila, leadId);
}

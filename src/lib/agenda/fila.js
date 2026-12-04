// src/lib/agenda/fila.js
// A fila de espera da aula lotada (spec 2026-12-03-agendas, seção 8; plano do
// PR 3, decisões 7, 17 e 18). Entrar pede o mesmo que marcar, menos a vaga, e
// sem exceção. Puro: o saldo de quem sobe é lido por quem chama (`lerSaldo`).
import { horaDeBrasilia } from '../../../api/_horarioDeBrasilia.js';
import { getSafeDateOrNull } from '../dates.js';
import { prazoDe, situacaoParaMarcar } from './aluno.js';
import { instanteDaAula } from './semana.js';

const lista = (v) => (Array.isArray(v) ? v : []);
const MIN_MS = 60000;

// O instante em que a fila fecha para entrar e para subir, ou null.
export function filaFechaEm({ aula, prazos } = {}) {
  const inicio = instanteDaAula(aula?.dia, aula?.inicio);
  if (!inicio) return null;
  return new Date(inicio.getTime() - prazoDe(prazos ?? aula?.prazos, 'filaFechaMin') * MIN_MS);
}

export function filaAberta({ aula, prazos, agora } = {}) {
  const fecha = filaFechaEm({ aula, prazos });
  const t = getSafeDateOrNull(agora)?.getTime() ?? Date.now();
  return Boolean(fecha) && t < fecha.getTime();
}

// O marcar com a aula vista como se tivesse vaga. Abaixo do limite, a origem é
// 'checkin'; no limite com crédito, 'reposicao'. Nunca oferece exceção.
export function cabeNaAula({ aula, aluno, contratos, planos, aulas, modalities, saldo } = {}) {
  const s = situacaoParaMarcar({ aula: { ...aula, ocupadas: 0 }, aluno, contratos, planos, aulas, modalities, saldo });
  return s.pode ? { origem: 'checkin', ...s, podeExcecao: false } : { ...s, podeExcecao: false };
}

const naFila = (aula, leadId) => lista(aula?.fila).some((e) => e?.leadId === leadId);

export function situacaoParaFila({ aula, aluno, contratos, planos, aulas, modalities, agora, saldo } = {}) {
  const leadId = aluno?.leadId;
  const nao = (motivo, texto) => ({ pode: false, motivo, texto, podeExcecao: false });
  if (naFila(aula, leadId)) return nao('na-fila', 'Já está na fila');
  if (situacaoParaMarcar({ aula, aluno, contratos, planos, aulas, modalities, saldo }).pode) {
    return nao('tem-vaga', 'A aula tem vaga. Marque direto.');
  }
  const cabe = cabeNaAula({ aula, aluno, contratos, planos, aulas, modalities, saldo });
  if (!cabe.pode) return cabe;
  if (!filaAberta({ aula, agora })) return nao('fila-fechada', `A fila desta aula fechou às ${horaDeBrasilia(filaFechaEm({ aula }))}.`);
  const comoReposicao = cabe.origem === 'reposicao';
  return {
    pode: true, motivo: null, contrato: cabe.contrato, uso: cabe.uso, limite: cabe.limite, comoReposicao,
    texto: comoReposicao ? 'Entra na fila como reposição. O crédito só é gasto se a vaga abrir.' : cabe.texto,
  };
}

// Cada entrada da fila, na ordem gravada, com `cabe`: true abaixo do limite,
// null no limite (a conferir com o saldo quando a vaga abrir) e false quando
// o contrato não deixa. Sem leitura de saldo.
export function filaComSituacao({ aula, contratos, planos, aulas, modalities } = {}) {
  return lista(aula?.fila).map((entrada) => {
    const c = cabeNaAula({ aula, aluno: { leadId: entrada?.leadId }, contratos, planos, aulas, modalities });
    const contractId = c.contrato?.id ?? null;
    if (c.pode) return { ...entrada, cabe: true, texto: c.texto, contractId };
    if (c.motivo === 'limite') {
      return { ...entrada, cabe: null, texto: `Está em ${c.uso} de ${c.limite}. Entra como reposição se tiver crédito quando a vaga abrir.`, contractId };
    }
    return { ...entrada, cabe: false, texto: `${c.texto}, é pulado se a vaga abrir`, contractId };
  });
}

export const FILA_FALHOU = 'Não deu para conferir a fila. A vaga ficou aberta.';

// Quem da fila cabe, sem quem está cancelando (`sai`), na ordem da fila:
// { promover: [{ leadId, contractId, origem, creditoUsado }], falhou }. Quem está
// no limite custa um `await lerSaldo(leadId)`, só até o primeiro que cabe; depois
// dele entram só os que cabem abaixo do limite, sem leitura, para a transação
// achar o próximo se o primeiro sair da fila no meio. A leitura que falha para a
// conta sem promover ninguém (`falhou: true`): pular por erro de rede passaria
// alguém na frente.
export async function quemSobe({ aula, contratos, planos, aulas, modalities, sai, lerSaldo } = {}) {
  const promover = [];
  for (const entrada of lista(aula?.fila)) {
    const leadId = entrada?.leadId;
    if (!leadId || leadId === sai) continue;
    const args = { aula, aluno: { leadId }, contratos, planos, aulas, modalities };
    let c = cabeNaAula(args);
    if (!c.pode && c.motivo === 'limite' && promover.length === 0) {
      let saldo;
      try { saldo = (await lerSaldo?.(leadId)) ?? null; } catch { return { promover: [], falhou: true }; }
      c = cabeNaAula({ ...args, saldo });
    }
    if (c.pode) promover.push({ leadId, contractId: c.contrato?.id ?? null, origem: c.origem, creditoUsado: c.creditoUsado ?? null });
  }
  return { promover, falhou: false };
}

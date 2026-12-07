// src/lib/exclusaoDoLead.js
// O que impede excluir um lead ou cliente (decisão do Johnny, 07/12/2026): a
// exclusão é permanente, então só acontece sem nada em aberto. Em aberto é:
// parcela que ainda não foi paga nem cancelada, contrato que ainda vale
// (ativo, a vencer, trancado ou agendado), freepass correndo, aula marcada de
// hoje em diante, lugar na fila de uma aula futura e horário fixo.
// Conta pura: quem chama lê os dados e passa aqui.
import { CONTRACT_STATUS, deriveContractStatus } from './contracts.js';
import { fixosVigentes } from './agenda/semana.js';

const lista = (v) => (Array.isArray(v) ? v : []);
const VALE = new Set([CONTRACT_STATUS.ATIVO, CONTRACT_STATUS.A_VENCER, CONTRACT_STATUS.TRANCADO, CONTRACT_STATUS.AGENDADO]);
const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;

// `agenda` e `financeiro` false pulam aulas, fixos e parcelas (academia sem o
// Stronix 2.0). Devolve a lista do que está em aberto, vazia quando pode excluir.
export function pendenciasDaExclusao({ leadId, titulos, contratos, freepassesCorrendo, aulas, fixos, agenda = false, financeiro = false, hoje, agora = new Date() }) {
  const pendencias = [];
  const abertas = financeiro ? lista(titulos).filter((t) => t?.status === 'aberto').length : 0;
  if (abertas) pendencias.push(`${plural(abertas, 'parcela em aberto', 'parcelas em aberto')}`);

  const valendo = lista(contratos).filter((c) => VALE.has(deriveContractStatus(c, agora))).length;
  if (valendo) pendencias.push(`${plural(valendo, 'contrato que ainda vale', 'contratos que ainda valem')}`);

  const fp = lista(freepassesCorrendo).length;
  if (fp) pendencias.push(fp === 1 ? 'Freepass em andamento' : `${fp} freepasses em andamento`);

  if (agenda) {
    const futuras = lista(aulas).filter((a) => a?.status === 'aberta' && typeof a.dia === 'string' && a.dia >= hoje);
    const marcadas = futuras.filter((a) => lista(a.reservas).some((r) => r?.leadId === leadId && r.status === 'marcada')).length;
    if (marcadas) pendencias.push(`${plural(marcadas, 'aula marcada', 'aulas marcadas')}`);
    const naFila = futuras.filter((a) => lista(a.fila).some((e) => e?.leadId === leadId)).length;
    if (naFila) pendencias.push(naFila === 1 ? 'Na fila de 1 aula' : `Na fila de ${naFila} aulas`);
    const fixo = lista(fixos).filter((f) => fixosVigentes(f).some((x) => x.leadId === leadId)).length;
    if (fixo) pendencias.push(`${plural(fixo, 'horário fixo', 'horários fixos')}`);
  }
  return pendencias;
}

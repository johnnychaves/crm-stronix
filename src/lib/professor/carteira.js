// A carteira do professor: os clientes cujo professor na data (professorAt) é
// ele, com contrato de plano de uma modalidade que ele dá (planModalityIds do
// plano contra modalidadeIds do professor) ou sem plano. Os contratos chegam normalizados
// pelo normalizeContracts (operacional/base.js), como no Operacional: é ele
// que dá o fim previsto, as pausas e o estado num instante.
import { contractStateAt } from '../operacional/base.js';
import { modalidadesDoContrato, planModalityIds } from '../planos.js';
import { professorAt } from '../professorHistory.js';

// A modalidade do plano para o professor responsável (regra do Johnny,
// 25/11/2026): o Flow e o Move levam a musculação junto, mas são de pilates e
// de funcional. Plano com a musculação e mais uma modalidade fica, aqui, só
// com a outra, e um professor de musculação não conta esse aluno. Plano com
// três modalidades (o Experience) continua com as três. Quem lê o catálogo
// passa os planos por aqui antes das contas (useProfessoresDados e o servidor
// da pesquisa).
const MUSCULACAO_RE = /muscula/i;

// A regra das duas modalidades: com exatamente duas, uma sendo musculação,
// fica só a outra. Qualquer outra combinação não muda.
export function modalidadesParaProfessor(ids, musculacaoIds) {
  const musc = musculacaoIds instanceof Set ? musculacaoIds : new Set(musculacaoIds || []);
  const outras = ids.filter((id) => !musc.has(id));
  return ids.length === 2 && outras.length === 1 ? outras : ids;
}

// Ids das modalidades de musculação do catálogo (a regex mora só aqui).
export function musculacaoIdsDe(modalidades) {
  return (modalidades || []).filter((m) => MUSCULACAO_RE.test(String(m?.name || ''))).map((m) => m.id);
}

// Cada plano devolvido leva `musculacaoIds`, para o contratosDaModalidade e o
// desligamento aplicarem a mesma regra às modalidades do contrato (o adicional)
// sem que cada chamador repasse a lista, e a marca sobrevive a filter, slice e
// spread do array. Sem musculação no catálogo, volta o mesmo array, sem marca.
export function planosDoProfessor(planos, modalidades) {
  const musc = musculacaoIdsDe(modalidades);
  if (!musc.length) return planos || [];
  return (planos || []).map((p) => {
    const ids = planModalityIds(p);
    return { ...p, modalityIds: modalidadesParaProfessor(ids, musc), musculacaoIds: musc };
  });
}

// Contratos de plano da modalidade do professor, por leadId. As modalidades são
// as do contrato (plano mais adicionais) passadas pela mesma regra das duas
// modalidades. Contrato sem plano (os importados da planilha) não diz a
// modalidade, e aí vale o professor do cadastro, que quem chama confere pelo
// professorAt: até 22/12/2026 ele ficava fora, e mais da metade dos alunos da
// STRONIX não contava para ninguém. O plano que o contrato tem e o catálogo não
// acha continua fora (é também o catálogo que ainda não chegou). O
// `musculacaoIds` explícito vence a marca do plano.
export function contratosDaModalidade(contratos, professor, planos, musculacaoIds) {
  const minhas = new Set(professor?.modalidadeIds || []);
  const planosById = new Map((planos || []).map((p) => [p.id, p]));
  const porLead = new Map();
  (contratos || []).forEach((c) => {
    if (!c?.leadId) return;
    if (c.planId) {
      const plano = planosById.get(c.planId);
      if (!plano) return;
      const ids = modalidadesParaProfessor(modalidadesDoContrato(c, plano), musculacaoIds ?? plano.musculacaoIds);
      if (!ids.some((id) => minhas.has(id))) return;
    }
    const lista = porLead.get(c.leadId);
    if (lista) lista.push(c);
    else porLead.set(c.leadId, [c]);
  });
  return porLead;
}

// Estado da pessoa num instante pelos contratos dela: 'vigente', 'trancado'
// ou null. Vigente vence trancado, como no personStatesAt do Operacional.
export function estadoEm(contratos, t) {
  let estado = null;
  for (const c of contratos || []) {
    const s = contractStateAt(c, t);
    if (s === 'vigente') return s;
    if (s) estado = s;
  }
  return estado;
}

// A carteira na data: [{ lead, estado }], com o trancado incluído. Quem só
// quer a carteira ativa filtra o estado 'vigente'.
export function carteiraAt({ leads, contratos, planos, professor, data }) {
  const porLead = contratosDaModalidade(contratos, professor, planos);
  return (leads || []).flatMap((lead) => {
    const estado = estadoEm(porLead.get(lead?.id), data);
    return estado && professorAt(lead, data) === professor?.id ? [{ lead, estado }] : [];
  });
}

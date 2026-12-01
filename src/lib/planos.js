// Helpers puros do catálogo de planos. O plano guarda IDS de modalidade em
// modalityIds (array, rename-proof). Planos antigos têm o campo único legado
// modalityId — a leitura cai nele como fallback, sem migração. Um modalityIds
// já presente (mesmo vazio) tem prioridade: significa que o plano já foi salvo
// no formato novo.

export function planModalityIds(plan) {
  if (Array.isArray(plan?.modalityIds)) return plan.modalityIds;
  return plan?.modalityId ? [plan.modalityId] : [];
}

// Modalidades do contrato: as do plano mais as dos adicionais que ele guarda,
// sem repetir (plano primeiro). Lê o campo direto, porque este arquivo não importa nada.
export function modalidadesDoContrato(contrato, plano) {
  const ids = [...planModalityIds(plano)];
  const ad = Array.isArray(contrato?.adicionais) ? contrato.adicionais : [];
  ad.forEach((a) => {
    const id = a?.modalidadeId;
    if (id && typeof id === 'string' && !ids.includes(id)) ids.push(id);
  });
  return ids;
}

// Nomes das modalidades de um plano. Ignora ids órfãos (modalidade excluída).
export function planModalityNames(plan, modalities) {
  const byId = new Map((modalities || []).map((m) => [m.id, m.name]));
  return planModalityIds(plan).map((id) => byId.get(id)).filter(Boolean);
}

// Quem vê uma postagem do Feed: os alunos com contrato valendo (ativo, a
// vencer ou trancado, que continua aluno) e, quando a postagem escolheu
// modalidades, só quem tem uma delas no contrato (plano ou adicional). A
// mesma conta serve à Gestão (quantos alunos veem) e à ponte do app (se este
// aluno vê). Lida também pela api/: só importa arquivos puros.
import { CONTRACT_STATUS, deriveContractStatus } from '../contracts.js';
import { modalidadesDoContrato } from '../planos.js';

const VALE = new Set([CONTRACT_STATUS.ATIVO, CONTRACT_STATUS.A_VENCER, CONTRACT_STATUS.TRANCADO]);

// leadId -> Set das modalidades dos contratos que valem agora. O contrato do
// cliente de teste fica de fora da conta da Gestão, como nos painéis.
export function alunosComContrato({ contratos = [], planos = [], agora = new Date(), comTeste = false } = {}) {
  const planoPorId = new Map((planos || []).map((p) => [p.id, p]));
  const porLead = new Map();
  for (const c of contratos || []) {
    if (!c?.leadId || (c.teste === true && !comTeste)) continue;
    if (!VALE.has(deriveContractStatus(c, agora))) continue;
    if (!porLead.has(c.leadId)) porLead.set(c.leadId, new Set());
    const set = porLead.get(c.leadId);
    for (const m of modalidadesDoContrato(c, planoPorId.get(c.planId))) set.add(m);
  }
  return porLead;
}

// O aluno (o Set das modalidades dele, ou null sem contrato valendo) vê a postagem?
export function alunoVe(postagem, modalidadesDoAluno) {
  if (!modalidadesDoAluno) return false;
  const pedidas = Array.isArray(postagem?.modalidades) ? postagem.modalidades : [];
  if (!pedidas.length) return true;
  return pedidas.some((m) => modalidadesDoAluno.has(m));
}

// Quantos alunos veem uma postagem com estas modalidades (vazio é todos).
export function contarPublico(alunos, modalidades = []) {
  let n = 0;
  for (const set of alunos.values()) if (alunoVe({ modalidades }, set)) n += 1;
  return n;
}

// O que a STRONIX TV recebe do Stronilead (ação tv-reconhecimento, em
// api/_tv.js): os acessos da catraca e os aniversariantes, no formato que as
// telas de reconhecimento já usam (src/lib/reconhecimento.ts da TV). Puro: a
// rota lê o Firestore e passa os documentos para cá. Nunca sai CPF, telefone,
// e-mail nem id. Spec: stronix-tv/docs/superpowers/specs/2026-12-03-reconhecimento-pelo-stronilead-design.md.
import { CONTRACT_STATUS, deriveLeadContractStatus } from '../src/lib/contracts.js';
import { getSafeDateOrNull } from '../src/lib/dates.js';
import { ehTeste } from '../src/lib/clienteTeste.js';

export const MESES_ATRAS = 4;

// Os meses (AAAA-MM) do 1º dia de 4 meses atrás até o mês de hoje, do mais velho ao atual.
export function mesesDaJanela(hoje) {
  const [ano, mes] = hoje.split('-').map(Number);
  return Array.from({ length: MESES_ATRAS + 1 }, (_, k) => {
    const n = ano * 12 + (mes - 1) - (MESES_ATRAS - k);
    return `${Math.floor(n / 12)}-${String((n % 12) + 1).padStart(2, '0')}`;
  });
}

// A renovação que ainda não começou: o aluno usa hoje o contrato do bloco "em uso".
export function idDoContratoEmUso(lead, agora) {
  const inicio = getSafeDateOrNull(lead?.currentContractStartsAt);
  return lead?.inUseContractId && inicio && inicio.getTime() > agora.getTime() ? lead.inUseContractId : null;
}

// leadId → { nome, contrato }. `planosEmUso` é contratoId → planName dos contratos em uso lidos à parte.
export function alunosDosLeads(leads, planosEmUso, agora) {
  const alunos = new Map();
  for (const lead of leads) {
    const nome = typeof lead.name === 'string' ? lead.name.trim() : '';
    if (!nome) continue;
    const emUso = idDoContratoEmUso(lead, agora);
    const contrato = (emUso && planosEmUso.get(emUso)) || lead.currentPlanName || null;
    alunos.set(lead.id, { nome, contrato });
  }
  return alunos;
}

// Uma linha por aluno e dia que tem hora (a primeira passagem do dia). Dia só pela agenda, sem hora, fica de fora.
export function montarAcessos(docs, alunos) {
  const linhas = [];
  for (const doc of docs) {
    const aluno = alunos.get(doc.leadId);
    if (!aluno) continue;
    for (const [dia, info] of Object.entries(doc.dias || {})) {
      if (typeof info?.hora !== 'string' || !info.hora) continue;
      linhas.push({ cliente: aluno.nome, contrato: aluno.contrato, quando: `${dia} ${info.hora}` });
    }
  }
  return linhas.sort((a, b) => (a.quando < b.quando ? -1 : a.quando > b.quando ? 1 : 0));
}

const ATIVOS = new Set([CONTRACT_STATUS.ATIVO, CONTRACT_STATUS.A_VENCER, CONTRACT_STATUS.TRANCADO]);
const MES_DIA = /^(\d{2})-(\d{2})$/;

// Quem tem aniversário no cadastro e contrato valendo hoje, com o dia em DD/MM, em ordem de dia.
export function montarAniversariantes(leads, agora) {
  return leads
    .filter((l) => !ehTeste(l) && typeof l.name === 'string' && l.name.trim() && MES_DIA.test(l.birthMonthDay ?? '')
      && ATIVOS.has(deriveLeadContractStatus(l, agora)))
    .map((l) => ({ chave: l.birthMonthDay, nome: l.name.trim(), dia: l.birthMonthDay.replace(MES_DIA, '$2/$1') }))
    .sort((a, b) => a.chave.localeCompare(b.chave) || a.nome.localeCompare(b.nome, 'pt-BR'))
    .map(({ nome, dia }) => ({ nome, dia }));
}

const iso = (v) => getSafeDateOrNull(v)?.toISOString() ?? null;

// O sinal do programa da catraca, para a TV saber se os dados estão parados.
export const sinalDaCatraca = (catraca) => ({ ultimoSinal: iso(catraca?.lastSeenAt), ultimaPassagem: iso(catraca?.lastPassAt) });

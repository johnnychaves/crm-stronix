// As regras puras da ponte com o STRONIX Coach: quem é o aluno, em que situação
// está e o que vai na resposta do coach-alunos. Sem leitura de banco, para o
// teste rodar direto. A lista de campos é FECHADA de propósito, como o cartão
// do Stronizap: nada de endereço, valor de contrato, parcela, anotação, risco
// ou presença. A foto vai só como o link de download do Storage do Firebase.
// Spec: coach-app docs/superpowers/specs/2026-12-03-ponte-stronilead-design.md.
import { CONTRACT_STATUS, deriveLeadContractStatus } from '../src/lib/contracts.js';
import { getSafeDateOrNull } from '../src/lib/dates.js';
import { contactOf } from '../src/lib/guardian.js';
import { isValidCpf } from '../src/lib/brazilLookups.js';
import { modalidadesDoContrato } from '../src/lib/planos.js';
import { diaDeBrasilia, isoDoDia } from './_horarioDeBrasilia.js';

export const COACH_PAGINA = 500;
export const SITUACOES = Object.freeze(['ativo', 'pausa', 'inativo']);

const digitos = (v) => String(v ?? '').replace(/\D/g, '');
const texto = (v) => (typeof v === 'string' && v.trim() ? v.trim() : null);

export const cpfDe = (lead) => {
  const c = digitos(lead?.cpfDigits || lead?.cpf);
  return c.length === 11 && isValidCpf(c) ? c : null;
};

export const emailDe = (lead) => {
  const e = String(lead?.email ?? '').trim().toLowerCase();
  return e && e.includes('@') ? e : null;
};

export const telefoneDe = (lead, agora) => {
  const t = digitos(contactOf(lead, agora).phone);
  return t.length >= 10 ? t : null;
};

// A foto do aluno (posta à mão ou vinda da Next Fit), só o link de download do
// Storage do Firebase. Qualquer outro endereço fica de fora.
export const fotoDe = (lead) => {
  const u = typeof lead?.photoUrl === 'string' ? lead.photoUrl.trim() : '';
  return u.startsWith('https://firebasestorage.googleapis.com/') && u.length <= 2000 ? u : null;
};

// O nascimento é lido em UTC, como no link de indicação: o app e a importação
// gravam à meia-noite do fuso de quem gravou, e o dia em UTC é o certo.
export const nascimentoDe = (lead) => {
  const v = lead?.birthDate;
  if (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)) return v;
  const d = getSafeDateOrNull(v);
  return d ? d.toISOString().slice(0, 10) : null;
};

// O contrato que vale agora: o bloco "em uso" enquanto o último contrato
// (a renovação) ainda não começou, senão o último.
export function contratoEmUsoDe(lead, agora) {
  const inicio = getSafeDateOrNull(lead?.currentContractStartsAt);
  const emUso = lead?.inUseContractId && inicio && inicio.getTime() > agora.getTime();
  return emUso
    ? { id: lead.inUseContractId, fim: getSafeDateOrNull(lead.inUseContractEndsAt) }
    : { id: lead?.currentContractId || null, fim: getSafeDateOrNull(lead?.currentContractEndsAt) };
}

const diaIso = (d) => (d ? isoDoDia(diaDeBrasilia(d)) : null);

// ativo: ativo, a vencer ou agendado; pausa: trancado; inativo: o resto. O
// vencido só vira inativo no dia seguinte ao fim, no calendário de Brasília,
// porque o fim gravado à meia-noite deixa o contrato vencido no último dia.
export function situacaoDe(lead, agora) {
  const s = deriveLeadContractStatus(lead, agora);
  if (s === CONTRACT_STATUS.ATIVO || s === CONTRACT_STATUS.A_VENCER || s === CONTRACT_STATUS.AGENDADO) return 'ativo';
  if (s === CONTRACT_STATUS.TRANCADO) return 'pausa';
  if (s === CONTRACT_STATUS.VENCIDO) {
    const { fim } = contratoEmUsoDe(lead, agora);
    if (fim && diaDeBrasilia(agora) <= diaDeBrasilia(fim)) return 'ativo';
  }
  return 'inativo';
}

// contratos, planos, modalidades e professores são mapas por id, lidos por
// quem chama. emailDoProfessor: mapa professorId → e-mail do login.
export function alunoDe(lead, { agora, contratos, planos, modalidades, professores, emailDoProfessor }) {
  const emUso = contratoEmUsoDe(lead, agora);
  const contrato = emUso.id ? contratos.get(emUso.id) || null : null;
  const plano = contrato?.planId ? planos.get(contrato.planId) || null : null;
  const nomePlano = texto(plano?.name) || texto(contrato?.planName) || texto(lead?.currentPlanName);
  const mods = contrato
    ? modalidadesDoContrato(contrato, plano).map((id) => texto(modalidades.get(id)?.name)).filter(Boolean)
    : [];
  const prof = lead?.professorId ? professores.get(lead.professorId) : null;
  return {
    id: lead.id,
    nome: texto(lead.name) || '',
    cpf: cpfDe(lead),
    email: emailDe(lead),
    telefone: telefoneDe(lead, agora),
    nascimento: nascimentoDe(lead),
    sexo: texto(lead.sexo),
    foto: fotoDe(lead),
    situacao: situacaoDe(lead, agora),
    contrato: nomePlano || emUso.fim
      ? { plano: nomePlano, modalidades: mods, fim: diaIso(emUso.fim) }
      : null,
    professor: prof
      ? { id: lead.professorId, nome: texto(prof.nome) || '', email: emailDoProfessor.get(lead.professorId) || null }
      : null,
  };
}

// O cursor é o id do último lead da página. Só aceita um id de documento
// simples, para o startAfter não virar caminho.
export const cursorValido = (c) => c == null || (typeof c === 'string' && c.length > 0 && c.length <= 200 && !c.includes('/'));

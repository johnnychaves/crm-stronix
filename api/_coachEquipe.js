// Quem da equipe do STRONIX 2.0 entra no STRONIX Coach, e com que papel. Puro:
// recebe objetos simples e não toca o banco (a leitura mora no _coachDados.js).
// Decisão do Johnny (07/12/2026): quem é do STRONIX 2.0 entra no Coach com o
// mesmo login e senha, e o papel vem daqui. O Coach confere a senha no Firebase
// e pergunta a este lado quem é a pessoa (coach-equipe-entrar); de hora em hora
// lê a equipe inteira (coach-equipe) para tirar quem saiu ou mudou de papel.
import { ROLES, roleOf } from '../src/lib/acesso.js';

export const PAPEIS_COACH = Object.freeze({ DONO: 'dono', COORDENACAO: 'coordenacao', PROFESSOR: 'professor' });

export const EQUIPE_MENSAGENS = Object.freeze({
  login: 'E-mail ou senha incorretos.',
  semAcesso: 'O seu acesso no STRONIX 2.0 não inclui o STRONIX Coach. Fale com o gestor.',
  bloqueada: 'O acesso desta academia está pausado. Fale com o gestor.',
});

// O papel no Coach. O Gestor é sempre o Dono. Os outros, o papel no STRONIX
// Coach do perfil deles (perfis livres, PR 2: `acesso.coach`, Sem acesso,
// Professor ou Coordenação). A cópia gravada antes do campo vale pelo papel:
// Professor é Professor e Consultor fica sem acesso.
export function papelNoCoach(membro) {
  if (!membro) return null;
  const papel = roleOf(membro);
  if (papel === ROLES.GESTOR) return PAPEIS_COACH.DONO;
  const doPerfil = membro.acesso?.coach;
  if (doPerfil === 'coordenacao') return PAPEIS_COACH.COORDENACAO;
  if (doPerfil === 'professor') return PAPEIS_COACH.PROFESSOR;
  if (doPerfil === 'off') return null;
  if (papel === ROLES.PROFESSOR) return PAPEIS_COACH.PROFESSOR;
  return null;
}

const texto = (v) => (typeof v === 'string' ? v.trim() : '');

// O que vai ao Coach sobre uma pessoa, ou null quando ela não entra. Lista
// fechada: nada de telefone, CPF nem permissão.
export function pessoaDoCoach(membro, uid, emailDaConta) {
  const papel = papelNoCoach(membro);
  const email = texto(emailDaConta || membro?.email).toLowerCase();
  if (!papel || !uid || !email) return null;
  return {
    uid,
    email,
    nome: texto(membro.name) || email,
    papel,
    // O professor do cadastro vai para quem dá aula, também na coordenação: é
    // ele que abre a carteira dos alunos no Coach.
    professorId: papel !== PAPEIS_COACH.DONO && texto(membro.professorId) ? texto(membro.professorId) : null,
  };
}

// A conta do token pode entrar? Devolve o motivo da recusa ou null. O token já
// veio verificado (assinatura, validade e revogação) pelo _coachDados.js.
export function recusaDoToken(conta, tenantId) {
  if (!conta) return 'login';
  if (conta.superAdmin || conta.impersonatedTenant) return 'login';
  if (conta.tenantId !== tenantId) return 'login';
  if (!conta.email) return 'login';
  return null;
}

// A academia deixa a equipe entrar? Suspensa ou arquivada não, como no login do
// app (a mesma conta do isTenantActive, em _passwordReset.js).
export function academiaAtiva(tenant) {
  return !tenant || !(tenant.status === 'suspended' || tenant.archived === true);
}

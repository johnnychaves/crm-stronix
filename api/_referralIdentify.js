import crypto from 'node:crypto';
import { CONTRACT_STATUS, deriveLeadContractStatus } from '../src/lib/contracts.js';
import { getSafeDateOrNull } from '../src/lib/dates.js';
import { isValidCpf } from '../src/lib/brazilLookups.js';
import { onlyDigits } from './_referral.js';

// Quem o link universal de indicação reconhece (spec 2026-11-11-link-universal-
// de-indicacao-design.md). As regras são puras e testadas; a rota só lê o banco
// e chama estas funções.

// Contrato ativo ou a vencer. Trancado fica de fora porque o acesso está
// pausado. É a conta do cartão do Stronizap (deriveLeadContractStatus), e como
// só estes dois estados entram, o limite de "a vencer" da academia não muda o
// resultado.
export const LINK_ELIGIBLE_STATUSES = new Set([CONTRACT_STATUS.ATIVO, CONTRACT_STATUS.A_VENCER]);

// O dia de calendário do nascimento gravado, em AAAA-MM-DD, lido em UTC. O app e
// o motor da Next Fit gravam à meia-noite do fuso de quem gravou (03:00 UTC em
// Brasília, 02:00 UTC no horário de verão antigo). O dia em UTC é o certo para
// quem grava a oeste de Greenwich (todo o Brasil, horário de verão antigo
// incluído) e para a meia-noite UTC; ler o dia em Brasília erraria justamente
// esta última, que cairia na véspera. Um fuso a leste de Greenwich gravaria a
// meia-noite local na véspera em UTC, e este dia sairia um a menos.
export function birthIsoOf(value) {
  const d = getSafeDateOrNull(value);
  return d && !Number.isNaN(d.getTime()) ? d.toISOString().slice(0, 10) : null;
}

const ISO_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

function validIso(value, nowMs) {
  const m = ISO_RE.exec(typeof value === 'string' ? value : '');
  if (!m) return null;
  const [ano, mes, dia] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const t = new Date(Date.UTC(ano, mes - 1, dia));
  if (t.getUTCFullYear() !== ano || t.getUTCMonth() !== mes - 1 || t.getUTCDate() !== dia) return null;
  if (ano < 1900 || t.getTime() > nowMs) return null;
  return m[0];
}

// { cpfDigits, birthIso } ou { error: { field, message } }. Erro de formato não
// diz nada sobre a base. A recusa de CPF com dígito verificador errado vale só
// para o que o aluno digita: o Cadastro da ficha deixa gravar CPF inválido, e o
// que foi gravado errado se acha pelo script de cobertura, não por aqui.
export function parseIdentifyInput(body, nowMs = Date.now()) {
  const cpfDigits = onlyDigits((typeof body?.cpf === 'string' ? body.cpf : '').slice(0, 20));
  if (!isValidCpf(cpfDigits)) return { error: { field: 'cpf', message: 'CPF inválido.' } };
  const birthIso = validIso(body?.birthDate, nowMs);
  if (!birthIso) return { error: { field: 'birthDate', message: 'Data de nascimento inválida.' } };
  return { cpfDigits, birthIso };
}

export const isEligibleStudent = (lead, now = new Date()) =>
  lead?.lifecycleBucket === 'cliente' && LINK_ELIGIBLE_STATUSES.has(deriveLeadContractStatus(lead, now));

// Entre os cadastros que casam o CPF, só contam os que passam em todas as regras.
// Sobrou um: é ele. Zero ou mais de um: ninguém, porque indicar no nome errado é
// pior que não indicar. O motivo vai só para o log.
export function matchStudent(leads, { birthIso, now = new Date() }) {
  if (!leads.length) return { ok: false, reason: 'cpf_nao_achado' };
  const mesmoNascimento = leads.filter((l) => birthIsoOf(l.birthDate) === birthIso);
  if (!mesmoNascimento.length) return { ok: false, reason: 'nascimento' };
  const elegiveis = mesmoNascimento.filter((l) => isEligibleStudent(l, now));
  if (!elegiveis.length) return { ok: false, reason: 'inelegivel' };
  if (elegiveis.length > 1) return { ok: false, reason: 'duplicado' };
  return { ok: true, lead: elegiveis[0] };
}

// A chave do limitador por CPF é o HMAC do CPF, nunca o CPF: a coleção de limites
// guarda o id do documento.
export function cpfRateKey(secret, tenant, cpfDigits) {
  if (typeof secret !== 'string' || !secret) throw new Error('link-universal: falta o segredo da chave do CPF');
  const hash = crypto.createHmac('sha256', secret).update(`stronilead:referral-cpf:${tenant}:${cpfDigits}`).digest('hex');
  return `referral-identify:cpf:${hash.slice(0, 32)}`;
}

import { enderecoDoProdutoDe } from './produto.js';
import { enderecoDaAcademia } from './tenantSlug.js';

// O que a página do link universal de indicação sabe fazer (docs/superpowers/
// specs/2026-11-11-link-universal-de-indicacao-design.md): o endereço, as
// máscaras, as mensagens e as duas chamadas ao servidor. Nada aqui guarda CPF
// nem nascimento: quem chama decide quanto tempo eles ficam na memória.

// O endereço oficial é o mesmo para todas as academias (ver zapIntegration.js).
// tenantModules diz o produto e, com ele, o domínio (produto.js).
export const buildUniversalReferralLink = (tenantId, tenantModules) => `${enderecoDoProdutoDe(tenantModules)}/i/${enderecoDaAcademia(tenantId)}`;

export const NOT_FOUND_MESSAGE = 'Não encontramos um cadastro de aluno ativo com esses dados. Confira o CPF e a data de nascimento ou fale com a recepção.';
export const TOO_MANY_MESSAGE = 'Muitas tentativas. Espere alguns minutos e tente de novo.';
export const PASS_EXPIRED_MESSAGE = 'Sua sessão acabou. Confirme seus dados de novo.';
export const NETWORK_MESSAGE = 'Sem conexão. Confira a internet e tente de novo.';
export const FAILED_MESSAGE = 'Não deu para concluir agora. Tente de novo.';
export const UNAVAILABLE_MESSAGE = 'Este link ainda não está ativo. Fale com a recepção.';

export const cpfDigitsOf = (value) => String(value || '').replace(/\D/g, '').slice(0, 11);

// dd/mm/aaaa enquanto a pessoa digita.
export function formatBirth(value) {
  const d = String(value || '').replace(/\D/g, '').slice(0, 8);
  if (d.length > 4) return `${d.slice(0, 2)}/${d.slice(2, 4)}/${d.slice(4)}`;
  if (d.length > 2) return `${d.slice(0, 2)}/${d.slice(2)}`;
  return d;
}

// "23/04/1990" vira "1990-04-23". null para data que não existe, no futuro ou
// antes de 1900. É o formato que o servidor espera.
export function birthToIso(text, nowMs = Date.now()) {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(String(text || ''));
  if (!m) return null;
  const [dia, mes, ano] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const t = new Date(Date.UTC(ano, mes - 1, dia));
  if (t.getUTCFullYear() !== ano || t.getUTCMonth() !== mes - 1 || t.getUTCDate() !== dia) return null;
  if (ano < 1900 || t.getTime() > nowMs) return null;
  return `${m[3]}-${m[2]}-${m[1]}`;
}

// "•••.•••.•••-25": o resumo do passo do CPF mostra só o fim.
export function maskedCpf(value) {
  const d = cpfDigitsOf(value);
  return d.length === 11 ? `•••.•••.•••-${d.slice(9)}` : '';
}

// Sem resposta em 20 s, o pedido é abandonado e cai no mesmo caminho de "sem rede".
// AbortController e setTimeout valem em todo navegador que tem fetch (o
// AbortSignal.timeout não existe nos Safari mais antigos).
const TIMEOUT_MS = 20000;

async function post(body) {
  const controller = typeof AbortController === 'function' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), TIMEOUT_MS) : null;
  try {
    const r = await fetch('/api/tenant-resolve', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: controller?.signal,
    });
    // Corpo vazio ou "null" vira {}: quem lê data.token não pode lançar.
    const data = (await r.json().catch(() => null)) ?? {};
    return { status: r.status, data };
  } catch {
    return { status: 0, data: {} };
  } finally {
    clearTimeout(timer);
  }
}

// { kind: 'ok', token, firstName } | 'erro' | 'limite' | 'rede' | 'indisponivel' | 'falha'.
// O CPF vai só em dígitos e a data em AAAA-MM-DD, no corpo do POST, nunca na URL.
export async function identifyStudent({ slug, cpf, birthIso, website = '' }) {
  const { status, data } = await post({
    action: 'referral-identify', slug, cpf: cpfDigitsOf(cpf), birthDate: birthIso, website,
  });
  if (status === 200 && data.token) return { kind: 'ok', token: data.token, firstName: data.firstName || '' };
  if (status === 0) return { kind: 'rede' };
  if (status === 429) return { kind: 'limite' };
  if (status === 404 && data.error === 'nao_encontrado') return { kind: 'erro' };
  if (status === 404 || status === 403) return { kind: 'indisponivel' };
  return { kind: 'falha' };
}

// { kind: 'ok', firstName } | 'expirou' | 'limite' | 'rede' | 'falha', os dois
// últimos com `message` quando o servidor mandou uma.
// O link universal manda o passe (`token`), e o convite do amigo manda o `ref` do link.
export async function sendReferral({ slug, token, ref, name, whatsapp, modalidade, website = '' }) {
  const { status, data } = await post({
    action: 'referral-signup', slug, token, ref, name, whatsapp, modalidade, website,
  });
  if (status === 200 && data.ok) return { kind: 'ok', firstName: data.firstName || '' };
  if (status === 0) return { kind: 'rede' };
  if (status === 401) return { kind: 'expirou' };
  if (status === 429) return { kind: 'limite', message: data.message || TOO_MANY_MESSAGE };
  return { kind: 'falha', message: data.message || data.error || FAILED_MESSAGE };
}

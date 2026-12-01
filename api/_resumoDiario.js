// Contas do resumo diário que o Stronizap manda no WhatsApp.
// Tudo aqui é puro: o handler em _zapDailySummary.js lê o Firestore e passa os dados.
import { zapMatchKey } from './_zapPhone.js';

const BALDES = ['leads', 'clientesAtivos', 'exClientes', 'perdidos', 'semCadastro'];
const ORDEM = { clientesAtivos: 4, exClientes: 3, leads: 2, perdidos: 1, semCadastro: 0 };

export function baldeDaSituacao(key) {
  if (key === 'lead') return 'leads';
  if (['cliente_ativo', 'a_vencer', 'agendado', 'trancado'].includes(key)) return 'clientesAtivos';
  if (key === 'inativo' || key === 'cancelado') return 'exClientes';
  if (key === 'perdido') return 'perdidos';
  return 'semCadastro';
}

export const contagemVazia = () => ({ total: 0, ...Object.fromEntries(BALDES.map((b) => [b, 0])) });

function somar(c, balde) {
  c.total += 1;
  c[balde] += 1;
}

/** `estadoDe(lead)` devolve a chave de `deriveLeadState`; vem de fora para o teste não depender dela. */
export function contarConversas({ conversas, leads, estadoDe, userIdPorEmail }) {
  const baldePorChave = new Map();
  const guardar = (chave, balde) => {
    if (!chave) return;
    const atual = baldePorChave.get(chave);
    if (atual === undefined || ORDEM[balde] > ORDEM[atual]) baldePorChave.set(chave, balde);
  };
  for (const lead of leads) {
    const balde = baldeDaSituacao(estadoDe(lead));
    guardar(lead.zapMatchKey, balde);
    guardar(lead.guardianZapMatchKey, balde);
  }
  const total = contagemVazia();
  const porUserId = new Map();
  for (const c of conversas) {
    const balde = baldePorChave.get(zapMatchKey(c.telefone)) ?? 'semCadastro';
    somar(total, balde);
    const userId = c.email ? userIdPorEmail.get(String(c.email).toLowerCase()) : undefined;
    if (!userId) continue;
    if (!porUserId.has(userId)) porUserId.set(userId, contagemVazia());
    somar(porUserId.get(userId), balde);
  }
  return { total, porUserId };
}

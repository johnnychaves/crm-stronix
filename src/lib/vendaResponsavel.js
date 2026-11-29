// O responsável pela venda (spec 2026-11-29-responsavel-pela-venda), só com o
// Stronix 2.0. A venda vai para a meta do dono do lead, e o modal avisa quem
// vende quando não é o dono. O gestor pode trocar o responsável, com motivo:
// a venda muda de dono, o lead não (decisão do Johnny). Puro.
import { isSeller } from './acesso.js';

// O dono do lead, como o buildMatriculaWrites sempre gravou no contrato. Lead
// legado sem dono fica com quem vende.
export function donoDoLead(lead, appUser) {
  return {
    id: lead?.consultantId ?? appUser?.id ?? null,
    name: lead?.consultantName ?? appUser?.name ?? null,
    authUid: lead?.consultantAuthUid ?? appUser?.authUid ?? null,
  };
}

// Quem pode ser o responsável: quem vende, ativo e com nome.
export const vendedoresParaResponsavel = (usersList) => (usersList || [])
  .filter((u) => u?.id && u.name && u.active !== false && isSeller(u));

// O aviso a quem vende para o lead de outra pessoa. Sem gênero: o sistema não
// sabe se é "dona" ou "dono".
export function avisoDaVenda({ lead, appUser }) {
  const dono = donoDoLead(lead, appUser);
  if (!dono.id || !dono.name || dono.id === appUser?.id) return '';
  return `Esta venda vai para a meta de ${dono.name}, responsável pelo lead.`;
}

export const avisoDaTroca = (deNome, paraNome) =>
  `Você está trocando o responsável pela venda: ela sai da meta de ${deNome || 'quem é responsável pelo lead'} e vai para ${paraNome}.`;

export const MOTIVO_OBRIGATORIO = 'Escreva o motivo da troca do responsável.';

// O responsável que a venda grava e, quando o gestor escolheu outra pessoa, a
// troca com o motivo. `problema` é o que falta para confirmar.
export function responsavelDaVenda({ lead, appUser, escolhidoId = null, usersList = [], motivo = '' }) {
  const dono = donoDoLead(lead, appUser);
  const escolhido = escolhidoId && escolhidoId !== dono.id ? (usersList || []).find((u) => u.id === escolhidoId) : null;
  if (!escolhido) return { responsavel: dono, troca: null, problema: '' };
  const m = String(motivo || '').trim();
  return {
    responsavel: { id: escolhido.id, name: escolhido.name || null, authUid: escolhido.authUid ?? null },
    troca: { deId: dono.id, deNome: dono.name, motivo: m, porId: appUser?.id ?? null, porNome: appUser?.name ?? null },
    problema: m ? '' : MOTIVO_OBRIGATORIO,
  };
}

// O pedaço da linha do tempo da matrícula ou da renovação. Fica no fim do
// texto: o leitor do evento de contrato (contractEventOf) lê o plano antes.
export function textoDaTroca(responsavel, troca) {
  if (!troca) return '';
  const motivo = String(troca.motivo || '').trim().replace(/[.!?]+$/, '');
  return ` Responsável pela venda: ${responsavel?.name || 'outra pessoa'}, no lugar de ${troca.deNome || 'quem era responsável pelo lead'}. Motivo: ${motivo}.`;
}

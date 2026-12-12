// As ações dos perfis de acesso no /api/admin-users (PR 2). Nunca lançam:
// devolvem os dados, { extra } quando a vaga de consultor pede a confirmação
// do extra pago, ou { erro } com o texto do servidor.
import { auth } from './firebase.js';
import { PERFIL_SALVAR_ACTION, PERFIL_APAGAR_ACTION, PERFIL_ATRIBUIR_ACTION } from './perfis.js';

async function chamar(body) {
  try {
    const res = await fetch('/api/admin-users', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${await auth.currentUser.getIdToken()}` },
      body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({}));
    if (res.status === 409 && data?.requiresExtraConfirmation) return { extra: data.extraUserPrice };
    if (!res.ok) return { erro: data?.error || 'Não deu para salvar. Tente de novo.' };
    return data;
  } catch (e) {
    console.error('perfis', e?.code || e?.name);
    return { erro: 'Não deu para falar com o servidor. Tente de novo.' };
  }
}

export const salvarPerfil = (perfil) => chamar({ action: PERFIL_SALVAR_ACTION, perfil });
export const apagarPerfil = (perfilId) => chamar({ action: PERFIL_APAGAR_ACTION, perfilId });
// `daAula` (true ou false) diz se a pessoa dá aula no perfil que não atende
// leads; sem ele, o servidor mantém o papel de hoje.
export const atribuirPerfil = ({ userDocId, perfilId, professorId, daAula, allowExtra = false }) =>
  chamar({
    action: PERFIL_ATRIBUIR_ACTION, userDocId, perfilId,
    ...(professorId ? { professorId } : {}), ...(typeof daAula === 'boolean' ? { daAula } : {}), allowExtra,
  });

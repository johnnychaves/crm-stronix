// O acesso da pessoa da equipe, pela gaveta "Cadastrar pessoa" e pelo "Dar
// acesso" da ficha: senha temporária pelo /api/admin-users (create) ou convite
// pelo /api/invite-create, com a ficha. Spec
// docs/superpowers/specs/2026-11-26-cadastro-da-equipe-design.md.
import { auth } from '../firebase.js';
import { ROLES } from '../acesso.js';
import { generateTemporaryPassword } from '../passwordPolicy.js';
import { origemDosLinks } from '../produto.js';

const PAPEL = Object.freeze({ consultor: ROLES.CONSULTOR, gestor: ROLES.GESTOR, professor: ROLES.PROFESSOR });

async function enviar(url, body) {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${await auth.currentUser.getIdToken()}` },
    body: JSON.stringify(body),
  });
  return { res, data: await res.json().catch(() => ({})) };
}

// Devolve { ok, ... }, { extra } quando a vaga de consultor pede a confirmação
// do extra pago (o 409 com requiresExtraConfirmation, como no cadastro de
// antes: a tela confirma e chama de novo com allowExtra), ou { erro }.
// Nunca lança: o passo do acesso falha sem desfazer a ficha.
// tenantModules (appUser.tenantModules) dá o endereço do link do convite: o do
// produto da academia (origemDosLinks, em produto.js).
export async function darAcesso({ fichaId, nome, email, funcao, professorId = null, modo, allowExtra = false, perfilId = null, tenantModules }) {
  const role = PAPEL[funcao];
  // O create do servidor faz consultor de qualquer papel que não seja
  // professor: gestor com senha viraria consultor sem aviso.
  if (!role || !['senha', 'convite'].includes(modo) || (modo === 'senha' && role === ROLES.GESTOR)) {
    return { erro: 'Esse acesso não vale para essa função.' };
  }
  const prof = role === ROLES.PROFESSOR ? { professorId } : {};
  // O perfil de acesso (spec 2026-12-01). O servidor confere que ele combina
  // com o papel, então o papel vai junto. O gestor não tem perfil.
  const perfil = perfilId && role !== ROLES.GESTOR ? { perfilId } : {};
  try {
    if (modo === 'senha') {
      const password = generateTemporaryPassword();
      const { res, data } = await enviar('/api/admin-users', {
        action: 'create', name: nome, email, password, allowExtra, fichaId,
        ...(role === ROLES.PROFESSOR || perfil.perfilId ? { role, ...prof } : {}), ...perfil,
      });
      if (res.status === 409 && data?.requiresExtraConfirmation) return { extra: data.extraUserPrice };
      if (!res.ok) return { erro: data.error || 'Não deu para criar o acesso.' };
      // O servidor já ligou o login à ficha (fichaLigada); o app não grava o userId.
      return { ok: true, authUid: data.authUid, senha: password, isExtra: data.isExtra === true, fichaLigada: data.fichaLigada === true };
    }
    const { res, data } = await enviar('/api/invite-create', { email, role, allowExtra, fichaId, ...prof, ...perfil });
    if (res.status === 409 && data?.requiresExtraConfirmation) return { extra: data.extraUserPrice };
    if (!res.ok) return { erro: data.error || 'Não deu para gerar o convite.' };
    return { ok: true, link: `${origemDosLinks(tenantModules, window.location.origin)}/?invite=${encodeURIComponent(data.token)}&t=${encodeURIComponent(data.tenantId)}` };
  } catch (e) {
    console.error('Erro ao dar acesso:', e?.code || e?.name);
    return { erro: 'Não deu para falar com o servidor. Tente de novo.' };
  }
}

// O desligamento pelo /api/admin-users (ação desligar). Devolve { ok,
// alunosPassados } ou { erro, feito }: o feito vem na falha do meio, com o que
// o servidor já fez. Nunca lança.
export async function desligarPessoa({ fichaId, data, tipoDesligamento, motivo = '', substitutos = {} }) {
  try {
    const { res, data: corpo } = await enviar('/api/admin-users', { action: 'desligar', fichaId, data, tipoDesligamento, motivo, substitutos });
    if (!res.ok) return { erro: corpo.error || 'Não deu para desligar. Tente de novo.', feito: corpo.feito ?? null };
    return { ok: true, alunosPassados: corpo.alunosPassados ?? 0 };
  } catch (e) {
    console.error('Erro ao desligar:', e?.code || e?.name);
    return { erro: 'Não deu para falar com o servidor. Confira a ficha e, se a pessoa não estiver em Desligados, desligue de novo.', feito: null };
  }
}

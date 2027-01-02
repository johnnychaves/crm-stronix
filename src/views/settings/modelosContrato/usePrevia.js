// Os dados da prévia de um modelo: a pessoa escolhida, o plano da venda de
// exemplo e o perfil da academia (lido do /api/asaas, que só responde no site
// publicado).
import { useEffect, useMemo, useState } from 'react';
import { auth } from '../../../lib/firebase.js';
import { readTenantProfile } from '../../../lib/gymProfile.js';
import { academiaDoPerfil, contratoDeExemplo, valoresDosCampos } from '../../../lib/contratoModelos/campos.js';

// O perfil da academia, lido uma vez por sessão da tela.
let perfilGuardado = null;
function usePerfilDaAcademia() {
  const [estado, setEstado] = useState(() => (perfilGuardado ? { perfil: perfilGuardado, erro: false } : { perfil: null, erro: false }));
  useEffect(() => {
    if (perfilGuardado) return undefined;
    let vivo = true;
    (async () => {
      try {
        const token = await auth.currentUser?.getIdToken();
        const res = await fetch('/api/asaas', { headers: { Authorization: `Bearer ${token}` } });
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || String(res.status));
        perfilGuardado = { ...readTenantProfile(json), displayName: json.displayName || '' };
        if (vivo) setEstado({ perfil: perfilGuardado, erro: false });
      } catch (e) {
        console.error('prévia do modelo: perfil da academia', e);
        if (vivo) setEstado({ perfil: null, erro: true });
      }
    })();
    return () => { vivo = false; };
  }, []);
  return estado;
}

const SEM_PESSOA = /^(aluno|responsavel)\./;

// Os valores da prévia. Sem pessoa escolhida, os campos do aluno e do
// responsável ficam como etiqueta (undefined), e só o resto é preenchido.
export function valoresDaPrevia({ lead, plano, modalidades, perfil, perfilLendo = false, nomeDaAcademia, hoje = new Date() }) {
  const contrato = contratoDeExemplo(plano, modalidades, hoje);
  const academia = academiaDoPerfil(perfil, perfil?.displayName || nomeDaAcademia);
  const v = valoresDosCampos({ lead, contrato, academia, hoje });
  if (!lead) for (const k of Object.keys(v)) if (SEM_PESSOA.test(k)) v[k] = undefined;
  if (!contrato) for (const k of Object.keys(v)) if (k.startsWith('contrato.')) v[k] = undefined;
  if (perfilLendo) for (const k of Object.keys(v)) if (k.startsWith('academia.')) v[k] = undefined;
  return v;
}

export function usePrevia({ planos, modalities, tenantName }) {
  const [lead, setLead] = useState(null);
  const lista = useMemo(
    () => [...(planos || [])].filter((p) => p?.id && p.name).sort((a, b) => a.name.localeCompare(b.name, 'pt-BR')),
    [planos],
  );
  const [planoId, setPlanoId] = useState('');
  const plano = lista.find((p) => p.id === planoId) || lista[0] || null;
  const { perfil, erro: erroPerfil } = usePerfilDaAcademia();
  const valores = useMemo(
    () => valoresDaPrevia({ lead, plano, modalidades: modalities, perfil, perfilLendo: !perfil && !erroPerfil, nomeDaAcademia: tenantName }),
    [lead, plano, modalities, perfil, erroPerfil, tenantName],
  );
  return { lead, setLead, lista, plano, setPlanoId, valores, erroPerfil, perfilPronto: Boolean(perfil) };
}

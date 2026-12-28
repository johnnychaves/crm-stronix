// O perfil da academia (dados, endereço, responsável, logo e cor), lido e
// gravado pela /api/asaas. Serve ao Perfil da academia do Stronilead, que salva
// tudo num botão, e à página Dados da academia da Gestão, que grava cada campo
// ao sair dele.
import { useCallback, useEffect, useRef, useState } from 'react';
import { auth } from '../lib/firebase.js';
import { useToast } from '../contexts/ToastContext.jsx';
import { EMPTY_PROFILE, buildTenantProfilePayload, readTenantProfile } from '../lib/gymProfile.js';

export function usePerfilDaAcademia() {
  const toast = useToast();
  const [form, setForm] = useState(EMPTY_PROFILE);
  const [displayName, setDisplayName] = useState('');
  const [branding, setBranding] = useState({});   // settings.logoFundoEscuroUrl, logoUrl e accentColor
  const [estado, setEstado] = useState('lendo');  // 'lendo' | 'pronto' | 'erro'
  const [saving, setSaving] = useState(false);
  const atual = useRef(EMPTY_PROFILE);
  const fila = useRef(Promise.resolve());

  const trocar = useCallback((patch) => {
    atual.current = { ...atual.current, ...patch };
    setForm(atual.current);
  }, []);

  useEffect(() => {
    let vivo = true;
    (async () => {
      let leu = false;
      try {
        const token = await auth.currentUser.getIdToken();
        const res = await fetch('/api/asaas', { headers: { Authorization: `Bearer ${token}` } });
        const json = await res.json();
        if (!vivo) return;
        if (res.ok) {
          trocar(readTenantProfile(json));
          setDisplayName(json.displayName || '');
          setBranding(json.settings || {});
          leu = true;
        } else { toast.error(json.error || 'Não foi possível carregar o perfil.'); }
      } catch (e) { console.error('profile load', e); if (vivo) toast.error('Erro ao carregar o perfil.'); }
      finally { if (vivo) setEstado(leu ? 'pronto' : 'erro'); }
    })();
    return () => { vivo = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- carrega uma vez ao montar
  }, []);

  const enviar = async (perfil, aviso) => {
    try {
      const token = await auth.currentUser.getIdToken();
      const { profile, settings, responsiblePhone } = buildTenantProfilePayload(perfil);
      const res = await fetch('/api/asaas', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ action: 'updateProfile', profile, settings, responsiblePhone }),
      });
      const json = await res.json();
      if (!res.ok) { toast.error(json.error || 'Não foi possível salvar o perfil.'); return false; }
      if (aviso) toast.success(aviso);
      return true;
    } catch (e) { console.error('profile save', e); toast.error('Erro ao salvar o perfil.'); return false; }
  };

  const save = async () => {
    setSaving(true);
    try { return await enviar(atual.current, 'Perfil da academia salvo!'); } finally { setSaving(false); }
  };

  // Um campo por vez. O pedido leva o perfil inteiro, então os campos saem um
  // atrás do outro, e o que não gravou volta ao que era.
  const gravar = (patch) => {
    const antes = Object.fromEntries(Object.keys(patch).map((k) => [k, atual.current[k]]));
    trocar(patch);
    fila.current = fila.current.then(async () => {
      const ok = await enviar(atual.current);
      if (!ok) trocar(antes);
      return ok;
    });
    return fila.current;
  };

  return { form, trocar, displayName, branding, estado, saving, save, gravar };
}

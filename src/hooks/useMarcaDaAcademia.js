// O logo e a cor da academia: escolher, descartar, enviar ao Storage e gravar
// pela ação updateBranding. Serve ao cartão Identidade visual do Stronilead e à
// página Logo e cor da Gestão. O que vale mora em lib/gymBranding.js.
import { useEffect, useRef, useState } from 'react';
import { auth, appId, storage } from '../lib/firebase.js';
import { useToast } from '../contexts/ToastContext.jsx';
import { LOGO_FIELDS, LOGO_SLOTS } from '../lib/gymBranding.js';
import { normalizeAccent } from '../lib/accentColor.js';
import { deleteGymLogo, logoFileProblem, processLogoBlob, uploadGymLogo } from '../lib/gymLogo.js';

export function useMarcaDaAcademia(initial = {}) {
  const toast = useToast();
  const [saved, setSaved] = useState({
    dark: initial.logoFundoEscuroUrl || '',
    light: initial.logoUrl || '',
    accent: normalizeAccent(initial.accentColor) || '',
  });
  const [next, setNext] = useState({ dark: null, light: null });       // { blob, preview } ainda não enviado
  const [removed, setRemoved] = useState({ dark: false, light: false });
  const [hex, setHex] = useState(saved.accent);
  const [busy, setBusy] = useState(null);                              // 'dark' | 'light' | 'save'
  const [slotError, setSlotError] = useState({ dark: '', light: '' });
  const [status, setStatus] = useState({ kind: '', text: '' });
  const previews = useRef(next);
  useEffect(() => { previews.current = next; });
  // Solta os links locais da prévia ao sair da tela.
  useEffect(() => () => { for (const n of Object.values(previews.current)) if (n) URL.revokeObjectURL(n.preview); }, []);

  const shown = (slot) => next[slot]?.preview || (removed[slot] ? '' : saved[slot]);
  const accent = normalizeAccent(hex);
  const hexInvalid = hex.trim() !== '' && accent === null;
  const accentChanged = !hexInvalid && (accent || '') !== saved.accent;
  const changed = (slot) => !!next[slot] || removed[slot];
  const dirty = changed('dark') || changed('light') || accentChanged;
  const canSave = dirty && !hexInvalid && !busy;
  const logo = shown('dark') || shown('light');

  const failSlot = (slot, text) => setSlotError((s) => ({ ...s, [slot]: text }));

  async function pick(slot, e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || busy) return;
    const problem = logoFileProblem(file);
    if (problem) { failSlot(slot, problem); return; }
    failSlot(slot, '');
    setBusy(slot);
    try {
      const blob = await processLogoBlob(file);
      const preview = URL.createObjectURL(blob);
      setNext((n) => { if (n[slot]) URL.revokeObjectURL(n[slot].preview); return { ...n, [slot]: { blob, preview } }; });
      setRemoved((r) => ({ ...r, [slot]: false }));
      setStatus({ kind: '', text: '' });
    } catch (err) {
      failSlot(slot, /pesado demais/.test(err?.message) ? err.message : 'Não foi possível ler essa imagem. Tente outro arquivo.');
    } finally { setBusy(null); }
  }

  // Descarta o logo novo que ainda não foi salvo, ou marca o que está salvo para sair.
  function remove(slot) {
    failSlot(slot, '');
    if (next[slot]) {
      URL.revokeObjectURL(next[slot].preview);
      setNext((n) => ({ ...n, [slot]: null }));
    } else if (saved[slot]) {
      setRemoved((r) => ({ ...r, [slot]: true }));
    }
  }

  // O logo escolhido e ainda não salvo daquele lugar.
  const novo = (slot) => !!next[slot];

  async function save() {
    if (!canSave) return;
    setBusy('save');
    setStatus({ kind: '', text: '' });
    const uploaded = [];
    try {
      const body = { action: 'updateBranding' };
      for (const slot of LOGO_SLOTS) {
        if (next[slot]) {
          const { url } = await uploadGymLogo(storage, appId, slot, next[slot].blob);
          uploaded.push(url);
          body[LOGO_FIELDS[slot]] = url;
        } else if (removed[slot]) body[LOGO_FIELDS[slot]] = '';
      }
      if (accentChanged) body.accentColor = accent || '';
      const token = await auth.currentUser.getIdToken();
      const res = await fetch('/api/asaas', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify(body),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw Object.assign(new Error(json.error || 'Não foi possível salvar.'), { fromServer: true });
      // Gravado: o arquivo antigo sai do Storage (sem travar o salvar) e o novo vira o salvo.
      const after = { ...saved, accent: 'accentColor' in body ? body.accentColor : saved.accent };
      for (const slot of LOGO_SLOTS) {
        if (!(LOGO_FIELDS[slot] in body)) continue;
        if (saved[slot]) deleteGymLogo(storage, saved[slot], appId).catch(() => {});
        after[slot] = body[LOGO_FIELDS[slot]];
        if (next[slot]) URL.revokeObjectURL(next[slot].preview);
      }
      setSaved(after);
      setNext({ dark: null, light: null });
      setRemoved({ dark: false, light: false });
      setHex(after.accent);
      setStatus({ kind: 'ok', text: 'Identidade visual salva.' });
      toast.success('Identidade visual salva!');
    } catch (err) {
      for (const url of uploaded) deleteGymLogo(storage, url, appId).catch(() => {});
      console.error('branding save', err);
      const text = err?.fromServer ? err.message
        : err?.code === 'storage/unauthorized' ? 'Não foi possível enviar o logo agora. Se continuar, fale com o suporte.'
          : 'Não foi possível salvar. Confira a conexão e tente de novo.';
      setStatus({ kind: 'error', text });
      toast.error(text);
    } finally { setBusy(null); }
  }

  return { hex, setHex, hexInvalid, accent, busy, slotError, status, canSave, novo, shown, logo, pick, remove, save };
}

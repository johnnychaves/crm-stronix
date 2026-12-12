import { useEffect, useState } from 'react';
import { doc, onSnapshot } from 'firebase/firestore';
import { Copy, KeyRound, PlugZap } from 'lucide-react';
import { auth } from '../../lib/firebase.js';
import { cn } from '../../lib/utils.js';
import { useToast } from '../../contexts/ToastContext.jsx';
import { SettingsPanel, SettingsSectionHeader } from '../../components/ui/SettingsCard.jsx';
import { PanelNote, SettingsBtn } from './settingsBits.jsx';
import { zapIntegrationState, zapConnectionFields, ZAP_STATE, ZAP_STATE_LABEL } from '../../lib/zapIntegration.js';

// Integração com o Stronizap — o admin gera aqui a chave que o Stronizap usa
// para reconhecer quem é o contato por trás de um telefone. O estado vem
// direto de tenants/{id} (as rules já liberam a leitura para quem é da
// academia); a escrita é sempre pelo /api/zap, com o Admin SDK do lado de lá.
//
// A chave em claro só existe no navegador entre o "Gerar" e o admin sair da
// tela — nunca é persistida aqui, e o servidor não guarda outra cópia dela.
//
// Acima da chave ficam o endereço e o identificador, os outros dois campos que
// o Stronizap pede, na ordem do formulário de lá (ver zapConnectionFields).

const STATE_TONE = {
  [ZAP_STATE.DESCONECTADO]: 'bg-amber-500',
  [ZAP_STATE.CONECTADO]: 'bg-emerald-500',
  [ZAP_STATE.REVOGADO]: 'bg-rose-500'
};

const STATE_TEXT_TONE = {
  [ZAP_STATE.DESCONECTADO]: 'text-amber-600 dark:text-amber-400',
  [ZAP_STATE.CONECTADO]: 'text-emerald-600 dark:text-emerald-400',
  [ZAP_STATE.REVOGADO]: 'text-rose-600 dark:text-rose-400'
};

function ZapIntegrationSection({ db, appUser }) {
  const toast = useToast();
  const tenantId = appUser?.tenantId;

  const [zap, setZap] = useState(null);
  const [loaded, setLoaded] = useState(false);
  // A leitura falhou: o estado da chave é desconhecido. Sem isso a tela diria
  // "Desconectado" e ofereceria gerar chave sem confirmar, derrubando a chave
  // que o Stronizap está usando.
  const [readFailed, setReadFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [newKey, setNewKey] = useState('');

  useEffect(() => {
    if (!db || !tenantId) return;
    const unsub = onSnapshot(
      doc(db, 'tenants', tenantId),
      (snap) => {
        setZap(snap.exists() ? snap.data()?.integrations?.zap || null : null);
        setReadFailed(false);
        setLoaded(true);
      },
      (err) => { console.error('zap integration', err); setReadFailed(true); setLoaded(true); }
    );
    return () => unsub();
  }, [db, tenantId]);

  const state = zapIntegrationState(zap);
  const campos = zapConnectionFields(tenantId, appUser?.tenantModules);

  const authHeader = async () => ({
    'Content-Type': 'application/json',
    Authorization: `Bearer ${await auth.currentUser.getIdToken()}`
  });

  const callZap = async (action) => {
    const res = await fetch('/api/zap', {
      method: 'POST',
      headers: await authHeader(),
      body: JSON.stringify({ action })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data?.error || 'Não foi possível falar com a integração.');
    return data;
  };

  const generate = async () => {
    // Gerar a primeira chave é inofensivo. Gerar quando já existe uma derruba
    // a que o Stronizap está usando naquele instante, então a segunda vez em
    // diante pede confirmação.
    if (zap?.keyHash && !window.confirm(
      'Gerar uma chave nova?\n\nA chave atual para de funcionar na hora, e o Stronizap fica sem reconhecer os contatos desta academia até alguém colar a nova lá.'
    )) return;
    setBusy(true);
    try {
      const data = await callZap('generate');
      setNewKey(data.key);
      toast.success('Chave gerada. Copie agora, porque ela não aparece de novo.', { duration: 8000 });
    } catch (err) {
      console.error(err);
      toast.error(err.message || 'Não foi possível gerar a chave.');
    } finally {
      setBusy(false);
    }
  };

  const revoke = async () => {
    if (!window.confirm(
      'Revogar a chave de conexão do Stronizap?\n\nO Stronizap para de reconhecer os contatos desta academia até você gerar uma chave nova.'
    )) return;
    setBusy(true);
    try {
      await callZap('revoke');
      setNewKey('');
      toast.success('Chave revogada.');
    } catch (err) {
      console.error(err);
      toast.error(err.message || 'Não foi possível revogar a chave.');
    } finally {
      setBusy(false);
    }
  };

  const copy = async (text, message) => {
    try { await navigator.clipboard.writeText(text); toast.success(message); }
    catch { toast.info('Copie manualmente.'); }
  };

  if (!loaded) {
    return <div className="text-center text-[13px] text-muted-foreground py-12">Carregando integração…</div>;
  }
  if (readFailed) {
    return (
      <div className="flex flex-col gap-5">
        <SettingsSectionHeader title="Stronizap" hint="Não deu para ler o estado da integração." />
        <p role="alert" className="text-[13px] text-muted-foreground">
          Recarregue a página para ver a chave. Enquanto isso, nada foi mudado na integração.
        </p>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-5">
      <SettingsSectionHeader
        title="Stronizap"
        hint="No Stronizap, abra Configurações → Stronilead e preencha os três campos com os dados abaixo, na mesma ordem."
      />

      <SettingsPanel
        title="Endereço e identificador"
        hint="O endereço é o mesmo para todas as academias. O identificador é o desta academia."
      >
        <div className="px-5 pb-4 flex flex-col gap-3">
          {campos.map((campo) => (
            <div key={campo.id} className="flex flex-col gap-1.5">
              <span className="text-[11.5px] font-semibold text-muted-foreground">{campo.label}</span>
              <div className="flex items-center gap-2">
                <span className="flex-1 text-[12px] text-muted-foreground truncate num p-2.5 rounded-[10px] bg-muted/60 border border-border">
                  {campo.value}
                </span>
                <SettingsBtn
                  size={34}
                  icon={<Copy size={13} />}
                  onClick={() => copy(campo.value, `${campo.label} copiado!`)}
                  disabled={!campo.value}
                >
                  Copiar
                </SettingsBtn>
              </div>
            </div>
          ))}
        </div>
      </SettingsPanel>

      <SettingsPanel
        icon={<PlugZap size={16} />}
        title="Chave de conexão"
        hint="O terceiro campo do Stronizap. É com ela que o Stronizap reconhece os contatos desta academia."
        action={
          state === ZAP_STATE.CONECTADO ? (
            <SettingsBtn kind="danger" size={36} onClick={revoke} disabled={busy}>Revogar</SettingsBtn>
          ) : null
        }
      >
        <div className="px-5 pb-5 flex flex-col gap-4">
          <div className="flex items-center gap-2">
            <span className={cn('size-[7px] rounded-full shrink-0', STATE_TONE[state])} />
            <span className={cn('text-[12.5px] font-semibold', STATE_TEXT_TONE[state])}>
              {ZAP_STATE_LABEL[state]}
            </span>
            {state !== ZAP_STATE.DESCONECTADO && zap?.keyPrefix && (
              <span className="text-[12px] text-muted-foreground num">· {zap.keyPrefix}…</span>
            )}
          </div>

          {!newKey && (
            <div>
              <SettingsBtn kind="primary" size={38} icon={<KeyRound size={14} />} onClick={generate} disabled={busy}>
                {state === ZAP_STATE.DESCONECTADO ? 'Gerar chave' : 'Gerar nova chave'}
              </SettingsBtn>
            </div>
          )}

          {newKey && (
            <div className="flex flex-col gap-2.5 p-3.5 rounded-[12px] bg-muted/60 border border-border">
              <div className="flex items-center gap-2">
                <code className="flex-1 text-[12.5px] num truncate select-all">{newKey}</code>
                <SettingsBtn size={34} icon={<Copy size={13} />} onClick={() => copy(newKey, 'Chave copiada!')}>
                  Copiar
                </SettingsBtn>
              </div>
              <div className="flex items-center justify-between gap-2">
                <p className="text-[11.5px] font-semibold text-amber-600 dark:text-amber-400">
                  Copie agora. Ela não será mostrada de novo.
                </p>
                <button
                  type="button"
                  onClick={() => setNewKey('')}
                  className="text-[11.5px] font-semibold text-muted-foreground hover:text-foreground shrink-0"
                >
                  Já copiei
                </button>
              </div>
            </div>
          )}
        </div>
        <PanelNote>
          A chave nunca fica salva aqui em texto puro, só um hash. Se você revogar ou perder a chave, gere uma nova e atualize no Stronizap.
        </PanelNote>
      </SettingsPanel>
    </div>
  );
}

export { ZapIntegrationSection };

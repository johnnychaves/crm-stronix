import { useEffect, useState } from 'react';
import { doc, onSnapshot } from 'firebase/firestore';
import { Copy, KeyRound, Tv } from 'lucide-react';
import { auth } from '../../lib/firebase.js';
import { useToast } from '../../contexts/ToastContext.jsx';
import { SettingsPanel, SettingsSectionHeader } from '../../components/ui/SettingsCard.jsx';
import { PanelNote, SettingsBtn } from './settingsBits.jsx';
import { enderecoDoProdutoDe } from '../../lib/produto.js';

// A STRONIX TV pede aqui os acessos da catraca e os aniversariantes para as
// telas de reconhecimento (ação tv-reconhecimento, em api/_tv.js). O gestor gera
// a chave e passa os três dados abaixo para quem configura a TV. A chave em
// claro só existe no navegador entre o "Gerar" e o gestor sair da tela.
// O endereço é o do produto da academia (a TV só existe na STRONIX Gestão):
// gestaostronix.com.br. A TV configurada com o stronilead.com.br continua
// funcionando, porque os dois domínios levam ao mesmo deploy.
const enderecoDaPonte = (tenantModules) => `${enderecoDoProdutoDe(tenantModules)}/api/zap`;

const quando = (v) => {
  const d = v?.toDate ? v.toDate() : v instanceof Date ? v : null;
  return d ? d.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : 'Nenhum ainda';
};

function Dado({ rotulo, valor, onCopiar }) {
  return (
    <div className="flex items-center gap-2">
      <div className="min-w-0 flex-1">
        <p className="text-[11.5px] text-muted-foreground">{rotulo}</p>
        <code className="text-[12.5px] num truncate block select-all">{valor}</code>
      </div>
      {onCopiar && <SettingsBtn size={34} icon={<Copy size={13} />} onClick={onCopiar}>Copiar</SettingsBtn>}
    </div>
  );
}

function TvSection({ db, appUser, listenersActive = true }) {
  const toast = useToast();
  const tenantId = appUser?.tenantId;
  const endereco = enderecoDaPonte(appUser?.tenantModules);
  const [tv, setTv] = useState(null);
  const [lido, setLido] = useState(false);
  // Leitura que falhou: o estado da chave é desconhecido, e a tela não oferece gerar outra.
  const [falhou, setFalhou] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [novaChave, setNovaChave] = useState('');

  useEffect(() => {
    if (!db || !tenantId || !listenersActive) return undefined;
    return onSnapshot(
      doc(db, 'tenants', tenantId),
      (snap) => { setTv(snap.exists() ? snap.data()?.integrations?.tv || null : null); setFalhou(false); setLido(true); },
      (err) => { console.error('tv integration', err); setFalhou(true); setLido(true); },
    );
  }, [db, tenantId, listenersActive]);

  const chamar = async (action) => {
    const res = await fetch('/api/zap', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${await auth.currentUser.getIdToken()}` },
      body: JSON.stringify({ action }),
    });
    const dados = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(dados?.message || dados?.error || 'Não foi possível falar com a integração.');
    return dados;
  };

  const executar = async (fazer, sucesso, falha) => {
    setOcupado(true);
    try {
      await fazer();
      toast.success(sucesso);
    } catch (err) {
      console.error(err);
      toast.error(err.message || falha);
    } finally {
      setOcupado(false);
    }
  };

  const copiar = async (texto) => {
    try { await navigator.clipboard.writeText(texto); toast.success('Copiado!'); } catch { toast.info('Copie manualmente.'); }
  };

  const gerar = () => {
    if (tv?.keyHash && !tv?.revokedAt && !window.confirm(
      'Gerar uma chave nova?\n\nA chave atual para de funcionar na hora, e a TV para de atualizar até alguém trocar a chave na Vercel.',
    )) return undefined;
    return executar(async () => setNovaChave((await chamar('tv-generate')).key),
      'Chave gerada. Copie agora, porque ela não aparece de novo.', 'Não foi possível gerar a chave.');
  };

  const revogar = () => {
    if (!window.confirm('Revogar a chave da STRONIX TV?\n\nAs telas de reconhecimento param de atualizar até você gerar uma chave nova.')) return undefined;
    return executar(async () => { await chamar('tv-revoke'); setNovaChave(''); }, 'Chave revogada.', 'Não foi possível revogar a chave.');
  };

  if (!lido) return <div className="text-center text-[13px] text-muted-foreground py-12">Carregando a STRONIX TV…</div>;
  if (falhou) {
    return (
      <div className="flex flex-col gap-5">
        <SettingsSectionHeader title="STRONIX TV" hint="Não deu para ler o estado da integração." />
        <p role="alert" className="text-[13px] text-muted-foreground">Recarregue a página. Nada foi mudado na integração.</p>
      </div>
    );
  }

  const temChave = Boolean(tv?.keyHash) && !tv?.revokedAt;
  return (
    <div className="flex flex-col gap-5">
      <SettingsSectionHeader
        title="STRONIX TV"
        hint="A TV da academia busca aqui as entradas da catraca e os aniversariantes, três vezes por dia, para as telas de reconhecimento."
      />
      <SettingsPanel icon={<Tv size={16} />} title="Situação" hint="A TV só pede quando chega a hora de atualizar.">
        <div className="px-5 pb-5 text-[12.5px]">
          <span className="text-muted-foreground">Último pedido da TV: </span>
          <span className="font-semibold">{quando(tv?.lastSeenAt)}</span>
        </div>
      </SettingsPanel>
      <SettingsPanel
        icon={<KeyRound size={16} />}
        title="Dados para a TV"
        hint="Quem configura a TV cola estes três dados nas variáveis da Vercel."
        action={temChave ? <SettingsBtn kind="danger" size={36} onClick={revogar} disabled={ocupado}>Revogar</SettingsBtn> : null}
      >
        <div className="px-5 pb-5 flex flex-col gap-3">
          <Dado rotulo="Endereço" valor={endereco} onCopiar={() => copiar(endereco)} />
          <Dado rotulo="Academia" valor={tenantId} onCopiar={() => copiar(tenantId)} />
          {novaChave ? (
            <div className="flex flex-col gap-2 p-3.5 rounded-[12px] bg-muted/60 border border-border">
              <Dado rotulo="Chave" valor={novaChave} onCopiar={() => copiar(novaChave)} />
              <div className="flex items-center justify-between gap-2">
                <p className="text-[11.5px] font-semibold text-amber-600 dark:text-amber-400">Copie agora. Ela não será mostrada de novo.</p>
                <button type="button" onClick={() => setNovaChave('')} className="text-[11.5px] font-semibold text-muted-foreground hover:text-foreground shrink-0 rounded focus-visible:outline-none focus-visible:anel-foco">
                  Já copiei
                </button>
              </div>
            </div>
          ) : (
            <>
              {temChave && tv?.keyPrefix && <span className="text-[12px] text-muted-foreground num">Chave atual: {tv.keyPrefix}…</span>}
              <div>
                <SettingsBtn kind="primary" size={38} icon={<KeyRound size={14} />} onClick={gerar} disabled={ocupado}>
                  {temChave ? 'Gerar nova chave' : 'Gerar chave'}
                </SettingsBtn>
              </div>
            </>
          )}
        </div>
        <PanelNote>A chave nunca fica salva aqui em texto puro, só um hash. Se você revogar ou perder a chave, gere uma nova e troque na Vercel da TV.</PanelNote>
      </SettingsPanel>
    </div>
  );
}

export { TvSection };

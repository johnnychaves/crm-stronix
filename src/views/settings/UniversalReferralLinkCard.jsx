import { Copy, Link2 } from 'lucide-react';
import { useToast } from '../../contexts/ToastContext.jsx';
import { hasModule, MODULES } from '../../lib/modules.js';
import { buildUniversalReferralLink } from '../../lib/universalReferral.js';
import { SettingsBtn } from './settingsBits.jsx';

// O endereço do link universal de indicação da academia, em Configurações →
// Perfil da academia. O aluno ativo abre esse endereço, confirma CPF e data de
// nascimento e indica amigos. Só aparece com o módulo ligado pelo super-admin.
function UniversalReferralLinkCard({ appUser }) {
  const toast = useToast();
  if (!appUser?.tenantId || !hasModule(appUser.tenantModules, MODULES.INDICACAO_UNIVERSAL)) return null;
  const link = buildUniversalReferralLink(appUser.tenantId);

  const copy = async () => {
    try { await navigator.clipboard.writeText(link); toast.success('Link copiado!'); }
    catch { toast.info('Copie manualmente.'); }
  };

  return (
    <div className="rounded-2xl border border-border bg-card shadow-card p-5 flex flex-col gap-3">
      <div className="flex items-center gap-2">
        <Link2 size={16} className="text-brand-600" />
        <h3 className="font-display text-[15px] font-bold tracking-tight">Link universal de indicação</h3>
      </div>
      <p className="text-[12.5px] text-muted-foreground">
        O mesmo endereço para todos os alunos. Quem tem contrato ativo confirma o CPF e a data de nascimento e indica amigos, que caem na ficha dele.
      </p>
      <div className="flex items-center gap-2">
        <span className="flex-1 text-[12px] text-muted-foreground truncate num p-2.5 rounded-[10px] bg-muted/60 border border-border">
          {link}
        </span>
        <SettingsBtn size={34} icon={<Copy size={13} />} onClick={copy}>Copiar</SettingsBtn>
      </div>
    </div>
  );
}

export { UniversalReferralLinkCard };

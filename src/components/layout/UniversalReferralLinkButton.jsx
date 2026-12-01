import { Link2 } from 'lucide-react';
import { useToast } from '../../contexts/ToastContext.jsx';
import { hasModule, MODULES } from '../../lib/modules.js';
import { buildUniversalReferralLink } from '../../lib/universalReferral.js';

// Botão do cabeçalho, ao lado do "Cadastrar lead": um clique copia o link
// universal de indicação da academia, pronto para mandar ao aluno. Só aparece
// com o módulo `indicacao_universal` ligado pelo super-admin.
function UniversalReferralLinkButton({ appUser }) {
  const toast = useToast();
  if (!appUser?.tenantId || !hasModule(appUser.tenantModules, MODULES.INDICACAO_UNIVERSAL)) return null;
  const link = buildUniversalReferralLink(appUser.tenantId);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      toast.success('Link de indicação copiado. É só mandar para o aluno.');
    } catch {
      // Sem permissão ou fora de https: mostra o link para a pessoa copiar à mão.
      toast.info(`Não deu para copiar sozinho. O link é ${link}`);
    }
  };

  return (
    <button
      type="button"
      onClick={copy}
      title="Copiar o link de indicação para mandar ao aluno"
      className="inline-flex items-center gap-1.5 rounded-md text-[13px] font-semibold text-brand-600 hover:text-brand-700 dark:text-brand-400 dark:hover:text-brand-300 transition whitespace-nowrap focus-visible:anel-foco"
    >
      <Link2 size={14} aria-hidden="true" />
      <span className="sr-only lg:not-sr-only">Copiar link de indicação</span>
    </button>
  );
}

export { UniversalReferralLinkButton };

import { useContext, useRef, useState } from 'react';
import { Link2 } from 'lucide-react';
import { cn } from '../../lib/utils.js';
import { useToast } from '../../contexts/ToastContext.jsx';
import { hasModule, MODULES } from '../../lib/modules.js';
import { buildUniversalReferralLink } from '../../lib/universalReferral.js';
import { LINK_INDICACAO_INTRO_ID, linkIndicacaoIntroSeen } from '../../lib/linkIndicacaoIntro.js';
import { dismissIntro } from '../../lib/rotinasWrites.js';
import { Button } from '../ui/button.jsx';
import { CascaDaGestao } from './cascaDaGestao.js';
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../ui/dialog.jsx';

const PASSOS = [
  'Copie o link e mande para o aluno, pelo WhatsApp ou como preferir.',
  'O aluno abre o link e confirma o CPF e a data de nascimento. Só entra quem tem plano ativo ou a vencer.',
  'Ele escreve o nome e o WhatsApp do amigo. O amigo entra no funil de Indicações, na carteira do consultor responsável pelo aluno.',
  'O aviso chega no sino, aqui em cima. O consultor vê as indicações da carteira dele, e o gestor, as da academia inteira.',
];

// Botão do cabeçalho, ao lado do "Cadastrar lead": copia o link universal de
// indicação da academia, pronto para mandar ao aluno. Só aparece com o módulo
// `indicacao_universal` ligado pelo super-admin. No primeiro clique de cada
// pessoa abre um pop-up que explica o que é e como funciona, e dali em diante
// o clique copia direto.
function UniversalReferralLinkButton({ appUser, db }) {
  const gestao = useContext(CascaDaGestao);
  const toast = useToast();
  const botao = useRef(null);
  const [aberto, setAberto] = useState(false);
  const [jaViu, setJaViu] = useState(() => linkIndicacaoIntroSeen(appUser));
  if (!appUser?.tenantId || !hasModule(appUser.tenantModules, MODULES.INDICACAO_UNIVERSAL)) return null;
  const link = buildUniversalReferralLink(appUser.tenantId, appUser.tenantModules);

  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(link);
      toast.success('Link de indicação copiado. É só mandar para o aluno.');
    } catch {
      // Sem permissão ou fora de https: mostra o link para a pessoa copiar à mão.
      toast.info(`Não deu para copiar sozinho. O link é ${link}`);
    }
  };

  const clicar = () => {
    if (jaViu) {
      copiar();
      return;
    }
    setAberto(true);
    setJaViu(true);
    // A marca vale em qualquer aparelho. Se a gravação falhar (conta antiga, com o
    // id do cadastro diferente do uid), o pop-up volta no próximo login.
    dismissIntro({ db, userId: appUser.id, introId: LINK_INDICACAO_INTRO_ID }).catch(() => {});
  };

  const copiarEFechar = async () => {
    await copiar();
    setAberto(false);
  };

  return (
    <>
      <button
        ref={botao}
        type="button"
        onClick={clicar}
        title="Link de indicação universal: copia o link para mandar ao aluno"
        className={gestao
          ? 'inline-flex h-9 pointer-coarse:h-11 items-center gap-1.5 rounded-2xl px-3 text-[14px] font-medium whitespace-nowrap outline-none transition-colors hover:bg-muted focus-visible:anel-foco motion-reduce:transition-none'
          : 'rounded-md text-[13px] font-semibold text-brand-600 hover:text-brand-700 dark:text-brand-400 dark:hover:text-brand-300 transition whitespace-nowrap focus-visible:anel-foco'}
      >
        {gestao ? (
          <>
            <Link2 aria-hidden="true" className="size-4" strokeWidth={1.8} />
            <span className="max-xl:sr-only">Link de indicação</span>
          </>
        ) : 'Link de indicação universal'}
      </button>
      <Dialog open={aberto} onOpenChange={setAberto}>
        <DialogContent
          className={cn('max-h-[calc(100dvh-2rem)] overflow-y-auto border-border sm:max-w-[480px]', gestao && 'gestao rounded-3xl')}
          // Sem gatilho do Radix, o foco volta ao botão por aqui (no Safari o clique nem o focaria).
          onCloseAutoFocus={(e) => { e.preventDefault(); botao.current?.focus(); }}
        >
          <DialogHeader className="text-left">
            <DialogTitle className="font-display text-[20px] tracking-tight">Link de indicação universal</DialogTitle>
            <DialogDescription className="text-[13.5px] leading-relaxed">
              Um link só para a academia inteira. Você manda para o aluno, e ele indica os amigos sozinho.
            </DialogDescription>
          </DialogHeader>
          <ol className="flex flex-col gap-3">
            {PASSOS.map((passo, i) => (
              <li key={passo} className="flex items-start gap-3 text-[13.5px] leading-relaxed text-foreground">
                <span
                  aria-hidden="true"
                  className={cn('mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full font-semibold', gestao ? 'bg-secondary text-[13px]' : 'bg-brand-600/10 text-[12px] text-brand-700 dark:text-brand-300')}
                >
                  {i + 1}
                </span>
                <span>{passo}</span>
              </li>
            ))}
          </ol>
          <p className="text-[12.5px] leading-relaxed text-muted-foreground">
            Depois desta vez, o clique no botão do cabeçalho copia o link direto.
          </p>
          <DialogFooter>
            <DialogClose asChild>
              <Button variant="outline">Agora não</Button>
            </DialogClose>
            <Button onClick={copiarEFechar}>Copiar link</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

export { UniversalReferralLinkButton };

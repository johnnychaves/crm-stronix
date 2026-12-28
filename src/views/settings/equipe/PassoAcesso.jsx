import { RadioGroup, RadioGroupOption } from '@/components/ui/radio-group';
import { cn } from '@/lib/utils';
import { Copy } from 'lucide-react';
import { useToast } from '../../../contexts/ToastContext.jsx';
import { modosDeAcesso } from '../../../lib/equipe/cadastro.js';
import { SettingsBtn } from '../settingsBits.jsx';
import { precoExtra } from './pedirAcesso.js';

const SEM_LIGAR = 'O login foi criado, mas não ficou ligado à ficha, e a pessoa pode aparecer duas vezes na lista. Entregue a senha e avise o suporte.';

const TEXTOS = {
  convite: ['Mandar convite', (email) => `A pessoa cria a própria senha pelo link, que vale 7 dias${email ? `. Vai para ${email}` : ''}.`],
  senha: ['Criar com senha temporária', () => 'Você entrega a senha e a pessoa troca depois.'],
  sem: ['Sem acesso por enquanto', () => 'Aparece na agenda e no NPS. Dá para dar acesso depois, na ficha.'],
};

// O passo de acesso, dividido pela gaveta e pelo "Dar acesso" da ficha.
// `modos` restringe as opções (o "Dar acesso" tira o "sem"); `extra` é o preço
// do consultor extra, quando as vagas do plano estão cheias.
export function PassoAcesso({ funcao, email, professorEnabled, value, onChange, extra = null, modos = null }) {
  const lista = modos ?? modosDeAcesso(funcao, professorEnabled);
  return (
    <div className="flex flex-col gap-3">
      <RadioGroup aria-label="Acesso ao app" value={value} onValueChange={onChange} className="flex flex-col gap-2">
        {lista.map((m) => {
          const [titulo, desc] = TEXTOS[m];
          const on = value === m;
          return (
            <RadioGroupOption key={m} value={m}
              className={cn('flex w-full items-start gap-3 rounded-xl border p-3 text-left',
                on ? 'border-brand-600 bg-brand-50 dark:bg-brand-500/15' : 'border-border bg-card hover:bg-muted/60')}>
              <span aria-hidden="true" className={cn('mt-0.5 size-[18px] flex-none rounded-full border-2', on ? 'border-[5px] border-brand-600' : 'border-slate-300 dark:border-slate-600')} />
              <span className="min-w-0">
                <span className="block text-[14px] font-semibold">{titulo}</span>
                <span className="block text-[12.5px] gestao:text-[14px] text-muted-foreground [overflow-wrap:anywhere]">{desc(email)}</span>
              </span>
            </RadioGroupOption>
          );
        })}
      </RadioGroup>
      {funcao === 'gestor' && (
        <p className="rounded-xl bg-brand-50 p-3 text-[13px] gestao:text-[14px] text-brand-700 dark:bg-brand-500/15 dark:text-brand-300">Gestor entra só por convite, para a senha ser dele desde o começo.</p>
      )}
      {extra != null && funcao === 'consultor' && value !== 'sem' && (
        <p className="rounded-xl bg-amber-500/[0.14] p-3 text-[13px] gestao:text-[14px] text-amber-800 dark:text-amber-300">
          Os consultores do plano já estão em uso. Este entra como extra: mais {precoExtra(extra)} por mês, a partir da próxima fatura.
        </p>
      )}
    </div>
  );
}

// O que o pedirAcesso devolveu: a senha, o aviso de que não ligou à ficha e o link.
export function ResultadoAcesso({ fim }) {
  const toast = useToast();
  const copiar = async () => {
    try { await navigator.clipboard.writeText(fim.link); toast.success('Link copiado.'); } catch { toast.info('Copie o link à mão.'); }
  };
  return (
    <>
      {fim.senha && <p className="text-[13.5px]">Senha temporária: <b className="font-semibold tabular-nums">{fim.senha}</b>. Entregue à pessoa, que troca depois.</p>}
      {fim.semLigar && <p role="alert" className="rounded-xl bg-amber-500/[0.14] p-3 text-[13px] gestao:text-[14px] text-amber-800 dark:text-amber-300">{SEM_LIGAR}</p>}
      {fim.link && (
        <div className="flex items-center gap-2 rounded-[10px] border border-border bg-muted/60 p-2.5">
          <span className="min-w-0 flex-1 text-[12.5px] gestao:text-[14px] [overflow-wrap:anywhere]">{fim.link}</span>
          <SettingsBtn size={34} icon={<Copy size={13} />} onClick={copiar}>Copiar</SettingsBtn>
        </div>
      )}
    </>
  );
}

// A faixa do bloqueio por inadimplência no pé do cabeçalho da ficha: rosa com o
// cliente bloqueado, âmbar com ele liberado por alguns dias. A conta é a do
// bloqueioInadimplencia.js, sobre as parcelas que a ficha já lê.
import { useState } from 'react';
import { Clock, Lock } from 'lucide-react';
import { useToast } from '../../contexts/ToastContext.jsx';
import { BLOQUEIO_LUGARES, configBloqueio } from '../../lib/financeiro/config.js';
import { ddmm } from '../../lib/faltosos/dias.js';
import { bloquearDeNovo } from '../../lib/bloqueioInadimplenciaWrites.js';
import { LiberarBloqueioModal } from '../../modals/LiberarBloqueioModal.jsx';
import { cn } from '../../lib/utils.js';

const ONDE = { recepcao: 'aparece bloqueado na recepção', app: 'não marca aula pelo app', equipe: 'a equipe não marca aula para ele' };
const emLista = (xs) => (xs.length <= 1 ? xs.join('') : `${xs.slice(0, -1).join(', ')} e ${xs.at(-1)}`);
const ACAO = 'h-8 rounded-lg px-2.5 text-[13px] font-semibold text-brand-700 outline-none hover:bg-white/70 hover:underline focus-visible:anel-foco aria-disabled:opacity-50 dark:text-brand-300 dark:hover:bg-white/[0.06]';

export function BloqueioBanner({ bloqueio, config, db, lead, appUser, hoje, podeLiberar = false, onVerFinanceiro }) {
  const toast = useToast();
  const [abrindo, setAbrindo] = useState(false);
  const [gravando, setGravando] = useState(false);
  if (!bloqueio) return null;
  const { bloqueado } = bloqueio;
  const regra = configBloqueio(config?.bloqueio);
  const efeitos = emLista(BLOQUEIO_LUGARES.filter((l) => regra[l]).map((l) => ONDE[l]));
  const atraso = `Parcela vencida em ${ddmm(bloqueio.vencimento)}, há ${bloqueio.atraso} ${bloqueio.atraso === 1 ? 'dia' : 'dias'}.`;

  const voltar = async () => {
    if (gravando) return;
    setGravando(true);
    try {
      await bloquearDeNovo({ db, lead, appUser });
      toast.success('O bloqueio voltou a valer.');
    } catch (e) {
      if (e?.code !== 'ja-bloqueado') console.error('Erro ao bloquear de novo:', e?.code);
      toast.error(e?.code === 'ja-bloqueado' ? e.message : 'Não foi possível bloquear. Tente de novo.');
    } finally {
      setGravando(false);
    }
  };

  const Icone = bloqueado ? Lock : Clock;
  return (
    <div
      data-slot="bloqueio-banner"
      className={cn(
        'flex flex-wrap items-center gap-x-4 gap-y-2 border-t px-5 py-3 sm:px-6',
        bloqueado
          ? 'border-rose-200 bg-gradient-to-r from-rose-50 to-white dark:border-rose-500/25 dark:from-rose-500/10 dark:to-transparent'
          : 'border-amber-200 bg-gradient-to-r from-amber-50 to-white dark:border-amber-500/25 dark:from-amber-500/10 dark:to-transparent',
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          'grid size-9 flex-none place-items-center rounded-[10px]',
          bloqueado ? 'bg-rose-200 text-rose-800 dark:bg-rose-500/25 dark:text-rose-200' : 'bg-amber-200 text-amber-800 dark:bg-amber-500/25 dark:text-amber-200',
        )}
      >
        <Icone className="size-4" />
      </span>
      <p className="min-w-0 flex-1 basis-[280px] text-[13.5px] leading-snug">
        <span className={cn('font-semibold', bloqueado ? 'text-rose-800 dark:text-rose-200' : 'text-amber-900 dark:text-amber-100')}>
          {bloqueado ? 'Bloqueado por inadimplência.' : `Liberado até ${ddmm(bloqueio.liberadoAte)}.`}
        </span>
        <span className="text-slate-600 dark:text-slate-300">
          {' '}{atraso}{bloqueado && efeitos ? ` Enquanto não paga, ${efeitos}.` : ''}
          {!bloqueado && lead?.bloqueioLiberado?.motivo ? ` Motivo: ${lead.bloqueioLiberado.motivo}` : ''}
        </span>
      </p>
      <div className="flex flex-wrap items-center gap-1">
        {podeLiberar && bloqueado && <button type="button" className={ACAO} onClick={() => setAbrindo(true)}>Liberar por alguns dias</button>}
        {podeLiberar && !bloqueado && <button type="button" className={ACAO} aria-disabled={gravando || undefined} onClick={voltar}>Bloquear de novo</button>}
        {onVerFinanceiro && <button type="button" className={ACAO} onClick={onVerFinanceiro}>Ver a parcela</button>}
      </div>
      {abrindo && <LiberarBloqueioModal db={db} lead={lead} appUser={appUser} bloqueio={bloqueio} hoje={hoje} onClose={() => setAbrindo(false)} />}
    </div>
  );
}

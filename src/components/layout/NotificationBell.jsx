import { useContext, useMemo, useRef, useState } from 'react';
import { Bell } from 'lucide-react';
import { cn } from '../../lib/utils.js';
import { buildNotificationFeed, emptyBellText } from '../../lib/notifications.js';
import { gruposDosAvisos } from '../../lib/avisosTela.js';
import { usePopupAvisos } from '../../hooks/usePopupAvisos.js';
import { AvisoGrupo } from '../notificacoes/AvisosPartes.jsx';
import { PopupAvisos } from '../notificacoes/PopupAvisos.jsx';
import { Popover, PopoverTrigger, PopoverContent } from '../ui/popover.jsx';
import { BOTAO_DO_TOPO, CascaDaGestao } from './cascaDaGestao.js';

// Sino do header e o pop-up dos avisos. As indicações saem dos leads que o app
// já tem em memória; as transferências de carteira, do useHandoffs; e
// `avisosNovos`, do useAvisosNovos (parcelas, metas, aniversários...). A ordem e
// os textos moram em lib/avisosTela.js. O App dá a `key` pela academia e pela
// pessoa, então o que já saiu do pop-up não passa de uma sessão para outra.
const SINO_ID = 'sino-avisos';

export function NotificationBell({ appUser, tenantId, leads, handoffLeads, cancelamentos, avisosNovos = {}, parcelasProntas = false, seenIds, lastSeenReferralsAt, onMarkAllSeen }) {
  const gestao = useContext(CascaDaGestao);
  const [open, setOpen] = useState(false);
  const tituloRef = useRef(null);
  const { hoje, aVencer, parcelas, contasAtrasadas, contasDeHoje, metasBatidas, aniversarios, vendasTrocadas, catraca } = avisosNovos;

  const feed = useMemo(
    () => buildNotificationFeed({
      appUser, leads, handoffLeads, cancelamentos, seenIds, lastSeenReferralsAt, now: new Date(),
      aVencer, parcelas, contasAtrasadas, contasDeHoje, metasBatidas, aniversarios, vendasTrocadas, catraca,
    }),
    [appUser, leads, handoffLeads, cancelamentos, seenIds, lastSeenReferralsAt, aVencer, parcelas, contasAtrasadas, contasDeHoje, metasBatidas, aniversarios, vendasTrocadas, catraca]
  );
  const grupos = useMemo(() => gruposDosAvisos(feed, { appUser, tenantId, hoje }), [feed, appUser, tenantId, hoje]);
  const { banners, fechar } = usePopupAvisos({ feed, aVencer, parcelas, hoje, prontas: parcelasProntas, quem: `${tenantId}:${appUser?.id}` });

  // O sino aberto já mostra tudo: o pop-up não aparece por cima dele, nem o que
  // chegou enquanto isso aparece depois.
  const trocar = (aberto) => {
    fechar(banners.flatMap((b) => b.chaves));
    setOpen(aberto);
  };
  // O resumo das parcelas leva ao mesmo lugar da pilha delas.
  const pilhas = grupos.find((g) => g.id === 'parcelas')?.itens || [];
  const naTela = open ? [] : banners.map((b) => (b.key === 'resumo' ? { ...b, href: pilhas.find((p) => p.tipo === b.tipo)?.href } : b));
  const { unreadCount } = feed;

  return (
    <>
      <Popover open={open} onOpenChange={trocar}>
        <PopoverTrigger asChild>
          <button
            id={SINO_ID}
            type="button"
            title="Notificações"
            aria-label={unreadCount > 0 ? `Notificações, ${unreadCount} sem ler` : 'Notificações'}
            className={gestao ? cn(BOTAO_DO_TOPO, 'relative', open && 'bg-muted') : cn(
              'relative grid size-9 place-items-center rounded-xl text-slate-500 outline-none transition focus-visible:anel-foco dark:text-neutral-400',
              'hover:bg-gray-100 dark:hover:bg-neutral-800',
              open && 'bg-gray-100 text-slate-700 dark:bg-neutral-800 dark:text-neutral-200'
            )}
          >
            <Bell className="size-5" strokeWidth={gestao ? 1.7 : 2} />
            {unreadCount > 0 && (
              <span className={cn('num absolute right-0.5 top-0.5 grid h-[17px] min-w-[17px] place-items-center rounded-full bg-[#d92b22] px-1 text-[11px] font-bold leading-none text-white ring-2', gestao ? 'ring-background' : 'ring-white dark:ring-neutral-900')}>
                {unreadCount > 9 ? '9+' : unreadCount}
              </span>
            )}
          </button>
        </PopoverTrigger>

        <PopoverContent
          align="end"
          sideOffset={8}
          collisionPadding={12}
          aria-labelledby="sino-titulo"
          // Aberto pelo pop-up, fica por cima da gaveta que estiver na tela
          // (z-[130]), e o clique nele não é um clique fora dela.
          onPointerDown={(e) => e.stopPropagation()}
          className={cn('aviso-vidro aviso-painel z-[135] w-[min(25rem,calc(100vw-1.5rem))] overflow-hidden rounded-[26px] border-0 p-0', gestao && 'gestao')}
        >
          <div className="flex items-center justify-between gap-3 px-5 pb-1 pt-4">
            <h2 id="sino-titulo" ref={tituloRef} tabIndex={-1} className="font-display text-[19px] font-bold tracking-tight text-foreground outline-none">Notificações</h2>
            {unreadCount > 0 && (
              <button
                type="button"
                // O botão some com o clique: o foco vai para o título.
                onClick={() => { tituloRef.current?.focus(); onMarkAllSeen?.(feed.idsNovos); }}
                className={cn('rounded-full text-[13px] font-semibold outline-none hover:opacity-75 focus-visible:anel-foco', gestao ? 'text-marca-texto' : 'text-brand-600 dark:text-brand-300')}
              >
                Marcar como lidas
              </button>
            )}
          </div>
          <div className="custom-scrollbar max-h-[min(38rem,74vh)] overflow-y-auto px-3 pb-4">
            {grupos.length === 0
              ? <p className="px-3 py-8 text-center text-[13px] text-muted-foreground">{emptyBellText(appUser)}</p>
              : grupos.map((g) => <AvisoGrupo key={g.id} grupo={g} onNavigate={() => trocar(false)} />)}
          </div>
        </PopoverContent>
      </Popover>
      <PopupAvisos banners={naTela} onFechar={fechar} onAbrirSino={() => trocar(true)} sinoId={SINO_ID} />
    </>
  );
}

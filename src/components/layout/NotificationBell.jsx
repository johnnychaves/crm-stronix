import { useMemo, useState } from 'react';
import { Bell, Handshake, Sparkles, ArrowRight, UserRoundPlus, UserX, Wallet, Trophy, Cake, ArrowLeftRight, PlugZap } from 'lucide-react';
import { fmtBRL } from '../../lib/format.js';
import { cn } from '../../lib/utils.js';
import { ANNOUNCEMENTS } from '../../lib/announcements.js';
import { buildNotificationFeed, emptyBellText } from '../../lib/notifications.js';
import { isGestor } from '../../lib/acesso.js';
import { tituloDaMetaBatida } from '../../lib/inicio/avisosNovos.js';
import { AppLink, LeadLink } from '../nav/AppLink.jsx';
import { Popover, PopoverTrigger, PopoverContent } from '../ui/popover.jsx';

// Sino do header: novidades do sistema, indicações que chegaram pelo link e
// gente que passaram pra sua carteira. O ícone é neutro como os vizinhos (🎓 e
// tema); quem chama atenção é o contador. As indicações saem dos leads que o
// app já tem em memória; as trocas de responsável vêm do useHandoffs (uma
// consulta por sessão, porque cliente não está na memória).

const relTime = (date) => {
  if (!date) return '';
  const diff = Date.now() - date.getTime();
  const min = Math.round(diff / 60000);
  if (min < 1) return 'agora';
  if (min < 60) return `há ${min} min`;
  const h = Math.round(min / 60);
  if (h < 24) return `há ${h} ${h === 1 ? 'hora' : 'horas'}`;
  const d = Math.round(h / 24);
  if (d < 30) return `há ${d} ${d === 1 ? 'dia' : 'dias'}`;
  return date.toLocaleDateString('pt-BR');
};

function GroupLabel({ children }) {
  return (
    <div className="px-3.5 pt-3 pb-1 text-[9.5px] font-bold uppercase tracking-[.1em] text-slate-400 dark:text-slate-500">
      {children}
    </div>
  );
}

// Uma linha do sino. Com leadId (ou href) é link de verdade: Ctrl+clique abre
// em outra aba e o sino continua aberto, então dá para abrir várias. O href é
// o endereço pronto (a aba Financeiro da ficha, as Metas). Sem nenhum dos dois
// continua botão, que é o caso da novidade abrindo a Central de ajuda.
export function NotificationRow({ icon, tone, title, subtitle, time, unread, action, onClick, leadId = null, href = null, onNavigate }) {
  const classes = 'relative w-full flex items-start gap-2.5 px-3.5 py-2.5 text-left outline-none transition hover:bg-slate-50 focus-visible:anel-foco focus-visible:ring-inset dark:hover:bg-white/[0.04]';
  const conteudo = (
    <>
      {unread && <span className="absolute left-1 top-1/2 -translate-y-1/2 size-1.5 rounded-full bg-brand-600 dark:bg-brand-400"><span className="sr-only">Não lida.</span></span>}
      <span className={cn('size-8 rounded-[10px] grid place-items-center shrink-0', tone)}>{icon}</span>
      <span className="min-w-0 flex-1">
        <span className="block text-[12.5px] font-semibold leading-snug text-slate-900 dark:text-white">{title}</span>
        {subtitle && <span className="block text-[11px] text-slate-500 dark:text-slate-400 leading-snug mt-0.5">{subtitle}</span>}
        {action && (
          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-brand-600 dark:text-brand-300 mt-1">
            {action} <ArrowRight size={11} />
          </span>
        )}
        {time && <span className="block text-[10px] text-slate-500 dark:text-slate-400 mt-0.5">{time}</span>}
      </span>
    </>
  );

  if (href) {
    return (
      <AppLink to={href} onNavigate={onNavigate} className={classes}>
        {conteudo}
      </AppLink>
    );
  }

  if (leadId) {
    return (
      <LeadLink leadId={leadId} onNavigate={onNavigate} className={classes}>
        {conteudo}
      </LeadLink>
    );
  }

  // Sem destino nem ação (a novidade sem artigo, no Início), a linha é só
  // texto: um botão que não faz nada confunde quem usa o teclado.
  if (!onClick) return <div className={classes}>{conteudo}</div>;
  return (
    <button type="button" onClick={onClick} className={classes}>
      {conteudo}
    </button>
  );
}

// `avisosNovos` são as notificações do Início (parcela vencida, meta batida e
// aniversário), montadas pelo useAvisosNovos no App.
export function NotificationBell({ appUser, leads, handoffLeads, cancelamentos, avisosNovos = {}, seenIds, lastSeenReferralsAt, onMarkAllSeen, onOpenArticle }) {
  const [open, setOpen] = useState(false);

  const { news, referrals, handoffs, cancelamentos: querCancelar, parcelas, metas, aniversarios, vendasTrocadas, catraca, idsNovos, unreadCount } = useMemo(
    () => buildNotificationFeed({
      announcements: ANNOUNCEMENTS, appUser, leads, handoffLeads, cancelamentos, seenIds, lastSeenReferralsAt, now: new Date(),
      parcelas: avisosNovos.parcelas, metasBatidas: avisosNovos.metasBatidas, aniversarios: avisosNovos.aniversarios, vendasTrocadas: avisosNovos.vendasTrocadas, catraca: avisosNovos.catraca,
    }),
    [appUser, leads, handoffLeads, cancelamentos, seenIds, lastSeenReferralsAt, avisosNovos.parcelas, avisosNovos.metasBatidas, avisosNovos.aniversarios, avisosNovos.vendasTrocadas, avisosNovos.catraca]
  );

  const vazio = news.length === 0 && referrals.length === 0 && handoffs.length === 0 && querCancelar.length === 0
    && parcelas.length === 0 && metas.length === 0 && aniversarios.length === 0 && vendasTrocadas.length === 0 && catraca.length === 0;

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          title="Novidades e avisos"
          aria-label={unreadCount > 0 ? `Novidades e avisos, ${unreadCount} sem ler` : 'Novidades e avisos'}
          className={cn(
            'relative size-9 grid place-items-center rounded-xl transition text-slate-500 dark:text-neutral-400',
            'hover:bg-gray-100 dark:hover:bg-neutral-800',
            open && 'bg-gray-100 dark:bg-neutral-800 text-slate-700 dark:text-neutral-200'
          )}
        >
          <Bell className="size-5" />
          {unreadCount > 0 && (
            <span className="absolute top-1 right-1 min-w-[16px] h-4 px-1 rounded-full bg-accent-500 text-white text-[9.5px] font-bold grid place-items-center num ring-2 ring-white dark:ring-neutral-900">
              {unreadCount > 9 ? '9+' : unreadCount}
            </span>
          )}
        </button>
      </PopoverTrigger>

      <PopoverContent
        align="end"
        sideOffset={8}
        className="w-[min(22rem,calc(100vw-1.5rem))] p-0 rounded-2xl border-slate-200 dark:border-white/[0.08] shadow-[0_20px_48px_-14px_rgba(2,6,23,.3)] overflow-hidden"
      >
        <div className="flex items-center justify-between gap-3 px-3.5 py-2.5 border-b border-slate-100 dark:border-white/[0.06]">
          <span className="font-display text-[13.5px] font-bold tracking-tight">Novidades e avisos</span>
          {unreadCount > 0 && (
            <button
              type="button"
              onClick={() => onMarkAllSeen?.(idsNovos)}
              className="text-[11px] font-semibold text-brand-600 dark:text-brand-300 hover:underline"
            >
              Marcar tudo como lido
            </button>
          )}
        </div>

        <div className="max-h-[min(26rem,60vh)] overflow-y-auto custom-scrollbar">
          {vazio && (
            <p className="px-3.5 py-8 text-center text-[12.5px] text-slate-500 dark:text-slate-400">
              {emptyBellText(appUser)}
            </p>
          )}

          {catraca.length > 0 && <GroupLabel>Catraca</GroupLabel>}
          {catraca.map((c) => (
            <NotificationRow
              key={c.id}
              icon={<PlugZap size={15} />}
              tone="bg-rose-50 text-rose-600 dark:bg-rose-500/12 dark:text-rose-300"
              title={c.titulo}
              subtitle={c.subtitulo}
              time={relTime(c.at)}
              unread={c.unread}
              href={c.href}
              onNavigate={() => setOpen(false)}
            />
          ))}

          {vendasTrocadas.length > 0 && <GroupLabel>Vendas registradas para outra pessoa</GroupLabel>}
          {vendasTrocadas.map((v) => (
            <NotificationRow
              key={v.id}
              icon={<ArrowLeftRight size={15} />}
              tone="bg-amber-50 text-amber-700 dark:bg-amber-500/12 dark:text-amber-300"
              title={`A venda de ${v.nome} foi registrada para ${v.para}`}
              subtitle={v.motivo ? `Motivo: ${v.motivo}` : null}
              time={relTime(v.at)}
              unread={v.unread}
              href={v.href}
              onNavigate={() => setOpen(false)}
            />
          ))}

          {parcelas.length > 0 && <GroupLabel>Parcelas vencidas</GroupLabel>}
          {parcelas.map((p) => (
            <NotificationRow
              key={p.id}
              icon={<Wallet size={15} />}
              tone="bg-rose-50 text-rose-600 dark:bg-rose-500/12 dark:text-rose-300"
              title={`${p.nome}: ${p.rotulo}`}
              subtitle={`${fmtBRL((p.valorCentavos || 0) / 100)}, venceu em ${p.vencimento.split('-').reverse().join('/')}`}
              time={relTime(p.at)}
              unread={p.unread}
              href={p.href}
              onNavigate={() => setOpen(false)}
            />
          ))}

          {metas.length > 0 && <GroupLabel>Metas batidas</GroupLabel>}
          {metas.map((m) => (
            <NotificationRow
              key={m.id}
              icon={<Trophy size={15} />}
              tone="bg-emerald-50 text-emerald-600 dark:bg-emerald-500/12 dark:text-emerald-300"
              title={tituloDaMetaBatida(m)}
              time={m.at ? relTime(m.at) : null}
              unread={m.unread}
              href={m.href}
              onNavigate={() => setOpen(false)}
            />
          ))}

          {aniversarios.length > 0 && <GroupLabel>Aniversários hoje</GroupLabel>}
          {aniversarios.map((a) => (
            <NotificationRow
              key={a.id}
              icon={<Cake size={15} />}
              tone="bg-violet-50 text-violet-600 dark:bg-violet-500/12 dark:text-violet-300"
              title={`${a.nome} faz aniversário hoje`}
              subtitle={a.idade ? `${a.idade} anos` : null}
              unread={a.unread}
              href={a.href}
              onNavigate={() => setOpen(false)}
            />
          ))}

          {news.length > 0 && <GroupLabel>Novidades do sistema</GroupLabel>}
          {news.map((n) => (
            <NotificationRow
              key={n.id}
              icon={<Sparkles size={15} />}
              tone="bg-indigo-50 text-indigo-600 dark:bg-indigo-500/12 dark:text-indigo-300"
              title={n.title}
              subtitle={n.summary}
              time={n.at ? relTime(n.at) : null}
              unread={n.unread}
              action={n.articleId ? 'Ver como funciona' : null}
              onClick={() => {
                setOpen(false);
                if (n.articleId) onOpenArticle?.(n.articleId);
              }}
            />
          ))}

          {querCancelar.length > 0 && <GroupLabel>Querem cancelar</GroupLabel>}
          {querCancelar.map((c) => (
            <NotificationRow
              key={`qc-${c.id}`}
              icon={<UserX size={15} />}
              tone="bg-rose-50 text-rose-600 dark:bg-rose-500/12 dark:text-rose-300"
              title={c.name}
              subtitle={c.por ? `Contou a ${c.por} que quer cancelar.` : 'Disse que quer cancelar.'}
              time={relTime(c.at)}
              unread={c.unread}
              leadId={c.id}
              onNavigate={() => setOpen(false)}
            />
          ))}

          {handoffs.length > 0 && <GroupLabel>Passaram para você</GroupLabel>}
          {handoffs.map((h) => (
            <NotificationRow
              key={h.id}
              icon={<UserRoundPlus size={15} />}
              tone="bg-brand-50 text-brand-600 dark:bg-brand-500/12 dark:text-brand-300"
              title={`${h.name} é sua responsabilidade agora`}
              subtitle={[h.byName ? `Passado por ${h.byName}` : null, h.isClient ? 'Aluno' : null]
                .filter(Boolean).join(' · ') || null}
              time={relTime(h.at)}
              unread={h.unread}
              action="Abrir ficha"
              leadId={h.id}
              onNavigate={() => setOpen(false)}
            />
          ))}

          {referrals.length > 0 && <GroupLabel>Indicações que chegaram pelo link</GroupLabel>}
          {referrals.map((r) => (
            <NotificationRow
              key={r.id}
              icon={<Handshake size={15} />}
              tone="bg-emerald-50 text-emerald-600 dark:bg-emerald-500/12 dark:text-emerald-300"
              title={`${r.name} entrou por indicação`}
              subtitle={[r.referredByName ? `Indicado por ${r.referredByName}` : null, r.modalidade]
                .filter(Boolean).join(' · ') || null}
              time={relTime(r.at)}
              unread={r.unread}
              leadId={r.id}
              onNavigate={() => setOpen(false)}
            />
          ))}
        </div>

        {referrals.length > 0 && (
          <div className="border-t border-slate-100 dark:border-white/[0.06] py-2 text-center text-[11px] text-slate-500 dark:text-slate-400">
            {isGestor(appUser) ? 'Você vê as indicações da academia' : 'Você vê as indicações da sua carteira'}
          </div>
        )}
      </PopoverContent>
    </Popover>
  );
}

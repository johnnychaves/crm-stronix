import { useEffect, useRef, useState } from 'react';
import { Calendar, Check, MessageCircle, Pencil, Phone, RefreshCw } from 'lucide-react';
import { appendQuickText, EMPTY_DRAFTS, QUICK_TEXTS } from '../../lib/quickTexts.js';
import { cn } from '../../lib/utils.js';
import { Avatar } from '../ui/Avatar.jsx';
import { Btn } from '../ui/Btn.jsx';
import { StronizapMark } from '../brand/StronizapMark.jsx';

// O compositor da ficha (desenho A2). Fechado, é uma linha: "Registrar o que
// aconteceu com Rafael", com um ícone para cada modo. Aberto, mostra os modos em
// botões coloridos e, embaixo, o que o modo pede: uma caixa de texto (Anotação,
// WhatsApp, Ligação) ou o assistente (Mudar fase, Agendar), que a ficha entrega
// pelas funções renderStatus e renderSchedule.
//
// Quem guarda se está aberto e em que modo é a ficha (open, mode, onOpen,
// onClose), porque os gravadores que fecham o compositor depois de gravar moram
// lá. Os rascunhos de cada modo (drafts, onDrafts) também moram na ficha: a aba
// Linha do tempo desmonta o compositor quando a pessoa vai a outra aba, e o texto
// digitado não pode ir junto. O compositor guarda só a dica de campo vazio. O
// texto de um modo nunca vai para outro, e fechar com texto digitado pergunta
// antes de descartar.
//
// onSubmitText(mode, text) devolve uma promessa de true quando gravou. Só então
// a caixa do modo esvazia. onGoto(id), quando existe, liga o "Ver no histórico"
// da faixa do último registro, que leva a ficha até o evento.

const MODES = [
  { id: 'note', label: 'Anotação', Icon: Pencil, color: 'ink' },
  // O modo de mensagem é o Conversar (pedido do Johnny, 27/11/2026): a mesma
  // mensagem sai pelo WhatsApp ou chega pronta na caixa do Stronizap.
  { id: 'whatsapp', label: 'Conversar', Icon: MessageCircle, color: 'green' },
  { id: 'call', label: 'Ligação', Icon: Phone, color: 'brand' },
  { id: 'status', label: 'Mudar fase', Icon: RefreshCw, color: 'amber' },
  { id: 'schedule', label: 'Agendar', Icon: Calendar, color: 'violet' },
];

// Classes escritas por extenso, porque o Tailwind não enxerga nome montado.
const COLOR = {
  // A Anotação inverte no escuro (fundo claro e texto tinta), como o filtro do registro.
  ink: { on: 'border-[#0E1A40] bg-[#0E1A40] text-white dark:border-white dark:bg-white dark:text-[#0E1A40]', onTile: 'bg-white/20 text-white dark:bg-[#0E1A40]/10 dark:text-[#0E1A40]', tile: 'bg-[#0E1A40]/10 text-[#0E1A40] dark:bg-white/10 dark:text-white', hover: 'hover:border-[#0E1A40]/40 hover:bg-[#0E1A40]/5 dark:hover:border-white/40 dark:hover:bg-white/5' },
  green: { on: 'border-emerald-700 bg-emerald-700 text-white', tile: 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300', hover: 'hover:border-emerald-500/45 hover:bg-emerald-500/5' },
  brand: { on: 'border-brand-600 bg-brand-600 text-white', tile: 'bg-brand-500/12 text-brand-700 dark:text-brand-300', hover: 'hover:border-brand-500/45 hover:bg-brand-500/5' },
  amber: { on: 'border-amber-700 bg-amber-700 text-white', tile: 'bg-amber-500/12 text-amber-700 dark:text-amber-300', hover: 'hover:border-amber-500/45 hover:bg-amber-500/5' },
  violet: { on: 'border-violet-600 bg-violet-600 text-white', tile: 'bg-violet-500/12 text-violet-700 dark:text-violet-300', hover: 'hover:border-violet-500/45 hover:bg-violet-500/5' },
};

const TEXT_MODES = {
  note: { label: 'Anotação', keys: 'Ctrl e Enter registram', placeholder: () => 'O que aconteceu na conversa? Registre o que ajuda no próximo contato.', submit: 'Registrar anotação', empty: 'Escreva a anotação antes de registrar.' },
  // Menor de idade: a mensagem vai para o responsável (contactOf), então o
  // placeholder usa o nome dele (whatsappName), e não o do aluno.
  whatsapp: { label: 'Mensagem', keys: 'Ctrl e Enter enviam', placeholder: (first, waName) => `Mensagem para ${waName || first}`, submit: 'Enviar pelo WhatsApp', empty: 'Escreva a mensagem antes de enviar.' },
  call: { label: 'Ligação', keys: 'Ctrl e Enter registram', placeholder: () => 'Resumo da ligação e o que combinaram.', submit: 'Registrar ligação', empty: 'Resuma a ligação antes de registrar.' },
};
const LAST_ICON = { Anotação: Pencil, WhatsApp: MessageCircle, Ligação: Phone };
const dm = (d) => d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });

export function ProfileComposer({
  open, mode, onOpen, onClose,
  drafts = EMPTY_DRAFTS, onDrafts,
  appUser, firstName, whatsappName = null, lastText = null, onGoto = null, stronizapOn = false,
  // Sempre aberto (desenho B da ficha, 27/11/2026): sem a linha fechada, com
  // os modos em botões menores, e a caixa só pega o foco quando a pessoa troca
  // de modo, nunca ao abrir a ficha.
  alwaysOpen = false,
  canMudarFase = true, loading = false,
  onSubmitText, renderStatus, renderSchedule,
}) {
  // Por onde a mensagem do Conversar sai. Sem o Stronizap conectado na
  // academia, a opção dele aparece apagada e o envio é sempre pelo WhatsApp.
  const [viaEscolhida, setVia] = useState('whatsapp');
  const via = stronizapOn ? viaEscolhida : 'whatsapp';

  // A dica de campo vazio é de um modo só: trocar de modo a esconde.
  const [hintState, setHintState] = useState({ mode: null, text: '' });
  const hint = hintState.mode === mode ? hintState.text : '';
  const setHint = (text) => setHintState({ mode, text });

  // Ao fechar (Cancelar, registro feito, assistente concluído ou cancelado), o
  // que tinha o foco sai da tela e ele cairia no body: volta para a linha
  // fechada. Com o foco em outro lugar da tela, ele fica onde está.
  const lineRef = useRef(null);
  const wasOpen = useRef(open);
  useEffect(() => {
    const a = document.activeElement;
    if (wasOpen.current && !open && (!a || a === document.body)) lineRef.current?.focus();
    wasOpen.current = open;
  }, [open]);

  const textRef = useRef(null);
  const modoAntes = useRef(mode);
  useEffect(() => {
    if (alwaysOpen && modoAntes.current !== mode && TEXT_MODES[mode]) textRef.current?.focus();
    modoAntes.current = mode;
  }, [alwaysOpen, mode]);

  const modes = MODES.filter((m) => m.id !== 'status' || canMudarFase);
  const textMode = TEXT_MODES[mode];
  const draft = drafts[mode] ?? '';
  const dirty = Object.values(drafts).some((v) => v.trim());

  // onDrafts aceita o valor ou uma função (é o setState da ficha), e a gravação
  // assíncrona usa a função para não regravar um rascunho velho.
  const setDraft = (value) => { onDrafts((d) => ({ ...d, [mode]: value })); setHint(''); };
  const tryClose = () => {
    if (loading) return;
    if (dirty && !window.confirm('Descartar o texto digitado?')) return;
    onDrafts(EMPTY_DRAFTS);
    setHint('');
    onClose();
  };
  // Gravação em andamento neste compositor: o botão fica desligado pelo
  // `loading`, e esta trava segura o Ctrl e Enter repetido antes de a ficha
  // redesenhar.
  const sending = useRef(false);
  const submit = async () => {
    if (loading || sending.current) return;
    const sent = draft;
    const text = sent.trim();
    // O espaço invisível muda o texto, para o leitor de tela ler o aviso de novo
    // na segunda tentativa vazia.
    if (!text) { setHint(hint === textMode.empty ? `${textMode.empty}\u00a0` : textMode.empty); return; }
    sending.current = true;
    try {
      const ok = await (mode === 'whatsapp' ? onSubmitText(mode, text, { via }) : onSubmitText(mode, text));
      // Só esvazia o rascunho que ainda é o texto enviado: o que a pessoa
      // escreveu depois, com a rede lenta, fica.
      if (ok) { onDrafts((d) => (d[mode] === sent ? { ...d, [mode]: '' } : d)); setHint(''); }
    } finally {
      sending.current = false;
    }
  };

  if (!open && !alwaysOpen) {
    return (
      <section
        aria-label="Registrar"
        className="flex items-center gap-2 rounded-2xl border border-border bg-card py-2.5 pl-4 pr-3 shadow-card transition hover:border-brand-200 focus-within:border-brand-300"
      >
        <Avatar name={appUser?.name || 'Você'} size={30} />
        <button
          ref={lineRef}
          type="button"
          onClick={() => onOpen('note')}
          className="min-w-0 flex-1 rounded-lg py-1.5 text-left text-[14.5px] text-muted-foreground focus-visible:outline-none focus-visible:anel-foco"
        >
          Registrar o que aconteceu com {firstName}
        </button>
        <div className="flex gap-1">
          {modes.map((m) => (
            <button
              key={m.id}
              type="button"
              title={m.label}
              onClick={() => onOpen(m.id)}
              className="grid size-8 place-items-center rounded-[9px] bg-slate-100 text-muted-foreground transition hover:bg-slate-200 hover:text-foreground focus-visible:outline-none focus-visible:anel-foco dark:bg-white/[0.06] dark:hover:bg-white/[0.1]"
            >
              <m.Icon size={15} aria-hidden="true" />
              <span className="sr-only">{m.label}</span>
            </button>
          ))}
        </div>
      </section>
    );
  }

  const LastIcon = lastText ? (LAST_ICON[lastText.label] || Pencil) : null;
  return (
    <section aria-label="Registrar" className="rounded-2xl border border-border bg-card p-[18px] shadow-card">
      <div role="group" aria-label="Tipo de registro" className={alwaysOpen ? 'flex flex-wrap gap-1.5' : cn('grid grid-cols-2 gap-2.5 sm:grid-cols-3', modes.length === 4 ? 'lg:grid-cols-4' : 'lg:grid-cols-5')}>
        {modes.map((m) => {
          const on = mode === m.id;
          const c = COLOR[m.color];
          return (
            <button
              key={m.id}
              type="button"
              aria-pressed={on}
              // aria-disabled, e não disabled: o botão desligado soltava o foco no body.
              aria-disabled={loading || undefined}
              onClick={() => { if (!loading) onOpen(m.id); }}
              className={cn(
                alwaysOpen
                  ? 'flex h-10 items-center gap-2 whitespace-nowrap rounded-xl border px-2.5 pr-3 text-[13.5px] font-semibold transition aria-disabled:cursor-not-allowed aria-disabled:opacity-60'
                  : 'flex h-[50px] items-center gap-2.5 whitespace-nowrap rounded-[15px] border px-3 text-[14.5px] font-semibold transition aria-disabled:cursor-not-allowed aria-disabled:opacity-60',
                'focus-visible:outline-none focus-visible:anel-foco focus-visible:ring-offset-2 focus-visible:ring-offset-background',
                on ? cn(c.on, 'shadow-card') : cn('border-border bg-card text-slate-700 dark:text-slate-200', c.hover)
              )}
            >
              <span className={cn('grid flex-none place-items-center', alwaysOpen ? 'size-6 rounded-[8px]' : 'size-8 rounded-[11px]', on ? (c.onTile || 'bg-white/20 text-white') : c.tile)}>
                <m.Icon size={alwaysOpen ? 14 : 17} aria-hidden="true" />
              </span>
              {m.label}
            </button>
          );
        })}
      </div>

      <div className="mt-4">
        {mode === 'status' && canMudarFase && renderStatus()}
        {mode === 'schedule' && renderSchedule()}
        {textMode && (
          <>
            {lastText && (
              <div className="mb-3 flex items-start gap-2.5 rounded-xl border border-border bg-slate-50 px-3 py-2.5 text-[13px] dark:bg-white/[0.02]">
                <LastIcon size={15} className="mt-0.5 flex-none text-slate-400" aria-hidden="true" />
                <p className="line-clamp-2 min-w-0 flex-1 leading-[1.45]">
                  <span className="text-muted-foreground">{lastText.label}, {dm(lastText.date)}:</span> {lastText.text}
                </p>
                {onGoto && (
                  <button
                    type="button"
                    onClick={() => onGoto(lastText.id)}
                    className="-my-1 inline-flex h-6 flex-none items-center rounded px-1 text-[12.5px] font-semibold text-brand-700 hover:underline focus-visible:outline-none focus-visible:anel-foco dark:text-brand-300"
                  >
                    Ver no histórico
                  </button>
                )}
              </div>
            )}
            {mode === 'whatsapp' && (
              <div role="group" aria-label="Enviar por" className="mb-2.5 flex flex-wrap items-center gap-1.5">
                <span className="mr-1 text-[12.5px] text-muted-foreground">Enviar por</span>
                {[
                  { id: 'whatsapp', label: 'WhatsApp', icon: <MessageCircle size={14} aria-hidden="true" /> },
                  { id: 'stronizap', label: 'Stronizap', icon: <StronizapMark size={14} /> },
                ].map((o) => {
                  const off = o.id === 'stronizap' && !stronizapOn;
                  const on = via === o.id;
                  return (
                    <button
                      key={o.id}
                      type="button"
                      aria-pressed={on}
                      disabled={off}
                      aria-disabled={loading || undefined}
                      title={off ? 'A academia ainda não conectou o Stronizap' : undefined}
                      onClick={() => { if (!loading) setVia(o.id); }}
                      className={cn(
                        'inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-[12.5px] font-semibold transition focus-visible:outline-none focus-visible:anel-foco',
                        on ? 'border-emerald-600 bg-emerald-500/10 text-emerald-800 dark:text-emerald-200' : 'border-border bg-card hover:border-emerald-500/45',
                        off && 'cursor-not-allowed opacity-50 grayscale',
                      )}
                    >
                      {o.icon}{o.label}
                    </button>
                  );
                })}
                {!stronizapOn && <span className="text-[12px] text-muted-foreground">A academia ainda não conectou o Stronizap.</span>}
                {via === 'stronizap' && <span className="text-[12px] text-muted-foreground">A mensagem chega pronta na caixa do Stronizap. Você confere e envia por lá.</span>}
              </div>
            )}
            <label htmlFor="composer-text" className="sr-only">{textMode.label}</label>
            <textarea
              id="composer-text"
              ref={textRef}
              autoFocus={!alwaysOpen}
              rows={4}
              readOnly={loading}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); submit(); } }}
              placeholder={textMode.placeholder(firstName, whatsappName)}
              className="block min-h-[112px] w-full resize-y rounded-[14px] border border-border bg-slate-50 px-[15px] py-[13px] text-[14.5px] leading-[1.55] outline-none transition placeholder:text-slate-500 focus:border-brand-500 focus:bg-card focus-visible:anel-foco dark:bg-white/[0.03]"
            />
            {QUICK_TEXTS[mode] && (
              <div role="group" aria-label="Atalhos de texto" className="mt-2.5 flex flex-wrap gap-1.5">
                {QUICK_TEXTS[mode].map((q) => (
                  <button
                    key={q}
                    type="button"
                    aria-disabled={loading || undefined}
                    onClick={() => { if (!loading) setDraft(appendQuickText(draft, q)); }}
                    className="h-7 rounded-full border border-border bg-card px-3 text-[12.5px] transition aria-disabled:cursor-not-allowed aria-disabled:opacity-60 hover:border-brand-200 hover:bg-brand-50 hover:text-brand-700 focus-visible:outline-none focus-visible:anel-foco dark:hover:bg-brand-500/10 dark:hover:text-brand-300"
                  >
                    {q}
                  </button>
                ))}
              </div>
            )}
            <div role="status" className="mt-1.5 min-h-[18px] text-[12.5px] text-rose-700 dark:text-rose-300">{hint}</div>
            <div className="mt-2 flex items-center gap-2.5">
              <span className="flex min-w-0 flex-1 items-center gap-2 text-[12.5px] text-muted-foreground">
                <Avatar name={appUser?.name || 'Você'} size={22} />
                <span className="truncate">Registrando como {appUser?.name || 'você'}</span>
              </span>
              <span className="hidden text-[12px] text-muted-foreground sm:inline">{textMode.keys}</span>
              {/* Sempre aberto, não há o que fechar: o botão só aparece com texto, para descartar. */}
              {(!alwaysOpen || dirty) && <Btn kind="soft" onClick={tryClose} aria-disabled={loading || undefined}>{alwaysOpen ? 'Descartar' : 'Cancelar'}</Btn>}
              <Btn kind="brand" icon={<Check size={13} />} onClick={submit} aria-disabled={loading || undefined}>{mode === 'whatsapp' && via === 'stronizap' ? 'Abrir no Stronizap' : textMode.submit}</Btn>
            </div>
          </>
        )}
      </div>
    </section>
  );
}

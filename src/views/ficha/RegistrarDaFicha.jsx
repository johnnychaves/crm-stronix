// O "Registrar" da Linha do tempo, no visual da STRONIX Gestão: uma caixa só,
// com os modos em pílulas embaixo do texto. O Agendar e o Mudar fase abrem em
// janela (AgendarDaFicha e MudarFaseDaFicha). As regras do rascunho e da gravação moram no useCompositor, as mesmas da outra ficha.
import { MessageCircle, Phone, RefreshCw, StickyNote, CalendarPlus } from 'lucide-react';
import { StronizapMark } from '../../components/brand/StronizapMark.jsx';
import { Button } from '../../components/gestao/button.jsx';
import { Textarea } from '../../components/gestao/textarea.jsx';
import { useCompositor } from '../../hooks/useCompositor.js';
import { usePerguntaDeDescartar } from './perguntaDeDescartar.jsx';
import { appendQuickText, QUICK_TEXTS } from '../../lib/quickTexts.js';
import { cn } from '../../lib/utils.js';

const MODOS = [
  { id: 'note', nome: 'Anotação', Icone: StickyNote },
  { id: 'whatsapp', nome: 'Mensagem', Icone: MessageCircle },
  { id: 'call', nome: 'Ligação', Icone: Phone },
  { id: 'schedule', nome: 'Agendar', Icone: CalendarPlus },
  { id: 'status', nome: 'Mudar fase', Icone: RefreshCw },
];
const DICA = {
  note: (nome) => `O que aconteceu com ${nome}?`,
  whatsapp: (nome) => `Mensagem para ${nome}`,
  call: () => 'Resumo da ligação e o que combinaram',
};
const dm = (d) => d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });

const Pilula = ({ ligada, className, ...props }) => (
  <Button
    type="button"
    variant="ghost"
    aria-pressed={ligada}
    className={cn('rounded-full px-3 text-[14px] pointer-coarse:min-h-11', ligada ? 'bg-background shadow-sm hover:bg-background dark:bg-secondary' : 'text-muted-foreground', className)}
    {...props}
  />
);

export function RegistrarDaFicha({
  mode, onOpen, onClose, drafts, onDrafts, firstName, whatsappName = null, lastText = null, onGoto, stronizapOn = false,
  canMudarFase = true, loading = false, onSubmitText,
}) {
  const { perguntar, pergunta } = usePerguntaDeDescartar();
  const { via, setVia, hint, textRef, textMode, draft, dirty, setDraft, tryClose, submit } = useCompositor({
    open: true, mode, onClose, drafts, onDrafts, stronizapOn, alwaysOpen: true, loading, onSubmitText,
    // Descartar tira o próprio botão da tela: o foco vai para a caixa de texto.
    perguntar: (titulo, sim) => perguntar(titulo, () => { sim(); textRef.current?.focus(); }, () => textRef.current?.focus()),
  });
  const modos = MODOS.filter((m) => m.id !== 'status' || canMudarFase);
  const pelaCaixa = mode === 'whatsapp' && via === 'stronizap';
  const enviar = mode === 'whatsapp' ? (pelaCaixa ? 'Abrir no Stronizap' : 'Enviar') : 'Registrar';

  return (
    <section aria-label="Registrar" className="rounded-3xl bg-muted p-2">
      {textMode && (
        <>
          {lastText && (
            <p className="flex items-baseline gap-3 px-3 pt-2 text-[13px] text-muted-foreground">
              <span className="min-w-0 truncate" title={lastText.text}>{lastText.label}, {dm(lastText.date)}: {lastText.text}</span>
              <button type="button" onClick={() => onGoto(lastText.id)} className="ml-auto shrink-0 rounded font-medium text-foreground underline-offset-4 outline-none hover:underline focus-visible:anel-foco">
                Ver no histórico
              </button>
            </p>
          )}
          <label htmlFor="composer-text" className="sr-only">{textMode.label}</label>
          <Textarea
            id="composer-text"
            ref={textRef}
            readOnly={loading}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); submit(); } }}
            placeholder={DICA[mode](mode === 'whatsapp' ? whatsappName || firstName : firstName)}
            className="min-h-16 resize-none border-0 bg-transparent px-3 pt-2 text-[15px] shadow-none md:text-[15px] dark:bg-transparent"
          />
          {QUICK_TEXTS[mode] && (
            <div role="group" aria-label="Textos prontos" className="flex flex-wrap gap-x-4 gap-y-1 px-3 pb-2">
              {QUICK_TEXTS[mode].map((q) => (
                <button
                  key={q}
                  type="button"
                  aria-disabled={loading || undefined}
                  onClick={() => { if (!loading) setDraft(appendQuickText(draft, q)); }}
                  className="rounded py-0.5 text-[13px] text-muted-foreground outline-none hover:text-foreground focus-visible:anel-foco pointer-coarse:min-h-11"
                >
                  {q}
                </button>
              ))}
            </div>
          )}
          {mode === 'whatsapp' && (
            <div role="group" aria-label="Enviar por" className="flex flex-wrap items-center gap-1 px-2 pb-2">
              <Pilula ligada={via === 'whatsapp'} size="sm" aria-disabled={loading || undefined} onClick={() => { if (!loading) setVia('whatsapp'); }}>
                <MessageCircle aria-hidden="true" /> WhatsApp
              </Pilula>
              <Pilula
                ligada={via === 'stronizap'} size="sm" disabled={!stronizapOn} aria-disabled={loading || undefined}
                onClick={() => { if (!loading) setVia('stronizap'); }}
              >
                <StronizapMark size={14} /> Stronizap
              </Pilula>
              {!stronizapOn && <span className="px-1 text-[13px] text-muted-foreground">A academia ainda não conectou o Stronizap.</span>}
              {pelaCaixa && <span className="px-1 text-[13px] text-muted-foreground">Você confere e envia por lá.</span>}
            </div>
          )}
          <p role="status" className={cn('px-3 text-[13px] text-grave-texto', hint && 'pb-2')}>{hint}</p>
        </>
      )}
      <div className="flex flex-wrap items-center gap-1">
        <div role="group" aria-label="Tipo de registro" className="flex flex-wrap items-center gap-1">
          {modos.map((m) => (
            <Pilula key={m.id} ligada={mode === m.id} aria-disabled={loading || undefined} onClick={() => { if (!loading) onOpen(m.id); }}>
              <m.Icone aria-hidden="true" /> {m.nome}
            </Pilula>
          ))}
        </div>
        {textMode && (
          <div className="ml-auto flex items-center gap-1">
            {dirty && <Button type="button" variant="ghost" className="rounded-full pointer-coarse:min-h-11" onClick={tryClose} aria-disabled={loading || undefined}>Descartar</Button>}
            <Button type="button" className="rounded-full px-4 pointer-coarse:min-h-11" onClick={submit} aria-disabled={loading || undefined} aria-keyshortcuts="Control+Enter">{enviar}</Button>
          </div>
        )}
      </div>
      {pergunta}
    </section>
  );
}

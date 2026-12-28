import { useRef } from 'react';
import { Upload } from 'lucide-react';
import { appId } from '../../lib/firebase.js';
import { useMarcaDaAcademia } from '../../hooks/useMarcaDaAcademia.js';
import { Button } from '../../components/ui/button.jsx';
import { cn } from '@/lib/utils';
import { LOGO_SLOTS, LOGO_TYPES } from '../../lib/gymBranding.js';
import { readableOn } from '../../lib/accentColor.js';
import { PreviaDoConvite } from '../../components/profile/PreviaDoConvite.jsx';

// "Identidade visual" do Perfil da academia (desenho A, escolhido pelo Johnny em
// 01/12/2026): o logo para fundo escuro, o logo para fundo claro (opcional) e a cor
// de destaque, com a prévia do topo do link de indicação ao lado. Tem o próprio
// Salvar: o arquivo sobe para o Storage da academia e a ação updateBranding do
// api/asaas.js grava a URL. As regras do que vale moram em lib/gymBranding.js.

const SLOTS = {
  dark: {
    title: 'Logo para fundo escuro',
    hint: 'Vai no topo do link de indicação e da pesquisa dos alunos, que têm fundo preto. É o logo principal.',
    box: 'bg-[#0E0E0D] border-[#4B4C46] text-[#A9A9A4]',
    empty: 'Enviar logo (fundo preto)',
  },
  light: {
    title: 'Logo para fundo claro',
    optional: true,
    hint: 'Para as telas de fundo branco. Sem ele, usamos o logo principal.',
    box: 'bg-white border-slate-300 text-slate-400',
    empty: 'Enviar logo (fundo branco)',
  },
};

const SWATCHES = [
  ['#EA5636', 'Laranja'], ['#2B59FF', 'Azul'], ['#178F7A', 'Verde'],
  ['#7C3AED', 'Roxo'], ['#E11D48', 'Vermelho'], ['#F5B301', 'Amarelo'],
];

function LogoSlot({ slot, src, busy, error, onPick, onRemove, canRemove, removeLabel }) {
  const cfg = SLOTS[slot];
  const input = useRef(null);
  const open = () => input.current?.click();
  return (
    <div>
      <p className="text-[13px] font-semibold">
        {cfg.title}{cfg.optional && <span className="font-normal text-muted-foreground"> (opcional)</span>}
      </p>
      <p className="mt-0.5 text-[12.5px] text-muted-foreground">{cfg.hint}</p>
      {/* O quadro aceita o clique do mouse; o teclado e o leitor de tela usam o botão logo abaixo. */}
      <div
        onClick={open}
        className={cn(
          'relative mt-2 grid h-[104px] cursor-pointer place-items-center overflow-hidden rounded-[14px] border-[1.5px]',
          cfg.box, src ? 'border-solid' : 'border-dashed',
        )}
      >
        {src
          ? <img src={src} alt={cfg.title} className="relative max-h-14 max-w-[78%] object-contain" />
          : <span className="relative grid justify-items-center gap-1 px-3 text-[12.5px]"><Upload className="size-[22px]" aria-hidden="true" />{busy ? 'Preparando o logo…' : cfg.empty}</span>}
      </div>
      <input
        ref={input} type="file" hidden accept={LOGO_TYPES.join(',')} tabIndex={-1}
        onChange={(e) => onPick(slot, e)}
      />
      <div className="mt-2.5 flex flex-wrap items-center gap-2">
        <Button type="button" variant="outline" className="h-11 px-4" onClick={open}>
          {src ? 'Trocar logo' : 'Enviar logo'}
        </Button>
        <Button type="button" variant="outline" className="h-11 px-4" disabled={!canRemove} onClick={() => onRemove(slot)}>
          {removeLabel}
        </Button>
      </div>
      <p className="mt-2 text-[12.5px] text-muted-foreground">PNG ou WebP, até 5 MB. O fundo transparente fica melhor.</p>
      {/* Sempre montada, vazia quando está tudo certo: região viva que nasce com o texto não é anunciada. */}
      <p role="status" className="mt-1 min-h-[1.25em] text-[12.5px] font-medium text-rose-700 dark:text-rose-300">{error}</p>
    </div>
  );
}

function GymBrandingCard({ initial = {}, name = 'Sua academia' }) {
  const {
    hex, setHex, hexInvalid, accent, busy, slotError, status, canSave, novo, shown, logo, pick, remove, save,
  } = useMarcaDaAcademia(initial);

  const inkNote = accent
    ? `Texto do botão: ${readableOn(accent) === '#FFFFFF' ? 'branco' : 'escuro'}, para ler bem sobre esta cor.`
    : 'Sem cor, vale o azul do Stronilead.';

  return (
    <section aria-labelledby="gym-branding-title" className="@container rounded-2xl border border-border bg-card shadow-card">
      <div className="grid gap-6 p-5 @3xl:grid-cols-[minmax(0,1fr)_360px]">
        <div className="min-w-0 space-y-5">
          <div>
            <h3 id="gym-branding-title" className="font-display text-[16px] font-bold tracking-tight">Identidade visual</h3>
            <p className="mt-0.5 text-[13px] text-muted-foreground">O logo e a cor aparecem no link de indicação e na pesquisa de NPS que o aluno abre no celular.</p>
          </div>

          {LOGO_SLOTS.map((slot) => (
            <div key={slot} className="border-t border-border pt-4">
              <LogoSlot
                slot={slot} src={shown(slot)} busy={busy === slot} error={slotError[slot]}
                onPick={pick} onRemove={remove}
                canRemove={!!shown(slot) && busy !== 'save'}
                removeLabel={novo(slot) ? 'Descartar o novo' : 'Remover'}
              />
            </div>
          ))}

          <div className="border-t border-border pt-4">
            <p className="text-[13px] font-semibold">Cor de destaque</p>
            <p className="mt-0.5 text-[12.5px] text-muted-foreground">Cor do botão e da barra de progresso.</p>
            <div className="mt-2.5 flex flex-wrap items-center gap-2.5">
              <input
                type="color" aria-label="Escolher a cor" value={(accent || '#2B59FF').toLowerCase()}
                onChange={(e) => setHex(e.target.value.toUpperCase())}
                className="size-11 cursor-pointer rounded-xl border border-border bg-background p-[3px] outline-none focus-visible:anel-foco"
              />
              <input
                type="text" aria-label="Cor em hexadecimal" maxLength={7} spellCheck={false} autoComplete="off"
                placeholder="#EA5636" value={hex} onChange={(e) => setHex(e.target.value.toUpperCase())}
                aria-invalid={hexInvalid || undefined} aria-describedby="gym-branding-hex"
                className="h-11 w-[116px] rounded-xl border border-border bg-background px-3 font-display text-[14px] font-semibold tracking-wide outline-none focus-visible:anel-foco aria-invalid:border-rose-500"
              />
              <div role="group" aria-label="Cores prontas" className="flex flex-wrap gap-2">
                {SWATCHES.map(([value, label]) => (
                  <button
                    key={value} type="button" aria-label={label} aria-pressed={accent === value}
                    onClick={() => setHex(value)} style={{ background: value }}
                    className="size-11 rounded-xl border-2 border-card shadow-[0_0_0_1px_var(--color-border)] outline-none focus-visible:anel-foco aria-pressed:shadow-[0_0_0_2px_var(--color-foreground)]"
                  />
                ))}
              </div>
              {hex !== '' && <Button type="button" variant="ghost" className="h-11 px-3" onClick={() => setHex('')}>Voltar ao padrão</Button>}
            </div>
            <p id="gym-branding-hex" className={cn('mt-2 text-[12.5px]', hexInvalid ? 'font-medium text-rose-700 dark:text-rose-300' : 'text-muted-foreground')}>
              {hexInvalid ? 'Use o formato #RRGGBB, como #EA5636.' : inkNote}
            </p>
          </div>
        </div>

        <div className="min-w-0 @3xl:pt-1">
          <p className="mb-2 text-[12.5px] text-muted-foreground">Assim fica o topo do link de indicação.</p>
          <PreviaDoConvite logo={logo} name={name} accent={accent || ''} tenantId={appId} />
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-end gap-3 rounded-b-2xl border-t border-border bg-muted/40 px-5 py-3.5">
        <p role="status" className={cn('mr-auto text-[12.5px] font-medium', status.kind === 'error' ? 'text-rose-700 dark:text-rose-300' : 'text-emerald-700 dark:text-emerald-300')}>{status.text}</p>
        <Button
          type="button" onClick={save} aria-disabled={!canSave || undefined}
          className="h-11 bg-brand-600 px-5 text-white hover:bg-brand-700 aria-disabled:cursor-not-allowed aria-disabled:opacity-50 focus-visible:ring-offset-2 focus-visible:ring-offset-background"
        >
          {busy === 'save' ? 'Salvando…' : 'Salvar identidade visual'}
        </Button>
      </div>
    </section>
  );
}

export { GymBrandingCard };

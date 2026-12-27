// Academia → Logo e cor: os dois logos, a cor e como o aluno vê. Salva tudo de
// uma vez, porque o arquivo sobe para o Storage antes de a cor valer.
import { useRef } from 'react';
import { Upload } from 'lucide-react';
import { cn } from '@/lib/utils';
import { appId } from '../../../lib/firebase.js';
import { LOGO_SLOTS, LOGO_TYPES } from '../../../lib/gymBranding.js';
import { usePerfilDaAcademia } from '../../../hooks/usePerfilDaAcademia.js';
import { useMarcaDaAcademia } from '../../../hooks/useMarcaDaAcademia.js';
import { PreviaDoConvite } from '../../../components/profile/PreviaDoConvite.jsx';
import { Button } from '../../../components/gestao/button.jsx';
import { CAMPO, FOCO } from '../estilos.js';
import { AoLadoDoTitulo, Bloco } from '../pecas.jsx';

const LUGARES = {
  dark: { nome: 'Para fundo escuro', frase: 'É o principal.', fundo: 'bg-[#1d1d1f] text-white/70' },
  light: { nome: 'Para fundo claro', frase: 'Opcional.', fundo: 'bg-[#f2f2f4] text-[#6e6e73]' },
};
const CORES = [
  ['#EA5636', 'Laranja'], ['#1D1D1F', 'Grafite'], ['#2563EB', 'Azul'],
  ['#0D9488', 'Verde'], ['#7C3AED', 'Roxo'], ['#DB2777', 'Rosa'],
];

function Lugar({ slot, src, ocupado, erro, escolher, tirar, novo }) {
  const { nome, frase, fundo } = LUGARES[slot];
  const entrada = useRef(null);
  return (
    <div>
      <div className={cn('grid h-36 place-items-center overflow-hidden rounded-3xl', fundo)}>
        {src
          ? <img src={src} alt={`Logo ${nome.toLowerCase()}`} className="max-h-16 max-w-[70%] object-contain" />
          : <span className="text-[15px]">{ocupado ? 'Preparando…' : 'Sem logo'}</span>}
      </div>
      <div className="mt-3 flex items-center justify-between gap-3">
        <div>
          <p className="text-[16px]">{nome}</p>
          <p className="text-[14px] text-muted-foreground">{frase}</p>
        </div>
        <div className="flex shrink-0 gap-1">
          {src && <Button variant="ghost" size="lg" onClick={() => tirar(slot)}>{novo ? 'Descartar' : 'Tirar'}</Button>}
          <Button variant="secondary" size="lg" onClick={() => entrada.current?.click()}>
            <Upload data-icon="inline-start" aria-hidden="true" />{src ? 'Trocar' : 'Enviar'}
          </Button>
        </div>
      </div>
      <input ref={entrada} type="file" hidden accept={LOGO_TYPES.join(',')} tabIndex={-1} aria-label={`Logo ${nome.toLowerCase()}`} onChange={(e) => escolher(slot, e)} />
      <p role="status" className="text-[14px] text-grave-texto">{erro}</p>
    </div>
  );
}

function Marca({ inicial, nome }) {
  const m = useMarcaDaAcademia(inicial);
  return (
    <>
      <AoLadoDoTitulo>
        <Button size="lg" onClick={m.save} aria-disabled={!m.canSave || undefined} className="aria-disabled:opacity-45">
          {m.busy === 'save' ? 'Salvando…' : 'Salvar'}
        </Button>
      </AoLadoDoTitulo>
      <p role="status" className={cn('text-[14px]', m.status.kind === 'error' ? 'mt-4 text-grave-texto' : 'text-tranquilo-texto', m.status.text && 'mt-4')}>{m.status.text}</p>
      <Bloco nome="Logo" ajuda="PNG ou WebP de até 5 MB, de preferência com o fundo transparente.">
        <div className="mt-3 grid gap-x-4 gap-y-7 sm:grid-cols-2">
          {LOGO_SLOTS.map((slot) => (
            <Lugar key={slot} slot={slot} src={m.shown(slot)} ocupado={m.busy === slot} erro={m.slotError[slot]} escolher={m.pick} tirar={m.remove} novo={m.novo(slot)} />
          ))}
        </div>
      </Bloco>
      <Bloco nome="Cor" ajuda="A cor dos botões que o aluno vê.">
        <div className="mt-3 flex flex-wrap items-center gap-2.5">
          {CORES.map(([valor, rotulo]) => (
            <button
              key={valor} type="button" aria-label={rotulo} aria-pressed={m.accent === valor} onClick={() => m.setHex(valor)} style={{ background: valor }}
              className={cn('size-11 rounded-full border border-border ring-offset-2 ring-offset-background', FOCO, m.accent === valor && 'ring-2 ring-foreground')}
            />
          ))}
          <input
            type="text" aria-label="Outra cor, em hexadecimal" maxLength={7} spellCheck={false} autoComplete="off" placeholder="#EA5636"
            value={m.hex} onChange={(e) => m.setHex(e.target.value.toUpperCase())} aria-invalid={m.hexInvalid || undefined}
            className={cn(CAMPO, 'ml-1 w-28 px-3 tabular-nums')}
          />
        </div>
        <p role="status" className="mt-2 min-h-5 text-[14px] text-grave-texto">{m.hexInvalid ? 'Escreva a cor assim: #EA5636.' : ''}</p>
      </Bloco>
      <Bloco nome="Como o aluno vê" ajuda="O começo do link de indicação.">
        <div className="mt-3"><PreviaDoConvite logo={m.logo} name={nome} accent={m.accent || ''} tenantId={appId} /></div>
      </Bloco>
    </>
  );
}

export function MarcaPagina() {
  const { form, displayName, branding, estado } = usePerfilDaAcademia();
  if (estado === 'lendo') return <p className="mt-7 text-[15px] text-muted-foreground">Lendo o logo e a cor…</p>;
  if (estado === 'erro') return <p role="alert" className="mt-7 text-[15px] text-grave-texto">Não deu para ler o logo e a cor. Recarregue a página.</p>;
  return <Marca inicial={branding} nome={form.tradeName || displayName || 'Sua academia'} />;
}

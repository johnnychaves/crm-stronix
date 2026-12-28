// A foto do cadastro na Gestão: escolher do aparelho ou tirar agora, enquadrar no
// círculo e usar. As regras moram no useFotoDoCadastro; quem grava é a ficha.
import { Camera, Image as Imagem, Minus, Plus, Trash2 } from 'lucide-react';
import { Button } from '../../components/gestao/button.jsx';
import { BOX, ZOOM_MAX, ZOOM_MIN, useFotoDoCadastro } from '../../hooks/useFotoDoCadastro.js';
import { cn } from '../../lib/utils.js';
import { Grupo, JanelaDaFicha } from './JanelaDaFicha.jsx';

const TITULO = { menu: 'Foto', camera: 'Tirar foto', crop: 'Enquadrar a foto' };
const FURO = 'radial-gradient(circle at center, transparent 0 49.5%, black 50%)';

const Escolha = ({ Icone, nome, nota, grave, onClick, ...resto }) => (
  <button type="button" onClick={onClick} className={cn('flex min-h-14 w-full items-center gap-3.5 px-4 py-2 text-left outline-none hover:bg-foreground/[.04] focus-visible:anel-foco focus-visible:ring-inset', grave && 'text-grave-texto')} {...resto}>
    <Icone aria-hidden="true" className="size-5 shrink-0" />
    <span className="min-w-0">
      <span className="block text-[15px] leading-5 font-medium">{nome}</span>{' '}
      {nota && <span className="block text-[13px] leading-[18px] text-muted-foreground">{nota}</span>}
    </span>
  </button>
);

const Zoom = ({ nome, Icone, parado, onClick }) => (
  <Button type="button" size="icon" variant="secondary" className="pointer-coarse:size-11" aria-label={nome} disabled={parado} onClick={onClick}><Icone className="size-4" /></Button>
);

function Janela({ onClose, onPicked, onRemove, sub }) {
  const {
    fileRef, videoRef, mode, starting, zoom, offset, base, url, quadro,
    handleFile, startCamera, shoot, applyZoom, confirmCrop, voltarAoMenu,
  } = useFotoDoCadastro({ open: true, onClose, onPicked });
  const menu = mode === 'menu';

  return (
    <JanelaDaFicha
      titulo={TITULO[mode]}
      sub={mode === 'crop' ? 'Arraste para posicionar e use o zoom.' : sub}
      Icone={Camera}
      botao={menu ? null : mode === 'crop' ? 'Usar a foto' : 'Tirar'}
      voltar={menu ? 'Cancelar' : 'Voltar'}
      onConfirmar={mode === 'crop' ? confirmCrop : shoot}
      onVoltar={menu ? onClose : voltarAoMenu}
      onFechar={onClose}
    >
      {menu && (
        <>
          <Grupo>
            <Escolha Icone={Imagem} nome="Escolher foto" nota="JPG, PNG ou WEBP, até 10 MB" onClick={() => fileRef.current?.click()} />
            <Escolha Icone={Camera} nome={starting ? 'Abrindo a câmera…' : 'Tirar foto agora'} nota="Com a câmera deste aparelho" disabled={starting} onClick={startCamera} />
          </Grupo>
          {onRemove && <Grupo><Escolha Icone={Trash2} nome="Tirar a foto" grave onClick={() => { onRemove(); onClose(); }} /></Grupo>}
          <input ref={fileRef} type="file" accept="image/*" onChange={handleFile} className="hidden" aria-label="Arquivo da foto" />
        </>
      )}
      {mode === 'camera' && (
        <div className="grid aspect-square place-items-center overflow-hidden rounded-[20px] bg-black">
          {/* Espelhado: a câmera mostra o reflexo, como a pessoa espera. */}
          <video ref={videoRef} playsInline muted className="size-full -scale-x-100 object-cover" />
        </div>
      )}
      {mode === 'crop' && (
        <>
          <div className="relative mx-auto shrink-0 cursor-grab touch-none overflow-hidden rounded-[20px] bg-black select-none active:cursor-grabbing" style={{ width: BOX, height: BOX }} {...quadro}>
            {url && (
              <img
                src={url} alt="" draggable={false} className="pointer-events-none absolute top-1/2 left-1/2 max-w-none"
                style={{ width: base.w * zoom, height: base.h * zoom, transform: `translate(calc(-50% + ${offset.x}px), calc(-50% + ${offset.y}px))` }}
              />
            )}
            <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-black/55" style={{ WebkitMaskImage: FURO, maskImage: FURO }} />
            <div aria-hidden="true" className="pointer-events-none absolute inset-0 rounded-full ring-2 ring-white/70" />
          </div>
          <div className="mx-auto flex w-full max-w-[340px] items-center gap-3">
            <Zoom nome="Diminuir o zoom" Icone={Minus} parado={zoom <= ZOOM_MIN} onClick={() => applyZoom(zoom - 0.25)} />
            <input type="range" min={ZOOM_MIN} max={ZOOM_MAX} step={0.01} value={zoom} onChange={(e) => applyZoom(Number(e.target.value))} aria-label="Zoom" className="h-11 min-w-0 flex-1 rounded-full accent-marca outline-none focus-visible:anel-foco" />
            <Zoom nome="Aumentar o zoom" Icone={Plus} parado={zoom >= ZOOM_MAX} onClick={() => applyZoom(zoom + 0.25)} />
          </div>
        </>
      )}
    </JanelaDaFicha>
  );
}

export const FotoDaFicha = ({ open, sub = 'A foto escolhida aqui vale no lugar da que vem da catraca.', ...resto }) => (open ? <Janela sub={sub} {...resto} /> : null);

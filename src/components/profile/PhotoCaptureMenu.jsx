import { Camera, Image as ImageIcon, Minus, Plus, Trash, X } from 'lucide-react';
import { cn } from '../../lib/utils.js';
import { BOX, ZOOM_MAX, ZOOM_MIN, useFotoDoCadastro } from '../../hooks/useFotoDoCadastro.js';
import { Btn } from '../ui/Btn.jsx';

// A janela da foto (as regras moram no useFotoDoCadastro). A ficha da Gestão usa a FotoDaFicha.
//
// Props:
//   open            controla o overlay
//   onClose()       fecha
//   onPicked(blob)  recebe o recorte pronto
//   onRemove()      opcional, mostra "Remover foto" quando já existe foto

function PhotoCaptureMenu({ open, onClose, onPicked, onRemove }) {
  const {
    fileRef, videoRef, mode, starting, zoom, offset, base, url, quadro,
    handleFile, startCamera, shoot, applyZoom, confirmCrop, voltarAoMenu,
  } = useFotoDoCadastro({ open, onClose, onPicked });

  if (!open) return null;

  const title = mode === 'camera' ? 'Tirar foto' : mode === 'crop' ? 'Enquadrar foto' : 'Foto do cliente';

  return (
    <div className="fixed inset-0 z-[220] grid place-items-center p-4 bg-slate-900/50 backdrop-blur-sm" onClick={onClose}>
      <div
        className="w-full max-w-sm rounded-2xl bg-white dark:bg-ink-900 border border-slate-200 dark:border-white/[0.08] shadow-xl overflow-hidden"
        onClick={e => e.stopPropagation()}
      >
        <div className="px-5 py-4 flex items-center gap-2 border-b border-slate-100 dark:border-white/[0.06]">
          <h3 className="text-[15px] font-bold tracking-tight flex-1">{title}</h3>
          <button type="button" onClick={onClose} aria-label="Fechar" className="text-slate-400 hover:text-slate-700 dark:hover:text-white">
            <X size={18} />
          </button>
        </div>

        {mode === 'menu' && (
          <div className="p-4 space-y-2">
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="w-full flex items-center gap-3 p-3.5 rounded-xl border border-slate-200 dark:border-white/[0.08] hover:border-brand-400 hover:bg-brand-50/50 dark:hover:bg-white/[0.03] transition text-left"
            >
              <span className="w-10 h-10 rounded-xl grid place-items-center shrink-0 bg-brand-50 text-brand-600 dark:bg-brand-500/10 dark:text-brand-300">
                <ImageIcon size={18} />
              </span>
              <span className="min-w-0">
                <span className="block text-[13.5px] font-semibold text-slate-900 dark:text-white">Escolher da galeria</span>
                <span className="block text-[12px] text-slate-500 dark:text-slate-400">JPG, PNG ou WEBP</span>
              </span>
            </button>

            <button
              type="button"
              onClick={startCamera}
              disabled={starting}
              className="w-full flex items-center gap-3 p-3.5 rounded-xl border border-slate-200 dark:border-white/[0.08] hover:border-brand-400 hover:bg-brand-50/50 dark:hover:bg-white/[0.03] transition text-left disabled:opacity-60"
            >
              <span className="w-10 h-10 rounded-xl grid place-items-center shrink-0 bg-emerald-50 text-emerald-600 dark:bg-emerald-500/10 dark:text-emerald-300">
                <Camera size={18} />
              </span>
              <span className="min-w-0">
                <span className="block text-[13.5px] font-semibold text-slate-900 dark:text-white">
                  {starting ? 'Abrindo câmera…' : 'Tirar foto agora'}
                </span>
                <span className="block text-[12px] text-slate-500 dark:text-slate-400">Webcam ou câmera do notebook</span>
              </span>
            </button>

            {onRemove && (
              <button
                type="button"
                onClick={() => { onRemove(); onClose(); }}
                className="w-full flex items-center gap-2 p-3 rounded-xl text-[13px] font-semibold text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-500/10 transition"
              >
                <Trash size={15} /> Remover foto atual
              </button>
            )}
            <input ref={fileRef} type="file" accept="image/*" onChange={handleFile} className="hidden" />
          </div>
        )}

        {mode === 'camera' && (
          <div className="p-4 space-y-3">
            <div className="rounded-xl overflow-hidden bg-slate-900 aspect-square grid place-items-center">
              {/* Espelhado: a webcam mostra o reflexo, como a pessoa espera. */}
              <video ref={videoRef} playsInline muted className="w-full h-full object-cover -scale-x-100" />
            </div>
            <div className="flex items-center gap-2">
              <Btn kind="soft" onClick={voltarAoMenu}>Voltar</Btn>
              <div className="flex-1" />
              <Btn kind="brand" icon={<Camera size={14} />} onClick={shoot}>Capturar</Btn>
            </div>
          </div>
        )}

        {mode === 'crop' && (
          <div className="p-4 space-y-3">
            {/* Quadro de recorte: a imagem arrasta por baixo e a máscara escura
                deixa visível só o círculo — que é exatamente o que será salvo. */}
            <div
              className="relative mx-auto overflow-hidden rounded-xl bg-slate-900 touch-none cursor-grab active:cursor-grabbing select-none"
              style={{ width: BOX, height: BOX }}
              {...quadro}
            >
              {url && (
                <img
                  src={url}
                  alt=""
                  draggable={false}
                  className="absolute left-1/2 top-1/2 max-w-none pointer-events-none"
                  style={{
                    width: base.w * zoom,
                    height: base.h * zoom,
                    transform: `translate(calc(-50% + ${offset.x}px), calc(-50% + ${offset.y}px))`
                  }}
                />
              )}
              {/* Máscara: escurece fora do círculo (sem bloquear o arraste). */}
              <div
                className="absolute inset-0 pointer-events-none"
                style={{
                  background: 'rgba(15,23,42,0.55)',
                  WebkitMaskImage: 'radial-gradient(circle at center, transparent 0 49.5%, #000 50%)',
                  maskImage: 'radial-gradient(circle at center, transparent 0 49.5%, #000 50%)'
                }}
              />
              <div className="absolute inset-0 pointer-events-none rounded-full ring-2 ring-white/70" />
            </div>

            <p className="text-[11.5px] text-center text-slate-500 dark:text-slate-400">
              Arraste para posicionar e use o zoom para enquadrar.
            </p>

            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => applyZoom(zoom - 0.25)}
                disabled={zoom <= ZOOM_MIN}
                aria-label="Diminuir zoom"
                className={cn(
                  'w-8 h-8 rounded-lg grid place-items-center shrink-0 border transition',
                  'border-slate-200 dark:border-white/[0.08] text-slate-600 dark:text-slate-300',
                  'hover:bg-slate-50 dark:hover:bg-white/[0.05] disabled:opacity-40'
                )}
              >
                <Minus size={14} />
              </button>
              <input
                type="range"
                min={ZOOM_MIN}
                max={ZOOM_MAX}
                step={0.01}
                value={zoom}
                onChange={e => applyZoom(Number(e.target.value))}
                aria-label="Zoom"
                className="flex-1 accent-brand-600"
              />
              <button
                type="button"
                onClick={() => applyZoom(zoom + 0.25)}
                disabled={zoom >= ZOOM_MAX}
                aria-label="Aumentar zoom"
                className={cn(
                  'w-8 h-8 rounded-lg grid place-items-center shrink-0 border transition',
                  'border-slate-200 dark:border-white/[0.08] text-slate-600 dark:text-slate-300',
                  'hover:bg-slate-50 dark:hover:bg-white/[0.05] disabled:opacity-40'
                )}
              >
                <Plus size={14} />
              </button>
            </div>

            <div className="flex items-center gap-2">
              <Btn kind="soft" onClick={voltarAoMenu}>Voltar</Btn>
              <div className="flex-1" />
              <Btn kind="brand" onClick={confirmCrop}>Usar foto</Btn>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export { PhotoCaptureMenu };

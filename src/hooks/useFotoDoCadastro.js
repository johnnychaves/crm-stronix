import { useEffect, useRef, useState } from 'react';
import { useToast } from '../contexts/ToastContext.jsx';
import { isSupportedImage } from '../lib/leadPhoto.js';

// A foto do cadastro: escolher a origem (galeria ou câmera) e enquadrar no círculo
// antes de salvar. Devolve sempre um Blob JPEG 512×512 pelo onPicked; quem grava é o pai.
// Usado pelo PhotoCaptureMenu e pela janela da Gestão (FotoDaFicha).
//
// Etapas: 'menu' → (galeria | 'camera') → 'crop' (zoom + arrastar) → onPicked.

// Lado do quadro de recorte na tela (px). O círculo é inscrito nele.
export const BOX = 260;
// Lado da imagem final gravada.
const OUT = 512;
export const ZOOM_MIN = 1;
export const ZOOM_MAX = 4;

export function useFotoDoCadastro({ open, onClose, onPicked }) {
  const toast = useToast();
  const fileRef = useRef(null);
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  // Imagem carregada para recorte (HTMLImageElement) + sua object URL.
  const imgRef = useRef(null);
  const urlRef = useRef(null);
  const dragRef = useRef(null);

  const [mode, setMode] = useState('menu');
  const [url, setUrl] = useState(null);
  const [starting, setStarting] = useState(false);
  // Enquadramento: zoom e deslocamento (px na escala da tela).
  const [zoom, setZoom] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  // Tamanho base da imagem em "cover" no quadro (zoom 1).
  const [base, setBase] = useState({ w: BOX, h: BOX });

  const stopStream = () => {
    streamRef.current?.getTracks().forEach(t => t.stop());
    streamRef.current = null;
  };
  const releaseImage = () => {
    if (urlRef.current) { URL.revokeObjectURL(urlRef.current); urlRef.current = null; }
    imgRef.current = null;
  };
  const voltarAoMenu = () => { stopStream(); releaseImage(); setMode('menu'); };

  // Fechou: desliga a câmera e larga a imagem (senão a luz fica acesa / vaza memória).
  useEffect(() => {
    if (!open) { stopStream(); releaseImage(); setMode('menu'); }
    return () => { stopStream(); releaseImage(); };
  }, [open]);

  // Carrega um Blob/File na etapa de recorte, calculando o "cover" inicial.
  const goToCrop = (blob) => {
    releaseImage();
    const nova = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      const scale = BOX / Math.min(img.naturalWidth, img.naturalHeight);
      setBase({ w: img.naturalWidth * scale, h: img.naturalHeight * scale });
      setZoom(1);
      setOffset({ x: 0, y: 0 });
      imgRef.current = img;
      urlRef.current = nova;
      setUrl(nova);
      setMode('crop');
    };
    img.onerror = () => { URL.revokeObjectURL(nova); toast.error('Não foi possível abrir a imagem.'); };
    img.src = nova;
  };

  const handleFile = (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!isSupportedImage(file)) {
      toast.warning('Escolha uma imagem JPG, PNG ou WEBP de até 10MB.');
      return;
    }
    goToCrop(file);
  };

  const startCamera = async () => {
    setStarting(true);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: false
      });
      streamRef.current = stream;
      setMode('camera');
      requestAnimationFrame(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play?.().catch(() => {});
        }
      });
    } catch (err) {
      console.error(err);
      toast.error(
        err?.name === 'NotAllowedError'
          ? 'Permissão de câmera negada. Libere o acesso no navegador e tente de novo.'
          : 'Não foi possível abrir a câmera deste dispositivo.'
      );
    } finally {
      setStarting(false);
    }
  };

  // Congela o frame inteiro (espelhado) e manda pro recorte — o enquadramento
  // fino fica na etapa de zoom, não no clique da captura.
  const shoot = () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth) return;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    ctx.translate(canvas.width, 0);
    ctx.scale(-1, 1);
    ctx.drawImage(video, 0, 0);
    canvas.toBlob(
      (blob) => {
        if (!blob) { toast.error('Não foi possível capturar a foto.'); return; }
        stopStream();
        goToCrop(blob);
      },
      'image/jpeg',
      0.92
    );
  };

  // ── Enquadramento ──
  // Mantém a imagem sempre cobrindo o quadro (sem "buraco" nas bordas).
  const clampOffset = (x, y, z) => {
    const limX = Math.max(0, (base.w * z - BOX) / 2);
    const limY = Math.max(0, (base.h * z - BOX) / 2);
    return {
      x: Math.min(limX, Math.max(-limX, x)),
      y: Math.min(limY, Math.max(-limY, y))
    };
  };

  const applyZoom = (z) => {
    const next = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, z));
    setZoom(next);
    setOffset(prev => clampOffset(prev.x, prev.y, next));
  };

  const onPointerDown = (e) => {
    e.currentTarget.setPointerCapture?.(e.pointerId);
    dragRef.current = { px: e.clientX, py: e.clientY, ox: offset.x, oy: offset.y };
  };
  const onPointerMove = (e) => {
    const d = dragRef.current;
    if (!d) return;
    setOffset(clampOffset(d.ox + (e.clientX - d.px), d.oy + (e.clientY - d.py), zoom));
  };
  const endDrag = () => { dragRef.current = null; };

  // Converte o enquadramento da tela para coordenadas da imagem e grava 512×512.
  const confirmCrop = () => {
    const img = imgRef.current;
    if (!img) return;
    const dw = base.w * zoom;
    const dh = base.h * zoom;
    // Canto superior esquerdo da imagem em relação ao quadro.
    const tx = (BOX - dw) / 2 + offset.x;
    const ty = (BOX - dh) / 2 + offset.y;
    // Retângulo-fonte correspondente ao quadro visível.
    const sx = (-tx / dw) * img.naturalWidth;
    const sy = (-ty / dh) * img.naturalHeight;
    const sSide = (BOX / dw) * img.naturalWidth;
    const sSideY = (BOX / dh) * img.naturalHeight;

    const canvas = document.createElement('canvas');
    canvas.width = OUT;
    canvas.height = OUT;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(img, sx, sy, sSide, sSideY, 0, 0, OUT, OUT);
    canvas.toBlob(
      (blob) => {
        if (!blob) { toast.error('Não foi possível processar a imagem.'); return; }
        releaseImage();
        onPicked(blob);
        onClose();
      },
      'image/jpeg',
      0.85
    );
  };

  const quadro = { onPointerDown, onPointerMove, onPointerUp: endDrag, onPointerCancel: endDrag };
  return { fileRef, videoRef, mode, starting, zoom, offset, base, url, quadro, handleFile, startCamera, shoot, applyZoom, confirmCrop, voltarAoMenu };
}

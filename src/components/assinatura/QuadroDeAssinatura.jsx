// O quadro onde a pessoa desenha a assinatura com o dedo, a caneta ou o mouse
// (pointer events), só na página pública do contrato (o estilo é o porLink.css). Avisa `onChange(dataUrl | null)` a cada traço terminado: o
// PNG do desenho, já cortado nas bordas, ou null quando está vazio.
import { useEffect, useRef, useState } from 'react';

const ALTURA = 180;

// O retângulo com tinta, para cortar o espaço vazio em volta.
function recorte(ctx, w, h) {
  const { data } = ctx.getImageData(0, 0, w, h);
  let x0 = w; let y0 = h; let x1 = -1; let y1 = -1;
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      if (data[(y * w + x) * 4 + 3] > 0) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
    }
  }
  return x1 < 0 ? null : { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
}

export function QuadroDeAssinatura({ onChange, desabilitado = false, rotulo = 'Quadro para desenhar a assinatura' }) {
  const canvas = useRef(null);
  const desenhando = useRef(false);
  const ultimo = useRef(null);
  const [vazio, setVazio] = useState(true);

  // O canvas acompanha a largura da tela, na densidade do aparelho.
  useEffect(() => {
    const c = canvas.current;
    if (!c) return undefined;
    const ajustar = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = c.clientWidth;
      c.width = Math.round(w * dpr);
      c.height = Math.round(ALTURA * dpr);
      const ctx = c.getContext('2d');
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.lineWidth = 2.4;
      ctx.strokeStyle = '#0D1C1E';
      setVazio(true);
      onChange?.(null);
    };
    ajustar();
    // Girar o celular apaga o desenho: o traço não caberia na largura nova.
    window.addEventListener('orientationchange', ajustar);
    return () => window.removeEventListener('orientationchange', ajustar);
  }, [onChange]);

  const ponto = (e) => {
    const r = canvas.current.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };

  const comecar = (e) => {
    if (desabilitado) return;
    e.preventDefault();
    canvas.current.setPointerCapture?.(e.pointerId);
    desenhando.current = true;
    ultimo.current = ponto(e);
    const ctx = canvas.current.getContext('2d');
    ctx.beginPath();
    ctx.arc(ultimo.current.x, ultimo.current.y, 1.1, 0, Math.PI * 2);
    ctx.fillStyle = '#0D1C1E';
    ctx.fill();
  };

  const mover = (e) => {
    if (!desenhando.current) return;
    e.preventDefault();
    const p = ponto(e);
    const ctx = canvas.current.getContext('2d');
    ctx.beginPath();
    ctx.moveTo(ultimo.current.x, ultimo.current.y);
    ctx.lineTo(p.x, p.y);
    ctx.stroke();
    ultimo.current = p;
  };

  const terminar = () => {
    if (!desenhando.current) return;
    desenhando.current = false;
    const c = canvas.current;
    const ctx = c.getContext('2d');
    const r = recorte(ctx, c.width, c.height);
    if (!r) { setVazio(true); onChange?.(null); return; }
    const margem = 8;
    const saida = document.createElement('canvas');
    saida.width = r.w + margem * 2;
    saida.height = r.h + margem * 2;
    saida.getContext('2d').drawImage(c, r.x, r.y, r.w, r.h, margem, margem, r.w, r.h);
    setVazio(false);
    onChange?.(saida.toDataURL('image/png'));
  };

  const limpar = () => {
    const c = canvas.current;
    c.getContext('2d').clearRect(0, 0, c.width, c.height);
    setVazio(true);
    onChange?.(null);
  };

  // O papel é branco também no escuro: a tinta que vai gravada é escura.
  return (
    <div>
      <div className="ur-quadro">
        <canvas
          ref={canvas}
          role="img"
          aria-label={rotulo}
          onPointerDown={comecar}
          onPointerMove={mover}
          onPointerUp={terminar}
          onPointerCancel={terminar}
          onPointerLeave={terminar}
        />
        {vazio && <p>Desenhe aqui com o dedo</p>}
        <i aria-hidden="true" />
      </div>
      <button type="button" onClick={limpar} disabled={vazio || desabilitado} className="ur-link ur-limpar">
        Limpar e desenhar de novo
      </button>
    </div>
  );
}

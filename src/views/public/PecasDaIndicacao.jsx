import { useEffect, useRef } from 'react';
import {
  FORMAS, QUADRO, alvosDaCena, alvosDoEnvio, avancar, estadoInicial,
} from '../../lib/indicacaoPecas.js';

// O desenho das duas peças das páginas de indicação e da pesquisa do professor, num
// canvas atrás da página. `marca` troca a inicial da segunda peça (na pesquisa, a nota).
// É enfeite: some para o leitor de tela, e tudo o que ele mostra também está em texto.
// As peças ficam no centro do `palcoRef`, o espaço vazio que a página reserva.

const FONTE = '-apple-system, BlinkMacSystemFont, Inter, system-ui, sans-serif';
const LINHA = 'rgba(255, 255, 255, .62)';
const DPR_MAX = 2;
const DT_MAX = 0.05;
const CX = QUADRO.w / 2;
const CY = QUADRO.h / 2;
const entre01 = (v) => Math.min(1, Math.max(0, v));

export function PecasDaIndicacao({ step, forma, palcoRef, aluno = '', amigo = '', marca = null, nascimento = 0, pronto = 0, cor, corSobre }) {
  const canvasRef = useRef(null);
  const props = useRef(null);
  const pedirQuadro = useRef(null);

  useEffect(() => {
    const antes = props.current;
    // Quando o passo de agora começou: conta a abertura do convite e o envio.
    const desde = antes?.step === step ? antes.desde : performance.now();
    props.current = { step, forma, aluno, amigo, marca, nascimento, pronto, cor, corSobre, desde };
    pedirQuadro.current?.();
  });

  useEffect(() => {
    const canvas = canvasRef.current;
    const palco = palcoRef.current;
    // Sem canvas (navegador muito antigo, teste em jsdom) a página segue sem o desenho.
    if (!canvas || !palco || typeof Path2D === 'undefined' || typeof ResizeObserver === 'undefined') return undefined;
    const g = canvas.getContext('2d');
    if (!g) return undefined;
    delete canvas.dataset.semDesenho;

    const reduzido = window.matchMedia('(prefers-reduced-motion: reduce)');
    const contornos = new Map();
    const estado = estadoInicial(alvosDaCena(props.current.step, { segundos: 0 }));
    const comeco = performance.now();
    let anterior = comeco;
    let quadro = 0;
    let medida = null;

    const medir = () => {
      const c = canvas.getBoundingClientRect();
      const p = palco.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, DPR_MAX);
      canvas.width = Math.round(c.width * dpr);
      canvas.height = Math.round(c.height * dpr);
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      medida = { w: c.width, h: c.height, x: p.left - c.left + p.width / 2, y: p.top - c.top + p.height / 2, palco: p.height };
    };

    const desenhar = (t) => {
      const { forma: nomeDaForma, aluno: a, amigo: b, marca: m, cor: tinta, corSobre: sobre } = props.current;
      const f = FORMAS[nomeDaForma];
      if (!contornos.has(nomeDaForma)) contornos.set(nomeDaForma, new Path2D(f.d));
      const peca = contornos.get(nomeDaForma);
      const parado = reduzido.matches;
      const e = (chave) => estado[chave].x;
      const { w, h } = medida;
      const base = Math.min(w * 0.74, medida.palco * e('cabe'));
      const u = (base * e('z')) / QUADRO.w;
      const respiro = parado ? 0 : Math.sin(t * 0.9) * 0.006;
      const x = medida.x + e('gx') * base;
      // Com o nome grande, a base da peça para no fim do espaço, acima do título.
      const fimDaPeca = medida.y + medida.palco / 2 - 14 - (f.topo + f.alto - CY) * u;
      const livre = medida.y + e('gy') * base;
      const y = livre + Math.min(0, fimDaPeca - livre) * entre01(e('nome')) + (parado ? 0 : Math.sin(t * 0.7) * 3);
      const cheio = entre01(e('cheio'));
      const contorno = entre01(e('contorno'));

      const pecas = (preenchimento, linha) => {
        g.save();
        g.translate(x, y); g.rotate(e('giro')); g.scale(u, u);
        g.fillStyle = preenchimento;
        g.save(); g.translate(-CX, -CY); g.fill(peca); g.restore();
        g.translate((e('ax') + respiro) * QUADRO.w, (e('ay') + respiro) * QUADRO.w);
        g.rotate(Math.PI); g.translate(-CX, -CY);
        if (cheio > 0.002) {
          // A peça está de cabeça para baixo: o topo dela é a base na tela, e ela enche dali.
          g.save(); g.clip(peca); g.fillRect(0, f.topo - 10, QUADRO.w, 10 + (f.alto + 10) * cheio); g.restore();
        }
        if (cheio < 0.99 && contorno > 0.01) {
          g.strokeStyle = linha; g.lineWidth = 2.2 / u; g.setLineDash([3700 * contorno, 9000]); g.stroke(peca);
        }
        g.restore();
      };
      const letra = (texto, lx, ly, tamanho, forca, tom = sobre) => {
        if (!texto || forca < 0.02) return;
        g.save();
        g.globalAlpha = entre01(forca); g.fillStyle = tom; g.font = `700 ${tamanho}px ${FONTE}`;
        g.textAlign = 'center'; g.textBaseline = 'middle';
        g.fillText(texto, x + (lx - CX) * u, y + (ly - CY) * u);
        g.restore();
      };

      g.clearRect(0, 0, w, h);
      pecas(tinta, LINHA);
      const mare = entre01(e('mare'));
      if (mare > 0.001) {
        g.save();
        g.beginPath(); g.arc(x, y, Math.hypot(w, h) * 1.05 * mare, 0, Math.PI * 2); g.clip();
        g.fillStyle = tinta; g.fillRect(0, 0, w, h);
        pecas(sobre, sobre);
        g.restore();
      }
      const { x: lx, y: ly, largura: cabe } = f.letra;
      // O nome comprido diminui até caber na peça.
      g.font = `700 100px ${FONTE}`;
      const largura = g.measureText(a).width || 1;
      const corpo = Math.min(330 * u, 54, (cabe * u * 100) / largura);
      letra(a, lx, ly, corpo, e('nome') * 2 - 1);
      letra(a.slice(0, 1).toUpperCase(), lx, ly, 300 * u, e('inicial') * 2 - 1);
      const [ox, oy] = [(e('ax') + respiro) * QUADRO.w, (e('ay') + respiro) * QUADRO.w];
      // A letra do amigo é branca sobre o preto e muda de cor na parte que já encheu.
      const doAmigo = [m || b.slice(0, 1).toUpperCase() || '?', QUADRO.w - lx + ox, QUADRO.h - ly + oy, 300 * u, e('inicial') * 2 - 1];
      const nivel = y + (QUADRO.h - f.topo - (f.alto + 10) * cheio - CY + oy) * u;
      const faixa = (de, ate, tom) => {
        g.save(); g.beginPath(); g.rect(0, de, w, Math.max(0, ate - de)); g.clip(); letra(...doAmigo, tom); g.restore();
      };
      faixa(0, nivel, '#FFFFFF');
      faixa(nivel, h, sobre);
    };

    const rodar = (agora) => {
      quadro = 0;
      if (!medida) medir();
      const p = props.current;
      // Com movimento reduzido não há abertura nem envio: vale o fim de cada passo.
      const segundos = reduzido.matches ? Infinity : (agora - p.desde) / 1000;
      const alvos = alvosDaCena(p.step, { nascimento: p.nascimento, pronto: p.pronto, segundos });
      if (reduzido.matches) {
        // Movimento reduzido: vai direto ao fim e só redesenha quando algo muda.
        Object.assign(estado, estadoInicial(alvos));
        desenhar(0);
        return;
      }
      const dt = Math.min(DT_MAX, Math.max(0, (agora - anterior) / 1000));
      anterior = agora;
      avancar(estado, p.step === 'sent' ? alvosDoEnvio(alvos, segundos) : alvos, dt, { step: p.step, segundos });
      desenhar((agora - comeco) / 1000);
      quadro = requestAnimationFrame(rodar);
    };
    const pedir = () => { if (!quadro) quadro = requestAnimationFrame(rodar); };
    const remedir = () => { medida = null; pedir(); };

    pedirQuadro.current = pedir;
    const olho = new ResizeObserver(remedir);
    olho.observe(canvas);
    olho.observe(palco);
    reduzido.addEventListener?.('change', pedir);
    pedir();
    return () => {
      pedirQuadro.current = null;
      cancelAnimationFrame(quadro);
      olho.disconnect();
      reduzido.removeEventListener?.('change', pedir);
    };
  }, [palcoRef]);

  // data-sem-desenho sai quando o canvas funciona: sem ele, o CSS pinta a tela de enviado.
  return <canvas ref={canvasRef} className="ur-cena" aria-hidden="true" data-sem-desenho="" />;
}

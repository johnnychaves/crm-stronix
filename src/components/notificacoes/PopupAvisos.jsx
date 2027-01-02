// O pop-up dos avisos, no jeito da Apple: entra pela direita (no celular, desce
// do alto), fica 6 segundos e sai. Para de contar com o mouse ou o foco nele e
// com a aba escondida. Mostra até três; os outros esperam a vez.
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { AppLink, LeadLink } from '../nav/AppLink.jsx';
import { AvisoIcone } from './AvisosPartes.jsx';
import { tempoRelativo } from '../../lib/avisosTela.js';

const NA_TELA = 3;
const DURA_MS = 6000;
const PASSO_MS = 200;
const SAIDA_MS = 320;

const CARTAO = 'aviso-vidro flex w-full items-center gap-3 rounded-[22px] p-3.5 text-left outline-none focus-visible:anel-foco';

function Banner({ banner, onFechar, onAbrirSino, sinoId }) {
  const chaves = banner.chaves.join('|');
  // As chaves que estavam na tela quando a saída começou: o que entrar no grupo
  // depois disso não sai junto.
  const [saindo, setSaindo] = useState(null);
  // Um de cada: tirar o mouse não solta o aviso que está com o foco.
  const [mouse, setMouse] = useState(false);
  const [foco, setFoco] = useState(false);
  const resta = useRef(DURA_MS);

  // O grupo que cresce conta os 6 segundos de novo.
  useEffect(() => { resta.current = DURA_MS; }, [chaves]);
  useEffect(() => {
    if (saindo || mouse || foco) return undefined;
    const id = setInterval(() => {
      if (document.hidden) return;
      resta.current -= PASSO_MS;
      if (resta.current <= 0) setSaindo(chaves);
    }, PASSO_MS);
    return () => clearInterval(id);
  }, [saindo, mouse, foco, chaves]);

  useEffect(() => {
    if (!saindo) return undefined;
    const id = setTimeout(() => onFechar(saindo.split('|')), SAIDA_MS);
    return () => clearTimeout(id);
  }, [saindo, onFechar]);

  const sair = () => setSaindo(chaves);
  const conteudo = (
    <>
      <AvisoIcone tipo={banner.tipo} size={42} />
      <span className="min-w-0 flex-1">
        <span className="flex items-baseline gap-3">
          <span className="min-w-0 flex-1 text-[14px] font-semibold text-foreground">{banner.titulo}</span>
          <span className="text-[12px] text-muted-foreground">{banner.at ? tempoRelativo(banner.at) : 'agora'}</span>
        </span>
        <span className="mt-0.5 line-clamp-3 text-[13.5px] leading-snug text-foreground/85">{banner.texto}</span>
      </span>
    </>
  );

  return (
    <div
      className="aviso-banner group pointer-events-auto relative motion-reduce:transition-none"
      data-sai={saindo ? true : undefined}
      onMouseEnter={() => setMouse(true)}
      onMouseLeave={() => setMouse(false)}
      onFocus={() => setFoco(true)}
      onBlur={() => setFoco(false)}
      // O toque no pop-up não é um clique fora da janela que estiver aberta, nem
      // tira o foco dela: o balão que perde o foco fecha com o que foi digitado.
      onPointerDown={(e) => e.stopPropagation()}
      onMouseDown={(e) => e.preventDefault()}
    >
      {banner.leadId ? <LeadLink leadId={banner.leadId} onNavigate={sair} className={CARTAO}>{conteudo}</LeadLink>
        : banner.href ? <AppLink to={banner.href} onNavigate={sair} className={CARTAO}>{conteudo}</AppLink>
          : <button type="button" onClick={onAbrirSino} className={CARTAO}>{conteudo}</button>}
      <button
        type="button"
        aria-label={`Fechar aviso: ${banner.titulo}`}
        onClick={(e) => {
          // Pelo teclado, o foco vai para o sino, e não para o body.
          if (e.detail === 0) document.getElementById(sinoId)?.focus();
          sair();
        }}
        className="aviso-vidro absolute -left-2 -top-2 grid size-6 place-items-center rounded-full text-foreground opacity-0 outline-none transition group-hover:opacity-100 focus-visible:opacity-100 focus-visible:anel-foco pointer-coarse:opacity-100"
      >
        <X aria-hidden="true" size={13} strokeWidth={2.5} />
      </button>
    </div>
  );
}

export function PopupAvisos({ banners, onFechar, onAbrirSino, sinoId }) {
  // A lista vem do mais antigo para o mais novo; na tela, o mais novo fica em cima.
  const mostrados = banners.slice(0, NA_TELA).reverse();
  return createPortal(
    <div role="status" className="pointer-events-none fixed inset-x-3 top-3 z-[140] flex flex-col gap-2.5 md:left-auto md:right-5 md:top-[72px] md:w-[372px]">
      {mostrados.map((b) => <Banner key={b.key} banner={b} onFechar={onFechar} onAbrirSino={onAbrirSino} sinoId={sinoId} />)}
    </div>,
    document.body,
  );
}

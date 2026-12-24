// As peças que a tela do Feed divide: a miniatura da mídia, a capa do vídeo
// e a prévia no celular. As classes de botão e cartão vêm das Mensagens.
import { Heart, MessageCircle, PlayCircle, Smartphone } from 'lucide-react';
import { cn } from '../../lib/utils.js';
import { precoTexto, rotuloDoBotao } from '../../lib/feed/produto.js';
import { capaDoVideo, lerVideo, NOME_DA_FONTE } from '../../lib/feed/video.js';

export { BOTAO_CHEIO, BOTAO_CONTORNO, CAMPO, CARTAO } from '../mensagens/partes.jsx';

export const TAB_TRIGGER = 'h-10 flex-none rounded-t-lg px-3 text-[13.5px] font-medium text-muted-foreground hover:text-foreground data-[state=active]:font-semibold data-[state=active]:text-foreground after:rounded-full after:bg-brand-600 group-data-[orientation=horizontal]/tabs:after:bottom-[-1px]';

// A capa do vídeo: a do YouTube, ou um quadro com o nome da fonte.
export function CapaDoVideo({ video, className, grande = false }) {
  const capa = capaDoVideo(video);
  const fonte = video?.fonte || lerVideo(video?.url)?.fonte;
  return (
    <div className={cn('relative overflow-hidden bg-slate-900', className)}>
      {capa
        ? <img src={capa} alt="" className="size-full object-cover" loading="lazy" referrerPolicy="no-referrer" />
        : (
          <div className={cn('flex size-full p-2 font-semibold text-white/90', fonte === 'instagram' ? 'bg-gradient-to-br from-fuchsia-600 via-rose-500 to-amber-400' : 'bg-gradient-to-br from-sky-700 to-slate-900', grande ? 'items-end text-[14px]' : 'items-end text-[10.5px]')}>
            {NOME_DA_FONTE[fonte] || 'Vídeo'}
          </div>
        )}
      <span className="absolute inset-0 grid place-items-center bg-black/20">
        <span className={cn('grid place-items-center rounded-full bg-black/55 text-white', grande ? 'size-12' : 'size-8')}><PlayCircle className={grande ? 'size-7' : 'size-5'} aria-hidden="true" /></span>
      </span>
    </div>
  );
}

// A miniatura da lista de postagens.
export function Miniatura({ postagem }) {
  const m = postagem?.midia;
  if (m?.tipo === 'fotos' && m.fotos?.length) {
    return (
      <div className="relative size-[88px] shrink-0 overflow-hidden rounded-xl bg-slate-100 dark:bg-white/[0.05]">
        <img src={m.fotos[0].url} alt="" className="size-full object-cover" loading="lazy" />
        {m.fotos.length > 1 && <span className="num absolute bottom-1 right-1 rounded-md bg-black/60 px-1.5 text-[11px] font-semibold text-white">+{m.fotos.length - 1}</span>}
      </div>
    );
  }
  if (m?.tipo === 'video' && m.video) return <CapaDoVideo video={m.video} className="size-[88px] shrink-0 rounded-xl" />;
  return (
    <div className="grid size-[88px] shrink-0 place-items-center rounded-xl bg-slate-100 text-muted-foreground dark:bg-white/[0.05]">
      <span className="text-[11px] font-semibold">Só texto</span>
    </div>
  );
}

// Como a postagem aparece no app do aluno (o cartão do Feed do STRONIX Coach,
// desenhado por cima, sem o app). No produto, a foto vem no alto e embaixo o
// nome, o preço, a descrição e o botão.
export function PreviaNoCelular({ academia, texto, midia, fotos, video, comentarios, produto = null }) {
  const inicial = (academia || 'A').trim()[0]?.toUpperCase() || 'A';
  const foto = midia === 'fotos' || produto ? fotos[0] : null;
  const fotoUrl = foto ? foto.url || foto.previa : null;
  return (
    <div className="flex flex-col items-center">
      <p className="mb-3 flex items-center gap-1.5 text-[12px] font-semibold text-muted-foreground"><Smartphone className="size-3.5" aria-hidden="true" />Como fica no app do aluno</p>
      <div className="w-[300px] rounded-[38px] border-[9px] border-slate-900 bg-[#f5f5f7] p-3 shadow-card-lg dark:border-black dark:bg-black" aria-hidden="true">
        <div className="overflow-hidden rounded-[16px] border border-black/[0.08] bg-white pb-2.5 text-[#1d1d1f] dark:border-white/10 dark:bg-[#1c1c1e] dark:text-white" style={{ fontFamily: '-apple-system, Inter, sans-serif' }}>
          <div className="flex items-center gap-2 px-3 pt-3">
            <span className="grid size-8 place-items-center rounded-full bg-[#111] text-[14px] font-extrabold text-[#b4f23c] ring-1 ring-white/15">{inicial}</span>
            <div><b className="block text-[12.5px] leading-tight">{academia || 'Sua academia'}</b><span className="text-[10.5px] text-[#6e6e73] dark:text-[#98989d]">agora</span></div>
          </div>
          {!produto && (texto.trim()
            ? <p className="line-clamp-4 whitespace-pre-line px-3 pt-2 text-[12.5px] leading-snug">{texto}</p>
            : midia === 'nenhuma' && <p className="px-3 pt-2 text-[12.5px] text-[#6e6e73]">O texto aparece aqui.</p>)}
          {fotoUrl && (
            <div className="relative mt-2 aspect-[4/5] overflow-hidden bg-slate-100">
              <img src={fotoUrl} alt="" className="size-full object-cover" />
              {fotos.length > 1 && (
                <span className="absolute inset-x-0 bottom-2 flex justify-center gap-1">
                  {fotos.slice(0, 10).map((f, i) => <span key={f.path || f.previa || i} className={cn('size-1.5 rounded-full', i === 0 ? 'bg-white' : 'bg-white/50')} />)}
                </span>
              )}
            </div>
          )}
          {produto && !fotoUrl && <div className="mt-2 grid aspect-[4/5] place-items-center bg-black/[0.05] text-[12px] text-[#6e6e73] dark:bg-white/[0.06] dark:text-[#98989d]">A foto aparece aqui.</div>}
          {midia === 'video' && video && <CapaDoVideo video={video} grande className={cn('mt-2', video.vertical ? 'aspect-[4/5]' : 'aspect-video')} />}
          {produto && (
            <div className="px-3 pt-2.5">
              <div className="flex items-baseline justify-between gap-3">
                <b className={cn('min-w-0 break-words text-[14px] font-bold leading-tight', !produto.nome.trim() && 'text-[#6e6e73] dark:text-[#98989d]')}>{produto.nome.trim() || 'Nome do produto'}</b>
                <span className={cn('num shrink-0', produto.precoCentavos ? 'text-[14px] font-bold' : 'text-[11.5px] text-[#6e6e73] dark:text-[#98989d]')}>{precoTexto(produto.precoCentavos)}</span>
              </div>
              {texto.trim() && <p className="line-clamp-3 whitespace-pre-line pt-1 text-[12px] leading-snug text-[#6e6e73] dark:text-[#98989d]">{texto}</p>}
              <span className="mt-2.5 grid h-9 place-items-center rounded-full bg-[#b4f23c] text-[13px] font-semibold text-[#1d1d1f]">{rotuloDoBotao(produto.botao)}</span>
            </div>
          )}
          <div className="flex gap-3 px-3 pt-2 text-[12px] font-semibold">
            <span className="inline-flex items-center gap-1"><Heart className="size-4" />0</span>
            {comentarios && <span className="inline-flex items-center gap-1"><MessageCircle className="size-4" />0</span>}
          </div>
        </div>
      </div>
    </div>
  );
}

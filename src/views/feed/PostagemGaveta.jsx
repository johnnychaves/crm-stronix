// A gaveta de nova postagem e de editar postagem do Feed: texto, fotos (até
// 10), link de vídeo ou produto (fotos, nome, preço e o botão de pedir), quem
// vê, comentários, fixar, aviso no celular e quando publicar, com a prévia do
// app ao lado. As regras moram em src/lib/feed/postagens.js e produto.js, e a
// gravação em src/lib/feed/feedWrites.js.
import { useEffect, useMemo, useRef, useState } from 'react';
import { CalendarClock, ChevronLeft, ChevronRight, Image as ImageIcon, Link2, PlayCircle, Plus, Send, ShoppingBag, Trash2, Type, X } from 'lucide-react';
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '../../components/ui/sheet.jsx';
import { Switch } from '../../components/ui/switch.jsx';
import { useToast } from '../../contexts/ToastContext.jsx';
import { cn } from '../../lib/utils.js';
import { storage } from '../../lib/firebase.js';
import {
  doCampoDeData, estadoDaPostagem, FOTOS_MAX, paraCampoDeData, problemaDaPostagem, rascunhoDaPostagem, rascunhoVazio, TEXTO_MAX, quandoTexto, usaFotos,
} from '../../lib/feed/postagens.js';
import { lerPrecoDoProduto, lerWhatsappDosPedidos } from '../../lib/feed/produto.js';
import { avisoDoVideo, lerVideo } from '../../lib/feed/video.js';
import { contarPublico } from '../../lib/feed/publico.js';
import { FOTO_TIPOS, problemaDaFoto } from '../../lib/feed/fotos.js';
import { apagarPostagem, criarPostagem, gravarWhatsappDosPedidos, salvarPostagem } from '../../lib/feed/feedWrites.js';
import { BOTAO_CHEIO, BOTAO_CONTORNO, CAMPO, PreviaNoCelular } from './partes.jsx';
import { BotaoDoProduto, NomeEPreco } from './ProdutoCampos.jsx';

function Escolha({ on, onClick, children, ...rest }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={on}
      className={cn('inline-flex h-9 items-center gap-1.5 rounded-full border px-3.5 text-[13px] font-semibold outline-none focus-visible:anel-foco', on
        ? 'border-brand-600 bg-brand-50 text-brand-700 dark:border-brand-400 dark:bg-brand-500/15 dark:text-brand-200'
        : 'border-border text-foreground hover:border-brand-200 dark:hover:border-brand-500/45')}
      {...rest}
    >
      {children}
    </button>
  );
}

function Opcao({ titulo, sub, checked, onChange, id }) {
  return (
    <div className="flex items-start justify-between gap-4 py-3">
      <div>
        <label htmlFor={id} className="text-[14px] font-semibold">{titulo}</label>
        <p className="text-[12.5px] text-muted-foreground">{sub}</p>
      </div>
      <Switch id={id} checked={checked} onCheckedChange={onChange} />
    </div>
  );
}

const Rotulo = ({ children, htmlFor }) => (htmlFor
  ? <label htmlFor={htmlFor} className="text-[13px] font-semibold">{children}</label>
  : <span className="text-[13px] font-semibold">{children}</span>);
const ErroDoCampo = ({ children }) => (children ? <p className="text-[12.5px] text-red-700 dark:text-red-400">{children}</p> : null);

export function PostagemGaveta({ open, onClose, db, appUser, postagem = null, modalities = [], alunos, academia, agora, pedidos }) {
  const toast = useToast();
  const [r, setR] = useState(() => (postagem ? rascunhoDaPostagem(postagem, agora) : rascunhoVazio()));
  const [gravando, setGravando] = useState(false);
  const [tentou, setTentou] = useState(false);
  const [confirmaApagar, setConfirmaApagar] = useState(false);
  // O WhatsApp dos pedidos se digita aqui quando a academia ainda não tem, ou
  // pelo Trocar.
  const [trocandoZap, setTrocandoZap] = useState(false);
  const [zapDigitado, setZapDigitado] = useState('');
  const textoRef = useRef(null);
  const arquivoRef = useRef(null);
  const previasRef = useRef([]);

  // As prévias das fotos escolhidas agora são URLs do navegador: soltam ao fechar.
  useEffect(() => () => previasRef.current.forEach((u) => URL.revokeObjectURL(u)), []);
  useEffect(() => { if (open) (document.getElementById('feed-produto-nome') ?? textoRef.current)?.focus(); }, [open]);

  const jaPublicada = postagem ? estadoDaPostagem(postagem, agora) === 'publicada' : false;
  const ehProduto = r.midia === 'produto';
  const digitandoZap = pedidos.estado === 'pronto' && (trocandoZap || !pedidos.whatsapp);
  const zapDaPostagem = digitandoZap ? lerWhatsappDosPedidos(zapDigitado) : pedidos.whatsapp;
  const problema = problemaDaPostagem(r, agora, { jaPublicada, whatsapp: zapDaPostagem });
  const erroDoCampo = (c) => (tentou && problema?.campo === c ? problema.texto : null);
  const video = r.midia === 'video' ? lerVideo(r.videoLink) : null;
  const avisoVideo = r.midia === 'video' ? avisoDoVideo(r.videoLink) : null;
  const publico = useMemo(() => (alunos ? contarPublico(alunos, r.modalidades) : null), [alunos, r.modalidades]);

  const muda = (patch) => setR((x) => ({ ...x, ...patch }));
  const mudaProduto = (patch) => setR((x) => ({ ...x, produto: { ...x.produto, ...patch } }));
  const alternaModalidade = (id) => setR((x) => ({
    ...x,
    modalidades: x.modalidades.includes(id) ? x.modalidades.filter((m) => m !== id) : [...x.modalidades, id],
  }));

  const porFotos = (files) => {
    const lista = [...(files || [])];
    const recusa = lista.map(problemaDaFoto).find(Boolean);
    if (recusa) toast.error(recusa);
    const boas = lista.filter((f) => !problemaDaFoto(f));
    const cabem = Math.max(0, FOTOS_MAX - r.fotos.length);
    if (boas.length > cabem) toast.error(`No máximo ${FOTOS_MAX} fotos por postagem.`);
    const novas = boas.slice(0, cabem).map((arquivo) => {
      const previa = URL.createObjectURL(arquivo);
      previasRef.current.push(previa);
      return { arquivo, previa };
    });
    if (novas.length) muda({ fotos: [...r.fotos, ...novas] });
  };
  const tiraFoto = (i) => muda({ fotos: r.fotos.filter((_, j) => j !== i) });
  const moveFoto = (i, d) => {
    const j = i + d;
    if (j < 0 || j >= r.fotos.length) return;
    const fotos = [...r.fotos];
    [fotos[i], fotos[j]] = [fotos[j], fotos[i]];
    muda({ fotos });
  };

  const salvar = async () => {
    setTentou(true);
    if (problema || gravando) return;
    setGravando(true);
    try {
      // O número vai antes: sem ele, o produto sairia sem o botão.
      if (ehProduto && r.produto.botao === 'whatsapp' && digitandoZap) {
        await gravarWhatsappDosPedidos({ db, appUser, whatsapp: zapDaPostagem });
        setTrocandoZap(false);
      }
      if (postagem) {
        await salvarPostagem({ db, storage, appUser, postagem, rascunho: r, agora: Date.now() });
        toast.success('Postagem salva.');
      } else {
        await criarPostagem({ db, storage, appUser, rascunho: r, agora: Date.now() });
        toast.success(r.quando === 'agendar' ? `Postagem agendada para ${quandoTexto(r.publicarEm).toLowerCase()}.` : 'Postagem publicada no Feed.');
      }
      onClose();
    } catch (e) {
      console.error('feed: gravar postagem', e?.code || e);
      toast.error(e?.code === 'sumiu' || e?.code === 'invalido' ? e.message : 'Não deu para salvar a postagem. Tente de novo.');
    } finally {
      setGravando(false);
    }
  };

  const apagar = async () => {
    if (!postagem || gravando) return;
    setGravando(true);
    try {
      await apagarPostagem({ db, storage, postagem });
      toast.success('Postagem apagada.');
      onClose();
    } catch (e) {
      console.error('feed: apagar postagem', e?.code || e);
      toast.error('Não deu para apagar. Tente de novo.');
      setGravando(false);
    }
  };

  const textoBotao = gravando ? (postagem ? 'Salvando…' : 'Publicando…')
    : postagem ? 'Salvar'
      : r.quando === 'agendar' ? 'Agendar' : 'Publicar agora';
  const minimoData = paraCampoDeData(agora + 5 * 60000);

  const blocoDoTexto = (
    <div className="flex flex-col gap-1.5">
      <Rotulo htmlFor="feed-texto">{ehProduto ? <>Descrição <span className="font-normal text-muted-foreground">(opcional)</span></> : 'Texto'}</Rotulo>
      <textarea
        id="feed-texto"
        ref={textoRef}
        value={r.texto}
        onChange={(e) => muda({ texto: e.target.value })}
        maxLength={TEXTO_MAX + 200}
        rows={ehProduto ? 3 : 5}
        placeholder={ehProduto ? 'Tamanhos, sabores, até quando vale…' : 'O que a academia quer contar aos alunos?'}
        className={cn(CAMPO, 'h-auto resize-y py-2.5 leading-relaxed', ehProduto ? 'min-h-[84px]' : 'min-h-[120px]')}
      />
      <span className={cn('num text-right text-[12px]', r.texto.length > TEXTO_MAX ? 'text-red-700 dark:text-red-400' : 'text-muted-foreground')}>
        {r.texto.length.toLocaleString('pt-BR')} de {TEXTO_MAX.toLocaleString('pt-BR')}
      </span>
      <ErroDoCampo>{erroDoCampo('texto')}</ErroDoCampo>
    </div>
  );

  const blocoDasFotos = (
    <div className="flex flex-col gap-2">
      <Rotulo>Fotos</Rotulo>
      <ul className="flex flex-wrap gap-2.5 pt-1">
        {r.fotos.map((f, i) => (
          <li key={f.path || f.previa} className="group relative size-[104px] overflow-hidden rounded-xl bg-slate-100 dark:bg-white/[0.05]">
            <img src={f.url || f.previa} alt={`Foto ${i + 1}`} className="size-full object-cover" />
            <button type="button" onClick={() => tiraFoto(i)} aria-label={`Tirar a foto ${i + 1}`} className="absolute right-1.5 top-1.5 grid size-6 place-items-center rounded-full bg-black/60 text-white outline-none focus-visible:anel-foco"><X className="size-3.5" /></button>
            {r.fotos.length > 1 && (
              <span className="absolute inset-x-1.5 bottom-1.5 flex justify-between">
                <button type="button" onClick={() => moveFoto(i, -1)} aria-label={`Passar a foto ${i + 1} para antes`} aria-disabled={i === 0 || undefined} className="grid size-6 place-items-center rounded-full bg-black/60 text-white outline-none focus-visible:anel-foco aria-disabled:opacity-30"><ChevronLeft className="size-3.5" /></button>
                <button type="button" onClick={() => moveFoto(i, 1)} aria-label={`Passar a foto ${i + 1} para depois`} aria-disabled={i === r.fotos.length - 1 || undefined} className="grid size-6 place-items-center rounded-full bg-black/60 text-white outline-none focus-visible:anel-foco aria-disabled:opacity-30"><ChevronRight className="size-3.5" /></button>
              </span>
            )}
            {i === 0 && <span className="absolute left-1.5 top-1.5 rounded-md bg-black/60 px-1.5 text-[10.5px] font-semibold text-white">Capa</span>}
          </li>
        ))}
        {r.fotos.length < FOTOS_MAX && (
          <li>
            <button type="button" onClick={() => arquivoRef.current?.click()} className="grid size-[104px] place-items-center rounded-xl border-2 border-dashed border-border text-center text-[12px] font-semibold text-muted-foreground outline-none hover:border-brand-300 hover:text-foreground focus-visible:anel-foco">
              <span><Plus className="mx-auto mb-1 size-5" aria-hidden="true" />Pôr foto<br /><span className="font-normal">até {FOTOS_MAX}</span></span>
            </button>
          </li>
        )}
      </ul>
      <input
        ref={arquivoRef}
        type="file"
        accept={FOTO_TIPOS.join(',')}
        multiple
        className="sr-only"
        tabIndex={-1}
        aria-hidden="true"
        onChange={(e) => { porFotos(e.target.files); e.target.value = ''; }}
      />
      <p className="text-[12px] text-muted-foreground">A primeira é a capa. As fotos ficam mais leves antes de subir.</p>
      <ErroDoCampo>{erroDoCampo('fotos')}</ErroDoCampo>
    </div>
  );

  return (
    <Sheet open={open} onOpenChange={(v) => { if (!v && !gravando) onClose(); }}>
      <SheetContent
        side="right"
        showCloseButton={false}
        onOpenAutoFocus={(e) => e.preventDefault()}
        overlayClassName="z-[130] bg-ink-950/35"
        className="z-[130] w-full gap-0 border-border bg-white p-0 shadow-[0_0_60px_-20px_rgba(8,13,34,.55)] dark:bg-ink-900 sm:max-w-[1000px]"
      >
        <div className="flex min-h-0 flex-1 flex-col">
          <div className="flex items-start justify-between gap-3 border-b border-border px-7 py-5">
            <div>
              <SheetTitle className="font-display text-[20px] font-bold">{postagem ? 'Editar postagem' : 'Nova postagem'}</SheetTitle>
              <SheetDescription className="text-[13px]">
                {postagem && jaPublicada ? `Publicada ${quandoTexto(postagem.publicarEm, agora).toLowerCase()}. As mudanças aparecem na hora no app.` : 'Aparece no Feed do app do aluno, na hora ou no dia que você escolher.'}
              </SheetDescription>
            </div>
            <button type="button" onClick={() => { if (!gravando) onClose(); }} aria-label="Fechar" className="grid size-9 place-items-center rounded-lg text-muted-foreground outline-none hover:bg-muted focus-visible:anel-foco"><X className="size-5" /></button>
          </div>

          <div className="grid min-h-0 flex-1 overflow-y-auto lg:grid-cols-[minmax(0,1fr)_340px]" inert={gravando || undefined}>
            <div className="flex flex-col gap-5 px-7 py-6">
              <div className="flex flex-col gap-2">
                <Rotulo>O que você vai postar</Rotulo>
                <div className="flex flex-wrap gap-2" role="group" aria-label="O que você vai postar">
                  <Escolha on={r.midia === 'nenhuma'} onClick={() => muda({ midia: 'nenhuma' })}><Type className="size-4" aria-hidden="true" />Só texto</Escolha>
                  <Escolha on={r.midia === 'fotos'} onClick={() => muda({ midia: 'fotos' })}><ImageIcon className="size-4" aria-hidden="true" />Fotos</Escolha>
                  <Escolha on={r.midia === 'video'} onClick={() => muda({ midia: 'video' })}><PlayCircle className="size-4" aria-hidden="true" />Link de vídeo</Escolha>
                  <Escolha on={ehProduto} onClick={() => muda({ midia: 'produto' })}><ShoppingBag className="size-4" aria-hidden="true" />Produto</Escolha>
                </div>
              </div>

              {ehProduto ? (
                <>
                  {blocoDasFotos}
                  <NomeEPreco produto={r.produto} muda={mudaProduto} erroDoCampo={erroDoCampo} />
                  {blocoDoTexto}
                  <BotaoDoProduto
                    produto={r.produto}
                    muda={mudaProduto}
                    erroDoCampo={erroDoCampo}
                    zap={{
                      estado: pedidos.estado,
                      numero: pedidos.whatsapp,
                      digitando: digitandoZap,
                      valor: zapDigitado,
                      muda: setZapDigitado,
                      trocar: () => { setZapDigitado(''); setTrocandoZap(true); },
                      manter: () => setTrocandoZap(false),
                    }}
                  />
                </>
              ) : (
                <>
                  {blocoDoTexto}
                  {r.midia === 'fotos' && blocoDasFotos}
                  {r.midia === 'video' && (
                    <div className="flex flex-col gap-2">
                      <Rotulo htmlFor="feed-video">Link do vídeo</Rotulo>
                      <div className={cn(CAMPO, 'flex items-center gap-2 focus-within:anel-foco')}>
                        <Link2 className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                        <input
                          value={r.videoLink}
                          onChange={(e) => muda({ videoLink: e.target.value })}
                          placeholder="Cole o link do YouTube, do Vimeo ou do Instagram"
                          id="feed-video"
                          inputMode="url"
                          className="min-w-0 flex-1 bg-transparent outline-none"
                        />
                      </div>
                      {avisoVideo && (
                        <p className={cn('flex items-start gap-1.5 text-[12.5px]', avisoVideo.ok ? 'text-emerald-700 dark:text-emerald-300' : 'text-amber-800 dark:text-amber-200')} role="status">
                          <PlayCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />{avisoVideo.texto}
                        </p>
                      )}
                      {!r.videoLink.trim() && <p className="text-[12px] text-muted-foreground">No YouTube, o vídeo pode ser "Não listado": só quem tem o link vê. "Privado" não toca.</p>}
                      <ErroDoCampo>{erroDoCampo('video')}</ErroDoCampo>
                    </div>
                  )}
                </>
              )}

              <div className="flex flex-col gap-2">
                <Rotulo>Quem vê</Rotulo>
                <div className="flex flex-wrap gap-2" role="group" aria-label="Quem vê">
                  <Escolha on={r.modalidades.length === 0} onClick={() => muda({ modalidades: [] })}>Todos os alunos</Escolha>
                  {modalities.map((m) => (
                    <Escolha key={m.id} on={r.modalidades.includes(m.id)} onClick={() => alternaModalidade(m.id)}>{m.name}</Escolha>
                  ))}
                </div>
                <p className="text-[12.5px] text-muted-foreground" role="status">
                  {publico == null ? 'Contando os alunos…'
                    : `${publico.toLocaleString('pt-BR')} ${publico === 1 ? 'aluno' : 'alunos'} com contrato valendo${r.modalidades.length ? ' nessas modalidades' : ''}. Quem tem o app vê; os outros, quando entrarem.`}
                </p>
              </div>

              <div className="divide-y divide-border rounded-2xl border border-border px-4">
                <Opcao id="feed-comentarios" titulo="Permitir comentários" sub="Os alunos comentam com o primeiro nome e a inicial do sobrenome." checked={r.comentarios} onChange={(v) => muda({ comentarios: v })} />
                <Opcao id="feed-fixar" titulo="Fixar no alto do Feed" sub="Fica em primeiro até você soltar. Só uma postagem fixada por vez." checked={r.fixada} onChange={(v) => muda({ fixada: v })} />
                <Opcao id="feed-avisar" titulo="Avisar no celular" sub="Notificação “Postagem nova da academia” para quem ligou os avisos do app." checked={r.avisar} onChange={(v) => muda({ avisar: v })} />
              </div>

              {!jaPublicada && (
                <div className="flex flex-col gap-2">
                  <Rotulo>Quando publicar</Rotulo>
                  <div className="flex flex-wrap gap-2" role="group" aria-label="Quando publicar">
                    <Escolha on={r.quando === 'agora'} onClick={() => muda({ quando: 'agora' })}><Send className="size-4" aria-hidden="true" />Agora</Escolha>
                    <Escolha on={r.quando === 'agendar'} onClick={() => muda({ quando: 'agendar' })}><CalendarClock className="size-4" aria-hidden="true" />Escolher dia e hora</Escolha>
                  </div>
                  {r.quando === 'agendar' && (
                    <label className="flex flex-wrap items-center gap-2 text-[13.5px]">
                      <input
                        type="datetime-local"
                        value={paraCampoDeData(r.publicarEm)}
                        min={minimoData}
                        onChange={(e) => muda({ publicarEm: doCampoDeData(e.target.value) })}
                        aria-label="Dia e hora de publicar"
                        className={cn(CAMPO, 'num')}
                      />
                      <span className="text-[12.5px] text-muted-foreground">Horário de Brasília. Até 90 dias à frente.</span>
                    </label>
                  )}
                  <ErroDoCampo>{erroDoCampo('quando')}</ErroDoCampo>
                </div>
              )}
            </div>

            <div className="border-t border-border bg-slate-50/70 px-5 py-6 dark:bg-white/[0.02] lg:border-l lg:border-t-0">
              <div className="lg:sticky lg:top-0">
                <PreviaNoCelular academia={academia} texto={r.texto} midia={r.midia} fotos={usaFotos(r) ? r.fotos : []} video={video} comentarios={r.comentarios} produto={ehProduto ? { ...r.produto, precoCentavos: lerPrecoDoProduto(r.produto.preco) ?? null } : null} />
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border px-7 py-4">
            <div className="flex min-w-0 items-center gap-3">
              {postagem && !confirmaApagar && (
                <button type="button" onClick={() => setConfirmaApagar(true)} className="inline-flex h-10 items-center gap-1.5 rounded-xl px-3 text-[13px] font-semibold text-red-700 outline-none hover:bg-red-50 focus-visible:anel-foco dark:text-red-400 dark:hover:bg-red-500/10"><Trash2 className="size-4" aria-hidden="true" />Apagar</button>
              )}
              {postagem && confirmaApagar && (
                <span className="flex items-center gap-2 text-[13px]">
                  Apagar a postagem e os comentários?
                  <button type="button" onClick={apagar} aria-disabled={gravando || undefined} className="h-9 rounded-lg bg-red-600 px-3 text-[13px] font-semibold text-white outline-none hover:bg-red-700 focus-visible:anel-foco focus-visible:ring-offset-2 focus-visible:ring-offset-background">Apagar</button>
                  <button type="button" onClick={() => setConfirmaApagar(false)} className="h-9 rounded-lg px-3 text-[13px] font-semibold text-muted-foreground outline-none hover:bg-muted focus-visible:anel-foco">Não</button>
                </span>
              )}
              <p role="status" className="text-[12.5px] text-muted-foreground">{tentou && problema ? problema.texto : ''}</p>
            </div>
            <div className="flex gap-2.5">
              <button type="button" onClick={() => { if (!gravando) onClose(); }} className={BOTAO_CONTORNO}>Cancelar</button>
              <button type="button" onClick={salvar} aria-disabled={gravando || undefined} className={BOTAO_CHEIO}>
                {!postagem && <Send className="size-4" aria-hidden="true" />}{textoBotao}
              </button>
            </div>
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
}

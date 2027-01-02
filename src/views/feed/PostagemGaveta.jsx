// A gaveta de nova postagem e de editar postagem do Feed: texto, fotos (até
// 10), link de vídeo ou produto (fotos, nome, preço e o botão de pedir), quem
// vê, comentários, fixar, aviso no celular e quando publicar, com a prévia do
// app ao lado. As regras moram em src/lib/feed/postagens.js e produto.js, e a
// gravação em src/lib/feed/feedWrites.js.
import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Image as ImageIcon, PlayCircle, Plus, ShoppingBag, Type, X } from 'lucide-react';
import { Input } from '../../components/gestao/input.jsx';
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
import { AREA, CAMPO } from '../crm/aparencia.js';
import { GavetaDoCrm, LinhaDaChave, Marca, PeDaGaveta, Quadro, Rotulado, Segmento } from '../crm/pecas.jsx';
import { FOCO } from '../financeiro/aparencia.js';
import { PreviaNoCelular } from './partes.jsx';
import { BotaoDoProduto, NomeEPreco } from './ProdutoCampos.jsx';

const TIPOS = [
  ['nenhuma', <><Type key="i" className="size-4" aria-hidden="true" />Só texto</>],
  ['fotos', <><ImageIcon key="i" className="size-4" aria-hidden="true" />Fotos</>],
  ['video', <><PlayCircle key="i" className="size-4" aria-hidden="true" />Vídeo</>],
  ['produto', <><ShoppingBag key="i" className="size-4" aria-hidden="true" />Produto</>],
];
const NA_FOTO = cn('absolute grid size-7 place-items-center rounded-full bg-black/60 text-[#ffffff] after:absolute after:-inset-1.5 aria-disabled:opacity-30', FOCO);

export function PostagemGaveta({ onClose, db, appUser, postagem = null, modalities = [], alunos, academia, agora, pedidos }) {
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

  const textoBotao = postagem ? 'Salvar' : r.quando === 'agendar' ? 'Agendar' : 'Publicar agora';

  const blocoDoTexto = (
    <Rotulado rotulo={ehProduto ? 'Descrição, se quiser' : 'Texto'} htmlFor="feed-texto" erro={erroDoCampo('texto')}>
      <textarea
        id="feed-texto" ref={textoRef} value={r.texto} onChange={(e) => muda({ texto: e.target.value })} maxLength={TEXTO_MAX + 200} rows={ehProduto ? 3 : 5}
        placeholder={ehProduto ? 'Tamanhos, sabores, até quando vale…' : 'O que a academia quer contar aos alunos?'} className={cn(AREA, 'resize-y')}
      />
      <span className={cn('text-right text-[13px] tabular-nums', r.texto.length > TEXTO_MAX ? 'text-grave-texto' : 'text-muted-foreground')}>{r.texto.length.toLocaleString('pt-BR')} de {TEXTO_MAX.toLocaleString('pt-BR')}</span>
    </Rotulado>
  );

  const blocoDasFotos = (
    <Rotulado rotulo="Fotos" dica="A primeira é a capa. As fotos ficam mais leves antes de subir." erro={erroDoCampo('fotos')}>
      <ul className="flex flex-wrap gap-2.5">
        {r.fotos.map((f, i) => (
          <li key={f.path || f.previa} className="relative size-[108px] overflow-hidden rounded-2xl bg-muted">
            <img src={f.url || f.previa} alt={`Foto ${i + 1}`} className="size-full object-cover" />
            <button type="button" onClick={() => tiraFoto(i)} aria-label={`Tirar a foto ${i + 1}`} className={cn(NA_FOTO, 'top-1.5 right-1.5')}><X className="size-4" /></button>
            {r.fotos.length > 1 && (
              <>
                <button type="button" onClick={() => moveFoto(i, -1)} aria-label={`Passar a foto ${i + 1} para antes`} aria-disabled={i === 0 || undefined} className={cn(NA_FOTO, 'bottom-1.5 left-1.5')}><ChevronLeft className="size-4" /></button>
                <button type="button" onClick={() => moveFoto(i, 1)} aria-label={`Passar a foto ${i + 1} para depois`} aria-disabled={i === r.fotos.length - 1 || undefined} className={cn(NA_FOTO, 'right-1.5 bottom-1.5')}><ChevronRight className="size-4" /></button>
              </>
            )}
            {i === 0 && <span className="absolute top-1.5 left-1.5 rounded-full bg-black/60 px-2 text-[13px] leading-6 font-medium text-[#ffffff]">Capa</span>}
          </li>
        ))}
        {r.fotos.length < FOTOS_MAX && (
          <li>
            <button type="button" onClick={() => arquivoRef.current?.click()} className={cn('grid size-[108px] place-items-center rounded-2xl bg-muted text-center text-[14px] leading-5 font-medium transition-colors hover:bg-foreground/[.09] motion-reduce:transition-none', FOCO)}>
              <span><Plus className="mx-auto mb-1 size-5" aria-hidden="true" />Pôr foto<span className="block text-[13px] font-normal text-muted-foreground">até {FOTOS_MAX}</span></span>
            </button>
          </li>
        )}
      </ul>
      <input ref={arquivoRef} type="file" accept={FOTO_TIPOS.join(',')} multiple className="sr-only" tabIndex={-1} aria-hidden="true" onChange={(e) => { porFotos(e.target.files); e.target.value = ''; }} />
    </Rotulado>
  );

  return (
    <GavetaDoCrm
      larga rascunho gravando={gravando} onFechar={onClose} aoAbrir={postagem ? undefined : () => textoRef.current?.focus()}
      titulo={postagem ? 'Editar postagem' : 'Nova postagem'}
      sub={postagem && jaPublicada ? `Publicada ${quandoTexto(postagem.publicarEm, agora).toLowerCase()}. As mudanças aparecem na hora no app.` : 'Aparece no Feed do app do aluno, na hora ou no dia que você escolher.'}
      aoLado={<PreviaNoCelular academia={academia} texto={r.texto} midia={r.midia} fotos={usaFotos(r) ? r.fotos : []} video={video} comentarios={r.comentarios} produto={ehProduto ? { ...r.produto, precoCentavos: lerPrecoDoProduto(r.produto.preco) ?? null } : null} />}
      pe={(
        <PeDaGaveta
          aviso={tentou && problema ? problema.texto : ''} erro botao={textoBotao} fazendo={postagem ? 'Salvando…' : 'Publicando…'} gravando={gravando} onCancelar={onClose} onSalvar={salvar}
          apagar={postagem && { texto: 'Apagar', pergunta: 'Apagar a postagem e os comentários?', pedindo: confirmaApagar, setPedindo: setConfirmaApagar, onApagar: apagar }}
        />
      )}
    >
      <Segmento rotulo="O que você vai postar" valor={r.midia} onValor={(midia) => muda({ midia })} opcoes={TIPOS} />

      {ehProduto ? (
        <>
          {blocoDasFotos}
          <NomeEPreco produto={r.produto} muda={mudaProduto} erroDoCampo={erroDoCampo} />
          {blocoDoTexto}
          <BotaoDoProduto
            produto={r.produto} muda={mudaProduto} erroDoCampo={erroDoCampo}
            zap={{
              estado: pedidos.estado, numero: pedidos.whatsapp, digitando: digitandoZap, valor: zapDigitado, muda: setZapDigitado,
              trocar: () => { setZapDigitado(''); setTrocandoZap(true); }, manter: () => setTrocandoZap(false),
            }}
          />
        </>
      ) : (
        <>
          {blocoDoTexto}
          {r.midia === 'fotos' && blocoDasFotos}
          {r.midia === 'video' && (
            <Rotulado rotulo="Link do vídeo" htmlFor="feed-video" dica={'No YouTube, o vídeo pode ser "Não listado": só quem tem o link vê. "Privado" não toca.'} erro={erroDoCampo('video')}>
              <Input id="feed-video" value={r.videoLink} onChange={(e) => muda({ videoLink: e.target.value })} placeholder="Cole o link do YouTube, do Vimeo ou do Instagram" inputMode="url" className={CAMPO} />
              {avisoVideo && <p role="status" className={cn('text-[14px] leading-5', avisoVideo.ok ? 'text-tranquilo-texto' : 'text-atencao-texto')}>{avisoVideo.texto}</p>}
            </Rotulado>
          )}
        </>
      )}

      <Rotulado rotulo="Quem vê">
        <div className="flex flex-wrap gap-2" role="group" aria-label="Quem vê">
          <Marca on={r.modalidades.length === 0} onClick={() => muda({ modalidades: [] })}>Todos os alunos</Marca>
          {modalities.map((m) => <Marca key={m.id} on={r.modalidades.includes(m.id)} onClick={() => alternaModalidade(m.id)}>{m.name}</Marca>)}
        </div>
        <p role="status" className="text-[14px] leading-5 text-muted-foreground">
          {publico == null ? 'Contando os alunos…' : `${publico.toLocaleString('pt-BR')} ${publico === 1 ? 'aluno' : 'alunos'} com contrato valendo${r.modalidades.length ? ' nessas modalidades' : ''}. Quem tem o app vê; os outros, quando entrarem.`}
        </p>
      </Rotulado>

      <Quadro className="px-4 py-1">
        <LinhaDaChave nome="Permitir comentários" dica="Os alunos comentam com o primeiro nome e a inicial do sobrenome." ligada={r.comentarios} onMudar={(v) => muda({ comentarios: v })} />
        <LinhaDaChave nome="Fixar no alto do Feed" dica="Fica em primeiro até você soltar. Só uma postagem fixada por vez." ligada={r.fixada} onMudar={(v) => muda({ fixada: v })} />
        <LinhaDaChave nome="Avisar no celular" dica="Notificação “Postagem nova da academia” para quem ligou os avisos do app." ligada={r.avisar} onMudar={(v) => muda({ avisar: v })} />
      </Quadro>

      {!jaPublicada && (
        <Rotulado rotulo="Quando publicar" erro={erroDoCampo('quando')}>
          <div className="flex flex-wrap items-center gap-3">
            <Segmento rotulo="Quando publicar" valor={r.quando} onValor={(quando) => muda({ quando })} opcoes={[['agora', 'Agora'], ['agendar', 'Escolher dia e hora']]} />
            {r.quando === 'agendar' && (
              <Input type="datetime-local" value={paraCampoDeData(r.publicarEm)} min={paraCampoDeData(agora + 5 * 60000)} onChange={(e) => muda({ publicarEm: doCampoDeData(e.target.value) })} aria-label="Dia e hora de publicar" className={cn(CAMPO, 'w-auto tabular-nums dark:scheme-dark')} />
            )}
          </div>
          {r.quando === 'agendar' && <p className="text-[13px] text-muted-foreground">Horário de Brasília. Até 90 dias à frente.</p>}
        </Rotulado>
      )}
    </GavetaDoCrm>
  );
}

// A tela Feed (Administração → Feed, só com o Stronix 2.0 e a permissão
// feed.postar): o que a academia posta no app do aluno do STRONIX Coach
// (texto, fotos, link de vídeo ou produto) e os comentários dos alunos. Decisões do
// Johnny em 18/12/2026: a Gestão é a dona do Feed; o app lê pela ponte.
// Abas no endereço: postagens (padrão) e comentarios.
import { useEffect, useMemo, useRef, useState } from 'react';
import { CalendarClock, EyeOff, Flag, Heart, Info, MessageCircle, MoreHorizontal, Pencil, Pin, PinOff, Plus, Reply, ShoppingBag, Trash2 } from 'lucide-react';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../../components/ui/tabs.jsx';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '../../components/ui/dialog.jsx';
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger,
} from '../../components/ui/dropdown-menu.jsx';
import { LeadLink } from '../../components/nav/AppLink.jsx';
import { FilterBar } from '../dashboard/DashFilterBar.jsx';
import { useMinuteClock } from '../../hooks/useMinuteClock.js';
import { useFeed } from '../../hooks/useFeed.js';
import { useGeneralConfig } from '../../contexts/GeneralConfigContext.jsx';
import { useToast } from '../../contexts/ToastContext.jsx';
import { cn } from '../../lib/utils.js';
import { appId, storage } from '../../lib/firebase.js';
import {
  alcanceTexto, COMENTARIO_MAX, estadoDaPostagem, haQuantoTempo, iniciais, instanteDe, ordenarPostagens, quandoTexto, seloDaMidia,
} from '../../lib/feed/postagens.js';
import { precoTexto, produtoDe } from '../../lib/feed/produto.js';
import { alunosComContrato } from '../../lib/feed/publico.js';
import { apagarComentarioDaAcademia, apagarPostagem, fixarPostagem, ocultarComentario, responderComentario } from '../../lib/feed/feedWrites.js';
import { PedidosDialogo } from './PedidosDoFeed.jsx';
import { PostagemGaveta } from './PostagemGaveta.jsx';
import { BOTAO_CHEIO, BOTAO_CONTORNO, CAMPO, CARTAO, Miniatura, TAB_TRIGGER } from './partes.jsx';

const ABAS = ['postagens', 'comentarios'];
const SELO = 'inline-flex items-center gap-1 rounded-md px-1.5 py-px text-[11px] font-semibold';

// Quando a pessoa viu os comentários pela última vez, neste navegador: o que
// chegou depois é "novo". Guardado por academia e pessoa.
const chaveDoVisto = (uid) => `stronilead:feed-comentarios-visto:${appId}:${uid || 'anon'}`;
function lerVisto(uid) {
  try { return Number(localStorage.getItem(chaveDoVisto(uid))) || 0; } catch { return 0; }
}
function gravarVisto(uid, ms) {
  try { localStorage.setItem(chaveDoVisto(uid), String(ms)); } catch { /* navegador sem armazenamento */ }
}

const doAluno = (c) => c?.autor?.tipo === 'aluno';
const resumo = (texto, n = 48) => {
  const t = String(texto ?? '').replace(/\s+/g, ' ').trim();
  if (!t) return 'postagem sem texto';
  return t.length > n ? `${t.slice(0, n).trimEnd()}…` : t;
};

function Aviso({ children, tom = 'info' }) {
  return (
    <p className={cn('flex items-start gap-2 rounded-xl px-4 py-3 text-[13px]', tom === 'erro'
      ? 'border border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-200'
      : 'bg-brand-50/70 text-brand-900 dark:bg-brand-500/10 dark:text-brand-100')}
    role={tom === 'erro' ? 'alert' : undefined}>
      <Info className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
      <span>{children}</span>
    </p>
  );
}

function LinhaDaPostagem({ p, agora, modalities, comentarios, novos, onEditar, onFixar, onApagar, onVerComentarios }) {
  const agendada = estadoDaPostagem(p, agora) === 'agendada';
  const produto = produtoDe(p);
  const selo = produto ? null : seloDaMidia(p);
  return (
    <li className="relative flex gap-4 px-5 py-4 hover:bg-slate-50/70 dark:hover:bg-white/[0.02] md:px-6">
      <Miniatura postagem={p} />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2 text-[12.5px] text-muted-foreground">
          {agendada && <span className={cn(SELO, 'bg-violet-50 text-violet-700 dark:bg-violet-500/10 dark:text-violet-300')}><CalendarClock className="size-3" aria-hidden="true" />Agendada para {quandoTexto(p.publicarEm, agora).toLowerCase()}</span>}
          {p.fixada && <span className={cn(SELO, 'bg-accent-50 text-accent-600 dark:bg-accent-500/10 dark:text-accent-400')}><Pin className="size-3" aria-hidden="true" />Fixada</span>}
          {produto && <span className={cn(SELO, 'bg-brand-50 text-brand-700 dark:bg-brand-500/15 dark:text-brand-300')}><ShoppingBag className="size-3" aria-hidden="true" />Produto</span>}
          {selo && <span className={cn(SELO, 'bg-rose-50 text-rose-700 dark:bg-rose-500/10 dark:text-rose-300')}>{selo}</span>}
          {!agendada && <span>{quandoTexto(p.publicarEm, agora)}{p.criadoPorNome ? ` · por ${p.criadoPorNome.split(' ')[0]}` : ''}</span>}
          <span className={cn(SELO, 'bg-slate-100 text-slate-600 dark:bg-white/[0.06] dark:text-slate-300')}>{alcanceTexto(p, modalities)}</span>
        </div>
        {/* O texto é o botão de abrir: a linha inteira responde ao clique. */}
        <button type="button" onClick={onEditar} className="mt-1 block w-full text-left outline-none after:absolute after:inset-0 focus-visible:after:anel-foco">
          {produto && <span className="block text-[15px] font-semibold text-foreground">{produto.nome} <span className="num font-normal text-muted-foreground">· {precoTexto(produto.precoCentavos)}</span></span>}
          {(p.texto || !produto) && <span className={cn('line-clamp-2 text-[14px]', p.texto ? 'text-foreground' : 'italic text-muted-foreground')}>{p.texto || 'Sem texto'}</span>}
        </button>
        {!agendada && (
          <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px] text-muted-foreground">
            <span className="num inline-flex items-center gap-1.5"><Heart className="size-4" aria-hidden="true" />{p.curtidas ?? 0} {(p.curtidas ?? 0) === 1 ? 'curtida' : 'curtidas'}</span>
            {p.comentarios === false
              ? <span className="inline-flex items-center gap-1.5"><MessageCircle className="size-4" aria-hidden="true" />Comentários desligados</span>
              : (
                <button type="button" onClick={onVerComentarios} className="relative z-10 inline-flex items-center gap-1.5 rounded-md outline-none hover:text-foreground focus-visible:anel-foco">
                  <MessageCircle className="size-4" aria-hidden="true" />
                  <span className="num">{comentarios} {comentarios === 1 ? 'comentário' : 'comentários'}</span>
                  {novos > 0 && <b className="num rounded-md bg-brand-50 px-1.5 text-[11px] font-semibold text-brand-700 dark:bg-brand-500/15 dark:text-brand-300">{novos} {novos === 1 ? 'novo' : 'novos'}</b>}
                </button>
              )}
            <span className="num">Vista por {p.vistas ?? 0} {(p.vistas ?? 0) === 1 ? 'aluno' : 'alunos'}</span>
          </div>
        )}
      </div>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button type="button" aria-label="Mais ações da postagem" className="relative z-10 grid size-9 shrink-0 place-items-center rounded-lg text-muted-foreground outline-none hover:bg-slate-100 focus-visible:anel-foco dark:hover:bg-white/[0.06]">
            <MoreHorizontal className="size-5" aria-hidden="true" />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-48">
          <DropdownMenuItem onSelect={onEditar}><Pencil className="size-4" aria-hidden="true" />Editar</DropdownMenuItem>
          <DropdownMenuItem onSelect={onFixar}>
            {p.fixada ? <PinOff className="size-4" aria-hidden="true" /> : <Pin className="size-4" aria-hidden="true" />}
            {p.fixada ? 'Soltar do alto' : 'Fixar no alto'}
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem variant="destructive" onSelect={onApagar}><Trash2 className="size-4" aria-hidden="true" />Apagar</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </li>
  );
}

function Postagens({ postagens, agora, modalities, contagem, onEditar, onFixar, onApagar, onVerComentarios, onNova }) {
  if (!postagens.length) {
    return (
      <div className={cn(CARTAO, 'flex flex-col items-center gap-3 px-6 py-12 text-center')}>
        <p className="font-display text-[17px] font-bold">Nenhuma postagem ainda</p>
        <p className="max-w-md text-[13.5px] text-muted-foreground">Poste um aviso, as fotos de um evento, o link de um vídeo ou um produto. Os alunos veem no Feed do app, curtem e comentam.</p>
        <button type="button" onClick={onNova} className={BOTAO_CHEIO}><Plus className="size-4" aria-hidden="true" />Nova postagem</button>
      </div>
    );
  }
  return (
    <div className={cn(CARTAO, 'overflow-hidden')}>
      <ul className="divide-y divide-border">
        {postagens.map((p) => (
          <LinhaDaPostagem
            key={p.id}
            p={p}
            agora={agora}
            modalities={modalities}
            comentarios={contagem.get(p.id)?.total ?? 0}
            novos={contagem.get(p.id)?.novos ?? 0}
            onEditar={() => onEditar(p)}
            onFixar={() => onFixar(p)}
            onApagar={() => onApagar(p)}
            onVerComentarios={onVerComentarios}
          />
        ))}
      </ul>
    </div>
  );
}

function Responder({ comentario, db, appUser, onFechar }) {
  const toast = useToast();
  const [texto, setTexto] = useState('');
  const [gravando, setGravando] = useState(false);
  const campo = useRef(null);
  useEffect(() => { campo.current?.focus(); }, []);
  const vazio = !texto.trim();
  const enviar = async () => {
    if (vazio || gravando) return;
    setGravando(true);
    try {
      await responderComentario({ db, appUser, comentario, texto });
      toast.success('Resposta publicada.');
      onFechar();
    } catch (e) {
      console.error('feed: responder comentário', e?.code || e);
      toast.error(e?.code === 'invalido' ? e.message : 'Não deu para responder. Tente de novo.');
      setGravando(false);
    }
  };
  const id = `resposta-${comentario.id}`;
  return (
    <div className="mt-2 flex flex-col gap-2">
      <label htmlFor={id} className="sr-only">Resposta da academia para {comentario.autor?.nome}</label>
      <textarea
        id={id}
        ref={campo}
        value={texto}
        maxLength={COMENTARIO_MAX}
        onChange={(e) => setTexto(e.target.value)}
        onKeyDown={(e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) enviar(); if (e.key === 'Escape') onFechar(); }}
        readOnly={gravando}
        rows={2}
        placeholder={`Responder ${comentario.autor?.nome || 'o aluno'} como a academia`}
        className={cn(CAMPO, 'h-auto min-h-[64px] resize-y py-2 text-[14px] leading-relaxed')}
      />
      <div className="flex items-center justify-end gap-2">
        <span className="num mr-auto text-[12px] text-muted-foreground">{texto.length} de {COMENTARIO_MAX}</span>
        <button type="button" onClick={onFechar} className={cn(BOTAO_CONTORNO, 'h-9 px-3')}>Cancelar</button>
        <button type="button" onClick={enviar} aria-disabled={vazio || gravando || undefined} className={cn(BOTAO_CHEIO, 'h-9 px-3')}>{gravando ? 'Enviando…' : 'Responder'}</button>
      </div>
    </div>
  );
}

function LinhaDoComentario({ c, post, agora, novo, db, appUser, respondendo, onResponder, onFecharResposta }) {
  const toast = useToast();
  const [gravando, setGravando] = useState(false);
  const aluno = doAluno(c);
  const nome = c.autor?.nome || (aluno ? 'Aluno' : 'Academia');
  const denuncias = Number(c.denuncias) || 0;

  const acao = async (fn, falha) => {
    if (gravando) return;
    setGravando(true);
    try { await fn(); } catch (e) {
      console.error('feed: comentário', e?.code || e);
      toast.error(falha);
    } finally { setGravando(false); }
  };
  const ocultar = () => acao(() => ocultarComentario({ db, appUser, id: c.id, ocultar: !c.oculto }), 'Não deu para mudar o comentário. Tente de novo.');
  const apagar = () => acao(() => apagarComentarioDaAcademia({ db, comentario: c }), 'Não deu para apagar o comentário. Tente de novo.');

  return (
    <li className={cn('flex items-start gap-3 px-5 py-3.5 md:px-6', c.oculto && 'bg-slate-50/60 dark:bg-white/[0.02]')}>
      <span className={cn('grid size-9 shrink-0 place-items-center rounded-full text-[12px] font-bold', aluno
        ? 'bg-slate-100 text-slate-600 dark:bg-white/[0.06] dark:text-slate-300'
        : 'bg-brand-600 text-white')} aria-hidden="true">{aluno ? iniciais(nome) : 'A'}</span>
      <div className="min-w-0 flex-1">
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px]">
          {aluno && c.autor?.leadId
            ? <LeadLink leadId={c.autor.leadId} className="font-semibold text-brand-700 hover:underline dark:text-brand-300">{nome}</LeadLink>
            : <b className="font-semibold text-foreground">{aluno ? nome : `Academia${nome && nome !== 'Academia' ? ` (${nome.split(' ')[0]})` : ''}`}</b>}
          <span className="text-muted-foreground">
            {c.respondeA?.nome ? `respondeu ${c.respondeA.nome} ` : ''}em “{resumo(post?.texto || produtoDe(post)?.nome)}” · {haQuantoTempo(c.criadoEm, agora)}
          </span>
          {novo && <span className="size-2 rounded-full bg-brand-600" role="img" aria-label="Novo" />}
          {denuncias > 0 && <span className={cn(SELO, 'bg-rose-50 text-rose-700 dark:bg-rose-500/10 dark:text-rose-300')}><Flag className="size-3" aria-hidden="true" />{denuncias} {denuncias === 1 ? 'denúncia' : 'denúncias'}</span>}
          {c.oculto && <span className={cn(SELO, 'bg-slate-100 text-slate-600 dark:bg-white/[0.06] dark:text-slate-300')}><EyeOff className="size-3" aria-hidden="true" />Oculto{c.ocultoPorNome ? ` por ${c.ocultoPorNome.split(' ')[0]}` : ''}</span>}
          {c.respondido && <span className={cn(SELO, 'bg-emerald-50 text-emerald-800 dark:bg-emerald-500/10 dark:text-emerald-300')}>Respondido</span>}
        </p>
        <p className={cn('mt-0.5 whitespace-pre-line break-words text-[14px]', c.oculto ? 'text-muted-foreground' : 'text-foreground')}>{c.texto}</p>
        {respondendo && <Responder comentario={c} db={db} appUser={appUser} onFechar={onFecharResposta} />}
      </div>
      <div className="flex shrink-0 flex-wrap justify-end gap-2">
        {aluno && !c.oculto && !respondendo && (
          <button type="button" onClick={onResponder} className={cn(BOTAO_CONTORNO, 'h-9 px-3')}><Reply className="size-4" aria-hidden="true" />Responder</button>
        )}
        {aluno
          ? <button type="button" onClick={ocultar} aria-disabled={gravando || undefined} className={cn(BOTAO_CONTORNO, 'h-9 px-3')}><EyeOff className="size-4" aria-hidden="true" />{c.oculto ? 'Mostrar' : 'Ocultar'}</button>
          : <button type="button" onClick={apagar} aria-disabled={gravando || undefined} className={cn(BOTAO_CONTORNO, 'h-9 px-3')}><Trash2 className="size-4" aria-hidden="true" />Apagar</button>}
      </div>
    </li>
  );
}

function Comentarios({ comentarios, porId, agora, vistoAte, db, appUser }) {
  const [respondendo, setRespondendo] = useState(null);
  if (!comentarios.length) {
    return (
      <div className={cn(CARTAO, 'px-6 py-12 text-center')}>
        <p className="font-display text-[17px] font-bold">Nenhum comentário ainda</p>
        <p className="mt-1 text-[13.5px] text-muted-foreground">Quando os alunos comentarem pelo app, os comentários aparecem aqui.</p>
      </div>
    );
  }
  return (
    <div className={cn(CARTAO, 'overflow-hidden')}>
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 border-b border-border px-5 py-3.5 md:px-6">
        <h3 className="text-[15px] font-semibold">Comentários</h3>
        <p className="text-[12.5px] text-muted-foreground">Aparecem na hora para os alunos. Oculte o que não cabe: o aluno não é avisado.</p>
      </div>
      <ul className="divide-y divide-border">
        {comentarios.map((c) => (
          <LinhaDoComentario
            key={c.id}
            c={c}
            post={porId.get(c.postId)}
            agora={agora}
            novo={doAluno(c) && (instanteDe(c.criadoEm) ?? 0) > vistoAte}
            db={db}
            appUser={appUser}
            respondendo={respondendo === c.id}
            onResponder={() => setRespondendo(c.id)}
            onFecharResposta={() => setRespondendo(null)}
          />
        ))}
      </ul>
    </div>
  );
}

function ApagarDialogo({ postagem, onClose, db }) {
  const toast = useToast();
  const [gravando, setGravando] = useState(false);
  const apagar = async () => {
    if (gravando) return;
    setGravando(true);
    try {
      await apagarPostagem({ db, storage, postagem });
      toast.success('Postagem apagada.');
      onClose();
    } catch (e) {
      console.error('feed: apagar postagem', e?.code || e);
      toast.error('Não deu para apagar a postagem. Tente de novo.');
      setGravando(false);
    }
  };
  return (
    <Dialog open={Boolean(postagem)} onOpenChange={(o) => { if (!o && !gravando) onClose(); }}>
      <DialogContent className="max-w-md">
        <DialogTitle className="font-display text-[18px] font-bold">Apagar a postagem?</DialogTitle>
        <DialogDescription className="text-[13.5px]">
          Ela some do Feed dos alunos, com as curtidas, os comentários e as fotos. Não dá para desfazer.
        </DialogDescription>
        <div className="mt-2 flex justify-end gap-2">
          <button type="button" onClick={onClose} className={BOTAO_CONTORNO}>Cancelar</button>
          <button type="button" onClick={apagar} aria-disabled={gravando || undefined} className={cn(BOTAO_CHEIO, 'bg-red-600 hover:bg-red-700')}>{gravando ? 'Apagando…' : 'Apagar'}</button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function FeedView({ db, appUser, tenantName = '', modalities = [], listenersActive = true, aba = null, onAba }) {
  const toast = useToast();
  const relogio = useMinuteClock();
  const agora = relogio.getTime();
  const abaAtual = ABAS.includes(aba) ? aba : 'postagens';
  const { contratos, planos } = useGeneralConfig();
  const { postagens, comentarios, pedidos, pronto, erro } = useFeed({ db, active: listenersActive });
  const uid = appUser?.id;
  const [vistoAte, setVistoAte] = useState(() => lerVisto(uid));
  // { n, postagem }: a gaveta aberta (postagem null é nova), remontada a cada abertura.
  const [gaveta, setGaveta] = useState(null);
  const [paraApagar, setParaApagar] = useState(null);
  const [pedidosAberto, setPedidosAberto] = useState(false);
  const contador = useRef(0);

  const alunos = useMemo(() => alunosComContrato({ contratos, planos, agora: new Date(agora) }), [contratos, planos, agora]);
  const ordenadas = useMemo(() => ordenarPostagens(postagens, agora), [postagens, agora]);
  const porId = useMemo(() => new Map(postagens.map((p) => [p.id, p])), [postagens]);
  // Comentário de postagem que sumiu não aparece (a limpeza pode atrasar).
  const daLista = useMemo(() => comentarios.filter((c) => porId.has(c.postId)), [comentarios, porId]);
  const contagem = useMemo(() => {
    const m = new Map();
    for (const c of daLista) {
      if (c.oculto) continue;
      const x = m.get(c.postId) || { total: 0, novos: 0 };
      x.total += 1;
      if (doAluno(c) && (instanteDe(c.criadoEm) ?? 0) > vistoAte) x.novos += 1;
      m.set(c.postId, x);
    }
    return m;
  }, [daLista, vistoAte]);
  const novos = useMemo(() => daLista.filter((c) => doAluno(c) && (instanteDe(c.criadoEm) ?? 0) > vistoAte).length, [daLista, vistoAte]);

  // Saiu da aba Comentários (ou da tela com ela aberta): o que estava lá foi visto.
  const naAbaDeComentarios = abaAtual === 'comentarios';
  useEffect(() => {
    if (!naAbaDeComentarios) return undefined;
    return () => gravarVisto(uid, Date.now());
  }, [naAbaDeComentarios, uid]);

  const trocarAba = (id) => {
    if (naAbaDeComentarios && id !== 'comentarios') setVistoAte(Date.now());
    onAba?.(id === 'postagens' ? null : id);
  };
  const abrir = (postagem = null) => {
    contador.current += 1;
    setGaveta({ n: contador.current, postagem });
  };
  const fixar = async (p) => {
    try {
      await fixarPostagem({ db, id: p.id, fixar: !p.fixada });
      toast.success(p.fixada ? 'Postagem solta do alto do Feed.' : 'Postagem fixada no alto do Feed.');
    } catch (e) {
      console.error('feed: fixar postagem', e?.code || e);
      toast.error('Não deu para mudar a postagem. Tente de novo.');
    }
  };

  return (
    <div className="-m-4 font-sans md:-m-8">
      <FilterBar title="Feed" subline="O que a academia posta no app do aluno: texto, fotos, vídeo e produtos. Os alunos curtem e comentam.">
        {pronto && !erro && (
          <>
            {pedidos.estado === 'pronto' && (
              <button type="button" onClick={() => setPedidosAberto(true)} className={BOTAO_CONTORNO}>
                <MessageCircle className="size-4" aria-hidden="true" /> WhatsApp dos pedidos
              </button>
            )}
            <button type="button" onClick={() => abrir()} className={BOTAO_CHEIO}>
              <Plus className="size-4" aria-hidden="true" /> Nova postagem
            </button>
          </>
        )}
      </FilterBar>

      <div className="flex flex-col gap-4 px-4 pb-10 md:px-8">
        {erro && <Aviso tom="erro">Não deu para ler o Feed. Recarregue a página.</Aviso>}
        {!erro && !pronto && <p className="py-10 text-center text-[14px] text-muted-foreground" role="status">Carregando o Feed…</p>}
        {!erro && pronto && (
          <>
            <Aviso>O app do aluno ainda não foi liberado: as postagens ficam guardadas e aparecem no Feed quando a academia liberar o acesso dos alunos.</Aviso>
            <Tabs value={abaAtual} onValueChange={trocarAba} className="gap-4">
              <TabsList variant="line" className="w-full justify-start gap-1 rounded-none border-b border-border p-0 group-data-[orientation=horizontal]/tabs:h-10">
                <TabsTrigger value="postagens" className={TAB_TRIGGER}>
                  Postagens
                  <span className="num ml-1.5 rounded-md bg-slate-100 px-1.5 text-[11.5px] dark:bg-white/[0.08]">{postagens.length}</span>
                </TabsTrigger>
                <TabsTrigger value="comentarios" className={TAB_TRIGGER}>
                  Comentários
                  {novos > 0 && <span className="num ml-1.5 rounded-md bg-brand-600 px-1.5 text-[11.5px] font-semibold text-white">{novos} {novos === 1 ? 'novo' : 'novos'}</span>}
                </TabsTrigger>
              </TabsList>
              <TabsContent value="postagens" tabIndex={-1} className="outline-none">
                <Postagens
                  postagens={ordenadas}
                  agora={agora}
                  modalities={modalities}
                  contagem={contagem}
                  onEditar={abrir}
                  onFixar={fixar}
                  onApagar={setParaApagar}
                  onVerComentarios={() => trocarAba('comentarios')}
                  onNova={() => abrir()}
                />
              </TabsContent>
              <TabsContent value="comentarios" tabIndex={-1} className="outline-none">
                <Comentarios comentarios={daLista} porId={porId} agora={agora} vistoAte={vistoAte} db={db} appUser={appUser} />
              </TabsContent>
            </Tabs>
          </>
        )}
      </div>

      {gaveta && (
        <PostagemGaveta
          key={gaveta.n}
          open
          onClose={() => setGaveta(null)}
          db={db}
          appUser={appUser}
          postagem={gaveta.postagem}
          modalities={modalities}
          alunos={alunos}
          academia={tenantName}
          agora={agora}
          pedidos={pedidos}
        />
      )}
      {pedidosAberto && <PedidosDialogo whatsapp={pedidos.whatsapp} onClose={() => setPedidosAberto(false)} db={db} appUser={appUser} />}
      <ApagarDialogo postagem={paraApagar} onClose={() => setParaApagar(null)} db={db} />
    </div>
  );
}

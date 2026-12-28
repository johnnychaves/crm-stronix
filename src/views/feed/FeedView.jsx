// O Feed (grupo CRM, só na STRONIX Gestão e com a permissão feed.postar): o que
// a academia posta no app do aluno do STRONIX Coach (texto, fotos, link de vídeo
// ou produto) e os comentários dos alunos. Decisões do Johnny em 18/12/2026: a
// Gestão é a dona do Feed; o app lê pela ponte. As postagens são um mural, com a
// foto na frente. Abas no endereço: postagens (padrão) e comentarios.
import { useEffect, useMemo, useRef, useState } from 'react';
import { CalendarClock, Eye, EyeOff, Heart, MessageCircle, MoreHorizontal, Pencil, Pin, PinOff, Plus, Reply, Trash2 } from 'lucide-react';
import { Avatar, AvatarFallback } from '../../components/gestao/avatar.jsx';
import { Button } from '../../components/gestao/button.jsx';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '../../components/gestao/dropdown-menu.jsx';
import { TabsContent } from '../../components/gestao/tabs.jsx';
import { LeadLink } from '../../components/nav/AppLink.jsx';
import { useMinuteClock } from '../../hooks/useMinuteClock.js';
import { useFeed } from '../../hooks/useFeed.js';
import { usePaginas } from '../../hooks/usePaginas.js';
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
import { AREA } from '../crm/aparencia.js';
import { AbasDoCrm, Dica, Pergunta, TelaDoCrm } from '../crm/pecas.jsx';
import { FOCO, NOME } from '../financeiro/aparencia.js';
import { Aviso, Vazio } from '../financeiro/pecas.jsx';
import { PAINEL } from '../professores/aparencia.js';
import { Paginas } from '../professores/pecas.jsx';
import { PedidosDialogo } from './PedidosDoFeed.jsx';
import { PostagemGaveta } from './PostagemGaveta.jsx';
import { Capa } from './partes.jsx';

const ABAS = ['postagens', 'comentarios'];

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

const Conta = ({ icone: Icone, n, nome }) => <span title={`${n} ${nome}`} className="inline-flex items-center gap-1 tabular-nums"><Icone className="size-4" strokeWidth={1.9} aria-hidden="true" />{n}<span className="sr-only"> {nome}</span></span>;

function CartaoDaPostagem({ p, agora, modalities, comentarios, novos, onEditar, onFixar, onApagar, onVerComentarios }) {
  const agendada = estadoDaPostagem(p, agora) === 'agendada';
  const produto = produtoDe(p);
  const midia = p.midia?.tipo && p.midia.tipo !== 'nenhuma';
  const soModalidade = p.modalidades?.length ? alcanceTexto(p, modalities) : null;
  const apoio = [!agendada && quandoTexto(p.publicarEm, agora), p.criadoPorNome && `por ${p.criadoPorNome.split(' ')[0]}`, p.midia?.tipo === 'video' && seloDaMidia(p)].filter(Boolean).join(', ');
  return (
    <li data-assunto="neutro" className="relative flex min-w-0 flex-col overflow-hidden rounded-[22px] bg-tinta">
      <Capa postagem={p} />
      {(p.fixada || agendada) && (
        <span className="absolute top-2.5 left-2.5 inline-flex items-center gap-1 rounded-full bg-black/60 px-2.5 text-[13px] leading-6 font-medium text-[#ffffff]">
          {agendada ? <><CalendarClock className="size-3.5" aria-hidden="true" />{quandoTexto(p.publicarEm, agora)}<span className="sr-only">, agendada</span></> : <><Pin className="size-3.5" aria-hidden="true" />Fixada</>}
        </span>
      )}
      <div className="flex flex-1 flex-col gap-2 px-4 pt-3 pb-2">
        {/* O texto é o botão de abrir: o quadro inteiro responde ao clique. */}
        <button type="button" onClick={onEditar} className="text-left outline-none after:absolute after:inset-0 after:rounded-[22px] focus-visible:after:anel-foco focus-visible:after:ring-inset">
          {produto && <span className="flex items-baseline justify-between gap-3 text-[15px] leading-5 font-semibold"><span className="min-w-0 truncate">{produto.nome}</span><span className="shrink-0 font-normal text-muted-foreground tabular-nums">{precoTexto(produto.precoCentavos)}</span></span>}
          {midia && (p.texto || !produto) && <span className={cn('line-clamp-2 text-[15px] leading-5', !p.texto && 'text-muted-foreground', produto && 'text-[14px] text-muted-foreground')}>{p.texto || 'Sem texto'}</span>}
          {!midia && <span className="sr-only">Editar a postagem</span>}
        </button>
        {(apoio || soModalidade) && <p className="text-[13px] leading-[18px] text-muted-foreground">{apoio}{soModalidade && <span className="block">Só {soModalidade}</span>}</p>}
        <div className="mt-auto flex min-h-9 items-center gap-3 text-[14px] text-muted-foreground">
          {!agendada && (
            <>
              <Conta icone={Heart} n={p.curtidas ?? 0} nome={(p.curtidas ?? 0) === 1 ? 'curtida' : 'curtidas'} />
              {p.comentarios === false
                ? <span title="Comentários desligados" className="inline-flex items-center"><MessageCircle className="size-4 opacity-40" aria-hidden="true" /><span className="sr-only">Comentários desligados</span></span>
                : (
                  <button type="button" onClick={onVerComentarios} className={cn('relative z-10 inline-flex items-center gap-1.5 rounded-md after:absolute after:-inset-3 hover:text-foreground', FOCO)}>
                    <Conta icone={MessageCircle} n={comentarios} nome={comentarios === 1 ? 'comentário' : 'comentários'} />
                    {novos > 0 && <b className="font-semibold whitespace-nowrap text-marca-texto tabular-nums">{novos} {novos === 1 ? 'novo' : 'novos'}</b>}
                  </button>
                )}
              <Conta icone={Eye} n={p.vistas ?? 0} nome={(p.vistas ?? 0) === 1 ? 'aluno viu' : 'alunos viram'} />
            </>
          )}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button type="button" variant="ghost" size="icon-lg" className="relative z-10 -mr-2 ml-auto" aria-label="Mais ações da postagem"><MoreHorizontal /></Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-48">
              <DropdownMenuItem onSelect={onEditar}><Pencil />Editar</DropdownMenuItem>
              <DropdownMenuItem onSelect={onFixar}>{p.fixada ? <PinOff /> : <Pin />}{p.fixada ? 'Soltar do alto' : 'Fixar no alto'}</DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem variant="destructive" onSelect={onApagar}><Trash2 />Apagar</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
    </li>
  );
}

function Postagens({ postagens, agora, modalities, contagem, onEditar, onFixar, onApagar, onVerComentarios, onNova }) {
  const { visiveis, listaRef, pe } = usePaginas(postagens);
  if (!postagens.length) {
    return (
      <Vazio titulo="Nenhuma postagem ainda" acao={<Button type="button" size="lg" onClick={onNova}><Plus data-icon="inline-start" aria-hidden="true" />Nova postagem</Button>}>
        Poste um aviso, as fotos de um evento, o link de um vídeo ou um produto. Os alunos veem no Feed do app, curtem e comentam.
      </Vazio>
    );
  }
  return (
    <div>
      <ul ref={listaRef} className="grid scroll-mt-20 gap-3 [grid-template-columns:repeat(auto-fill,minmax(min(100%,250px),1fr))]">
        {visiveis.map((p) => (
          <CartaoDaPostagem
            key={p.id} p={p} agora={agora} modalities={modalities} comentarios={contagem.get(p.id)?.total ?? 0} novos={contagem.get(p.id)?.novos ?? 0}
            onEditar={() => onEditar(p)} onFixar={() => onFixar(p)} onApagar={() => onApagar(p)} onVerComentarios={onVerComentarios}
          />
        ))}
      </ul>
      <Paginas {...pe} />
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
    <div className="mt-3 flex flex-col gap-2">
      <label htmlFor={id} className="sr-only">Resposta da academia para {comentario.autor?.nome}</label>
      <textarea
        id={id} ref={campo} value={texto} maxLength={COMENTARIO_MAX} onChange={(e) => setTexto(e.target.value)} readOnly={gravando} rows={2}
        onKeyDown={(e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) enviar(); if (e.key === 'Escape') onFechar(); }}
        placeholder={`Responder ${comentario.autor?.nome || 'o aluno'} como a academia`} className={cn(AREA, 'resize-y')}
      />
      <div className="flex items-center justify-end gap-2">
        <span className="mr-auto text-[13px] text-muted-foreground tabular-nums">{texto.length} de {COMENTARIO_MAX}</span>
        <Button type="button" variant="secondary" size="lg" onClick={onFechar}>Cancelar</Button>
        <Button type="button" size="lg" aria-disabled={vazio || gravando || undefined} onClick={enviar}>{gravando ? 'Enviando…' : 'Responder'}</Button>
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

  const situacao = [
    denuncias > 0 && <span key="d" className="text-grave-texto">{denuncias} {denuncias === 1 ? 'denúncia' : 'denúncias'}</span>,
    c.oculto && <span key="o" className="text-muted-foreground">Oculto{c.ocultoPorNome ? ` por ${c.ocultoPorNome.split(' ')[0]}` : ''}</span>,
    c.respondido && <span key="r" className="text-tranquilo-texto">Respondido</span>,
  ].filter(Boolean);
  return (
    <li className="flex items-start gap-x-3 gap-y-2 border-b border-border py-3.5 last:border-b-0 max-sm:flex-wrap">
      <Avatar className="size-9" aria-hidden="true"><AvatarFallback className={cn('text-[13px]', !aluno && 'bg-primary text-primary-foreground')}>{aluno ? iniciais(nome) : 'A'}</AvatarFallback></Avatar>
      <div className="min-w-0 flex-1">
        <p className="flex flex-wrap items-center gap-x-2 text-[14px] leading-5">
          {aluno && c.autor?.leadId
            ? <LeadLink leadId={c.autor.leadId} className={cn(NOME, 'text-[15px]')}>{nome}</LeadLink>
            : <b className="text-[15px] font-semibold">{aluno ? nome : `Academia${nome && nome !== 'Academia' ? ` (${nome.split(' ')[0]})` : ''}`}</b>}
          <span className="text-muted-foreground">{haQuantoTempo(c.criadoEm, agora)}</span>
          {novo && <span className="size-2 rounded-full bg-marca" role="img" aria-label="Novo" />}
        </p>
        <p className={cn('mt-0.5 text-[15px] leading-[22px] whitespace-pre-line [overflow-wrap:anywhere]', c.oculto && 'text-muted-foreground')}>{c.texto}</p>
        <p className="mt-0.5 flex flex-wrap gap-x-3 text-[13px] leading-[18px] font-medium">
          <span className="font-normal text-muted-foreground">{c.respondeA?.nome ? `Respondeu ${c.respondeA.nome} em` : 'Em'} “{resumo(post?.texto || produtoDe(post)?.nome)}”</span>
          {situacao}
        </p>
        {respondendo && <Responder comentario={c} db={db} appUser={appUser} onFechar={onFecharResposta} />}
      </div>
      {!respondendo && (
        <div className="flex shrink-0 items-center gap-1 max-sm:basis-full max-sm:pl-12">
          {aluno && !c.oculto && <Button type="button" variant="secondary" onClick={onResponder}><Reply data-icon="inline-start" aria-hidden="true" />Responder</Button>}
          {aluno
            ? <Button type="button" variant="ghost" size={c.oculto ? 'default' : 'icon'} className="text-muted-foreground" aria-disabled={gravando || undefined} aria-label={c.oculto ? undefined : 'Ocultar'} title={c.oculto ? undefined : 'Ocultar'} onClick={ocultar}>{c.oculto ? <><Eye data-icon="inline-start" aria-hidden="true" />Mostrar</> : <EyeOff />}</Button>
            : <Button type="button" variant="ghost" size="icon" className="text-muted-foreground" aria-disabled={gravando || undefined} aria-label="Apagar" title="Apagar" onClick={apagar}><Trash2 /></Button>}
        </div>
      )}
    </li>
  );
}

function Comentarios({ comentarios, porId, agora, vistoAte, db, appUser }) {
  const [respondendo, setRespondendo] = useState(null);
  const { visiveis, listaRef, pe } = usePaginas(comentarios);
  if (!comentarios.length) return <Vazio titulo="Nenhum comentário ainda">Quando os alunos comentarem pelo app, os comentários aparecem aqui.</Vazio>;
  return (
    <div className="max-w-[820px]">
      <p className="text-[14px] text-muted-foreground">Aparecem na hora para os alunos.<Dica sobre="comentários">Oculte o que não cabe: o comentário some para os outros alunos, e quem escreveu não é avisado.</Dica></p>
      <ul ref={listaRef} className="scroll-mt-20">
        {visiveis.map((c) => (
          <LinhaDoComentario
            key={c.id} c={c} post={porId.get(c.postId)} agora={agora} novo={doAluno(c) && (instanteDe(c.criadoEm) ?? 0) > vistoAte} db={db} appUser={appUser}
            respondendo={respondendo === c.id} onResponder={() => setRespondendo(c.id)} onFecharResposta={() => setRespondendo(null)}
          />
        ))}
      </ul>
      <Paginas {...pe} />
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
    <Pergunta
      aberta grave titulo="Apagar a postagem?" frase="Ela some do Feed dos alunos, com as curtidas, os comentários e as fotos. Não dá para desfazer."
      botao="Apagar" fazendo="Apagando…" voltar="Cancelar" gravando={gravando} onConfirmar={apagar} onFechar={onClose}
    />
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
    <TelaDoCrm
      titulo="Feed"
      nota={<>O que a academia posta no app do aluno.<Dica sobre="Feed">O app do aluno ainda não foi liberado: as postagens ficam guardadas e aparecem no Feed quando a academia liberar o acesso dos alunos.</Dica></>}
      acao={pronto && !erro && (
        <>
          {pedidos.estado === 'pronto' && <Button type="button" variant="secondary" size="lg" onClick={() => setPedidosAberto(true)}><MessageCircle data-icon="inline-start" aria-hidden="true" />WhatsApp dos pedidos</Button>}
          <Button type="button" size="lg" onClick={() => abrir()}><Plus data-icon="inline-start" aria-hidden="true" />Nova postagem</Button>
        </>
      )}
    >
      {erro && <Aviso erro>Não deu para ler o Feed. Recarregue a página.</Aviso>}
      {!erro && !pronto && <Aviso>Carregando o Feed…</Aviso>}
      {!erro && pronto && (
        <AbasDoCrm
          rotulo="Feed" valor={abaAtual} onValor={trocarAba}
          itens={[{ id: 'postagens', nome: 'Postagens', n: postagens.length }, { id: 'comentarios', nome: 'Comentários', n: novos, novo: novos === 1 ? 'novo' : 'novos' }]}
        >
          <TabsContent value="postagens" tabIndex={-1} className={PAINEL}>
            <Postagens
              postagens={ordenadas} agora={agora} modalities={modalities} contagem={contagem} onEditar={abrir} onFixar={fixar} onApagar={setParaApagar}
              onVerComentarios={() => trocarAba('comentarios')} onNova={() => abrir()}
            />
          </TabsContent>
          <TabsContent value="comentarios" tabIndex={-1} className={PAINEL}>
            <Comentarios comentarios={daLista} porId={porId} agora={agora} vistoAte={vistoAte} db={db} appUser={appUser} />
          </TabsContent>
        </AbasDoCrm>
      )}

      {gaveta && (
        <PostagemGaveta
          key={gaveta.n} onClose={() => setGaveta(null)} db={db} appUser={appUser} postagem={gaveta.postagem} modalities={modalities}
          alunos={alunos} academia={tenantName} agora={agora} pedidos={pedidos}
        />
      )}
      {pedidosAberto && <PedidosDialogo whatsapp={pedidos.whatsapp} onClose={() => setPedidosAberto(false)} db={db} appUser={appUser} />}
      {paraApagar && <ApagarDialogo postagem={paraApagar} onClose={() => setParaApagar(null)} db={db} />}
    </TelaDoCrm>
  );
}

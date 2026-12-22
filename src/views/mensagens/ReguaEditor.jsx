// O editor de uma régua de leads, numa gaveta: o nome, quem entra, as etapas
// (uma aberta de cada vez) e quando para, com a prévia "Como chega" da etapa
// aberta ao lado. Grava pelo reguasWrites.js; salvar não liga nem desliga a régua (quem
// liga é o Switch da lista). As etapas são postas na ordem do tempo ao salvar e ao
// trocar a etapa aberta, nunca enquanto a pessoa digita.
import { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, CheckCheck, ChevronDown, CircleCheck, Info, Lock, Plus, Target, Ticket, Trash2, X } from 'lucide-react';
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '../../components/ui/sheet.jsx';
import { Checkbox } from '../../components/ui/checkbox.jsx';
import { cn } from '../../lib/utils.js';
import { useToast } from '../../contexts/ToastContext.jsx';
import { isClientFunnel } from '../../lib/crm/scope.js';
import {
  DIAS_MAX, ETAPAS_MAX, HORAS_MAX, NOME_MAX, TAREFA_MAX, TEXTO_MAX, TITULO_MAX, VALIDADE_MAX, VARIAVEIS_DA_ETAPA, VARIAVEIS_DA_REGUA,
  entraTexto, etapaNova, ordenarEtapas, passeDaModalidade, preencherRegua, problemaDaRegua, quandoDaEtapa, rascunhoDaRegua,
  reguaDe, resumoDaRegua, tamanhoDoPasse, trocarTipo, trocarUnidade, valoresDeExemplo,
} from '../../lib/mensagens/reguas.js';
import { salvarRegua } from '../../lib/mensagens/reguasWrites.js';
import { BOTAO_CHEIO, BOTAO_CONTORNO, CAMPO } from './partes.jsx';
import { IconeDaEtapa, PilulaDaEtapa } from './reguaPartes.jsx';

const ERRO = 'text-[12.5px] text-red-700 dark:text-red-400';

const TIPOS = Object.freeze([
  ['zap', 'Mensagem automática', 'Sai sozinha pelo WhatsApp.'],
  ['tarefa', 'Ligação do consultor', 'Vira uma tarefa na Meta diária dele.'],
  ['passe', 'Oferta de passe livre', 'Mensagem com um passe de verdade, com limite por semana.'],
]);

const PARADAS_FIXAS = Object.freeze(['O lead respondeu no WhatsApp', 'Marcou aula ou visita', 'Matriculou', 'Foi para Perda', 'Respondeu SAIR']);

function Bloco({ n, titulo, dica, children, ultimo = false }) {
  return (
    <section className="flex gap-3" aria-labelledby={`regua-bloco-${n}`}>
      <div className="flex flex-col items-center">
        <span className="grid size-7 shrink-0 place-items-center rounded-full bg-brand-600 text-[12px] font-bold text-white" aria-hidden="true">{n}</span>
        {!ultimo && <div className="my-1 w-px flex-1 bg-slate-200 dark:bg-white/[0.08]" />}
      </div>
      <div className="min-w-0 flex-1 pb-7">
        <h3 id={`regua-bloco-${n}`} className="text-[15px] font-semibold text-foreground">{titulo}</h3>
        {dica && <p className="mt-0.5 text-[12.5px] leading-snug text-muted-foreground">{dica}</p>}
        <div className="mt-3">{children}</div>
      </div>
    </section>
  );
}

function Escolha({ on, onClick, children }) {
  return (
    <button type="button" aria-pressed={on} onClick={onClick}
      className={cn('inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-[13px] font-semibold outline-none focus-visible:anel-foco', on
        ? 'border-brand-300 bg-brand-50 text-brand-800 dark:border-brand-500/40 dark:bg-brand-500/10 dark:text-brand-200'
        : 'border-border bg-card text-muted-foreground hover:text-foreground')}>
      {on && <CircleCheck className="size-3.5" aria-hidden="true" />}{children}
    </button>
  );
}

function Segmento({ rotulo, opcoes, valor, onMuda }) {
  return (
    <div role="radiogroup" aria-label={rotulo} className="inline-flex w-fit flex-wrap rounded-xl bg-muted p-1">
      {opcoes.map(([id, nome]) => (
        <button key={id} type="button" role="radio" aria-checked={valor === id} onClick={() => onMuda(id)}
          className={cn('h-8 whitespace-nowrap rounded-lg px-3 text-[13px] font-semibold outline-none focus-visible:anel-foco', valor === id ? 'bg-card text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground')}>
          {nome}
        </button>
      ))}
    </div>
  );
}

const linhaDoTexto = (e) => String(e.texto || '').split('\n')[0];

function EtapaFechada({ e, i, base, comErro, onAbrir }) {
  return (
    <li>
      <button type="button" onClick={onAbrir} aria-expanded={false}
        className={cn('flex w-full items-start gap-3 rounded-xl border bg-card px-3 py-2.5 text-left outline-none hover:border-brand-200 focus-visible:anel-foco dark:hover:border-brand-500/40', comErro ? 'border-red-300 dark:border-red-500/50' : 'border-border')}>
        <IconeDaEtapa tipo={e.tipo} pequeno />
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-x-2 text-[13.5px] font-semibold text-foreground">
            <span className="num text-muted-foreground">{i + 1}.</span>{e.titulo || 'Sem nome'}
            <span className="text-[12.5px] font-normal text-muted-foreground">· {quandoDaEtapa(e, base)}</span>
          </span>
          <span className="mt-0.5 block truncate text-[12.5px] text-muted-foreground">{linhaDoTexto(e) || 'Sem texto'}</span>
        </span>
        <PilulaDaEtapa tipo={e.tipo} />
      </button>
    </li>
  );
}

function Variaveis({ tipo, onPor }) {
  const ids = VARIAVEIS_DA_ETAPA[tipo] || [];
  return (
    <div className="mt-1 flex flex-wrap gap-1.5">
      {ids.map((id) => {
        const x = VARIAVEIS_DA_REGUA[id];
        const destaque = x.grupo === 'grade' || x.grupo === 'preco' ? 'border-brand-300 text-brand-700 hover:bg-brand-50 dark:border-brand-500/40 dark:text-brand-300 dark:hover:bg-brand-500/10'
          : x.grupo === 'passe' ? 'border-orange-300 text-orange-800 hover:bg-orange-50 dark:border-orange-500/40 dark:text-orange-200 dark:hover:bg-orange-500/10'
            : 'border-slate-300 text-slate-700 hover:bg-slate-50 dark:border-white/20 dark:text-slate-300 dark:hover:bg-white/[0.05]';
        return (
          <button key={id} type="button" title={x.rotulo} onClick={() => onPor(id)}
            className={cn('rounded-md border border-dashed px-1.5 py-0.5 text-[12px] font-semibold outline-none focus-visible:anel-foco', destaque)}>
            [{id}]
          </button>
        );
      })}
    </div>
  );
}

function EtapaAberta({ e, i, base, temOutroPasse, podeTirar, erro, config, modalidades, freepassTypes, onMuda, onTirar }) {
  const textoRef = useRef(null);
  const tituloRef = useRef(null);
  useEffect(() => { tituloRef.current?.focus({ preventScroll: true }); }, []);
  const q = e.quando;
  const porHoras = base === 'aula' && e.tipo !== 'tarefa';
  const porVariavel = (id) => {
    const el = textoRef.current;
    const atual = e.texto || '';
    const ini = el ? el.selectionStart : atual.length;
    const fim = el ? el.selectionEnd : atual.length;
    onMuda({ ...e, texto: `${atual.slice(0, ini)}[${id}]${atual.slice(fim)}` });
    requestAnimationFrame(() => {
      if (!el) return;
      el.focus();
      const pos = ini + id.length + 2;
      el.setSelectionRange(pos, pos);
    });
  };
  const max = e.tipo === 'tarefa' ? TAREFA_MAX : TEXTO_MAX;
  const numero = (valor) => (valor === '' ? null : Number(valor));

  return (
    <li className="rounded-xl border border-brand-300 bg-brand-50/30 p-4 ring-1 ring-brand-100 dark:border-brand-500/40 dark:bg-brand-500/[0.05] dark:ring-brand-500/10">
      <div className="flex items-center gap-2">
        <span className="num text-[13.5px] font-semibold text-muted-foreground">{i + 1}.</span>
        <input ref={tituloRef} value={e.titulo} maxLength={TITULO_MAX} onChange={(ev) => onMuda({ ...e, titulo: ev.target.value })}
          aria-label="Nome da etapa" className={cn(CAMPO, 'h-9 flex-1 font-semibold')} />
        {podeTirar && (
          <button type="button" onClick={onTirar} aria-label="Tirar esta etapa" title="Tirar esta etapa"
            className="grid size-9 place-items-center rounded-lg text-muted-foreground outline-none hover:bg-red-50 hover:text-red-700 focus-visible:anel-foco dark:hover:bg-red-500/10 dark:hover:text-red-400">
            <Trash2 className="size-4" />
          </button>
        )}
      </div>

      <div role="radiogroup" aria-label="Tipo da etapa" className="mt-4 grid gap-2 sm:grid-cols-3">
        {TIPOS.map(([id, nome, dica]) => {
          const on = e.tipo === id;
          const travado = id === 'passe' && temOutroPasse && !on;
          return (
            <button key={id} type="button" role="radio" aria-checked={on} aria-disabled={travado || undefined}
              onClick={() => (travado || on ? null : onMuda(trocarTipo(e, id)))}
              title={travado ? 'A régua já tem uma oferta de passe livre.' : undefined}
              className={cn('flex items-start gap-2.5 rounded-xl border bg-card px-3 py-2.5 text-left outline-none focus-visible:anel-foco aria-disabled:cursor-not-allowed aria-disabled:opacity-55', on ? 'border-brand-300 dark:border-brand-500/40' : 'border-border hover:border-brand-200 dark:hover:border-brand-500/40')}>
              <span className={cn('mt-0.5 size-4 shrink-0 rounded-full', on ? 'border-[5px] border-brand-600' : 'border border-slate-300 dark:border-white/20')} aria-hidden="true" />
              <span><span className="block text-[13.5px] font-semibold">{nome}</span><span className="block text-[12.5px] text-muted-foreground">{travado ? 'A régua já tem uma.' : dica}</span></span>
            </button>
          );
        })}
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-2 text-[14px]">
        {porHoras && (
          <Segmento rotulo="Quando" valor={q.unidade} onMuda={(u) => onMuda(trocarUnidade(e, u))}
            opcoes={[['horas', 'Horas depois da aula'], ['dias', 'Dias depois']]} />
        )}
        <input type="number" min={1} max={q.unidade === 'horas' ? HORAS_MAX : DIAS_MAX} value={q.n ?? ''} aria-label={q.unidade === 'horas' ? 'Horas' : 'Dias'}
          onChange={(ev) => onMuda({ ...e, quando: { ...q, n: numero(ev.target.value) } })} className={cn(CAMPO, 'num w-16 text-center')} />
        <span>
          {q.unidade === 'horas'
            ? `${q.n === 1 ? 'hora' : 'horas'} depois do horário da aula`
            : `${q.n === 1 ? 'dia' : 'dias'} ${base === 'sem_resposta' ? 'sem resposta' : 'depois'}${e.tipo === 'tarefa' ? '' : ', às'}`}
        </span>
        {q.unidade === 'dias' && e.tipo !== 'tarefa' && (
          <input type="time" step={300} value={q.hora || ''} aria-label="Horário" onChange={(ev) => onMuda({ ...e, quando: { ...q, hora: ev.target.value || null } })} className={cn(CAMPO, 'num')} />
        )}
      </div>
      <p className="mt-1.5 text-[12.5px] text-muted-foreground">
        {q.unidade === 'horas' && 'Aula às 18:00 sai às 20:00. Se cair depois do horário de envio, essa mensagem não sai, porque ela fala do dia da aula.'}
        {q.unidade === 'dias' && e.tipo === 'tarefa' && 'A ligação entra na Meta diária do consultor do lead nesse dia, como "Contato hoje". Se o lead já tem contato para hoje, atrasado ou visita e aula marcadas, fica o que já estava.'}
        {q.unidade === 'dias' && e.tipo !== 'tarefa' && (base === 'sem_resposta'
          ? 'Os dias contam da última mensagem da equipe que ficou sem resposta.'
          : 'Os dias contam do dia da aula.')}
      </p>

      {e.tipo === 'passe' && (
        <div className="mt-4 rounded-xl border border-orange-200 bg-orange-50/60 p-3.5 dark:border-orange-500/25 dark:bg-orange-500/[0.06]">
          <p className="flex items-center gap-1.5 text-[13.5px] font-semibold text-orange-800 dark:text-orange-200"><Ticket className="size-4" aria-hidden="true" />O passe</p>
          <div className="mt-3 grid gap-4 sm:grid-cols-2">
            <div>
              <p className="mb-1 text-[12.5px] font-semibold">A oferta vale por</p>
              <label className="flex items-center gap-2 text-[14px]">
                <input type="number" min={1} max={VALIDADE_MAX} value={e.validadeDias ?? ''} aria-label="Dias que a oferta vale"
                  onChange={(ev) => onMuda({ ...e, validadeDias: numero(ev.target.value) })} className={cn(CAMPO, 'num w-16 text-center')} />
                {e.validadeDias === 1 ? 'dia' : 'dias'}
              </label>
              <p className="mt-1 text-[12px] text-muted-foreground">Na mensagem, [validade_oferta] é o dia da semana em que ela vence.</p>
            </div>
            <div>
              <p className="mb-1 text-[12.5px] font-semibold">Limite pelas réguas</p>
              <p className="text-[14px]"><b className="num font-semibold">{config.passesSemana}</b> passes por semana</p>
              <p className="mt-1 text-[12px] text-muted-foreground">Somando as três réguas, contados pelos QUERO da semana. Muda em "Preços e passes", na aba Leads.</p>
            </div>
          </div>
          <p className="mb-1 mt-4 text-[12.5px] font-semibold">Passe oferecido</p>
          {modalidades.length ? (
            <ul className="flex flex-col gap-1 text-[12.5px]">
              {modalidades.map((m) => {
                const p = passeDaModalidade(freepassTypes, m.id, config.passes);
                return (
                  <li key={m.id} className="flex flex-wrap gap-x-1.5">
                    <span className="font-semibold">{m.name}:</span>
                    {p ? <span className="text-muted-foreground">{p.name} ({tamanhoDoPasse(p)})</span>
                      : <span className="text-amber-800 dark:text-amber-200">sem freepass, a oferta pula o lead</span>}
                  </li>
                );
              })}
            </ul>
          ) : <p className="text-[12.5px] text-muted-foreground">Nenhuma modalidade cadastrada.</p>}
          <p className="mt-1 text-[12px] text-muted-foreground">Escolha o freepass de cada modalidade em "Preços e passes", na aba Leads. Sem escolha, vale o freepass padrão da modalidade (Configurações → Contratos).</p>
          <p className="mt-3 flex items-start gap-1.5 text-[12.5px] text-muted-foreground">
            <Info className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
            <span>Quem responde QUERO até o dia em que a oferta vence ganha a tarefa de liberar o passe na Meta do consultor do lead, que lança o freepass pela ficha e marca o primeiro treino. Só recebe quem nunca teve freepass na modalidade e não está com um correndo.</span>
          </p>
        </div>
      )}

      <p className="mb-1.5 mt-4 text-[13px] font-semibold">{e.tipo === 'tarefa' ? 'O que o consultor vê na tarefa' : 'Texto do WhatsApp'}</p>
      {e.tipo === 'tarefa' ? (
        <input value={e.texto} maxLength={max} onChange={(ev) => onMuda({ ...e, texto: ev.target.value })} aria-label="Texto da tarefa" className={cn(CAMPO, 'w-full')} />
      ) : (
        <>
          <textarea ref={textoRef} value={e.texto} maxLength={max} rows={e.tipo === 'passe' ? 6 : 7} onChange={(ev) => onMuda({ ...e, texto: ev.target.value })}
            aria-label="Texto do WhatsApp"
            className="w-full rounded-xl border border-border bg-card p-3.5 text-[14px] leading-relaxed text-foreground outline-none focus-visible:anel-foco dark:bg-white/[0.02]" />
          <p className="num mt-1 text-right text-[11.5px] text-muted-foreground">{(e.texto || '').length} de {max}</p>
          <Variaveis tipo={e.tipo} onPor={porVariavel} />
          <p className="mt-2.5 flex items-start gap-1.5 text-[12.5px] text-muted-foreground">
            <Info className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
            <span>[horario_1] e [horario_2] são os dois próximos horários livres de aula experimental da modalidade do lead, na Grade de horários, em dias diferentes. Sem dois horários livres, a mensagem não sai e aparece como pulada na aba Enviadas.</span>
          </p>
        </>
      )}
      {erro && <p className={cn(ERRO, 'mt-3')}>{erro}</p>}
    </li>
  );
}

function Conversa({ texto, academia }) {
  return (
    <div className="rounded-[26px] border border-border bg-[#EFE7DD] p-3 dark:bg-[#0B141A]">
      <div className="mb-2 flex items-center gap-2 rounded-xl bg-white/70 px-2.5 py-1.5 text-[12px] font-semibold text-slate-800 dark:bg-white/[0.06] dark:text-slate-100">
        <span className="grid size-6 place-items-center rounded-full bg-brand-600 text-[10px] font-bold text-white" aria-hidden="true">{(academia || 'A').slice(0, 1)}</span>{academia || 'Academia'}
      </div>
      <div className="ml-auto max-w-[94%] whitespace-pre-line break-words rounded-xl rounded-tr-sm bg-[#D9FDD3] px-3 py-2 text-[13px] leading-snug text-[#111B21] shadow-sm dark:bg-[#005C4B] dark:text-[#E9EDEF]">
        {texto || <span className="italic opacity-60">Sem texto</span>}
        <span className="mt-1 flex items-center justify-end gap-1 text-[10.5px] text-[#667781] dark:text-[#8696A0]">10:00 <CheckCheck className="size-3.5 text-[#53BDEB]" aria-hidden="true" /></span>
      </div>
    </div>
  );
}

function TarefaNaMeta({ texto }) {
  return (
    <div className="rounded-2xl border border-border bg-card p-4">
      <p className="flex items-center gap-1.5 text-[12px] font-semibold text-violet-700 dark:text-violet-300"><Target className="size-3.5" aria-hidden="true" />Meta diária · Contato hoje</p>
      <p className="mt-2 text-[15px] font-semibold">Ligar para Bruna</p>
      <p className="mt-0.5 text-[13px] text-muted-foreground">{texto || <span className="italic">Sem texto</span>}</p>
      <div className="mt-3 flex gap-2">
        <span className="inline-flex h-8 items-center rounded-full bg-brand-600 px-3 text-[12.5px] font-semibold text-white">Ligar</span>
        <span className="inline-flex h-8 items-center rounded-full border border-border px-3 text-[12.5px] font-semibold">Concluir</span>
      </div>
    </div>
  );
}

const funisDeLeads = (funnels) => (funnels || []).filter((f) => f?.id && !isClientFunnel(f));

export function ReguaEditor({ open, onClose, db, appUser, regua, ajustes, config, funnels = [], modalidades = [], freepassTypes = [], academia = '', hoje }) {
  const toast = useToast();
  const [r, setR] = useState(() => rascunhoDaRegua(regua));
  const [aberta, setAberta] = useState(() => r.etapas[0]?.id ?? null);
  const [tentou, setTentou] = useState(false);
  const [gravando, setGravando] = useState(false);
  const def = reguaDe(r.id);
  const base = def?.base;
  const funis = useMemo(() => funisDeLeads(funnels), [funnels]);
  const problema = problemaDaRegua(r, ajustes);
  const erroDe = (campo, etapaId = null) => (tentou && problema?.campo === campo && (!etapaId || problema.etapaId === etapaId) ? problema.texto : null);

  const etapaAberta = r.etapas.find((e) => e.id === aberta) || null;
  const etapaDaPrevia = etapaAberta || r.etapas.find((e) => e.tipo !== 'tarefa') || null;
  const valores = useMemo(() => valoresDeExemplo({ config, modalidades, freepassTypes, academia, hoje, validadeDias: etapaDaPrevia?.validadeDias ?? 3 }),
    [config, modalidades, freepassTypes, academia, hoje, etapaDaPrevia?.validadeDias]);
  const textoDaPrevia = etapaDaPrevia ? preencherRegua(etapaDaPrevia.texto, valores) : '';
  const faltaPreco = etapaDaPrevia?.tipo !== 'tarefa' && /\[preco_a_partir\]/.test(etapaDaPrevia?.texto || '') && !valores.preco_a_partir;
  const faltaPasse = etapaDaPrevia?.tipo === 'passe' && !valores.tamanho_passe;

  const muda = (patch) => setR((x) => ({ ...x, ...patch }));
  const mudaEntrada = (patch) => setR((x) => ({ ...x, entrada: { ...x.entrada, ...patch } }));
  const mudaEtapa = (nova) => setR((x) => ({ ...x, etapas: x.etapas.map((e) => (e.id === nova.id ? nova : e)) }));
  const abrir = (id) => { setR((x) => ({ ...x, etapas: ordenarEtapas(x.etapas) })); setAberta(id); };
  const tirar = (id) => {
    setR((x) => ({ ...x, etapas: x.etapas.filter((e) => e.id !== id) }));
    setAberta(null);
  };
  const adicionar = () => {
    if (r.etapas.length >= ETAPAS_MAX) return;
    const nova = etapaNova(r.etapas);
    setR((x) => ({ ...x, etapas: [...ordenarEtapas(x.etapas), nova] }));
    setAberta(nova.id);
  };
  const alternaFunil = (id) => mudaEntrada({ funis: r.entrada.funis.includes(id) ? r.entrada.funis.filter((f) => f !== id) : [...r.entrada.funis, id] });

  const salvar = async () => {
    setTentou(true);
    if (gravando) return;
    if (problema) {
      if (problema.etapaId) setAberta(problema.etapaId);
      return;
    }
    setGravando(true);
    try {
      await salvarRegua({ db, appUser, rascunho: r, ajustes });
      toast.success(regua.ligada === true ? 'Régua salva. Vale para os próximos envios.' : 'Régua salva. Ela continua desligada.');
      onClose();
    } catch (e) {
      console.error('mensagens: salvar régua', e);
      toast.error(e?.code === 'sumiu' || e?.code === 'invalido' ? e.message : 'Não deu para salvar. Tente de novo.');
      setGravando(false);
    }
  };

  const etapas = r.etapas;
  const temPasse = (id) => etapas.some((e) => e.tipo === 'passe' && e.id !== id);
  // Os funis que a régua guarda e não existem mais (apagados) continuam
  // marcados até a pessoa tirar.
  const funisSumidos = r.entrada.funis.filter((id) => !funis.some((f) => f.id === id));

  return (
    <Sheet open={open} onOpenChange={(v) => { if (!v && !gravando) onClose(); }}>
      <SheetContent
        side="right"
        showCloseButton={false}
        onOpenAutoFocus={(e) => e.preventDefault()}
        overlayClassName="z-[130] bg-ink-950/35"
        className="z-[130] w-full gap-0 border-border bg-white p-0 shadow-[0_0_60px_-20px_rgba(8,13,34,.55)] dark:bg-ink-900 sm:max-w-[1040px]"
      >
        <div className="flex min-h-0 flex-1 flex-col">
          <div className="flex items-start justify-between gap-3 px-7 pt-6">
            <div className="min-w-0">
              <SheetTitle className="font-display text-[24px] font-bold leading-tight tracking-tight">{regua.nome || def?.nome}</SheetTitle>
              <SheetDescription className="mt-1 text-[13.5px] text-muted-foreground">Régua de leads · {regua.ligada === true ? 'Ligada' : 'Desligada'} · {resumoDaRegua(r)}</SheetDescription>
            </div>
            <button type="button" onClick={onClose} aria-label="Fechar" className="-mr-2 grid size-9 place-items-center rounded-lg text-muted-foreground outline-none hover:bg-muted focus-visible:anel-foco"><X size={18} /></button>
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto px-7 pb-4 pt-6" inert={gravando || undefined}>
            <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_320px]">
              <div>
                <label className="mb-6 flex flex-col gap-1.5">
                  <span className="text-[13px] font-semibold text-foreground">Nome</span>
                  <input value={r.nome} maxLength={NOME_MAX} onChange={(e) => muda({ nome: e.target.value })} className={cn(CAMPO, 'w-full')} aria-invalid={Boolean(erroDe('nome')) || undefined} />
                  {erroDe('nome') && <span className={ERRO}>{erroDe('nome')}</span>}
                </label>

                <Bloco n={1} titulo="Quem entra" dica={entraTexto(r)}>
                  <div className="flex flex-col gap-3">
                    {base === 'aula' && (
                      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Agendamentos que entram">
                        <Escolha on={r.entrada.aula} onClick={() => mudaEntrada({ aula: !r.entrada.aula })}>Aula experimental</Escolha>
                        <Escolha on={r.entrada.visita} onClick={() => mudaEntrada({ visita: !r.entrada.visita })}>Visita</Escolha>
                      </div>
                    )}
                    <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Funis">
                      <span className="mr-1 text-[13px] text-muted-foreground">Funis:</span>
                      <Escolha on={!r.entrada.funis.length} onClick={() => mudaEntrada({ funis: [] })}>Todos os funis de leads</Escolha>
                      {funis.map((f) => <Escolha key={f.id} on={r.entrada.funis.includes(f.id)} onClick={() => alternaFunil(f.id)}>{f.name || 'Funil sem nome'}</Escolha>)}
                      {funisSumidos.map((id) => <Escolha key={id} on onClick={() => alternaFunil(id)}>Funil excluído</Escolha>)}
                    </div>
                  </div>
                  {erroDe('entrada') && <p className={cn(ERRO, 'mt-2')}>{erroDe('entrada')}</p>}
                  <p className="mt-3 text-[12.5px] text-muted-foreground">Menor de idade recebe pelo responsável. Cliente e cliente de teste nunca entram. Se o lead já está em outra régua, esta toma o lugar.</p>
                </Bloco>

                <Bloco n={2} titulo="Etapas" dica={`${base === 'sem_resposta' ? 'Os dias contam da última mensagem sem resposta.' : 'Contando a partir da aula.'} No máximo uma mensagem automática por dia. Ficam na ordem do tempo.`}>
                  <ol className="flex flex-col gap-2">
                    {etapas.map((e, i) => (e.id === aberta ? (
                      <EtapaAberta key={e.id} e={e} i={i} base={base} temOutroPasse={temPasse(e.id)} podeTirar={etapas.length > 1}
                        erro={erroDe('etapa', e.id)} config={config} modalidades={modalidades} freepassTypes={freepassTypes}
                        onMuda={mudaEtapa} onTirar={() => tirar(e.id)} />
                    ) : (
                      <EtapaFechada key={e.id} e={e} i={i} base={base} comErro={Boolean(erroDe('etapa', e.id))} onAbrir={() => abrir(e.id)} />
                    )))}
                  </ol>
                  {etapaAberta && (
                    <button type="button" onClick={() => abrir(null)} className="mt-2 inline-flex h-9 items-center gap-1.5 rounded-lg px-2 text-[13px] font-semibold text-muted-foreground outline-none hover:bg-muted focus-visible:anel-foco">
                      <ChevronDown className="size-4 rotate-180" aria-hidden="true" />Fechar a etapa
                    </button>
                  )}
                  {etapas.length < ETAPAS_MAX && (
                    <button type="button" onClick={adicionar} className="mt-2 inline-flex h-9 items-center gap-1.5 rounded-lg px-2 text-[13px] font-semibold text-brand-700 outline-none hover:bg-brand-50 focus-visible:anel-foco dark:text-brand-300 dark:hover:bg-brand-500/10">
                      <Plus className="size-4" aria-hidden="true" />Adicionar etapa
                    </button>
                  )}
                  {erroDe('etapas') && <p className={cn(ERRO, 'mt-2')}>{erroDe('etapas')}</p>}
                  {tentou && problema?.campo === 'etapa' && problema.etapaId !== aberta && <p className={cn(ERRO, 'mt-2')}>{problema.texto}</p>}
                </Bloco>

                <Bloco n={3} titulo="Para quando parar" dica="O que trava está sempre ligado. A régua nunca manda mensagem para quem já resolveu." ultimo>
                  <ul className="grid gap-1.5 sm:grid-cols-2">
                    {PARADAS_FIXAS.map((t) => (
                      <li key={t} className="flex items-center gap-2 text-[13.5px]">
                        <Checkbox checked disabled aria-label={`${t}: sempre para`} /><span>{t}</span><Lock className="size-3 text-muted-foreground" aria-hidden="true" />
                      </li>
                    ))}
                  </ul>
                  <label className="mt-3 flex items-start gap-2 rounded-xl border border-border bg-card px-3 py-2.5 text-[13.5px]">
                    <Checkbox checked={r.paradas.pausaEquipe} onCheckedChange={(v) => muda({ paradas: { ...r.paradas, pausaEquipe: v === true } })} className="mt-0.5" />
                    <span>
                      <span className="block font-semibold">Alguém da equipe falou com o lead</span>
                      <span className="block text-[12.5px] text-muted-foreground">{base === 'sem_resposta'
                        ? 'Mensagem da equipe no WhatsApp ou ligação registrada recomeça a contagem dos dias sem resposta.'
                        : 'Mensagem da equipe no WhatsApp ou ligação registrada pausa a régua por 2 dias, para não atropelar a conversa.'}</span>
                    </span>
                  </label>
                  <p className="mb-2 mt-4 text-[13px] font-semibold">No fim da régua, sem resposta</p>
                  <Segmento rotulo="No fim da régua, sem resposta" valor={r.paradas.fimSemResposta} onMuda={(v) => muda({ paradas: { ...r.paradas, fimSemResposta: v } })}
                    opcoes={[['deixar', 'Deixar como está'], ['perda', 'Mandar para Perda, motivo "Sem resposta"']]} />
                  {erroDe('paradas') && <p className={cn(ERRO, 'mt-2')}>{erroDe('paradas')}</p>}
                </Bloco>
              </div>

              <aside className="self-start lg:sticky lg:top-0">
                <p className="mb-2 text-[12px] font-semibold uppercase tracking-wider text-muted-foreground">Como chega</p>
                {!etapaDaPrevia && <p className="rounded-2xl border border-dashed border-border p-4 text-[13px] text-muted-foreground">Abra uma etapa para ver como chega.</p>}
                {etapaDaPrevia && etapaDaPrevia.tipo === 'tarefa' && <TarefaNaMeta texto={etapaDaPrevia.texto} />}
                {etapaDaPrevia && etapaDaPrevia.tipo !== 'tarefa' && <Conversa texto={textoDaPrevia} academia={academia} />}
                {etapaDaPrevia && (
                  <p className="mt-2 text-[12px] text-muted-foreground">
                    {etapaDaPrevia.tipo === 'tarefa'
                      ? 'Na Meta diária do consultor do lead, no dia da etapa.'
                      : <>Etapa {etapas.indexOf(etapaDaPrevia) + 1}, com dados de exemplo. Sai na conversa em que o lead já falou com a academia, e a resposta cai com o consultor dele.</>}
                  </p>
                )}
                {faltaPreco && (
                  <p className="mt-3 flex items-start gap-1.5 rounded-xl bg-amber-50 p-3 text-[12.5px] text-amber-950 dark:bg-amber-500/10 dark:text-amber-100">
                    <AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
                    <span>Nenhuma modalidade tem preço. Escreva em "Preços e passes", na aba Leads; sem preço, essa mensagem não sai.</span>
                  </p>
                )}
                {faltaPasse && (
                  <p className="mt-3 flex items-start gap-1.5 rounded-xl bg-amber-50 p-3 text-[12.5px] text-amber-950 dark:bg-amber-500/10 dark:text-amber-100">
                    <AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
                    <span>A modalidade do exemplo não tem freepass. Escolha um em "Preços e passes", na aba Leads, ou marque o padrão em Configurações → Contratos; sem ele, a oferta pula o lead.</span>
                  </p>
                )}
                <div className="mt-4 rounded-xl bg-amber-50 p-3 text-[12.5px] text-amber-950 dark:bg-amber-500/10 dark:text-amber-100">
                  <p className="flex items-center gap-1.5 font-semibold"><AlertTriangle className="size-3.5" aria-hidden="true" />Cuidado com o WhatsApp</p>
                  <p className="mt-1">Poucas mensagens e com motivo. Mensagem demais sem resposta é o que mais faz o WhatsApp bloquear o número.</p>
                </div>
              </aside>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border px-7 py-4">
            <p role="status" className={cn('min-w-0 text-[12.5px]', tentou && problema ? 'text-red-700 dark:text-red-400' : 'text-muted-foreground')}>
              {tentou && problema ? problema.texto : (regua.ligada === true ? 'Está ligada: o que mudar vale a partir da próxima rodada.' : 'Fica desligada. Para mandar, ligue a régua na lista.')}
            </p>
            <div className="flex gap-2.5">
              <button type="button" onClick={onClose} className={BOTAO_CONTORNO}>Cancelar</button>
              <button type="button" onClick={salvar} aria-disabled={gravando || undefined} className={BOTAO_CHEIO}>{gravando ? 'Salvando…' : 'Salvar'}</button>
            </div>
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
}

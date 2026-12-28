// A tela Mensagens (Administração → Mensagens, só com o Stronix 2.0 e a
// permissão mensagens.montar): as automações que mandam mensagem sozinha aos
// alunos, por app, WhatsApp e e-mail, com os canais independentes (decisão do
// Johnny, 16/12/2026). Tudo nasce desligado; ligar pede confirmação, e o envio
// (e-mail e WhatsApp) roda de hora em hora no servidor (api/_mensagens.js).
// Abas no endereço: automacoes (padrão, "Alunos"), leads (as réguas de
// follow-up dos leads, ReguasLeads.jsx), enviadas e ajustes.
import { useMemo, useRef, useState } from 'react';
import { Check, Info, Plus, Sparkles, X } from 'lucide-react';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../../components/ui/tabs.jsx';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '../../components/ui/dialog.jsx';
import { Switch } from '../../components/ui/switch.jsx';
import { FilterBar } from '../dashboard/DashFilterBar.jsx';
import { useMinuteClock } from '../../hooks/useMinuteClock.js';
import { useMensagens } from '../../hooks/useMensagens.js';
import { useGeneralConfig } from '../../contexts/GeneralConfigContext.jsx';
import { useToast } from '../../contexts/ToastContext.jsx';
import { cn } from '../../lib/utils.js';
import { hojeEmBrasilia } from '../../lib/faltosos/dias.js';
import { GRUPOS, gatilhoDe } from '../../lib/mensagens/catalogo.js';
import { MODELOS, MODELOS_RECOMENDADOS } from '../../lib/mensagens/modelos.js';
import { automacoesPorGrupo, quandoTexto } from '../../lib/mensagens/automacoes.js';
import { DIAS_DA_SEMANA, MAX_POR_ALUNO, janelaTexto, problemaDosAjustes } from '../../lib/mensagens/ajustes.js';
import { comecar, ligarAutomacao, salvarAjustes } from '../../lib/mensagens/mensagensWrites.js';
import { AutomacaoEditor } from './AutomacaoEditor.jsx';
import { Enviadas } from './Enviadas.jsx';
import { NumeroDoZap } from './NumeroDoZap.jsx';
import { ReguasLeads } from './ReguasLeads.jsx';
import { BOTAO_CHEIO, BOTAO_CONTORNO, CAMPO, CARTAO, CanalPill, Canais, SeloDoTipo } from './partes.jsx';

const ABAS = ['automacoes', 'leads', 'enviadas', 'ajustes'];
const TAB_TRIGGER = 'h-10 flex-none rounded-t-lg px-3 text-[13.5px] font-medium text-muted-foreground hover:text-foreground data-[state=active]:font-semibold data-[state=active]:text-foreground after:rounded-full after:bg-brand-600 group-data-[orientation=horizontal]/tabs:after:bottom-[-1px]';
const PAINEL = 'outline-none';

const modelosPorGrupo = () => GRUPOS
  .map((g) => ({ ...g, itens: MODELOS.filter((m) => gatilhoDe(m.gatilho)?.grupo === g.id) }))
  .filter((g) => g.itens.length);

const amostra = (m) => (m.textos.zap || m.textos.app || m.textos.email || '').split('\n')[0];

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

// Os modelos prontos, por grupo. Com `marcados`, cada um é uma caixa de marcar
// (a primeira abertura); com `onEscolher`, cada um é um botão (Nova automação).
function ListaDeModelos({ marcados = null, onAlternar, onEscolher, emUso }) {
  return (
    <div className="flex flex-col gap-4">
      {modelosPorGrupo().map((g) => (
        <div key={g.id}>
          <p className="mb-1.5 text-[12px] font-semibold text-muted-foreground">{g.nome}</p>
          <ul className="grid gap-2 md:grid-cols-2">
            {g.itens.map((m) => {
              const on = marcados ? marcados.includes(m.id) : false;
              const usado = emUso.has(m.id);
              const corpo = (
                <>
                  {marcados && (
                    <span className={cn('mt-0.5 grid size-4 shrink-0 place-items-center rounded', on ? 'bg-brand-600 text-white' : 'border border-slate-300 dark:border-white/20')} aria-hidden="true">
                      {on && <Check className="size-3" />}
                    </span>
                  )}
                  <span className="min-w-0 flex-1 text-left">
                    <span className="flex flex-wrap items-center gap-2 text-[13.5px] font-semibold text-foreground">
                      {m.nome}
                      {usado && <span className="rounded-md bg-emerald-50 px-1.5 text-[11px] font-semibold text-emerald-800 dark:bg-emerald-500/10 dark:text-emerald-300">Já em uso</span>}
                    </span>
                    <span className="mt-0.5 block truncate text-[12.5px] text-muted-foreground">{amostra(m)}</span>
                    <span className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1">
                      <Canais canais={m.canais} />
                      <span className="text-[12px] text-muted-foreground">{quandoTexto(m)}</span>
                    </span>
                  </span>
                </>
              );
              const classe = cn('flex w-full gap-3 rounded-xl border px-3 py-2.5 outline-none focus-visible:anel-foco', on
                ? 'border-brand-300 bg-brand-50/40 dark:border-brand-500/40 dark:bg-brand-500/[0.06]'
                : 'border-border bg-card hover:border-brand-200 dark:hover:border-brand-500/40');
              return (
                <li key={m.id}>
                  {marcados
                    ? <button type="button" role="checkbox" aria-checked={on} onClick={() => onAlternar(m.id)} className={classe}>{corpo}</button>
                    : <button type="button" onClick={() => onEscolher(m)} className={classe}>{corpo}</button>}
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </div>
  );
}

// A primeira abertura: começar pelos modelos prontos (os recomendados já
// marcados) ou em branco. Tudo entra desligado.
function Comecar({ db, appUser, ajustes }) {
  const toast = useToast();
  const [marcados, setMarcados] = useState(() => [...MODELOS_RECOMENDADOS]);
  const [gravando, setGravando] = useState(false);
  const alternar = (id) => setMarcados((x) => (x.includes(id) ? x.filter((y) => y !== id) : [...x, id]));

  const ir = async (ids) => {
    if (gravando) return;
    setGravando(true);
    try {
      const n = await comecar({ db, appUser, modeloIds: ids, ajustes });
      toast.success(n ? `${n} ${n === 1 ? 'automação criada' : 'automações criadas'}, todas desligadas para você revisar.` : 'Pronto. Crie a primeira automação em "Nova automação".');
    } catch (e) {
      console.error('mensagens: começar', e);
      toast.error('Não deu para começar. Tente de novo.');
      setGravando(false);
    }
  };

  return (
    <section className={cn(CARTAO, 'p-6')} aria-labelledby="msg-comecar">
      <h2 id="msg-comecar" className="font-display text-[22px] font-bold tracking-tight">Mande mensagens sozinhas aos seus alunos</h2>
      <p className="mt-1 max-w-[70ch] text-[14px] text-muted-foreground">
        Cobrança, vencimento do contrato, aniversário e outras. Cada mensagem sai pelos canais que você marcar: app, WhatsApp ou e-mail. Comece por modelos prontos ou crie do zero.
      </p>
      <div className="mt-5 flex items-baseline justify-between gap-3">
        <p className="font-display text-[15px] font-bold">Modelos prontos</p>
        <p className="text-[12.5px] text-muted-foreground">Marque os que quer usar. Todos entram desligados para você revisar.</p>
      </div>
      <div className="mt-3" inert={gravando || undefined}>
        <ListaDeModelos marcados={marcados} onAlternar={alternar} emUso={new Set()} />
      </div>
      <div className="mt-5 flex flex-wrap items-center justify-end gap-2.5 border-t border-border pt-4">
        <span className="mr-auto text-[13px] text-muted-foreground" role="status">
          <b className="font-semibold text-foreground">{marcados.length} {marcados.length === 1 ? 'modelo' : 'modelos'}</b> {marcados.length === 1 ? 'marcado' : 'marcados'}
        </span>
        <button type="button" onClick={() => ir([])} aria-disabled={gravando || undefined} className={BOTAO_CONTORNO}>Começar em branco</button>
        <button type="button" onClick={() => (marcados.length ? ir(marcados) : null)} aria-disabled={gravando || !marcados.length || undefined} className={BOTAO_CHEIO}>
          {gravando ? 'Criando…' : `Usar ${marcados.length === 1 ? 'o modelo' : `os ${marcados.length} modelos`}`}
        </button>
      </div>
    </section>
  );
}

function NovaDialogo({ open, onClose, onEscolher, emUso }) {
  return (
    <Dialog open={open} onOpenChange={(v) => { if (!v) onClose(); }}>
      <DialogContent showCloseButton={false} overlayClassName="z-[130] bg-ink-950/35" className="z-[130] max-h-[88vh] w-full gap-0 overflow-y-auto border-border bg-white p-0 dark:bg-ink-900 sm:max-w-[880px]">
        <div className="flex items-start justify-between gap-3 px-6 pt-5">
          <div>
            <DialogTitle className="font-display text-[20px] font-bold tracking-tight">Nova automação</DialogTitle>
            <DialogDescription className="mt-1 text-[13px]">Comece por um modelo pronto ou em branco. Ela nasce desligada.</DialogDescription>
          </div>
          <button type="button" onClick={onClose} aria-label="Fechar" className="-mr-2 grid size-9 place-items-center rounded-lg text-muted-foreground outline-none hover:bg-muted focus-visible:anel-foco"><X size={18} /></button>
        </div>
        <div className="flex flex-col gap-5 px-6 py-5">
          <button type="button" onClick={() => onEscolher(null)} className="flex items-center gap-3 rounded-2xl border border-dashed border-border bg-card px-4 py-3.5 text-left outline-none hover:border-brand-300 focus-visible:anel-foco dark:hover:border-brand-500/40">
            <span className="grid size-10 place-items-center rounded-xl bg-slate-100 text-slate-600 dark:bg-white/[0.06] dark:text-slate-300"><Plus className="size-5" aria-hidden="true" /></span>
            <span>
              <span className="block font-display text-[15px] font-bold text-foreground">Começar em branco</span>
              <span className="block text-[13px] text-muted-foreground">Você escolhe o que dispara, para quem vai, por onde sai e escreve o texto.</span>
            </span>
          </button>
          <div>
            <p className="mb-2 flex items-center gap-1.5 font-display text-[15px] font-bold"><Sparkles className="size-4 text-brand-600" aria-hidden="true" />Modelos prontos</p>
            <ListaDeModelos onEscolher={onEscolher} emUso={emUso} />
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function Linha({ a, onAbrir, onAlternar, gravando }) {
  const ligada = a.ligada === true;
  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-3.5">
      <Switch checked={ligada} onCheckedChange={() => (gravando ? null : onAlternar(a))} aria-disabled={gravando || undefined}
        aria-label={`${a.nome}: ${ligada ? 'ligada' : 'desligada'}`} />
      <button type="button" onClick={() => onAbrir(a)} className="min-w-0 flex-1 rounded-md text-left outline-none focus-visible:anel-foco">
        <span className="flex flex-wrap items-center gap-2 text-[14.5px] font-semibold text-foreground hover:text-brand-700 dark:hover:text-brand-300">
          {a.nome}
          {gatilhoDe(a.gatilho) && <SeloDoTipo tipo={gatilhoDe(a.gatilho).tipo} />}
        </span>
        <span className="mt-0.5 block text-[13px] text-muted-foreground">{quandoTexto(a)}</span>
      </button>
      <Canais canais={a.canais || []} />
      <span className={cn('w-[96px] shrink-0 text-right text-[12.5px]', ligada ? 'font-semibold text-emerald-700 dark:text-emerald-300' : 'text-muted-foreground')}>
        {ligada ? 'Ligada' : 'Desligada'}
      </span>
    </li>
  );
}

// A confirmação antes de ligar: a partir daí a automação manda mensagem de
// verdade. Desligar não pergunta.
function LigarDialogo({ automacao, gravando, onConfirmar, onClose }) {
  const canais = (automacao?.canais || []).filter((c) => c !== 'app');
  return (
    <Dialog open={Boolean(automacao)} onOpenChange={(v) => { if (!v && !gravando) onClose(); }}>
      <DialogContent showCloseButton={false} overlayClassName="z-[130] bg-ink-950/35" className="z-[130] w-full gap-0 border-border bg-white p-0 dark:bg-ink-900 sm:max-w-[480px]">
        {automacao && (
          <div className="flex flex-col gap-3 px-6 py-5">
            <DialogTitle className="font-display text-[19px] font-bold tracking-tight">Ligar “{automacao.nome}”?</DialogTitle>
            <DialogDescription className="text-[13.5px] text-muted-foreground">
              A partir de agora ela manda mensagem de verdade aos alunos. {quandoTexto(automacao)}, sempre dentro do horário da aba Ajustes.
            </DialogDescription>
            <ul className="flex flex-col gap-1.5 text-[13px] text-muted-foreground">
              {canais.includes('zap') && <li>No WhatsApp sai uma por vez, pelo Stronizap da academia.</li>}
              {canais.includes('email') && <li>No e-mail sai do e-mail da academia.</li>}
              {(automacao.canais || []).includes('app') && <li>No app chega como aviso no celular, só a quem tem o app com a notificação ligada. Enquanto o app não for liberado aos alunos, só os testadores recebem.</li>}
              <li>Dá para ver cada mensagem na aba Enviadas e desligar quando quiser.</li>
            </ul>
            <div className="mt-2 flex justify-end gap-2.5">
              <button type="button" onClick={onClose} aria-disabled={gravando || undefined} className={BOTAO_CONTORNO}>Agora não</button>
              <button type="button" onClick={onConfirmar} aria-disabled={gravando || undefined} className={BOTAO_CHEIO}>
                {gravando ? 'Ligando…' : 'Ligar'}
              </button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

function ListaDeAutomacoes({ automacoes, onAbrir, onAlternar, gravando }) {
  const grupos = useMemo(() => automacoesPorGrupo(automacoes, GRUPOS), [automacoes]);
  if (!automacoes.length) {
    return (
      <div className={cn(CARTAO, 'px-6 py-10 text-center')}>
        <p className="font-display text-[16px] font-bold">Nenhuma automação ainda</p>
        <p className="mt-1 text-[13.5px] text-muted-foreground">Use "Nova automação" para começar por um modelo pronto ou em branco.</p>
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-4">
      {grupos.map((g) => (
        <section key={g.id} className={CARTAO} aria-labelledby={`msg-grupo-${g.id}`}>
          <div className="flex flex-wrap items-baseline gap-x-3 border-b border-border px-5 py-3">
            <h3 id={`msg-grupo-${g.id}`} className="font-display text-[15px] font-bold">{g.nome}</h3>
            {g.dica && <p className="text-[12.5px] text-muted-foreground">{g.dica}</p>}
          </div>
          <ul className="divide-y divide-border">
            {g.itens.map((a) => <Linha key={a.id} a={a} onAbrir={onAbrir} onAlternar={onAlternar} gravando={gravando === a.id} />)}
          </ul>
        </section>
      ))}
    </div>
  );
}

function LinhaDoAjuste({ rotulo, dica, children }) {
  return (
    <div className="grid gap-2 border-b border-border px-5 py-4 last:border-0 md:grid-cols-[220px_minmax(0,1fr)]">
      <p className="text-[14px] font-semibold">{rotulo}</p>
      <div className="text-[14px]">{children}{dica && <p className="mt-1.5 text-[12.5px] text-muted-foreground">{dica}</p>}</div>
    </div>
  );
}

// A janela de envio, os dias e o máximo por aluno. Remonta quando os ajustes
// gravados mudam (key no chamador), então o rascunho sempre parte do gravado.
function Ajustes({ db, appUser, ajustes }) {
  const toast = useToast();
  const [a, setA] = useState(() => ({ horaInicio: ajustes.horaInicio, horaFim: ajustes.horaFim, dias: [...ajustes.dias], maxPorAluno: ajustes.maxPorAluno }));
  const [gravando, setGravando] = useState(false);
  const problema = problemaDosAjustes(a);
  const mudou = a.horaInicio !== ajustes.horaInicio || a.horaFim !== ajustes.horaFim || a.maxPorAluno !== ajustes.maxPorAluno
    || [...a.dias].sort().join() !== [...ajustes.dias].sort().join();
  const alternaDia = (d) => setA((x) => ({ ...x, dias: x.dias.includes(d) ? x.dias.filter((y) => y !== d) : [...x.dias, d] }));

  const salvar = async () => {
    if (problema || gravando || !mudou) return;
    setGravando(true);
    try {
      // O número das automações fica como está gravado (ele tem a janela própria).
      await salvarAjustes({ db, appUser, ajustes: { ...a, comecou: ajustes.comecou, zapCanalId: ajustes.zapCanalId, zapCanalNome: ajustes.zapCanalNome } });
      toast.success('Ajustes salvos.');
    } catch (e) {
      console.error('mensagens: salvar ajustes', e);
      toast.error(e?.code === 'invalido' ? e.message : 'Não deu para salvar. Tente de novo.');
    } finally {
      setGravando(false);
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <section className={CARTAO} aria-labelledby="msg-quando-pode">
        <div className="border-b border-border px-5 py-3"><h3 id="msg-quando-pode" className="font-display text-[15px] font-bold">Quando pode sair</h3></div>
        <LinhaDoAjuste rotulo="Horário" dica="Fora disso a mensagem espera o próximo horário livre.">
          <span className="flex flex-wrap items-center gap-2">
            <input type="time" step={300} aria-label="Começa às" value={a.horaInicio} onChange={(e) => setA((x) => ({ ...x, horaInicio: e.target.value }))} className={cn(CAMPO, 'num')} />
            até
            <input type="time" step={300} aria-label="Termina às" value={a.horaFim} onChange={(e) => setA((x) => ({ ...x, horaFim: e.target.value }))} className={cn(CAMPO, 'num')} />
          </span>
        </LinhaDoAjuste>
        <LinhaDoAjuste rotulo="Dias da semana" dica="Caiu num dia sem envio, sai no próximo dia permitido.">
          <span className="flex flex-wrap gap-1.5" role="group" aria-label="Dias da semana">
            {DIAS_DA_SEMANA.map(([d, nome]) => {
              const on = a.dias.includes(d);
              return (
                <button key={d} type="button" aria-pressed={on} onClick={() => alternaDia(d)}
                  className={cn('h-9 min-w-12 rounded-lg border px-2.5 text-[13px] font-semibold outline-none focus-visible:anel-foco', on
                    ? 'border-brand-300 bg-brand-50 text-brand-800 dark:border-brand-500/40 dark:bg-brand-500/10 dark:text-brand-200'
                    : 'border-border bg-card text-muted-foreground hover:text-foreground')}>
                  {nome}
                </button>
              );
            })}
          </span>
        </LinhaDoAjuste>
        <LinhaDoAjuste rotulo="Por aluno" dica="Passou, vale a mais importante: cobrança, depois contrato, agenda e relacionamento.">
          <span className="flex flex-wrap items-center gap-2">
            No máximo
            <input type="number" min={1} max={MAX_POR_ALUNO} aria-label="Mensagens por aluno por dia" value={a.maxPorAluno}
              onChange={(e) => setA((x) => ({ ...x, maxPorAluno: Number(e.target.value) }))} className={cn(CAMPO, 'num w-16 text-center')} />
            mensagens automáticas por dia
          </span>
        </LinhaDoAjuste>
        <div className="flex flex-wrap items-center justify-end gap-3 border-t border-border px-5 py-3">
          <p role="status" className="mr-auto text-[12.5px] text-muted-foreground">{problema || (mudou ? 'Há mudanças sem salvar.' : `Hoje: ${janelaTexto(ajustes)}.`)}</p>
          <button type="button" onClick={salvar} aria-disabled={gravando || Boolean(problema) || !mudou || undefined} className={BOTAO_CHEIO}>{gravando ? 'Salvando…' : 'Salvar'}</button>
        </div>
      </section>

      <section className={CARTAO} aria-labelledby="msg-canais">
        <div className="border-b border-border px-5 py-3"><h3 id="msg-canais" className="font-display text-[15px] font-bold">Canais</h3></div>
        <LinhaDoAjuste rotulo={<CanalPill canal="app" />} dica="O app ainda não foi lançado para os alunos. Até lá, só os testadores recebem.">
          Notificação do STRONIX Coach, para quem tem o app com a notificação ligada.
        </LinhaDoAjuste>
        <LinhaDoAjuste rotulo={<CanalPill canal="zap" />} dica="Sai pelo Stronizap da academia, uma mensagem por vez, de 30 a 60 segundos entre uma e outra, até 250 por dia. Use um número que não seja o de vendas: se o WhatsApp bloquear, o atendimento continua. Quem responde SAIR deixa de receber.">
          <NumeroDoZap db={db} appUser={appUser} ajustes={ajustes} />
        </LinhaDoAjuste>
        <LinhaDoAjuste rotulo={<CanalPill canal="email" />} dica="Plano grátis do e-mail: até 80 automáticas por dia, somando todas as academias. O e-mail de relacionamento leva o Não quero mais receber.">
          Sai do e-mail da academia, com as respostas indo para a recepção.
        </LinhaDoAjuste>
      </section>
    </div>
  );
}

export function MensagensView({ db, appUser, tenantName = '', funnels = [], listenersActive = true, aba = null, onAba }) {
  const relogio = useMinuteClock();
  const hoje = hojeEmBrasilia(relogio);
  const abaAtual = ABAS.includes(aba) ? aba : 'automacoes';
  const { contratos } = useGeneralConfig();
  const { automacoes, ajustes, pronto, erro } = useMensagens({ db, active: listenersActive });
  const [nova, setNova] = useState(false);
  // { n, automacao, modelo }: o editor aberto, remontado a cada abertura.
  const [editor, setEditor] = useState(null);
  const contador = useRef(0);
  const toast = useToast();
  const [ligar, setLigar] = useState(null);
  const [gravando, setGravando] = useState(null);
  const emUso = useMemo(() => new Set(automacoes.map((a) => a.modeloId).filter(Boolean)), [automacoes]);
  const primeiraVez = pronto && !ajustes.comecou && automacoes.length === 0;
  // O formulário dos Ajustes remonta quando o gravado muda (outra aba salvou).
  const versaoDosAjustes = [ajustes.horaInicio, ajustes.horaFim, ajustes.dias.join(), ajustes.maxPorAluno].join('|');

  const abrir = (automacao, modelo = null) => {
    contador.current += 1;
    setEditor({ n: contador.current, automacao, modelo });
  };
  const trocarAba = (id) => onAba?.(id === 'automacoes' ? null : id);

  const gravarLigada = async (a, ligada) => {
    if (gravando) return;
    setGravando(a.id);
    try {
      await ligarAutomacao({ db, appUser, id: a.id, ligada, ajustes });
      toast.success(ligada ? `“${a.nome}” ligada.` : `“${a.nome}” desligada.`);
      setLigar(null);
    } catch (e) {
      console.error('mensagens: ligar', e);
      toast.error(e?.code === 'invalido' || e?.code === 'sumiu' ? e.message : 'Não deu para gravar. Tente de novo.');
    } finally {
      setGravando(null);
    }
  };
  const alternar = (a) => (a.ligada === true ? gravarLigada(a, false) : setLigar(a));

  return (
    <div className="-m-4 font-sans md:-m-8">
      <FilterBar title="Automações" subline="Mensagens que saem sozinhas aos alunos e aos leads, pelo app, WhatsApp e e-mail.">
        {pronto && !primeiraVez && abaAtual === 'automacoes' && (
          <button type="button" onClick={() => setNova(true)} className={BOTAO_CHEIO}>
            <Plus size={15} aria-hidden="true" /> Nova automação
          </button>
        )}
      </FilterBar>

      <div className="flex flex-col gap-5 px-4 pb-10 md:px-8">
        {erro && <Aviso tom="erro">Não deu para ler as mensagens automáticas. Recarregue a página.</Aviso>}
        {!erro && !pronto && <p className="py-10 text-center text-[14px] text-muted-foreground" role="status">Carregando as mensagens…</p>}
        {!erro && pronto && (
          <>
            <Tabs value={abaAtual} onValueChange={trocarAba} className="gap-5">
              <TabsList variant="line" className="w-full justify-start gap-1 rounded-none border-b border-border p-0 group-data-[orientation=horizontal]/tabs:h-10">
                <TabsTrigger value="automacoes" className={TAB_TRIGGER}>
                  Alunos
                  <span className="num ml-1.5 rounded-md bg-slate-100 px-1.5 text-[11.5px] dark:bg-white/[0.08]">{automacoes.length}</span>
                </TabsTrigger>
                <TabsTrigger value="leads" className={TAB_TRIGGER}>
                  Leads
                  <span className="ml-1.5 rounded-md bg-accent-50 px-1.5 text-[11px] font-semibold text-accent-600 dark:bg-accent-500/15 dark:text-accent-400">Novo</span>
                </TabsTrigger>
                <TabsTrigger value="enviadas" className={TAB_TRIGGER}>Enviadas</TabsTrigger>
                <TabsTrigger value="ajustes" className={TAB_TRIGGER}>Ajustes</TabsTrigger>
              </TabsList>
              <TabsContent value="automacoes" tabIndex={-1} className={PAINEL}>
                {primeiraVez
                  ? <Comecar db={db} appUser={appUser} ajustes={ajustes} />
                  : <ListaDeAutomacoes automacoes={automacoes} onAbrir={(a) => abrir(a)} onAlternar={alternar} gravando={gravando} />}
              </TabsContent>
              <TabsContent value="leads" tabIndex={-1} className={PAINEL}>
                {abaAtual === 'leads' && (
                  <ReguasLeads db={db} appUser={appUser} ajustes={ajustes} funnels={funnels} academia={tenantName} hoje={hoje} ativo={listenersActive} />
                )}
              </TabsContent>
              <TabsContent value="enviadas" tabIndex={-1} className={PAINEL}>
                {abaAtual === 'enviadas' && <Enviadas db={db} hoje={hoje} ativo={listenersActive} />}
              </TabsContent>
              <TabsContent value="ajustes" tabIndex={-1} className={PAINEL}>
                <Ajustes key={versaoDosAjustes} db={db} appUser={appUser} ajustes={ajustes} />
              </TabsContent>
            </Tabs>
          </>
        )}
      </div>

      <LigarDialogo automacao={ligar} gravando={Boolean(gravando)} onClose={() => setLigar(null)} onConfirmar={() => gravarLigada(ligar, true)} />
      <NovaDialogo
        open={nova}
        onClose={() => setNova(false)}
        emUso={emUso}
        onEscolher={(modelo) => { setNova(false); abrir(null, modelo); }}
      />
      {editor && (
        <AutomacaoEditor
          key={editor.n}
          open
          onClose={() => setEditor(null)}
          db={db}
          appUser={appUser}
          automacao={editor.automacao}
          modelo={editor.modelo}
          ajustes={ajustes}
          contratos={contratos}
          academia={tenantName}
          hoje={hoje}
        />
      )}
    </div>
  );
}

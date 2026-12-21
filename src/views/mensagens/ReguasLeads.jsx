// A aba Leads da tela Mensagens: as réguas de follow-up para quem faltou à
// aula experimental, quem veio e não fechou e quem cadastrou e não agendou
// (proposta aprovada pelo Johnny em 21/12/2026:
// https://claude.ai/artifact/R8vqeZHtkoBAF4qnLkPeXC). A academia escolhe as
// réguas, escreve os preços, o freepass de cada modalidade e o limite de
// passes, revisa os textos e liga cada régua (partes 1 a 3). A parte 4 junta
// os números de 30 dias de cada régua e a lista "Na régua agora", com o
// "Tirar da régua" (ReguasAcompanhamento.jsx).
import { useEffect, useMemo, useState } from 'react';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../../components/ui/select.jsx';
import { Check, CircleCheck, Info, Plus, Settings2, Sparkles, Ticket, X } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '../../components/ui/dialog.jsx';
import { Switch } from '../../components/ui/switch.jsx';
import { useReguas, useTelaDasReguas } from '../../hooks/useMensagens.js';
import { useGeneralConfig } from '../../contexts/GeneralConfigContext.jsx';
import { useToast } from '../../contexts/ToastContext.jsx';
import { cn } from '../../lib/utils.js';
import { janelaTexto } from '../../lib/mensagens/ajustes.js';
import { pedirAoZap, resumoDoNumero, situacaoDoCanal, telefoneTexto } from '../../lib/mensagens/numeroZap.js';
import {
  PASSES_SEMANA_MAX, REGUA_IDS, entraTexto, lerPreco, passeDaModalidade, passesDaModalidade, precoParaCampo, quandoCurto,
  rascunhoDaRegua, reguaDe, reguaDoModelo, resumoDaRegua, tamanhoDoPasse,
} from '../../lib/mensagens/reguas.js';
import { comecarReguas, ligarRegua, salvarConfigDasReguas, tirarDaRegua, trazerRegua } from '../../lib/mensagens/reguasWrites.js';
import { BOTAO_CHEIO, BOTAO_CONTORNO, CAMPO, CARTAO, CanalPill } from './partes.jsx';
import { IconeDaEtapa, IconeDaRegua } from './reguaPartes.jsx';
import { ReguaEditor } from './ReguaEditor.jsx';
import { NaReguaAgora, ResultadosDaRegua } from './ReguasAcompanhamento.jsx';

const maiuscula = (s) => (s ? s[0].toUpperCase() + s.slice(1) : s);
const ordemDasModalidades = (ms) => [...(ms || [])].sort((a, b) => (a.order ?? 0) - (b.order ?? 0) || String(a.name).localeCompare(String(b.name), 'pt-BR'));

// O rascunho dos preços e dos passes: os preços como o texto do campo e o
// freepass escolhido de cada modalidade ('' é o padrão da modalidade).
const PADRAO = '__padrao';
const rascunhoDaConfig = (config, modalidades) => ({
  precos: Object.fromEntries(modalidades.map((m) => [m.id, precoParaCampo(config.precos[m.id])])),
  passes: Object.fromEntries(modalidades.map((m) => [m.id, config.passes?.[m.id] || ''])),
  passesSemana: String(config.passesSemana),
  passeEsgotado: config.passeEsgotado,
  zapCanal: config.zapCanalId ? { id: config.zapCanalId, nome: config.zapCanalNome || 'WhatsApp' } : null,
});

// O rascunho pronto para gravar, ou o problema numa frase.
function lerRascunhoDaConfig(rc, modalidades) {
  const precos = {};
  for (const m of modalidades) {
    const x = lerPreco(rc.precos[m.id]);
    if (Number.isNaN(x)) return { problema: `O preço de ${m.name} não fecha. Escreva só o valor, como 109 ou 109,90.` };
    if (x !== null) precos[m.id] = x;
  }
  const escolhas = {};
  for (const m of modalidades) if (rc.passes?.[m.id]) escolhas[m.id] = rc.passes[m.id];
  const passes = Number(rc.passesSemana);
  if (!Number.isInteger(passes) || passes < 1 || passes > PASSES_SEMANA_MAX) return { problema: `Os passes por semana vão de 1 a ${PASSES_SEMANA_MAX}.` };
  return { config: {
    precos, passes: escolhas, passesSemana: passes, passeEsgotado: rc.passeEsgotado,
    zapCanalId: rc.zapCanal?.id ?? null, zapCanalNome: rc.zapCanal ? rc.zapCanal.nome : null,
  } };
}

// Por onde as réguas saem, numa frase: o número escolhido ou a conversa do lead.
// O nome do número não quebra no hífen ("Pré-vendas").
const saiPor = (config) => (config?.zapCanalId
  ? <>pelo número <span className="whitespace-nowrap">{config.zapCanalNome || 'WhatsApp'}</span> do Stronizap</>
  : 'na conversa do lead no Stronizap');

// O WhatsApp das réguas (Johnny, 21/12/2026: os leads conversam pelo
// Pré-vendas, e quem virou cliente pelo Pós-vendas). Um dos números do
// Stronizap ou, sem escolha, o número em que o lead já conversa.
const CONVERSA = '__conversa';
function NumeroDasReguas({ valor, onMuda }) {
  const [lista, setLista] = useState({ canais: null, erro: null });
  useEffect(() => {
    let vivo = true;
    pedirAoZap('mensagens-zap-canais')
      .then((r) => { if (vivo) setLista({ canais: Array.isArray(r.canais) ? r.canais : [], erro: null }); })
      .catch((e) => { if (vivo) setLista({ canais: null, erro: e.message }); });
    return () => { vivo = false; };
  }, []);
  const canais = lista.canais || [];
  const resumo = resumoDoNumero(valor ? { zapCanalId: valor.id, zapCanalNome: valor.nome } : null, lista.canais, { quem: 'lead' });
  // O escolhido que não está na lista (removido, ou a lista ainda não chegou).
  const foraDaLista = valor && !canais.some((c) => c.id === valor.id);
  return (
    <div>
      <p className="text-[14px] font-semibold">WhatsApp das réguas</p>
      <p className="mt-0.5 text-[12.5px] text-muted-foreground">Por qual número do Stronizap as mensagens das réguas saem. Os números são os conectados no Stronizap.</p>
      <Select value={valor?.id || CONVERSA} onValueChange={(v) => {
        if (v === CONVERSA) { onMuda(null); return; }
        const c = canais.find((x) => x.id === v);
        if (c) onMuda({ id: c.id, nome: String(c.nome || 'WhatsApp').slice(0, 60) });
      }}>
        <SelectTrigger aria-label="WhatsApp das réguas" className="mt-2 h-9 w-full min-w-0 justify-start rounded-xl text-[13px] sm:w-[420px] [&>svg:last-child]:ml-auto">
          <SelectValue />
        </SelectTrigger>
        <SelectContent className="z-[140]">
          <SelectItem value={CONVERSA}>Número da conversa do lead</SelectItem>
          {canais.map((c) => {
            const tel = telefoneTexto(c.telefone);
            const sit = situacaoDoCanal(c);
            return <SelectItem key={c.id} value={c.id}>{c.nome || 'WhatsApp'}{tel ? `, ${tel}` : ''}{sit.tom === 'ok' ? '' : ` (${sit.texto.toLowerCase()})`}</SelectItem>;
          })}
          {foraDaLista && <SelectItem value={valor.id}>{valor.nome}{lista.canais ? ' (não existe mais)' : ''}</SelectItem>}
        </SelectContent>
      </Select>
      <p className="mt-1.5 text-[12px] text-muted-foreground">{resumo.texto}</p>
      {resumo.aviso && <p className="mt-1 text-[12px] text-amber-800 dark:text-amber-200">{resumo.aviso}</p>}
      {lista.erro && <p className="mt-1 text-[12px] text-amber-800 dark:text-amber-200">Não deu para ler os números do Stronizap. {lista.erro}</p>}
    </div>
  );
}

function Segmento({ rotulo, opcoes, valor, onMuda }) {
  return (
    <div role="radiogroup" aria-label={rotulo} className="inline-flex w-fit flex-wrap rounded-xl bg-muted p-1">
      {opcoes.map(([id, nome]) => (
        <button key={id} type="button" role="radio" aria-checked={valor === id} onClick={() => onMuda(id)}
          className={cn('h-8 rounded-lg px-3 text-[13px] font-semibold outline-none focus-visible:anel-foco', valor === id ? 'bg-card text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground')}>
          {nome}
        </button>
      ))}
    </div>
  );
}

// O freepass que as réguas oferecem numa modalidade: um dos freepass ativos
// dela, ou o padrão (que segue o que estiver marcado em Contratos).
function EscolhaDoPasse({ modalidade, freepassTypes, valor, onMuda }) {
  const opcoes = passesDaModalidade(freepassTypes, modalidade.id);
  const padrao = passeDaModalidade(freepassTypes, modalidade.id);
  if (!opcoes.length) {
    return (
      <span className="flex w-full items-center gap-1 text-[12px] text-amber-800 sm:w-auto sm:flex-1 dark:text-amber-200">
        <Ticket className="size-3.5 shrink-0" aria-hidden="true" />Sem freepass nesta modalidade
      </span>
    );
  }
  const escolhido = opcoes.some((t) => t.id === valor) ? valor : PADRAO;
  return (
    <Select value={escolhido} onValueChange={(v) => onMuda(v === PADRAO ? '' : v)}>
      <SelectTrigger aria-label={`Freepass oferecido, ${modalidade.name}`} className="h-9 w-full min-w-0 justify-start rounded-xl text-[13px] sm:w-auto sm:min-w-[240px] sm:flex-1 [&>svg:last-child]:ml-auto">
        <Ticket className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
        <SelectValue />
      </SelectTrigger>
      <SelectContent className="z-[140]">
        <SelectItem value={PADRAO}>{padrao ? `Padrão: ${padrao.name}, ${tamanhoDoPasse(padrao)}` : 'Padrão da modalidade (nenhum)'}</SelectItem>
        {opcoes.map((t) => <SelectItem key={t.id} value={t.id}>{t.name}, {tamanhoDoPasse(t)}</SelectItem>)}
      </SelectContent>
    </Select>
  );
}

// Os campos dos preços e dos passes, na primeira vez e na janela "Preços e
// passes". O passe de cada modalidade é o escolhido aqui ou, sem escolha, o
// freepass padrão dela.
function CamposDaConfig({ rc, setRc, modalidades, freepassTypes, comEsgotado = false }) {
  return (
    <div className="flex flex-col gap-5">
      <div>
        <p className="text-[14px] font-semibold">Preço "a partir de" e passe de cada modalidade</p>
        <p className="mt-0.5 text-[12.5px] text-muted-foreground">Entra nas mensagens como [preco_a_partir]. Nas conversas do Pré-vendas, dizer um valor com o convite na mesma mensagem foi o que mais marcou aula.</p>
        {modalidades.length ? (
          <ul className="mt-3 divide-y divide-border rounded-xl border border-border">
            {modalidades.map((m) => {
              return (
                <li key={m.id} className="flex flex-wrap items-center gap-x-4 gap-y-1.5 px-3.5 py-2.5">
                  <span className="w-[120px] shrink-0 truncate text-[14px] font-semibold">{m.name}</span>
                  <label className="flex items-center gap-2 text-[13.5px]">
                    <span className="text-muted-foreground">R$</span>
                    <input inputMode="decimal" value={rc.precos[m.id] ?? ''} placeholder="Sem preço" aria-label={`Preço a partir de, ${m.name}`}
                      onChange={(e) => setRc((x) => ({ ...x, precos: { ...x.precos, [m.id]: e.target.value } }))}
                      className={cn(CAMPO, 'num h-9 w-28')} />
                    <span className="text-muted-foreground">por mês</span>
                  </label>
                  <EscolhaDoPasse modalidade={m} freepassTypes={freepassTypes} valor={rc.passes?.[m.id] || ''}
                    onMuda={(v) => setRc((x) => ({ ...x, passes: { ...x.passes, [m.id]: v } }))} />
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="mt-3 rounded-xl bg-muted px-3.5 py-2.5 text-[13px] text-muted-foreground">Nenhuma modalidade cadastrada. Cadastre em Configurações → Modalidades e unidades.</p>
        )}
        <p className="mt-2 text-[12px] text-muted-foreground">Modalidade sem preço não recebe as mensagens que falam de valor. O passe é o freepass que a oferta dá ao lead daquela modalidade. Sem escolha, vale o padrão marcado em Configurações → Contratos; sem nenhum, a oferta de passe pula o lead.</p>
      </div>
      <div>
        <p className="text-[14px] font-semibold">Passes livres por semana</p>
        <p className="mt-0.5 text-[12.5px] text-muted-foreground">Quantos passes as réguas oferecem por semana, somando todas. A mensagem diz esse número, então a escassez é verdadeira.</p>
        <label className="mt-2 flex items-center gap-2 text-[14px]">
          <input type="number" min={1} max={PASSES_SEMANA_MAX} value={rc.passesSemana} aria-label="Passes livres por semana"
            onChange={(e) => setRc((x) => ({ ...x, passesSemana: e.target.value }))} className={cn(CAMPO, 'num w-20 text-center')} />
          por semana
        </label>
      </div>
      {comEsgotado && (
        <div>
          <p className="text-[14px] font-semibold">Quando os passes da semana acabam</p>
          <div className="mt-2">
            <Segmento rotulo="Quando os passes acabam" valor={rc.passeEsgotado} onMuda={(v) => setRc((x) => ({ ...x, passeEsgotado: v }))}
              opcoes={[['pular', 'Pular a oferta'], ['esperar', 'Esperar a próxima semana']]} />
          </div>
          <p className="mt-1.5 text-[12px] text-muted-foreground">
            {rc.passeEsgotado === 'pular' ? 'O lead segue para a próxima etapa da régua, sem a oferta.' : 'A régua do lead para na oferta e continua na segunda-feira, quando os passes voltam.'}
          </p>
        </div>
      )}
    </div>
  );
}

// A primeira vez: os preços, os passes e quais réguas usar. Todas entram
// desligadas.
function PrimeiraVez({ db, appUser, config, modalidades, freepassTypes }) {
  const toast = useToast();
  const [rc, setRc] = useState(() => rascunhoDaConfig(config, modalidades));
  const [marcadas, setMarcadas] = useState(() => [...REGUA_IDS]);
  const [gravando, setGravando] = useState(false);
  const [tentou, setTentou] = useState(false);
  const lido = lerRascunhoDaConfig(rc, modalidades);
  const alternar = (id) => setMarcadas((x) => (x.includes(id) ? x.filter((y) => y !== id) : [...x, id]));

  const criar = async () => {
    setTentou(true);
    if (gravando || lido.problema || !marcadas.length) return;
    setGravando(true);
    try {
      const n = await comecarReguas({ db, appUser, reguaIds: marcadas, config: lido.config });
      toast.success(n ? `${n} ${n === 1 ? 'régua criada' : 'réguas criadas'}, desligadas para você revisar.` : 'Pronto. As réguas já estavam na lista.');
    } catch (e) {
      console.error('mensagens: começar as réguas', e);
      toast.error(e?.code === 'invalido' ? e.message : 'Não deu para criar as réguas. Tente de novo.');
      setGravando(false);
    }
  };

  return (
    <section className={cn(CARTAO, 'p-6')} aria-labelledby="reguas-comecar">
      <h2 id="reguas-comecar" className="font-display text-[22px] font-bold tracking-tight">Traga de volta o lead que esfriou</h2>
      <p className="mt-1 max-w-[74ch] text-[14px] text-muted-foreground">
        Réguas curtas de follow-up, com mensagens no WhatsApp, ligação na Meta diária do consultor e uma oferta de passe livre. Elas saem na conversa do lead no Stronizap e param sozinhas quando ele responde, marca aula ou matricula.
      </p>
      <div className="mt-6 grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]" inert={gravando || undefined}>
        <CamposDaConfig rc={rc} setRc={setRc} modalidades={modalidades} freepassTypes={freepassTypes} />
        <div>
          <p className="text-[14px] font-semibold">Quais réguas usar</p>
          <p className="mt-0.5 text-[12.5px] text-muted-foreground">Todas entram desligadas, para você revisar os textos.</p>
          <ul className="mt-3 flex flex-col gap-2">
            {REGUA_IDS.map((id) => {
              const r = reguaDoModelo(id);
              const on = marcadas.includes(id);
              return (
                <li key={id}>
                  <button type="button" role="checkbox" aria-checked={on} onClick={() => alternar(id)}
                    className={cn('flex w-full gap-3 rounded-xl border px-3 py-3 text-left outline-none focus-visible:anel-foco', on
                      ? 'border-brand-300 bg-brand-50/40 dark:border-brand-500/40 dark:bg-brand-500/[0.06]'
                      : 'border-border bg-card hover:border-brand-200 dark:hover:border-brand-500/40')}>
                    <span className={cn('mt-0.5 grid size-4 shrink-0 place-items-center rounded', on ? 'bg-brand-600 text-white' : 'border border-slate-300 dark:border-white/20')} aria-hidden="true">
                      {on && <Check className="size-3" />}
                    </span>
                    <IconeDaRegua id={id} className="size-8" />
                    <span className="min-w-0 flex-1">
                      <span className="block text-[14px] font-semibold text-foreground">{r.nome}</span>
                      <span className="mt-0.5 block text-[12.5px] text-muted-foreground">{entraTexto(r)}</span>
                      <span className="mt-1 block text-[12px] text-muted-foreground">{resumoDaRegua(r)}</span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      </div>
      <div className="mt-6 flex flex-wrap items-center justify-end gap-2.5 border-t border-border pt-4">
        <span className="mr-auto text-[13px] text-muted-foreground" role="status">
          {tentou && lido.problema ? <span className="text-red-700 dark:text-red-400">{lido.problema}</span>
            : tentou && !marcadas.length ? <span className="text-red-700 dark:text-red-400">Marque ao menos uma régua.</span>
              : <><b className="font-semibold text-foreground">{marcadas.length} {marcadas.length === 1 ? 'régua' : 'réguas'}</b> {marcadas.length === 1 ? 'marcada' : 'marcadas'}</>}
        </span>
        <button type="button" onClick={criar} aria-disabled={gravando || undefined} className={BOTAO_CHEIO}>
          {gravando ? 'Criando…' : marcadas.length === 1 ? 'Criar a régua' : 'Criar as réguas'}
        </button>
      </div>
    </section>
  );
}

function ConfigDialogo({ open, onClose, db, appUser, config, modalidades, freepassTypes }) {
  const toast = useToast();
  const [rc, setRc] = useState(() => rascunhoDaConfig(config, modalidades));
  const [gravando, setGravando] = useState(false);
  const [tentou, setTentou] = useState(false);
  const lido = lerRascunhoDaConfig(rc, modalidades);

  const salvar = async () => {
    setTentou(true);
    if (gravando || lido.problema) return;
    setGravando(true);
    try {
      // Os preços de modalidades que não estão na lista (apagadas) ficam.
      const precos = { ...config.precos };
      const passes = { ...config.passes };
      for (const m of modalidades) { delete precos[m.id]; delete passes[m.id]; }
      await salvarConfigDasReguas({ db, appUser, config: {
        ...lido.config, precos: { ...precos, ...lido.config.precos }, passes: { ...passes, ...lido.config.passes }, comecou: true,
      } });
      toast.success('Preços e passes salvos.');
      onClose();
    } catch (e) {
      console.error('mensagens: salvar preços e passes', e);
      toast.error(e?.code === 'invalido' ? e.message : 'Não deu para salvar. Tente de novo.');
      setGravando(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(v) => { if (!v && !gravando) onClose(); }}>
      <DialogContent showCloseButton={false} overlayClassName="z-[130] bg-ink-950/35" className="z-[130] max-h-[88vh] w-full gap-0 overflow-y-auto border-border bg-white p-0 dark:bg-ink-900 sm:max-w-[780px]">
        <div className="flex items-start justify-between gap-3 px-6 pt-5">
          <div>
            <DialogTitle className="font-display text-[20px] font-bold tracking-tight">Preços e passes</DialogTitle>
            <DialogDescription className="mt-1 text-[13px]">Os preços, os passes e o WhatsApp valem para as três réguas.</DialogDescription>
          </div>
          <button type="button" onClick={onClose} aria-label="Fechar" className="-mr-2 grid size-9 place-items-center rounded-lg text-muted-foreground outline-none hover:bg-muted focus-visible:anel-foco"><X size={18} /></button>
        </div>
        <div className="px-6 py-5" inert={gravando || undefined}>
          <div className="flex flex-col gap-5">
            <CamposDaConfig rc={rc} setRc={setRc} modalidades={modalidades} freepassTypes={freepassTypes} comEsgotado />
            <NumeroDasReguas valor={rc.zapCanal} onMuda={(v) => setRc((x) => ({ ...x, zapCanal: v }))} />
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-end gap-2.5 border-t border-border px-6 py-4">
          <p role="status" className="mr-auto text-[12.5px] text-red-700 dark:text-red-400">{tentou && lido.problema ? lido.problema : ''}</p>
          <button type="button" onClick={onClose} className={BOTAO_CONTORNO}>Cancelar</button>
          <button type="button" onClick={salvar} aria-disabled={gravando || undefined} className={BOTAO_CHEIO}>{gravando ? 'Salvando…' : 'Salvar'}</button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function PontoDaEtapa({ e, ultimo }) {
  return (
    <li className="relative flex min-w-0 flex-1 flex-col items-start">
      {!ultimo && <span className="absolute left-4 right-0 top-4 h-px bg-slate-200 dark:bg-white/[0.08]" aria-hidden="true" />}
      <IconeDaEtapa tipo={e.tipo} />
      <span className="num mt-1.5 text-[12px] font-semibold text-foreground">{quandoCurto(e)}</span>
      <span className="mt-0.5 pr-3 text-[12px] leading-snug text-muted-foreground">{e.titulo}</span>
    </li>
  );
}

// A confirmação antes de ligar: a partir daí a régua manda mensagem de
// verdade aos leads. Desligar não pergunta.
function LigarReguaDialogo({ regua, ajustes, config, gravando, onConfirmar, onClose }) {
  const r = regua ? rascunhoDaRegua(regua) : null;
  const temLigacao = Boolean(r?.etapas.some((e) => e.tipo === 'tarefa'));
  const temPasse = Boolean(r?.etapas.some((e) => e.tipo === 'passe'));
  return (
    <Dialog open={Boolean(regua)} onOpenChange={(v) => { if (!v && !gravando) onClose(); }}>
      <DialogContent showCloseButton={false} overlayClassName="z-[130] bg-ink-950/35" className="z-[130] w-full gap-0 border-border bg-white p-0 dark:bg-ink-900 sm:max-w-[480px]">
        {r && (
          <div className="flex flex-col gap-3 px-6 py-5">
            <DialogTitle className="font-display text-[19px] font-bold tracking-tight">Ligar “{r.nome}”?</DialogTitle>
            <DialogDescription className="text-[13.5px] text-muted-foreground">
              A partir de agora ela manda mensagem de verdade aos leads que entrarem daqui para frente. Quem entrou antes de ligar fica de fora.
            </DialogDescription>
            <ul className="flex flex-col gap-1.5 text-[13px] text-muted-foreground">
              <li>Sai {saiPor(config)}, uma por vez, {janelaTexto(ajustes)}.</li>
              <li>Para sozinha quando o lead responde, marca, matricula ou pede para sair.</li>
              {temPasse && <li>Quem responde QUERO à oferta de passe ganha a tarefa de liberar o passe na Meta do consultor do lead.</li>}
              {temLigacao && <li>A ligação vira uma tarefa na Meta diária do consultor do lead, no dia da etapa.</li>}
              <li>Cada mensagem aparece na aba Enviadas e na linha do tempo da ficha, e dá para desligar quando quiser.</li>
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

function CartaoDaRegua({ regua, onAbrir, onAlternar, gravando, tela }) {
  const r = rascunhoDaRegua(regua);
  const ligada = regua.ligada === true;
  return (
    <section className={CARTAO} aria-labelledby={`regua-${r.id}`}>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-border px-5 py-3.5">
        <Switch
          checked={ligada}
          onCheckedChange={onAlternar}
          aria-disabled={gravando || undefined}
          aria-label={ligada ? `${r.nome}: ligada. Desligar.` : `${r.nome}: desligada. Ligar.`}
        />
        <IconeDaRegua id={r.id} />
        <button type="button" onClick={onAbrir} className="min-w-0 flex-1 rounded-md text-left outline-none focus-visible:anel-foco">
          <span id={`regua-${r.id}`} className="block text-[15px] font-semibold text-foreground hover:text-brand-700 dark:hover:text-brand-300">{r.nome}</span>
          <span className="mt-0.5 block text-[13px] text-muted-foreground">{entraTexto(r)}</span>
        </button>
        <CanalPill canal="zap" />
        <span className={cn('w-[96px] shrink-0 text-right text-[12.5px]', ligada ? 'font-semibold text-emerald-700 dark:text-emerald-400' : 'text-muted-foreground')}>{ligada ? 'Ligada' : 'Desligada'}</span>
      </div>
      <div className="px-5 py-4">
        <p className="mb-3 text-[12.5px] text-muted-foreground">{resumoDaRegua(r)} Para sozinha quando o lead responde, marca aula ou matricula.</p>
        <ol className="flex" aria-label="Etapas">
          {r.etapas.map((e, i) => <PontoDaEtapa key={e.id} e={e} ultimo={i === r.etapas.length - 1} />)}
        </ol>
      </div>
      <ResultadosDaRegua
        numeros={tela.dados?.resultados?.[r.id] || null}
        dias={tela.dados?.dias}
        temPasse={r.etapas.some((e) => e.tipo === 'passe')}
        carregando={tela.carregando}
        erro={tela.erro}
      />
    </section>
  );
}

function Faixa({ ajustes, config, onConfig }) {
  return (
    <div className="flex flex-wrap items-start gap-4 rounded-2xl bg-brand-50/70 px-5 py-4 text-brand-950 dark:bg-brand-500/10 dark:text-brand-100">
      <Sparkles className="mt-0.5 size-5 shrink-0 text-brand-600 dark:text-brand-300" aria-hidden="true" />
      <div className="min-w-0 flex-1">
        <p className="font-display text-[15px] font-bold">Réguas de follow-up</p>
        <p className="mt-0.5 max-w-[78ch] text-[13px]">Poucas mensagens, cada uma com um motivo e dois horários livres da Grade. A mensagem sai {saiPor(config)}{config?.zapCanalId ? '' : ', e a resposta cai com o consultor dele'}. Quando o lead responde, a régua para.</p>
        <button type="button" onClick={onConfig} className="mt-2 inline-flex items-center gap-1.5 rounded-md text-[13px] font-semibold text-brand-700 underline-offset-2 outline-none hover:underline focus-visible:anel-foco dark:text-brand-300">
          <Settings2 className="size-4" aria-hidden="true" />Preços e passes
        </button>
      </div>
      <ul className="flex flex-col gap-1 text-[12.5px]">
        <li className="flex items-center gap-1.5"><CircleCheck className="size-3.5 text-brand-600 dark:text-brand-300" aria-hidden="true" />Uma régua por lead de cada vez</li>
        <li className="flex items-center gap-1.5"><CircleCheck className="size-3.5 text-brand-600 dark:text-brand-300" aria-hidden="true" />No máximo 1 mensagem automática por dia</li>
        <li className="flex items-center gap-1.5"><CircleCheck className="size-3.5 text-brand-600 dark:text-brand-300" aria-hidden="true" />{maiuscula(janelaTexto(ajustes))}</li>
      </ul>
    </div>
  );
}

export function ReguasLeads({ db, appUser, ajustes, funnels = [], academia = '', hoje, ativo = true }) {
  const { modalities, freepassTypes } = useGeneralConfig();
  const modalidades = useMemo(() => ordemDasModalidades(modalities), [modalities]);
  const { reguas, config, pronto, erro } = useReguas({ db, ativo });
  const toast = useToast();
  const [editor, setEditor] = useState(null);
  const [configAberta, setConfigAberta] = useState(0);
  const [trazendo, setTrazendo] = useState(null);
  const [ligar, setLigar] = useState(null);
  const [gravando, setGravando] = useState(null);
  const [versao, setVersao] = useState(0);
  const [tirados, setTirados] = useState(() => new Set());
  const porId = useMemo(() => new Map(reguas.map((r) => [r.id, r])), [reguas]);
  const lista = REGUA_IDS.filter((id) => porId.has(id));
  const faltam = REGUA_IDS.filter((id) => !porId.has(id));
  const primeiraVez = pronto && !config.comecou && lista.length === 0;
  const tela = useTelaDasReguas({ ativo: ativo && pronto && !primeiraVez, versao });
  const dadosDaLista = useMemo(() => {
    if (!tela.dados) return null;
    const linhas = (tela.dados.linhas || []).filter((l) => !tirados.has(l.leadId));
    return { ...tela.dados, linhas, total: Math.max(0, (tela.dados.total ?? 0) - ((tela.dados.linhas || []).length - linhas.length)) };
  }, [tela.dados, tirados]);

  const tirar = async (linha) => {
    try {
      await tirarDaRegua(linha.leadId);
      toast.success(`${linha.nome} saiu da régua.`);
      setTirados((x) => new Set(x).add(linha.leadId));
    } catch (e) {
      console.error('mensagens: tirar da régua', e?.code);
      if (e?.code === 'ja_saiu') { toast.error(e.message); setVersao((n) => n + 1); return; }
      toast.error(e?.message || 'Não deu para tirar da régua. Tente de novo.');
      throw e;
    }
  };

  const trazer = async (id) => {
    if (trazendo) return;
    setTrazendo(id);
    try {
      await trazerRegua({ db, appUser, id });
      toast.success(`“${reguaDe(id).nome}” voltou para a lista, desligada.`);
    } catch (e) {
      console.error('mensagens: trazer régua', e);
      toast.error(e?.code === 'existe' ? e.message : 'Não deu para trazer a régua. Tente de novo.');
    } finally {
      setTrazendo(null);
    }
  };

  const gravarLigada = async (regua, ligada) => {
    if (gravando) return;
    const nome = rascunhoDaRegua(regua).nome;
    setGravando(regua.id);
    try {
      await ligarRegua({ db, appUser, id: regua.id, ligada, ajustes });
      toast.success(ligada ? `“${nome}” ligada.` : `“${nome}” desligada.`);
      setLigar(null);
    } catch (e) {
      console.error('mensagens: ligar régua', e);
      toast.error(e?.code === 'invalido' || e?.code === 'sumiu' ? e.message : 'Não deu para gravar. Tente de novo.');
    } finally {
      setGravando(null);
    }
  };
  const alternar = (regua) => (regua.ligada === true ? gravarLigada(regua, false) : setLigar(regua));

  if (erro) {
    return <p className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-[13px] text-rose-800 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-200" role="alert"><Info className="mt-0.5 size-4 shrink-0" aria-hidden="true" />Não deu para ler as réguas. Recarregue a página.</p>;
  }
  if (!pronto) return <p className="py-10 text-center text-[14px] text-muted-foreground" role="status">Carregando as réguas…</p>;
  if (primeiraVez) return <PrimeiraVez db={db} appUser={appUser} config={config} modalidades={modalidades} freepassTypes={freepassTypes} />;

  return (
    <div className="flex flex-col gap-4">
      <Faixa ajustes={ajustes} config={config} onConfig={() => setConfigAberta((n) => n + 1)} />
      {lista.map((id) => (
        <CartaoDaRegua
          key={id}
          regua={porId.get(id)}
          gravando={gravando === id}
          onAlternar={() => alternar(porId.get(id))}
          onAbrir={() => setEditor({ id, n: Date.now() })}
          tela={tela}
        />
      ))}
      <LigarReguaDialogo regua={ligar} ajustes={ajustes} config={config} gravando={gravando === ligar?.id} onClose={() => setLigar(null)} onConfirmar={() => gravarLigada(ligar, true)} />
      {faltam.length > 0 && (
        <ul className="flex flex-col gap-2">
          {faltam.map((id) => (
            <li key={id} className="flex flex-wrap items-center gap-3 rounded-2xl border border-dashed border-border px-5 py-3">
              <IconeDaRegua id={id} className="size-8 opacity-70" />
              <span className="min-w-0 flex-1 text-[13.5px]">
                <b className="font-semibold">{reguaDe(id).nome}</b>
                <span className="text-muted-foreground"> ficou de fora.</span>
              </span>
              <button type="button" onClick={() => trazer(id)} aria-disabled={Boolean(trazendo) || undefined} className={cn(BOTAO_CONTORNO, 'h-9')}>
                <Plus className="size-4" aria-hidden="true" />{trazendo === id ? 'Trazendo…' : 'Trazer'}
              </button>
            </li>
          ))}
        </ul>
      )}

      {lista.length > 0 && (
        <NaReguaAgora dados={dadosDaLista} carregando={tela.carregando} erro={tela.erro} onReler={() => setVersao((n) => n + 1)} onTirar={tirar} />
      )}

      {configAberta > 0 && (
        <ConfigDialogo key={configAberta} open onClose={() => setConfigAberta(0)} db={db} appUser={appUser} config={config} modalidades={modalidades} freepassTypes={freepassTypes} />
      )}
      {editor && porId.has(editor.id) && (
        <ReguaEditor
          key={editor.n}
          open
          onClose={() => setEditor(null)}
          db={db}
          appUser={appUser}
          regua={porId.get(editor.id)}
          ajustes={ajustes}
          config={config}
          funnels={funnels}
          modalidades={modalidades}
          freepassTypes={freepassTypes}
          academia={academia}
          hoje={hoje}
        />
      )}
    </div>
  );
}

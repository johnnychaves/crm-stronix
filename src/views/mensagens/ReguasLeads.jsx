// A aba Leads das Automações: as réguas de follow-up para quem faltou à aula
// experimental, quem veio e não fechou e quem cadastrou e não agendou
// (proposta aprovada pelo Johnny em 21/12/2026:
// https://claude.ai/artifact/R8vqeZHtkoBAF4qnLkPeXC). A academia escolhe as
// réguas, escreve os preços, o freepass de cada modalidade e o limite de
// passes, revisa os textos e liga cada régua. Os números de 30 dias e a lista
// "Na régua agora" ficam em ReguasAcompanhamento.jsx.
import { useEffect, useMemo, useState } from 'react';
import { Check, Plus, Ticket, WalletCards } from 'lucide-react';
import { Button } from '../../components/gestao/button.jsx';
import { Input } from '../../components/gestao/input.jsx';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../../components/gestao/select.jsx';
import { Switch } from '../../components/gestao/switch.jsx';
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
import { CampoCurto, Dica, GavetaDoCrm, PeDaGaveta, Pergunta, Quadro, Rotulado, Segmento } from '../crm/pecas.jsx';
import { FOCO } from '../financeiro/aparencia.js';
import { Aviso } from '../financeiro/pecas.jsx';
import { DA_ETAPA, IconeDaEtapa, IconeDaRegua } from './reguaPartes.jsx';
import { ReguaEditor } from './ReguaEditor.jsx';
import { NaReguaAgora, ResultadosDaRegua } from './ReguasAcompanhamento.jsx';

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
const saiPorTexto = (config) => (config?.zapCanalId ? `pelo número ${config.zapCanalNome || 'WhatsApp'} do Stronizap` : 'na conversa do lead no Stronizap');

const LISTA = 'w-full min-w-0 rounded-xl text-[15px] data-[size=default]:h-10';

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
    <Rotulado rotulo="WhatsApp das réguas" dica="Por qual número do Stronizap as mensagens das réguas saem. Os números são os conectados no Stronizap.">
      <Select value={valor?.id || CONVERSA} onValueChange={(v) => {
        if (v === CONVERSA) { onMuda(null); return; }
        const c = canais.find((x) => x.id === v);
        if (c) onMuda({ id: c.id, nome: String(c.nome || 'WhatsApp').slice(0, 60) });
      }}>
        <SelectTrigger aria-label="WhatsApp das réguas" className={LISTA}><SelectValue /></SelectTrigger>
        <SelectContent>
          <SelectItem value={CONVERSA}>Número da conversa do lead</SelectItem>
          {canais.map((c) => {
            const tel = telefoneTexto(c.telefone);
            const sit = situacaoDoCanal(c);
            return <SelectItem key={c.id} value={c.id}>{c.nome || 'WhatsApp'}{tel ? `, ${tel}` : ''}{sit.tom === 'ok' ? '' : ` (${sit.texto.toLowerCase()})`}</SelectItem>;
          })}
          {foraDaLista && <SelectItem value={valor.id}>{valor.nome}{lista.canais ? ' (não existe mais)' : ''}</SelectItem>}
        </SelectContent>
      </Select>
      <p className="text-[13px] leading-[18px] text-muted-foreground">{resumo.texto}</p>
      {resumo.aviso && <p className="text-[13px] leading-[18px] text-atencao-texto">{resumo.aviso}</p>}
      {lista.erro && <p className="text-[13px] leading-[18px] text-atencao-texto">Não deu para ler os números do Stronizap. {lista.erro}</p>}
    </Rotulado>
  );
}

// O freepass que as réguas oferecem numa modalidade: um dos freepass ativos
// dela, ou o padrão (que segue o que estiver marcado em Contratos).
function EscolhaDoPasse({ modalidade, freepassTypes, valor, onMuda }) {
  const opcoes = passesDaModalidade(freepassTypes, modalidade.id);
  const padrao = passeDaModalidade(freepassTypes, modalidade.id);
  if (!opcoes.length) return <p className="flex items-center gap-1.5 text-[14px] text-atencao-texto"><Ticket className="size-4 shrink-0" aria-hidden="true" />Sem freepass nesta modalidade</p>;
  const escolhido = opcoes.some((t) => t.id === valor) ? valor : PADRAO;
  return (
    <Select value={escolhido} onValueChange={(v) => onMuda(v === PADRAO ? '' : v)}>
      <SelectTrigger aria-label={`Freepass oferecido, ${modalidade.name}`} className={LISTA}><SelectValue /></SelectTrigger>
      <SelectContent>
        <SelectItem value={PADRAO}>{padrao ? `Padrão: ${padrao.name}, ${tamanhoDoPasse(padrao)}` : 'Padrão da modalidade (nenhum)'}</SelectItem>
        {opcoes.map((t) => <SelectItem key={t.id} value={t.id}>{t.name}, {tamanhoDoPasse(t)}</SelectItem>)}
      </SelectContent>
    </Select>
  );
}

// Os campos dos preços e dos passes, na primeira vez e na gaveta "Preços e
// passes". O passe de cada modalidade é o escolhido aqui ou, sem escolha, o
// freepass padrão dela.
function CamposDaConfig({ rc, setRc, modalidades, freepassTypes, comEsgotado = false }) {
  return (
    <>
      <Rotulado
        rotulo="Preço e passe de cada modalidade"
        dica={(
          <>
            <p>O preço é o &quot;a partir de&quot; e entra nas mensagens como [preco_a_partir]. Modalidade sem preço não recebe as mensagens que falam de valor.</p>
            <p>O passe é o freepass que a oferta dá ao lead daquela modalidade. Sem escolha, vale o padrão marcado em Configurações, Planos; sem nenhum, a oferta de passe pula o lead.</p>
          </>
        )}
      >
        {modalidades.length ? (
          <ul>
            {modalidades.map((m) => (
              <li key={m.id} className="border-b border-border py-3 last:border-b-0">
                <div className="flex items-center justify-between gap-4">
                  <span className="min-w-0 truncate text-[15px] font-medium">{m.name}</span>
                  <label className="flex items-center gap-2 text-[14px] text-muted-foreground">
                    R$
                    <Input inputMode="decimal" autoComplete="off" value={rc.precos[m.id] ?? ''} placeholder="Sem preço" aria-label={`Preço a partir de, ${m.name}`}
                      onChange={(e) => setRc((x) => ({ ...x, precos: { ...x.precos, [m.id]: e.target.value } }))}
                      className="h-9 w-[104px] rounded-xl px-3 text-[15px] text-foreground tabular-nums pointer-coarse:h-11 md:text-[15px]" />
                    por mês
                  </label>
                </div>
                <div className="mt-2"><EscolhaDoPasse modalidade={m} freepassTypes={freepassTypes} valor={rc.passes?.[m.id] || ''} onMuda={(v) => setRc((x) => ({ ...x, passes: { ...x.passes, [m.id]: v } }))} /></div>
              </li>
            ))}
          </ul>
        ) : <p className="text-[14px] text-muted-foreground">Nenhuma modalidade cadastrada. Cadastre em Configurações, Modalidades e unidades.</p>}
      </Rotulado>
      <Rotulado rotulo="Passes livres por semana" dica="Quantos passes as réguas oferecem por semana, somando todas. A mensagem diz esse número, então a escassez é verdadeira.">
        <label className="flex items-center gap-2.5 text-[15px]">
          <CampoCurto type="number" min={1} max={PASSES_SEMANA_MAX} value={rc.passesSemana} aria-label="Passes livres por semana" onChange={(e) => setRc((x) => ({ ...x, passesSemana: e.target.value }))} />
          por semana
        </label>
      </Rotulado>
      {comEsgotado && (
        <Rotulado rotulo="Quando os passes da semana acabam" nota={rc.passeEsgotado === 'pular' ? 'O lead segue para a próxima etapa da régua, sem a oferta.' : 'A régua do lead para na oferta e continua na segunda-feira, quando os passes voltam.'}>
          <Segmento rotulo="Quando os passes acabam" valor={rc.passeEsgotado} onValor={(v) => setRc((x) => ({ ...x, passeEsgotado: v }))} opcoes={[['pular', 'Pular a oferta'], ['esperar', 'Esperar a próxima semana']]} />
        </Rotulado>
      )}
    </>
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

  const falta = tentou ? lido.problema || (!marcadas.length && 'Marque ao menos uma régua.') : null;
  return (
    <section aria-labelledby="reguas-comecar">
      <h2 id="reguas-comecar" className="text-[22px] leading-7 font-bold tracking-tight">Traga de volta o lead que esfriou</h2>
      <p className="mt-1 max-w-[64ch] text-[15px] leading-[22px] text-muted-foreground">Poucas mensagens no WhatsApp, uma ligação na Meta diária e uma oferta de passe livre. Param sozinhas quando o lead responde, marca aula ou matricula.</p>
      <div className="mt-6 grid gap-x-12 gap-y-8 @3xl:grid-cols-2" inert={gravando || undefined}>
        <div>
          <h3 className="text-[14px] font-semibold">Quais réguas usar</h3>
          <Quadro as="ul" className="mt-2 px-2 py-2">
            {REGUA_IDS.map((id) => {
              const r = reguaDoModelo(id);
              const on = marcadas.includes(id);
              return (
                <li key={id}>
                  <button type="button" role="checkbox" aria-checked={on} onClick={() => alternar(id)} className={cn('flex w-full items-center gap-3 rounded-2xl px-3 py-2.5 text-left hover:bg-foreground/[.05] focus-visible:ring-inset', FOCO)}>
                    <IconeDaRegua id={id} />
                    <span className="min-w-0 flex-1"><span className="block text-[15px] leading-5 font-medium">{r.nome}</span><span className="block text-[13px] leading-[18px] text-muted-foreground">{resumoDaRegua(r)}</span></span>
                    <span aria-hidden="true" className={cn('grid size-[22px] shrink-0 place-items-center rounded-full border-[1.5px] border-foreground/25', on && 'border-transparent bg-primary text-primary-foreground')}>{on && <Check className="size-3.5" strokeWidth={3} />}</span>
                  </button>
                </li>
              );
            })}
          </Quadro>
          <p className="mt-2 text-[13px] text-muted-foreground">Todas entram desligadas, para você revisar os textos.</p>
        </div>
        <div className="flex min-w-0 flex-col gap-7"><CamposDaConfig rc={rc} setRc={setRc} modalidades={modalidades} freepassTypes={freepassTypes} /></div>
      </div>
      <div className="mt-6 flex flex-wrap items-center justify-end gap-3">
        <p role="status" className="text-[14px] text-grave-texto">{falta || ''}</p>
        <Button type="button" size="lg" aria-disabled={gravando || undefined} onClick={criar}>{gravando ? 'Criando…' : marcadas.length === 1 ? 'Criar a régua' : 'Criar as réguas'}</Button>
      </div>
    </section>
  );
}

function ConfigGaveta({ onClose, db, appUser, ajustes, config, modalidades, freepassTypes }) {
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
    <GavetaDoCrm
      titulo="Preços e passes" sub="Valem para as três réguas." rascunho gravando={gravando} onFechar={onClose}
      pe={<PeDaGaveta aviso={tentou && lido.problema ? lido.problema : ''} erro botao="Salvar" gravando={gravando} onCancelar={onClose} onSalvar={salvar} />}
    >
      <CamposDaConfig rc={rc} setRc={setRc} modalidades={modalidades} freepassTypes={freepassTypes} comEsgotado />
      <NumeroDasReguas valor={rc.zapCanal} onMuda={(v) => setRc((x) => ({ ...x, zapCanal: v }))} />
      <p className="text-[13px] leading-[18px] text-muted-foreground">Uma régua por lead de cada vez, no máximo 1 mensagem automática por dia, {janelaTexto(ajustes)}.</p>
    </GavetaDoCrm>
  );
}

// O caminho da régua: um ícone por etapa, com o quando embaixo. O nome de cada
// etapa aparece com o mouse em cima e no editor.
function Caminho({ etapas }) {
  return (
    <ol className="flex" aria-label="Etapas">
      {etapas.map((e, i) => (
        <li key={e.id} title={`${e.titulo}: ${DA_ETAPA[e.tipo]?.nome}`} className="relative min-w-0 flex-1">
          {i < etapas.length - 1 && <span aria-hidden="true" className="absolute top-4 right-0 left-8 h-px bg-foreground/15" />}
          <IconeDaEtapa tipo={e.tipo} />
          <span className="mt-1 block text-[13px] leading-4 text-muted-foreground tabular-nums">{quandoCurto(e)}</span>
          <span className="sr-only">{e.titulo}, {DA_ETAPA[e.tipo]?.nome}</span>
        </li>
      ))}
    </ol>
  );
}

function QuadroDaRegua({ regua, onAbrir, onAlternar, gravando, tela }) {
  const r = rascunhoDaRegua(regua);
  const ligada = regua.ligada === true;
  return (
    <Quadro aria-labelledby={`regua-${r.id}`} className="flex flex-col gap-4 p-5">
      <div className="flex items-center gap-3">
        <IconeDaRegua id={r.id} />
        <button type="button" onClick={onAbrir} className={cn('min-w-0 flex-1 rounded-lg text-left hover:underline pointer-coarse:min-h-11', FOCO)}>
          <span id={`regua-${r.id}`} className="block text-[16px] leading-5 font-semibold tracking-tight">{r.nome}</span>
        </button>
        <Switch
          checked={ligada} onCheckedChange={onAlternar} aria-disabled={gravando || undefined}
          aria-label={ligada ? `${r.nome}: ligada. Desligar.` : `${r.nome}: desligada. Ligar.`}
        />
      </div>
      <p className="text-[14px] leading-5 text-muted-foreground">{entraTexto(r)}</p>
      <Caminho etapas={r.etapas} />
      <ResultadosDaRegua numeros={tela.dados?.resultados?.[r.id] || null} dias={tela.dados?.dias} temPasse={r.etapas.some((e) => e.tipo === 'passe')} carregando={tela.carregando} erro={tela.erro} />
    </Quadro>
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

  if (erro) return <Aviso erro>Não deu para ler as réguas. Recarregue a página.</Aviso>;
  if (!pronto) return <Aviso>Carregando as réguas…</Aviso>;
  if (primeiraVez) return <PrimeiraVez db={db} appUser={appUser} config={config} modalidades={modalidades} freepassTypes={freepassTypes} />;

  const aLigar = ligar ? rascunhoDaRegua(ligar) : null;
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <p className="min-w-0 flex-1 basis-[300px] text-[15px] leading-[22px] text-muted-foreground">
          A mensagem sai {saiPor(config)}. Quando o lead responde, a régua para.
          <Dica sobre="réguas de follow-up">Poucas mensagens, cada uma com um motivo e dois horários livres da Grade. A régua para sozinha quando o lead responde, marca aula, matricula ou pede para sair. A resposta cai com o consultor dele.</Dica>
        </p>
        <Button type="button" variant="secondary" size="lg" onClick={() => setConfigAberta((n) => n + 1)}><WalletCards data-icon="inline-start" aria-hidden="true" />Preços e passes</Button>
      </div>
      <div className={cn('grid gap-3', lista.length > 1 && '@3xl:grid-cols-2', lista.length > 2 && '@5xl:grid-cols-3')}>
        {lista.map((id) => (
          <QuadroDaRegua key={id} regua={porId.get(id)} gravando={gravando === id} onAlternar={() => alternar(porId.get(id))} onAbrir={() => setEditor({ id, n: Date.now() })} tela={tela} />
        ))}
      </div>
      {faltam.length > 0 && (
        <ul className="flex flex-wrap gap-2">
          {faltam.map((id) => (
            <li key={id}>
              <Button type="button" variant="outline" size="lg" aria-disabled={Boolean(trazendo) || undefined} onClick={() => trazer(id)}><Plus data-icon="inline-start" aria-hidden="true" />{trazendo === id ? 'Trazendo…' : `Trazer “${reguaDe(id).nome}”`}</Button>
            </li>
          ))}
        </ul>
      )}
      {lista.length > 0 && <NaReguaAgora dados={dadosDaLista} carregando={tela.carregando} erro={tela.erro} onReler={() => setVersao((n) => n + 1)} onTirar={tirar} />}

      <Pergunta
        aberta={Boolean(aLigar)} titulo={`Ligar “${aLigar?.nome}”?`}
        frase="A partir de agora ela manda mensagem de verdade aos leads que entrarem daqui para frente. Quem entrou antes de ligar fica de fora."
        pontos={[
          `Sai ${saiPorTexto(config)}, uma por vez, ${janelaTexto(ajustes)}.`,
          'Para sozinha quando o lead responde, marca, matricula ou pede para sair.',
          aLigar?.etapas.some((e) => e.tipo === 'passe') && 'Quem responde QUERO à oferta de passe ganha a tarefa de liberar o passe na Meta do consultor do lead.',
          aLigar?.etapas.some((e) => e.tipo === 'tarefa') && 'A ligação vira uma tarefa na Meta diária do consultor do lead, no dia da etapa.',
          'Cada mensagem aparece em Enviadas e na linha do tempo da ficha, e dá para desligar quando quiser.',
        ]}
        botao="Ligar" fazendo="Ligando…" gravando={Boolean(ligar) && gravando === ligar?.id}
        onConfirmar={() => gravarLigada(ligar, true)} onFechar={() => setLigar(null)}
      />
      {configAberta > 0 && (
        <ConfigGaveta key={configAberta} onClose={() => setConfigAberta(0)} db={db} appUser={appUser} ajustes={ajustes} config={config} modalidades={modalidades} freepassTypes={freepassTypes} />
      )}
      {editor && porId.has(editor.id) && (
        <ReguaEditor
          key={editor.n} onClose={() => setEditor(null)} db={db} appUser={appUser} regua={porId.get(editor.id)}
          ajustes={ajustes} config={config} funnels={funnels} modalidades={modalidades} freepassTypes={freepassTypes} academia={academia} hoje={hoje}
        />
      )}
    </>
  );
}

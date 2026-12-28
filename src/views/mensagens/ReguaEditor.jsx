// O editor de uma régua de leads, numa gaveta: o nome, quem entra, as etapas
// (uma aberta de cada vez) e quando para, com a etapa aberta como ela chega ao
// lado. Grava pelo reguasWrites.js; salvar não liga nem desliga a régua (quem
// liga é o Switch da lista). As etapas são postas na ordem do tempo ao salvar e
// ao trocar a etapa aberta, nunca enquanto a pessoa digita.
import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, ChevronUp, Plus, Target, Trash2 } from 'lucide-react';
import { Button } from '../../components/gestao/button.jsx';
import { Input } from '../../components/gestao/input.jsx';
import { cn } from '../../lib/utils.js';
import { useToast } from '../../contexts/ToastContext.jsx';
import { isClientFunnel } from '../../lib/crm/scope.js';
import {
  DIAS_MAX, ETAPAS_MAX, HORAS_MAX, NOME_MAX, TAREFA_MAX, TEXTO_MAX, TITULO_MAX, VALIDADE_MAX, VARIAVEIS_DA_ETAPA, VARIAVEIS_DA_REGUA,
  entraTexto, etapaNova, ordenarEtapas, passeDaModalidade, preencherRegua, problemaDaRegua, quandoDaEtapa, rascunhoDaRegua,
  reguaDe, resumoDaRegua, tamanhoDoPasse, trocarTipo, trocarUnidade, valoresDeExemplo,
} from '../../lib/mensagens/reguas.js';
import { salvarRegua } from '../../lib/mensagens/reguasWrites.js';
import { AREA, CAMPO } from '../crm/aparencia.js';
import { CampoCurto, Dica, Erro, GavetaDoCrm, LinhaDaChave, Marca, PeDaGaveta, Quadro, Rotulado, Segmento } from '../crm/pecas.jsx';
import { FOCO } from '../financeiro/aparencia.js';
import { Conversa, Variaveis, porNoTexto } from './partes.jsx';
import { IconeDaEtapa } from './reguaPartes.jsx';

const TIPOS = [['zap', 'WhatsApp'], ['tarefa', 'Ligação'], ['passe', 'Passe livre']];
const DICA_DO_TIPO = {
  zap: 'Mensagem automática: sai sozinha pelo WhatsApp.',
  tarefa: 'A ligação entra na Meta diária do consultor do lead nesse dia, como "Contato hoje". Se o lead já tem contato para hoje, atrasado ou visita e aula marcadas, fica o que já estava.',
  passe: 'Mensagem com um passe de verdade, com limite por semana.',
};
const PARADAS_FIXAS = 'O lead respondeu no WhatsApp, marcou aula ou visita, matriculou, foi para Perda ou respondeu SAIR.';

const linhaDoTexto = (e) => String(e.texto || '').split('\n')[0];

function EtapaFechada({ e, i, base, comErro, onAbrir }) {
  return (
    <li className="border-b border-border last:border-b-0">
      <button type="button" onClick={onAbrir} aria-expanded={false} className={cn('flex min-h-[60px] w-full items-center gap-3 rounded-2xl py-2 text-left', FOCO)}>
        <IconeDaEtapa tipo={e.tipo} />
        <span className="min-w-0 flex-1">
          <span className="block text-[15px] leading-5 font-medium"><span className="text-muted-foreground tabular-nums">{i + 1}.</span> {e.titulo || 'Sem nome'}</span>
          <span className={cn('block truncate text-[13px] leading-[18px]', comErro ? 'text-grave-texto' : 'text-muted-foreground')}>{quandoDaEtapa(e, base)}. {linhaDoTexto(e) || 'Sem texto'}</span>
        </span>
        <ChevronDown className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
      </button>
    </li>
  );
}

function Passe({ e, config, modalidades, freepassTypes, numero, onMuda }) {
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-2 text-[15px]">
        A oferta vale por
        <CampoCurto type="number" min={1} max={VALIDADE_MAX} value={e.validadeDias ?? ''} aria-label="Dias que a oferta vale" onChange={(ev) => onMuda({ ...e, validadeDias: numero(ev.target.value) })} />
        {e.validadeDias === 1 ? 'dia' : 'dias'}
        <Dica sobre="oferta de passe">
          <p>Na mensagem, [validade_oferta] é o dia da semana em que ela vence.</p>
          <p>Quem responde QUERO até o dia em que a oferta vence ganha a tarefa de liberar o passe na Meta do consultor do lead, que lança o freepass pela ficha e marca o primeiro treino. Só recebe quem nunca teve freepass na modalidade e não está com um correndo.</p>
        </Dica>
      </div>
      <div className="text-[14px] leading-6">
        <p className="flex items-center gap-0.5"><b className="font-semibold tabular-nums">{config.passesSemana}</b>&nbsp;passes por semana
          <Dica sobre="limite de passes">Somando as três réguas, contados pelos QUERO da semana. Muda em &quot;Preços e passes&quot;, na aba Leads, onde se escolhe também o freepass de cada modalidade. Sem escolha, vale o freepass padrão da modalidade (Configurações, Planos).</Dica>
        </p>
        {modalidades.length ? modalidades.map((m) => {
          const p = passeDaModalidade(freepassTypes, m.id, config.passes);
          return <p key={m.id} className="text-muted-foreground">{m.name}: {p ? `${p.name} (${tamanhoDoPasse(p)})` : <span className="text-atencao-texto">sem freepass, a oferta pula o lead</span>}</p>;
        }) : <p className="text-muted-foreground">Nenhuma modalidade cadastrada.</p>}
      </div>
    </div>
  );
}

function EtapaAberta({ e, i, base, temOutroPasse, podeTirar, erro, config, modalidades, freepassTypes, onMuda, onTirar, onFechar }) {
  const textoRef = useRef(null);
  const tituloRef = useRef(null);
  useEffect(() => { tituloRef.current?.focus({ preventScroll: true }); }, []);
  const q = e.quando;
  const porHoras = base === 'aula' && e.tipo !== 'tarefa';
  const max = e.tipo === 'tarefa' ? TAREFA_MAX : TEXTO_MAX;
  const numero = (valor) => (valor === '' ? null : Number(valor));
  const quando = q.unidade === 'horas' ? 'Aula às 18:00 sai às 20:00. Se cair depois do horário de envio, essa mensagem não sai, porque ela fala do dia da aula.'
    : base === 'sem_resposta' ? 'Os dias contam da última mensagem da equipe que ficou sem resposta.' : 'Os dias contam do dia da aula.';

  return (
    <li className="flex flex-col gap-4 border-b border-border py-4 last:border-b-0">
      <div className="flex items-center gap-2">
        <span className="w-5 text-[15px] font-semibold text-muted-foreground tabular-nums">{i + 1}.</span>
        <Input ref={tituloRef} value={e.titulo} maxLength={TITULO_MAX} onChange={(ev) => onMuda({ ...e, titulo: ev.target.value })} aria-label="Nome da etapa" className={cn(CAMPO, 'flex-1 font-medium')} />
        {podeTirar && <Button type="button" variant="ghost" size="icon-lg" className="text-muted-foreground" aria-label="Tirar esta etapa" title="Tirar esta etapa" onClick={onTirar}><Trash2 /></Button>}
        <Button type="button" variant="ghost" size="icon-lg" className="text-muted-foreground" aria-label="Fechar a etapa" title="Fechar a etapa" onClick={onFechar}><ChevronUp /></Button>
      </div>

      <div className="flex flex-wrap items-center gap-x-1 gap-y-2">
        <Segmento rotulo="Tipo da etapa" valor={e.tipo} onValor={(id) => { if (id !== e.tipo) onMuda(trocarTipo(e, id)); }} opcoes={TIPOS.filter(([id]) => id !== 'passe' || !temOutroPasse || e.tipo === 'passe')} />
        <Dica sobre="tipo da etapa"><p>{DICA_DO_TIPO[e.tipo]}</p>{temOutroPasse && <p>A régua já tem uma oferta de passe livre, e só cabe uma.</p>}</Dica>
      </div>

      <div className="flex flex-wrap items-center gap-x-2 gap-y-2.5 text-[15px]">
        {porHoras && <Segmento rotulo="Quando" valor={q.unidade} onValor={(u) => onMuda(trocarUnidade(e, u))} opcoes={[['horas', 'Horas depois da aula'], ['dias', 'Dias depois']]} />}
        <CampoCurto type="number" min={1} max={q.unidade === 'horas' ? HORAS_MAX : DIAS_MAX} value={q.n ?? ''} aria-label={q.unidade === 'horas' ? 'Horas' : 'Dias'} onChange={(ev) => onMuda({ ...e, quando: { ...q, n: numero(ev.target.value) } })} />
        <span>
          {q.unidade === 'horas'
            ? `${q.n === 1 ? 'hora' : 'horas'} depois do horário da aula`
            : `${q.n === 1 ? 'dia' : 'dias'} ${base === 'sem_resposta' ? 'sem resposta' : 'depois'}${e.tipo === 'tarefa' ? '' : ', às'}`}
        </span>
        {q.unidade === 'dias' && e.tipo !== 'tarefa' && (
          <Input type="time" step={300} value={q.hora || ''} aria-label="Horário" onChange={(ev) => onMuda({ ...e, quando: { ...q, hora: ev.target.value || null } })} className="h-9 w-[108px] rounded-xl px-3 text-[15px] tabular-nums pointer-coarse:h-11 md:text-[15px] dark:scheme-dark" />
        )}
        <Dica sobre="quando a etapa sai">{quando}</Dica>
      </div>

      {e.tipo === 'passe' && <Passe e={e} config={config} modalidades={modalidades} freepassTypes={freepassTypes} numero={numero} onMuda={onMuda} />}

      {e.tipo === 'tarefa' ? (
        <Rotulado rotulo="O que o consultor vê na tarefa">
          <Input value={e.texto} maxLength={max} onChange={(ev) => onMuda({ ...e, texto: ev.target.value })} aria-label="Texto da tarefa" className={CAMPO} />
        </Rotulado>
      ) : (
        <Rotulado rotulo="Texto do WhatsApp" dica="[horario_1] e [horario_2] são os dois próximos horários livres de aula experimental da modalidade do lead, na Grade de horários, em dias diferentes. Sem dois horários livres, a mensagem não sai e aparece como pulada em Enviadas.">
          <textarea ref={textoRef} value={e.texto} maxLength={max} rows={7} onChange={(ev) => onMuda({ ...e, texto: ev.target.value })} aria-label="Texto do WhatsApp" className={AREA} />
          <div className="flex items-start justify-between gap-4">
            <Variaveis itens={(VARIAVEIS_DA_ETAPA[e.tipo] || []).map((id) => ({ id, rotulo: VARIAVEIS_DA_REGUA[id].rotulo }))} onPor={(id) => porNoTexto(textoRef.current, e.texto || '', id, (texto) => onMuda({ ...e, texto }))} />
            <span className="shrink-0 text-[13px] leading-6 text-muted-foreground tabular-nums">{(e.texto || '').length} de {max}</span>
          </div>
        </Rotulado>
      )}
      <Erro>{erro}</Erro>
    </li>
  );
}

function TarefaNaMeta({ texto }) {
  return (
    <div className="rounded-[22px] bg-muted p-5">
      <p className="flex items-center gap-1.5 text-[13px] font-medium text-muted-foreground"><Target className="size-4" aria-hidden="true" />Meta diária, Contato hoje</p>
      <p className="mt-2 text-[17px] font-semibold">Ligar para Bruna</p>
      <p className="mt-0.5 text-[14px] leading-5 text-muted-foreground">{texto || <span className="italic">Sem texto</span>}</p>
    </div>
  );
}

const funisDeLeads = (funnels) => (funnels || []).filter((f) => f?.id && !isClientFunnel(f));

export function ReguaEditor({ onClose, db, appUser, regua, ajustes, config, funnels = [], modalidades = [], freepassTypes = [], academia = '', hoje }) {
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

  const lado = (
    <div className="flex flex-col gap-3">
      {!etapaDaPrevia && <p className="rounded-[22px] bg-muted p-5 text-[14px] text-muted-foreground">Abra uma etapa para ver como chega.</p>}
      {etapaDaPrevia?.tipo === 'tarefa' && <TarefaNaMeta texto={etapaDaPrevia.texto} />}
      {etapaDaPrevia && etapaDaPrevia.tipo !== 'tarefa' && <Conversa texto={textoDaPrevia} academia={academia} hora="10:00" />}
      {etapaDaPrevia && (
        <p className="text-[13px] leading-[18px] text-muted-foreground">
          {etapaDaPrevia.tipo === 'tarefa' ? 'Na Meta diária do consultor do lead, no dia da etapa.' : `Etapa ${etapas.indexOf(etapaDaPrevia) + 1}, com dados de exemplo.`}
          {etapaDaPrevia.tipo !== 'tarefa' && (
            <Dica sobre="como a mensagem chega">
              <p>Sai na conversa em que o lead já falou com a academia, e a resposta cai com o consultor dele.</p>
              <p>Poucas mensagens e com motivo: mensagem demais sem resposta é o que mais faz o WhatsApp bloquear o número.</p>
            </Dica>
          )}
        </p>
      )}
      {faltaPreco && <p className="text-[13px] leading-[18px] text-atencao-texto">Falta o preço &quot;a partir de&quot;. Escreva em &quot;Preços e passes&quot;, na aba Leads; sem ele, a mensagem pula o lead daquela modalidade.</p>}
      {faltaPasse && <p className="text-[13px] leading-[18px] text-atencao-texto">Nenhuma modalidade tem freepass padrão. Cadastre em Configurações, Planos; sem ele, a oferta pula o lead.</p>}
    </div>
  );

  return (
    <GavetaDoCrm
      larga rascunho gravando={gravando} onFechar={onClose} aoLado={lado}
      titulo={regua.nome || def?.nome} sub={`${regua.ligada === true ? 'Ligada' : 'Desligada'}. ${resumoDaRegua(r)}`}
      pe={(
        <PeDaGaveta
          aviso={tentou && problema ? problema.texto : regua.ligada === true ? 'Está ligada: o que mudar vale a partir da próxima rodada.' : 'Fica desligada. Para mandar, ligue a régua na lista.'}
          erro={Boolean(tentou && problema)} botao="Salvar" gravando={gravando} onCancelar={onClose} onSalvar={salvar}
        />
      )}
    >
      <Rotulado rotulo="Nome" htmlFor="regua-nome" erro={erroDe('nome')}>
        <Input id="regua-nome" value={r.nome} maxLength={NOME_MAX} onChange={(e) => muda({ nome: e.target.value })} aria-invalid={Boolean(erroDe('nome')) || undefined} className={CAMPO} />
      </Rotulado>

      <Rotulado rotulo="Quem entra" dica="Menor de idade recebe pelo responsável. Cliente e cliente de teste nunca entram. Se o lead já está em outra régua, esta toma o lugar." erro={erroDe('entrada')}>
        <p className="text-[15px] leading-[22px]">{entraTexto(r)}</p>
        <div className="flex flex-col gap-2 pt-1">
          {base === 'aula' && (
            <div className="flex flex-wrap gap-2" role="group" aria-label="Agendamentos que entram">
              <Marca on={r.entrada.aula} onClick={() => mudaEntrada({ aula: !r.entrada.aula })}>Aula experimental</Marca>
              <Marca on={r.entrada.visita} onClick={() => mudaEntrada({ visita: !r.entrada.visita })}>Visita</Marca>
            </div>
          )}
          <div className="flex flex-wrap gap-2" role="group" aria-label="Funis">
            <Marca on={!r.entrada.funis.length} onClick={() => mudaEntrada({ funis: [] })}>Todos os funis de leads</Marca>
            {funis.map((f) => <Marca key={f.id} on={r.entrada.funis.includes(f.id)} onClick={() => alternaFunil(f.id)}>{f.name || 'Funil sem nome'}</Marca>)}
            {funisSumidos.map((id) => <Marca key={id} on onClick={() => alternaFunil(id)}>Funil excluído</Marca>)}
          </div>
        </div>
      </Rotulado>

      <Rotulado rotulo="Etapas" dica={`${base === 'sem_resposta' ? 'Os dias contam da última mensagem sem resposta.' : 'Contando a partir da aula.'} No máximo uma mensagem automática por dia. Ficam na ordem do tempo.`} erro={erroDe('etapas') || (tentou && problema?.campo === 'etapa' && problema.etapaId !== aberta ? problema.texto : null)}>
        <Quadro as="ol" className="px-4 py-1">
          {etapas.map((e, i) => (e.id === aberta ? (
            <EtapaAberta key={e.id} e={e} i={i} base={base} temOutroPasse={temPasse(e.id)} podeTirar={etapas.length > 1}
              erro={erroDe('etapa', e.id)} config={config} modalidades={modalidades} freepassTypes={freepassTypes}
              onMuda={mudaEtapa} onTirar={() => tirar(e.id)} onFechar={() => abrir(null)} />
          ) : (
            <EtapaFechada key={e.id} e={e} i={i} base={base} comErro={Boolean(erroDe('etapa', e.id))} onAbrir={() => abrir(e.id)} />
          )))}
        </Quadro>
        {etapas.length < ETAPAS_MAX && <Button type="button" variant="ghost" size="lg" className="self-start" onClick={adicionar}><Plus data-icon="inline-start" aria-hidden="true" />Adicionar etapa</Button>}
      </Rotulado>

      <Rotulado rotulo="Quando para" dica="O que trava está sempre ligado. A régua nunca manda mensagem para quem já resolveu." erro={erroDe('paradas')}>
        <p className="text-[15px] leading-[22px]"><span className="text-muted-foreground">Sempre para quando:</span> {PARADAS_FIXAS}</p>
        <LinhaDaChave
          nome="Alguém da equipe falou com o lead" ligada={r.paradas.pausaEquipe} onMudar={(v) => muda({ paradas: { ...r.paradas, pausaEquipe: v } })}
          nota={base === 'sem_resposta' ? 'Mensagem da equipe no WhatsApp ou ligação registrada recomeça a contagem dos dias sem resposta.' : 'Mensagem da equipe no WhatsApp ou ligação registrada pausa a régua por 2 dias, para não atropelar a conversa.'}
        />
        <p className="pt-1 text-[14px] font-semibold">No fim da régua, sem resposta</p>
        <Segmento rotulo="No fim da régua, sem resposta" valor={r.paradas.fimSemResposta} onValor={(v) => muda({ paradas: { ...r.paradas, fimSemResposta: v } })} opcoes={[['deixar', 'Deixar como está'], ['perda', 'Mandar para Perda']]} />
        {r.paradas.fimSemResposta === 'perda' && <p className="text-[13px] text-muted-foreground">Com o motivo &quot;Sem resposta&quot;.</p>}
      </Rotulado>
    </GavetaDoCrm>
  );
}

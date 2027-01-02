// A Meta diária do Coordenador e a do Gestor (Johnny, 31/12/2026), só na STRONIX
// Gestão. O coordenador vê a academia inteira: quem quer cancelar, renovações,
// vencidos e a equipe. O gestor vê o mesmo, com o que só ele resolve na frente e
// os números da academia. As contas moram no metaCoordenacao.js e a leitura no
// useMetaDaCoordenacao; quem grava é o servidor.
import { useState } from 'react';
import { CalendarCheck, ChevronRight, HeartPulse, RefreshCcw, RotateCw, Users, UserX, UsersRound } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button } from '../../components/gestao/button.jsx';
import { LeadLink } from '../../components/nav/AppLink.jsx';
import { useGeneralConfig } from '../../contexts/GeneralConfigContext.jsx';
import { useToast } from '../../contexts/ToastContext.jsx';
import { useMetaDaCoordenacao } from '../../hooks/useMetaDaCoordenacao.js';
import { useMetaDosTreinos } from '../../hooks/useMetaDosTreinos.js';
import { useMinuteClock } from '../../hooks/useMinuteClock.js';
import { ddmm, ddmmaaaa, diaEmBrasilia } from '../../lib/faltosos/dias.js';
import { contactOf, stronizapHref, whatsappHref } from '../../lib/guardian.js';
import { DIAS_PARADO, espera, etiquetaDoItem, fraseDoItem } from '../../lib/metaCoordenacao.js';
import { assuntoDoTom, fraseDoFim, mensagemPronta, primeiroNome, textoLiso } from '../../lib/metaTreinos.js';
import { Rosto } from '../lista/pecas.jsx';
import { AgoraDaAvaliacao } from './AgoraDaAvaliacao.jsx';
import { TOM_DA_PRESENCA } from './doAgora.js';
import { DecidirPedido, PedirAoGestor, RegistrarConversa } from './JanelasDaCoordenacao.jsx';
import { MensagemPronta, RegistrarAvaliacao } from './JanelasDosTreinos.jsx';
import { BOTAO, Conversar, Depois, EstadoDaMeta, Etiqueta, Fatos, Frase, Grupos, LinhaDoDia, ListaCurta, QUADRO, Recolhe, SECAO, TelaDaMeta } from './PartesDaMeta.jsx';

// A tarefa que não é de um aluno leva ícone no lugar das iniciais.
const ICONE_DA_EQUIPE = { parado: HeartPulse, 'sem-professor': UsersRound };
const FRASE = {
  gestor: 'O que só você resolve e como está a academia.',
  coordenador: 'Renovações, vencidos e quem quer cancelar, da academia inteira.',
};
const VAZIO = {
  voce: ['Nada espera você', 'Quando alguém pedir uma decisão, aparece aqui.'],
  cancelar: ['Ninguém para conversar agora', 'Quem disser que quer cancelar aparece aqui.'],
  renovar: ['Nenhuma renovação para hoje', 'O contrato entra aqui 60 dias antes de terminar.'],
  vencidos: ['Nenhum contrato vencido para hoje', 'Quem passar do vencimento sem renovar aparece aqui.'],
  avaliacoes: ['Nenhuma avaliação para marcar', 'A avaliação física que vence ou venceu aparece aqui.'],
};
const abrir = (href) => window.open(href, '_blank', 'noopener,noreferrer');
const pct = (n, total) => (total ? `${Math.round((n / total) * 100)}%` : '0%');
const tarefas = (n) => `${n} ${n === 1 ? 'tarefa' : 'tarefas'}`;
const paradas = (n) => `${n} ${n === 1 ? 'parada' : 'paradas'}`;
const parte = (n, total) => `${total ? Math.round((n / total) * 100) : 0}%`;

function NumerosDaAcademia({ resumo: r }) {
  const itens = [
    [Users, 'laranja', r.comContrato, 'Alunos com contrato'],
    [CalendarCheck, 'tranquilo', pct(r.vieram7, r.comContrato), 'Vieram nos últimos 7 dias'],
    [UserX, 'grave', pct(r.faltosos + r.emRisco, r.comContrato), 'Faltosos e em risco'],
    [RefreshCcw, 'atencao', r.venceram ? `${r.renovaram} de ${r.venceram}` : '0', 'Renovaram no mês'],
  ];
  return (
    <dl className="mt-5 grid grid-cols-2 gap-2.5 lg:grid-cols-4">
      {itens.map(([Icone, cor, valor, nome]) => (
        <div key={nome} data-assunto="neutro" data-slot="quadro" className="flex items-center gap-3 rounded-[20px] bg-tinta px-3.5 py-3 max-sm:flex-col max-sm:items-start max-sm:gap-2">
          <span data-assunto={cor} className="shrink-0 text-assunto-texto"><Icone className="size-5" strokeWidth={2} aria-hidden="true" /></span>
          <div className="flex min-w-0 flex-col-reverse">
            <dt className="text-[13px] leading-[17px] text-muted-foreground">{nome}</dt>
            <dd className="text-[20px] leading-6 font-semibold tracking-[-.02em] tabular-nums">{valor}</dd>
          </div>
        </div>
      ))}
    </dl>
  );
}

function BarraDaSemana({ progresso: { feitas, total } }) {
  return (
    <div data-assunto="neutro" data-slot="quadro" className="mt-5 flex min-h-13 items-center gap-4 rounded-[20px] bg-tinta px-4 text-[14px]">
      <p className="whitespace-nowrap tabular-nums"><b className="text-[20px] font-semibold tracking-[-.02em]">{feitas} de {total}</b> <span className="text-muted-foreground">{total === 1 ? 'tarefa feita' : 'tarefas feitas'} na semana</span></p>
      <span aria-hidden="true" data-assunto="laranja" className="h-2 flex-1 overflow-hidden rounded-full bg-tinta-forte">
        <i className="block h-full rounded-full bg-assunto transition-[width] duration-500 motion-reduce:transition-none" style={{ width: parte(feitas, total) }} />
      </span>
    </div>
  );
}

const NomeComLink = ({ leadId, nome }) => (
  <LeadLink leadId={leadId} draggable={false} className="relative inline-flex max-w-full items-center gap-0.5 rounded-md outline-none after:absolute after:-inset-x-2 after:-inset-y-3 hover:underline focus-visible:anel-foco">
    <span className="truncate">{nome}</span><ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" /><span className="sr-only">, abrir ficha</span>
  </LeadLink>
);

function fatosDe(item, professor) {
  const plano = item.plano && ['Plano', item.fimDia && item.area === 'cancelamento' ? `${item.plano}, até ${ddmmaaaa(item.fimDia)}` : item.plano];
  const presenca = item.presenca?.texto && ['Última presença', item.presenca.texto, TOM_DA_PRESENCA[item.presenca.tom]];
  const ultimo = item.ultimo?.resultado && ['Último contato', [item.ultimo.resultado, item.ultimo.dia && `em ${ddmm(item.ultimo.dia)}`].filter(Boolean).join(', ')];
  if (item.area === 'cancelamento') {
    const p = item.pedido;
    return [plano, presenca, p.por && ['Quem avisou', p.por], ultimo, p.tentativas > 0 && ['Sem resposta', p.tentativas === 1 ? '1 vez' : `${p.tentativas} vezes`]].filter(Boolean);
  }
  return [plano, presenca, professor && ['Professor', professor], item.consultor && ['Consultor', item.consultor], ultimo].filter(Boolean);
}

function Agora({ ref, tarefa, hoje, nomeDoProfessor, zapOn, entrando, onJanela, onVerProfessor, onVerConversa, onPular }) {
  // Em "Precisa de você" a tarefa traz a própria etiqueta e frase.
  const { tipo, item = tarefa } = tarefa;
  const aluno = item?.leadId ? item : null;
  const etiqueta = tarefa.etiqueta ?? etiquetaDoItem(tarefa, hoje);
  const assunto = etiqueta?.assunto === 'neutro' ? 'atencao' : etiqueta?.assunto ?? 'neutro';
  const fone = aluno?.contato?.telefone || null;
  const href = whatsappHref(fone);
  const Icone = ICONE_DA_EQUIPE[tipo];
  return (
    <section ref={ref} tabIndex={-1} aria-label={`Agora: ${tarefa.nome}`} data-assunto={assunto} data-slot="quadro" className={cn(SECAO, entrando && 'meta-entra')}>
      <div className="flex items-center gap-3">
        {aluno
          ? <Rosto nome={aluno.nome} className="size-10 [&_[data-slot=avatar-fallback]]:bg-background dark:[&_[data-slot=avatar-fallback]]:bg-tinta-forte [&_[data-slot=avatar-fallback]]:text-assunto-texto" />
          : <span aria-hidden="true" className="grid size-10 shrink-0 place-items-center rounded-full bg-background text-assunto-texto dark:bg-tinta-forte"><Icone className="size-5" /></span>}
        <div className="min-w-0 flex-1">
          <h2 className="text-[17px] leading-[22px] font-semibold tracking-[-.01em]">{aluno ? <NomeComLink leadId={aluno.leadId} nome={aluno.nome} /> : tarefa.nome}</h2>
          {fone && <p className="truncate text-[14px] leading-5 text-muted-foreground tabular-nums">{fone}{aluno.contato.responsavel && <><span aria-hidden="true"> resp.</span><span className="sr-only"> (telefone do responsável)</span></>}</p>}
        </div>
        {etiqueta && <Etiqueta assunto={etiqueta.assunto} className="max-sm:hidden">{etiqueta.texto}</Etiqueta>}
      </div>
      <p className="mt-3 text-[16px] leading-[22px] text-foreground/90"><Frase partes={tarefa.frase ?? fraseDoItem(tarefa, hoje)} /></p>
      {aluno && <Fatos itens={fatosDe(aluno, nomeDoProfessor(aluno.professorId))} nota={aluno.ultimo?.observacao} nomeDaNota="Última anotação" />}
      {tipo === 'sem-professor' && (
        <ListaCurtaDeAlunos alunos={tarefa.alunos} />
      )}
      <div className="mt-4 flex flex-wrap items-center gap-2">
        {!tipo && <Button size="lg" className={BOTAO} onClick={() => onJanela('registrar', item)}>Registrar conversa</Button>}
        {tipo === 'decidir' && <Button size="lg" className={BOTAO} onClick={() => onJanela('decidir', item)}>{tarefa.botao}</Button>}
        {tipo === 'prazo' && <Button size="lg" className={BOTAO} onClick={() => onVerConversa(item)}>{tarefa.botao}</Button>}
        {tipo === 'parado' && <Button size="lg" className={BOTAO} onClick={() => onVerProfessor(tarefa.professor.id)}>{tarefa.botao}</Button>}
        {href && <Conversar key={item.leadId} onWhatsapp={() => abrir(href)} onStronizap={zapOn ? () => abrir(stronizapHref(fone)) : null} />}
        {!tipo && item.area === 'cancelamento' && <Button size="lg" variant="secondary" className={BOTAO} onClick={() => onJanela('pedir', item)}>Pedir ao gestor</Button>}
        {onPular && <Button size="lg" variant="ghost" className="-mr-2 px-2.5 font-normal text-muted-foreground hover:bg-tinta-forte max-sm:h-11 max-sm:w-full sm:ml-auto" onClick={onPular}>Pular por agora</Button>}
      </div>
    </section>
  );
}

const ListaCurtaDeAlunos = ({ alunos }) => (
  <div className="mt-2">
    <ListaCurta
      itens={alunos} vazio=""
      linha={(a) => <li key={a.leadId} className="py-1.5 text-[15px] leading-6"><NomeComLink leadId={a.leadId} nome={a.nome} /></li>}
    />
  </div>
);

function Equipe({ equipe, semana, podeVer, onVer }) {
  return (
    <section aria-labelledby="meta-equipe" data-assunto="neutro" data-slot="quadro" className={cn(QUADRO, 'meta-entra px-4 py-2 sm:px-5')}>
      <h2 id="meta-equipe" className="pt-2 text-[17px] font-semibold">Tarefas dos professores</h2>
      {!equipe.length && <p className="py-3 text-[15px] text-muted-foreground">Nenhum professor no cadastro.</p>}
      <ul>
        {equipe.map((e) => (
          <li key={e.id} className="flex items-center gap-3 border-b border-border py-3 last:border-0">
            <Rosto nome={e.nome} />
            <span className="min-w-0 flex-1">
              <span className="flex items-baseline justify-between gap-2 text-[15px] leading-5">
                <b className="truncate font-semibold">{e.nome}</b>
                <span className="shrink-0 text-[14px] text-muted-foreground tabular-nums">{e.total ? `${e.feitos} de ${e.total}` : 'Sem tarefas'}</span>
              </span>
              <span aria-hidden="true" data-assunto="laranja" className="mt-1.5 block h-1.5 overflow-hidden rounded-full bg-foreground/10"><i className="block h-full rounded-full bg-assunto" style={{ width: parte(e.feitos, e.total) }} /></span>
              {e.parados > 0 && <span className="mt-1.5 block text-[14px] leading-5 text-atencao-texto">{paradas(e.parados)} há mais de {DIAS_PARADO} dias</span>}
            </span>
            {podeVer(e.id) && <Button variant="ghost" className="shrink-0 text-marca-texto pointer-coarse:h-11" onClick={() => onVer(e.id)}>Ver<span className="sr-only"> a Meta de {e.nome}</span></Button>}
          </li>
        ))}
      </ul>
      <h3 className="mt-1 border-t border-border pt-3.5 text-[15px] font-semibold">O que o time fez nesta semana</h3>
      <dl className="grid grid-cols-2 gap-x-4 gap-y-3 pt-2 pb-3 sm:grid-cols-4">
        {[['Contatos', semana.contatos], ['Voltaram a treinar', semana.voltaram], ['Vão renovar', semana.vaoRenovar], ['Ficaram', semana.ficaram]].map(([nome, n]) => (
          <div key={nome} className="flex flex-col-reverse">
            <dt className="text-[13px] leading-[17px] text-muted-foreground">{nome}</dt>
            <dd className="text-[22px] leading-7 font-semibold tracking-[-.02em] tabular-nums">{n}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

function Lateral({ equipe, esperando, feitos }) {
  const comTarefa = equipe.filter((e) => e.total);
  return (
    <aside aria-label="Painel da semana" className="min-w-0">
      <section data-assunto="neutro" data-slot="quadro" className={cn(QUADRO, 'px-5 pt-4 pb-3')}>
        <h2 className="text-[15px] font-semibold">O time nesta semana</h2>
        <p className="text-[13px] text-muted-foreground">Tarefas feitas por cada professor</p>
        <div className="mt-1.5">
          <ListaCurta
            itens={comTarefa} vazio="Nenhum professor tem tarefa agora."
            linha={(e) => <LinhaDoDia key={e.id} nome={e.nome} nota={`${e.feitos} de ${e.total}`} ao={e.parados > 0 ? <Etiqueta assunto="atencao">{paradas(e.parados)}</Etiqueta> : null} />}
          />
        </div>
      </section>
      <div className="mt-3 px-1">
        <Recolhe titulo="Em andamento" conta={esperando.length}>
          <ListaCurta itens={esperando} vazio="Ninguém em andamento." linha={(i) => <LinhaDoDia key={i.leadId} nome={<NomeComLink leadId={i.leadId} nome={i.nome} />} nota={espera(i)} />} />
        </Recolhe>
        <Recolhe titulo="Feitos nesta semana" conta={feitos.length}>
          <ListaCurta
            itens={feitos} vazio="Nenhum contato ainda."
            linha={(t) => <LinhaDoDia key={t.id} nome={<NomeComLink leadId={t.leadId} nome={t.nome} />} nota={[t.resultado, t.por, t.dia && ddmm(t.dia)].filter(Boolean).join(', ')} />}
          />
        </Recolhe>
      </div>
    </aside>
  );
}

const JANELAS = {
  registrar: [RegistrarConversa, 'Conversa registrada.'],
  pedir: [PedirAoGestor, 'Pedido enviado ao gestor.'],
  decidir: [DecidirPedido, 'Resposta enviada à coordenação.'],
};

// `foco` é o grupo aberto, do endereço (null é o primeiro). `professoresAtivos`
// são os que o seletor abre.
export function MetaDaCoordenacao({ db, chave, eu = '', academia = '', gestor, foco, onFoco, seletor, listenersActive, professoresAtivos, onVerProfessor }) {
  const { professores = [] } = useGeneralConfig();
  const toast = useToast();
  const now = useMinuteClock();
  // As avaliações físicas vêm do STRONIX Coach. Sem ele, ou se ele não responder,
  // só a aba delas sai: o resto da Meta não espera.
  const doCoach = useMetaDosTreinos({ db, quem: chave, professorId: null, listenersActive });
  const temAvaliacoes = doCoach.pronto && doCoach.ligado;
  const primeiro = gestor ? 'voce' : 'cancelar';
  const grupo = !foco || (foco === 'voce' && !gestor) || (foco === 'avaliacoes' && !temAvaliacoes) ? primeiro : foco;
  const { agoraRef, ...m } = useMetaDaCoordenacao({ chave, gestor, listenersActive, professores, grupo, avaliacoes: doCoach.grupos.avaliacoes });
  const [janela, setJanela] = useState(null); // { qual, item }
  const frase = FRASE[gestor ? 'gestor' : 'coordenador'];
  const tentar = <Button size="lg" variant="secondary" className="mt-4" onClick={m.atualizar}><RotateCw aria-hidden="true" />Tentar de novo</Button>;

  const esperando = foco === 'avaliacoes' && !doCoach.pronto && !doCoach.erro;
  if (!m.dados || esperando) {
    return (
      <TelaDaMeta frase={frase} seletor={seletor}>
        <div className="mt-6">{m.erro ? <EstadoDaMeta alerta titulo="Não deu para abrir a Meta" texto={m.erro} acao={tentar} /> : <EstadoDaMeta texto="Carregando a Meta de hoje…" />}</div>
      </TelaDaMeta>
    );
  }

  const { grupos, agora, fila, troca, dados } = m;
  const podeVer = (id) => professoresAtivos.some((p) => p.id === id);
  const nomes = new Map(professores.map((p) => [p.id, p.nome]));
  const verGrupo = (id) => { m.limparTroca(); onFoco(id); };
  const verProfessor = (id) => (podeVer(id) ? onVerProfessor(id) : verGrupo('equipe'));
  const parados = m.equipe.reduce((n, e) => n + e.parados, 0);
  const abas = [
    ...(gestor ? [{ id: 'voce', label: 'Precisa de você', pending: grupos.voce.length, dot: 'late' }] : []),
    { id: 'cancelar', label: 'Querem cancelar', pending: grupos.cancelar.length, dot: 'late' },
    { id: 'renovar', label: 'Renovações', pending: grupos.renovar.length },
    { id: 'vencidos', label: 'Vencidos', pending: grupos.vencidos.length, dot: 'late' },
    ...(temAvaliacoes ? [{ id: 'avaliacoes', label: 'Avaliações', pending: doCoach.grupos.avaliacoes.length }] : []),
    { id: 'equipe', label: 'Equipe', pending: parados, why: parados ? `${tarefas(parados)} de professor há mais de ${DIAS_PARADO} dias` : 'Nenhuma tarefa parada' },
  ].map((g) => (g.dot && !g.pending ? { ...g, dot: undefined } : g));

  const nomeDoAluno = (t) => doCoach.leads.get(t.leadId)?.name || t.nome || 'Aluno';
  const pronta = grupo === 'avaliacoes' && agora
    ? mensagemPronta(doCoach.roteiros, agora.roteiro, { nome: primeiroNome(nomeDoAluno(agora)), eu, academia, fim: fraseDoFim(agora.vence, diaEmBrasilia(now)) })
    : null;
  const naFila = (t) => {
    if (grupo === 'avaliacoes') return { id: t.id, nome: nomeDoAluno(t), etiqueta: { assunto: assuntoDoTom(t.tom), texto: t.tag }, nota: textoLiso(t.resumo) };
    const etiqueta = t.etiqueta ?? etiquetaDoItem(t, dados.hoje);
    return { id: t.id ?? t.leadId, nome: t.nome, etiqueta, nota: t.item || t.professor || t.alunos ? t.nota || t.frase.map((p) => p.b ?? p).join('') : [t.plano, t.consultor].filter(Boolean).join(' · ') || 'Sem plano no cadastro', extra: t.presenca?.texto, icone: ICONE_DA_EQUIPE[t.tipo] };
  };

  const [tituloVazio, textoVazio] = VAZIO[grupo] ?? [];
  const pular = fila.length ? () => m.trocar(fila[0].id ?? fila[0].leadId, true) : null;
  const lista = grupo === 'equipe' ? <Equipe equipe={m.equipe} semana={m.semana} podeVer={podeVer} onVer={onVerProfessor} /> : !agora ? <EstadoDaMeta feito titulo={tituloVazio} texto={textoVazio} /> : (
    <>
      {grupo === 'avaliacoes' ? (
        <AgoraDaAvaliacao
          key={`${grupo}:${troca?.n || 0}`} ref={agoraRef} tarefa={agora} lead={doCoach.leads.get(agora.leadId)} professor={nomes.get(agora.professorId)} now={now}
          zapOn={dados.stronizap} entrando={Boolean(troca)} onRegistrar={() => setJanela({ qual: 'avaliacao', item: agora })}
          onPronta={pronta && (() => setJanela({ qual: 'pronta', item: agora, pronta }))} onPular={pular}
        />
      ) : <Agora
        key={`${grupo}:${troca?.n || 0}`} ref={agoraRef} tarefa={agora} hoje={dados.hoje} nomeDoProfessor={(id) => nomes.get(id)} zapOn={dados.stronizap} entrando={Boolean(troca)}
        onJanela={(qual, item) => setJanela({ qual, item })} onVerProfessor={verProfessor}
        onVerConversa={(item) => { m.irPara('cancelar', item.leadId); onFoco('cancelar'); }}
        onPular={pular}
      />}
      <Depois key={grupo} itens={fila.map(naFila)} onEscolher={(id) => m.trocar(id)} voltouId={troca?.saiu} />
    </>
  );
  const depois = dados.depois.length;

  const [Janela, aviso] = JANELAS[janela?.qual] ?? [];
  const fechar = () => setJanela(null);
  const foneDe = (t) => { const l = doCoach.leads.get(t.leadId); const fone = l && contactOf(l, now).phone; return fone && whatsappHref(fone) ? fone : null; };
  return (
    <TelaDaMeta frase={frase} seletor={seletor}>
      {m.erro && (
        <div role="alert" data-assunto="atencao" className="mt-5 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-[20px] bg-tinta px-4 py-3 text-[14px]">
          <p className="min-w-0 flex-1">Não deu para atualizar a lista. {m.erro}</p>
          <Button variant="ghost" onClick={m.atualizar}>Tentar de novo</Button>
        </div>
      )}
      {doCoach.erro && (
        <div role="alert" data-assunto="atencao" className="mt-5 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-[20px] bg-tinta px-4 py-3 text-[14px]">
          <p className="min-w-0 flex-1">Não deu para ler as avaliações físicas. {doCoach.erro}</p>
          <Button variant="ghost" onClick={doCoach.atualizar}>Tentar de novo</Button>
        </div>
      )}
      {gestor && dados.resumo ? <NumerosDaAcademia resumo={dados.resumo} /> : <BarraDaSemana progresso={m.progresso} />}
      <div className="mt-3"><Grupos itens={abas} valor={grupo} onMudar={verGrupo} /></div>
      <div className={cn('mt-4', grupo !== 'equipe' && 'grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_280px] xl:grid-cols-[minmax(0,1fr)_320px]')}>
        <div className="min-w-0">
          {lista}
          {grupo === 'renovar' && depois > 0 && (
            <p className="mt-4 text-[14px] text-muted-foreground">{depois === 1 ? 'Mais 1 contrato vence de 61 a 90 dias. Ele entra' : `Mais ${depois} contratos vencem de 61 a 90 dias. Eles entram`} na lista quando faltarem 60.</p>
          )}
        </div>
        {grupo !== 'equipe' && <Lateral equipe={m.equipe} esperando={m.esperando} feitos={dados.time} />}
      </div>
      {janela?.qual === 'avaliacao' && (
        <RegistrarAvaliacao
          tarefa={{ ...janela.item, nome: nomeDoAluno(janela.item) }} now={now} gravar={doCoach.gravar} onMudou={doCoach.atualizar} onFechar={fechar}
          onFeito={() => { fechar(); toast.success('Conversa registrada.'); }}
        />
      )}
      {janela?.qual === 'pronta' && (
        <MensagemPronta
          nome={nomeDoAluno(janela.item)} motivo={janela.item.tag} pronta={janela.pronta} onFechar={fechar}
          onWhatsapp={foneDe(janela.item) ? (t) => abrir(whatsappHref(foneDe(janela.item), t)) : null}
        />
      )}
      {Janela && (
        <Janela
          item={janela.item} onFechar={fechar} onMudou={m.atualizar}
          onFeito={() => { m.tirar(janela.item); setJanela(null); toast.success(aviso); m.atualizar(); }}
        />
      )}
    </TelaDaMeta>
  );
}

// A Meta diária do professor na STRONIX Gestão, no visual novo: os alunos
// faltosos, os em risco de abandono e, com o STRONIX Coach ligado, as mensagens
// do app e os treinos vencidos ou a vencer. As contas moram no useMetaDoProfessor.
import { useRef, useState } from 'react';
import { cn } from '@/lib/utils';
import { ChevronRight } from 'lucide-react';
import { Button } from '../../components/gestao/button.jsx';
import { LeadLink } from '../../components/nav/AppLink.jsx';
import { useMetaDoProfessor } from '../../hooks/useMetaDoProfessor.js';
import { nomesJuntos } from '../../lib/agenda/horariosExp.js';
import { outrosProfessoresDoRegistro } from '../../lib/aulas.js';
import { getSafeDateOrNull } from '../../lib/dates.js';
import { canalTexto, ehPendenteDeRisco, fraseDe, fraseDeRisco, gruposDaSemana, motivoDe, motivoDeRisco, resultadoTexto } from '../../lib/faltosos/metaProfessor.js';
import { motivoNaTela, riscoTexto } from '../../lib/faltosos/risco.js';
import { formatHourLabel } from '../../lib/format.js';
import { contactOf, stronizapHref, whatsappHref } from '../../lib/guardian.js';
import { assuntoDoTom, corpoDaMensagem, fatosDoTreino, fraseDoFim, mensagemPronta, origemDaMensagem, partesDe, primeiroNome, quandoTexto, roteiroDaFalta, textoLiso } from '../../lib/metaTreinos.js';
import { resumoDaPresenca } from '../../lib/presencaResumo.js';
import { Rosto, Telefone } from '../lista/pecas.jsx';
import { TOM_DA_PRESENCA } from './doAgora.js';
import { JanelaDoRegistro } from './JanelasDaMeta.jsx';
import { MensagemPronta, ResponderAluno } from './JanelasDosTreinos.jsx';
import { Outro, Pular, Topo } from './PartesDoAgora.jsx';
import { BOTAO, Conversar, Depois, Etiqueta, EstadoDaMeta, Fatos, Frase, Grupos, LinhaDoDia, ListaCurta, QUADRO, Recolhe, SECAO, TelaDaMeta } from './PartesDaMeta.jsx';

const abrir = (href) => window.open(href, '_blank', 'noopener,noreferrer');
// Vermelho no urgente e no risco alto; amarelo no resto.
const corDe = (estado, lead) => ((ehPendenteDeRisco(estado) ? lead?.risco?.nivel === 'alto' : estado.urgente) ? 'grave' : 'atencao');

function fraseDaFalta(estado, lead, hojeDia) {
  if (ehPendenteDeRisco(estado)) {
    const f = fraseDeRisco(lead?.risco && { ...lead.risco, motivo: motivoNaTela(lead.risco, lead.clienteSince, hojeDia) });
    return f.queda ? ['Ainda vem, mas ', { b: `caiu de ${f.queda.antes} para ${f.queda.agora} vezes` }, ' a cada 2 semanas.'] : [f.texto];
  }
  const f = fraseDe(estado, hojeDia);
  return ['Não vem há ', { b: `${f.dias} dias` }, `, desde ${f.desde}.`, ...(f.termina ? [' O contrato termina em ', { b: f.termina, u: true }, '.'] : [])];
}


function AgoraDaFalta({ ref, estado, lead, now, hojeDia, entrando, ultimo, zapOn, onRegistrar, onJaVoltou, onPronta, onPular }) {
  const emRisco = ehPendenteDeRisco(estado);
  const contato = lead ? contactOf(lead, now) : null;
  const href = contato ? whatsappHref(contato.phone) : null;
  const nome = lead?.name || 'Aluno';
  const presenca = lead ? resumoDaPresenca(lead, hojeDia) : null;
  const assunto = corDe(estado, lead);
  return (
    <section ref={ref} tabIndex={-1} aria-label={`Agora: ${nome}`} data-assunto={assunto} data-slot="quadro" className={cn(SECAO, entrando && 'meta-entra')}>
      <Topo leadId={estado.id} nome={nome} lead={lead} assunto={assunto} etiqueta={emRisco ? (lead?.risco ? riscoTexto(lead.risco) : 'Em risco') : motivoDe(estado)} />
      <p className="mt-3 text-[16px] leading-[22px] text-foreground/90"><Frase partes={fraseDaFalta(estado, lead, hojeDia)} /></p>
      <Fatos itens={[
        ...(presenca ? [['Última presença', presenca.longo, TOM_DA_PRESENCA[presenca.tom]], ['Nos últimos 30 dias', presenca.vezesTexto]] : []),
        ['Último contato', ultimo ? `${canalTexto(ultimo.canal)} em ${ultimo.dia}, por ${ultimo.por}: ${resultadoTexto(ultimo.resultado).toLowerCase()}` : `Nenhum de ${emRisco ? 'risco' : 'falta'} neste período`],
      ]} />
      <div className="mt-4 flex flex-wrap items-center gap-2">
        {/* Sem o cadastro lido, o contato sairia sem o dono do lead. */}
        <Button size="lg" className={BOTAO} aria-disabled={!lead || undefined} title={lead ? undefined : 'Carregando o cadastro do aluno'} onClick={lead ? onRegistrar : undefined}>Registrar contato</Button>
        {href && <Conversar key={estado.id} onWhatsapp={() => abrir(href)} onStronizap={zapOn ? () => abrir(stronizapHref(contato.phone)) : null} />}
        {/* O aluno em risco nunca saiu: "Já voltou" fecharia a tarefa sem contato. */}
        {!emRisco && <Outro onClick={onJaVoltou}>Já voltou</Outro>}
        {onPronta && <Outro onClick={onPronta}>Mensagem pronta</Outro>}
        <Pular onPular={onPular} />
      </div>
    </section>
  );
}

const NoCoach = ({ href, principal = false, children }) => (
  <Button asChild size="lg" variant={principal ? 'default' : 'secondary'} className={BOTAO}><a href={href} target="_blank" rel="noopener noreferrer">{children}</a></Button>
);

// A mensagem do aluno ou o treino que venceu. O treino se monta no Coach, e a
// tarefa some daqui sozinha quando ele fica pronto lá.
function AgoraDoTreino({ ref, tarefa, lead, now, hojeDia, coach, entrando, gravar, zapOn, onFeito, onResponder, onPronta, onPular }) {
  const m = tarefa.mensagem;
  const [salvando, setSalvando] = useState(false);
  const trava = useRef(false);
  const marcar = async (tipo, corpo) => {
    if (trava.current) return;
    trava.current = true;
    setSalvando(true);
    // O aviso do erro é de quem grava; aqui o botão só volta.
    try { await gravar(tarefa, tipo, corpo); onFeito(); } catch { trava.current = false; setSalvando(false); }
  };
  const nome = lead?.name || tarefa.nome || 'Aluno';
  const contato = lead ? contactOf(lead, now) : null;
  const href = contato ? whatsappHref(contato.phone) : null;
  const assunto = assuntoDoTom(tarefa.tom);
  const treino = coach + tarefa.abrir;
  const texto = m && textoLiso(m.texto);
  return (
    <section ref={ref} tabIndex={-1} aria-label={`Agora: ${nome}`} data-assunto={assunto} data-slot="quadro" className={cn(SECAO, entrando && 'meta-entra')}>
      <Topo leadId={tarefa.leadId} nome={nome} lead={lead} assunto={assunto} etiqueta={tarefa.tag} etiquetaNoCelular />
      {texto
        ? <blockquote className="mt-3 text-[17px] leading-6 [overflow-wrap:anywhere]">“{texto}”</blockquote>
        : <p className="mt-3 text-[16px] leading-[22px] text-foreground/90"><Frase partes={partesDe(tarefa.texto)} /></p>}
      <Fatos itens={m
        ? [['De onde veio', origemDaMensagem(m)], ...(m.exercicio ? [['Onde', m.exercicio]] : []), ...(m.em ? [['Quando', quandoTexto(m.em, hojeDia)]] : [])]
        : fatosDoTreino(tarefa, hojeDia)}
      />
      <div className="mt-4 flex flex-wrap items-center gap-2">
        {m ? (
          <>
            <Button size="lg" className={BOTAO} onClick={onResponder}>Responder</Button>
            <NoCoach href={treino}>Abrir treino no Coach</NoCoach>
            <Outro aria-disabled={salvando || undefined} onClick={() => marcar(m.tipo, corpoDaMensagem(m))}>Já vi</Outro>
          </>
        ) : (
          <>
            <NoCoach principal href={treino}>Montar o treino no Coach</NoCoach>
            {href && <Conversar key={tarefa.id} onWhatsapp={() => abrir(href)} onStronizap={zapOn ? () => abrir(stronizapHref(contato.phone)) : null} />}
            {tarefa.combinado && <Outro aria-disabled={salvando || undefined} onClick={() => marcar('combinado', { id: tarefa.combinado })}>Marcar feito</Outro>}
            {onPronta && <Outro onClick={onPronta}>Mensagem pronta</Outro>}
          </>
        )}
        <Pular onPular={onPular} />
      </div>
    </section>
  );
}

const VAZIO_DO_COACH = {
  mensagens: ['Nenhuma mensagem para responder', 'O que o aluno escreve no app aparece aqui na hora.'],
  vencidos: ['Nenhum treino vencido', 'Todos os seus alunos estão com o treino em dia.'],
  vencer: ['Nenhum treino a vencer', 'Quem estiver perto do fim do treino aparece aqui.'],
};

const DESFECHO = { attended: ['Compareceu', 'tranquilo'], no_show: ['Não veio', 'grave'] };

export function AgendaDoProfessor({ aulas, now, nomeVisto, gestorVendo, idDoProfessor }) {
  const lista = (aulas || []).map((a) => ({ ...a, em: getSafeDateOrNull(a.scheduledFor) })).filter((a) => a.em).sort((a, b) => a.em - b.em);
  const proxima = lista.find((a) => a.status === 'agendada' && a.em >= now)?.id;
  return (
    <section data-assunto="neutro" data-slot="quadro" aria-labelledby="meta-agenda-titulo" className={cn(QUADRO, 'px-5 pt-4 pb-3')}>
      <h2 id="meta-agenda-titulo" className="text-[15px] font-semibold">Agenda de hoje</h2>
      <p className="text-[13px] text-muted-foreground">{gestorVendo ? `Aulas experimentais com ${nomeVisto}` : 'Suas aulas experimentais'}</p>
      {lista.length === 0 ? <p className="pt-2 pb-1 text-[14px] text-muted-foreground">Nenhuma aula experimental hoje.</p> : (
        <>
          <ul className="mt-1.5">
            {lista.map((a) => {
              const [texto, cor] = DESFECHO[a.status] || (a.status === 'agendada' && a.em < now ? ['Sem desfecho', 'atencao'] : a.id === proxima ? ['Próxima', 'neutro'] : []);
              const outros = outrosProfessoresDoRegistro(a, idDoProfessor);
              return (
                <LinhaDoDia
                  key={a.id} hora={formatHourLabel(a.em)}
                  nome={<LeadLink leadId={a.leadId} className="rounded-md outline-none hover:underline focus-visible:anel-foco pointer-coarse:inline-block pointer-coarse:py-3">{a.leadName || 'Aluno'}</LeadLink>}
                  nota={`${a.modality || 'Aula experimental'}${outros.length ? ` com ${nomesJuntos(outros)}` : ''}`}
                  ao={texto && <Etiqueta assunto={cor}>{texto}</Etiqueta>}
                />
              );
            })}
          </ul>
          <p className="border-t pt-2 pb-1 text-[13px] text-muted-foreground">Quem marca se o aluno veio é o consultor, na Meta dele.</p>
        </>
      )}
    </section>
  );
}

export function MetaDoProfessorGestao({
  now, live, nomeVisto, gestorVendo, professorLigado, ultimaImportacao, ultimaContaCatraca = null, marcos,
  estados, leadsById, aulas, onRegistrar, onJaVoltou, zapOn = false, seletor = null, idDoProfessor = null,
  carregando = false, erroLeitura = false, erroLeads = false, treinos = null,
}) {
  // Sem o Coach ligado a tela é só a dos faltosos e do risco.
  const comTreinos = Boolean(treinos?.pronto && treinos.ligado);
  const esperando = Boolean(treinos && !treinos.pronto && !treinos.erro);
  const [janela, setJanela] = useState(null);
  const {
    hojeDia, registrando, setRegistrando, agoraRef, nomeDe, grupos, faltosos, foco, feitos, agora, fila, troca, trocar, trocarAba, total, linhaImport, ultimoContato, vazio,
  } = useMetaDoProfessor({
    now, estados, leadsById, ultimaImportacao, ultimaContaCatraca, carregando: carregando || esperando,
    treinos: comTreinos ? treinos.grupos : null, feitosDoCoach: comTreinos ? treinos.feitos : undefined,
  });
  const doCoach = foco !== 'faltosos' && foco !== 'risco';

  const abrirPronta = (roteiro, lead, nome, motivo, vence) => {
    const pronta = comTreinos && mensagemPronta(treinos.roteiros, roteiro, { nome: primeiroNome(nome), eu: treinos.eu, academia: treinos.academia, fim: fraseDoFim(vence, hojeDia) });
    if (!pronta) return null;
    const fone = lead ? contactOf(lead, now).phone : null;
    return () => setJanela({ qual: 'pronta', nome, motivo, pronta, fone: fone && whatsappHref(fone) ? fone : null });
  };

  // A tarefa feita sai da tela e levaria o foco junto.
  const focarNoAgora = () => requestAnimationFrame(() => agoraRef.current?.focus());

  const naFila = fila.map((d) => {
    if (d.grupo) {
      const m = d.mensagem;
      return {
        id: d.id, nome: d.nome || 'Aluno', foto: treinos.leads.get(d.leadId)?.photoUrl,
        nota: m ? [m.exercicio || origemDaMensagem(m), quandoTexto(m.em, hojeDia)].filter(Boolean).join(', ') : textoLiso(d.resumo),
        etiqueta: { texto: d.tag, assunto: assuntoDoTom(d.tom) },
      };
    }
    const lead = leadsById.get(d.id);
    const risco = ehPendenteDeRisco(d);
    const f = fraseDe(d, hojeDia);
    return {
      id: d.id, nome: lead?.name || 'Aluno', foto: lead?.photoUrl,
      nota: risco ? (lead?.risco && motivoNaTela(lead.risco, lead.clienteSince, hojeDia)) || 'Em risco de abandono.' : `Não vem há ${f.dias} dias${f.termina ? `, contrato termina em ${f.termina}` : ''}`,
      etiqueta: risco ? lead?.risco && { texto: riscoTexto(lead.risco), assunto: corDe(d, lead) } : d.urgente && { texto: 'Urgente', assunto: 'grave' },
    };
  });

  let corpo;
  if (erroLeitura && !doCoach) corpo = <EstadoDaMeta alerta titulo="Não deu para ler os faltosos" texto="Recarregue a página. Se continuar, fale com o gestor." />;
  else if (carregando && !doCoach) corpo = <EstadoDaMeta texto="Carregando os faltosos…" />;
  else if (!agora && esperando) corpo = <EstadoDaMeta texto="Carregando os treinos e as mensagens…" />;
  else if (!agora) corpo = foco === 'risco'
    ? <EstadoDaMeta feito titulo="Ninguém em risco agora" texto="A catraca mede o risco de abandono todo dia de manhã." />
    : doCoach ? <EstadoDaMeta feito titulo={VAZIO_DO_COACH[foco][0]} texto={VAZIO_DO_COACH[foco][1]} />
    : <EstadoDaMeta feito titulo={vazio.titulo} texto={vazio.texto} />;
  else {
    const pular = fila.length ? () => trocar(fila[0].id, true) : null;
    corpo = (
      <>
        {agora.grupo ? (
          <AgoraDoTreino
            key={`${agora.id}:${troca?.n || 0}`} ref={agoraRef} tarefa={agora} lead={treinos.leads.get(agora.leadId)} now={now} hojeDia={hojeDia} coach={treinos.coach} entrando={Boolean(troca)} zapOn={zapOn} gravar={treinos.gravar} onFeito={focarNoAgora}
            onResponder={() => setJanela({ qual: 'responder', tarefa: agora })}
            onPronta={abrirPronta(agora.roteiro, treinos.leads.get(agora.leadId), agora.nome, agora.tag, agora.vence)} onPular={pular}
          />
        ) : (
          <AgoraDaFalta
            key={troca?.n || 0} ref={agoraRef} estado={agora} lead={leadsById.get(agora.id)} now={now} hojeDia={hojeDia} entrando={Boolean(troca)} ultimo={ultimoContato(agora)} zapOn={zapOn}
            onRegistrar={() => setRegistrando(agora)} onJaVoltou={() => onJaVoltou(agora)}
            onPronta={leadsById.has(agora.id) ? abrirPronta(roteiroDaFalta(agora, leadsById.get(agora.id)), leadsById.get(agora.id), nomeDe(agora.id), ehPendenteDeRisco(agora) ? 'Em risco' : motivoDe(agora)) : null} onPular={pular}
          />
        )}
        {fila.length > 0 && <Depois key={foco} itens={naFila} onEscolher={(id) => trocar(id)} voltouId={troca?.saiu} />}
      </>
    );
  }

  const frase = !professorLigado ? 'Seu acesso ainda não está ligado a um professor. Fale com o gestor.'
    : [gestorVendo && `Você está vendo a Meta de ${nomeVisto}. O que registrar aqui fica no seu nome.`, linhaImport, comTreinos && 'Treinos e mensagens do app, na hora.', !live && `Atualizado às ${formatHourLabel(now)}.`].filter(Boolean).join(' ');
  const semana = gruposDaSemana(faltosos, marcos);
  const aba = (id, label, atrasa = false) => ({ id, label, pending: grupos[id].length, dot: atrasa && grupos[id].length > 0 ? 'late' : undefined });
  const abas = comTreinos
    ? [aba('faltosos', 'Faltosos', true), aba('mensagens', 'Mensagens'), aba('vencidos', 'Treinos vencidos', true), aba('vencer', 'Treinos a vencer'), aba('risco', 'Em risco')]
    : [aba('faltosos', 'Faltosos'), aba('risco', 'Em risco')];

  return (
    <TelaDaMeta frase={frase} seletor={seletor}>
      {professorLigado && (
        <>
          {total > 0 && (
            <div data-assunto="neutro" data-slot="quadro" className="mt-5 flex min-h-13 items-center gap-4 rounded-[20px] bg-tinta px-4 text-[14px]">
              <p className="whitespace-nowrap tabular-nums"><b className="text-[20px] font-semibold tracking-[-.02em]">{feitos.length} de {total}</b> <span className="text-muted-foreground">{comTreinos ? 'tarefas feitas' : 'contatos feitos'}</span></p>
              <span aria-hidden="true" data-assunto="laranja" className="h-2 flex-1 overflow-hidden rounded-full bg-tinta-forte"><i className="block h-full rounded-full bg-assunto transition-[width] duration-500 motion-reduce:transition-none" style={{ width: `${(feitos.length / total) * 100}%` }} /></span>
            </div>
          )}
          <div className={total > 0 ? 'mt-3' : 'mt-5'}><Grupos itens={abas} valor={foco} onMudar={trocarAba} /></div>
          <div className="mt-4 grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_280px] xl:grid-cols-[minmax(0,1fr)_320px]">
            <div className="min-w-0">
              {erroLeads && <p role="alert" data-assunto="grave" className="mb-3 rounded-[20px] bg-tinta px-4 py-2.5 text-[14px] font-medium text-assunto-texto">Não deu para ler o cadastro dos alunos. Recarregue a página.</p>}
              {erroLeitura && doCoach && <p role="alert" data-assunto="grave" className="mb-3 rounded-[20px] bg-tinta px-4 py-2.5 text-[14px] font-medium text-assunto-texto">Não deu para ler os faltosos. Recarregue a página.</p>}
              {treinos?.erro && (
                <div role="alert" data-assunto="atencao" className="mb-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 rounded-[20px] bg-tinta px-4 py-2.5 text-[14px]">
                  <p>{treinos.pronto ? 'Não deu para atualizar os treinos e as mensagens.' : 'Não deu para ler os treinos e as mensagens do Coach.'}</p>
                  <Button size="sm" variant="ghost" onClick={treinos.atualizar}>Tentar de novo</Button>
                </div>
              )}
              {corpo}
            </div>
            <aside aria-label="Painel do dia" className="min-w-0">
              <AgendaDoProfessor {...{ aulas, now, nomeVisto, gestorVendo, idDoProfessor }} />
              <div className="mt-3 px-1">
                <Recolhe titulo="Faltosos na semana" conta={faltosos.length}>
                  <ul>{semana.map((g) => <li key={g.id} className="flex min-h-9 items-center justify-between text-[15px]"><span className={g.id === 'urgentes' && g.total > 0 ? 'font-medium text-grave-texto' : 'text-muted-foreground'}>{g.nome}</span><b className="font-semibold tabular-nums">{g.total}</b></li>)}</ul>
                </Recolhe>
                <Recolhe titulo="Feitos nesta semana" conta={feitos.length}>
                  <ListaCurta itens={feitos} vazio="Nenhum ainda." linha={({ id, contato: d, coach: c }) => (c
                    ? <LinhaDoDia key={id} nome={c.nome || 'Aluno'} nota={c.o} />
                    : <LinhaDoDia key={id} nome={nomeDe(d.id) || 'Aluno'} nota={d.tarefa.status === 'voltou' ? 'Já voltou' : resultadoTexto(d.tarefa.resultado)} />)}
                  />
                </Recolhe>
              </div>
            </aside>
          </div>
        </>
      )}
      {registrando && (
        <JanelaDoRegistro
          lead={leadsById.get(registrando.id) || { id: registrando.id, name: '' }}
          contexto={ehPendenteDeRisco(registrando) ? motivoDeRisco(leadsById.get(registrando.id)?.risco) : motivoDe(registrando)}
          onConfirm={(r) => onRegistrar(registrando, r)} onFechar={() => setRegistrando(null)}
        />
      )}
      {janela?.qual === 'responder' && (
        <ResponderAluno
          tarefa={janela.tarefa} hojeDia={hojeDia} gravar={treinos.gravar} onFeito={() => { setJanela(null); focarNoAgora(); }} onMudou={treinos.atualizar} onFechar={() => setJanela(null)}
          onTrocarExercicio={() => abrir(treinos.coach + janela.tarefa.abrir)}
        />
      )}
      {janela?.qual === 'pronta' && (
        <MensagemPronta nome={janela.nome} motivo={janela.motivo} pronta={janela.pronta} onWhatsapp={janela.fone ? (t) => abrir(whatsappHref(janela.fone, t)) : null} onFechar={() => setJanela(null)} />
      )}
    </TelaDaMeta>
  );
}

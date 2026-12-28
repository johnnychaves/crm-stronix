// A Meta diária do professor na STRONIX Gestão, no visual novo: os alunos
// faltosos e os em risco de abandono. As contas moram no useMetaDoProfessor.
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
import { resumoDaPresenca } from '../../lib/presencaResumo.js';
import { Rosto, Telefone } from '../lista/pecas.jsx';
import { TOM_DA_PRESENCA } from './doAgora.js';
import { JanelaDoRegistro } from './JanelasDaMeta.jsx';
import { BOTAO, Conversar, Depois, Etiqueta, EstadoDaMeta, Fatos, Frase, Grupos, LinhaDoDia, ListaCurta, QUADRO, Recolhe, TelaDaMeta } from './PartesDaMeta.jsx';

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

function AgoraDaFalta({ ref, estado, lead, now, hojeDia, entrando, ultimo, zapOn, onRegistrar, onJaVoltou, onPular }) {
  const emRisco = ehPendenteDeRisco(estado);
  const contato = lead ? contactOf(lead, now) : null;
  const href = contato ? whatsappHref(contato.phone) : null;
  const nome = lead?.name || 'Aluno';
  const presenca = lead ? resumoDaPresenca(lead, hojeDia) : null;
  const assunto = corDe(estado, lead);
  return (
    <section ref={ref} tabIndex={-1} aria-label={`Agora: ${nome}`} data-assunto={assunto} data-slot="quadro" className={cn(QUADRO, 'scroll-mt-6 px-4 py-3.5 outline-none sm:px-5 sm:py-4', entrando && 'meta-entra')}>
      <div className="flex items-center gap-3">
        <Rosto nome={nome} foto={lead?.photoUrl} className="size-10 [&_[data-slot=avatar-fallback]]:bg-background dark:[&_[data-slot=avatar-fallback]]:bg-tinta-forte [&_[data-slot=avatar-fallback]]:text-assunto-texto" />
        <div className="min-w-0 flex-1">
          <h2 className="text-[17px] leading-[22px] font-semibold tracking-[-.01em]">
            <LeadLink leadId={estado.id} draggable={false} className="relative inline-flex max-w-full items-center gap-0.5 rounded-md outline-none after:absolute after:-inset-x-2 after:-inset-y-3 hover:underline focus-visible:anel-foco">
              <span className="truncate">{nome}</span><ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" /><span className="sr-only">, abrir ficha</span>
            </LeadLink>
          </h2>
          {lead && <p className="truncate text-[14px] leading-5 text-muted-foreground tabular-nums"><Telefone lead={lead} comNome /></p>}
        </div>
        <Etiqueta assunto={assunto} className="max-sm:hidden">{emRisco ? (lead?.risco ? riscoTexto(lead.risco) : 'Em risco') : motivoDe(estado)}</Etiqueta>
      </div>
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
        {!emRisco && <Button size="lg" variant="secondary" className={BOTAO} onClick={onJaVoltou}>Já voltou</Button>}
        {onPular && <Button size="lg" variant="ghost" className="-mr-2 px-2.5 font-normal text-muted-foreground hover:bg-tinta-forte max-sm:h-11 max-sm:w-full sm:ml-auto" onClick={onPular}>Pular por agora</Button>}
      </div>
    </section>
  );
}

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
  carregando = false, erroLeitura = false, erroLeads = false,
}) {
  const {
    hojeDia, registrando, setRegistrando, agoraRef, nomeDe, faltosos, emRisco, foco, feitos, agora, fila, troca, trocar, trocarAba, total, linhaImport, ultimoContato, vazio,
  } = useMetaDoProfessor({ now, estados, leadsById, ultimaImportacao, ultimaContaCatraca });

  const naFila = fila.map((d) => {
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
  if (erroLeitura) corpo = <EstadoDaMeta alerta titulo="Não deu para ler os faltosos" texto="Recarregue a página. Se continuar, fale com o gestor." />;
  else if (carregando) corpo = <EstadoDaMeta texto="Carregando os faltosos…" />;
  else if (!agora) corpo = foco === 'risco'
    ? <EstadoDaMeta feito titulo="Ninguém em risco agora" texto="A catraca mede o risco de abandono todo dia de manhã." />
    : <EstadoDaMeta feito titulo={vazio.titulo} texto={vazio.texto} />;
  else {
    corpo = (
      <>
        <AgoraDaFalta
          key={troca?.n || 0} ref={agoraRef} estado={agora} lead={leadsById.get(agora.id)} now={now} hojeDia={hojeDia} entrando={Boolean(troca)} ultimo={ultimoContato(agora)} zapOn={zapOn}
          onRegistrar={() => setRegistrando(agora)} onJaVoltou={() => onJaVoltou(agora)} onPular={fila.length ? () => trocar(fila[0].id, true) : null}
        />
        {fila.length > 0 && <Depois key={foco} itens={naFila} onEscolher={(id) => trocar(id)} voltouId={troca?.saiu} />}
      </>
    );
  }

  const frase = !professorLigado ? 'Seu acesso ainda não está ligado a um professor. Fale com o gestor.'
    : [gestorVendo && `Você está vendo a Meta de ${nomeVisto}. O que registrar aqui fica no seu nome.`, linhaImport, !live && `Atualizado às ${formatHourLabel(now)}.`].filter(Boolean).join(' ');
  const semana = gruposDaSemana(faltosos, marcos);

  return (
    <TelaDaMeta frase={frase} seletor={seletor}>
      {professorLigado && (
        <>
          {total > 0 && (
            <div data-assunto="neutro" data-slot="quadro" className="mt-5 flex min-h-13 items-center gap-4 rounded-[20px] bg-tinta px-4 text-[14px]">
              <p className="whitespace-nowrap tabular-nums"><b className="text-[20px] font-semibold tracking-[-.02em]">{feitos.length} de {total}</b> <span className="text-muted-foreground">contatos feitos</span></p>
              <span aria-hidden="true" data-assunto="laranja" className="h-2 flex-1 overflow-hidden rounded-full bg-tinta-forte"><i className="block h-full rounded-full bg-assunto transition-[width] duration-500 motion-reduce:transition-none" style={{ width: `${(feitos.length / total) * 100}%` }} /></span>
            </div>
          )}
          <div className={total > 0 ? 'mt-3' : 'mt-5'}><Grupos itens={[{ id: 'faltosos', label: 'Faltosos', pending: faltosos.length }, { id: 'risco', label: 'Em risco', pending: emRisco.length }]} valor={foco} onMudar={trocarAba} /></div>
          <div className="mt-4 grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_280px] xl:grid-cols-[minmax(0,1fr)_320px]">
            <div className="min-w-0">
              {erroLeads && <p role="alert" data-assunto="grave" className="mb-3 rounded-[20px] bg-tinta px-4 py-2.5 text-[14px] font-medium text-assunto-texto">Não deu para ler o cadastro dos alunos. Recarregue a página.</p>}
              {corpo}
            </div>
            <aside aria-label="Painel do dia" className="min-w-0">
              <AgendaDoProfessor {...{ aulas, now, nomeVisto, gestorVendo, idDoProfessor }} />
              <div className="mt-3 px-1">
                <Recolhe titulo="Faltosos na semana" conta={faltosos.length}>
                  <ul>{semana.map((g) => <li key={g.id} className="flex min-h-9 items-center justify-between text-[15px]"><span className={g.id === 'urgentes' && g.total > 0 ? 'font-medium text-grave-texto' : 'text-muted-foreground'}>{g.nome}</span><b className="font-semibold tabular-nums">{g.total}</b></li>)}</ul>
                </Recolhe>
                <Recolhe titulo="Feitos nesta semana" conta={feitos.length}>
                  <ListaCurta itens={feitos} vazio="Nenhum ainda." linha={(d) => <LinhaDoDia key={d.chaveFeito} nome={nomeDe(d.id) || 'Aluno'} nota={d.tarefa.status === 'voltou' ? 'Já voltou' : resultadoTexto(d.tarefa.resultado)} />} />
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
    </TelaDaMeta>
  );
}

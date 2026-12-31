// A gaveta de um horário de aula experimental ou de visita na STRONIX Gestão:
// quem está marcado, a busca já aberta para marcar alguém, o Mudar horário e o
// Cancelar. Escolher a pessoa abre o Agendar em passos, já neste horário. As
// regras são as do useHorarioAberto e do useAgendarNoHorario.
import { useEffect, useRef, useState } from 'react';
import { CalendarClock, Dumbbell, Ellipsis, MapPin, MessageSquareText, Ticket, X } from 'lucide-react';
import { Button } from '../../../components/gestao/button.jsx';
import { useAgendarNoHorario } from '../../../hooks/useAgendarNoHorario.js';
import { useHorarioAberto } from '../../../hooks/useHorarioAberto.js';
import { diaPorExtenso } from '../../../lib/agenda/encaixe.js';
import { DURACAO_DO_REGISTRO, horaDe, nomesJuntos } from '../../../lib/agenda/horariosExp.js';
import { assuntoDaModalidade } from '../../../lib/agenda/quadro.js';
import { getSafeDateOrNull } from '../../../lib/dates.js';
import { isClientLead } from '../../../lib/leads.js';
import { SOLO_TRAINING, SOLO_TRAINING_LABEL, professorNameById, professorsForModality } from '../../../lib/professores.js';
import { FREEPASS_KINDS, freepassChoiceText, freepassLongText, freepassQuantityText } from '../../../lib/visitante.js';
import { Professores } from '../../ficha/AgendarDaFicha.jsx';
import { Grupo, JanelaDaFicha, Linha, Opcao, Passos, TituloDoPasso } from '../../ficha/JanelaDaFicha.jsx';
import { MenuDaFicha } from '../../ficha/PartesDaFicha.jsx';
import { Etiqueta } from '../../meta/PartesDaMeta.jsx';
import { Achado, Alerta, CampoDeBusca, Gaveta, Lugares, Pessoa, Rodape, TituloDaParte } from './PartesDaAgenda.jsx';
import { RecadoDaExperimental } from './RecadoDaExperimental.jsx';

const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;
const STATUS = { attended: ['Compareceu', 'tranquilo'], no_show: ['Não veio', 'grave'] };
const NOMES = { passe: 'Freepass', prof: 'Professor', fim: 'Conferir' };
const AVULSA = { key: 'avulsa', kind: 'avulsa', label: 'Avulsa' };
const primeiroNome = (nome) => String(nome || 'Lead').trim().split(/\s+/)[0];
const comMaiuscula = (s) => (s ? s[0].toUpperCase() + s.slice(1) : s);

// As opções do passo Freepass, a partir da conta do useAgendarNoHorario.
function opcoesDoFreepass(escolha) {
  if (escolha?.kind === 'use') {
    const fp = escolha.freepass;
    const porAulas = fp.kind === FREEPASS_KINDS.AULAS;
    return [
      { v: { key: 'use', kind: 'use', freepassId: fp.id, moving: Boolean(escolha.moving), label: fp.typeName }, nome: `${escolha.moving ? 'Continuar no' : 'Usar o'} freepass ${fp.typeName}`, nota: porAulas ? `${fp.aulas ?? 0} de ${fp.total} agendadas` : freepassLongText(fp) },
      { v: AVULSA, nome: 'Só esta aula', nota: porAulas ? `Sem freepass. Não conta nas ${fp.total} aulas.` : 'Sem freepass' },
    ];
  }
  if (escolha?.kind !== 'launch') return [];
  return [
    ...escolha.types.map((t) => ({
      v: { key: `launch:${t.id}`, kind: 'launch', typeId: t.id, typeKind: t.kind, quantity: t.quantity, label: t.name }, nome: t.name, selo: t.padrao ? 'Padrão' : null,
      nota: t.kind === FREEPASS_KINDS.AULAS && t.quantity > 1 ? `${t.quantity} aulas, que se marcam juntas na ficha` : freepassQuantityText(t),
    })),
    { v: AVULSA, nome: 'Só esta aula', nota: 'Sem freepass' },
  ];
}

function AgendarNesteHorario({ assunto, onCancelar, onIrParaFicha, ...props }) {
  const { pessoa, aberto, agora } = props;
  const a = useAgendarNoHorario(props);
  const { professores, modalities, visita, setFp, profs, setProfs, gravando, msg, setMsg, nome, modalidade, carregando, escolha, fp, porAulas, falta, troca, agendar } = a;
  const opcoes = opcoesDoFreepass(escolha);
  const passos = visita ? ['fim'] : [...(opcoes.length ? ['passe'] : []), 'prof', 'fim'];
  const [passo, setPasso] = useState(null);
  // Com o freepass padrão já marcado, abre nele do mesmo jeito: é ali que se confere.
  const atual = passos.includes(passo) ? passo : passos[0];
  const i = passos.indexOf(atual);
  const topoRef = useRef(null);
  const andou = useRef(false);
  useEffect(() => { if (andou.current) topoRef.current?.focus(); }, [atual]);
  const ir = (p) => { andou.current = true; setPasso(p); setMsg(null); };
  // O que impede este passo; o que é dos passos seguintes não segura o Continuar.
  const faltaAqui = carregando ? falta : atual === 'passe' ? (!fp ? 'Escolha o freepass.' : '') : atual === 'prof' ? (profs.length ? '' : 'Falta escolher o professor.') : falta || '';
  const nomesDosProfs = profs.includes(SOLO_TRAINING) ? SOLO_TRAINING_LABEL : nomesJuntos(profs.map((id) => professorNameById(professores, id) || 'Professor'));
  const continuaNaFicha = atual === 'passe' && porAulas;
  const quem = isClientLead(pessoa) ? 'Cliente' : pessoa.status === 'Perda' ? 'Lead perdido' : 'Lead';
  return (
    <JanelaDaFicha
      titulo={`Agendar ${visita ? 'visita' : 'aula experimental'}`} sub={`${pessoa.name || 'Sem nome'}, ${quem.toLowerCase()}. ${comMaiuscula(diaPorExtenso(aberto.inicio, agora))}, ${horaDe(aberto.inicio)}`}
      assunto={assunto} Icone={visita ? MapPin : Dumbbell} acima
      botao={continuaNaFicha ? 'Continuar na ficha' : atual === 'fim' ? 'Agendar' : 'Continuar'} falta={faltaAqui} salvando={gravando} erro={msg || ''}
      voltar={i > 0 ? 'Voltar' : 'Cancelar'} onVoltar={() => (i > 0 ? ir(passos[i - 1]) : onCancelar())} onFechar={onCancelar}
      onConfirmar={() => { if (continuaNaFicha) onIrParaFicha(); else if (atual === 'fim') agendar(); else ir(passos[i + 1]); }}
    >
      {passos.length > 1 && <Passos passos={passos} atual={atual} nomes={NOMES} valores={{ passe: fp?.kind === 'avulsa' ? 'Sem freepass' : fp?.label, prof: nomesDosProfs }} onIr={ir} />}
      {atual === 'passe' && (
        <>
          <TituloDoPasso ref={topoRef} nota={escolha.kind === 'launch' ? `${nome} vira Visitante quando você confirmar.` : null}>{escolha.kind === 'launch' ? 'Vai com freepass?' : `${nome} já tem um freepass de ${modalidade}`}</TituloDoPasso>
          <Grupo>{opcoes.map((o) => <Opcao key={o.v.key} fica nome={o.nome} nota={o.nota} selo={o.selo} Icone={o.v.kind === 'avulsa' ? Dumbbell : Ticket} assunto={o.v.kind === 'avulsa' ? 'neutro' : 'ciano'} ligada={fp?.key === o.v.key} onClick={() => { setFp(o.v); setMsg(null); }} />)}</Grupo>
          {porAulas && <p className="px-1 text-[14px] text-muted-foreground">{`O freepass ${fp.label} tem ${fp.quantity} aulas, que se marcam juntas na ficha.`}</p>}
        </>
      )}
      {atual === 'prof' && (
        <>
          <TituloDoPasso ref={topoRef} nota="Pode escolher mais de um.">Quem dá a aula?</TituloDoPasso>
          <Professores lista={professorsForModality(professores, modalities, modalidade)} valor={profs} nome={nome} onMudar={(v) => { setProfs(v); setMsg(null); }} />
        </>
      )}
      {atual === 'fim' && (
        <>
          <TituloDoPasso ref={topoRef}>Está tudo certo?</TituloDoPasso>
          <Grupo>
            <Linha nome={visita ? 'Unidade' : 'Aula'}>{visita ? aberto.unidade : modalidade}</Linha>
            <Linha nome="Quando"><span className="font-semibold">{`${diaPorExtenso(aberto.inicio, agora)}, ${horaDe(aberto.inicio)}`}</span></Linha>
            {!visita && <Linha nome={profs.length > 1 ? 'Professores' : 'Professor'}>{nomesDosProfs || 'A escolher'}</Linha>}
            {!visita && fp && <Linha nome="Freepass">{fp.kind === 'avulsa' ? 'Sem freepass' : fp.label}</Linha>}
          </Grupo>
          {escolha?.kind === 'avulsa' && <p className="px-1 text-[14px] text-muted-foreground">{freepassChoiceText(escolha, modalidade)}</p>}
          {troca && <Alerta>{troca.texto}</Alerta>}
        </>
      )}
    </JanelaDaFicha>
  );
}

export function GavetaDoHorario({ aberto, appUser, db, agora, listenersActive = true, modalities = [], podeMover, onMover, onFechar }) {
  const h = useHorarioAberto({ aberto, appUser, db, agora });
  const {
    tituloRef, corpoRef, busca, setBusca, escolha, escolhido, confirmando, setConfirmando, gravando, msg, setMsg, visita, livres, pedido, setEscolhido, loading, soClientes, resultados, jaMarcados,
    fechado, tiravel, oQue, levarParaAgendar, manter, tirar, status, desistir, agendou, contavel, recado, setRecado, contou,
  } = h;
  const nomeDaMod = aberto.modalidade || aberto.ocupantes[0]?.modality;
  const assunto = assuntoDaModalidade(visita ? null : modalities.find((m) => m.name === nomeDaMod)?.id, modalities);
  const n = aberto.ocupantes.length;
  return (
    <Gaveta
      titulo={aberto.titulo} sub={`${diaPorExtenso(aberto.inicio, agora)}, ${horaDe(aberto.inicio)}`} assunto={assunto} tituloRef={tituloRef} onFechar={onFechar}
      rodape={status ? <Rodape status={status} erro={msg?.erro} /> : null}
    >
      <div ref={corpoRef} className="flex flex-col gap-6">
        {!aberto.encaixe && <Lugares vagas={aberto.vagas} cheios={Math.min(n, aberto.vagas)} texto={livres === 0 ? 'Lotado' : plural(livres, 'vaga livre', 'vagas livres')} />}
        {pedido && (
          <div>
            <CampoDeBusca
              id="exp-busca-pessoa" rotulo="Marcar pessoa" valor={busca} onMudar={(v) => { setBusca(v); setEscolhido(null); setMsg(null); }}
              dica={`${soClientes ? 'Só aparecem clientes. ' : ''}Digite ao menos duas letras do nome ou o telefone.`}
            />
            {resultados.length > 0 ? (
              <ul aria-label="Resultados" className="mt-2 rounded-[20px] bg-muted p-1.5">
                {resultados.map((lead) => {
                  const ja = jaMarcados.has(lead.id);
                  return <Achado key={lead.id} nome={lead.name || 'Sem nome'} nota={ja ? 'Já está neste horário' : isClientLead(lead) ? 'Cliente' : lead.status === 'Perda' ? 'Lead perdido' : 'Lead'} ligado={escolhido?.id === lead.id} desligado={ja} onClick={() => { setEscolhido(lead); setMsg(null); }} />;
                })}
              </ul>
            ) : busca.trim().length >= 2 && !loading && <p className="mt-2 text-[14px] text-muted-foreground">Ninguém encontrado.</p>}
          </div>
        )}
        <section aria-label="Marcados">
          <TituloDaParte conta={n}>Marcados</TituloDaParte>
          {n === 0 ? <p className="mt-1.5 text-[14px] text-muted-foreground">Ninguém marcado neste horário.</p> : (
            <ul className="mt-1 divide-y">
              {aberto.ocupantes.map((r) => {
                const at = getSafeDateOrNull(r.scheduledFor);
                const quemDa = r.professorNames?.filter(Boolean).length ? r.professorNames.filter(Boolean) : [r.professorName].filter(Boolean);
                const fora = aberto.horario && at && at.getTime() !== aberto.inicio.getTime();
                const pode = tiravel(r);
                const conta = contavel(r);
                const diz = r.professorDiz;
                const pergunta = pode && confirmando === r.id;
                const passou = at && at.getTime() + DURACAO_DO_REGISTRO * 60_000 <= agora.getTime();
                const [texto, cor] = STATUS[r.status] || (passou && r.status === 'agendada' ? ['Sem desfecho', 'atencao'] : []);
                return (
                  <Pessoa
                    key={r.id} leadId={r.leadId} nome={r.leadName || 'Lead'}
                    nota={[at && (fora ? `Encaixe às ${horaDe(at)}` : horaDe(at)), quemDa.length ? quemDa.join(', ') : r.soloTraining ? 'Treina sozinho' : null].filter(Boolean).join(', ')}
                    ao={pergunta ? null : pode ? (
                      <MenuDaFicha
                        gatilho={<Button size="icon-lg" variant="ghost" data-tirar={r.id} aria-label={`Opções de ${r.leadName || 'Lead'}`}><Ellipsis /></Button>}
                        grupos={[{
                          itens: [
                            podeMover?.(r) && { id: 'mudar', nome: 'Mudar horário', Icone: CalendarClock, acao: () => onMover(r) },
                            { id: 'cancelar', nome: visita ? 'Cancelar a visita' : 'Cancelar a aula', Icone: X, perigo: true, acao: () => { setMsg(null); setConfirmando(r.id); } },
                          ],
                        }]}
                      />
                    ) : texto && <Etiqueta assunto={cor}>{texto}</Etiqueta>}
                  >
                    {!pergunta && (conta || diz) && (
                      <div className="flex flex-col items-start gap-2">
                        {diz && (
                          <p className="text-[14px] leading-5 text-muted-foreground">
                            <b className="font-semibold text-foreground">{`${diz.porNome ? `${primeiroNome(diz.porNome)} contou` : 'Recado'}: ${diz.veio ? 'veio' : 'não veio'}.`}</b>{diz.como ? ` ${diz.como}` : ''}
                          </p>
                        )}
                        {conta && <Button variant="secondary" className="pointer-coarse:h-11" aria-label={`${diz ? 'Mudar o recado' : 'Contar como foi'}, ${r.leadName || 'Lead'}`} onClick={() => { setMsg(null); setRecado(r); }}><MessageSquareText />{diz ? 'Mudar o recado' : 'Contar como foi'}</Button>}
                      </div>
                    )}
                    {pergunta && (
                      <div role="group" aria-label={`Cancelar a ${oQue} de ${primeiroNome(r.leadName)}`} className="flex flex-col gap-2">
                        <p className="text-[14px] leading-5"><b className="font-semibold">{`Cancelar a ${oQue} de ${primeiroNome(r.leadName)}?`}</b> A vaga fica livre, e a ficha ganha uma anotação.</p>
                        <span className="flex gap-2">
                          <Button autoFocus variant="secondary" className="pointer-coarse:h-11" onClick={() => manter(r.id)}>Manter</Button>
                          <Button variant="destructive" className="pointer-coarse:h-11" aria-disabled={gravando || undefined} onClick={() => tirar(r)}>{gravando ? 'Cancelando…' : visita ? 'Cancelar a visita' : 'Cancelar a aula'}</Button>
                        </span>
                      </div>
                    )}
                  </Pessoa>
                );
              })}
            </ul>
          )}
        </section>
      </div>
      {recado && (
        <RecadoDaExperimental
          registro={recado} quando={`${diaPorExtenso(getSafeDateOrNull(recado.scheduledFor), agora)}, ${horaDe(getSafeDateOrNull(recado.scheduledFor))}`} assunto={assunto}
          onFeito={contou} onFechar={() => setRecado(null)}
        />
      )}
      {escolhido && (
        <AgendarNesteHorario
          key={escolhido.id}
          assunto={assunto} db={db} appUser={appUser} pessoa={escolhido} aberto={aberto} pedido={escolha.pedido} fechado={fechado} ativo={listenersActive} agora={agora}
          onFeito={agendou} onCancelar={desistir} onIrParaFicha={levarParaAgendar}
        />
      )}
    </Gaveta>
  );
}

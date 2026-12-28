// O Agendar da ficha na STRONIX Gestão: uma janela com um passo por vez, qualquer
// data para a frente e o Freepass também sozinho. Desenho aprovado pelo Johnny em
// 27/12/2026 ("O agendamento está aprovado!"). As contas moram em
// agendarGestao.js e a gravação é a do useFicha, a mesma do Agendar do Stronilead.
//
// `modo`: 'agendar' (o Registrar, o Remarcar e o cartão do freepass, pelo
// scheduleStart), 'passe' (o Dar freepass da aba Contratos) e 'aula' (mudar uma
// aula do freepass que não é a da vez, pelo aulaMove).
import { useEffect, useRef, useState } from 'react';
import { CalendarDays, Check, Clock, Dumbbell, Gift, MapPin, MessageCircle, Phone, Repeat, Ticket } from 'lucide-react';
import { Button } from '../../components/gestao/button.jsx';
import { Textarea } from '../../components/gestao/textarea.jsx';
import { useGeneralConfig } from '../../contexts/GeneralConfigContext.jsx';
import { ACTIONS, can } from '../../lib/acesso.js';
import { TIPOS_DE_HORARIO, chaveDoDia, horariosDoDia, horariosPara, livresNoDia, nomesJuntos } from '../../lib/agenda/horariosExp.js';
import {
  NOMES_DOS_PASSOS, TIPOS_DO_AGENDAR, aulasDoPedido, dataDe, ehContato, estadoInicial, estadoVazio, faltaNoQuando, horaDe, horasLivresDo, instanteDe,
  maisDias, maisMeses, montarPedido, passosDoAgendar, professoresDoRegistro, repetirPorSemana,
} from '../../lib/agendarGestao.js';
import { getSafeDateOrNull } from '../../lib/dates.js';
import { reusablePendingAula } from '../../lib/freepassAgendaWrites.js';
import { SOLO_TRAINING, SOLO_TRAINING_LABEL, professorNameById, professorsForModality } from '../../lib/professores.js';
import { FREEPASS_KINDS, freepassChoiceText, freepassLongText, freepassQuantityText, launchCheck, launchStartRange } from '../../lib/visitante.js';
import { cn } from '../../lib/utils.js';
import { Calendario, Horarios } from './DiaEHora.jsx';
import { ACESA, Aviso, Chave, Grupo, JanelaDaFicha, Linha, Muda, Opcao, Passos, Redondo, TituloDoPasso } from './JanelaDaFicha.jsx';

const ICONES = { aula: Dumbbell, passe: Gift, visita: MapPin, mensagem: MessageCircle, ligacao: Phone };
const dm = (iso) => `${iso.slice(8)}/${iso.slice(5, 7)}`;
const diaDaSemana = (iso, estilo) => dataDe(iso).toLocaleDateString('pt-BR', { weekday: estilo }).replace('.', '');
const maiuscula = (t) => t[0].toUpperCase() + t.slice(1);
const quando = (a) => `${maiuscula(diaDaSemana(a.d, 'long'))}, ${dm(a.d)}, às ${a.h}`;
const quandoDe = (em) => `${em.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })}, às ${horaDe(em)}`;
const NENHUM = [];

export function AgendarDaFicha({ ficha, lead, appUser, modo = 'agendar', onFechar }) {
  const {
    scheduleStart, handleWizardConfirm, confirmFreepass, saveAulaMove, aulaMove, activeUsers, freepassChoice, freepasses, firstName, horariosOn,
    registrosDosHorarios, erroDosHorarios, agendamentosDoLead, lerHorariosAte, podeEncaixar, irEncaixar, pendingAula, canFreepass, isReadOnly, freepassTypes,
  } = ficha;
  const { modalities, units, professores, horariosExperimental, horariosVisita } = useGeneralConfig();
  const mods = modalities || NENHUM;
  const unidades = units || NENHUM;
  const agora = new Date();
  const hoje = chaveDoDia(agora);
  const emPerda = lead.status === 'Perda';
  const podeDar = canFreepass && !isReadOnly && !emPerda;
  const soMudarAula = modo === 'aula';
  const freshId = modo === 'agendar' ? scheduleStart.freepassId || null : null;
  const remarcar = modo === 'agendar' && Boolean(scheduleStart.remarcar);
  const professoresDe = (mod) => professorsForModality(professores, mods, mod);

  const [est, setEst] = useState(() => {
    if (soMudarAula) return { ...estadoVazio(hoje), tipo: 'aula', mod: aulaMove.aula.modality || null, prof: professoresDoRegistro(aulaMove.aula, professoresDe(aulaMove.aula.modality)) };
    if (modo === 'passe') return { ...estadoVazio(hoje), tipo: 'passe' };
    return estadoInicial({ inicio: scheduleStart, hoje, lead, pendingAula, modalities: mods, units: unidades, escolha: emPerda ? null : freepassChoice, professoresDe });
  });
  const muda = (x) => setEst((e) => ({ ...e, ...x }));
  const [vez, setVez] = useState(0);
  const [salvando, setSalvando] = useState(false);

  const { tipo, mod, passe, un, aulas, prof, cada, encaixe, obs } = est;
  const T = TIPOS_DO_AGENDAR[tipo];
  const contato = ehContato(tipo);
  const comAula = tipo === 'aula' || tipo === 'passe';
  const N = aulas.length;
  const aula = aulas[vez] || aulas[0];
  const novoPasse = passe?.kind === 'launch' ? passe.type : null;
  const porDias = novoPasse?.kind === FREEPASS_KINDS.DIAS;
  const soInicio = tipo === 'passe' && porDias;

  // ── Os passos ──
  const outros = (activeUsers || NENHUM).filter((u) => u.id !== lead.consultantId);
  const passos = passosDoAgendar({
    tipo, comTipo: modo === 'agendar' && !scheduleStart.type, comPasse: !emPerda && !freshId, soInicio, comQuem: outros.length > 0, soMudarAula,
  });

  // ── Os horários cadastrados da modalidade ou da unidade ──
  const tipoDoHorario = tipo === 'visita' ? TIPOS_DE_HORARIO.VISITA : TIPOS_DE_HORARIO.AULA;
  const horarios = horariosOn && !contato && tipo
    ? horariosPara({ horarios: (tipo === 'visita' ? horariosVisita : horariosExperimental) || NENHUM, tipo: tipoDoHorario, modalidade: mod, unidade: un, modalities: mods, units: unidades })
    : NENHUM;
  const daLista = horarios.length > 0;
  // O que este agendamento move não ocupa o horário: o que o lead tinha marcado,
  // só a aula reaproveitada no freepass sozinho e nada na aula a mais do freepass.
  const reusada = tipo === 'passe' ? reusablePendingAula({ lead, pendingAula, modalidadeName: mod }) : null;
  const ignorarIds = soMudarAula ? [aulaMove.aula.id] : freshId ? NENHUM : tipo === 'passe' && passe?.kind !== 'use' ? (reusada ? [reusada.id] : NENHUM) : agendamentosDoLead;
  const linhasDe = (iso) => horariosDoDia({
    horarios, dia: dataDe(iso), registros: registrosDosHorarios || NENHUM, agora, tipo: tipoDoHorario, modalities: mods, units: unidades, ignorarIds,
  });
  const horarioDe = (a) => (daLista && a.d && a.h ? linhasDe(a.d).find((l) => l.horario.inicio === a.h)?.horario || null : null);
  const tomados = soMudarAula ? aulaMove.taken.map((d) => chaveDoDia(d)) : NENHUM;
  const quandoArgs = {
    aulas, linhasDe: daLista ? linhasDe : null, lendo: registrosDosHorarios === null, erro: Boolean(erroDosHorarios), encaixe: encaixe?.at || null, tomados,
  };

  // ── O que falta em cada passo ──
  const profDe = (i) => (cada ? aulas[i].prof || NENHUM : prof);
  const faltaDo = (p) => ({
    tipo: !tipo && 'Escolha o que marcar.',
    mod: !mod && 'Escolha a modalidade.',
    passe: !passe && 'Escolha uma das opções.',
    un: !un && 'Escolha a unidade.',
    quando: faltaNoQuando({ ...quandoArgs, agora }),
    prof: !aulas.every((_, i) => profDe(i).length) && (cada ? 'Escolha um para cada aula.' : 'Escolha quem vai dar a aula.'),
  }[p] || '');
  // O Remarcar e o cartão do freepass já sabem quase tudo: a janela abre no
  // primeiro passo que falta, ou em "Dia e horário".
  const [passo, setPasso] = useState(() => {
    const vem = passos.find((p) => p !== 'fim' && faltaDo(p));
    return vem || (passos.includes('prof') && scheduleStart.encaixe ? 'prof' : 'fim');
  });
  const atual = passos.includes(passo) ? passo : passos[0];
  const i = passos.indexOf(atual);

  const topoRef = useRef(null);
  const andou = useRef(false);
  useEffect(() => { if (andou.current) topoRef.current?.focus(); }, [atual]);
  const ir = (p) => { andou.current = true; setPasso(p); };
  // `est` ainda é o de antes do clique, então o próximo passo sai da ordem nova.
  const seguir = (novo = est) => {
    const ordem = passosDoAgendar({
      tipo: novo.tipo, comTipo: passos.includes('tipo'), comPasse: !emPerda && !freshId, comQuem: outros.length > 0, soMudarAula,
      soInicio: novo.tipo === 'passe' && novo.passe?.type?.kind === FREEPASS_KINDS.DIAS,
    });
    const j = ordem.indexOf(atual);
    ir(remarcar ? ordem.slice(j + 1).find((p) => p !== 'quem' && faltaDo(p)) || 'fim' : ordem[j + 1]);
  };
  const escolher = (x) => { const novo = { ...est, ...x }; setEst(novo); seguir(novo); };

  // ── As escolhas ──
  const vazias = (q, de = aulas) => Array.from({ length: q }, (_, k) => de[k] || { d: null, h: null, prof: [] });
  const escolherModalidade = (nome) => {
    if (nome === mod) { seguir(); return; }
    setVez(0);
    escolher({ mod: nome, passe: emPerda ? { kind: 'avulsa' } : null, aulas: encaixe ? aulas.slice(0, 1) : vazias(1, []), prof: [], cada: false });
  };
  const escolherPasse = (novo) => {
    const q = novo.kind === 'launch' && novo.type.kind === FREEPASS_KINDS.AULAS ? novo.type.quantity : 1;
    setVez(0);
    // A aula pendente da mesma modalidade vira a 1ª do freepass por aulas.
    const em = novo.kind === 'launch' && !aulas[0].d ? getSafeDateOrNull(reusada?.scheduledFor) : null;
    const comeca = em ? [{ d: chaveDoDia(em), h: horaDe(em), prof: professoresDoRegistro(reusada, professoresDe(mod)) }] : aulas;
    escolher({ passe: novo, aulas: vazias(q, comeca), cada: false, ...(em && !prof.length && { prof: comeca[0].prof }) });
  };
  const porNaAula = (x) => aulas.map((a, k) => (k === vez ? { ...a, ...x } : a));
  const horariosRef = useRef(null);
  const escolherDia = (d) => {
    lerHorariosAte(dataDe(d));
    const serve = aula.h && (daLista ? linhasDe(d).some((l) => l.horario.inicio === aula.h && l.estado === 'livre') : instanteDe(d, aula.h) > agora);
    muda({ aulas: porNaAula({ d, h: serve ? aula.h : null }), encaixe: null });
    // No celular os horários ficam embaixo do mês, fora da vista.
    requestAnimationFrame(() => horariosRef.current?.scrollIntoView?.({ block: 'nearest' }));
  };
  const escolherHora = (h) => {
    const novas = porNaAula({ h });
    muda({ aulas: novas, encaixe: null });
    const proxima = novas.findIndex((a) => !a.d || !a.h);
    if (proxima >= 0) setVez(proxima);
  };
  const repetir = () => {
    const novas = repetirPorSemana(aulas);
    lerHorariosAte(dataDe(novas[N - 1].d));
    muda({ aulas: novas });
  };
  // Com a lista, o dia sem horário livre fica fechado; enquanto os ocupados não
  // chegam, só o dia sem horário nenhum.
  const fechado = (d) => tomados.includes(d) || aulas.some((a, k) => k !== vez && a.d === d)
    || (daLista && (registrosDosHorarios === null ? !linhasDe(d).some((l) => l.estado !== 'passou') : !livresNoDia(linhasDe(d))));

  // ── Gravar ──
  const vivo = useRef(true);
  useEffect(() => { vivo.current = true; return () => { vivo.current = false; }; }, []);
  const gestor = can(appUser, ACTIONS.FREEPASS_REPETIR);
  const confere = novoPasse && tipo === 'passe' ? launchCheck({ type: novoPasse, freepasses, modalidadeName: mod, gestor }) : null;
  const gravar = async () => {
    // A janela pode ter ficado aberta até o horário passar ou lotar.
    if (!soInicio && faltaNoQuando({ ...quandoArgs, agora: new Date() })) { ir('quando'); return; }
    setSalvando(true);
    let ok;
    if (soMudarAula) ok = await saveAulaMove(aulasDoPedido(est, horarioDe)[0]);
    else if (soInicio) ok = await confirmFreepass({ type: novoPasse, modalidadeName: mod, startsAt: dataDe(est.ini) });
    else if (tipo === 'passe' && novoPasse) ok = await confirmFreepass({ type: novoPasse, modalidadeName: mod, aulas: aulasDoPedido(est, horarioDe), note: obs.trim() });
    else {
      const dono = est.quem ? outros.find((u) => u.id === est.quem) : null;
      ok = await handleWizardConfirm(montarPedido({ est, horarioDe, dono, fresh: Boolean(freshId) }));
    }
    if (!vivo.current) return;
    setSalvando(false);
    if (ok === true) onFechar();
  };

  // ── Os textos ──
  const nomesDe = (ids) => (ids.includes(SOLO_TRAINING) ? SOLO_TRAINING_LABEL : nomesJuntos(ids.map((id) => professorNameById(professores, id) || 'Professor')));
  const nomeDoDono = lead.consultantName || 'Responsável pelo lead';
  const quemFala = est.quem ? outros.find((u) => u.id === est.quem)?.name || nomeDoDono : nomeDoDono;
  const ate = porDias ? maisDias(soInicio ? est.ini : aulas[0].d || hoje, novoPasse.quantity - 1) : null;
  const marcadas = aulas.every((a) => a.d && a.h);
  const valores = {
    tipo: tipo === 'aula' ? 'Aula' : T?.nome,
    mod, un,
    passe: !passe ? '' : passe.kind === 'launch' ? novoPasse.name : passe.kind === 'use' ? passe.nome : 'Sem freepass',
    quando: marcadas ? (N > 1 ? `${N} marcadas` : `${dm(aulas[0].d)}, ${aulas[0].h}`) : '',
    inicio: dm(est.ini),
    prof: cada ? 'Um por aula' : prof.length > 1 ? `${prof.length} professores` : prof.length ? nomesDe(prof) : '',
    quem: quemFala.split(' ')[0],
  };
  const titulo = soMudarAula ? `Remarcar a ${aulaMove.number}ª aula` : remarcar ? `Remarcar ${contato ? T.nome.toLowerCase() : tipo === 'visita' ? 'visita' : 'aula'}` : T?.nome || 'Agendar';
  const acao = soMudarAula || remarcar ? 'Remarcar' : confere?.confirm ? 'Dar mesmo assim' : soInicio ? 'Dar o freepass' : novoPasse ? 'Dar o freepass e agendar' : 'Agendar';
  // O que o agendamento novo substitui: um compromisso por vez no lead.
  const de = soMudarAula ? aulaMove.aula.scheduledFor : !remarcar ? null : contato ? lead.nextFollowUp : lead.appointmentScheduledFor;
  const emAntes = getSafeDateOrNull(de);
  const notaDoAntes = emAntes ? `${emAntes < agora ? 'Era' : 'Hoje está marcado para'} ${quandoDe(emAntes)}.` : null;

  return (
    <JanelaDaFicha
      titulo={titulo} sub={lead.name} assunto={T?.assunto || 'roxo'} Icone={ICONES[tipo] || CalendarDays} tamanho="larga"
      botao={atual === 'fim' ? acao : 'Continuar'} onConfirmar={() => (atual === 'fim' ? gravar() : seguir())}
      falta={faltaDo(atual)} salvando={salvando} onVoltar={() => (i > 0 ? ir(passos[i - 1]) : onFechar())} onFechar={onFechar}
    >
      {tipo && <Passos passos={passos} atual={atual} nomes={NOMES_DOS_PASSOS} valores={valores} onIr={ir} />}
      <div key={atual} data-falta={faltaDo(atual) ? '' : undefined} className="flex animate-in flex-col gap-4 duration-200 fade-in-0 slide-in-from-right-2 sm:min-h-[min(420px,calc(100dvh-300px))]">
        {atual === 'tipo' && (
          <>
            <TituloDoPasso ref={topoRef}>O que marcar com {firstName}?</TituloDoPasso>
            <Grupo>
              {Object.entries(TIPOS_DO_AGENDAR).filter(([id]) => id !== 'passe' || podeDar).map(([id, t]) => (
                <Opcao key={id} nome={t.nome} nota={t.nota} Icone={ICONES[id]} assunto={t.assunto} ligada={tipo === id} onClick={() => { if (id === tipo) seguir(); else { setVez(0); escolher({ ...estadoVazio(hoje), obs, tipo: id }); } }} />
              ))}
            </Grupo>
          </>
        )}

        {atual === 'mod' && (
          <>
            <TituloDoPasso ref={topoRef}>{tipo === 'passe' ? 'Freepass de qual modalidade?' : 'Aula de qual modalidade?'}</TituloDoPasso>
            {mods.length ? (
              <Grupo>{mods.map((m) => <Opcao key={m.id} nome={m.name} ligada={mod === m.name} onClick={() => escolherModalidade(m.name)} />)}</Grupo>
            ) : <Aviso>Nenhuma modalidade cadastrada. Cadastre em Configurações, Academia, Modalidades e unidades.</Aviso>}
          </>
        )}

        {atual === 'un' && (
          <>
            <TituloDoPasso ref={topoRef}>Em qual unidade?</TituloDoPasso>
            {unidades.length ? (
              <Grupo>{unidades.map((u) => <Opcao key={u.id} nome={u.name} nota={u.address} ligada={un === u.name} onClick={() => { if (u.name === un) seguir(); else escolher({ un: u.name, aulas: encaixe ? aulas : vazias(1, []) }); }} />)}</Grupo>
            ) : <Aviso>Nenhuma unidade cadastrada. Cadastre em Configurações, Academia, Modalidades e unidades.</Aviso>}
          </>
        )}

        {atual === 'passe' && (
          <PassoDoFreepass
            topoRef={topoRef} nome={firstName} mod={mod} passe={passe} sozinho={tipo === 'passe'} gestor={gestor} freepasses={freepasses}
            escolha={freepassChoice(mod)} tipos={(freepassTypes || NENHUM).filter((t) => t.ativo && t.modalidadeId === mods.find((m) => m.name === mod)?.id)} onEscolher={escolherPasse}
          />
        )}

        {atual === 'inicio' && (
          <>
            <TituloDoPasso ref={topoRef} nota="Pode ser qualquer dia para a frente, ou até 7 dias atrás.">Quando o freepass começa?</TituloDoPasso>
            <div className="grid items-start gap-5 sm:grid-cols-2">
              <Calendario valor={est.ini} min={chaveDoDia(launchStartRange(agora).min)} hoje={hoje} onEscolher={(ini) => muda({ ini })} />
              <Muda nome="Pode treinar" de={dm(est.ini)} para={dm(ate)}>{novoPasse.quantity === 1 ? 'É 1 dia só.' : `São ${novoPasse.quantity} dias, contando o primeiro.`}</Muda>
            </div>
          </>
        )}

        {atual === 'quando' && (
          <>
            <TituloDoPasso ref={topoRef} nota={notaDoAntes}>{N > 1 ? `Marque as ${N} aulas` : tipo === 'mensagem' ? 'Quando escrever?' : tipo === 'ligacao' ? 'Quando ligar?' : 'Que dia e horário?'}</TituloDoPasso>
            {N > 1 && <AulasDoFreepass aulas={aulas} vez={vez} onVez={setVez} onRepetir={repetir} />}
            {reusada && novoPasse && getSafeDateOrNull(reusada.scheduledFor) && (
              <p className="px-1 text-[14px] text-muted-foreground">A aula já marcada para {quandoDe(getSafeDateOrNull(reusada.scheduledFor))} vira a 1ª deste freepass.</p>
            )}
            {encaixe && (
              <Aviso titulo={`Encaixe pela Agenda: ${quandoDe(encaixe.at)}`}>
                {encaixe.aceitos?.length ? 'Passa da vaga de um horário cheio, como você confirmou.' : 'Ocupa uma vaga de cada horário que cruza.'} Para trocar, escolha outro horário aqui.
              </Aviso>
            )}
            {contato && <Atalhos hoje={hoje} valor={aula.d} onEscolher={escolherDia} />}
            <div className="grid items-start gap-5 sm:grid-cols-2">
              <Calendario
                key={vez} valor={aula.d} abre={aulas[vez - 1]?.d} min={hoje} hoje={hoje} fechado={fechado} onEscolher={escolherDia} onMes={(d) => lerHorariosAte(dataDe(d))}
                marcados={N > 1 ? Object.fromEntries(aulas.map((a, k) => [a.d, k + 1]).filter(([d]) => d)) : undefined}
              />
              <div ref={horariosRef} className="min-w-0 sm:h-full">
                <Horarios
                  dia={aula.d} hora={aula.h} onEscolher={escolherHora} linhas={daLista && aula.d ? linhasDe(aula.d) : null} horas={aula.d && !daLista ? horasLivresDo(aula.d, agora) : NENHUM}
                  lendo={registrosDosHorarios === null} erro={Boolean(erroDosHorarios)}
                />
              </div>
            </div>
            {daLista && podeEncaixar && !freshId && !soMudarAula && N === 1 && tipo !== 'passe' && (
              <Button type="button" variant="ghost" size="lg" className="self-start text-muted-foreground" onClick={() => irEncaixar({ tipo: tipo === 'visita' ? 'visita' : 'aula', modalidade: mod, unidade: un })}>
                <Clock data-icon="inline-start" />Encaixar em outro horário
              </Button>
            )}
          </>
        )}

        {atual === 'prof' && (
          <>
            <TituloDoPasso ref={topoRef} nota={cada ? null : N > 1 ? `Vale para as ${N} aulas.` : 'Pode escolher mais de um.'}>Quem dá a aula?</TituloDoPasso>
            {professoresDe(mod).length === 0 && <Aviso>Nenhum professor cadastrado em {mod}. Cadastre em Configurações, Equipe, ou marque Treina sozinho.</Aviso>}
            {!cada && <Professores lista={professoresDe(mod)} valor={prof} nome={firstName} onMudar={(ids) => muda({ prof: ids })} />}
            {cada && aulas.map((a, k) => (
              <Professores
                key={k} titulo={`${k + 1}ª aula, ${diaDaSemana(a.d, 'short')} ${dm(a.d)}, às ${a.h}`} lista={professoresDe(mod)} valor={a.prof || NENHUM} nome={firstName}
                onMudar={(ids) => muda({ aulas: aulas.map((b, j) => (j === k ? { ...b, prof: ids } : b)) })}
              />
            ))}
            {N > 1 && <Grupo><Chave nome="Um professor para cada aula" ligada={cada} onMudar={(v) => muda({ cada: v, ...(v && { aulas: aulas.map((a) => ({ ...a, prof: a.prof?.length ? a.prof : prof })) }) })} /></Grupo>}
          </>
        )}

        {atual === 'quem' && (
          <>
            <TituloDoPasso ref={topoRef} nota="A tarefa entra na Meta dessa pessoa no dia.">{tipo === 'mensagem' ? 'Quem vai escrever?' : 'Quem vai ligar?'}</TituloDoPasso>
            <Grupo>
              <Opcao nome={nomeDoDono} nota={lead.consultantName ? `Responsável por ${firstName}` : null} ligada={!est.quem} onClick={() => escolher({ quem: '' })} />
              {outros.map((u) => <Opcao key={u.id} nome={u.name} ligada={est.quem === u.id} onClick={() => escolher({ quem: u.id })} />)}
            </Grupo>
          </>
        )}

        {atual === 'fim' && (
          <>
            <TituloDoPasso ref={topoRef}>Está tudo certo?</TituloDoPasso>
            <Grupo>
              {mod && <Linha nome="Modalidade">{mod}</Linha>}
              {un && <Linha nome="Unidade">{un}</Linha>}
              {soInicio ? <Linha nome="Começa em">{quando({ d: est.ini, h: '' }).replace(', às ', '')}</Linha> : aulas.map((a, k) => (
                <Linha key={k} nome={N > 1 ? `${k + 1}ª aula` : 'Quando'} nota={cada ? nomesDe(a.prof) : null}><span className="font-semibold">{quando(a)}</span></Linha>
              ))}
              {comAula && !soInicio && !cada && <Linha nome={prof.length > 1 ? 'Professores' : 'Professor'}>{nomesDe(prof)}</Linha>}
              {contato && <Linha nome="Quem fala">{quemFala}</Linha>}
              {encaixe && <Linha nome="Encaixe">Fora da lista de horários</Linha>}
            </Grupo>
            {novoPasse && (
              <Muda nome={`Freepass de ${mod}`} para={porDias ? `${novoPasse.name}, até ${dm(ate)}` : novoPasse.name}>{firstName} vira Visitante enquanto o freepass corre.</Muda>
            )}
            {passe?.kind === 'use' && <Muda nome={`Freepass de ${mod}`} para={passe.nome}>{passe.moving ? 'A aula continua nesse freepass.' : 'A aula entra nesse freepass.'}</Muda>}
            {confere?.confirm && <Aviso titulo={`${firstName} já teve um freepass de ${mod}`}>Só o gestor dá outro. Confira antes de confirmar.</Aviso>}
            {!soInicio && !soMudarAula && (
              <Textarea aria-label="Anotação" placeholder="Anotação, se quiser" rows={2} value={obs} onChange={(e) => muda({ obs: e.target.value })} className="min-h-0 resize-none rounded-[20px] border-0 bg-muted px-4 py-3 text-[16px] shadow-none md:text-[15px] dark:bg-muted" />
            )}
          </>
        )}
      </div>
    </JanelaDaFicha>
  );
}

// O que a aula faz com o freepass, ou qual freepass dar. `escolha` é a conta da
// ficha (freepassChoiceFor): usar o que corre, lançar um tipo ou aula avulsa.
function PassoDoFreepass({ topoRef, nome, mod, passe, sozinho, gestor, freepasses, escolha, tipos, onEscolher }) {
  if (escolha.kind === 'loading' || freepasses === null) {
    return <TituloDoPasso ref={topoRef} nota="Conferindo os freepass da pessoa.">Freepass</TituloDoPasso>;
  }
  const corre = escolha.freepass;
  const ordenados = [...tipos.filter((t) => t.padrao), ...tipos.filter((t) => !t.padrao)];
  const trava = sozinho && tipos.length ? launchCheck({ type: tipos[0], freepasses, modalidadeName: mod, gestor }) : null;
  const podeDar = sozinho ? tipos.length > 0 && !trava?.block : escolha.kind === 'launch';
  const usar = escolha.kind === 'use' && (
    <Opcao
      nome={escolha.moving ? `Continuar no freepass ${corre.typeName}` : 'Usar esse freepass'} nota={escolha.moving ? freepassLongText(corre) : 'A aula entra nele'}
      Icone={Ticket} assunto="ciano" ligada={passe?.kind === 'use'} onClick={() => onEscolher({ kind: 'use', freepassId: corre.id, moving: Boolean(escolha.moving), nome: corre.typeName })}
    />
  );
  const avulsa = !sozinho && (
    <Opcao nome={usar || podeDar ? 'Só a aula, sem freepass' : 'Aula sem freepass'} nota={`${nome} faz uma aula avulsa`} Icone={Dumbbell} assunto="neutro" ligada={passe?.kind === 'avulsa'} onClick={() => onEscolher({ kind: 'avulsa' })} />
  );
  const titulo = corre ? `${nome} já tem um freepass de ${mod}` : sozinho ? `Qual freepass de ${mod}?` : podeDar ? 'Vai com freepass?' : 'Essa aula fica avulsa';
  const nota = corre ? `${corre.typeName}. ${freepassLongText(corre)}.` : podeDar && !trava ? `${nome} ainda não usou o freepass de ${mod}.` : null;
  return (
    <>
      <TituloDoPasso ref={topoRef} nota={nota}>{titulo}</TituloDoPasso>
      {(usar || (corre && avulsa)) && <Grupo>{usar}{avulsa}</Grupo>}
      {podeDar && (
        <Grupo titulo={corre ? 'Ou dar outro freepass' : sozinho ? null : 'Dar um freepass junto'}>
          {ordenados.map((t) => (
            <Opcao
              key={t.id} nome={t.name} selo={t.padrao ? 'Padrão' : null} Icone={Ticket} assunto="ciano" ligada={passe?.kind === 'launch' && passe.type.id === t.id}
              nota={t.kind === FREEPASS_KINDS.DIAS ? `${freepassQuantityText(t)}, treina quando quiser` : t.quantity > 1 ? `Você marca as ${t.quantity} aulas agora` : 'Uma aula com horário marcado'}
              onClick={() => onEscolher({ kind: 'launch', type: t })}
            />
          ))}
        </Grupo>
      )}
      {!usar && !corre && avulsa && <Grupo>{avulsa}</Grupo>}
      {sozinho && !tipos.length && <Aviso>{mod} não tem freepass cadastrado. O gestor cadastra em Configurações, Vendas, Planos.</Aviso>}
      {trava && <Aviso>{trava.block || `${nome} já teve um freepass de ${mod}. Você pode dar outro mesmo assim.`}</Aviso>}
      {!sozinho && escolha.kind === 'avulsa' && <Aviso>{freepassChoiceText(escolha, mod).replace('Aula avulsa: ', '').replace(/^./, (c) => c.toUpperCase())}.{escolha.reason === 'repeated' ? ' O gestor pode dar outro em Freepass.' : ''}</Aviso>}
    </>
  );
}

function AulasDoFreepass({ aulas, vez, onVez, onRepetir }) {
  const [primeira] = aulas;
  const faltam = aulas.some((a) => !a.d || !a.h);
  return (
    <div className="flex flex-col gap-2">
      <div role="group" aria-label="Aulas do freepass" className={cn('grid gap-2', aulas.length === 2 ? 'grid-cols-2' : 'grid-cols-3')}>
        {aulas.map((a, k) => (
          <button
            key={k} type="button" aria-pressed={vez === k} onClick={() => onVez(k)}
            className={cn('min-h-[58px] rounded-[16px] px-3 py-2 text-left outline-none focus-visible:anel-foco', vez === k ? ACESA : 'bg-muted hover:bg-secondary')}
          >
            <span className="flex items-center gap-1 text-[13px]">{k + 1}ª aula{a.d && a.h && <Check className="size-3.5 text-tranquilo-texto" strokeWidth={3} role="img" aria-label="marcada" />}</span>
            <span className="block text-[14px] leading-5 font-semibold tabular-nums sm:text-[15px]">
              {a.d ? <><span className="max-sm:block">{diaDaSemana(a.d, 'short')}, {dm(a.d)}</span> {a.h && <span className="max-sm:block">{a.h}</span>}</> : <span className="font-normal text-muted-foreground">Marcar</span>}
            </span>
          </button>
        ))}
      </div>
      {primeira.d && primeira.h && faltam && (
        <Button type="button" variant="ghost" size="lg" className="self-start text-marca-texto" onClick={onRepetir}>
          <Repeat data-icon="inline-start" />Repetir na mesma hora, uma por semana
        </Button>
      )}
    </div>
  );
}

function Atalhos({ hoje, valor, onEscolher }) {
  const itens = [[maisDias(hoje, 1), 'Amanhã'], [maisDias(hoje, 3), 'Em 3 dias'], [maisDias(hoje, 7), 'Em 1 semana'], [maisDias(hoje, 15), 'Em 15 dias'], [maisMeses(hoje, 1), 'Em 1 mês']];
  return (
    <div role="group" aria-label="Atalhos" className="flex flex-wrap gap-2">
      {itens.map(([d, nome]) => (
        <button key={nome} type="button" aria-pressed={valor === d} onClick={() => onEscolher(d)} className={cn('inline-flex min-h-9 items-center rounded-full px-3.5 text-[14px] outline-none focus-visible:anel-foco pointer-coarse:min-h-11', valor === d ? cn(ACESA, 'font-semibold') : 'bg-muted hover:bg-secondary')}>{nome}</button>
      ))}
    </div>
  );
}

// Um ou mais professores; "Treina sozinho" não junta com professor.
export function Professores({ titulo = null, lista, valor, nome, onMudar }) {
  const alternar = (id) => {
    if (valor.includes(id)) onMudar(valor.filter((x) => x !== id));
    else onMudar(id === SOLO_TRAINING ? [id] : [...valor.filter((x) => x !== SOLO_TRAINING), id]);
  };
  return (
    <Grupo titulo={titulo}>
      <div role="group" aria-label={titulo ? `Professores da ${titulo}` : 'Professores'} className="divide-y divide-border">
        {[...lista.map((p) => [p.id, p.nome]), [SOLO_TRAINING, SOLO_TRAINING_LABEL, `Sem professor com ${nome}`]].map(([id, texto, nota]) => (
          <label key={id} className="flex min-h-14 cursor-pointer items-center gap-3 px-4 py-2 text-[16px] hover:bg-foreground/[.03] has-focus-visible:anel-foco has-focus-visible:ring-inset">
            <input type="checkbox" checked={valor.includes(id)} onChange={() => alternar(id)} className="sr-only" />
            <span className="min-w-0 flex-1 font-medium">{texto}{nota && <span className="block text-[13px] font-normal text-muted-foreground">{nota}</span>}</span>
            <Redondo ligado={valor.includes(id)} />
          </label>
        ))}
      </div>
    </Grupo>
  );
}

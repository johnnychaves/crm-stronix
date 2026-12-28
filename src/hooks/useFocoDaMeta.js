// O Foco agora da Meta diária do consultor: qual tarefa está no Agora, a fila, o
// Pular, a faixa de urgência, a pergunta da volta do contato, o Concluir com
// Desfazer e os atalhos do teclado. Dividido pelas duas telas: a MetaFocoScreen
// (Stronilead) e a MetaGestao. O porquê de cada regra está no começo da MetaFocoScreen.
import { useEffect, useMemo, useRef, useState } from 'react';
import { FOCO_ESPERA, esperaDispensaKey, faixaEspera, faixaFor, inFoco, isAppt, pendingEntries, pickAgora, rankFoco, withSkipped } from '../lib/metaFoco.js';
import { dgDateKey } from '../lib/dailyGoal.js';
import { getLeadAppointmentDate } from '../lib/leads.js';
import { focoTabs, morningText } from '../lib/metaFocoTexts.js';
import { tipoDaTarefa } from '../lib/desfechoAtrasado.js';
import { useAgoraShortcuts } from './useAgoraShortcuts.js';
import { DESFAZER_MS, useConcluirComDesfazer } from './useConcluirComDesfazer.js';

const NONE = [];
const HOLD_AFTER_PAUSE_MS = 3000;
const CALL_QUESTION_MS = 1500;
// O WhatsApp abre em outra aba na hora. Se em 5 s a aba não saiu de vista (o
// navegador barrou a aba nova), a pergunta desarma, para não aparecer na
// próxima vez que a pessoa trocar de janela por outro motivo.
const WHATSAPP_LEAVE_MS = 5000;
// O prazo do Desfazer passaria da meia-noite? Lê o relógio de verdade, e não o
// `now` da tela, que fica parado na pausa por inatividade.
const prazoViraODia = () => dgDateKey(new Date(Date.now() + DESFAZER_MS)) !== dgDateKey(new Date());

export function useFocoDaMeta({
  strip, processedLeads, esperas = NONE, now, sla, renewalCheckpoints, foco, onFoco, doneSlots,
  onOutcome, onOutcomePopup, onConclude, onWhatsapp, onStronizap = null, onCall, somenteLeitura = null,
}) {
  const aviso = useConcluirComDesfazer();
  const opts = useMemo(() => ({ sla, renewalCheckpoints }), [sla, renewalCheckpoints]);
  // As tarefas da meta e as esperas ("Respondeu, aguardando você", calculadas
  // na DailyGoalView por metaEspera.js), numa fila só. A espera não conta no
  // total do dia: só entra na ordem.
  const entries = useMemo(() => {
    const fora = new Set(aviso.escondidas);
    return [...pendingEntries(processedLeads), ...esperas].filter((e) => !fora.has(e.key));
  }, [processedLeads, esperas, aviso.escondidas]);
  const tabs = useMemo(() => focoTabs(entries, now, opts), [entries, now, opts]);
  // Pular e "Agora não" valem só no dia: a chave da tarefa (lead e categoria)
  // se repete no dia seguinte, e a aba fica aberta de um dia para o outro.
  const today = dgDateKey(now);
  const [skip, setSkip] = useState({ day: today, keys: [] });
  const skipped = skip.day === today ? skip.keys : NONE;
  const ranked = useMemo(
    () => rankFoco(entries.filter((e) => inFoco(e.slug, foco)), now, opts),
    [entries, foco, now, opts]
  );
  const list = useMemo(() => withSkipped(ranked, skipped), [ranked, skipped]);

  // A escolha do Agora. `foco` guarda em que foco ela foi feita: trocar de foco
  // é uma ação, e o Agora passa a ser o primeiro do foco novo.
  const [sel, setSel] = useState({ key: null, pinned: false, foco });
  const agora = pickAgora(list, sel.foco === foco ? sel.key : null);
  const agoraKey = agora ? agora.key : null;
  if (sel.key !== agoraKey || sel.foco !== foco) setSel({ key: agoraKey, pinned: false, foco });
  const pinned = sel.pinned && sel.key === agoraKey;
  // A visita ou a aula de outro dia sem desfecho (em Atrasados) age como a de
  // hoje: pede Compareceu ou Não compareceu, e não pergunta "Conversou com…?".
  const tipo = agora ? tipoDaTarefa(agora, now) : null;

  // Escolher uma linha da fila leva o foco do teclado ao Agora, que rola para a
  // vista. O "Voltar à ordem sugerida", o "Ver todos", o "Ir agora" e a resposta
  // da pergunta de volta também, porque somem com o clique e o foco cairia no
  // body. O pedido só se cumpre quando o Agora já está na tela: o "Ver todos"
  // troca o endereço, e o Agora chega num render seguinte.
  const agoraRef = useRef(null);
  const focusAgora = useRef(false);
  useEffect(() => {
    if (!focusAgora.current || !agoraRef.current) return;
    focusAgora.current = false;
    agoraRef.current.focus();
  });

  // A faixa de urgência. "Agora não" guarda a tarefa com a classe em que foi
  // dispensada, e ela volta se a classe mudar (faixaFor). Na volta da pausa por
  // inatividade a faixa espera 3 s, para os dados novos chegarem antes de ela
  // avisar de algo que talvez já tenha sido feito em outra tela.
  const [dispensa, setDispensa] = useState({ day: today, map: new Map() });
  const dispensadas = dispensa.day === today ? dispensa.map : null;
  const [liveAntes, setLiveAntes] = useState(strip.live);
  const [segurando, setSegurando] = useState(false);
  if (liveAntes !== strip.live) {
    setLiveAntes(strip.live);
    setSegurando(strip.live);
  }
  useEffect(() => {
    if (!segurando) return undefined;
    const t = setTimeout(() => setSegurando(false), HOLD_AFTER_PAUSE_MS);
    return () => clearTimeout(t);
  }, [segurando]);
  // A faixa de sempre (classes 0 e 1) vem primeiro. Sem ela, a da espera com
  // 30 minutos de expediente (faixaEspera). As duas olham a lista já recortada
  // pelo "Foco em". A de sempre olha a ordem sem o Pular: com a tarefa pulada
  // no fim da lista, a visita pulada nunca mais avisava, nem quando passava da
  // hora. O Pular vale como o "Agora não" (skipAgora), e ela volta se a classe mudar.
  const urgente = segurando ? null : (faixaFor(ranked, agora, dispensadas) || faixaEspera(list, agora, dispensadas, now));

  // A pergunta "Conversou com…?" na volta do contato. Depois do WhatsApp, ela
  // aparece quando a aba volta a ficar visível ou a janela volta a ter o foco
  // (o WhatsApp abre em outra aba ou no aplicativo). Depois da ligação, que
  // não tira a pessoa da aba, aparece 1,5 s depois do clique. Visita e aula
  // não perguntam: o próximo passo é o desfecho. Lead sem telefone de contato
  // não abre nada, e aí não há o que perguntar.
  // Com a prova do Stronizap no Agora (zapProofToday, Parte B) a pergunta não
  // existe: ela não arma, e a que estava aberta sai. O AgoraCard leva o foco ao
  // Concluir da faixa.
  const prova = agora && !isAppt(tipo) ? agora.lead.zapProofToday || null : null;
  const [retorno, setRetorno] = useState(null);
  if (retorno && (retorno.key !== agoraKey || prova)) setRetorno(null);
  useEffect(() => {
    if (!retorno || retorno.pronto) return undefined;
    const pronto = () => setRetorno((r) => (r && r.key === retorno.key ? { ...r, pronto: true } : r));
    if (retorno.via === 'ligacao') {
      const t = setTimeout(pronto, CALL_QUESTION_MS);
      return () => clearTimeout(t);
    }
    let saiu = document.visibilityState === 'hidden';
    const sair = () => { saiu = true; };
    const voltar = () => { if (saiu) pronto(); };
    const onVis = () => (document.visibilityState === 'hidden' ? sair() : voltar());
    const desarma = setTimeout(() => {
      if (!saiu) setRetorno((r) => (r && r.key === retorno.key && !r.pronto ? null : r));
    }, WHATSAPP_LEAVE_MS);
    document.addEventListener('visibilitychange', onVis);
    window.addEventListener('blur', sair);
    window.addEventListener('focus', voltar);
    return () => {
      clearTimeout(desarma);
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('blur', sair);
      window.removeEventListener('focus', voltar);
    };
  }, [retorno]);
  const perguntar = Boolean(retorno?.pronto && agora && !isAppt(tipo) && agora.slug !== FOCO_ESPERA);

  // Os efeitos da troca, iguais aos da Meta do professor (pedido do Johnny,
  // 27/11/2026): quando a pessoa troca a tarefa do Agora (linha da fila, Pular,
  // "Voltar à ordem sugerida" e "Ir agora"), o bloco novo entra e a linha de
  // quem saiu acende na fila. Concluir não anima: a tarefa some da lista.
  // O `n` remonta o AgoraCard, para a entrada tocar de novo a cada troca. Os
  // efeitos só valem enquanto o Agora é a tarefa que entrou, no mesmo foco
  // (`trocaAtiva`): sem isso, concluir ou trocar de aba deixava o destaque
  // antigo valendo, e a linha de quem saiu piscava de novo ao remontar.
  const [troca, setTroca] = useState(null);
  const marcarTroca = (para) => {
    if (agora && para && para !== agora.key) setTroca((t) => ({ saiu: agora.key, para, foco, n: (t?.n || 0) + 1 }));
  };
  const trocar = (next) => {
    marcarTroca(next.key);
    setSel(next);
  };

  const pick = (e) => {
    focusAgora.current = true;
    trocar({ key: e.key, pinned: true, foco });
  };
  const skipAgora = () => {
    if (!agora) return;
    // O cartão remonta com a troca, e o Pular sai com ele: sem isso o foco caía no body.
    focusAgora.current = true;
    setSkip({ day: today, keys: [...skipped.filter((k) => k !== agora.key), agora.key] });
    // Pular a espera também dispensa a faixa dela, com o instante da marca:
    // sem isso, o Agora vira outra tarefa e a faixa avisa do mesmo lead na hora.
    // Uma espera nova do mesmo lead tem outro instante e volta a avisar.
    // As outras tarefas ficam dispensadas na classe de agora, como no "Agora
    // não": a visita pulada volta a avisar quando passa da hora (classe 1 para 0).
    setDispensa({
      day: today,
      map: new Map(dispensadas || []).set(...(agora.slug === FOCO_ESPERA ? [esperaDispensaKey(agora), 'espera'] : [agora.key, agora.klass])),
    });
    // A chave nula deixa a ordem escolher; a troca vale se o Agora muda.
    marcarTroca(list.find((e) => e.key !== agora.key)?.key);
    setSel({ key: null, pinned: false, foco });
  };
  const unpin = () => {
    focusAgora.current = true;
    marcarTroca(list[0]?.key);
    setSel({ key: null, pinned: false, foco });
  };
  const showAll = () => {
    focusAgora.current = true;
    onFoco('all');
  };
  const irAgora = () => {
    if (!urgente) return;
    focusAgora.current = true;
    trocar({ key: urgente.key, pinned: false, foco });
  };
  const agoraNao = () => {
    if (!urgente) return;
    // A faixa some com o botão em que o foco estava.
    focusAgora.current = true;
    const map = new Map(dispensadas || []);
    // A espera guarda a chave com o instante da marca: a próxima espera do
    // mesmo lead no dia volta a avisar.
    if (urgente.slug === FOCO_ESPERA) map.set(esperaDispensaKey(urgente), 'espera');
    else map.set(urgente.key, urgente.klass);
    setDispensa({ day: today, map });
  };

  const whatsapp = (lead) => {
    if (onWhatsapp(lead) && agora && !isAppt(tipo) && !prova) setRetorno({ key: agora.key, via: 'whatsapp', pronto: false });
  };
  // A saída pelo Stronizap (academia com a integração ligada) abre outra aba,
  // como o WhatsApp, e arma a mesma pergunta na volta.
  const stronizap = onStronizap ? (lead) => {
    if (onStronizap(lead) && agora && !isAppt(tipo) && !prova) setRetorno({ key: agora.key, via: 'whatsapp', pronto: false });
  } : null;
  const ligar = (lead) => {
    if (onCall(lead) && agora && !isAppt(tipo) && !prova) setRetorno({ key: agora.key, via: 'ligacao', pronto: false });
  };

  // Concluir: as categorias com pop-up concluem nele; o Novo lead sai da tela
  // na hora e grava quando o prazo do Desfazer passa. Nos últimos segundos do
  // dia grava na hora e sem Desfazer: a marca leva a hora do servidor, e a
  // gravação depois da meia-noite daria o feito ao dia seguinte.
  const concluir = (entry) => {
    const { lead, slug, key } = entry;
    // A espera não se conclui: a resposta pelo Stronizap é que limpa a marca.
    if (slug === FOCO_ESPERA) return;
    if (onOutcomePopup(lead, slug)) return;
    focusAgora.current = true;
    if (prazoViraODia()) {
      onConclude(lead, slug, '');
      return;
    }
    aviso.agendar({
      esconder: key,
      texto: `Tarefa de ${lead.name || 'lead sem nome'} concluída.`,
      gravar: () => onConclude(lead, slug, '', { quiet: true }),
      desfazer: () => {
        focusAgora.current = true;
        setSel({ key, pinned: false, foco });
      },
    });
  };
  const retornoSim = () => {
    // A pergunta some com o "Sim". O foco vai ao Agora, e é para lá que ele
    // volta quando o pop-up de desfecho fecha.
    focusAgora.current = true;
    setRetorno(null);
    if (agora) concluir(agora);
  };
  const retornoNao = () => {
    focusAgora.current = true;
    setRetorno(null);
  };

  const appt = agora ? isAppt(tipo) : false;
  const apptAt = appt ? getLeadAppointmentDate(agora.lead) : null;
  const passou = Boolean(apptAt && apptAt < now);
  // Na espera só o S vale: o Agora dela não tem WhatsApp, Ligar nem Concluir.
  const espera = agora?.slug === FOCO_ESPERA;
  // Olhando a Meta de um consultor (somenteLeitura é o primeiro nome dele), só
  // o S vale: nenhuma tecla grava nada.
  useAgoraShortcuts(agora && somenteLeitura ? { s: skipAgora } : agora ? {
    w: perguntar || espera || (appt && !passou) ? null : () => whatsapp(agora.lead),
    z: !stronizap || perguntar || espera || (appt && !passou) ? null : () => stronizap(agora.lead),
    l: perguntar || espera || appt ? null : () => ligar(agora.lead),
    c: perguntar ? retornoSim : espera ? null : appt ? () => onOutcome(agora.lead, 'attended', tipo) : () => concluir(agora),
    n: perguntar || !appt ? null : () => onOutcome(agora.lead, 'no_show', tipo),
    s: skipAgora,
  } : null);

  const fila = agora ? list.filter((e) => e.key !== agora.key) : [];
  const trocaAtiva = Boolean(troca && agora && troca.para === agora.key && troca.foco === foco);
  const morning = doneSlots === 0 && !somenteLeitura ? morningText(entries.filter((e) => e.slug !== FOCO_ESPERA)) : '';

  return {
    aviso, opts, entries, tabs, agora, tipo, pinned, agoraRef, urgente, prova, perguntar, troca, pick, skipAgora, unpin, showAll, irAgora, agoraNao,
    whatsapp, stronizap, ligar, concluir, retornoSim, retornoNao, fila, trocaAtiva, morning,
  };
}

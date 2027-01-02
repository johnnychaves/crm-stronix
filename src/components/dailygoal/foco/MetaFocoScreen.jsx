import { FOCO_ESPERA } from '../../../lib/metaFoco.js';
import { hojeEmBrasilia } from '../../../lib/faltosos/dias.js';
import { CATEGORY_ONE, FOCO_LABEL, factsOf, fraseOf, urgentText, whyOf } from '../../../lib/metaFocoTexts.js';
import { TabsContent } from '../../ui/tabs.jsx';
import { DiaStrip } from './DiaStrip.jsx';
import { AgoraCard } from './AgoraCard.jsx';
import { AvisoDesfazer, FaixaUrgente } from './FaixaUrgente.jsx';
import { DiaFechado, FilaDepois, FocoBar, FocoVazio, MetaCarregando, MetaVazia } from './FocoParts.jsx';
import { useFocoDaMeta } from '../../../hooks/useFocoDaMeta.js';

// A tela da Meta diária (Foco agora, mockup B, a tela padrão desde o PR 5 do
// plano da Meta). A faixa do topo, a barra "Foco em", o bloco Agora com a
// tarefa da vez e a fila "Depois". A lateral vem pronta da Meta (`aside`), porque usa peças
// que moram na DailyGoalView. Quem grava são os handlers da Meta.
//
// O Agora fica parado: a tela guarda a chave da tarefa escolhida pela última
// ação (clicar numa linha da fila, pular, voltar à ordem, trocar de foco, "Ir
// agora" da faixa) e o relógio nunca a troca. Só quando a tarefa some da lista
// (concluída, remarcada, dado novo) vale a primeira da ordem (pickAgora, em
// metaFoco.js). Quando algo mais urgente aparece, a faixa de urgência avisa em
// vez de trocar o Agora sozinha.
//
// O Concluir de Novo lead não pergunta mais: a tarefa sai na hora e o aviso
// embaixo dá 6 segundos para desfazer antes de gravar (useConcluirComDesfazer).
// As outras categorias concluem pelo pop-up de desfecho, que é a confirmação.

const NONE = [];

export function MetaFocoScreen({
  strip, processedLeads, esperas = NONE, now, sla, renewalCheckpoints, meId, foco, onFoco,
  totalSlots, doneSlots, volume, perfectDay, tomorrow, aside,
  onOutcome, onReschedule, onPostpone, onOutcomePopup, onConclude, onWhatsapp, onStronizap = null, onCall,
  somenteLeitura = null, carregando = false,
}) {
  const {
    aviso, opts, entries, tabs, agora, tipo, pinned, agoraRef, urgente, perguntar, troca, pick, skipAgora, unpin, showAll, irAgora, agoraNao, whatsapp,
    stronizap, ligar, concluir, retornoSim, retornoNao, fila, trocaAtiva, morning,
  } = useFocoDaMeta({
    strip, processedLeads, esperas, now, sla, renewalCheckpoints, foco, onFoco, doneSlots,
    onOutcome, onOutcomePopup, onConclude, onWhatsapp, onStronizap, onCall, somenteLeitura,
  });

  let body;
  // Sem tarefa da meta, a espera ainda precisa aparecer.
  // Enquanto a base não chegou inteira, o vazio e o "Tudo feito" seriam falsos.
  if (carregando && entries.length === 0) body = <MetaCarregando />;
  else if (totalSlots === 0 && esperas.length === 0) body = <MetaVazia quem={somenteLeitura} />;
  else if (entries.length === 0) body = <DiaFechado doneSlots={doneSlots} volume={volume} perfectDay={perfectDay} tomorrow={tomorrow} quem={somenteLeitura} />;
  else if (!agora) body = <FocoVazio label={FOCO_LABEL[foco]} onAll={showAll} />;
  else {
    body = (
      <>
        {urgente && (
          <FaixaUrgente
            texto={urgentText(urgente, now)}
            passou={urgente.klass === 0}
            espera={urgente.slug === FOCO_ESPERA}
            onIr={irAgora}
            onDepois={agoraNao}
          />
        )}
        <AgoraCard
          key={troca?.n || 0}
          entrando={trocaAtiva}
          ref={agoraRef}
          entry={agora}
          why={whyOf(agora, now, opts)}
          facts={factsOf(agora, now, opts)}
          frase={fraseOf(agora, now, opts)}
          now={now}
          meId={meId}
          pinned={pinned}
          retorno={perguntar}
          somenteLeitura={Boolean(somenteLeitura)}
          onUnpin={unpin}
          onSkip={skipAgora}
          onOutcome={onOutcome}
          onReschedule={onReschedule}
          onPostpone={onPostpone}
          onGoalDone={() => concluir(agora)}
          onWhatsapp={whatsapp}
          onStronizap={stronizap}
          onCall={ligar}
          onRetornoSim={retornoSim}
          onRetornoNao={retornoNao}
        />
        <FilaDepois key={foco} items={fila} sla={sla} hojeDia={hojeEmBrasilia(now)} onPick={pick} voltouKey={trocaAtiva ? troca.saiu : null} whyOf={(e) => whyOf(e, now, opts)} comEspera={esperas.length > 0} />
      </>
    );
  }

  return (
    <div className="relative flex flex-col font-sans">
      <DiaStrip {...strip} />
      {somenteLeitura && (
        <p className="mt-3 rounded-xl bg-amber-50 px-4 py-2.5 text-[13px] text-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
          Você está vendo a Meta de {somenteLeitura}. É só para olhar: as tarefas continuam com {somenteLeitura}.
        </p>
      )}
      {morning && <p className="mt-3 px-1 text-[13.5px] text-muted-foreground">{morning}</p>}
      {/* O leitor de tela ouve a tarefa nova quando o Agora troca, e a faixa de
          urgência quando ela aparece. Nas faixas de visita, aula e contato a
          região diz só quem e o quê, porque o texto da faixa conta os minutos
          e seria relido a cada minuto. A espera tem classe mais baixa que o
          Agora, então "mais urgente" seria impreciso: a região diz quem escreveu
          e que espera resposta, também sem os minutos. */}
      <p className="sr-only" aria-live="polite">{agora ? `Agora: ${agora.lead.name || 'lead sem nome'}, ${CATEGORY_ONE[tipo]}` : ''}</p>
      <p className="sr-only" aria-live="polite">
        {!urgente ? '' : urgente.slug === FOCO_ESPERA ? `${urgente.lead.name || 'Lead sem nome'} escreveu e espera resposta` : `Mais urgente que o Agora: ${urgente.lead.name || 'lead sem nome'}, ${CATEGORY_ONE[urgente.slug]}`}
      </p>
      <div className="mt-4 grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="min-w-0">
          <FocoBar tabs={tabs} value={foco} onChange={onFoco}>
            {/* tabIndex -1: o Radix põe o painel no Tab, e aqui ele seria uma
                parada sem anel antes dos botões do Agora. */}
            <TabsContent value={foco} tabIndex={-1}>{body}</TabsContent>
          </FocoBar>
        </div>
        <aside aria-label="Painel do dia" className="flex min-w-0 flex-col gap-3.5">{aside}</aside>
      </div>
      <AvisoDesfazer aviso={aviso.pendente} onDesfazer={aviso.desfazer} onSegurar={aviso.segurar} />
    </div>
  );
}

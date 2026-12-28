import { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { useRoutineModels } from './useRoutineModels.js';
import { canGoBackInApp, hrefFor } from '../lib/routes.js';
import { modelOfUser, routineParticipants } from '../lib/rotinas.js';
import { modelSelectDomId } from '../lib/rotinasTela.js';
import { shouldAutoOpenRotinasIntro } from '../lib/rotinasIntro.js';

// As regras da tela Rotinas, iguais no Stronilead (RotinasView) e na STRONIX
// Gestão (RotinasGestao): cada tela só desenha.
//
// Tela Rotinas do gestor (spec 2026-10-06; mockups 2026-10-06-tela-rotinas-gestor.html,
// 2026-10-08-rotinas-intro-e-polimento.html e 2026-10-08-rotinas-aba-hoje.html).
// As abas Modelos e Hoje moram no endereço (/rotinas e /rotinas/hoje): quem
// troca é o App (goToSub), com replace, e a aba não troca a chave da tela, então
// trocar de aba não remonta esta view. O modelo aberto em /rotinas/modelos/<id>
// é outra tela no endereço (screenKey rotinas:<id>): abrir empilha no histórico,
// rola para o topo e remonta esta view. Por isso o que passa da lista para o
// modelo vai no state da navegação:
//   - fromList: o modelo foi aberto pela lista (cartão, "Abrir modelo", o
//     modelo no cartão da pessoa na aba Hoje ou criado no Novo modelo). Só aí
//     o Voltar do modelo volta uma entrada do histórico. Os links (modelLink)
//     mandam o state só no clique que troca de tela nesta aba: o modelo aberto
//     em outra aba chega sem a marca, e o Voltar dele troca o endereço pela
//     lista. O modelo aberto pelo Duplicar não leva a marca, senão o Voltar
//     levaria para o modelo de origem, e não para a lista.
//   - rotinaNova e at: o modelo acabou de ser criado ou duplicado, no instante
//     `at`. A transação só aparece na lista quando o servidor confirma; até lá
//     a tela fica em branco, sem o aviso de modelo excluído. A espera dura até
//     o modelo aparecer pela primeira vez nesta montagem ou até FRESH_MS
//     depois de `at`, o que vier antes. O state sobrevive ao F5 e ao voltar e
//     avançar do navegador: sem o prazo, o modelo novo excluído em outra aba
//     deixaria a tela em branco para sempre.
//   - renomear: abre o modelo com o nome em edição (depois de duplicar). Vale
//     só durante a espera, então o F5 depois do prazo não reabre o nome.
const FRESH_MS = 15_000;

// A espera do modelo recém-criado. O prazo é conferido na montagem e depois
// por um timer, porque nenhuma resposta da assinatura vai chegar para
// redesenhar a tela quando o modelo não existe. A primeira vez que o modelo
// aparece é guardada no estado durante o render (o padrão do React para
// derivar estado), junto com o renomear daquele instante: é ele que o
// ModelDetail recebe ao montar. O estado vale para um modelo só, porque a view
// remonta a cada modelo aberto (screenKey rotinas:<id>).
function useFreshModel(nova, modelPresent) {
  const at = Number.isFinite(nova?.at) ? nova.at : null;
  const [expired, setExpired] = useState(() => at === null || Date.now() - at >= FRESH_MS);
  const [firstSight, setFirstSight] = useState(null);
  const waiting = !expired && firstSight === null;
  if (modelPresent && firstSight === null) setFirstSight({ renomear: waiting && nova?.renomear === true });

  useEffect(() => {
    if (!waiting) return undefined;
    const timer = setTimeout(() => setExpired(true), Math.max(0, at + FRESH_MS - Date.now()));
    return () => clearTimeout(timer);
  }, [waiting, at]);

  return { fresh: waiting, renomear: firstSight?.renomear === true };
}

export function useRotinas({ db, appUser, usersList, modelId, tab = 'modelos', onTab, tenantId, listenersActive }) {
  const navigate = useNavigate();
  const location = useLocation();
  const { models, loading, error } = useRoutineModels({ db, enabled: listenersActive, tenantId });
  const people = useMemo(() => routineParticipants(usersList), [usersList]);
  const [creatingKey, setCreatingKey] = useState(null);
  const newModelRef = useRef(null);
  const pageRef = useRef(null);
  const focusAfterTab = useRef(null);
  const model = modelId ? models.find((m) => m.id === modelId) : undefined;
  const nova = modelId && location.state?.rotinaNova === modelId ? location.state : null;
  const { fresh, renomear } = useFreshModel(nova, Boolean(model));
  // A apresentação abre sozinha na lista e na aba Hoje, nunca no modelo aberto,
  // uma vez por sessão e nunca mais depois do "Não mostrar novamente" (regra em
  // src/lib/rotinasIntro.js). A decisão é da montagem: a view remonta a cada
  // modelo aberto, e voltar para a lista monta de novo, mas aí a marca da
  // sessão já existe. Quem grava a marca é a própria apresentação, ao abrir. O
  // cadastro da pessoa na equipe chega ao vivo e pega a dispensa feita em outra
  // aba depois do login.
  const [introOpen, setIntroOpen] = useState(() =>
    !modelId && shouldAutoOpenRotinasIntro(appUser, usersList?.find((u) => u.id === appUser?.id)));

  // Escolher modelo (aba Hoje) troca para a aba Modelos, e o foco precisa ir
  // junto: sem isso, o botão clicado some com a aba e o foco cai no body. Quem
  // pede é o clique, que guarda o seletor da pessoa em focusAfterTab; a aba nova
  // só existe depois da troca de endereço, e é este effect que leva o foco. O
  // conteúdo da aba (Radix Presence) monta uma renderização depois da troca, por
  // isso o foco espera um instante, e o pedido só é apagado quando ele roda
  // (o effect pode rodar duas vezes no desenvolvimento). Sem o seletor na tela
  // (os modelos ainda carregando), o foco vai para a aba Modelos.
  useEffect(() => {
    if (!focusAfterTab.current || modelId || tab === 'hoje') return undefined;
    const timer = setTimeout(() => {
      const target = focusAfterTab.current;
      focusAfterTab.current = null;
      if (!target) return;
      const selector = document.getElementById(target);
      (selector ?? pageRef.current?.querySelector('[role="tab"][aria-selected="true"]'))?.focus();
    }, 0);
    return () => clearTimeout(timer);
  }, [tab, modelId]);

  const modelLink = (id) => ({ to: hrefFor(tenantId, 'rotinas', { modelId: id }), state: { fromList: true } });
  const openNew = (id, { renomear: rename = false, fromList = false } = {}) =>
    navigate(hrefFor(tenantId, 'rotinas', { modelId: id }), { state: { rotinaNova: id, at: Date.now(), renomear: rename, fromList } });
  const toList = () => navigate(hrefFor(tenantId, 'rotinas'), { replace: true });
  // Voltar do modelo, como na ficha, mas só quando ele foi aberto pela lista:
  // aí a entrada de trás é a lista. Senão (link direto, F5 sem histórico,
  // modelo aberto pelo Duplicar), troca o endereço pela lista.
  const back = () => (location.state?.fromList && canGoBackInApp(window.history.state) ? navigate(-1) : toList());
  // O foco volta ao Novo modelo quando o painel fecha sem criar. Depois de
  // criar, a tela troca pelo modelo novo e o botão não existe mais.
  const restoreFocus = (event) => {
    event.preventDefault();
    if (newModelRef.current?.isConnected) newModelRef.current.focus();
  };

  const withoutModel = loading ? 0 : people.filter((p) => !modelOfUser(models, p.id)).length;
  // A aba Modelos é o endereço curto /<academia>/rotinas, o mesmo do menu e do
  // Voltar do modelo, e a Hoje é /<academia>/rotinas/hoje. Quem troca o
  // endereço é o App (goToSub), com replace: trocar de aba não cria parada no
  // voltar do navegador.
  const goTab = (id) => onTab?.(id === 'hoje' ? 'hoje' : null);
  const chooseModel = (person) => {
    focusAfterTab.current = modelSelectDomId(person.id);
    goTab('modelos');
  };

  return {
    models, loading, error, people, model, fresh, renomear, withoutModel,
    modelLink, openNew, toList, back, goTab, chooseModel,
    creatingKey, setCreatingKey, introOpen, setIntroOpen,
    pageRef, newModelRef, restoreFocus,
  };
}

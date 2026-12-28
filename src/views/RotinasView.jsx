import { ListChecks, Plus } from 'lucide-react';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useRotinas } from '../hooks/useRotinas.js';
import { firstName, modelOfUser, namesText } from '../lib/rotinas.js';
import { ModelCard } from '../components/rotinas/ModelCard.jsx';
import { ConsultantsList } from '../components/rotinas/ConsultantsList.jsx';
import { ModelDetail } from '../components/rotinas/ModelDetail.jsx';
import { NewModelSheet } from '../components/rotinas/NewModelSheet.jsx';
import { TodayTab } from '../components/rotinas/TodayTab.jsx';
import { RotinasIntroDialog } from '../components/rotinas/RotinasIntro.jsx';

// Tela Rotinas do gestor no Stronilead (spec 2026-10-06; mockups
// 2026-10-06-tela-rotinas-gestor.html, 2026-10-08-rotinas-intro-e-polimento.html
// e 2026-10-08-rotinas-aba-hoje.html). As regras moram no useRotinas, divididas
// com a RotinasGestao: mexeu numa, ela muda nas duas.

// As abas, no desenho das abas da ficha: o traço azul embaixo da aba aberta.
const TAB_TRIGGER = 'h-10 flex-none rounded-t-lg px-3 text-[13.5px] font-medium text-muted-foreground hover:text-foreground data-[state=active]:font-semibold data-[state=active]:text-foreground after:rounded-full after:bg-brand-600 group-data-[orientation=horizontal]/tabs:after:bottom-[-1px]';

function Headline({ people, models }) {
  if (people.length === 0) return <>Nenhum consultor na equipe ainda.</>;
  const without = people.filter((p) => !modelOfUser(models, p.id));
  const withModel = people.length - without.length;
  return (
    <>
      <em className="font-bold not-italic text-brand-600 dark:text-brand-300">{withModel} de {people.length}</em> consultores seguem um modelo
      {without.length
        ? <>. <em className="font-bold not-italic text-amber-700 dark:text-amber-300">{namesText(without.map((p) => firstName(p.name)))}</em> ainda {without.length === 1 ? 'está' : 'estão'} sem rotina.</>
        : '. Todos têm rotina.'}
    </>
  );
}

export function RotinasView({ db, appUser, usersList, modelId, tab = 'modelos', onTab, tenantId, listenersActive }) {
  const {
    models, loading, error, people, model, fresh, renomear, withoutModel,
    modelLink, openNew, toList, back, goTab, chooseModel,
    creatingKey, setCreatingKey, introOpen, setIntroOpen,
    pageRef, newModelRef, restoreFocus,
  } = useRotinas({ db, appUser, usersList, modelId, tab, onTab, tenantId, listenersActive });

  if (error) {
    return (
      <div className="rounded-2xl border border-border bg-card p-6 text-[13.5px] shadow-card">
        Não deu para carregar as rotinas. Recarregue a página.
      </div>
    );
  }

  if (modelId) {
    if (!model) {
      if (loading || fresh) return null;
      return (
        <div className="flex flex-col items-start gap-3 rounded-2xl border border-border bg-card p-6 shadow-card">
          <p className="text-[14px] font-semibold">Esse modelo não existe mais.</p>
          <button type="button" onClick={toList} className="h-[38px] rounded-[10px] bg-brand-600 px-3.5 text-[13px] font-semibold text-white">Voltar para Modelos</button>
        </div>
      );
    }
    return (
      <ModelDetail
        db={db}
        appUser={appUser}
        model={model}
        models={models}
        people={people}
        startRenaming={renomear}
        onBack={back}
        onDeleted={toList}
        onDuplicated={(id) => openNew(id, { renomear: true })}
      />
    );
  }

  return (
    <div ref={pageRef} className="flex flex-col gap-3 animate-fade-in">
      <p className="flex items-center gap-1.5 text-[10.5px] font-semibold uppercase tracking-wider text-muted-foreground">
        <ListChecks size={14} /> Rotinas
      </p>
      <Tabs value={tab === 'hoje' ? 'hoje' : 'modelos'} onValueChange={goTab} className="gap-5">
        <TabsList variant="line" className="w-full justify-start gap-1 rounded-none border-b border-border p-0 group-data-[orientation=horizontal]/tabs:h-10">
          <TabsTrigger value="modelos" className={TAB_TRIGGER}>Modelos</TabsTrigger>
          <TabsTrigger value="hoje" className={TAB_TRIGGER}>
            Hoje
            {withoutModel > 0 && (
              <>
                {' '}
                <span className="rounded-full bg-amber-500/15 px-[7px] py-1 text-[10.5px] font-semibold leading-none text-amber-700 dark:text-amber-300">
                  {withoutModel} sem modelo
                </span>
              </>
            )}
          </TabsTrigger>
        </TabsList>

        <TabsContent value="modelos" className="flex flex-col gap-6">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <h1 className="max-w-[720px] font-display text-[27px] font-medium leading-tight tracking-tight">
              {loading
                ? <span className="text-muted-foreground">Carregando as rotinas…</span>
                : <Headline people={people} models={models} />}
            </h1>
            <button type="button" ref={newModelRef} onClick={() => setCreatingKey(Date.now())} className="inline-flex h-[38px] items-center gap-2 rounded-[10px] bg-brand-600 px-3.5 text-[13px] font-semibold text-white">
              <Plus size={15} /> Novo modelo
            </button>
          </div>

          {models.length > 0 && (
            <div className="grid gap-3.5 [grid-template-columns:repeat(auto-fill,minmax(min(100%,420px),1fr))]">
              {models.map((m) => <ModelCard key={m.id} model={m} people={people} link={modelLink(m.id)} />)}
            </div>
          )}
          {!loading && models.length === 0 && (
            <div className="rounded-2xl border border-dashed border-border p-6 text-[13px] text-muted-foreground">
              Nenhum modelo ainda. Crie o primeiro no botão Novo modelo e escolha quem segue.
            </div>
          )}

          <ConsultantsList db={db} appUser={appUser} people={people} models={models} loading={loading} modelLink={modelLink} />
        </TabsContent>

        <TabsContent value="hoje">
          <TodayTab
            db={db}
            people={people}
            models={models}
            modelsLoading={loading}
            tenantId={tenantId}
            listenersActive={listenersActive}
            modelLink={modelLink}
            onChooseModel={chooseModel}
          />
        </TabsContent>
      </Tabs>

      {creatingKey && (
        <NewModelSheet
          key={creatingKey}
          open
          onOpenChange={(open) => { if (!open) setCreatingKey(null); }}
          onCloseAutoFocus={restoreFocus}
          db={db}
          appUser={appUser}
          models={models}
          people={people}
          onCreated={(id) => openNew(id, { fromList: true })}
        />
      )}

      <RotinasIntroDialog open={introOpen} onOpenChange={setIntroOpen} db={db} appUser={appUser} />
    </div>
  );
}

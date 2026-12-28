import { Plus } from 'lucide-react';
import { useRotinas } from '../../hooks/useRotinas.js';
import { firstName, modelOfUser, namesText } from '../../lib/rotinas.js';
import { Button } from '../../components/gestao/button.jsx';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../../components/gestao/tabs.jsx';
import { RotinasIntroDialog } from '../../components/rotinas/RotinasIntro.jsx';
import { Aviso, Vazio } from '../financeiro/pecas.jsx';
import { ABA, ABAS, MIOLO, PAINEL, TELA } from '../professores/aparencia.js';
import { NovoModeloGaveta } from './GavetasDaRotina.jsx';
import { HojeGestao } from './HojeGestao.jsx';
import { ConsultoresDaRotina, QuadroDoModelo } from './ModelosGestao.jsx';
import { ModeloGestao } from './ModeloGestao.jsx';

// A tela Rotinas no visual novo da STRONIX Gestão. As regras moram no
// useRotinas, divididas com a RotinasView do Stronilead.

function Resumo({ people, models }) {
  if (people.length === 0) return 'Nenhum consultor na equipe ainda.';
  const sem = people.filter((p) => !modelOfUser(models, p.id));
  return (
    <>
      <b className="font-semibold">{people.length - sem.length} de {people.length}</b> consultores seguem um modelo
      {sem.length
        ? <>. <b className="font-semibold text-atencao-texto">{namesText(sem.map((p) => firstName(p.name)))}</b> ainda {sem.length === 1 ? 'está' : 'estão'} sem rotina.</>
        : '. Todos têm rotina.'}
    </>
  );
}

export function RotinasGestao({ db, appUser, usersList, modelId, tab = 'modelos', onTab, tenantId, listenersActive }) {
  const {
    models, loading, error, people, model, fresh, renomear, withoutModel,
    modelLink, openNew, toList, back, goTab, chooseModel,
    creatingKey, setCreatingKey, introOpen, setIntroOpen,
    pageRef, newModelRef, restoreFocus,
  } = useRotinas({ db, appUser, usersList, modelId, tab, onTab, tenantId, listenersActive });

  const casca = (miolo) => <div ref={pageRef} className={`gestao bg-background ${TELA}`}><div className={MIOLO}>{miolo}</div></div>;

  if (error) return casca(<Aviso erro>Não deu para carregar as rotinas. Recarregue a página.</Aviso>);
  if (modelId) {
    if (!model) {
      return casca(loading || fresh ? null : <Vazio titulo="Esse modelo não existe mais." acao={<Button size="lg" onClick={toList}>Voltar para Modelos</Button>} />);
    }
    return casca(
      <ModeloGestao db={db} appUser={appUser} model={model} models={models} people={people} startRenaming={renomear} onBack={back} onDeleted={toList} onDuplicated={(id) => openNew(id, { renomear: true })} />,
    );
  }

  return casca(
    <>
      <h1 className="text-[clamp(28px,3vw,36px)] leading-[1.1] font-bold tracking-[-.025em]">Rotinas</h1>
      <Tabs value={tab === 'hoje' ? 'hoje' : 'modelos'} onValueChange={goTab} className="gap-5">
        <TabsList className={ABAS}>
          <TabsTrigger value="modelos" className={ABA}>Modelos</TabsTrigger>
          <TabsTrigger value="hoje" className={ABA}>Hoje{withoutModel > 0 && <> <span className="font-medium text-atencao-texto">{withoutModel} sem modelo</span></>}</TabsTrigger>
        </TabsList>
        <TabsContent value="modelos" tabIndex={-1} className={PAINEL}>
          <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
            <p className="max-w-[640px] text-[17px] leading-6">{loading ? <span className="text-muted-foreground">Carregando as rotinas…</span> : <Resumo people={people} models={models} />}</p>
            <Button ref={newModelRef} size="lg" onClick={() => setCreatingKey(Date.now())}><Plus data-icon="inline-start" />Novo modelo</Button>
          </div>
          {models.length > 0 && (
            <div className="grid gap-3 [grid-template-columns:repeat(auto-fill,minmax(min(100%,340px),1fr))]">
              {models.map((m) => <QuadroDoModelo key={m.id} modelo={m} pessoas={people} link={modelLink(m.id)} />)}
            </div>
          )}
          {!loading && models.length === 0 && <Vazio>Nenhum modelo ainda. Crie o primeiro no botão Novo modelo e escolha quem segue.</Vazio>}
          <ConsultoresDaRotina db={db} appUser={appUser} people={people} models={models} carregando={loading} modelLink={modelLink} />
        </TabsContent>
        <TabsContent value="hoje" tabIndex={-1} className={PAINEL}>
          <HojeGestao db={db} people={people} models={models} modelsLoading={loading} tenantId={tenantId} listenersActive={listenersActive} modelLink={modelLink} onChooseModel={chooseModel} />
        </TabsContent>
      </Tabs>
      {creatingKey && (
        <NovoModeloGaveta key={creatingKey} onOpenChange={(open) => { if (!open) setCreatingKey(null); }} aoFechar={restoreFocus} db={db} appUser={appUser} models={models} people={people} onCreated={(id) => openNew(id, { fromList: true })} />
      )}
      <RotinasIntroDialog gestao open={introOpen} onOpenChange={setIntroOpen} db={db} appUser={appUser} />
    </>,
  );
}

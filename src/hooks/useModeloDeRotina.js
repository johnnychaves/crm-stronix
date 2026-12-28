import { useEffect, useId, useRef, useState } from 'react';
import { useToast } from '../contexts/ToastContext.jsx';
import { firstName, modelNameProblem } from '../lib/rotinas.js';
import { modelChips, modelDayRows, modelFreeTasks, modelPausedTasks } from '../lib/rotinasTela.js';
import { MODEL_GONE, deleteModel, duplicateModel, setPersonModel, updateModel } from '../lib/rotinasWrites.js';

// O modelo de rotina aberto: as contas, as gravações e o caminho do foco. É o
// mesmo no Stronilead (ModelDetail) e na STRONIX Gestão (ModeloGestao).
export function useModeloDeRotina({ db, appUser, model, models, people, startRenaming = false, onDeleted, onDuplicated }) {
  const toast = useToast();
  const [renaming, setRenaming] = useState(startRenaming);
  const [nameDraft, setNameDraft] = useState(model.name);
  const [nameError, setNameError] = useState(null);
  const nameErrorId = useId();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [sheet, setSheet] = useState(null); // { key, task }
  // Renomear, duplicar e excluir: uma gravação de cada vez. O estado desliga
  // os botões; a ref barra o segundo clique que chega antes do render, que
  // criaria dois modelos com o mesmo nome e empilharia duas entradas.
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  // O foco volta para quem abriu o painel (Nova tarefa ou o lápis da linha).
  // Sem SheetTrigger, o Radix o mandaria para o <body>. A tarefa que abriu
  // fica guardada à parte (openerTaskRef): pausar, reativar ou tirar o horário
  // muda a tarefa de lugar (o grupo Pausadas, a linha do dia e os quadrinhos
  // são listas separadas), então o lápis que abriu o painel sai da tela e o
  // foco vai para o lápis novo da mesma tarefa, achado pelo data-edit-task.
  const openerRef = useRef(null);
  const openerTaskRef = useRef(null);
  const newTaskRef = useRef(null);
  const dayCardRef = useRef(null);
  // O lápis de Renomear sai da tela enquanto o campo do nome está aberto. O
  // pedido de foco fica numa ref e o effect o cumpre depois que o campo fecha
  // e o lápis volta (renaming falso e nenhuma gravação em curso, que deixa o
  // lápis desligado). Só cumpre se o foco está perdido (no body ou em lugar
  // nenhum, que é onde o campo fechado o deixa): quem saiu do campo com o Tab
  // enquanto a gravação corria já está em outro controle, e o foco fica lá.
  const renameBtnRef = useRef(null);
  const refocusRename = useRef(false);
  const followers = people.filter((p) => (model.followerIds || []).includes(p.id));
  const others = people.filter((p) => !(model.followerIds || []).includes(p.id));
  const activeCount = (model.tasks || []).filter((t) => t.active !== false).length;
  const dayRows = modelDayRows(model);
  const timedCount = dayRows.filter((r) => r.kind === 'task').length;
  const free = modelFreeTasks(model);
  const paused = modelPausedTasks(model);
  const chips = modelChips(model);

  useEffect(() => {
    if (renaming || busy || !refocusRename.current) return;
    refocusRename.current = false;
    const active = document.activeElement;
    if (!active || active === document.body) renameBtnRef.current?.focus();
  }, [renaming, busy]);

  const run = async (fn, ok, fail) => {
    try {
      await fn();
      if (ok) toast.success(ok);
      return true;
    } catch (err) {
      console.error('rotinas:', err);
      toast.error(err?.code === MODEL_GONE ? 'Esse modelo foi excluído.' : fail);
      return false;
    }
  };

  const guarded = async (fn) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    try {
      await fn();
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  const startRename = () => {
    setNameDraft(model.name);
    setNameError(null);
    setRenaming(true);
  };
  const cancelRename = () => {
    refocusRename.current = true;
    setRenaming(false);
    setNameDraft(model.name);
    setNameError(null);
  };

  const saveName = () => guarded(async () => {
    const problem = modelNameProblem(nameDraft, models, model.id);
    setNameError(problem);
    if (problem) return;
    const ok = await run(() => updateModel({ db, appUser, modelId: model.id, edit: () => ({ name: nameDraft.trim() }) }), 'Nome salvo.', 'Não deu para salvar o nome. Tente de novo.');
    if (ok) {
      refocusRename.current = true;
      setRenaming(false);
    }
  });

  const duplicate = () => guarded(async () => {
    try {
      const id = await duplicateModel({ db, appUser, models, source: model });
      toast.success('Modelo duplicado. Dê um nome e escolha quem segue.');
      onDuplicated(id);
    } catch (err) {
      console.error('rotinas: duplicar falhou', err);
      toast.error(err?.code === MODEL_GONE ? 'Esse modelo foi excluído.' : 'Não deu para duplicar o modelo. Tente de novo.');
    }
  });

  const remove = () => guarded(async () => {
    const ok = await run(() => deleteModel({ db, appUser, modelId: model.id }), 'Modelo excluído. O histórico continua com ele.', 'Não deu para excluir o modelo. Tente de novo.');
    if (ok) onDeleted();
  });

  const unfollow = (p) => run(
    () => setPersonModel({ db, appUser, models, userId: p.id, modelId: null }),
    `${firstName(p.name)} ficou sem modelo.`,
    'Não deu para tirar a pessoa do modelo. Tente de novo.',
  );

  const follow = (pid) => {
    const p = people.find((x) => x.id === pid);
    if (!p) return;
    run(
      () => setPersonModel({ db, appUser, models, userId: pid, modelId: model.id }),
      `${firstName(p.name)} agora segue o modelo ${model.name}.`,
      'Não deu para pôr a pessoa no modelo. Tente de novo.',
    );
  };

  const openTask = (task, opener) => {
    openerRef.current = opener ?? null;
    openerTaskRef.current = task?.id ?? null;
    setSheet({ key: `${task?.id ?? 'nova'}-${Date.now()}`, task });
  };
  // A tarefa excluída leva junto o lápis que abriu o painel: o foco vai para
  // o Nova tarefa.
  const taskRemoved = () => {
    openerRef.current = newTaskRef.current;
    openerTaskRef.current = null;
  };
  // Primeiro o próprio lápis que abriu o painel. Se ele saiu da tela porque a
  // tarefa mudou de lugar, o lápis da mesma tarefa na lista nova. Sem nenhum
  // dos dois, o Nova tarefa.
  const restoreFocus = (event) => {
    event.preventDefault();
    let target = openerRef.current?.isConnected ? openerRef.current : null;
    if (!target && openerTaskRef.current) {
      const pencils = dayCardRef.current?.querySelectorAll('[data-edit-task]') ?? [];
      target = [...pencils].find((el) => el.dataset.editTask === openerTaskRef.current) ?? null;
    }
    if (!target) target = newTaskRef.current;
    if (target?.isConnected) target.focus();
  };

  return {
    renaming, nameDraft, setNameDraft, nameError, nameErrorId, startRename, cancelRename, saveName,
    confirmDelete, setConfirmDelete, busy, duplicate, remove, follow, unfollow,
    sheet, setSheet, openTask, taskRemoved, restoreFocus,
    newTaskRef, dayCardRef, renameBtnRef,
    followers, others, activeCount, dayRows, timedCount, free, paused, chips,
  };
}

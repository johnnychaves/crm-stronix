// A rotina de hoje do consultor: as tarefas do modelo, os checks e tudo o que
// grava. Dividido pelo cartão do Stronilead (RoutineCard) e pela Meta da STRONIX
// Gestão. Devolve null sem tarefa no
// dia e enquanto o modelo e os checks não chegam.
import { useRef, useState } from 'react';
import { useToast } from '../contexts/ToastContext.jsx';
import { useMyRoutine } from './useMyRoutine.js';
import { markDoneAt, markIdOf, minutesOf, routineDayKey, taskStateAt, tasksForDay } from '../lib/rotinas.js';
import { markDone, saveMarkNote, undoMark } from '../lib/rotinasWrites.js';

export const FEITA = new Set(['done', 'doneLate']);

export function useRotinaDeHoje({ db, appUser, enabled, now, metaWeekdays }) {
  const toast = useToast();
  const dayKey = routineDayKey(now);
  const { model, marks, loading, error } = useMyRoutine({ db, enabled, userId: appUser?.id, dayKey });
  const [busy, setBusy] = useState(() => new Set()); // tarefas com gravação em andamento, para o desenho
  // A mesma lista, para barrar o segundo toque que chega antes de o círculo
  // desligar no render seguinte.
  const busyRef = useRef(new Set());
  const [editing, setEditing] = useState(null); // { markId, taskId }: a observação aberta, presa ao check
  const [draft, setDraft] = useState('');

  const tasks = tasksForDay(model, now, metaWeekdays);
  // Enquanto o modelo e os checks do dia não chegam, ou se a leitura falhou, o
  // cartão não aparece: com os checks vazios, o toque marcaria de novo uma
  // tarefa já feita.
  if (loading || error || !model || tasks.length === 0) return null;

  const rows = tasks.map((task) => {
    const mark = marks.get(task.id) || null;
    // Check ainda sem a hora do servidor conta como agora. Check cuja hora não
    // cai no dia dele não conta (markDoneAt): o círculo mostra a tarefa por
    // fazer, e o toque refaz o check (redo).
    const doneAt = mark ? (mark.doneAt ? markDoneAt(mark, dayKey) : now) : null;
    return { task, mark, doneAt, state: taskStateAt(task, doneAt, now) };
  });
  const doneCount = rows.filter((r) => FEITA.has(r.state)).length;
  const timed = rows.filter((r) => minutesOf(r.task.time) != null);
  const free = rows.filter((r) => minutesOf(r.task.time) == null);
  const nowMinutes = now.getHours() * 60 + now.getMinutes();
  const needleAt = timed.findIndex((r) => minutesOf(r.task.time) > nowMinutes);
  // A observação só existe enquanto o check dela existe na tela: o de ontem, o
  // que sumiu e o que ainda não chegou do Firestore não abrem nada.
  const openMarkId = rows.find((r) => r.mark && r.mark.id === editing?.markId)?.mark.id ?? null;

  const setBusyFor = (taskId, on) =>
    setBusy((current) => {
      const next = new Set(current);
      if (on) next.add(taskId); else next.delete(taskId);
      return next;
    });
  // Cada tarefa grava uma coisa de cada vez. Quem pega a tarefa solta no fim,
  // inclusive no refazer, que segura a tarefa nas duas gravações.
  const claim = (taskId) => {
    if (busyRef.current.has(taskId)) return false;
    busyRef.current.add(taskId);
    setBusyFor(taskId, true);
    return true;
  };
  const release = (taskId) => {
    busyRef.current.delete(taskId);
    setBusyFor(taskId, false);
  };
  const closeEditorOf = (markId) => setEditing((e) => (e?.markId === markId ? null : e));

  // Quem chama já fechou a observação; aqui só grava, e só texto que existe.
  const persistNote = async (markId, text) => {
    if (!text.trim()) return;
    try {
      await saveMarkNote({ db, markId, note: text });
    } catch (err) {
      console.error('rotina: observação falhou', err);
      toast.error('Não deu para salvar a observação. Tente de novo.');
    }
  };

  // O id do check é fixo (consultor, dia e tarefa), então a observação abre no
  // toque, sem esperar a gravação. Ela só aparece quando o check chega.
  //
  // O instante é um só por toque: o `now` do cartão só anda a cada minuto, e
  // perto da meia-noite ele pode estar no dia de ontem enquanto a gravação, que
  // usava a hora dela, caía no dia de hoje. O id da observação e o do check
  // gravado saem do mesmo `at`. Se a lista ainda está no dia anterior, o check
  // novo e a observação aparecem quando o relógio do cartão passa para o dia
  // novo, no próximo minuto.
  //
  // Quem chama já pegou a tarefa (claim). `dropped` é o check que o refazer
  // acabou de apagar: a observação aberta nele não é gravada.
  const writeCheck = async (task, dropped = null) => {
    const at = new Date();
    const markId = markIdOf(appUser.id, routineDayKey(at), task.id);
    if (openMarkId && openMarkId !== markId && openMarkId !== dropped) persistNote(openMarkId, draft);
    setEditing({ markId, taskId: task.id });
    setDraft('');
    try {
      await markDone({ db, appUser, model, task, now: at });
    } catch (err) {
      console.error('rotina: check falhou', err);
      closeEditorOf(markId);
      toast.error('Não deu para marcar a tarefa. Tente de novo.');
    }
  };

  const check = async ({ task }) => {
    if (!claim(task.id)) return;
    try {
      await writeCheck(task);
    } finally {
      release(task.id);
    }
  };

  // O check que existe e não conta, porque a hora dele caiu fora do dia dele
  // (relógio do aparelho adiantado ou atrasado perto da meia-noite), aparece
  // como tarefa por fazer, e o toque o refaz: apaga e grava de novo, com um
  // instante novo, como no toque comum. As regras só deixam apagar até 24
  // horas depois do check. Se o apagar for recusado, nada mais é gravado e o
  // cartão continua como estava.
  const redo = async ({ task, mark }) => {
    if (!claim(task.id)) return;
    try {
      try {
        await undoMark({ db, markId: mark.id });
      } catch (err) {
        console.error('rotina: refazer o check falhou', err);
        toast.error('Não deu para refazer o check desta tarefa.');
        return;
      }
      closeEditorOf(mark.id);
      await writeCheck(task, mark.id);
    } finally {
      release(task.id);
    }
  };

  const undo = async ({ task, mark }) => {
    if (!claim(task.id)) return;
    try {
      await undoMark({ db, markId: mark.id });
      closeEditorOf(mark.id);
    } catch (err) {
      console.error('rotina: desfazer falhou', err);
      toast.error('Não deu para desfazer. Tente de novo.');
    } finally {
      release(task.id);
    }
  };

  // O círculo segue o estado que conta: feita desfaz, check que não conta é
  // refeito e tarefa sem check é marcada.
  const toggle = (row) => {
    if (FEITA.has(row.state)) return undo(row);
    if (row.mark) return redo(row);
    return check(row);
  };

  const saveNote = (markId) => {
    closeEditorOf(markId);
    return persistNote(markId, draft);
  };

  return {
    tasks, rows, doneCount, timed, free, needleAt, busy, editing, draft, setDraft, toggle, undo, saveNote, closeEditorOf,
  };
}

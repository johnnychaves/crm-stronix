import { useId, useRef, useState } from 'react';
import { useToast } from '../contexts/ToastContext.jsx';
import { modelNameProblem } from '../lib/rotinas.js';
import { MODEL_GONE, createModel } from '../lib/rotinasWrites.js';

// O formulário do Novo modelo, igual no Stronilead (NewModelSheet) e na STRONIX
// Gestão (NovoModeloGaveta). O pai monta com key nova a cada abertura, e pode
// montar antes de os modelos chegarem: por isso a cópia nasce com o primeiro
// modelo só quando ele já existe, e sem modelo escolhido o Criar pede a escolha
// em vez de criar um modelo em branco. Sem modelo nenhum, a cópia não é oferecida.
export function useNovoModelo({ onOpenChange, db, appUser, models, onCreated }) {
  const toast = useToast();
  const [name, setName] = useState('');
  const [start, setStart] = useState('blank');
  const [copyFrom, setCopyFrom] = useState(models[0]?.id ?? null);
  const [followerIds, setFollowerIds] = useState([]);
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
  // O estado só desliga o botão no render seguinte. A ref barra o segundo
  // clique que chega antes disso, que criaria dois modelos.
  const savingRef = useRef(false);
  const nameErrorId = useId();
  const copyErrorId = useId();
  const canCopy = models.length > 0;
  const copying = canCopy && start === 'copy';
  // O modelo escolhido que alguém excluiu volta a pedir a escolha.
  const chosen = models.some((m) => m.id === copyFrom) ? copyFrom : null;

  const toggle = (id, checked) => setFollowerIds((ids) => (checked ? [...ids, id] : ids.filter((x) => x !== id)));
  const chooseCopy = (id) => {
    setCopyFrom(id);
    setErrors((e) => ({ ...e, copyFrom: null }));
  };

  const save = async () => {
    if (savingRef.current) return;
    const problems = {
      name: modelNameProblem(name, models),
      copyFrom: copying && !chosen ? 'Escolha o modelo para copiar.' : null,
    };
    setErrors(problems);
    if (problems.name || problems.copyFrom) return;
    savingRef.current = true;
    setSaving(true);
    try {
      const id = await createModel({ db, appUser, models, name, copyFrom: copying ? chosen : null, followerIds });
      toast.success('Modelo criado.');
      onOpenChange(false);
      onCreated(id);
    } catch (err) {
      console.error('rotinas: criar modelo falhou', err);
      toast.error(err?.code === MODEL_GONE ? 'O modelo que você quis copiar foi excluído.' : 'Não deu para criar o modelo. Tente de novo.');
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  return {
    name, setName, start, setStart, chosen, chooseCopy, followerIds, toggle,
    errors, saving, nameErrorId, copyErrorId, canCopy, save,
  };
}

import { useState } from 'react';
import { useGeneralConfig } from '../contexts/GeneralConfigContext.jsx';
import { useToast } from '../contexts/ToastContext.jsx';
import { firstName } from '../lib/rotinas.js';
import { MODEL_GONE, setPersonModel } from '../lib/rotinasWrites.js';

export const SEM_MODELO = 'sem-modelo';

// A troca do modelo de cada consultor na lista da aba Modelos, igual no
// Stronilead (ConsultantsList) e na STRONIX Gestão (ConsultoresDaRotina).
export function useTrocaDeModelo({ db, appUser, models }) {
  const toast = useToast();
  const { metaWeekdays = [1, 2, 3, 4, 5] } = useGeneralConfig();
  const [busy, setBusy] = useState(null);
  const now = new Date();

  const change = async (person, value) => {
    const modelId = value === SEM_MODELO ? null : value;
    setBusy(person.id);
    try {
      await setPersonModel({ db, appUser, models, userId: person.id, modelId });
      const name = firstName(person.name);
      toast.success(modelId ? `${name} agora segue o modelo ${models.find((m) => m.id === modelId)?.name}.` : `${name} ficou sem modelo.`);
    } catch (err) {
      console.error('rotinas: troca de modelo falhou', err);
      toast.error(err?.code === MODEL_GONE ? 'Esse modelo foi excluído.' : 'Não deu para trocar o modelo. Tente de novo.');
    } finally {
      setBusy(null);
    }
  };

  return { metaWeekdays, busy, now, change };
}

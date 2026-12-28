import { useState } from 'react';
import { isCepComplete, lookupCep } from '../lib/brazilLookups.js';
import { useToast } from '../contexts/ToastContext.jsx';

// Ao sair do CEP, completa rua, bairro, cidade e UF. `setForm` recebe uma
// função, porque a resposta chega depois de a pessoa mexer em outro campo.
export function useBuscaCep(setForm) {
  const toast = useToast();
  const [buscando, setBuscando] = useState(false);
  const buscar = async (cep) => {
    if (!isCepComplete(cep)) return;
    setBuscando(true);
    const r = await lookupCep(cep);
    setBuscando(false);
    if (r) {
      setForm((f) => ({
        ...f, street: r.street || f.street, neighborhood: r.neighborhood || f.neighborhood,
        city: r.city || f.city, state: r.state || f.state,
      }));
    } else {
      toast.warning('CEP não encontrado. Confira o número.');
    }
  };
  return { buscando, buscar };
}

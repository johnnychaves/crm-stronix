// A configuração e as regras das Comissões (spec 2026-11-29-comissoes), ao vivo.
// `active` junta o portão de ociosidade do App e o módulo. Devolve
// { config, regras, erro }: `config` e `regras` são null enquanto carregam; sem
// documento, a configuração é o padrão (configDeComissoes).
import { useEffect, useState } from 'react';
import { collection, doc, onSnapshot } from 'firebase/firestore';
import { appId, COMISSAO_REGRAS_PATH, CONFIG_COMISSOES_ID, CONFIG_PATH } from '../lib/firebase.js';
import { configDeComissoes, ordenarRegras, regraLida } from '../lib/comissoes/regras.js';

export function useComissoes({ db, active = true }) {
  const [config, setConfig] = useState(null);
  const [regras, setRegras] = useState(null);
  const [erro, setErro] = useState(false);
  useEffect(() => {
    if (!db || !active) return undefined;
    const base = ['artifacts', appId, 'public', 'data'];
    const falhou = (qual) => (e) => { console.error(`useComissoes: ${qual}`, e); setErro(true); };
    const parar = [
      onSnapshot(doc(db, ...base, CONFIG_PATH, CONFIG_COMISSOES_ID), (snap) => setConfig(configDeComissoes(snap.data())), falhou('configuração')),
      onSnapshot(collection(db, ...base, COMISSAO_REGRAS_PATH), (snap) => setRegras(ordenarRegras(snap.docs.map((d) => regraLida(d.id, d.data())))), falhou('regras')),
    ];
    return () => parar.forEach((p) => p());
  }, [db, active]);
  return { config, regras, erro };
}

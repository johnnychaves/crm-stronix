// Os modelos de contrato da academia e as versões publicadas de um modelo, ao
// vivo. `active` junta o portão de ociosidade e o módulo. `modelos` e
// `versoes` são null enquanto carregam.
import { useEffect, useState } from 'react';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { appId, CONTRATO_MODELOS_PATH, CONTRATO_MODELO_VERSOES_PATH } from '../lib/firebase.js';
import { normalizarBlocos } from '../lib/contratoModelos/documento.js';

const base = ['artifacts', appId, 'public', 'data'];
const quando = (v) => (v?.toDate ? v.toDate() : null);

export const modeloLido = (id, d = {}) => ({
  id,
  nome: typeof d.nome === 'string' ? d.nome : '',
  blocos: normalizarBlocos(d.blocos),
  versao: Number.isInteger(d.versao) ? d.versao : 0,
  alterado: d.alterado !== false,
  origem: d.origem || 'branco',
  arquivado: d.arquivado === true,
  atualizadoPorNome: d.atualizadoPorNome || null,
  atualizadoEm: quando(d.atualizadoEm),
  publicadoEm: quando(d.publicadoEm),
});

export function useModelosDeContrato({ db, active = true }) {
  const [estado, setEstado] = useState({ modelos: null, erro: false });
  useEffect(() => {
    if (!db || !active) return undefined;
    return onSnapshot(
      collection(db, ...base, CONTRATO_MODELOS_PATH),
      (snap) => setEstado({
        modelos: snap.docs.map((d) => modeloLido(d.id, d.data()))
          .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR', { sensitivity: 'base' })),
        erro: false,
      }),
      (e) => { console.error('useModelosDeContrato', e); setEstado((s) => ({ ...s, erro: true })); },
    );
  }, [db, active]);
  return estado;
}

export function useVersoesDoModelo({ db, modeloId, active = true }) {
  const [estado, setEstado] = useState({ id: null, versoes: null, erro: false });
  useEffect(() => {
    if (!db || !active || !modeloId) return undefined;
    return onSnapshot(
      query(collection(db, ...base, CONTRATO_MODELO_VERSOES_PATH), where('modeloId', '==', modeloId)),
      (snap) => setEstado({
        id: modeloId,
        versoes: snap.docs.map((d) => {
          const v = d.data();
          return { id: d.id, versao: v.versao, nome: v.nome || '', blocos: normalizarBlocos(v.blocos), publicadoPorNome: v.publicadoPorNome || null, publicadoEm: quando(v.publicadoEm) };
        }).sort((a, b) => b.versao - a.versao),
        erro: false,
      }),
      (e) => { console.error('useVersoesDoModelo', e); setEstado({ id: modeloId, versoes: null, erro: true }); },
    );
  }, [db, modeloId, active]);
  // A lista de outro modelo não vale para este (troca de modelo sem remontar).
  return estado.id === modeloId ? estado : { versoes: null, erro: false };
}

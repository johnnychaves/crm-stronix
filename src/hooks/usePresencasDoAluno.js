// Os meses de presença de um aluno (stronix_presencas/{leadId}_{AAAA-MM}), para
// a aba Presenças da ficha (2C). Lê pelo id, três meses por página e sem
// consulta: não precisa de índice, e os documentos semanais antigos do script
// da aderência, de outro id, ficam de fora. Só lê com `active` (a aba aberta,
// o módulo e o cliente). A ficha remonta por lead, então não reseta entre leads.
import { useCallback, useEffect, useState } from 'react';
import { doc, getDoc } from 'firebase/firestore';
import { appId, PRESENCAS_PATH } from '../lib/firebase.js';
import { idDoMes, mesesDaPagina } from '../lib/faltosos/fichaPresencas.js';

export function usePresencasDoAluno({ db, leadId, active = true, hojeDia }) {
  const [pedidas, setPedidas] = useState(1);
  // O dia da primeira leitura: com a ficha aberta na virada do mês, as páginas
  // seguintes continuam a partir dos meses já lidos, sem pular nem repetir mês.
  const [diaBase] = useState(hojeDia);
  const [lidas, setLidas] = useState({ paginas: [], erro: false });
  const proxima = lidas.paginas.length;

  useEffect(() => {
    if (!db || !leadId || !active || !diaBase || lidas.erro || proxima >= pedidas) return undefined;
    let vivo = true;
    (async () => {
      try {
        const meses = mesesDaPagina(diaBase, proxima);
        const snaps = await Promise.all(meses.map((mes) => getDoc(doc(db, 'artifacts', appId, 'public', 'data', PRESENCAS_PATH, idDoMes(leadId, mes)))));
        const docs = snaps.filter((s) => s.exists()).map((s) => s.data());
        if (vivo) setLidas((p) => (p.paginas.length === proxima ? { paginas: [...p.paginas, { meses, docs }], erro: false } : p));
      } catch (e) {
        console.error('usePresencasDoAluno', e);
        if (vivo) setLidas((p) => ({ ...p, erro: true }));
      }
    })();
    return () => { vivo = false; };
  }, [db, leadId, active, diaBase, proxima, pedidas, lidas.erro]);

  const carregarMais = useCallback(() => setPedidas((p) => p + 1), []);
  const tentarDeNovo = useCallback(() => setLidas((p) => ({ ...p, erro: false })), []);
  const ultima = lidas.paginas[lidas.paginas.length - 1];
  return {
    meses: lidas.paginas.flatMap((p) => p.meses),
    docs: lidas.paginas.flatMap((p) => p.docs),
    carregando: Boolean(active) && !lidas.erro && proxima < pedidas,
    erro: lidas.erro,
    // Uma página inteira sem nenhum documento: não há mais o que buscar para trás.
    semMais: Boolean(ultima) && ultima.docs.length === 0,
    carregarMais,
    tentarDeNovo,
  };
}

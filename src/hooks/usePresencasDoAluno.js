// Os meses de presença de um aluno (stronix_presencas/{leadId}_{AAAA-MM}), para
// a aba Frequência da ficha. Lê pelo id, um mês por documento e sem consulta:
// não precisa de índice, e os documentos semanais antigos do script da
// aderência, de outro id, ficam de fora. Lê do mês de hoje até `ate` (no
// mínimo quatro meses, os 90 dias dos fatos da aba), e só o que ainda não leu:
// a aba pede um mês mais velho conforme a pessoa volta no calendário. Só lê com
// `active` (a aba aberta, o módulo e o cliente). A ficha remonta por lead.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { doc, getDoc } from 'firebase/firestore';
import { appId, PRESENCAS_PATH } from '../lib/firebase.js';
import { idDoMes, mesesAte } from '../lib/faltosos/fichaPresencas.js';

export function usePresencasDoAluno({ db, leadId, active = true, hojeDia, ate = null }) {
  // O dia da primeira leitura: com a ficha aberta na virada do mês, a lista de
  // meses continua a mesma, sem pular nem repetir mês.
  const [diaBase] = useState(hojeDia);
  // Mês → documento (ou null quando não existe).
  const [lidos, setLidos] = useState({ porMes: {}, erro: false });
  const pedidos = useMemo(() => (diaBase ? mesesAte(diaBase, ate) : []), [diaBase, ate]);
  const faltam = pedidos.filter((m) => !(m in lidos.porMes));
  const chave = faltam.join(',');

  useEffect(() => {
    if (!db || !leadId || !active || !chave || lidos.erro) return undefined;
    let vivo = true;
    (async () => {
      try {
        const meses = chave.split(',');
        const snaps = await Promise.all(meses.map((mes) => getDoc(doc(db, 'artifacts', appId, 'public', 'data', PRESENCAS_PATH, idDoMes(leadId, mes)))));
        if (!vivo) return;
        setLidos((p) => {
          const porMes = { ...p.porMes };
          meses.forEach((m, i) => { porMes[m] = snaps[i].exists() ? snaps[i].data() : null; });
          return { porMes, erro: false };
        });
      } catch (e) {
        console.error('usePresencasDoAluno', e);
        if (vivo) setLidos((p) => ({ ...p, erro: true }));
      }
    })();
    return () => { vivo = false; };
  }, [db, leadId, active, chave, lidos.erro]);

  const tentarDeNovo = useCallback(() => setLidos((p) => ({ ...p, erro: false })), []);
  const meses = useMemo(() => Object.keys(lidos.porMes).sort().reverse(), [lidos.porMes]);
  const comDoc = useMemo(() => meses.filter((m) => lidos.porMes[m]), [meses, lidos.porMes]);
  const docs = useMemo(() => Object.values(lidos.porMes).filter(Boolean), [lidos.porMes]);
  return {
    // Os meses já lidos, do mais novo para o mais velho, e os que têm documento.
    meses,
    comDoc,
    docs,
    carregando: Boolean(active) && !lidos.erro && faltam.length > 0,
    erro: lidos.erro,
    tentarDeNovo,
  };
}

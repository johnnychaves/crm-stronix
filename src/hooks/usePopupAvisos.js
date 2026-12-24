// O que o pop-up mostra agora: as indicações e transferências que chegaram com
// o sistema aberto e, uma vez por dia, o resumo das parcelas. Os avisos saem do
// feed a cada render; aqui só fica guardado o que já saiu da tela.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { bannersDosAvisos, resumoDasParcelas } from '../lib/avisosTela.js';

// Quem abre o sistema logo depois da indicação ainda vê o pop-up. Também cobre a
// diferença entre o relógio do computador e o do servidor.
const FOLGA_MS = 5 * 60_000;
// O resumo espera as parcelas pararem de chegar.
const ESPERA_DO_RESUMO_MS = 1500;
const RESUMO = 'resumo';

const chaveFechados = (quem) => `stronix_popup_fechados:${quem}`;
const chaveResumo = (quem) => `stronix_resumo_parcelas:${quem}`;

function lerFechados(quem) {
  try {
    const lista = JSON.parse(sessionStorage.getItem(chaveFechados(quem)) || '[]');
    return Array.isArray(lista) ? lista : [];
  } catch { return []; }
}

// `quem` é a academia e a pessoa. `prontas` diz que os contratos já chegaram:
// antes disso a conta das parcelas ainda está pela metade.
export function usePopupAvisos({ feed, aVencer, parcelas, hoje, prontas, quem }) {
  const [desde] = useState(() => Date.now() - FOLGA_MS);
  const [fechados, setFechados] = useState(() => new Set(lerFechados(quem)));
  const [resumo, setResumo] = useState(null);

  useEffect(() => {
    const doDia = prontas && hoje ? resumoDasParcelas({ aVencer, parcelas, hoje }) : null;
    if (!doDia) return undefined;
    const id = setTimeout(() => {
      try {
        if (localStorage.getItem(chaveResumo(quem)) === hoje) return;
        localStorage.setItem(chaveResumo(quem), hoje);
      } catch { /* sem localStorage: o resumo volta na próxima abertura */ }
      setResumo(doDia);
    }, ESPERA_DO_RESUMO_MS);
    return () => clearTimeout(id);
  }, [prontas, hoje, aVencer, parcelas, quem]);

  const fechar = useCallback((chaves) => {
    if (chaves.includes(RESUMO)) setResumo(null);
    const novos = chaves.filter((c) => c !== RESUMO);
    if (!novos.length) return;
    try { sessionStorage.setItem(chaveFechados(quem), JSON.stringify([...new Set([...lerFechados(quem), ...novos])])); }
    catch { /* sem sessionStorage: vale só nesta abertura */ }
    setFechados((atual) => new Set([...atual, ...novos]));
  }, [quem]);

  const banners = useMemo(() => [
    ...(resumo ? [{ ...resumo, key: RESUMO, chaves: [RESUMO] }] : []),
    ...bannersDosAvisos({ feed, desde, fechados }),
  ], [resumo, feed, desde, fechados]);

  return { banners, fechar };
}

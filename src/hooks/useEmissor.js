import { useEffect, useState } from 'react';
import { pedirNota } from '../lib/notaFiscalApi.js';

// A resposta do nota-situacao, pedida uma vez ao abrir o painel.
export function useEmissor() {
  const [emissor, setEmissor] = useState(null);
  useEffect(() => {
    let vivo = true;
    pedirNota('nota-situacao')
      .then((r) => { if (vivo) setEmissor({ conectado: r.conectado === true, ambiente: r.ambiente ?? null }); })
      .catch(() => { if (vivo) setEmissor({ falhou: true }); });
    return () => { vivo = false; };
  }, []);
  return emissor;
}

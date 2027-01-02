import { useEffect } from 'react';

// As páginas por link com dado do aluno: nenhum buscador indexa, e o título da aba não
// leva o nome da pessoa (o histórico do navegador guarda o título).
export function usePaginaReservada(titulo) {
  useEffect(() => {
    const meta = document.createElement('meta');
    meta.name = 'robots';
    meta.content = 'noindex';
    document.head.appendChild(meta);
    return () => meta.remove();
  }, []);
  useEffect(() => { document.title = titulo; }, [titulo]);
}

import { useEffect } from 'react';

// As fontes das páginas públicas de indicação, carregadas só nelas.
const FONTES = 'https://fonts.googleapis.com/css2?family=Inter:opsz,wght@14..32,400..700&display=swap';

export function useFontesDaIndicacao() {
  useEffect(() => {
    if (document.querySelector('link[data-ur-fontes]')) return;
    const l = document.createElement('link');
    l.rel = 'stylesheet';
    l.href = FONTES;
    l.dataset.urFontes = '';
    document.head.appendChild(l);
  }, []);
}

import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

// Caminho de texto: no jsdom o URL é o do navegador, e o fs não o aceita.
const SRC = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');

// A ficha mora em três arquivos: as regras e as gravações (useFicha), o desenho
// do Stronilead (LeadProfileView) e as janelas que ela abre (FichaJanelas). As
// varreduras leem os três juntos.
export const fonteDaFicha = () => ['hooks/useFicha.js', 'views/LeadProfileView.jsx', 'components/profile/FichaJanelas.jsx']
  .map((rel) => readFileSync(resolve(SRC, rel), 'utf8')).join('\n');

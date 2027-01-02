import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './estilo.css';
import { App } from './App.jsx';

async function comecar() {
  // Fora do Electron (no navegador, para desenvolver e tirar as capturas), a
  // ponte é de mentira, com dados inventados. Só no modo "teste" do vite: o
  // instalador nem leva o arquivo.
  if (!window.catraca && import.meta.env.MODE === 'teste') await import('./ponteDeTeste.js');
  createRoot(document.getElementById('root')).render(<StrictMode><App /></StrictMode>);
}
comecar();

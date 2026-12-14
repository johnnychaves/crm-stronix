import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

const aqui = (p) => fileURLToPath(new URL(p, import.meta.url));

// A tela do STRONIX Catraca. Usa os tokens do src/index.css do Stronilead
// (por isso a raiz do repositório precisa do npm ci). `vite build --mode teste`
// leva a ponte de mentira, para ver as telas no navegador.
export default defineConfig({
  root: aqui('./tela'),
  base: './',
  plugins: [react(), tailwindcss()],
  resolve: { alias: { '@': aqui('../../src') } },
  build: { outDir: aqui('./dist-tela'), emptyOutDir: true },
  server: { port: 5196, fs: { allow: [aqui('../..')] } },
  preview: { port: 5196 },
});

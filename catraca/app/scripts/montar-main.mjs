// Junta o processo principal (main/index.js, com o agente de ../src e as contas
// de ../../src/lib) num arquivo só, dist-main/index.cjs, e copia o preload. O
// instalador leva só dist-main e dist-tela, sem node_modules.
import { build } from 'esbuild';
import { copyFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const aqui = (p) => fileURLToPath(new URL(`../${p}`, import.meta.url));
mkdirSync(aqui('dist-main'), { recursive: true });
await build({
  entryPoints: [aqui('main/index.js')],
  outfile: aqui('dist-main/index.cjs'),
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node22',
  external: ['electron'],
  logLevel: 'warning',
});
copyFileSync(aqui('main/preload.cjs'), aqui('dist-main/preload.cjs'));

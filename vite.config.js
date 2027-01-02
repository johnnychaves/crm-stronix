import path from 'node:path'
import process from 'node:process'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { sentryVitePlugin } from '@sentry/vite-plugin'
import { htmlDaStronix } from './src/lib/marca.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

// A Vercel já sabe se o deploy é produção ou preview, então o ambiente do
// Sentry sai daí por padrão. VITE_SENTRY_ENVIRONMENT continua valendo como
// sobrescrita manual, para build fora da Vercel.
const SENTRY_ENV =
  process.env.VITE_SENTRY_ENVIRONMENT || process.env.VERCEL_ENV || 'development'

// O commit deste deploy. Vai para o código (VITE_APP_RELEASE, que o Sentry usa
// para dizer qual deploy gerou o erro) e para o version.json.
const RELEASE = process.env.VERCEL_GIT_COMMIT_SHA || 'dev'

// Gera o version.json com a versão deste deploy. O app aberto o lê na volta da
// pausa por inatividade e recarrega quando a versão publicada é outra
// (src/lib/appUpdate.js).
const versionFile = () => ({
  name: 'stronilead-version-file',
  generateBundle() {
    this.emitFile({ type: 'asset', fileName: 'version.json', source: JSON.stringify({ release: RELEASE }) })
  },
})

// A mesma página com o nome e o ícone da STRONIX (htmlDaStronix, em src/lib/marca.js).
const stronixHtml = () => ({
  name: 'stronix-html',
  enforce: 'post',
  generateBundle(_opcoes, bundle) {
    const html = bundle['index.html']
    if (!html) this.error('O index.html não saiu no build, e o stronix.html depende dele.')
    this.emitFile({ type: 'asset', fileName: 'stronix.html', source: htmlDaStronix(String(html.source)) })
  },
})

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react(),
    versionFile(),
    stronixHtml(),
    // Só entra quando o token existe. Em build local e em fork sem segredo,
    // o plugin nem carrega e o build segue normal.
    ...(process.env.SENTRY_AUTH_TOKEN
      ? [sentryVitePlugin({
          org: process.env.SENTRY_ORG,
          project: process.env.SENTRY_PROJECT,
          authToken: process.env.SENTRY_AUTH_TOKEN,
          // Sobe o mapa e apaga do dist. Sem isso o código-fonte fica
          // público em produção.
          sourcemaps: { filesToDeleteAfterUpload: ['./dist/**/*.map'] },
        })]
      : []),
  ],
  define: {
    // Identifica qual deploy gerou o erro.
    'import.meta.env.VITE_APP_RELEASE': JSON.stringify(RELEASE),
    'import.meta.env.VITE_SENTRY_ENVIRONMENT': JSON.stringify(SENTRY_ENV),
  },
  resolve: {
    // Alias padrão shadcn (@/ → src/) — usado pelos componentes do registry
    // e pelo components.json. Imports relativos existentes seguem valendo.
    alias: [
      { find: '@', replacement: path.resolve(__dirname, './src') },
      // Build da STRONIX Gestão no Supabase (VITE_BANCO=supabase, etapa 4 do plano
      // da divisão): o app fala a mesma língua do Firestore com o banco da Gestão
      // (src/data/supabase/). Sem a variável, nada muda: o Stronilead usa o Firestore.
      ...(process.env.VITE_BANCO === 'supabase'
        ? [{ find: /^firebase\/firestore$/, replacement: path.resolve(__dirname, './src/data/supabase/index.js') }]
        : []),
    ],
  },
  build: {
    // Mapa de código só é gerado quando o plugin do Sentry vai rodar, ou seja,
    // quando há token. Sem token não adianta gerar: ninguém sobe e o arquivo
    // só ocuparia espaço no deploy. 'hidden' gera sem deixar o comentário
    // sourceMappingURL no bundle, já que o Sentry usa o mapa que recebeu no
    // build e o navegador não precisa ir atrás. O script de build ainda apaga
    // dist/assets/*.map no fim, como segunda trava.
    //
    // ATENÇÃO ao testar se um mapa está publicado: o vercel.json manda tudo
    // que não é /api/ para o index.html, então requisição a arquivo inexistente
    // responde 200 com HTML, nunca 404. Conferir o CONTEÚDO, não o status.
    sourcemap: process.env.SENTRY_AUTH_TOKEN ? 'hidden' : false,
    rollupOptions: {
      output: {
        // Separa as libs grandes em chunks próprios: melhora o cache (ao publicar
        // uma nova versão do app, o usuário só rebaixa o chunk do app, não o
        // firebase/react) e o download paralelo. Sem mudança de comportamento.
        manualChunks(id) {
          if (!id.includes('node_modules')) return;
          if (id.includes('/firebase/') || id.includes('/@firebase/')) return 'firebase';
          if (id.includes('/lucide-react/')) return 'icons';
          if (id.includes('/react/') || id.includes('/react-dom/') || id.includes('/scheduler/')) return 'react';
          // SheetJS só entra pelo import() da importação de clientes: chunk
          // próprio, baixado sob demanda. No 'vendor' ele iria para todo mundo.
          if (id.includes('/xlsx/')) return 'xlsx';
          // ExcelJS só entra pelo import() do "Baixar modelo" do super console
          // (src/lib/importTemplateWrite.js). São 930 kB: no 'vendor' iria para
          // todo mundo.
          if (id.includes('/exceljs/')) return 'exceljs';
          // O pdf.js só entra pelo import() do Importar PDF dos modelos de
          // contrato (src/lib/contratoModelos/pdf.js): chunk próprio, sob demanda.
          if (id.includes('/pdfjs-dist/')) return 'pdfjs';
          return 'vendor';
        },
      },
    },
  },
})

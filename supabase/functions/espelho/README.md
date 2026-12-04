# Edge Function `espelho`

Copia o Firestore do Stronilead para `espelho.documentos`, no projeto Supabase `stronix-2-0`, e confere as contagens. Etapa 1 da migração (spec: https://claude.ai/artifact/RQS1f3WzxG2akbRXcFLSEa). Só lê o Firestore; no Postgres só grava no schema `espelho`.

## Como funciona

- **Cópia completa da noite**, às 3h de Brasília. O `pg_cron` chama a função a cada 2 minutos entre 3h e 4h58 (`supabase/cron/espelho_cron.sql`). Cada chamada anda até 100 s ou 8 páginas de 500 documentos, salva onde parou em `espelho.copias.cursor` e responde. A chamada seguinte continua dali.
- **Por coleção**, em grupo (`collectionGroup`): a lista sai das coleções que o espelho já tem, mais as que o Firestore mostra na raiz, em `artifacts/<academia>/public/data` e em `tenants/<academia>`. As de segredo (`_password_reset`, `_ratelimit`, `asaas_events`, `tenant_payments`, `private`, `invites`) nunca são lidas. As regras de exclusão espelham as da carga inicial (`regras.js`).
- **Gravação** igual à da carga: o mesmo documento é atualizado no lugar e nunca volta para trás (`atualizado_em`).
- **Apagados:** no fim de cada coleção, o que a passada não viu ganha `apagado_em`. A linha nunca sai. Se a passada fosse marcar mais de 20% da coleção (e mais de 10 documentos), ela recusa e anota em `cursor.avisos`: isso é sinal de leitura errada, não de exclusão.
- **Conferência:** quando a cópia termina, a função conta cada coleção no Firestore (`count()` do servidor, uma leitura a cada mil documentos) e no espelho (só os vivos) e grava em `espelho.conferencias` uma linha por academia e coleção, medida `documentos`. Somas de controle e amostra ficam para depois.
- **Uma passada por noite.** Duas chamadas não andam juntas (trava em `cursor.trava_ate`). Três erros seguidos, ou 20 horas sem terminar, fecham a passada com `erro`. A mensagem de erro nunca traz o corpo da resposta do Firestore.

## Segredos

- `FIREBASE_LEITURA_JSON`: JSON da conta de serviço só de leitura (`roles/datastore.viewer`). Já salvo.
- `ESPELHO_CRON_SEGREDO`: um texto aleatório longo. O mesmo valor vai no Vault como `espelho_cron_segredo`, que o cron manda no cabeçalho `x-espelho-segredo`.
- `SUPABASE_DB_URL`: vem do próprio Supabase.

## Ligar (só com o OK do Johnny)

1. Salvar `ESPELHO_CRON_SEGREDO` nos segredos das Edge Functions.
2. Publicar: `supabase functions deploy espelho --no-verify-jwt --project-ref aymyomyahicgjrdoiioj` (quem barra é o segredo).
3. Rodar uma vez à mão e ler o resumo: `POST .../functions/v1/espelho?esperar=1` com o cabeçalho `x-espelho-segredo`. Repetir até `"feito":"feita"` e conferir `espelho.copias` e `espelho.conferencias`.
4. Salvar o segredo no Vault e rodar `supabase/cron/espelho_cron.sql`.

Para desligar: `select cron.unschedule('espelho-copia-completa')`.

## Testes

- `npm test` roda `__tests__/` com um Firestore falso (as mesmas rotas REST) e um banco em memória.
- `PG_DIR=<pasta com node_modules/pg> sh supabase/tests/espelho.sh` aplica a migration num Postgres local do zero e roda a cópia com o `banco.js` de verdade.

## Limites conhecidos

- A leitura em grupo ordenada por `__name__` não deveria pedir índice novo, mas isso só se confirma na primeira chamada de verdade (passo 3).
- A conferência só conta documentos. As somas por mês e a amostra campo a campo da spec ainda não existem.
- O alerta (duas noites com diferença ou cópia que falhou) e a cópia de hora em hora ainda não existem.
- A contagem roda logo depois da cópia: um documento criado nesse intervalo dá diferença de 1 numa noite e some na seguinte.

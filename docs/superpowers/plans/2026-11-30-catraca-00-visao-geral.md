# Presenças e fotos pela catraca: visão geral dos PRs

Spec: `docs/superpowers/specs/2026-11-30-catraca-presencas-e-fotos-design.md` (status revisão, aprovada pelo Johnny em 30/11/2026).

Cada PR tem o próprio plano. A ordem importa: o PR 2 só faz sentido com o servidor do PR 1 no ar, e o PR 3 depende dos dois.

| PR | Plano | O que entrega | Como se valida |
|---|---|---|---|
| Docs | este arquivo, a spec e os três planos | os documentos na `main` | revisão do Johnny |
| 1, servidor | `2026-11-30-catraca-01-servidor.md` | chave, vínculo, presenças, volta do aluno, status, tela de Conexões, regra do Firestore, máscara no Sentry, aviso no sino | testes da `api/` e da tela, `npm run verificar:sentry`, regra publicada no console |
| 2, programa | `2026-11-30-catraca-02-programa.md` | o `.exe` que lê o log e o banco e envia ao servidor, com `--simular` e `--reprocessar` | testes do parser, do leitor e do agente; teste do `.exe` na máquina da catraca |
| 3, fotos | `2026-11-30-catraca-03-fotos.md` | download seguro, gravação no Storage, `photoSource`, chave da foto facial, remoção em massa, envio pelo programa | testes da `api/`, da ficha e do programa |

## O que o Johnny precisa fazer, e quando

1. **Antes do merge do PR 1:** publicar no console do Firebase a regra nova de `stronix_catraca_vinculos` (o texto está no plano do PR 1, tarefa 12). As regras são publicadas à mão neste projeto.
2. **Antes do PR 2 rodar na catraca:** ler o contrato da Next Fit, gerar a chave em Configurações → Conexões → Catraca e liberar o `.exe` no Windows (antivírus e SmartScreen). Quem escreve o código não mexe em segurança do Windows.
3. **Antes do PR 3 entrar:** cadastrar `FIREBASE_STORAGE_BUCKET` na Vercel (Production e Preview).
4. **A primeira execução na catraca é sempre em `--simular`** e só com o OK dele. O download do `node.exe` oficial para montar o executável também pede o OK dele antes.

## Convenções do repositório que valem em todos os PRs

- Trabalho sempre por PR, nunca na `main`. Merge só com a aprovação do Johnny.
- Commits em português, `tipo: descrição curta`, terminando com a linha `Co-Authored-By` que a sessão indicar.
- Texto de tela passa pelo humanizer: direto, sem travessão no meio da frase, sem jargão.
- Antes de abrir cada PR: `npm run lint && npm test && npm run verificar:sentry && npm run build`.
- `api/` tem limite de 12 funções na Vercel e hoje são 11. Nenhum PR deste projeto cria função nova.
- Nenhuma função de `api/` pode importar `src/lib/dailyGoal.js` nem `src/lib/firebase.js`.
- Não gravar dado pessoal no Sentry, no título da aba nem no endereço.

## Mapa dos arquivos

| Arquivo | PR | Responsabilidade |
|---|---|---|
| `api/_catracaKey.js` | 1 | gerar e conferir a chave `ctk_` |
| `api/_catracaMensagens.js` | 1 | textos e limites, sem firebase |
| `api/_catracaVinculo.js` | 1 | embaralhar, ler os pedidos e casar clientes com alunos |
| `api/_catracaPresenca.js` | 1 | ler passagens, somar o dia, decidir a volta, montar a linha |
| `api/_catracaBase.js` | 1 | autenticação pela chave e pelo gestor, coleções, limites |
| `api/_catraca.js` | 1 | os handlers e o roteador `handleCatraca` |
| `api/zap.js` | 1 | só delega as ações `catraca-*` |
| `src/lib/catracaIntegration.js` | 1 | estado, horário de funcionamento, validação da configuração e aviso |
| `src/views/settings/CatracaSection.jsx` | 1 | a tela de Configurações → Conexões → Catraca |
| `src/lib/faltosos/planoImportacao.js` | 1 | passa a exportar `fecharComoVolta` |
| `firestore.rules` | 1 | bloco de `stronix_catraca_vinculos` |
| `catraca/` | 2 | o programa (parser, leitor, banco, API, fila, agente, CLI, build) |
| `api/_catracaFoto.js` | 3 | endereço permitido, download com limites, decisão de gravar |
| `api/_catracaFotos.js` | 3 | handlers `catraca-fotos` e `catraca-remover-fotos-faciais` |
| `api/_firebaseAdmin.js` | 3 | `storageBucket` e `adminBucket()` |
| `src/views/LeadProfileView.jsx` | 3 | upload e remoção à mão gravam `photoSource: 'manual'` |
| `catraca/src/fotos.js` | 3 | escolher a foto de cada cliente e o que mudou |

## Ajustes à spec decididos ao escrever os planos

1. **A `api/` pode importar `leads.js`.** O `api/_zapSignal.js` já o importa. Por isso a linha "Voltou a treinar" reaproveita o `montarVolta` de `lotesImportacao.js` direto, sem extrair nada. A frase da spec que dizia o contrário foi corrigida.
2. **Os vínculos vão num pedido só, de até 5.000 clientes**, e não em lotes de 1.000. A regra "único nos dois lados" precisa ver todos os clientes de uma vez. A academia da STRONIX tem 3.742.
3. **Ação a mais: `catraca-config`**, do gestor, que grava `usarFotoFacial` e o horário de funcionamento. O navegador não escreve em `tenants`.
4. **Os vínculos manuais ficam como o gestor deixou**, inclusive o desligamento. O automático nunca os sobrescreve.
5. **As contagens do dia** (`pessoas`, `semVinculo`, e no PR 3 as fotos) ficam em `integrations.catraca.contagens.<AAAA-MM-DD>`, somadas com `FieldValue.increment`.
6. **A foto da catraca vai para um objeto próprio**, `tenants/<academia>/leads/<id>/avatar-nextfit.jpg`, e não para o `avatar.jpg` da ficha. Gravar no mesmo arquivo trocaria o token e quebraria a URL de uma foto posta à mão no meio do download.
7. **A foto posta à mão grava `photoSource: 'manual'`**, e não `null`, no upload e também na remoção. Com `null`, a remoção à mão deixaria o programa recolocar a foto da Next Fit. Foto sem origem nenhuma (de antes do PR 3) também conta como manual.
8. **Os testes do parser usam um log montado no desenho do log real**, com dados falsos. O log real passa pelo programa só no `--simular` da máquina da catraca, sem sair de lá. Assim nenhuma cópia com nome ou CPF entra no repositório.
9. **Os testes de `catraca/` rodam no `npm test` da raiz**, porque o Vitest acha a pasta sozinho. O CI não ganha passo novo. Só o `build:exe` usa as dependências da pasta (esbuild e postject).

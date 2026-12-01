# Faltosos pela catraca — plano

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Na academia com a catraca conectada, os faltosos são calculados todo dia às 6h pelo servidor, a partir do resumo da presença do lead, no lugar da importação semanal do Faltantes.

**Architecture:** Uma conta pura (`src/lib/faltosos/planoDiario.js`) reaproveita as regras da importação (`tarefaDoPeriodo`, `fecharComoVolta`, `fecharComoEncerrado`, `marcoAtravessado`, `urgenteDe`). Um módulo de servidor (`api/_faltososDiario.js`) lê, roda e grava por academia, disparado por uma tarefa agendada da Vercel que chama o GET de `api/zap.js` com o `CRON_SECRET`. A tela das Configurações e a Meta do professor reconhecem o modo catraca pelo `ultimaContaCatraca` da configuração.

**Tech Stack:** Node (funções Vercel, firebase-admin), React 19, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-01-faltosos-pela-catraca-design.md`. Leia também, no `CLAUDE.md`, "Faltosos e importação da Next Fit", "Meta diária do professor" e "Catraca".

**Regras:** dia é texto `AAAA-MM-DD` de Brasília (`src/lib/faltosos/dias.js`); `src/lib/faltosos/` não importa pacote (o `faltosos.imports.test.js` cobra, e arquivo novo da pasta entra na lista dele); em `api/`, `snap.exists` é propriedade; nada de nome de aluno em log ou Sentry. Commits em português (`tipo: descrição`), terminando com `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Testes com `npx vitest run <arquivo>`.

---

### Task 1: A conta do dia

**Files:**
- Modify: `src/lib/faltosos/planoImportacao.js` (exportar `tarefaDoPeriodo`, `fecharComoEncerrado` e `iguais`, sem mudar o comportamento)
- Create: `src/lib/faltosos/planoDiario.js`
- Test: `src/lib/__tests__/faltosos.planoDiario.test.js`
- Modify: `src/lib/__tests__/faltosos.imports.test.js` (pôr `planoDiario.js` na lista dos puros)

- [ ] **Step 1: Exportações**

Em `planoImportacao.js`, troque `function tarefaDoPeriodo(` por `export function tarefaDoPeriodo(`, `function fecharComoEncerrado(` por `export function fecharComoEncerrado(` e `function iguais(` por `export function iguais(`. Rode `npx vitest run src/lib/__tests__/faltosos` e confira que nada mudou. Commit `refactor: exporta as regras de período da importação dos faltosos`.

- [ ] **Step 2: Escreva os testes que falham**

O contrato da função:

```js
// planejarDia({ clientes, estados, professoresAtivos, config, hojeDia, agora, contaAnterior, inicioHistorico })
// - clientes: [{ id, ...lead }] (com presenca, professorId e os campos de contrato do lead)
// - estados: { [leadId]: doc de stronix_faltosos }
// - professoresAtivos: Set de ids de professor ativos
// - config: o stronix_config/faltosos cru; normalize com normalizarConfigFaltosos
// - contaAnterior: o ultimaContaCatraca, ou null (vale ontem)
// - inicioHistorico: 'AAAA-MM-DD' ou null
// Devolve { estados: [{ leadId, doc }], resumo: { abertos, subiram, urgentesNovos, voltaram, encerrados, semProfessor } }
```

Casos (um `it` cada), com `hojeDia = '2026-12-02'`, os marcos padrão da configuração e um cliente de contrato ativo que termina em mais de 90 dias, montado com os mesmos campos que os testes da importação usam (copie o ajudante de lead dos testes de `planoImportacao` ou de `urgente`):

1. Última presença no limite do menor marco: abre o período (`status: 'faltando'`, `inicioFalta` igual à última presença), tarefa pendente no menor marco, `fonte: 'catraca'`, `atualizadoNaContaDe: hojeDia`, `professorId` do lead.
2. A segunda rodada no mesmo dia, com o estado do caso 1 e `contaAnterior: hojeDia`: `estados` vazio.
3. Um dia depois, ainda abaixo do marco seguinte: nada muda.
4. Passa do marco seguinte: a tarefa pendente sobe de marco no mesmo card.
5. Conta pulada: `contaAnterior` três dias atrás e o marco cruzado no meio, a tarefa é criada igual.
6. Abaixo do menor marco e sem estado: nada.
7. Período aberto e o resumo (`presenca.dias`) com presença depois do `inicioFalta`: fecha como volta (`status: 'voltou'`, `voltouEm` o primeiro dia depois do início); se a presença nova também já passou do marco, abre o período novo, como a importação faz.
8. Contrato vencido, cancelado, sem contrato e trancado, com período aberto: `status: 'encerrado'`, tarefa encerrada. Sem período aberto: nada.
9. Sem presença: conta do início do contrato (confira o nome do campo no lead em `src/lib/contracts.js`, provavelmente `currentContractStartsAt`), mas nunca de antes do `inicioHistorico`. Sem os dois: de fora.
10. `professorId` do lead que não está em `professoresAtivos`: `null`, e conta em `semProfessor`.
11. Contrato terminando dentro da janela do urgente: `urgente: true` e a tarefa com o selo, pelo `urgenteDe`.
12. Estado "voltou" guardado com a mesma última presença e abaixo do marco: continua como está.

- [ ] **Step 3: Rode e veja falhar**

Run: `npx vitest run src/lib/__tests__/faltosos.planoDiario.test.js` — Expected: FAIL (módulo não existe).

- [ ] **Step 4: Implemente**

`src/lib/faltosos/planoDiario.js`, puro, importando só de `./planoImportacao.js`, `./marcos.js`, `./urgente.js`, `./configFaltosos.js` e `./dias.js`. O esqueleto:

```js
// A conta diária dos faltosos da academia com a catraca (spec
// 2026-12-01-faltosos-pela-catraca). Puro: o servidor lê, roda e grava.
import { STATUS, tarefaDoPeriodo, fecharComoVolta, fecharComoEncerrado, iguais } from './planoImportacao.js';
import { marcoAtravessado, marcoAlcancado } from './marcos.js';
import { situacaoDoContrato, urgenteDe } from './urgente.js';
import { normalizarConfigFaltosos } from './configFaltosos.js';
import { diaEmBrasilia, diaValido, maiorDia, somarDias } from './dias.js';

const primeiroDepois = (dias, dia) => (dias || []).filter((d) => diaValido(d) && d > dia).sort()[0] || null;

function ultimaPresencaDe(lead, atual, inicioHistorico) {
  const conhecida = maiorDia(lead?.presenca?.ultimoDia, atual?.ultimaPresenca);
  if (conhecida) return conhecida;
  const inicio = diaEmBrasilia(lead?.currentContractStartsAt);
  if (!inicio) return null;
  return inicioHistorico ? maiorDia(inicio, inicioHistorico) : inicio;
}

export function planejarDia({ clientes, estados, professoresAtivos, config, hojeDia, agora, contaAnterior, inicioHistorico }) {
  const cfg = normalizarConfigFaltosos(config);
  const e0 = diaValido(contaAnterior) && contaAnterior < hojeDia ? contaAnterior : somarDias(hojeDia, -1);
  const saida = [];
  const resumo = { abertos: 0, subiram: 0, urgentesNovos: 0, voltaram: 0, encerrados: 0, semProfessor: 0 };
  for (const lead of clientes) {
    const atual = estados[lead.id] || null;
    let novo = atual;
    // As regras da spec, seção 2, nesta ordem: contrato não ativo fecha o
    // período aberto; volta pelo resumo; abre ou sobe pelo
    // marcoAtravessado({ ultimaPresenca: inicioFalta, e0, e: hojeDia, marcos })
    // com tarefaDoPeriodo, e o urgente pelo urgenteDe(lead, agora, janela) e
    // marcoAlcancado; carimbo fonte e atualizadoNaContaDe só quando o estado
    // muda de verdade.
    if (novo && !iguais(novo, atual)) saida.push({ leadId: lead.id, doc: novo });
  }
  return { estados: saida, resumo };
}
```

Confira os nomes reais em `configFaltosos.js` (o que `normalizarConfigFaltosos` devolve para os marcos e para a janela do urgente), em `marcos.js` e em `dias.js` (`diaEmBrasilia` aceita Timestamp e Date?), e escreva o miolo seguindo o trecho da importação em `planoImportacao.js` (linhas 500 a 600), que faz o mesmo a partir do Faltantes. O `importacaoId` que `tarefaDoPeriodo` e `fecharComoVolta` recebem vira `catraca-${hojeDia}`.

- [ ] **Step 5: Rode e veja passar** — `npx vitest run src/lib/__tests__/faltosos.planoDiario.test.js src/lib/__tests__/faltosos.imports.test.js`.

- [ ] **Step 6: Commit** `feat: conta diária dos faltosos pela catraca`.

---

### Task 2: O servidor e a tarefa agendada

**Files:**
- Create: `api/_faltososDiario.js`
- Modify: `api/zap.js` (o GET entrega `acao=faltosos-diario` antes do cartão)
- Modify: `vercel.json` (crons)
- Test: `api/__tests__/faltososDiario.test.js` (use o banco falso `api/__tests__/_catracaBanco.js`)

- [ ] **Step 1: Testes que falham**

- Sem `process.env.CRON_SECRET`: 503.
- Com a variável e sem o cabeçalho, ou com o valor errado: 401.
- Com o cabeçalho certo: roda só nas academias com `integrations.catraca.keyHash`, sem `revokedAt`, e com `faltosos` em `modules`. A academia sem catraca não é tocada.
- Grava o estado de um cliente que passou do marco e grava `ultimaContaCatraca` na `stronix_config/faltosos` da academia.
- Uma academia que dá erro na leitura não impede a outra; a resposta traz `{ ok: true, academias, falharam: 1 }` e o `captureError` foi chamado (troque `../_sentry.js` por um falso, como no `catracaRoute.test.js`).

- [ ] **Step 2: Implemente**

`api/_faltososDiario.js` exporta `handleFaltososDiario(req, res)`:
- confere `process.env.CRON_SECRET` (503 `{ error: 'desligado' }` sem ele) e o `Authorization: Bearer <segredo>` com `timingSafeEqual` de `node:crypto` sobre buffers do mesmo tamanho (401 sem ele);
- lista `tenants` e filtra as com catraca e módulo (`hasModule`, de `src/lib/modules.js`);
- por academia, dentro de `try/catch`: lê os clientes (a mesma consulta de Clientes; veja `clientsAllQuerySpec` em `src/lib/leadQueries.js` e reproduza com o Admin SDK), todos os docs de `stronix_faltosos`, os professores (`stronix_professores`, `ativo !== false`) e `stronix_config/faltosos`; `inicioHistorico` é a menor chave de `integrations.catraca.contagens`; roda `planejarDia` com `hojeDia = hojeEmBrasilia()` e `agora = new Date()`; grava os estados em lotes de 400 (`set` do doc inteiro, como a importação) e por último `ultimaContaCatraca` com `merge`;
- os caminhos das coleções saem dos mesmos ajudantes do `api/_catracaBase.js` (`colecaoDaAcademia`, `PATHS`); o id do doc da configuração é o `CONFIG_FALTOSOS_ID` de `src/lib/firebase.js` (confira se a `api/` pode importar dali; se não, use a mesma string e um teste que compare as duas);
- responde `200 { ok: true, academias, falharam }`.

Em `api/zap.js`, no começo do tratamento do GET, se `req.query.acao === 'faltosos-diario'`, devolva `handleFaltososDiario(req, res)`.

`vercel.json` ganha, no topo:

```json
"crons": [{ "path": "/api/zap?acao=faltosos-diario", "schedule": "0 9 * * *" }],
```

- [ ] **Step 3: Rode e veja passar** — `npx vitest run api/__tests__/faltososDiario.test.js api/__tests__/zapRoute.test.js api/__tests__/catracaRoute.test.js`.

- [ ] **Step 4: Commit** `feat: faltosos calculados todo dia pela catraca no servidor`.

---

### Task 3: A tela

**Files:**
- Modify: `src/lib/faltosos/configFaltosos.js` (`normalizarConfigFaltosos` devolve também `ultimaContaCatraca`, dia válido ou `null`)
- Modify: `src/views/settings/FaltososPanel.jsx` (e os textos em `src/lib/faltosos/abaFaltosos.js`, se moram lá)
- Modify: `src/lib/faltosos/metaProfessor.js` (`feitosDaSemana`) e quem a chama
- Test: os testes existentes do painel (`faltososPanel.test.js`) e do `metaProfessor`, com os casos novos

- [ ] **Step 1: Testes que falham**

- Com `ultimaContaCatraca` na configuração, o painel não mostra "Importar planilhas", o "como exportar" nem a ligação de professores da Next Fit, e mostra "Os faltosos vêm da catraca, todo dia às 6h. Última conta: <dd/mm>". Sem o campo, o painel é o de hoje.
- `feitosDaSemana` no modo catraca conta desde a segunda-feira da semana de hoje (em Brasília); fora dele, como hoje.

- [ ] **Step 2: Implemente, rode os testes e faça o commit** `feat: bloco Faltosos e Meta do professor no modo catraca`.

---

### Task 4: Documentação, verificação e PR

- [ ] **Step 1:** No `CLAUDE.md`, na seção "Faltosos e importação da Next Fit", um item "Faltosos pela catraca" com: quem entra, a conta (`planoDiario.js`), o disparo (`vercel.json` crons, `acao=faltosos-diario`, `CRON_SECRET`), o modo catraca da tela e que a importação continua para quem não tem catraca. Na seção "Catraca", uma linha apontando para ele.
- [ ] **Step 2:** Com o harness local `src/__repro__/` fora da pasta, `npm run lint && npm test && npm run verificar:sentry && npm run build`, tudo verde.
- [ ] **Step 3:** Commit `docs: faltosos pela catraca`.
- [ ] **Step 4:** Push e `gh pr create --title "feat: faltosos pela catraca"`, com o corpo dizendo o que muda, que o Johnny precisa cadastrar `CRON_SECRET` na Vercel (Production) antes de a tarefa rodar, que nenhuma regra do Firestore muda (só o servidor grava) e que nada foi testado com dado real. Termina com `🤖 Generated with [Claude Code](https://claude.com/claude-code)`.

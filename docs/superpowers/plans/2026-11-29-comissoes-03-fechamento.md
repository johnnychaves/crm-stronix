# Comissões, PR 3: o fechamento, os descontos e o extrato

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** o gestor fecha o mês de comissões, e os valores ficam congelados. A venda cancelada depois do fechamento vira desconto no mês do cancelamento, e o gestor imprime o extrato de cada consultor.

**Architecture:**
- O fechamento mora em `stronix_comissao_fechamentos/AAAA-MM` (as regras, a configuração, quem fechou e as reaberturas) e em `.../AAAA-MM/pessoas/{userId}` (as linhas congeladas de cada pessoa, com a situação repetida, porque o consultor só lê o documento dele).
- O desconto é da conta pura (`calcularComissoes`, com `anteriores`): ela recebe os documentos das pessoas dos meses fechados e lê o valor congelado.
- A gravação mora em `src/lib/comissoes/fechamentoWrites.js`, e o que se grava, em `src/lib/comissoes/fechamento.js`, puro.
- O extrato usa o `ReportPrint` dos Relatórios, com a ficha montada pela aba do mês.

**Tech Stack:** React 19, Firebase (Firestore), Vitest com jsdom.

Spec: `docs/superpowers/specs/2026-11-29-comissoes-design.md`, seções 2 (o desconto), 4, 5 e 6. Visão geral: `2026-11-29-comissoes-00-visao-geral.md`. Mockup: tela 3, Fechamento do gestor.

---

## Os dados

**`stronix_comissao_fechamentos/{AAAA-MM}`** (só o gestor lê e grava; ninguém apaga):

| Chave | O quê |
|---|---|
| `tenantId`, `mes` | A academia e o mês do id. |
| `status` | `fechado` ou `reaberto`. |
| `regras` | As regras do momento do fechamento. |
| `config` | `{ quando, canceladaDepois }` do momento. |
| `fechadoPorId`, `fechadoPorNome`, `fechadoEm` | Quem fechou e quando (hora do servidor ao fechar). |
| `reaberturas` | Lista de `{ motivo, porId, porNome, em }` (`em` em texto ISO, porque o Firestore não aceita a hora do servidor dentro de lista). Só cresce. |

**`stronix_comissao_fechamentos/{AAAA-MM}/pessoas/{userId}`** (só o gestor grava; o gestor lê todos, e o consultor lê o dele pelo `authUid`; o professor não lê; ninguém apaga):

| Chave | O quê |
|---|---|
| `tenantId`, `mes`, `userId` | A academia, o mês e a pessoa do caminho. |
| `nome`, `authUid` | O nome e o login da pessoa no fechamento. |
| `status` | O mesmo da reabertura: `fechado` ou `reaberto`. |
| `vendas`, `metas`, `descontos` | As linhas congeladas. |
| `porVenda`, `porMeta`, `descontoTotal`, `total` | As somas, em centavos. |
| `fechadoEm` | A hora do servidor ao fechar. |

## Decisões

- **Só fecha o mês que já acabou.** Fechar o mês em andamento deixaria de fora a venda que viesse depois, porque o mês fechado mostra o que foi gravado.
- **Fechar grava um documento para cada pessoa da tabela:** quem teve comissão e quem vende e está ativo, com zero. Quem tinha documento de um fechamento anterior e saiu da tabela ganha um documento zerado. Assim o consultor sempre sabe se o mês está fechado.
- **Reabrir** volta o mês à conta de hoje: a situação vira `reaberto` no mês e nos documentos das pessoas, e o motivo entra na lista de reaberturas. Nada é apagado.
- **O desconto** só existe na venda com "Descontar no mês seguinte". Ele vale para o contrato `cancelado` com a data do cancelamento no mês, vendido num mês anterior que está fechado e que tem a linha dele congelada. O valor é o da linha congelada, e o desconto é de quem recebeu a comissão.
- **Limite conhecido:** o cancelamento lançado com data num mês que já fechou não vira desconto, porque o mês do cancelamento já está congelado.

## Mapa de arquivos

| Arquivo | O quê |
|---|---|
| `src/lib/comissoes/calcular.js` | `anteriores`, os descontos, `descontoTotal` e `mesesDosDescontos`. |
| `src/lib/comissoes/fechamento.js` (novo) | `fechamentoParaGravar`, `pessoaParaGravar`, `pessoaFechada`, `pessoasDoFechamento` e a ficha do extrato. |
| `src/lib/comissoes/fechamentoWrites.js` (novo) | `fecharMes` e `reabrirMes`. |
| `src/hooks/useFechamentoDoMes.js` (novo) | O mês e as pessoas, para o gestor. |
| `src/hooks/usePessoasFechadas.js` (novo) | Os documentos das pessoas de uma lista de meses: todos (gestor) ou só o da pessoa (consultor). |
| `src/views/settings/comissoes/ComissoesMes.jsx` | Fechar, Reabrir, o mês congelado, a coluna Descontos e o extrato. |
| `src/views/inicio/InicioView.jsx`, `InicioPartes.jsx` | A prévia com os descontos. |
| `src/App.jsx`, `SettingsView.jsx`, `ComissoesSection.jsx` | O nome da academia até o extrato. |
| `firestore.rules` | Os dois `match` novos. |

## Tarefa 1: a conta

- [ ] Teste (`comissoesCalcular.test.js`): o desconto no mês do cancelamento com o valor congelado (mesmo com a regra de hoje diferente), sem desconto com "Manter", no recebimento, sem o mês fechado e com o mês reaberto; os meses que a tela precisa ler (`mesesDosDescontos`).
- [ ] Implementar. O teste passa, também com `TZ=UTC`.

## Tarefa 2: a gravação e as regras

- [ ] Teste (`comissoesFechamentoRules.test.js`, no molde do `titulosRules.test.js`): as chaves que o `fecharMes` e o `reabrirMes` gravam contra o `hasOnly` e o `hasAll` das regras; a reabertura que só cresce; o mês já fechado que recusa fechar de novo; só o gestor grava, ninguém apaga, o consultor lê só o dele e o professor não lê.
- [ ] Implementar `fechamento.js`, `fechamentoWrites.js` e as regras. Conferir a sintaxe sem publicar.

## Tarefa 3: a aba do mês

- [ ] Teste (`comissoesFechamento.behavior.test.js`, jsdom): Fechar no mês que acabou grava, e no mês em andamento fica desligado; o mês fechado mostra o que foi gravado e o selo "Fechado"; Reabrir pede o motivo e grava; a coluna Descontos; o Extrato em PDF monta a folha com as linhas congeladas.
- [ ] Implementar.

## Tarefa 4: a prévia

- [ ] Teste (`inicioComissao.behavior.test.js`): a parte Descontos e a linha do desconto. A prévia é sempre a conta de hoje, porque o mês em andamento nunca está fechado (só fecha o mês que acabou).
- [ ] Implementar.

## Tarefa 5: verificação, CLAUDE.md, commit e PR

- [ ] `npm run lint && npm test && npm run verificar:sentry && npm run build`, também com `TZ=UTC`.
- [ ] `CLAUDE.md`: a seção Comissões.
- [ ] Commit, push e PR para a `main`, com o trecho exato do `firestore.rules` a publicar no corpo.

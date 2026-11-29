# Financeiro do cliente: visão geral

> **Para quem executa:** use superpowers:subagent-driven-development (recomendado) ou superpowers:executing-plans, um PR por vez. Cada PR tem o próprio plano, escrito quando ele começa.

**Spec:** `docs/superpowers/specs/2026-11-29-financeiro-do-cliente-design.md` (aprovada pelo Johnny em 29/11/2026). **Mockup:** `docs/superpowers/specs/mockups/2026-11-28-financeiro.html`, telas 1, 2 e 3, com a lista A.

**Objetivo:** com o Stronix 2.0, a venda gera os títulos do cliente (`stronix_titulos`), cada título é recebido num passo à parte, e a ficha ganha a aba Financeiro.

**Regra que vale para os dois PRs:** sem o módulo `faltosos`, nada muda, e nada é lido nem gravado em `stronix_titulos`. Os valores são sempre centavos inteiros. O "vencido" é calculado pelo dia de Brasília (`api/_horarioDeBrasilia.js`).

## PRs

| # | Plano | O que entra | Depende de |
|---|---|---|---|
| 1 | `2026-11-29-financeiro-01-venda-e-aba.md` | `src/lib/financeiro/titulos.js`, a regra de leitura e criação de `stronix_titulos` com o teste, a parte Pagamento da venda (títulos no lote do `commitMatricula`), a cópia de `parcelasRegra` e a aba Financeiro só para leitura | nada |
| 2 | `2026-11-29-financeiro-02-receber.md` (escrever ao começar) | o Receber (parcial e restante), os botões "Confirmar venda" e "Confirmar e receber agora", o Ver recebimento e o Desfazer, o Cancelar parcela, as parcelas no cancelamento do contrato, o aviso "Parcela vencida" no cabeçalho, a linha do tempo e as regras de update de `stronix_titulos` | PR 1 |

## Decisões tomadas nos planos

- **Os botões "Confirmar venda" e "Confirmar e receber agora"** entram no PR 2, junto com o Receber, que o segundo abre. No PR 1 o botão da venda continua com o nome de hoje.
- **A regra do Firestore cresce por PR.** O PR 1 libera só a leitura e a criação, e o recebimento, o estorno e o cancelamento ficam como update recusado. O PR 2 acrescenta os updates, com o teste de cada caminho. As duas versões são publicadas no console pelo Johnny antes do merge de cada PR.
- **"Entrada":** a spec põe o resto dos centavos na primeira parcela e chama de "Entrada" a primeira com valor diferente. Para o resto dos centavos não virar Entrada sozinho, a primeira parcela só vira "Entrada" quando quem vende troca o valor dela. Nesse momento, as outras se redistribuem em partes iguais, como no mockup (Entrada de R$ 249,00 mais 10 de R$ 273,90).

## Em aberto para o Johnny (antes do PR 2)

- **Corrigir depois da venda:** o Corrigir do contrato (`buildContractEdit`) pode trocar o valor ou o plano depois da venda, e a spec não diz o que acontece com os títulos já gerados. Hoje eles ficariam com a soma antiga.

## Verificação de cada PR

`npm run lint && npm test && npm run verificar:sentry && npm run build`. A tela é conferida no harness local, com o módulo ligado e desligado. O merge só acontece com o ok do Johnny e com a regra publicada.

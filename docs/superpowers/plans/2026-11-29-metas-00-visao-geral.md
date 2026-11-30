# Comissão no contrato e Metas da academia: visão geral

> **Para quem executa:** use superpowers:subagent-driven-development (recomendado) ou superpowers:executing-plans, um PR por vez. Cada PR tem o próprio plano, escrito quando ele começa.

**Spec:** `docs/superpowers/specs/2026-11-29-comissao-no-contrato-e-metas-design.md`, aprovada pelo Johnny em 29/11/2026. **Mockup:** `docs/superpowers/specs/mockups/2026-11-29-metas-da-academia-v2.html`, proposta B (uma meta por vez), com os efeitos e o editor em passos.

**Objetivo:** com o Stronix 2.0, cada contrato guarda a regra de comissão e o quanto entra para a meta, e o gestor monta e acompanha as Metas da academia do mês.

**Regras que valem para os três PRs:**
- Sem o módulo `faltosos`, nada muda.
- Os valores em dinheiro das metas são centavos inteiros.
- O mês é a chave `AAAA-MM`.
- A regra do Firestore de cada PR é publicada pelo Johnny no console antes do merge.

## PRs

| # | Plano | O que entra | Depende de |
|---|---|---|---|
| 1 | `2026-11-29-metas-01-comissao-no-contrato.md` (escrever ao começar) | os três campos de comissão na gaveta do contrato, a coluna Comissão na tabela e a cópia `comissaoRegra` na venda | o merge do #344 (Financeiro, PR 2), porque os dois mexem na venda |
| 2 | `2026-11-29-metas-02-dados-e-configuracao.md` | `stronix_metas`, a regra com o teste, o item Metas da academia no Administrativo, a lista das metas do mês com o mês no endereço, a Nova meta e o Editar em três passos e o "Copiar de outubro" | nada (não toca na venda) |
| 3 | `2026-11-29-metas-03-acompanhamento.md` (escrever ao começar) | o `medir.js`, a lista com os anéis, o painel com a curva e o ranking, os efeitos, a meta escolhida no endereço, o índice da Receita e o cartão do consultor na Meta diária | o PR 2; a Receita precisa do Financeiro na main |

**Ordem:** o PR 2 vem primeiro, porque não toca na venda. O PR 1 espera o merge do #344, e o PR 3 vem depois do PR 2.

## Decisões tomadas nos planos

- **Os atalhos do passo 2 ficam para o PR 3.** "O resultado do mês anterior", "média de 3 meses" e "+10% do mês anterior" são medidas, e a conta das medidas (`medir.js`) é do PR 3. No PR 2, o passo 2 tem só o campo grande. O mesmo vale para o anel ao lado de cada meta na lista do "Configurar metas".
- **A tela do PR 2 é provisória no corpo.** Até o PR 3, `/configuracoes/metas` mostra o mês, as setas, o "Configurar metas" e a lista simples das metas do mês (nome, alvo e a divisão). O PR 3 troca esse corpo pela lista com anéis e pelo painel da proposta B.
- **A meta escolhida no endereço (`meta=<id>`)** entra no PR 3, junto com o painel.

## Verificação de cada PR

`npm run lint && npm test && npm run verificar:sentry && npm run build`. A tela é conferida no harness local, com o módulo ligado e desligado. O merge só acontece com o ok do Johnny e com a regra publicada.

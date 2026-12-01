# Contratos e a nova organização das Configurações: visão geral

> **Para quem executa:** use superpowers:subagent-driven-development (recomendado) ou superpowers:executing-plans, um PR por vez. Cada PR tem o próprio plano, escrito quando ele começa.

**Spec:** `docs/superpowers/specs/2026-11-28-contratos-e-configuracoes-design.md` (aprovada pelo Johnny em 28/11/2026).

**Objetivo:** com o Stronix 2.0, as Configurações ganham o trilho aberto, com os grupos Administrativo e CRM, e a seção Contratos, onde ficam os planos sem recorrência e os freepass. O contrato vendido copia a regra de trancamento do plano, e o Trancar da ficha respeita essa regra.

**Regra que vale para os três PRs:** sem o módulo `faltosos`, nada muda. Todo teste novo cobre os dois casos, com e sem o módulo.

## PRs

| # | Plano | O que entra | Depende de |
|---|---|---|---|
| 1 | `2026-11-28-contratos-01-trilho.md` | Trilho aberto do Stronix 2.0 com a busca, os grupos Administrativo e CRM, um item por catálogo, Modalidades e unidades, a seção Contratos com as telas de hoje (Planos e Tipos de freepass) e os endereços antigos mapeados | nada |
| 2 | `2026-11-28-contratos-02-tela.md` (escrever ao começar) | Tela Contratos: tabela, pílulas, gaveta com o Tipo, trancamento, parcelamento no cartão, freepass dentro da gaveta e `src/lib/contratosRegras.js` (leitura dos campos) | PR 1 |
| 3 | `2026-11-28-contratos-03-venda-e-trancar.md` (escrever ao começar) | A venda copia `trancamentoRegra` e mostra o parcelamento. O Trancar respeita o limite, o gestor passa com motivo, o card avisa e o Reativar registra quando passou do limite | PR 2 |

## Verificação de cada PR

`npm run lint && npm test && npm run verificar:sentry && npm run build`. O teste com a tela aberta fica no harness local, com o módulo ligado e desligado. O merge só acontece com o ok do Johnny e nunca apaga a branch.

## Regras do Firestore

Nenhuma muda nos três PRs: os planos e o `stronix_config/general` já são gravados pelo gestor, e o contrato já é gravado na venda. Se algum PR descobrir o contrário, ele para e avisa antes do merge.

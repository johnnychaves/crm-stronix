# Comissões, PR 1: regras e configuração

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** o gestor monta as regras de comissão da academia em Configurações → Administrativo → Comissões, escolhe quando a venda conta, e a "Comissão por venda" dos contratos vira regra. Ainda não há conta: ela vem no PR 2.

**Architecture:**
- A regra pura mora em `src/lib/comissoes/regras.js`: os tipos, a configuração com o padrão, o rascunho da gaveta, a validação, o que se grava, os textos da lista, as sobreposições e as regras da migração.
- A gravação mora em `src/lib/comissoes/comissoesWrites.js`: salvar e excluir regra, gravar um campo da configuração e a migração numa transação.
- A leitura é o `useComissoes` (`src/hooks/`), com a configuração e as regras ao vivo, presa ao portão de ociosidade.
- A tela mora em `src/views/settings/comissoes/`: `ComissoesSection` (cabeçalho, "quando a venda conta", a lista e o aviso) e `RegraGaveta` (o editor, no `Sheet`, como a gaveta do contrato).

**Tech Stack:** React 19, Tailwind v4, shadcn (Sheet, RadioGroup), lucide, Firebase (Firestore), Vitest com jsdom.

Spec: `docs/superpowers/specs/2026-11-29-comissoes-design.md`, seções 1 e 5. Visão geral e decisões: `2026-11-29-comissoes-00-visao-geral.md`. Mockup: tela 1, Regras.

---

## Os dados

**`stronix_comissao_regras/{id}`**, gravado inteiro (`setDoc`, sem `merge`), sempre com as mesmas chaves:

| Chave | O quê |
|---|---|
| `tenantId` | A academia (`appId`). |
| `tipo` | `'venda'` ou `'meta'`. |
| `nome` | Texto de 1 a 80 caracteres. |
| `fixoCentavos` | Inteiro maior que zero, ou `null`. |
| `percentual` | Número maior que zero e até 100, com até duas casas, ou `null`. |
| `tiposVenda` | Lista dos tipos do Gerencial (`nova`, `renovacao`, `retorno`, `upgrade`). Vazia é todos. Só na regra por venda. |
| `contratos` | Lista de ids de `stronix_planos`. Vazia é todos. Só na regra por venda. |
| `pessoas` | Lista de ids de `stronix_users`. Vazia é todos os consultores. Só na regra por venda. |
| `metaTipo` | `faturamento`, `receita`, `alunos` ou `vendas_contrato`, só na regra por meta. Senão `null`. |
| `metaPlanoId` | O contrato da meta `vendas_contrato`. Senão `null`. |
| `origemPlanoId` | O contrato de onde a regra veio na migração. Senão `null`. |
| `atualizadoPorId` | Quem gravou. |
| `atualizadoEm` | Hora do servidor. |

A regra por venda tem `fixoCentavos`, `percentual` ou os dois. A regra por meta tem um só: o fixo, ou o percentual, que só vale nas metas em dinheiro (faturamento e receita).

**`stronix_config/comissoes`**, gravado com `merge`, um campo por vez:

| Chave | O quê |
|---|---|
| `tenantId` | A academia. |
| `quando` | `'venda'` (o padrão) ou `'recebimento'`. |
| `canceladaDepois` | `'descontar'` (o padrão) ou `'manter'`. |
| `migrado` | `true` depois da migração. |
| `atualizadoPorId` e `atualizadoEm` | Quem e quando, a cada gravação. |

## Mapa de arquivos

| Arquivo | O quê |
|---|---|
| `src/lib/comissoes/regras.js` (novo) | `TIPOS_VENDA`, `METAS_DA_REGRA`, `configDeComissoes`, `rascunhoDaRegra`, `problemaDaRegra`, `regraParaGravar`, `valorDaRegraTexto`, `filtrosDaRegraTexto`, `sobreposicoes`, `regrasDaMigracao` e `ordenarRegras`. |
| `src/lib/comissoes/comissoesWrites.js` (novo) | `salvarRegra`, `excluirRegra`, `gravarConfigComissoes` e `migrarComissaoDosContratos`. |
| `src/hooks/useComissoes.js` (novo) | A configuração e as regras ao vivo. |
| `src/views/settings/comissoes/ComissoesSection.jsx` (novo) | A seção. |
| `src/views/settings/comissoes/RegraGaveta.jsx` (novo) | A gaveta. |
| `src/lib/firebase.js` | `COMISSAO_REGRAS_PATH` e `CONFIG_COMISSOES_ID`. |
| `src/lib/routes.js` | `comissoes: 'comissoes'` em `SETTINGS_SECTIONS`. |
| `src/lib/settingsRail.js` e `src/views/settings/settingsRailIcons.js` | O item no grupo Administrativo, depois de Metas da academia, e o ícone. |
| `src/views/settings/SettingsView.jsx` | A seção no `secao === 'comissoes'`. |
| `src/lib/contratosRegras.js`, `ContratoGaveta.jsx` | O campo "Comissão por venda" sai do rascunho, da validação, do que se grava e da gaveta. O `comissaoTexto` deixa de mostrar o valor. |
| `firestore.rules` | O `match` de `stronix_comissao_regras`, o de `stronix_config/comissoes` e o geral de `stronix_config` sem o id `comissoes`. |

## Tarefa 1: a regra pura

- [ ] Teste (`src/lib/__tests__/comissoesRegras.test.js`):
  - a configuração sem documento é na venda, descontar e não migrado, e valor estranho volta ao padrão;
  - a regra por venda pede um valor (fixo, percentual ou os dois), o percentual vai até 100 com duas casas, e "Escolher contratos" ou "Escolher pessoas" pede pelo menos um;
  - a regra por meta pede a meta, o contrato na de vendas de um contrato e um valor só, e o percentual só nas metas em dinheiro;
  - o que se grava tem sempre as mesmas chaves, a regra por meta grava as listas vazias e a por venda grava a meta como `null`;
  - os textos: "R$ 30 + 2%", "5%", "R$ 350", "2% do que fez", os filtros e "Todos os contratos";
  - as sobreposições: duas regras por venda que pegam a mesma venda, pelo tipo, pelo contrato (sem os que não geram comissão) e pela pessoa, com o exemplo; tipos, contratos ou pessoas sem nada em comum não avisam; a regra por meta não entra;
  - a migração: um contrato com comissão vira uma regra "Venda de <contrato>" com o id `contrato-<id>`, e o que não tem valor não vira.
- [ ] Implementar `regras.js`. O teste passa.

## Tarefa 2: a gravação e as regras do Firestore

- [ ] Teste (`src/lib/__tests__/comissoesRules.test.js`, no molde do `metasRules.test.js`): chama as gravações de verdade com um Firestore falso e cobra:
  - a regra gravada tem exatamente as chaves do `hasOnly` e do `hasAll` do `match` de `stronix_comissao_regras`, com a academia e a hora do servidor;
  - a configuração gravada só tem chaves do `hasOnly` do `match` de `stronix_config/comissoes`;
  - a migração cria as regras e a marca na mesma transação, e não roda de novo com a marca gravada;
  - só o gestor grava, quem lê é da academia com o módulo e sem ser professor;
  - a regra geral de `stronix_config` deixa de fora o id `comissoes`.
- [ ] Implementar `comissoesWrites.js`, os caminhos no `firebase.js` e as regras no `firestore.rules`. Conferir a sintaxe das regras sem publicar.

## Tarefa 3: a tela

- [ ] Teste (`src/lib/__tests__/comissoesSection.behavior.test.js`, jsdom, com as gravações e a leitura trocadas por dublês):
  - a escolha de quando a venda conta grava o campo, e o "Cancelada depois do fechamento" só aparece na venda;
  - a lista mostra as regras com o valor e os filtros, e o aviso de sobreposição;
  - a gaveta por venda salva a regra com os filtros escolhidos e trava sem valor;
  - a gaveta por meta só oferece o percentual nas metas em dinheiro;
  - a regra por meta cuja meta não está dividida no mês ganha o aviso;
  - a migração roda uma vez quando a configuração não tem a marca, e não roda com ela.
- [ ] Implementar `useComissoes`, a seção, a gaveta, o item no trilho e a rota. Os ícones são do lucide, de traço e sem cor.

## Tarefa 4: o campo sai da gaveta do contrato

- [ ] Os testes de `contratosRegras.test.js`, `contratosSection.behavior.test.js` e da gaveta passam a cobrar que o rascunho não tem mais o campo, que o que se grava não tem `comissaoPorVendaCentavos` e que a coluna mostra "Gera · 100% na meta" ou "Não gera".
- [ ] Tirar o campo de `rascunhoDoPlano`, `problemaDoContrato`, `planoDoRascunho`, `comissaoTexto` e `ContratoGaveta`. O `regraDeComissao` continua lendo o valor, porque a migração o usa e a venda copia a regra.

## Tarefa 5: verificação, CLAUDE.md, commit e PR

- [ ] `npm run lint && npm test && npm run verificar:sentry && npm run build`, também com `TZ=UTC`.
- [ ] `CLAUDE.md` do Stronilead: a seção Comissões e a tela Contratos sem o campo.
- [ ] Commit, push e PR para a `main`. No corpo, em destaque, as regras do Firestore a publicar antes do merge.

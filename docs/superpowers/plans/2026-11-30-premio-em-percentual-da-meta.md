# Prêmio da equipe em percentual da meta

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** o prêmio da equipe pode ser um percentual do valor da meta do mês (do primeiro nível ou do próprio nível), além do valor fixo de hoje, para o prêmio acompanhar a meta sem o gestor editar a regra todo mês.

**Architecture:**
- A regra de prêmio (`tipo: 'equipe'`) tem o valor fixo em `fixoCentavos` (como hoje) ou o percentual em `percentual` com a base em `percentualBase` (`'alvoBase'`, o primeiro nível, ou `'alvo'`, o próprio nível). Nenhuma chave nova.
- O valor do prêmio no mês sai de uma função só, `premioDaRegra(r, medida)`, em `calcular.js`: o fixo, ou o percentual vezes o alvo da base na meta medida, arredondado para baixo no centavo. A conta, o painel de Metas e o "Como fica" usam essa função.
- A linha do prêmio guarda o `premio` do mês, o percentual, a base e o nome do nível da base. O fechamento congela tudo.

**Tech Stack:** React 19, Firebase (Firestore), Vitest com jsdom.

Spec: `docs/superpowers/specs/2026-11-30-premio-em-percentual-da-meta-design.md`. Sem mockup.

---

## Decisões

- **A escolha do valor** usa o mesmo campo do rascunho da regra por meta (`metaValor`: `'fixo'` ou `'percentual'`). Trocar o tipo da regra nova leva a base ao padrão do tipo (`'feito'` na meta, `'alvoBase'` no prêmio).
- **O primeiro nível** é o nível Meta, que é sempre o primeiro e obrigatório. O texto usa o nome dele na lista da academia.
- **A conta em centavos** é inteira: o alvo vezes o percentual em centésimos, dividido por 10.000 e arredondado para baixo.
- **A forma no texto da linha:** "1,5% da Meta" na prévia do Início e no extrato. O prêmio de valor fixo não ganha texto novo.
- **As regras do Firestore mudam** e são publicadas pelo par, com o OK do Johnny, logo antes do merge.

## Mapa de arquivos

| Arquivo | O quê |
|---|---|
| `src/lib/comissoes/regras.js` | `PERCENTUAL_BASE.ALVO_BASE`, a leitura, o rascunho, a validação, o que se grava, o texto do valor (com os níveis) e o texto da forma na linha. |
| `src/lib/comissoes/calcular.js` | `premioDaRegra`, as linhas de prêmio e o `premiosDaMeta` com o valor do mês. |
| `src/lib/comissoes/exemplo.js` | O que falta e a frase do prêmio do mês no "Como fica". |
| `src/lib/comissoes/fechamento.js` | O extrato com a forma do prêmio. |
| `firestore.rules` | As duas formas do prêmio e a base `'alvoBase'` só no prêmio. |
| `src/views/settings/comissoes/*` | A gaveta com a escolha do valor e da base, o "Como fica" e a lista. |
| `src/views/inicio/InicioPartes.jsx` | A prévia com a forma do prêmio. |

## Tarefa 1: a regra pura e a conta

- [x] Teste (`comissoesRegras.test.js`): a validação (fixo ou percentual, a base, a meta em dinheiro), o que se grava, o texto do valor e da forma.
- [x] Teste (`comissoesCalcular.test.js`): as duas bases nos três níveis, o arredondamento, o mês sem a meta ou sem o nível, "só o mais alto" e "soma", o valor fixo igual, o caso da STRONIX (1%, 1,5% e 2% da Meta) e o fechamento.
- [x] Teste (`comissoesExemplo.test.js`): a frase do prêmio do mês e o mês sem meta.
- [x] Implementar.

## Tarefa 2: as regras do Firestore

- [x] Teste (`comissoesRules.test.js`): as duas formas do prêmio, a `'alvoBase'` só no prêmio e as chaves de quem grava.
- [x] Mudar o `firestore.rules` e validar a sintaxe, sem publicar.

## Tarefa 3: as telas

- [x] Teste (jsdom): a gaveta com a escolha do valor e da base, o "Como fica" com o prêmio do mês, a lista e o painel da meta com o valor calculado.
- [x] Implementar.

## Tarefa 4: verificação, CLAUDE.md, commit e PR

- [x] `npm run lint && npm test && npm run verificar:sentry && npm run build`, também com `TZ=UTC`.
- [x] `CLAUDE.md`: a seção Comissões.
- [x] Commit, push e PR para a `main`, com o trecho exato do `firestore.rules` no corpo.

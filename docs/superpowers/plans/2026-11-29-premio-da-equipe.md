# Prêmio da equipe

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** quando a academia bate uma meta ou um nível dela, um prêmio em reais é dividido entre os consultores, proporcional ao que cada um fez ou igual, e aparece na prévia, na tabela do mês, no extrato, no fechamento e no painel da meta.

**Architecture:**
- Um terceiro tipo de regra de comissão, `'equipe'`, com a meta e o nível (`metaTipo`, `metaPlanoId`, `metaNivelId`), o prêmio em `fixoCentavos`, o jeito de dividir em `rateio` (`'proporcional'` ou `'igual'`) e "Para quem vale" em `pessoas`.
- O `medirMetas` passa a devolver o que cada pessoa fez na meta (`feitoPorPessoa`), também quem não está na divisão.
- A conta (`calcular.js`) ganha as linhas de prêmio: paga quando a academia bate o nível, divide entre quem fez mais que zero e está em "Para quem vale" (`dividirPremio`), e segue o `niveisMeta` entre as regras de prêmio da mesma meta. Cada pessoa ganha `premios` e `porPremio`, e o `total` soma o prêmio.
- O fechamento grava `premios` e `porPremio`; o documento antigo, sem as chaves, é lido com prêmio zero.

**Tech Stack:** React 19, Firebase (Firestore), Vitest com jsdom.

Spec: `docs/superpowers/specs/2026-11-29-premio-da-equipe-design.md`. Mockup: `docs/superpowers/specs/mockups/2026-11-29-premio-da-equipe.html`.

---

## Decisões

- **"Todos os consultores"** é a regra sem lista de pessoas: entra quem fez alguma coisa na meta, como nas outras regras sem filtro de pessoa.
- **A divisão proporcional** usa inteiros grandes (`BigInt`) para o prêmio vezes o que a pessoa fez, então a conta em centavos é exata. O que sobra do arredondamento para baixo vai, um centavo por vez, de quem fez mais para quem fez menos, e no empate pela ordem do nome (`nomes`, que a conta recebe; sem nome, pelo id).
- **"40% do que a equipe vendeu"** é a parte da pessoa no que fez o grupo que entra na divisão, e aparece nos dois jeitos de dividir.
- **A coluna "Prêmio da equipe"** da tabela do mês aparece quando a academia tem regra de prêmio ou o mês fechado tem prêmio, para não mudar a tabela de quem não usa.
- **No painel da meta**, o bloco do prêmio só aparece na meta que tem regra de prêmio, com um cartão por nível que tem prêmio.
- **A simulação da gaveta** divide o prêmio pelo que cada um fez na meta do mês de agora, como se o nível fosse batido.
- **As regras do Firestore mudam** e são publicadas pelo par, com o OK do Johnny, logo antes do merge.

## Mapa de arquivos

| Arquivo | O quê |
|---|---|
| `src/lib/metas/medir.js` | `feitoPorPessoa` em cada medida. |
| `src/lib/comissoes/regras.js` | O tipo `'equipe'`, `RATEIO`, `rateio` na regra, a validação, o que se grava, os textos, o aviso e a migração com `rateio: null`. |
| `src/lib/comissoes/calcular.js` | `dividirPremio`, as linhas de prêmio, `premios` e `porPremio`, e `premiosDaMeta` para o painel. |
| `src/lib/comissoes/fechamento.js` | `premios` e `porPremio` no fechamento, na leitura e no extrato. |
| `firestore.rules` | O tipo `'equipe'`, `rateio` e as chaves novas do fechamento por pessoa. |
| `src/views/settings/comissoes/*` | A gaveta com o tipo novo e a simulação, a lista e a coluna do mês. |
| `src/views/inicio/*` | A prévia com o prêmio. |
| `src/views/settings/metas/*` | Os prêmios por nível e a divisão de agora no painel. |

## Tarefa 1: a regra pura e a conta

- [x] Teste (`comissoesRegras.test.js`): o tipo `'equipe'` lido e gravado, o valor obrigatório, o `rateio`, o nível, os textos e as etiquetas, o aviso sem meta ou sem nível, e a migração com `rateio: null`.
- [x] Teste (`comissoesCalcular.test.js`): paga só quando a academia bate; a meta sem divisão; o mês sem a meta ou sem o nível; a divisão proporcional, a igual e o centavo que sobra, com o empate; quem fez zero; quem está fora de "Para quem vale"; "só o mais alto" e "soma"; duas regras do mesmo nível; junto com a regra individual por meta.
- [x] Teste (`medir.test.js`): o que cada pessoa fez, também fora da divisão.
- [x] Implementar.

## Tarefa 2: as regras do Firestore

- [x] Teste (`comissoesRules.test.js` e `comissoesFechamentoRules.test.js`): as chaves gravadas da regra de prêmio, da migração e do fechamento por pessoa contra o `hasOnly` e o `hasAll`.
- [x] Mudar o `firestore.rules` e validar a sintaxe, sem publicar.

## Tarefa 3: as telas

- [x] Teste (jsdom): a gaveta com o tipo novo e a simulação; a lista com as etiquetas; a coluna do mês; o extrato e o fechamento com o prêmio e o fechamento antigo com zero; a prévia com o prêmio; o painel da meta com os prêmios por nível e a divisão.
- [x] Implementar.

## Tarefa 4: verificação, CLAUDE.md, commit e PR

- [x] `npm run lint && npm test && npm run verificar:sentry && npm run build`, também com `TZ=UTC`.
- [x] `CLAUDE.md`: as seções Comissões e Metas da academia.
- [x] Commit, push e PR para a `main`, com o trecho exato do `firestore.rules` no corpo.

## Tarefa 5: o "Como fica" da gaveta (pedido do Johnny, 29/11/2026)

Spec, seção "Exemplo na gaveta".

- [x] Teste (`comissoesExemplo.test.js`): o que falta para o exemplo; a frase da regra por venda (filtros, plano fora da venda, plano sem comissão, recebimento) e da regra por meta (fixo, nível, percentual com quem fez mais na divisão); o que a regra sozinha pagaria no mês, sem os descontos, e o prêmio só com o nível batido.
- [x] Teste (jsdom, `comissoesSection.behavior.test.js`): o bloco nos três tipos, sem região viva.
- [x] Implementar `src/lib/comissoes/exemplo.js`, o bloco `ComoFica` na `RegraGaveta` e a leitura das metas e dos títulos do mês com a gaveta aberta na `ComissoesSection`.

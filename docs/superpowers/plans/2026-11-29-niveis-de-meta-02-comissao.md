# Níveis de meta, PR 2: os níveis na comissão

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** a regra de comissão por meta batida escolhe a meta e o nível, a academia escolhe se quem bate mais de um nível da mesma meta recebe só o mais alto ou a soma, e a conta, a prévia, o fechamento e o extrato levam o nível.

**Architecture:**
- A regra ganha `metaNivelId` (`null` é o nível Meta), lido pelo `regraLida` e gravado pelo `regraParaGravar`. A configuração ganha `niveisMeta` (`'alto'`, o padrão, ou `'soma'`).
- A conta (`calcular.js`) usa a trilha que o `medirMetas` do PR 1 põe em cada pessoa: a pessoa bate o nível quando o que fez chega à parte dela nele. No modo `'alto'`, de cada meta só pagam as regras do nível mais alto que a pessoa bateu; duas regras do mesmo nível somam.
- A linha por meta guarda `metaNome`, `nivelId` e `nivelNome`, e o fechamento as congela junto com o `niveisMeta`. Linha sem nível é lida como nível Meta.
- O nível usado numa regra também não sai da lista nem muda de lugar (`lerNiveisEmUso` lê as regras).

**Tech Stack:** React 19, Firebase (Firestore), Vitest com jsdom.

Spec: `docs/superpowers/specs/2026-11-29-niveis-de-meta-design.md`, seções 1, 4, 5 e 6, e o item 2 da "Divisão em PRs". Mockup: `docs/superpowers/specs/mockups/2026-11-29-niveis-de-meta.html`, tela 4.

---

## Decisões

- **"Só o mais alto"** é entre as regras que a pessoa bateu numa meta: se ela bateu a Hipermeta e só há regra da Meta e da Supermeta, paga a da Supermeta.
- **O nome da meta vai na linha** (`metaNome`), calculado com os planos na hora da conta. Assim o extrato de um mês fechado mostra o nome daquele mês. A linha antiga, sem o nome, cai no nome do tipo de meta.
- **A ordem das linhas** continua a de antes: pela regra e depois pela pessoa.
- **O cartão "Quem bate mais de um nível da mesma meta"** aparece sempre, com o exemplo nos nomes dos níveis da academia.
- **As regras do Firestore mudam** (a regra de comissão e a configuração) e são publicadas pelo par, com o OK do Johnny, antes do merge. A regra do fechamento só exige `config` como mapa, então não muda.

## Mapa de arquivos

| Arquivo | O quê |
|---|---|
| `src/lib/metas/niveis.js` | `trilhaDe` (a trilha da medida, ou só a Meta) e `niveisEmUsoNasRegras`. |
| `src/lib/metas/niveisWrites.js` | `lerNiveisEmUso` lê também as regras de comissão. |
| `src/lib/comissoes/regras.js` | `NIVEIS_META`, `niveisMeta` na configuração, `metaNivelId` na regra, a validação, os textos, o aviso, o exemplo do cartão e `metaDaLinhaTexto`. |
| `src/lib/comissoes/calcular.js` | A regra por nível, "só o mais alto" ou "soma", e a linha com o nível. |
| `src/lib/comissoes/fechamento.js` | O `niveisMeta` no fechamento e o nível no extrato. |
| `src/lib/comissoes/comissoesWrites.js` | O `niveisMeta` gravável. |
| `firestore.rules` | `metaNivelId` e `niveisMeta`. |
| `src/views/settings/comissoes/*` | A gaveta com a meta e o nível, o cartão e as leituras dos níveis. |
| `src/views/inicio/*` | A prévia com "Faturamento · Supermeta". |

## Tarefa 1: a regra pura e a conta

- [ ] Teste (`comissoesRegras.test.js`): o `metaNivelId` lido e gravado (`null` na Meta e na regra por venda), o nível que não existe recusado, os textos, o aviso da meta sem o nível e o exemplo dos dois modos.
- [ ] Teste (`comissoesCalcular.test.js`): a regra por nível, "só o mais alto" e "soma", duas regras do mesmo nível somando, a regra antiga apontando para a Meta, a pessoa sem parte no nível e a linha com o nível.
- [ ] Teste (`metasNiveis.test.js`): `trilhaDe` e `niveisEmUsoNasRegras`.
- [ ] Implementar.

## Tarefa 2: as regras do Firestore

- [ ] Teste (`comissoesRules.test.js`): as chaves gravadas com `metaNivelId` e a configuração com `niveisMeta`, contra o `hasOnly` e o `hasAll`.
- [ ] Mudar o `firestore.rules` e validar a sintaxe, sem publicar.

## Tarefa 3: as telas

- [ ] Teste (jsdom): a gaveta escolhe a meta e o nível e grava o `metaNivelId`; o cartão grava o `niveisMeta` e troca o exemplo; a prévia e o extrato mostram "Faturamento · Supermeta"; o fechamento congela o nível e o `niveisMeta`.
- [ ] Implementar, com o `useNiveisDaAcademia` na seção e na aba do mês.

## Tarefa 4: verificação, CLAUDE.md, commit e PR

- [ ] `npm run lint && npm test && npm run verificar:sentry && npm run build`, também com `TZ=UTC`.
- [ ] `CLAUDE.md`: as seções Comissões e Metas da academia.
- [ ] Commit, push e PR para a `main`, com o trecho exato do `firestore.rules` no corpo.

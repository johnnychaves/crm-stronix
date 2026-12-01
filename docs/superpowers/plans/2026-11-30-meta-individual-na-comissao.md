# Meta individual na comissão

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** a regra "Por meta batida" ganha o "Para quem vale" e, no percentual, a base ("Sobre o quê": tudo o que a pessoa fez, só o que passou da meta ou o valor da meta), para o gestor pagar um percentual a mais a quem bate a meta pessoal, com valores diferentes por pessoa.

**Architecture:**
- A regra por meta batida grava `pessoas` (hoje vai vazio nesse tipo) e a chave nova `percentualBase` (`'feito'`, `'excedente'` ou `'alvo'`; `null` em todo o resto; ausente lê como `'feito'`).
- A conta (`linhasPorMeta`, em `calcular.js`) filtra a pessoa pela lista, também na escolha do nível mais alto, e calcula o percentual sobre a base, com a parte da pessoa no nível da regra (`trilhaDe(p)[i].alvo`). A linha guarda o `percentual` e a base, e o texto da regra na prévia e no extrato diz a base.
- O "Como fica" (`exemplo.js`) escreve a frase por base e simula só com as pessoas da lista, pela mesma conta.

**Tech Stack:** React 19, Firebase (Firestore), Vitest com jsdom.

Spec: `docs/superpowers/specs/2026-11-30-meta-individual-na-comissao-design.md`. Sem mockup.

---

## Decisões

- **Nível mais alto com pessoas:** a escolha do nível mais alto ("só o mais alto") considera só as regras que valem para a pessoa. Uma regra da Supermeta só para a Ana não impede o Bruno de receber a regra da Meta.
- **"Só o que passou da meta"** usa a parte da pessoa no nível da regra, e quem só bateu a parte exata recebe zero (a linha não aparece, como toda linha de valor zero).
- **O texto da regra na linha:** "Meta individual · 1% do que passou da meta". A linha de valor fixo, e a linha congelada antes desta mudança sem o percentual, mostram só o nome da regra.
- **A frase do "Como fica"** não põe artigo antes do nome, como no resto do app, porque o sistema não sabe o gênero de ninguém. O exemplo é de quem fez mais entre as pessoas da lista com parte naquele nível.
- **As regras do Firestore mudam** e são publicadas pelo par, com o OK do Johnny, logo antes do merge.

## Mapa de arquivos

| Arquivo | O quê |
|---|---|
| `src/lib/comissoes/regras.js` | `PERCENTUAL_BASE` e `BASES_PERCENTUAL`, a leitura, o rascunho, a validação, o que se grava (`pessoas` e `percentualBase`), o texto do valor, as etiquetas, a migração com `percentualBase: null` e o texto da regra na linha. |
| `src/lib/comissoes/calcular.js` | "Para quem vale" e a base na regra por meta batida. |
| `src/lib/comissoes/exemplo.js` | A frase do "Como fica" por base. |
| `src/lib/comissoes/fechamento.js` | O extrato com o texto da regra por base. |
| `firestore.rules` | `percentualBase` no `hasOnly` e no `hasAll`, com o valor conferido. |
| `src/views/settings/comissoes/RegraGaveta.jsx` | "Sobre o quê" e "Para quem vale" na regra por meta batida. |
| `src/views/inicio/InicioPartes.jsx` | A prévia com o texto da regra por base. |

## Tarefa 1: a regra pura e a conta

- [x] Teste (`comissoesRegras.test.js`): a validação (a base e as pessoas), o que se grava nos três tipos, o texto do valor, as etiquetas, a migração e o texto da regra na linha.
- [x] Teste (`comissoesCalcular.test.js`): as três bases na Meta e na Supermeta; quem não bateu não recebe; "só o mais alto" e "soma" com bases; a regra antiga sem `percentualBase`; "Para quem vale"; duas regras de pessoas diferentes com valores diferentes.
- [x] Teste (`comissoesExemplo.test.js`): a frase por base e a simulação só com a lista.
- [x] Implementar.

## Tarefa 2: as regras do Firestore

- [x] Teste (`comissoesRules.test.js`): as chaves gravadas nos três tipos e na migração contra o `hasOnly` e o `hasAll`, e o trecho do valor.
- [x] Mudar o `firestore.rules` e validar a sintaxe, sem publicar.

## Tarefa 3: as telas

- [x] Teste (jsdom): a gaveta com "Sobre o quê" e "Para quem vale" na regra por meta batida, o "Como fica" com cada base, a lista, a prévia e o extrato.
- [x] Implementar.

## Tarefa 4: verificação, CLAUDE.md, commit e PR

- [x] `npm run lint && npm test && npm run verificar:sentry && npm run build`, também com `TZ=UTC`.
- [x] `CLAUDE.md`: a seção Comissões.
- [x] Commit, push e PR para a `main`, com o trecho exato do `firestore.rules` no corpo.

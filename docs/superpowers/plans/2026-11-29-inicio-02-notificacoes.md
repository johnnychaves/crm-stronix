# Início, PR 2: as notificações novas

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** três tipos novos de notificação no Início e no sino, com o "já li" do sino: parcela vencida, meta batida e aniversário hoje.

**Architecture:**
- As notificações são calculadas por funções puras (`src/lib/inicio/avisosNovos.js`), a partir de leituras feitas uma vez no App (`src/hooks/useAvisosNovos.js`).
- O App passa o resultado ao sino e ao Início.
- O `buildNotificationFeed` recebe os tipos novos e marca o "já li" pelo id, como as novidades.
- O "Marcar tudo como lido" guarda esses ids na mesma lista.

**Tech Stack:** React 19, Firebase (Firestore), Vitest.

Spec: `docs/superpowers/specs/2026-11-29-inicio-design.md`, seções 4 e 5. Visão geral: `2026-11-29-inicio-00-visao-geral.md`.

---

## Decisões (29/11/2026)

- **Carteira e turma:** as regras do PR 1.
  - O consultor é o `consultantId` do contrato: o do título, na parcela, e o do contrato vigente mais recente, no aniversário.
  - O professor recebe só o aniversário, pela turma (`carteiraAt` sobre os leads com o `professorId` dele).
- **Meta batida do consultor:** ele recebe as metas da academia batidas e a parte dele batida. A parte tem um id próprio, `meta:<mes>:<metaId>:parte`.
- **Aniversário (escolha do Johnny, opção b):** um campo novo no lead, `birthMonthDay` ('MM-DD', pelo dia do calendário, sem passar por fuso).
  - Ele é gravado em todo lugar que salva o nascimento: o Novo lead (`buildNewLeadDoc`, que o Stronizap também usa), o Cadastro da ficha (`buildClientRegistrationPatch` e as chaves da Identidade) e a importação de clientes.
  - A consulta é `where('birthMonthDay','==', hoje)`, uma vez por dia.
  - Os leads antigos ganham o campo pelo `scripts/backfill-birth-month-day.js`, que só lista sem `--apply` e é rodado pela sessão do plano de carreira com o ok do Johnny.
  - Até o script rodar, só avisam os leads salvos depois do deploy.
- **Títulos vencidos:** consulta ao vivo de `status == 'aberto'` e `vencimento < hoje`, presa ao portão de ociosidade.
  - Pede o índice composto (status, vencimento), que fica no `firestore.indexes.json` e não é publicado aqui.
  - A parcela paga ou cancelada sai da consulta e some do aviso.

## Mapa de arquivos

| Arquivo | O quê |
|---|---|
| `src/lib/aniversario.js` (novo) | `birthIsoOf`, `birthMonthDayOf` e `planBirthMonthDay` (o plano do script). |
| `src/lib/inicio/avisosNovos.js` (novo) | `parcelasVencidas`, `metasBatidas`, `aniversarios` e os ids. |
| `src/hooks/useAvisosNovos.js` (novo) | As leituras (títulos vencidos, metas do mês, títulos pagos e aniversariantes do dia) e os `href`. |
| `src/lib/notifications.js` | O `buildNotificationFeed` com `parcelas`, `metasBatidas` e `aniversarios`, o "já li" pelo id e os `idsNovos`. |
| `src/hooks/useNotificationsSeen.js` | O `markAllSeen(extraIds)`. |
| `src/components/layout/NotificationBell.jsx` | Os grupos novos e o `href` no `NotificationRow`. |
| `src/views/inicio/InicioView.jsx` e `InicioPartes.jsx` | Os tipos novos na lista do Início. |
| `src/App.jsx` | O `useAvisosNovos` uma vez, passado ao sino e ao Início. |
| `src/lib/newLead.js`, `clientRegistration.js`, `cadastroSections.js` e `clientImport.js` | O `birthMonthDay` junto do `birthDate`. |
| `scripts/backfill-birth-month-day.js` (novo) | O acerto dos leads antigos. |
| `firestore.indexes.json` | O índice de `stronix_titulos` (status, vencimento). |

## Tarefa 1: as contas puras

- [ ] Teste (`avisosNovos.test.js`):
  - quem recebe cada notificação (gestor, consultor e professor);
  - o id estável;
  - a parcela que some depois de paga ou cancelada;
  - a parcela que vence hoje e não avisa;
  - a meta e a parte batidas;
  - o aniversário só no dia, do cliente ativo, da carteira e da turma;
  - o `birthMonthDay` pelo dia do calendário, também com o processo em UTC;
  - o plano do acerto.
- [ ] Implementar `aniversario.js` e `avisosNovos.js`. O teste passa.

## Tarefa 2: o feed e o "já li"

- [ ] O `buildNotificationFeed` recebe os tipos novos, marca o `unread` pelo id e devolve os `idsNovos`. O teste do feed vazio ganha as chaves novas.
- [ ] O `markAllSeen(extraIds)` guarda os ids novos junto com as novidades.

## Tarefa 3: as leituras, o sino e o Início

- [ ] O `useAvisosNovos` faz as leituras e monta os `href`: a ficha na aba Financeiro, as Metas com `?meta=<id>` para o gestor, a Meta diária para o consultor e a ficha no aniversário.
- [ ] O sino ganha os grupos "Parcelas vencidas", "Metas batidas" e "Aniversários hoje", e o Início mostra os tipos novos na lista.
- [ ] O índice no `firestore.indexes.json`.

## Tarefa 4: o campo nos cadastros e o script

- [ ] O `birthMonthDay` no Novo lead, no Cadastro da ficha e na importação. Os testes do Novo lead e da Identidade ganham o campo.
- [ ] O `scripts/backfill-birth-month-day.js`, no molde do `backfill-contract-seamless.js`: dry-run por padrão e precondição `lastUpdateTime`. Conferir com `node --check`, sem rodar.

## Tarefa 5: verificação, CLAUDE.md, commit e PR

- [ ] `npm run lint && npm test && npm run verificar:sentry && npm run build`.
- [ ] `CLAUDE.md`.
- [ ] Commit, push e PR para a `main`. No corpo, em destaque:
  - o índice a publicar;
  - o script a rodar;
  - que até o script rodar só avisam os leads salvos depois do deploy.

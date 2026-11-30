# Responsável pela venda

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** a venda avisa para quem vai a meta, o gestor pode trocar o responsável com motivo, e o antigo responsável recebe a notificação. Só com o Stronix 2.0.

**Architecture:**
- A regra mora num módulo puro, `src/lib/vendaResponsavel.js` (dono do lead, aviso, troca, motivo e o texto da linha do tempo).
- O `buildMatriculaWrites` recebe o responsável e a troca e grava no contrato. O `commitMatricula` repassa os dois.
- O `ContractModal` mostra o aviso e, para o gestor, o campo.
- A notificação é mais um tipo do `avisosNovos.js`, no sino e no Início.

**Tech Stack:** React 19, Firebase, Vitest com jsdom.

Spec: `docs/superpowers/specs/2026-11-29-responsavel-pela-venda-design.md`.

---

## Mapa de arquivos

| Arquivo | O quê |
|---|---|
| `src/lib/vendaResponsavel.js` (novo) | `donoDoLead`, `vendedoresParaResponsavel`, `responsavelDaVenda`, `avisoDaVenda`, `avisoDaTroca` e `textoDaTroca`. |
| `src/lib/contracts.js` | O `buildMatriculaWrites` com `responsavel` e `troca`: os campos do consultor, o `responsavelTrocado` e o texto da troca na linha do tempo. Sem motivo, a troca é recusada. |
| `src/lib/contractsWrites.js` | O `commitMatricula` repassa `responsavel` e `troca`. |
| `src/lib/contractModalView.js` | O `confirmBlockOf` com o problema do responsável. |
| `src/modals/ContractModal.jsx` | O campo do gestor, o motivo e o aviso acima do Confirmar. Recebe `usersList`. |
| `src/views/LeadProfileView.jsx`, `KanbanView.jsx` e `DailyGoalView.jsx` | Passam o `usersList` ao modal. |
| `src/lib/inicio/avisosNovos.js`, `src/lib/notifications.js`, `src/hooks/useAvisosNovos.js`, `NotificationBell.jsx` e `InicioView.jsx` | O aviso `venda-trocada:<contratoId>`. |

## Tarefa 1: a regra e a gravação

- [ ] Teste (`vendaResponsavel.test.js`):
  - o aviso só quando quem vende não é o dono;
  - sem troca, o responsável é o dono;
  - com troca, o responsável é o escolhido e a troca leva o motivo;
  - sem motivo, há problema e o `buildMatriculaWrites` recusa;
  - o lead não muda de dono (o `leadPatch` não tem `consultantId`);
  - o texto da linha do tempo, e o leitor do evento de contrato continua lendo o plano.
- [ ] Implementar `vendaResponsavel.js`, o `buildMatriculaWrites` e o `commitMatricula`.

## Tarefa 2: o modal

- [ ] Teste (`vendaResponsavel.behavior.test.js`, jsdom):
  - o consultor que não é o dono vê o aviso e não vê o campo;
  - o gestor vê o campo com o dono marcado;
  - trocar mostra o aviso âmbar e trava o Confirmar até haver motivo;
  - sem o módulo, nada aparece.
- [ ] Implementar no `ContractModal` e passar o `usersList` nas três telas.

## Tarefa 3: a notificação

- [ ] Teste (`avisosNovos.test.js`): o antigo responsável recebe, os outros não, o id estável e a janela de 30 dias.
- [ ] Implementar `vendasTrocadas`, levar ao feed, ao sino e ao Início, e no clique abrir a aba Contratos da ficha.

## Tarefa 4: verificação, CLAUDE.md, commit e PR

- [ ] `npm run lint && npm test && npm run verificar:sentry && npm run build`, também com `TZ=UTC`.
- [ ] `CLAUDE.md`.
- [ ] Commit, push e PR para a `main`, dizendo que nenhuma regra muda.

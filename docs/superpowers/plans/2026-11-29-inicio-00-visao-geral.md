# Início: visão geral

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** a tela Início, a primeira de quem entra com o Stronix 2.0. Ela tem os três números do dia de cada papel, as metas e as notificações.

**Architecture:**
- A tela `inicio` entra na tabela `SCREENS`, com a trava `modulo`, e vira a tela inicial (`homeScreenFor`) de todos os papéis com o módulo.
- Os números saem de um arquivo puro, `src/lib/inicio/numeros.js`, que só junta as contas que já existem (`gerencial/`, `operacional/`, `metas/medir.js` e `professor/carteira.js`).
- As notificações são as do sino (`buildNotificationFeed`), com o mesmo "já li" (`useNotificationsSeen`, que mora no App).

**Tech Stack:** React 19, Vite, Tailwind v4, Firebase (Firestore), React Router 7 sem `<Routes>`, Vitest com jsdom.

Spec: `docs/superpowers/specs/2026-11-29-inicio-design.md`. Mockup aprovado: `docs/superpowers/specs/mockups/2026-11-29-inicio.html`, proposta A · Painel, card principal "Faixa escura".

---

## Os PRs

1. **A tela** (`2026-11-29-inicio-01-tela.md`):
   - o menu e a tela inicial por módulo;
   - o card escuro com os três números de cada papel;
   - as metas em anéis, ou o bloco "Sua turma hoje" do professor;
   - as notificações que o sino já tem, com o mesmo "já li".
2. **As notificações novas:**
   - parcela vencida, meta batida e aniversário, no Início e no sino;
   - a leitura dos títulos vencidos em aberto (com o índice, se a consulta pedir).

## Decisões tomadas antes do PR 1 (29/11/2026, pela sessão do plano de carreira, com o Johnny)

- **A tendência de 6 meses** fica só nos números que têm conta por mês. Os três "de hoje" ficam sem a linha e só com o detalhe: Tarefas de hoje do consultor, e Faltosos para chamar e Aulas experimentais de hoje do professor. Não há histórico por mês dessas contas. É um desvio da spec, anotado no `CLAUDE.md` e no corpo do PR.
- **Os clientes ativos do consultor** seguem a regra do `medir.js`: contam as pessoas com contrato vigente cujo contrato vigente mais recente é dele (`consultantId`). Não há leitura nova. Regra do Johnny: a venda conta para o consultor responsável pelo contrato, que por padrão é o dono do lead.
- **A turma do professor** pede uma leitura nova: os clientes com `professorId` igual ao dele. É um `where` de um campo, sem índice, presa ao portão de ociosidade. Quem já saiu da turma não entra nos meses antigos da série.
- **O ajuste da venda** fica num PR separado, depois do PR 1, e não entra no Início:
  - avisar que a meta vai para o dono do lead quando outro consultor vende;
  - avisar a troca do responsável da venda.

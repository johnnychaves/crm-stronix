---
status: revisão
---

# Lembrete de mensagem e de ligação pelo Agendar do Stronizap

Data: 2026-12-02. Pedido do Johnny. Continua o agendamento pelo Stronizap (spec `2026-09-29-agendamento-pelo-stronizap-design.md`), que hoje só marca visita e aula experimental.

## O que muda para quem atende

O balão "Agendar" da conversa no Stronizap ganha dois tipos novos, ao lado de Visita e Aula experimental:

- **Lembrete de mensagem**: "Entra na Meta Diária. Não envia nada."
- **Lembrete de ligação**: "Entra na Meta Diária para ligar."

São os mesmos tipos Mensagem e Ligação do Agendar da ficha do Stronilead. Eles criam a tarefa de contato na Meta Diária, no dia e na hora escolhidos. Não mandam nada ao lead.

O nome "Lembrete" serve para não confundir com o "Agendar mensagem" da caixa de digitar, que envia a mensagem sozinho no horário. Decisão do Johnny em 02/12/2026.

Os passos, depois de "Para quem?" (quando o número tem mais de um cadastro) e do tipo:

1. **Responsável.** Quem faz o contato: o dono do lead ou outra pessoa da equipe. É o passo "Responsável" da ficha, com a mesma regra (decisão do Johnny em 02/12/2026). A lista traz quem vende e está ativo (`isSeller`, sem professor), sem repetir o dono do lead, que aparece como "Responsável pelo lead". Sem ninguém além do dono, o passo não aparece e a tarefa fica com o dono, como na ficha.
2. **Dia e hora.** O mesmo passo "Dia" da visita e da aula, com os cinco dias da meta, "Outro dia" e o horário.
3. **Anotação**, opcional, como hoje.

Depois de agendar:

- **Nada entra na caixa de digitar.** Visita e aula deixam a confirmação para o lead escrita na caixa. Mensagem e ligação não, porque o lembrete é da equipe e não foi combinado com o lead (decisão do Johnny em 02/12/2026).
- **Não nasce lembrete automático para o lead.** O lembrete de agendamento do Stronizap continua só para visita e aula.
- O balão fecha com o aviso "Lembrete de ligação para quinta, 04/12, às 10:00" e, quando a tarefa foi passada a outra pessoa, "· tarefa de Ana".
- O cartão da conversa não muda. A linha de Agendamento continua mostrando a visita ou a aula que o lead tenha.

## O que o Stronilead grava

A gravação é a do Agendar da ficha para mensagem e ligação (`handleWizardConfirm` em `LeadProfileView.jsx`, com o `buildSchedulePatch`). A regra continua sendo esta: **mensagem e ligação mexem só no próximo contato.**

- **No lead:** `nextFollowUp`, `nextFollowUpType` ("Mensagem" ou "Ligação"), `nextFollowUpNote`, `nextFollowUpOwnerId` e `nextFollowUpOwnerName`. O dono escolhido grava o id e o nome; o dono do lead grava `null` explícito, para não herdar o delegado anterior. Ficam como estão o compromisso (`appointment*`, `trialClassesPlanned`), o `currentAulaId` e o freepass.
- **Também no lead:** `lastInteractionAt` e `interactionsCount`, como no agendamento de hoje.
- **Na linha do tempo:** uma nota no formato da ficha, "🔔 Ligação agendada p/ 04/12/2026, 10:00 · tarefa de Ana. Obs: …", com o `volumeKind` `'mensagem'` ou `'ligacao'`. Quem agendou fica em `consultantName`, `actorId` e `actorAuthUid`, com a marca do Stronizap (`via` e `zapChannelName`). Como na ficha, o `volumeKind` conta na Meta Diária de quem agendou.
- **Em Aulas e Visitas:** nenhum registro novo, nenhum fechado, nenhum freepass recontado.

Um efeito igual ao da ficha: o próximo contato é um só por lead. Um lembrete de ligação marcado num lead que tem visita amanhã troca o próximo contato pela ligação, e a visita continua marcada no compromisso. A spec não muda isso.

## A ponte (`api/zap.js` e `api/_zapSchedule.js`)

**`schedule-options`:**

- Cada item de `targets` ganha `ownerId`, o dono do lead (`consultantId`), para o balão tirar o dono da lista do Responsável.
- A resposta ganha `team`: `{ id, name }` de quem vende e está ativo, em ordem de nome. É a mesma lista do `activeUsers` da ficha.
- `accepts` passa a ter `'contato'`. O Stronizap só mostra os tipos novos quando a ponte diz que aceita, então a ordem do deploy deixa de importar. Mesmo assim, o Stronilead sobe primeiro, como de costume.

**`schedule`:**

- `SCHEDULE_TYPES` passa a aceitar `'mensagem'` e `'ligacao'`.
- No `readScheduleBody`, mensagem e ligação recusam unidade, modalidade, professor, treina sozinho e quantidade, como a visita recusa os campos da aula. O corpo ganha `contactOwnerId`, só nesses dois tipos.
- O `contactOwnerId` é conferido contra a equipe lida na rota: precisa estar ativo e vender. Fora disso, a recusa é `catalogo_mudou` no campo `contactOwnerId`, com o texto "Essa pessoa não está mais na equipe. Escolha outra.". Vazio ou igual ao dono do lead grava `null`.
- O `checkScheduleCatalog`, o freepass (`freepassPlan`) e o `scheduleRecordChanges` não rodam para esses dois tipos.
- `checkFuture` continua valendo: horário que já passou é recusado.
- **Pedido repetido.** É o mesmo `nextFollowUpType`, no mesmo instante, com o mesmo dono e sem anotação nova. Responde `alreadyScheduled: true` e não grava. É a versão de contato do `hasSameAppointment`, com a mesma regra da anotação em branco.
- **A resposta** traz `contact: { type, at, ownerName }` no lugar de `appointment`, além de `card` e `alreadyScheduled`. Não traz `confirmationText`.
- O limite de 60 pedidos por minuto e a recusa de quem não é da equipe ou é professor sem o módulo continuam iguais.

O agente de IA continua só com aula experimental. O `aiAgentToolArgs` do Stronizap já restringe o tipo, e a ponte não muda para a IA.

## O Stronizap

**Os doze arquivos do contrato.** Mexeu num, confira os outros:

- **Tipos:** `CrmScheduleType` passa a ser `CrmAppointmentType | 'mensagem' | 'ligacao'`. O `CrmAppointmentType` fica como está, porque o cartão, a confirmação, o lembrete e a IA só conhecem visita e aula. Também mudam o `CrmScheduleInput` (com `contactOwnerId`), o `CrmScheduleOptions` (com `team` e `ownerId` no target) e o `CrmScheduleResult`, que passa a ter duas formas: compromisso e contato.
- **`crm.service.ts`:** repassa os campos novos e lê a resposta de contato.
- **Smoke (`smoke-crm-card.ts`):** confere `team` e `accepts` contendo `'contato'`. Continua sem gravar.

**Balão (`crmScheduleWizard.ts` e `CrmScheduleWizard.tsx`):**

- Um passo novo, `'responsavel'`. O `passosDoTipo` de mensagem e ligação é `['responsavel', 'dia']`, ou só `['dia']` sem ninguém para escolher.
- Os dois cartões novos no passo do tipo, só com `accepts` contendo `'contato'`.
- O `stepValue` dos tipos diz "Lembrete de mensagem" e "Lembrete de ligação".
- Depois de agendar, o caminho de contato não escreve na caixa, não cria lembrete e mostra o aviso.

## Testes

**Stronilead:**

- `readScheduleBody` com os dois tipos e com os campos que eles recusam.
- O dono do contato fora da equipe e o dono igual ao dono do lead.
- O que `buildScheduleWrites` grava para contato: o lead só com `nextFollowUp*`, nenhum registro em Aulas e Visitas e o texto da nota.
- Pedido repetido de contato.
- Um lead com visita marcada que ganha um lembrete de ligação continua com a visita.

**Stronizap:**

- Os passos do balão por tipo, com e sem equipe para escolher.
- Os tipos novos escondidos sem `accepts`.
- O resultado de contato sem confirmação na caixa e sem lembrete.

Depois do deploy, falta o teste do Johnny na STRONIX:

- uma ligação para ele mesmo;
- uma mensagem passada a outra consultora;
- conferir as duas na Meta Diária;
- conferir que a visita marcada do lead continua no lugar.

## Fora desta spec

- Contato agendado pela IA.
- Aviso no sino para quem recebe a tarefa. A ficha também não avisa.
- Mostrar o próximo contato no cartão da conversa.

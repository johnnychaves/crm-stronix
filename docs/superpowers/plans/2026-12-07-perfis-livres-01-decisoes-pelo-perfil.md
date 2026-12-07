# Perfis livres, PR 1: as decisões pelo perfil, não pelo papel

Proposta aprovada pelo Johnny em 07/12/2026: https://claude.ai/artifact/4sgEnnXibbgSabPzq3Pi64 (tirar o "O que a pessoa faz" dos perfis de acesso e deixar o gestor livre; "Vende" vira o interruptor Atende leads e "Dá aula" vira dado da pessoa).

São três PRs. Este é o primeiro e **não muda o que ninguém pode fazer com os dados de hoje**: troca de onde vem cada decisão. Os seguintes são a tela (PR 2) e as vagas com a ponte do Coach (PR 3).

## O problema

O `tipo` do perfil (`vende` ou `aula`) vira o `role` do cadastro (`consultant` ou `professor`), e o papel decide tudo: `isSeller` (dono de lead, Meta, rankings), `isProfessor` (telas, Meta dos faltosos, Minha carreira) e as cerca de 30 travas `isProfessor(appId)` do `firestore.rules`. Enquanto for assim, um perfil Coordenação ou Recepção não tem onde entrar.

## As três perguntas que substituem o papel

Moram em `src/lib/acesso.js` e têm espelho nas regras.

1. **Atende leads** (`atendeLeads`, que passa a ser o `isSeller`). O gestor sempre. Com a cópia do perfil, o campo `acesso.atende`. Sem o campo (toda cópia gravada até hoje) ou sem cópia, o papel: quem não é professor. O perfil ganha `atende` ao ser gravado, tirado do `tipo` até o PR 2 trocar a tela.
2. **Dá aula** (`daAula`): a pessoa ligada a um professor do cadastro (`professorId`), ou o papel professor (o professor ainda sem ligação).
3. **Só dá aula** (`soDaAula`): dá aula e não atende leads. É a experiência do professor de hoje: Meta dos faltosos, "Minha carreira" de professor, Início do professor, sem as novidades nem o tour do CRM. Toma o lugar do `isProfessor` nas telas.

O `isProfessor` (papel) fica só onde o papel ainda é a verdade: vagas e cobrança (PR 3) e o campo Papel do Editar acesso (PR 2).

## Telas

`canOpenScreen(user, tela, def)`: quem atende leads abre tudo (as travas de cada tela continuam no `canAccess`); quem não atende abre as telas do professor de hoje e as que têm permissão própria (`perm` ou `cfg`), que o `canAccess` confere em seguida. Com a cópia de fábrica do professor (Clientes e Agenda), dá o mesmo de hoje.

## Regras do Firestore

Funções novas, todas lendo o cadastro que o `isAdmin` já leu:

- `semCopia(appId)` e `professorDeFabrica(appId)`: papel professor sem cópia do perfil.
- `atende(appId)`: o gestor, o cadastro que a regra não enxerga (conta antiga, como hoje), e senão `acesso.atende`, com o papel na falta dele.
- `escreveNoLead(appId)`: atende ou tem na cópia uma permissão que grava no lead além do Agendar (mudar fase, perda, responsável, cadastro, indicação, contrato, freepass, manutenção).
- `mexeNoFinanceiro(appId)`: escreve no lead ou tem uma permissão do Financeiro.

Cada `isProfessor(appId)`:

| Onde | Antes | Depois |
|---|---|---|
| Leads: criar, contratos, freepass (criar), fixos da agenda, ler o Registro geral | `podePadrao(...) && !isProfessor` | `podePadrao(...) && !professorDeFabrica` |
| Leads: excluir | `pode(lead.excluir) && !isProfessor` | `pode(lead.excluir)` (o `pode` já exige cópia) |
| Leads: alterar | `!isProfessor \|\| professorLeadUpdateOk` | `escreveNoLead \|\| professorLeadUpdateOk` |
| Interações: criar | `!isProfessor \|\| professorInteractionOk` | `escreveNoLead \|\| professorInteractionOk` |
| Interações: editar e apagar | `!isProfessor` | `escreveNoLead` |
| Freepass: alterar | `!isProfessor \|\| só aulas e endsAt` | `escreveNoLead \|\| só aulas e endsAt` |
| Registro geral: criar; parcelas; comprovantes | `!isProfessor` | `mexeNoFinanceiro` |
| Metas, regras e configuração de comissões: ler | `!isProfessor` | `atende \|\| pode(cfg.metas, tela.gerencial)` |
| Comissão fechada da pessoa, dia batido da Meta, check da rotina | `!isProfessor` | `atende` |
| Fechar a tarefa do faltoso, totais do NPS | papel professor e o `professorId` | o `professorId` do cadastro (qualquer perfil ligado ao professor) |

Para os dados de hoje, `atende` é exatamente `!isProfessor`, e a cópia do professor não tem nenhuma permissão das listas, então nada muda. As regras precisam ser publicadas antes do merge, com o OK do Johnny.

## Fora deste PR

- Tela de perfis sem o "O que a pessoa faz", o interruptor Atende leads e os sugeridos Coordenação e Recepção (PR 2).
- Dá aula na Equipe & acessos para qualquer perfil, vagas contando Atende leads e o papel do Coach pela ponte (PR 3).
- As áreas novas Turma e faltosos e STRONIX Coach no catálogo (PR 2).

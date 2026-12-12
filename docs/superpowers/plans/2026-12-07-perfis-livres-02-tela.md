# Perfis livres, PR 2: a tela do perfil, Atende leads e o papel no STRONIX Coach

Proposta aprovada pelo Johnny em 07/12/2026: https://claude.ai/artifact/4sgEnnXibbgSabPzq3Pi64 (seção "polido": resumo no topo, mapa das áreas em grupos, detalhe da área, "Comparar com", "Começar de" e o rodapé com o que mudou). O PR 1 (#436) trocou as decisões do app e das regras para o perfil; este troca o perfil e a tela.

## O perfil

- Sai o "O que a pessoa faz" (`tipo`: `vende` ou `aula`). O perfil guarda `atende` (Atende leads) e `coach` (`off`, `professor` ou `coordenacao`).
- O `tipo` continua sendo gravado, tirado do `atende`, só para a aba aberta antes da atualização ler certo. O documento antigo, só com `tipo`, é lido pelo `perfilDe`: `vende` atende e fica sem Coach; `aula` não atende e é Professor no Coach. O pedido de salvar que chega só com `tipo` passa pelo `entradaDoPerfil`, que mantém o papel no Coach que o perfil já tinha.
- A cópia em `stronix_users.acesso` ganha o `coach`.
- O Atende leads não muda nos perfis de fábrica nem num perfil com gente (as mesmas recusas do antigo tipo).

## O papel da pessoa

O `role` deixa de vir do perfil e passa a ser da pessoa (`papelNoPerfil`):

- No perfil que atende leads, consultor.
- No perfil que não atende, professor quem dá aula (ligado a um professor do cadastro) e consultor quem não dá. A Cadastrar pessoa pergunta "Essa pessoa dá aula?" (menos no perfil Professor, que dá); o Editar acesso tem a caixa "Dá aula"; o `perfil-atribuir` recebe `daAula`.
- Professor só entra num perfil que não atende leads (`perfilCombina`). Quem atende e dá aula fica para o PR 3.
- Quem passa a um perfil que não atende sem virar professor precisa da carteira vazia e devolve as tarefas delegadas e o modelo de rotina, como na troca para Professor.

## STRONIX Coach

`papelNoCoach` lê o `acesso.coach`: Coordenação, Professor ou sem acesso. O Gestor continua Dono, e a cópia sem o campo vale pelo papel. O `professorId` vai também para a coordenação que dá aula. O coach-app já aceita `coordenacao`.

## A tela

`PerfilEditor` e `MapaDoPerfil.jsx`, com as contas em `src/lib/perfisTela.js`:

- Resumo: áreas ligadas, Atende leads, alcance, papel no Coach e os itens que a pessoa vai ver no menu (o olho marca a tela que só vê).
- Mapa das áreas em três grupos (Vendas e dinheiro, Alunos e aulas, Equipe e academia), cada área com selo de ícone e texto e o ponto das que mudaram. O STRONIX Coach é uma área do mapa.
- Detalhe da área: nível, o Atende leads (em Pipeline e leads), o alcance, as ações uma a uma com "Ligar todas" e "Desligar todas", ou o papel no Coach.
- "Comparar com" outro perfil da academia: o mapa e as ações dizem o que difere.
- Perfil novo: "Começar de" Consultor, Professor, Coordenação ou Recepção, ou em branco. Coordenação e Recepção são sugestões, sem documento até o gestor salvar. A Recepção não cadastra lead, porque o lead nasce com quem cadastra como dono.
- Rodapé: as áreas que mudaram e para quantas pessoas vale.
- A troca de perfil na lista de pessoas só oferece perfis com o mesmo Atende leads, e a pessoa que dá aula tem o selo "Dá aula".

## Fora deste PR

- A área Turma e faltosos (alcance da turma, contato de falta, troca de professor, NPS).
- Vagas pelo Atende leads e quem atende e dá aula ao mesmo tempo (PR 3). Até lá a vaga conta pelo papel: a pessoa num perfil que não atende e não dá aula ainda ocupa vaga de consultor.

## Regras do Firestore

Nenhuma mudança: o PR 1 já lê o `acesso.atende` e as permissões da cópia.

## PR 3: vagas pelo Atende leads (no mesmo PR, a pedido do Johnny)

Johnny seguiu a recomendação de juntar o PR 3 ao PR 2, para o modelo novo nunca ir ao ar com o consultor de um perfil que não atende pagando vaga.

- `api/_plans.js`: `consultoresSemVaga(col)` (role consultor e `acesso.atende` false, só igualdades, sem índice composto); `getSeatUsage` devolve `semVaga` e tira esse número dos `consultants`. `papelDaVaga(role, acesso)` devolve `NAO_OCUPA` para o consultor cuja cópia não atende, e o `canAddSeat` deixa passar.
- `api/super-overview.js`: a mesma conta no `consultantCount` (MRR do console).
- `api/admin-users.js`: `create` e a troca de papel (`aplicarPapel`) pedem vaga pelo `papelDaVaga`; o `perfil-atribuir` sem troca de papel pede vaga a quem passa a atender (409 do extra, sincroniza quando é extra) e sincroniza quando alguém deixa de atender com extras em uso; o professor que era consultor sem vaga não libera vaga paga; excluir quem não atende não sincroniza.
- `api/invite-create.js` e `api/invite-accept.js`: vaga pelo `papelDaVaga` com a cópia do perfil escolhido.
- Tela: a faixa de vagas conta só quem atende e ganha a linha de quem não atende; o Cadastrar pessoa e o Dar acesso não avisam extra num perfil que não atende.
- Testes: `plansSeats`, `superOverviewProfessores`, `perfisDeAcesso` (vagas no perfil-atribuir e no create) e `cadastrarPessoa.behavior`.

---
status: revisão
data: 2026-11-29
---

# Início

Pedido do Johnny em 29/11/2026: um menu **Início**, que vira a primeira tela de quem entra. Ele mostra os números do dia, as metas e as notificações de cada pessoa.

Mockup aprovado: `docs/superpowers/specs/mockups/2026-11-29-inicio.html`, proposta **A · Painel**, com o card principal **Faixa escura**. As versões "Como a Meta diária", "Claro com área" e "Colorido", e a proposta B, ficam no arquivo só como histórico.

## Para quem vale

Tudo fica atrás do Stronix 2.0 (módulo `faltosos`). Sem o módulo, o menu, a tela inicial e o sino ficam como hoje.

## Fora do escopo

- **Uma tela própria de Notificações**, com filtro e histórico completo.
- **Notificações enviadas** por e-mail ou pelo celular.
- **A conta da comissão**, que é o projeto seguinte.

## 1. Onde fica

- **A tela:** `inicio`, com o endereço `/<academia>/inicio`. Ela é o **primeiro item do menu** (Workspace) e a **primeira tela de todos** com o módulo: o `homeScreenFor` devolve `inicio` para o gestor, o consultor e o professor. O login, o Sair, o `/` e o `/<academia>` levam a ela. O professor ganha `inicio` em `PROFESSOR_SCREENS`.
- **Sem o módulo:** a tela não existe (a trava `modulo` de `SCREENS`, como nas telas de Carreira), e a tela inicial continua a de hoje: o Operacional para quem vende e a Meta diária para o professor.
- **Palavra reservada:** `inicio` entra em `RESERVED_TENANT_SLUGS`.

## 2. O card principal (faixa escura)

É o primeiro bloco da tela. Ele tem:
- o fundo do azul da marca ao azul-marinho, com o brilho laranja no canto, o mesmo do painel das Metas;
- a saudação ("Boa tarde, Johnny") e a data;
- **três números**, cada um com a variação e uma linha com a tendência dos últimos 6 meses.

| Papel | Número 1 | Número 2 | Número 3 |
|---|---|---|---|
| Gestor | Alunos ativos (a carteira de hoje, e a variação contra o fim do mês anterior) | Novos clientes no mês (a primeira matrícula do mês, como "matrícula nova" no Gerencial, com os retornos ao lado: "e 4 retornos") | Faturamento do mês (o vendido no mês, como no Gerencial; com uma meta de faturamento no mês, "80% da meta") |
| Consultor | Seus clientes ativos (a carteira dele) | Seus novos clientes (os que ele vendeu, com os retornos ao lado) | Tarefas de hoje (o total e as feitas, da conta da Meta diária) |
| Professor | Alunos na sua turma (a carteira dele) | Faltosos para chamar (as tarefas pendentes dos faltosos dele) | Aulas experimentais de hoje (a próxima no detalhe) |

- **As contas:** os números saem das mesmas contas das outras telas (`gerencial/`, `operacional/`, `dailyGoal.js`, `faltosos/metaProfessor.js`), juntadas num arquivo puro, `src/lib/inicio/numeros.js`, com teste. Esse arquivo não cria regra nova.
- **A série de 6 meses:** é a mesma conta, aplicada ao fim de cada mês.
- **Os efeitos:** o número sobe contando, a linha da tendência se desenha e o card entra subindo. Tudo para com o movimento reduzido.

## 3. As metas

Embaixo do card, à esquerda, ficam as metas do mês em anéis, com "faltam X%" ou "Batida". A meta batida fica verde, com o reflexo. O link "Ver metas" leva às Metas da academia, no caso do gestor, ou à Meta diária, no caso do consultor.

- **Gestor:** as metas da academia.
- **Consultor:** só a parte dele. A meta que não foi dividida para ele não aparece.
- **Professor:** no lugar das metas aparece o bloco **"Sua turma hoje"**, com os faltosos e as aulas experimentais, e o link "Abrir a Meta diária".

As contas são as do `src/lib/metas/medir.js`.

## 4. As notificações

À direita das metas ficam as notificações da pessoa, as mais novas primeiro, com o ponto azul nas não lidas e o "Marcar todas como lidas".

- **O que entra:** as mesmas do sino (`buildNotificationFeed`, em `src/lib/notifications.js`), mais três tipos novos:
  - **Parcela vencida:** um título em aberto com o vencimento passado, de um cliente da carteira da pessoa. O gestor vê os de todos. Ela aparece uma vez por título.
  - **Meta batida:** uma meta do mês que passou do alvo. O consultor recebe a da parte dele e as da academia. Ela aparece uma vez por meta e por mês.
  - **Aniversário hoje:** um cliente ativo da carteira da pessoa, ou da turma, no caso do professor, que faz aniversário hoje. O gestor vê os de todos.
- **De onde vêm:** os três tipos novos são **calculados a partir do que o app já lê**, sem coleção nova. Cada um tem um id estável (`parcela:<tituloId>`, `meta:<mes>:<metaId>` e `aniver:<leadId>:<AAAA>`).
- **O "já li"** é o do sino (`readSeenState` e `mergeSeenIds`). Ler no Início vale para o sino, e o contrário também. O sino também passa a mostrar os três tipos novos.
- **O clique:** cada notificação abre o lugar dela. A parcela vencida abre a aba Financeiro da ficha, a meta abre as Metas, e o aniversário abre a ficha.
- **Os efeitos:** as notificações entram deslizando, uma depois da outra.

## 5. Leitura

O Início usa o que o app já carrega: os clientes, os contratos, as metas do mês e as tarefas da Meta.

A única leitura nova são os títulos vencidos em aberto, para a parcela vencida, numa consulta só:
- o gestor busca os da academia;
- o consultor busca os da carteira dele, filtrados no navegador.

Essa leitura é feita uma vez na abertura do app e fica presa ao portão de ociosidade. Se ela pedir índice composto, ele entra no `firestore.indexes.json` e é publicado antes do merge.

## 6. Testes

- `inicio/numeros.test.js`: os três números de cada papel e a série de 6 meses, com os mesmos números do Gerencial e do Operacional num mês fechado.
- **As notificações novas:**
  - quem recebe cada uma, pela carteira e pelo papel;
  - o id estável;
  - a parcela que deixa de aparecer depois de paga;
  - o aniversário só no dia.
- **Comportamento (jsdom):**
  - a tela de cada papel;
  - o "Marcar todas como lidas" valendo no sino;
  - a tela inicial com e sem o módulo.

## Divisão em PRs

1. **A tela:** o menu, a tela inicial, o card principal, as metas e o bloco do professor. As notificações aparecem com o que o sino já tem.
2. **As notificações novas:** parcela vencida, meta batida e aniversário, no Início e no sino, com a leitura dos títulos vencidos.

---
status: revisão
data: 2026-12-03
---

# Agendas: grade de horários, agenda da semana, ocupação e presença

Pedido do Johnny em 03/12/2026. O Stronilead passa a ter a agenda das aulas com vaga, que hoje vive na Next Fit: a grade de horários de cada modalidade, a agenda da semana, o aluno com horário fixo ou marcando aula avulsa, a reposição, a fila de espera, a ocupação e a presença marcada pelo professor.

No mesmo dia ficou decidida a divisão entre os sistemas (seção "Divisão entre Stronilead, Stronizap e STRONIX Coach" do `CLAUDE.md` de `06-sistemas`): o Stronilead é o dono das turmas, da agenda e da presença, e o STRONIX Coach mostra e grava pela ponte. Esta spec é o lado do Stronilead, feito pela equipe. O aluno fazendo sozinho pelo app é outra spec, que usa as regras daqui.

O ponto de partida é o que a Next Fit faz hoje na STRONIX, mapeado em `06-sistemas/stronix-suite/docs/next-fit/05-agenda.md` (branch `docs/mapa-da-next-fit`).

Ainda não há mockup. As telas novas passam por mockup antes de cada PR, como nos outros projetos.

## Para quem vale

Tudo fica atrás do Stronix 2.0 (módulo `faltosos`, `hasModule(appUser?.tenantModules, MODULES.FALTOSOS)`). Sem o módulo, nada muda: o menu, a ficha e o agendamento de visita e de aula experimental continuam como hoje.

## Fora do escopo

- **Aula experimental e freepass ocupando vaga da grade.** Os dois continuam com hora livre, gravados em `stronix_aulas`. É a spec seguinte.
- **App do aluno, notificação e turmas do professor no Coach.** Dependem da ponte com o Coach, que tem spec própria.
- **Comissão por aluno presente.** A presença vai existir, mas a regra de comissão por presença é outro projeto.
- **Catraca** marcando presença sozinha ou liberando a entrada pela grade.
- **Trazer da Next Fit** a grade e os horários fixos dos alunos atuais. É tarefa do dia da virada (seção 16).
- Segundo professor na mesma aula e cor da grade.

## Vocabulário

| Termo | O que é |
|---|---|
| Grade | O molde que se repete toda semana: uma modalidade, uma unidade, um professor e os horários dele |
| Horário | Uma linha da grade: dia da semana, hora de início, duração e vagas |
| Aula | Um horário num dia do calendário, por exemplo terça 08/12 às 18:00 |
| Horário fixo | O aluno dono de uma vaga num horário, toda semana |
| Check-in | A aula avulsa, marcada para um dia só |
| Reposição | O direito de fazer, numa semana, uma aula além do limite do contrato |
| Fila de espera | Quem aguarda vaga numa aula lotada |

## 1. Menu

Três itens novos no menu lateral.

| Item | Endereço | O que mostra | Quem vê |
|---|---|---|---|
| Agenda | `/<academia>/agenda` | A semana, com um cartão por aula e a ocupação. É onde a equipe marca, cancela, põe na fila e marca presença | Gestor, consultor e professor |
| Grade de horários | `/<academia>/grade-de-horarios` | A configuração das grades | Só o gestor |
| Ocupação | `/<academia>/ocupacao` | O nível de ocupação de cada modalidade na semana | Gestor e consultor |

O professor vê a Agenda inteira da academia, e não só as aulas dele, para saber onde tem vaga quando o aluno pergunta. A semana, a modalidade e a grade escolhidas ficam no endereço, como nas outras telas.

## 2. Grade de horários

Lista das grades, com o botão Nova grade. O editor abre numa gaveta, como o de Contratos.

Cada grade tem:

- **Nome**, por exemplo "Pilates manhã".
- **Modalidade**, **unidade** e **professor**. O professor precisa ter a modalidade no cadastro, pela mesma conta do Agendar (`professorsForModality`).
- **Horários.** Cada um com dia da semana, hora de início, duração em minutos, vagas e vagas para aula experimental. A vaga experimental é parte do total e fica guardada para a spec seguinte: nesta, ela não tem efeito.
- **Prazos**, que valem para todos os horários da grade:
  - check-in abre quantos dias antes (padrão 3);
  - check-in fecha quantos minutos antes (padrão 5);
  - o aluno cancela até quantos minutos antes (padrão 10);
  - a fila de espera fecha quantos minutos antes (padrão 30).
- **Ativa ou inativa.**

Para não digitar horário por horário, o editor tem "Adicionar vários": dias da semana, hora inicial, hora final e intervalo geram as linhas, que depois podem ser editadas uma a uma. O funcional da STRONIX nasce assim, com 5 vagas, e as linhas das 18h e das 19h passam a 8.

Um professor diferente em outro turno é outra grade.

**Mudar a grade** vale dali para a frente:

- Tirar um horário que tem aluno fixo ou aula marcada pede confirmação e mostra quantos alunos são afetados. Os horários fixos daquele horário são liberados e as aulas futuras dele são canceladas pela academia (seção 9).
- Diminuir as vagas para menos do que os alunos fixos do horário é recusado, com a lista de quem está nele.
- Trocar o professor muda as aulas que ainda não aconteceram.
- Desativar a grade é o mesmo que tirar todos os horários.

## 3. Regra de frequência no contrato

Na gaveta do contrato (Configurações → Administrativo → Contratos), cada modalidade do plano ganha um bloco **Agenda**:

- **Aulas por semana.** Número inteiro. Em branco quer dizer livre e sem agenda, como a musculação.
- **O aluno agenda pelo app.** Sim ou não. Só tem efeito quando a ponte com o Coach existir.
- **Reposições.** A quantidade e o período: por semana, por mês ou pelo contrato inteiro. Zero quer dizer sem reposição.

O Flow fica com pilates em 2 aulas por semana e o Flow 3x com 3. A musculação dos dois fica em branco.

O contrato vendido e a renovação copiam a regra em `agendaRegra`, como já fazem com `trancamentoRegra` e `comissaoRegra`. Mudar o plano depois não muda quem já comprou.

**Contrato sem a cópia.** O contrato vendido antes desta função, e o importado da Next Fit, não têm `agendaRegra`. Ele segue a regra que estiver hoje no plano dele. Sem plano ou com o plano sem regra, a modalidade fica sem agenda, e a tela diz "Este contrato não tem regra de agenda" com o caminho para configurar. É diferente do trancamento, em que o contrato antigo ficou sem limite: aqui isso deixaria todos os alunos atuais sem limite de aulas.

Adicional de modalidade não tem regra de agenda nesta versão (ver Em aberto).

## 4. Agenda da semana

A tela mostra uma semana, de segunda a domingo, com setas para as outras e o botão Hoje. Filtros por modalidade, grade e professor.

Cada aula é um cartão com a hora, a grade, o professor e a ocupação: "3/4", "Lotada" ou "Cancelada". A aula que já passou sem ser concluída aparece marcada como pendente de presença.

O clique abre a aula, com três listas:

- **Marcados:** nome, de onde veio a vaga (fixo, check-in ou reposição) e o estado.
- **Cancelados:** quem cancelou, quando e se foi dentro do prazo.
- **Fila de espera:** em ordem de chegada.

Ali ficam as ações: Marcar aluno, Cancelar, Pôr na fila, Cancelar a aula (gestor) e, depois da hora, a presença (seção 11). O nome do aluno é link para a ficha, com Ctrl+clique.

A aula não precisa existir no banco para aparecer. A tela monta a semana a partir das grades e dos horários fixos, e só grava a aula quando alguém mexe nela (seção 12).

## 5. Horário fixo

- A equipe escolhe os horários do aluno na ficha, na aba nova **Aulas**, ou pela própria Agenda. Só gestor e consultor.
- O total de horários fixos do aluno numa modalidade não passa das aulas por semana do contrato.
- Cada horário fixo tem a data de início. A vaga é do aluno toda semana a partir dela, sem precisar marcar.
- Horário em que todas as vagas já são de alunos fixos não aceita outro fixo.
- O horário fixo é do aluno, e não de um contrato. Na renovação ele continua, sem ninguém refazer.
- O aluno não troca o horário fixo sozinho. Trocar é tirar um e pôr outro, pela equipe.
- Pôr, tirar e trocar horário fixo gera um registro na linha do tempo da ficha. A aula de cada dia não gera, para não encher a linha do tempo.

A aba Aulas da ficha mostra os horários fixos, as próximas aulas, o saldo de reposição e o histórico. Só aparece para cliente com contrato que tenha regra de agenda.

## 6. Check-in avulso e limite semanal

A equipe marca uma aula para o aluno quando:

- o aluno tem contrato valendo no dia da aula, com regra de agenda para a modalidade da grade;
- a aula tem vaga;
- o dia está dentro do prazo da grade: o check-in já abriu e ainda não fechou;
- a aula cabe no limite da semana.

**Limite da semana.** Contam as aulas do aluno naquela modalidade, de segunda a domingo: as fixas, as avulsas, as que ele fez e as em que faltou. Aula cancelada não conta. Se a conta já está no número do contrato, a aula só entra como reposição (seção 7).

**Contrato que vale.** É o contrato em uso no dia da aula, pela mesma conta da aba Contratos. Aluno com dois contratos, como Flow e Move, usa para cada modalidade o contrato que a tem.

## 7. Cancelamento e reposição

**Cancelar.** Dentro do prazo da grade, a vaga daquele dia abre para outro aluno. Vale para a aula avulsa e para a aula do horário fixo, que continua valendo nas outras semanas. Fora do prazo, a equipe ainda pode cancelar para liberar a vaga, mas a aula conta como usada.

**Quando nasce a reposição.** O aluno cancela dentro do prazo e ganha um crédito. O crédito some se ele marcar outra aula na mesma semana: nesse caso ele só usou as aulas que tinha. Se a semana fechar sem isso, o crédito fica.

**Quando é usada.** Uma aula que passa do limite da semana consome um crédito. Ela só é aceita se o aluno tiver crédito e ainda não tiver usado, no período, a quantidade de reposições do contrato. O período é o da regra: a semana, o mês do calendário ou a vigência do contrato.

**Validade.** O crédito vale enquanto o contrato em que nasceu estiver valendo. Não passa para a renovação.

**Sem reposição.** Cancelar fora do prazo e faltar não geram crédito.

O saldo aparece na aba Aulas da ficha e na hora de marcar: "2 créditos · 1 de 2 reposições usadas em dezembro".

## 8. Fila de espera

- Aula lotada aceita fila. Entrar na fila exige as mesmas condições do check-in, menos a vaga.
- Quando uma vaga abre antes de a fila fechar, o primeiro da fila entra sozinho, na mesma gravação do cancelamento. Quem não cabe mais no limite da semana é pulado e continua na fila.
- Depois que a fila fecha, ninguém mais é promovido, e a vaga fica para quem marcar.
- Estar na fila não conta no limite da semana. Ser promovido conta.
- A equipe tira o aluno da fila a qualquer hora.

Nesta spec ninguém é avisado da promoção, porque quem opera é a equipe. O aviso ao aluno é da spec do Coach.

## 9. Casos

**A academia cancela a aula.** Só quem tem a permissão `agenda.cancelarAula` (de fábrica, só o gestor), com motivo. Pode cancelar uma aula ou todas as de um dia, para feriado. Todos os marcados ganham um crédito de reposição, e usar esse crédito não conta na quantidade do período. A aula aparece como Cancelada na Agenda e não aceita marcação.

**Contrato trancado.** Durante o trancamento, as aulas do aluno abrem para os outros e ele não pode ser marcado. O horário fixo fica guardado, continua contando como vaga de aluno fixo e volta a valer quando o contrato é reativado.

**Contrato cancelado ou vencido.** A partir do fim do contrato, o aluno deixa de ocupar vaga: as aulas marcadas depois dessa data são canceladas, sem crédito, e o horário fixo dele não conta mais, nem para a aula do dia nem para o limite de alunos fixos do horário. O cancelamento do contrato faz isso na hora. No vencimento não há gravação: a conta ignora o aluno sem contrato valendo, a tela mostra "contrato vencido" ao lado do nome, e o horário fixo é apagado quando outro aluno ocupa a vaga ou quando a equipe o tira. Se o aluno renova antes disso, o horário volta a valer sozinho. Se renova depois, a equipe escolhe outro horário.

**Exceção.** O consultor é barrado pelo limite da semana e pela falta de crédito. O prazo só avisa a equipe (decisão do Johnny, 03/12/2026). Quem tem a permissão `agenda.excecao` (de fábrica, só o gestor) passa por cima do limite e da falta de crédito, com motivo, e isso gera um registro na linha do tempo da ficha. As duas permissões do PR 3 entram no catálogo dos perfis de acesso e podem ser dadas a outro perfil (decisão do Johnny, 03/12/2026). Vaga não tem exceção: aula lotada só aceita fila.

**Aluno menor de idade.** Vale tudo igual. O contato das mensagens é o do responsável, como no resto do sistema.

## 10. Ocupação

Para a semana escolhida, por modalidade:

- vagas da semana, vagas tomadas e a porcentagem;
- quantas das tomadas são de horário fixo e quantas são avulsas;
- um quadro de dia por hora, com a ocupação de cada aula em cor: sobra vaga, quase cheia e lotada.

Vaga tomada é aluno fixo ou aula marcada. Aula cancelada pela academia sai da conta. O clique num quadrinho abre a aula na Agenda.

Com a presença (PR 4), a Ocupação de semana passada ganha a segunda leitura: quantos vieram.

## 11. Presença

- Na aula aberta, depois da hora de início, cada marcado tem **Presente** e **Faltou**.
- Marca o professor da aula, o consultor ou o gestor.
- **Concluir aula** fecha a aula e só é aceito com todos marcados.
- A presença de cada aluno presente é gravada em `stronix_presencas`, no formato que já existe, com a origem da agenda, a modalidade e o professor da aula. A aba Presenças da ficha, os faltosos e a aderência do plano de carreira passam a ler isso sem planilha. O dia que já tem presença da catraca ou da planilha junta as origens, como hoje.
- Falta conta como aula usada e não gera reposição.
- Quem concluiu corrige no mesmo dia. Depois, só o gestor. Trocar Presente por Faltou tira a presença gravada, se a agenda era a única origem daquele dia.
- A aula que passou da hora sem ser concluída vira uma tarefa na Meta do professor: "Marcar presença da aula das 18:00". Some quando a aula é concluída.
- A Agenda de hoje do professor passa a mostrar também as aulas da grade dele, além das experimentais.

## 12. Dados

A agenda tem coleções próprias. O registro `stronix_aulas` continua sendo o histórico das visitas e das aulas experimentais, e não recebe as aulas dos alunos: a conversão por professor, o relatório Visitas e aulas e o painel CRM contam em cima dele, e misturar sujaria esses números.

Tudo em `artifacts/{appId}/public/data/`.

**`stronix_grades/{id}`**

```
name, modalidadeId, unitId, professorId, professorName, ativo, order
prazos: { checkinAbreDias, checkinFechaMin, cancelaAteMin, filaFechaMin }
horarios: [ { id, diaSemana, inicio: "18:00", duracaoMin, vagas, vagasExperimental } ]
```

O `id` do horário é fixo. Editar a hora ou as vagas não muda o id, para o horário fixo do aluno não se perder.

**`stronix_agenda_fixos/{gradeId}_{horarioId}`**

```
gradeId, horarioId, modalidadeId
alunos: [ { leadId, nome, desde: "2026-12-07", ate?: "2026-12-21", porUid } ]
alunoIds: [ leadId ]
```

Um documento por horário. Quem saiu do horário fixo não é apagado: a entrada ganha `ate`, o dia da primeira aula que ainda não tinha começado quando o fixo foi tirado, e fica como histórico. O aluno é fixo de `desde` até a véspera de `ate`, então a aula passada continua com ele. Vigente é só quem não tem `ate`, e é só ele que conta nas vagas de fixo, que nunca passam das vagas do horário, e no limite de fixos do aluno. Pôr de novo cria outra entrada. Acima de 50 entradas, sai o retirado de `ate` mais antigo, e ele perde também as aulas passadas em que a reserva fixa dele ainda estava marcada, sem presença lançada. O `alunoIds` leva todas as entradas e serve para achar os horários fixos de um aluno. O documento não guarda contrato: o contrato que vale é resolvido para o dia da aula.

**`stronix_agenda_aulas/{gradeId}_{AAAA-MM-DD}_{HHMM}`**

```
gradeId, horarioId, modalidadeId, unitId, professorId, professorName
dia: "2026-12-08", inicio: "18:00", duracaoMin, vagas
status: "aberta" | "concluida" | "cancelada"
ocupadas
reservas: [ { leadId, nome, contractId, origem: "fixo" | "checkin" | "reposicao",
              status: "marcada" | "cancelada" | "presente" | "faltou",
              canceladaNoPrazo, creditoDaAcademia, excecao: { porUid, motivo } } ]
fila: [ { leadId, nome, entrouEm, porUid } ]
alunoIds: [ leadId ]
canceladaPor, canceladaMotivo, concluidaPor, concluidaEm
```

Um documento por aula, com a lista de quem está nela. Uma aula tem no máximo 8 vagas, então o documento fica pequeno, e conferir a vaga e gravar acontece numa transação só, em cima de um documento. A semana inteira da STRONIX tem cerca de 115 aulas.

**Grade de agora ou o que foi gravado.** A aula gravada que ainda não começou segue o professor, as vagas e a duração da grade de agora, então mudar a grade vale para ela. A aula que já começou fica com o que foi gravado. Por isso o horário fixo posto numa aula em andamento começa na aula seguinte do horário, na semana que vem.

**A aula só é gravada quando alguém mexe nela.** Sem documento, a tela monta a aula pela grade e pelos horários fixos. Na primeira gravação (marcar, cancelar, pôr na fila, cancelar a aula ou concluir), a transação lê o documento dos fixos daquele horário e cria a aula já com eles como reservas de origem `fixo`. Daí em diante, pôr ou tirar um horário fixo grava só o documento dos fixos: as aulas já gravadas daquele horário se acertam na leitura e na próxima gravação (`conciliarFixos`), e só nas aulas a partir do `desde` e antes do `ate`.

**Aluno que deixa de ter contrato.** A conta de vaga ignora a reserva e o horário fixo de quem não tem contrato valendo no dia, ou está trancado nele. A próxima gravação naquela aula tira a reserva e acerta o `ocupadas`.

**Contas puras**, em `src/lib/agenda/`: as aulas da semana (grade, fixos e documentos), o limite semanal, o saldo de reposição, a promoção da fila e a ocupação. As contas do aluno leem as aulas dele pelo `alunoIds`.

**Limite do desenho.** O limite da semana é conferido antes da transação, com uma consulta, porque a transação do navegador não faz consulta. Duas pessoas marcando o mesmo aluno em duas aulas diferentes no mesmo segundo passam as duas. É raro e a tela mostra o excesso depois. Quando o aluno marcar pelo app, a gravação passa pelo servidor, que confere tudo.

**Semana e hora.** Semana de segunda a domingo. Dia em texto `AAAA-MM-DD` e hora `HH:MM`, sempre no horário de Brasília. Os prazos são contados a partir do instante de início da aula.

**Funções da Vercel.** Nenhuma nova. O Stronilead usa 11 das 12 do plano, e esta spec roda inteira no navegador, com transações e regras do Firestore. Não há cron: os créditos e os prazos são calculados na leitura.

## 13. Regras do Firestore

- `stronix_grades`: lê qualquer membro da academia, grava só o gestor, com o módulo.
- `stronix_agenda_fixos`: lê qualquer membro, gravam gestor e consultor.
- `stronix_agenda_aulas`: lê qualquer membro. Gravam gestor, consultor e professor. A regra exige `ocupadas` inteiro e nunca maior que `vagas`, e só o gestor grava `status: "cancelada"` e o campo `excecao`. O professor grava como os outros membros, como já é em `stronix_aulas`.
- `stronix_presencas`: a gravação da presença pela agenda segue a regra de hoje. Conferir no PR 4 se o professor já pode gravar ali.

A regra não consegue conferir se `ocupadas` bate com a lista de reservas. Quem garante é a transação, e quem grava é a equipe. Isso muda quando o app do aluno entrar, pelo servidor.

As regras são publicadas à mão, com o OK do Johnny, antes do merge de cada PR, e ganham teste como as outras.

## 14. Testes

- Contas puras com teste de unidade: semana montada pela grade, limite semanal com fixo e avulsa, crédito que some na mesma semana, crédito da academia fora da quantidade, período por semana, mês e contrato, fila que pula quem não cabe, ocupação, aluno sem contrato valendo fora da conta de vaga.
- Gravações com teste de comportamento no Firestore falso do repositório: vaga disputada, aula criada na primeira gravação com os fixos, fixo novo entrando nas aulas já gravadas, promoção da fila no cancelamento.
- Regras: quem lê, quem grava, `ocupadas` acima de `vagas` recusado, consultor sem exceção.
- Contrato sem `agendaRegra` seguindo o plano.
- Academia sem o módulo sem menu e sem aba.

## 15. Ordem dos PRs

Cada PR tem o próprio plano e o próprio mockup.

| PR | Entrega |
|---|---|
| 1 | Menu Grade de horários, com o editor, e o bloco Agenda na gaveta do contrato, com a cópia em `agendaRegra` |
| 2 | Menu Agenda, horário fixo, check-in avulso, cancelamento, limite semanal, aba Aulas da ficha e menu Ocupação |
| 3 | Reposição, fila de espera, aula cancelada pela academia, trancamento, contrato encerrado e exceção do gestor |
| 4 | Presença, Concluir aula, gravação em `stronix_presencas`, tarefa na Meta do professor e as aulas da grade na Agenda de hoje |

## 16. Virada

Enquanto a Next Fit for usada para agendar, a Agenda do Stronilead não pode valer para os alunos, senão a mesma vaga é vendida em dois lugares. Até a virada, ela serve para montar a grade, conferir as regras e testar com cadastros de teste.

No dia da virada, que o Johnny escolhe:

1. O gestor monta as grades, que são poucas.
2. Os horários fixos dos alunos atuais entram a partir de um export da Next Fit. O script e o formato ficam para um plano próprio, porque o mapa da Next Fit ainda não diz como ela guarda a matrícula do aluno na grade.
3. O agendamento pelo app da Next Fit é desligado.

A virada depende também do app do aluno, porque hoje o aluno marca sozinho. Sem a aba Aulas do Coach, a equipe teria que marcar todas as aulas à mão.

## 17. Em aberto

1. **O prazo barra a equipe?** Decidido pelo Johnny em 03/12/2026: o prazo vale só para o app. A equipe marca e cancela fora do prazo, só com um aviso, e o cancelamento fora do prazo conta a aula como usada.
2. **Adicional de modalidade com agenda.** Hoje o adicional é a musculação por R$ 9,90, que não tem agenda. Se um dia houver adicional de pilates ou de funcional, ele precisa da mesma regra de frequência.
3. **Experience**, que faz as três modalidades. Cabe na regra por modalidade, mas falta o Johnny dizer quantas aulas por semana de cada uma.
4. **Reposição na renovação.** Decidido pelo Johnny em 03/12/2026: o crédito não passa para o contrato novo, nem quando a renovação emenda no anterior.
5. **Nome da origem da presença.** A planilha da Next Fit já traz uma origem de agenda. Conferir no PR 4 se a presença gravada aqui usa o mesmo nome ou um novo, para a aba Presenças não mostrar duas origens para a mesma coisa.

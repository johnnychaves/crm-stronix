# Horários de aula experimental e de visita

Data: 10/12/2026. Proposta com as telas: https://claude.ai/artifact/CbEG7s3p5gnsjcsArTDTfP

## O pedido

A academia trabalha com horários fixos de aula experimental (por exemplo, 14:00), sem uma agenda por professor. Ao agendar, a pessoa escolhe um ou mais professores. Horário ocupado fica indisponível.

## Decisões do Johnny (10/12/2026)

- O horário exige a modalidade.
- As vagas de cada horário são configuráveis (padrão 1).
- A conversão conta só para o professor escolhido, não para todos.
- A visita também usa horários, por unidade.
- Fora da lista só se marca pela Agenda diária, arrastando para um horário quebrado. O Agendar da ficha mostra só a lista.
- O encaixe ocupa uma vaga de todo horário que ele cruza pela duração (opção A). Arrastar sobre um horário cheio é aceito, com aviso e confirmação.
- Em aberto: com dois professores, quem escolhe o da conversão (recomendado: no Compareceu).
- Depois da entrega 4: "Deixa tudo dentro da grade de horários." Os horários saem de Modalidades e unidades e moram na Grade de horários, numa grade própria sem professor ("Para que é": Aulas, Aula experimental ou Visita). O professor continua escolhido no Agendar.

## Dados

- `stronix_grades` com `tipo: 'experimental'` (modalidade, sem professor) ou `tipo: 'visita'` (unidade, sem modalidade nem professor). Cada horário da grade é um horário da lista, com o id dele (`h_xxxxxxxx`), vagas de 1 a 20. A lista que o resto lê sai do `horariosDasGrades`: `{ id, diaSemana, inicio, duracaoMin, vagas, modalidadeIds: [modalidade] }` e `{ …, unidadeId }`.
- Antes (entregas 1 a 4) as listas moravam em `stronix_config/general.horariosExperimental` e `horariosVisita`; ninguém mais lê esses campos.
- Registro de `stronix_aulas`: ganha `professorIds` e `professorNames` (opcionais). O primeiro continua em `professorId`/`professorName`.
- `stronix_exp_vagas/{horarioId}_{AAAA-MM-DD}_{n}`: `tenantId`, `horarioId`, `dia`, `n`, `inicio`, `aulaId`, `porUid`, `em`.

## Ocupação e trava

A tela conta a ocupação pelos registros que cruzam o horário. Na gravação, o lote do agendamento leva a vaga `n` com id fixo. A regra aceita a vaga nova só com o registro gravado no mesmo lote, no mesmo instante e agendado; regrava a vaga só quando ela venceu (registro sumido, cancelado ou movido). Assim duas pessoas não levam a mesma vaga, e nada precisa ser apagado.

## Entregas

1. Cadastro dos horários e Agendar da ficha com horário e vários professores (PR 444).
2. Agenda diária com a vista "Experimentais e visitas" e o encaixe por arrasto (ver abaixo).
3. Meta, freepass do cartão e Agenda de hoje de cada professor.
4. Stronizap e IA agendando pelos horários.

## Encaixe pela Agenda diária (entrega 2)

- O Agendar da ficha, no passo Dia e horário, tem "Fora da lista? Encaixar pela Agenda diária". O link leva o lead para a Agenda (`vista=exp`) no state da navegação, nunca no endereço.
- A Agenda mostra a semana com uma faixa por modalidade com horário, a Visita e os encaixes que não começam num horário. A bandeja "Para encaixar" arrasta o lead para o dia e a hora, de 15 em 15 minutos; sem arrastar, um formulário com dia e hora faz o mesmo.
- O registro dura 60 minutos. O encaixe tira uma vaga de cada horário que ele cruza. Se algum está cheio, a confirmação avisa e o botão vira "Encaixar assim mesmo".
- Confirmar volta para a ficha com o tipo, a modalidade ou a unidade, o instante e os horários cheios aceitos. A ficha abre o Agendar com o Dia e horário feito; os professores se escolhem ali, como na lista.
- Ao gravar, a ficha relê cada horário cruzado e grava uma vaga em cada um que tem lugar, com `inicio` igual ao instante do registro (a regra publicada já aceita, sem mudança). O cheio aceito fica sem vaga. O que encheu depois da confirmação barra a gravação.
- Diferença do mockup: a escolha do professor ficou no Agendar da ficha, e não na janela da Agenda, para não repetir o passo Professores em dois lugares.

## Meta, freepass e Agenda de hoje do professor (entrega 3)

- O Remarcar da Meta (`RescheduleModal`) troca o "Quando" pela lista de horários quando a modalidade da aula, ou a unidade da visita, tem horário. Passado e ocupado ficam fechados, e o próprio agendamento do lead não conta como ocupado. Fora da lista, o caminho é o encaixe pela Agenda diária.
- Ao gravar, a Meta relê a vaga (`conferirVaga`) e manda a vaga no mesmo lote da remarcação. Se o horário encheu, o aviso "Esse horário acabou de ser ocupado. Escolha outro." mantém o pop-up aberto e nada é gravado. Trocar o professor da aula zera a lista de professores e deixa só o novo.
- O lançamento do freepass por aulas (pelo Agendar, pelo cartão e pela janela de lançar) e o Remarcar de uma aula do cartão usam a mesma lista: cada aula escolhe o dia entre os que têm horário e o horário numa lista com as vagas. Cada aula ganha a própria vaga no lote.
- A Agenda de hoje do professor mostra a aula de que ele participa, mesmo quando não é o primeiro da lista, e diz com quem divide ("Pilates · com Carlos").
- Sem regra nova: a regra publicada na entrega 1 já aceita essas gravações.

## Stronizap e IA pelos horários (entrega 4)

- O `schedule-options` da ponte manda os horários da lista (`horarios.aula` por modalidade e `horarios.visita` por unidade), com os próximos 5 dias com horário em 21 e as vagas que sobram em cada um. O horário cheio vai com nenhuma vaga, para o balão mostrar fechado; o que já passou não vai. O `accepts` ganha `'horarios'`.
- O `schedule` só aceita, na modalidade ou unidade com horário, o dia e a hora de um horário da lista. Fora dela, a recusa é `fora_dos_horarios`; o horário que encheu entre o balão e a gravação é `horario_cheio`. As duas apontam o campo `time`, e o balão volta ao passo do dia.
- A vaga é gravada na mesma transação do agendamento, pela mesma conta da ficha. Como a ponte grava com o firebase-admin, que passa por cima das regras, a transação lê os registros do dia e as vagas do horário e só regrava a vaga vencida.
- A IA agenda pelo mesmo `schedule`, então segue a mesma regra. O cartão em que o consultor dá o horário à IA mostra só os horários da lista (no Stronizap).
- Sem o módulo Stronix 2.0, ou na modalidade sem horário, nada muda.
- Sem regra nova do Firestore.

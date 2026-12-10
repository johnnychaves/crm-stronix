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

## Dados

- `stronix_config/general.horariosExperimental`: `{ id: 'he_xxxxxxxx', diaSemana: 1..7, inicio: 'HH:MM', duracaoMin, vagas, modalidadeIds: [] }`.
- `stronix_config/general.horariosVisita`: `{ id: 'hv_xxxxxxxx', diaSemana, inicio, duracaoMin, vagas, unidadeId }`.
- Registro de `stronix_aulas`: ganha `professorIds` e `professorNames` (opcionais). O primeiro continua em `professorId`/`professorName`.
- `stronix_exp_vagas/{horarioId}_{AAAA-MM-DD}_{n}`: `tenantId`, `horarioId`, `dia`, `n`, `inicio`, `aulaId`, `porUid`, `em`.

## Ocupação e trava

A tela conta a ocupação pelos registros que cruzam o horário. Na gravação, o lote do agendamento leva a vaga `n` com id fixo. A regra aceita a vaga nova só com o registro gravado no mesmo lote, no mesmo instante e agendado; regrava a vaga só quando ela venceu (registro sumido, cancelado ou movido). Assim duas pessoas não levam a mesma vaga, e nada precisa ser apagado.

## Entregas

1. Cadastro dos horários e Agendar da ficha com horário e vários professores (este PR).
2. Agenda diária com a vista "Experimentais e visitas" e o encaixe por arrasto.
3. Meta, freepass do cartão e Agenda de hoje de cada professor.
4. Stronizap e IA agendando pelos horários.

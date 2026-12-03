# Agendas, PR 2: Agenda da semana, horário fixo, check-in e Ocupação

> **Para quem executa:** OBRIGATÓRIO usar superpowers:subagent-driven-development (recomendado) ou superpowers:executing-plans. Os passos usam checkbox (`- [ ]`).

**Objetivo:** com o Stronix 2.0, a equipe abre o menu Agenda e vê a semana com as aulas de todas as grades e quantos alunos estão em cada uma. O clique abre a aula numa gaveta, onde a equipe marca um aluno só naquela aula ou toda semana (horário fixo) e cancela. A ficha do cliente ganha a aba Aulas, com os horários fixos, a semana e as próximas aulas. O menu Ocupação mostra quanto das vagas da semana está tomado em cada modalidade. Reposição, fila, aula cancelada pela academia, trancamento, contrato encerrado e exceção do gestor ficam para o PR 3. Presença fica para o PR 4.

**Arquitetura:**
- **Contas puras** em `src/lib/agenda/`: a semana (`semana.js`), o que o aluno pode (`aluno.js`) e a ocupação (`ocupacao.js`). Nenhuma importa pacote nem `firebase.js`.
- **Gravação** em `src/lib/agenda/agendaWrites.js`: uma transação por aula (marcar, cancelar) e uma por horário fixo (pôr, tirar).
- **Leitura**: três hooks presos ao portão de ociosidade. As aulas gravadas da semana (`useAulasDaSemana`), todos os horários fixos da academia (`useFixos`) e as aulas gravadas de um aluno (`useAulasDoAluno`). Contratos, planos, grades, modalidades e professores já chegam do App.
- **Tela**: `AgendaView.jsx` (o quadro da semana, reaproveitando o `QuadroSemana`), `AulaGaveta.jsx`, `OcupacaoView.jsx` e `AulasTab.jsx` na ficha, no desenho da proposta A.
- **Acesso**: quatro permissões novas na área Agenda, as telas `agenda` e `ocupacao`, e o professor abrindo a Agenda só para ver.

**Stack:** React 19, Vite, Tailwind v4, shadcn/ui, Firestore, Vitest. Sem função nova na `api/`.

**Spec:** `docs/superpowers/specs/2026-12-03-agendas-design.md`, seções 1, 4, 5, 6, 7 (só o cancelamento), 10, 12 e 13. **Mockup:** `docs/superpowers/specs/mockups/2026-12-03-agenda-da-semana.html`, proposta A (o Johnny escolheu em 03/12/2026).

---

## Decisões deste plano

1. **O prazo da grade não barra a equipe** (decisão do Johnny em 03/12/2026, item 1 do "Em aberto" da spec). Fora do prazo de check-in ou de cancelamento, a gaveta mostra o aviso âmbar e grava assim mesmo. Quem vai ser barrado pelo prazo é o app do aluno, numa spec seguinte. Cancelar fora do prazo grava `canceladaNoPrazo: false`, e essa aula continua contando na semana.
2. **O limite da semana barra a equipe neste PR.** A exceção do gestor e a reposição são do PR 3. Até lá, quem já fez todas as aulas da semana aparece na busca com "Já fez 3 de 3 nesta semana" e sem o botão.
3. **O documento de horários fixos é a fonte do fixo.** A aula gravada guarda a reserva `fixo` só para registrar o que mudou naquele dia (cancelamento). Ao ler e ao gravar, a reserva fixa é recalculada pelo documento de fixos (`conciliarFixos`): entra quem é fixo a partir daquele dia e não tem reserva, sai a reserva fixa `marcada` de quem deixou de ser fixo, e a cancelada fica como histórico. Assim, pôr ou tirar um horário fixo grava só o documento de fixos, e as aulas já gravadas se acertam na leitura e na próxima gravação. A spec dizia que pôr e tirar fixo atualiza as aulas gravadas. O resultado na tela é o mesmo, com uma gravação a menos e sem a corrida entre a consulta e a transação.
4. **Pôr um horário fixo confere a vaga nas aulas já gravadas.** Antes da transação, a tela consulta as aulas daquele horário a partir da data de início (`where('gradeId', '==', id)`, filtradas no navegador). A transação relê essas aulas e o documento de fixos. Se alguma aula já gravada estiver lotada, a gravação recusa com "A aula de 08/12 já está lotada. Comece o horário fixo em 15/12." e a gaveta oferece essa data.
5. **A conta de vaga ainda conta todo mundo.** Ignorar o aluno sem contrato valendo ou trancado é do PR 3 (trancamento e contrato encerrado). Neste PR o contrato só decide quem pode ser marcado.
6. **O contrato do dia** é o primeiro contrato do aluno cujo estado no instante da aula (`deriveContractStatus`) é `ativo` ou `a_vencer` e cuja regra (`agendaDoContrato`) tem a modalidade com aulas por semana. Trancado, cancelado, vencido e agendado não servem. A ordem entre dois contratos válidos com a mesma modalidade é a do fim mais distante.
7. **O limite da semana é conferido antes da transação, com o que a tela já leu.** A Agenda já tem as aulas gravadas da semana e todos os fixos, então a conta sai da memória, sem consulta. Duas pessoas marcando o mesmo aluno em duas aulas no mesmo segundo passam as duas (limite aceito na seção 12 da spec).
8. **Conta da semana**: as aulas do aluno naquela modalidade, de segunda a domingo, com reserva `marcada`, `presente` ou `faltou`, mais a `cancelada` com `canceladaNoPrazo: false`. A fixa sem documento conta pelo documento de fixos.
9. **Permissões novas, na área Agenda**: `tela.agenda`, `tela.ocupacao`, `agenda.marcar` (marcar e cancelar aula) e `agenda.fixo` (pôr e tirar horário fixo). O consultor de fábrica ganha as quatro sozinho, porque não estão em `SO_DO_GESTOR`. O professor de fábrica ganha só `tela.agenda`. Os valores nunca mudam depois de publicados.
10. **Quem já tem a cópia do perfil gravada não ganha as permissões novas.** O consultor com `acesso.permissoes` salvo fica sem a Agenda até o gestor ligar a área em Configurações → Perfis de acesso. Na STRONIX, conferir antes do merge quem tem cópia salva e avisar o Johnny.
11. **O professor vê a Agenda inteira, sem ações** (spec, seção 1). A regra de `stronix_agenda_aulas` deixa o professor gravar, porque a presença do PR 4 passa por ali, mas a tela dele não mostra botão nenhum neste PR.
12. **Menu**: Agenda no bloco de trabalho, logo depois da Meta diária. Ocupação no bloco Administração, logo abaixo de Grade de horários. O consultor passa a ver o bloco Administração com só a Ocupação.
13. **No endereço**: na Agenda, `semana` (a segunda-feira, `AAAA-MM-DD`; ausente é a semana de hoje), `mod`, `grade`, `prof` e `aula` (a chave da aula aberta, `{gradeId}_{AAAA-MM-DD}_{HHMM}`, sem dado pessoal). Na Ocupação, `semana` e `mod`. Trocar de semana e abrir aula é replace, como todo filtro.
14. **Hora de Brasília.** O instante da aula sai do dia e da hora com o deslocamento de Brasília. Use a função de `api/_horarioDeBrasilia.js` se houver uma que monte o instante; senão, monte com `-03:00` e deixe o comentário `// shortcut: Brasil sem horário de verão desde 2019, trocar pelo fuso da academia quando houver academia fora de Brasília`.
15. **Linha do tempo**: pôr e tirar horário fixo grava a interação `agenda_fixo` ("Horário fixo: quinta às 18:00, Funcional, a partir de 10/12." e "Horário fixo retirado: quinta às 18:00, Funcional."), na mesma transação, sem tocar no lead (como o `presence_return`). Ela não conta como contato e fica fora do "Já interagido hoje". A aula de cada dia não gera registro.
16. **A aula nunca é apagada pelo navegador.** O documento de fixos também não.
17. **Histórico da aba Aulas** só mostra aulas gravadas. A aula fixa que ninguém tocou não aparece no histórico até a presença do PR 4.

---

## Mapa dos arquivos

| Arquivo | O que muda |
|---|---|
| `src/lib/acesso.js` | `TELA_AGENDA`, `TELA_OCUPACAO`, `AGENDA_MARCAR`, `AGENDA_FIXO` na área Agenda; `tela.agenda` no professor de fábrica; `agenda` em `PROFESSOR_SCREENS` |
| `src/lib/perfis.js` | os nomes das quatro permissões em `NOMES_DAS_PERMISSOES` |
| `src/lib/routes.js` | as telas `agenda` e `ocupacao`; `aulas` em `FICHA_TABS` |
| `src/lib/sidebarNav.js`, `src/App.jsx` | os dois itens do menu, os títulos e a montagem das telas |
| `src/lib/screenParams.js` | as tabelas `agenda` e `ocupacao` |
| `src/lib/firebase.js` | `AGENDA_FIXOS_PATH` e `AGENDA_AULAS_PATH` |
| `src/lib/agenda/semana.js` (novo) | semana, chave e instante da aula, `conciliarFixos`, `aulasDaSemana` |
| `src/lib/agenda/aluno.js` (novo) | `contratoDoDia`, `usoNaSemana`, `situacaoParaMarcar`, `avisoDePrazo`, `fixosDoAluno`, `vagasDeFixo`, `situacaoParaFixo`, `proximasAulasDoAluno` |
| `src/lib/agenda/ocupacao.js` (novo) | `ocupacaoDaSemana` |
| `src/lib/agenda/agendaWrites.js` (novo) | `marcarAluno`, `cancelarReserva`, `porFixo`, `tirarFixo` |
| `src/hooks/useAulasDaSemana.js`, `useFixos.js`, `useAulasDoAluno.js` (novos) | as leituras |
| `firestore.rules` | os blocos de `stronix_agenda_fixos` e `stronix_agenda_aulas` |
| `src/lib/leads.js`, `src/lib/timeline.js` | o tipo `agenda_fixo` |
| `src/views/agenda/QuadroSemana.jsx` | props novas para a Agenda (datas, rótulo e estado de cada aula, linha de agora) |
| `src/views/agenda/AgendaView.jsx`, `AulaGaveta.jsx`, `OcupacaoView.jsx` (novos) | as telas |
| `src/views/profile/AulasTab.jsx` (novo), `src/views/LeadProfileView.jsx` | a aba Aulas |
| testes | `agendaSemana.test.js`, `agendaAluno.test.js`, `agendaOcupacao.test.js`, `agendaRules.test.js`, `agendaWrites.test.js`, `agenda.behavior.test.js`, `aulasTab.behavior.test.js` (novos) e os que já existem: `acesso.test.js`, `perfisSection.behavior.test.js`, `perfisRegrasAcoes.test.js`, `routes.permissoes.test.js`, `sidebarNav.test.js`, `professorShell.test.js`, `profileLinks.test.js`, `filtrosNoEndereco.sweep.test.js`, `tenantSlug.test.js` |
| `CLAUDE.md` | a seção "Agendas" ganha o PR 2 |

Como no PR 1, o código completo fica no commit do PR. Abaixo vão o contrato de cada parte e os casos de teste.

---

### Tarefa 0: mockup (feita)

- [x] Mockups A e B em `docs/superpowers/specs/mockups/2026-12-03-agenda-da-semana.html` (commit `38461618`). O Johnny escolheu a proposta A em 03/12/2026.

### Tarefa 1: acesso, telas e menu

**Arquivos:** `src/lib/acesso.js`, `src/lib/perfis.js`, `src/lib/routes.js`, `src/lib/sidebarNav.js`, `src/lib/firebase.js`, `src/lib/screenParams.js` e os testes da lista acima.

- [ ] Em `ACTIONS`: `TELA_AGENDA: 'tela.agenda'`, `TELA_OCUPACAO: 'tela.ocupacao'`, `AGENDA_MARCAR: 'agenda.marcar'`, `AGENDA_FIXO: 'agenda.fixo'`. A área fica `area('agenda', 'Agenda', [A.TELA_AGENDA, A.TELA_OCUPACAO], [A.AGENDA_MARCAR, A.AGENDA_FIXO, A.AGENDA_GRADE])`. O professor de fábrica fica com `[A.TELA_CLIENTES, A.TELA_AGENDA]`. `PROFESSOR_SCREENS` ganha `'agenda'`.
- [ ] Em `NOMES_DAS_PERMISSOES`: "Abrir a Agenda", "Abrir a Ocupação", "Marcar e cancelar aula", "Pôr e tirar horário fixo".
- [ ] Em `SCREENS`: `agenda: tela(['agenda'], 'Agenda', { modulo: MODULES.FALTOSOS, perm: ACTIONS.TELA_AGENDA })` e `ocupacao: tela(['ocupacao'], 'Ocupação', { modulo: MODULES.FALTOSOS, perm: ACTIONS.TELA_OCUPACAO })`. Os dois segmentos já estão em `RESERVED_TENANT_SLUGS`. `FICHA_TABS` ganha `aulas: 'aulas'`.
- [ ] `sidebarNav` ganha `agenda: tela('agenda')` e `ocupacao: tela('ocupacao')`.
- [ ] `firebase.js`: `AGENDA_FIXOS_PATH = 'stronix_agenda_fixos'`, `AGENDA_AULAS_PATH = 'stronix_agenda_aulas'`.
- [ ] `screenParams.js`: `agenda: { semana, mod, grade, prof, aula }` e `ocupacao: { semana, mod }`. `semana` só aceita uma segunda-feira válida (`AAAA-MM-DD`), a um ano de hoje para trás ou para a frente, e o padrão (a semana de hoje) não é escrito. `mod`, `grade` e `prof` caem no padrão quando não existem nas listas do `ctx`. `aula` aceita `^[A-Za-z0-9-]+_\d{4}-\d{2}-\d{2}_\d{4}$` e só vale se a data estiver na semana escolhida.
- [ ] Testes:
  - o consultor de fábrica tem as quatro permissões novas e não tem `agenda.grade`;
  - o professor de fábrica tem `tela.agenda` e não tem as outras três;
  - `canOpenScreen(professor, 'agenda')` é true e `'ocupacao'` é false;
  - sem o módulo, `canAccess('agenda')` e `canAccess('ocupacao')` são false para todos;
  - o `sidebarNav` do consultor com o módulo tem `agenda` e `ocupacao`; o do professor, só `agenda`;
  - `semana` que não é segunda cai no padrão; `aula` de outra semana cai no padrão;
  - `/ficha/<id>/aulas` é reconhecido.
- [ ] Rodar `npx vitest run src/lib/__tests__/acesso.test.js src/lib/__tests__/routes.permissoes.test.js src/lib/__tests__/sidebarNav.test.js src/lib/__tests__/professorShell.test.js src/lib/__tests__/perfisSection.behavior.test.js src/lib/__tests__/tenantSlug.test.js` e o teste do `screenParams`. Commit: `feat: permissões e telas da Agenda e da Ocupação`.

### Tarefa 2: a semana (pura)

**Arquivos:** `src/lib/agenda/semana.js`, `src/lib/__tests__/agendaSemana.test.js`.

Contrato:

- `segundaDe(dia)`: a segunda-feira da semana do dia (`AAAA-MM-DD`).
- `diasDaSemana(segunda)`: os sete dias, com `{ dia, diaSemana }` (1 a 7, como em `DIAS_DA_SEMANA`).
- `chaveDaAula(gradeId, dia, inicio)`: `${gradeId}_${dia}_${HHMM}`.
- `instanteDaAula(dia, inicio)`: o `Date` do início, no horário de Brasília (decisão 14).
- `ehFixoNoDia(aluno, dia)`: `aluno.desde <= dia`.
- `conciliarFixos(reservas, fixosDoc, dia)`: devolve as reservas com as fixas acertadas (decisão 3). A ordem das reservas é a de antes, e as fixas novas entram no começo, na ordem do documento de fixos.
- `ocupadasDe(reservas)`: quantas reservas estão `marcada`, `presente` ou `faltou`.
- `aulasDaSemana({ grades, fixos, docs, segunda })`: uma aula por horário de cada grade ativa e por dia da semana, mais as aulas gravadas cuja grade ficou inativa ou cujo horário saiu (para não esconder aluno marcado). Cada aula: `{ chave, gradeId, horarioId, modalidadeId, unitId, professorId, professorName, dia, inicio, duracaoMin, vagas, status, reservas, ocupadas, gravada }`. Sem documento, `vagas`, professor e duração vêm da grade e as reservas vêm dos fixos. Com documento, vêm do documento, com as fixas conciliadas.

Casos de teste:
- a grade com dois horários na terça e na quinta dá quatro aulas na semana, nas datas certas;
- grade inativa não gera aula, mas a aula gravada dela aparece;
- sem documento, o fixo com `desde` antes da aula entra como reserva `fixo` `marcada`; com `desde` depois, não entra;
- com documento, o fixo novo entra, a reserva fixa `marcada` de quem saiu dos fixos some e a fixa `cancelada` fica;
- a reserva `checkin` nunca é tocada pela conciliação;
- `ocupadas` conta marcada, presente e faltou e não conta cancelada;
- `segundaDe('2026-12-06')` (domingo) é `'2026-11-30'`;
- `instanteDaAula('2026-12-08', '18:00')` é `2026-12-08T21:00:00Z`, com o processo em UTC e em outro fuso.

- [ ] Escrever os testes, ver falhar, implementar, ver passar. Commit: `feat: conta da semana da Agenda`.

### Tarefa 3: o que o aluno pode (pura)

**Arquivos:** `src/lib/agenda/aluno.js`, `src/lib/__tests__/agendaAluno.test.js`.

Contrato:

- `contratoDoDia({ contratos, planos, leadId, modalidadeId, instante })`: `{ contrato, regra }` ou `null` (decisão 6). `regra` é a da modalidade (`aulasSemana`, `noApp`, `reposicoes`), lida por `agendaDoContrato`.
- `usoNaSemana({ aulas, leadId, modalidadeId })`: quantas aulas da semana contam (decisão 8). `aulas` são as do `aulasDaSemana`.
- `situacaoParaMarcar({ aula, aluno, contratos, planos, aulas })`: `{ pode, motivo, contrato, uso, limite }`. Os motivos, nesta ordem: `ja-marcado` ("Já está nesta aula"), `sem-contrato` ("Sem contrato valendo em 10/12"), `sem-modalidade` ("O contrato não tem Funcional"), `limite` ("Já fez 3 de 3 nesta semana"), `lotada` ("Aula lotada"). Com `pode`, `uso` e `limite` dizem "1 de 3 nesta semana".
- `avisoDePrazo({ aula, prazos, agora, acao })`: com `acao: 'marcar'`, devolve "O check-in desta aula fechou às 17:55. A equipe pode marcar mesmo assim, o prazo só barra quem marca pelo app." ou "O check-in desta aula só abre em 07/12. A equipe pode marcar mesmo assim, o prazo só barra quem marca pelo app.", ou `null`. Com `acao: 'cancelar'`, "Fora do prazo de cancelamento (até 17:50). A aula vai contar como feita." ou `null`. Também devolve `noPrazo` (boolean), que a gravação usa em `canceladaNoPrazo`.
- `fixosDoAluno({ fixos, grades, leadId })`: os horários fixos do aluno, com a grade, o dia, a hora e o `desde`, agrupados por modalidade.
- `vagasDeFixo({ horario, fixosDoc })`: `horario.vagas` menos os alunos do documento.
- `situacaoParaFixo({ aluno, grade, horario, fixos, grades, contratos, planos, desde })`: `{ pode, motivo }`. Motivos: `ja-fixo`, `sem-contrato`, `sem-modalidade`, `limite-fixos` ("Já tem 2 de 2 horários fixos de Pilates"), `sem-vaga` ("Sem vaga de fixo").
- `proximasAulasDoAluno({ leadId, fixos, grades, docs, hoje, dias = 14 })`: as aulas do aluno de hoje em diante, juntando as fixas (pelos fixos e pela grade) e as gravadas (`docs`), sem repetir a mesma chave e sem as canceladas.

Casos de teste:
- aluno com Flow (pilates 2) e Move (funcional 3) usa o Flow para pilates e o Move para funcional;
- contrato trancado, cancelado, vencido ou agendado no dia não serve;
- contrato sem `agendaRegra` segue o plano de hoje; com `agendaRegra: {}`, não serve;
- 2 fixas mais 1 avulsa contam 3; a cancelada no prazo não conta; a cancelada fora do prazo conta;
- a aula de outra modalidade não conta;
- com 3 de 3, `situacaoParaMarcar` dá `limite`; com 2 de 3, `pode` com "2 de 3";
- o aviso de prazo vale para os três casos (antes de abrir, aberto, fechado), com a aula às 18:00 e o fechamento de 5 minutos;
- cancelar às 17:49 com prazo de 10 minutos está no prazo; às 17:51, fora;
- `situacaoParaFixo` recusa o terceiro fixo de pilates com o contrato de 2 aulas e o horário com todas as vagas de fixo tomadas;
- `proximasAulasDoAluno` não repete a aula fixa que já está gravada.

- [ ] Escrever os testes, ver falhar, implementar, ver passar. Commit: `feat: regras do aluno na Agenda`.

### Tarefa 4: a ocupação (pura)

**Arquivos:** `src/lib/agenda/ocupacao.js`, `src/lib/__tests__/agendaOcupacao.test.js`.

Contrato: `ocupacaoDaSemana({ aulas, modalities })` devolve, por modalidade com aula, `{ modalidadeId, vagas, tomadas, fixas, avulsas, pct, maisCheios, comMaisVaga, celulas }`. `tomadas` é a soma de `ocupadas`; `fixas` e `avulsas` separam pela origem. `maisCheios` e `comMaisVaga` são até 3 horários (dia e hora), pela porcentagem. `celulas` é o quadro de dia por hora: `{ diaSemana, hora, vagas, tomadas, nivel, chave }`, com `nivel` `livre` (menos de 70%), `quase` (70% a 99%) e `lotada` (100%). Hora com duas aulas da mesma modalidade soma as duas, e `chave` é a da primeira. Aula `cancelada` sai da conta (já para o PR 3).

Casos de teste: a soma de uma modalidade; fixa e avulsa separadas; os três níveis nas bordas (69%, 70%, 100%); duas aulas na mesma hora; modalidade sem aula não aparece; aula cancelada fora.

- [ ] Escrever os testes, ver falhar, implementar, ver passar. Commit: `feat: conta da Ocupação`.

### Tarefa 5: regras do Firestore

**Arquivos:** `firestore.rules`, `src/lib/__tests__/agendaRules.test.js` (no molde do `gradesRules.test.js`), `src/lib/__tests__/perfisRegrasAcoes.test.js` se a lista de permissões das regras for conferida ali.

- [ ] Bloco `stronix_agenda_fixos/{id}`:
  - lê: `inTenant && tenantActive && hasModule(appId, 'faltosos')`;
  - cria e atualiza: o mesmo, mais `podePadrao(appId, ['agenda.fixo'])`, `!isProfessor(appId)` (conferir o nome da função de professor nas regras), chaves exatamente `tenantId, gradeId, horarioId, modalidadeId, alunos, alunoIds, atualizadoPorId, atualizadoEm`, `tenantId == appId`, `alunos is list && alunos.size() <= 50`, `alunoIds is list && alunoIds.size() == alunos.size()`, `atualizadoEm == request.time`;
  - apaga: ninguém.
- [ ] Bloco `stronix_agenda_aulas/{id}`:
  - lê: como acima;
  - cria e atualiza: `podePadrao(appId, ['agenda.marcar'])` com o módulo (o professor passa, decisão 11 e seção 13 da spec), chaves só entre `tenantId, gradeId, horarioId, modalidadeId, unitId, professorId, professorName, dia, inicio, duracaoMin, vagas, status, ocupadas, reservas, fila, alunoIds, atualizadoPorId, atualizadoEm, canceladaPor, canceladaMotivo, concluidaPor, concluidaEm` e com todas menos as quatro últimas, `tenantId == appId`, `vagas is int && vagas >= 1 && vagas <= 50`, `ocupadas is int && ocupadas >= 0 && ocupadas <= vagas`, `status == 'aberta'` (o PR 3 abre `cancelada` para o gestor e o PR 4, `concluida`), `dia` no formato `AAAA-MM-DD`, `reservas is list && reservas.size() <= 100`, `fila is list`, `alunoIds is list`, `atualizadoEm == request.time`;
  - apaga: ninguém.
- [ ] Testes: membro lê; quem é de outra academia não lê; sem o módulo ninguém lê nem grava; o consultor sem cópia grava aula e fixo; o consultor com cópia sem `agenda.marcar` não grava aula; o professor grava aula e não grava fixo; `ocupadas` maior que `vagas` é recusado; chave a mais é recusada; `status: 'cancelada'` é recusado; ninguém apaga.
- [ ] Rodar o teste e o `perfisRegrasAcoes.test.js`. Commit: `feat: regras da agenda no Firestore`.

As regras são publicadas à mão, com o OK do Johnny, antes do merge (ver "Antes do merge").

### Tarefa 6: gravação

**Arquivos:** `src/lib/agenda/agendaWrites.js`, `src/lib/__tests__/agendaWrites.test.js` (no molde do `contatoDeFaltaWrites.test.js`, com o `runTransaction` falso).

Contrato (todas recebem `db` e `appUser`, e a academia vem do `appId` congelado de quem chama, como no `gradesWrites`):

- `marcarAluno({ aula, grade, aluno: { leadId, nome }, contractId, agora })`: transação que lê a aula e o documento de fixos do horário. Sem a aula, monta o documento pela grade e pelos fixos (`conciliarFixos`). Concilia, recusa `JA_MARCADO` e `LOTADA` (com o código no erro, para a gaveta mostrar a frase), põe a reserva `{ leadId, nome, contractId, origem: 'checkin', status: 'marcada', marcadaEm: agora ISO, porUid }`, recalcula `ocupadas` e `alunoIds` e grava o documento inteiro com `status: 'aberta'`, `fila: []` quando não havia, `atualizadoPorId` e `atualizadoEm: serverTimestamp()`.
- `alunoIds` da aula leva todo `leadId` das reservas, inclusive as canceladas. Sem isso, o `useAulasDoAluno` (`array-contains`) não acha a aula em que o aluno cancelou a fixa, e a conciliação faz a fixa cancelada voltar nas próximas aulas da ficha.
- `cancelarReserva({ aula, grade, leadId, noPrazo, agora })`: mesma leitura e montagem. Acha a reserva do aluno (a fixa que só existia na conciliação também), troca para `cancelada` com `canceladaNoPrazo: noPrazo`, `canceladaEm` e `canceladaPorUid`, recalcula e grava. Sem reserva, recusa `NAO_MARCADO`.
- `porFixo({ grade, horario, aluno, desde, aulasGravadas })`: `aulasGravadas` são as chaves das aulas do horário a partir de `desde`, da consulta da tela (decisão 4). Transação que lê o documento de fixos, essas aulas e o lead. Recusa `JA_FIXO`, `SEM_VAGA_DE_FIXO` (alunos do documento iguais às vagas) e `AULA_LOTADA` (com o dia, numa aula gravada sem vaga). Grava o documento de fixos com o aluno (`{ leadId, nome, desde, porUid }`) e a interação `agenda_fixo`, com `getInteractionSecurityFields` sobre o lead lido.
- `tirarFixo({ grade, horario, leadId })`: transação que tira o aluno do documento de fixos e grava a interação de retirada. Sem o aluno, recusa `NAO_FIXO`.

Casos de teste:
- a primeira marcação cria a aula com os fixos e o aluno novo, com `ocupadas` certo;
- a aula com 8 de 8 recusa `LOTADA` sem gravar;
- duas marcações na mesma aula, com a segunda relendo a primeira, deixam as duas reservas;
- cancelar a aula fixa de um dia cria o documento com a reserva fixa `cancelada`, e a semana seguinte continua com o aluno;
- `noPrazo: false` grava `canceladaNoPrazo: false`;
- `porFixo` recusa o fixo quando o horário está cheio e quando uma aula gravada daquele horário está lotada, com o dia no erro;
- `porFixo` não grava nenhuma aula;
- `tirarFixo` grava só o documento de fixos e a interação;
- o documento gravado tem exatamente as chaves que a regra da tarefa 5 aceita (comparar com a mesma lista).

- [ ] Escrever os testes, ver falhar, implementar, ver passar. Commit: `feat: gravação da agenda`.

### Tarefa 7: leituras

**Arquivos:** `src/hooks/useAulasDaSemana.js`, `src/hooks/useFixos.js`, `src/hooks/useAulasDoAluno.js`, no molde do `useGrades.js` (estado chaveado pela academia, `null` enquanto carrega, `erro`, `active` do portão de ociosidade).

- [ ] `useAulasDaSemana({ db, segunda, active })`: `onSnapshot` de `stronix_agenda_aulas` com `where('dia', '>=', segunda)` e `where('dia', '<=', domingo)`. Um campo só, sem índice composto. O estado é chaveado pela academia e pela segunda, para a semana nova não mostrar as aulas da anterior.
- [ ] `useFixos({ db, active })`: `onSnapshot` da coleção inteira (um documento por horário com aluno, perto de 100 na STRONIX).
- [ ] `useAulasDoAluno({ db, leadId, active })`: `onSnapshot` com `where('alunoIds', 'array-contains', leadId)`.
- [ ] Commit: `feat: leituras da agenda`.

### Tarefa 8: o quadro e a tela Agenda

**Arquivos:** `src/views/agenda/QuadroSemana.jsx`, `src/views/agenda/AgendaView.jsx`, `src/App.jsx`, `src/lib/__tests__/agenda.behavior.test.js` (no molde do `gradeHorarios.behavior.test.js`).

- [ ] `QuadroSemana` ganha props opcionais, sem mudar a Grade de horários: `datas` (o dia de cada coluna, que vira "Ter 08/12" no cabeçalho), `infoDaAula(g, x, dia)` (devolve `{ texto, estado, rotulo }`, com `estado` `livre`, `cheia`, `passou`), `agora` (`{ diaSemana, minutos }`, que desenha a linha azul) e `chaveSel`. Com `infoDaAula`, o número do bloco vira o texto ("3/4" ou "Lotada"), a aula que passou fica apagada e o `aria-label` diz a ocupação. Sem a prop, o quadro desenha como antes.
- [ ] `AgendaView`, no desenho da proposta A:
  - cabeçalho com "Agenda", a semana ("7 a 13 de dezembro"), as setas, o botão Hoje e as pílulas de modalidade, grade e professor, todos pelo endereço;
  - o quadro com `aulasDaSemana` filtradas, a linha de agora na semana de hoje e o clique abrindo a aula (`aula` no endereço);
  - com a aula aberta, a gaveta sem modal, com o quadro encolhendo (`xl:mr-[536px]`), como na Grade de horários;
  - carregando, esqueleto; erro, "Não deu para carregar a agenda." com Tentar de novo (remonta pela key, como a Grade);
  - sem grade ativa: "Nenhuma grade ativa. Monte a grade de horários para a agenda aparecer.", com o link para a Grade de horários só para quem a abre.
- [ ] `App.jsx`: o item Agenda depois da Meta diária e o item Ocupação abaixo de Grade de horários (decisão 12), o título do topo e a montagem das duas telas, com `contratos`, `planos`, `modalities`, `units`, `professores` e `listenersActive`.
- [ ] Testes de comportamento: a semana mostra as aulas da grade nas datas certas; o bloco mostra "3/4" com três reservas; o clique abre a gaveta e põe `aula` no endereço; a seta troca a `semana` no endereço com replace; o professor vê o quadro e a gaveta sem botões.
- [ ] Commit: `feat: tela Agenda`.

### Tarefa 9: a gaveta da aula

**Arquivos:** `src/views/agenda/AulaGaveta.jsx`, mais casos no `agenda.behavior.test.js`.

- [ ] No desenho da proposta A: título com a modalidade, o dia e a hora, o professor e a grade; os assentos (quadrado cheio para fixo, claro para avulso, vazio para livre) com "7 de 8 vagas"; a lista Marcados (nome como `LeadLink`, a origem "Fixo" ou "Avulso" e o Cancelar); a lista Cancelados (quem, quando e "no prazo" ou "fora do prazo").
- [ ] "Marcar aluno": busca pelo `useLeadSearch` e `searchPeople`, só clientes (`isClientLead`), e cada resultado com a frase do `situacaoParaMarcar` ("1 de 3 nesta semana", "Já fez 3 de 3 nesta semana", "Contrato vencido em 28/11"). Escolhido o aluno, a escolha "Só nesta aula" ou "Toda quinta às 18:00" (esta última só com `agenda.fixo` e com o `situacaoParaFixo` dizendo que pode; senão, desligada com o motivo). O aviso âmbar do `avisoDePrazo` aparece acima do botão. "Só nesta aula" chama `marcarAluno`; "Toda quinta" chama `porFixo` com `desde` igual ao dia da aula.
- [ ] Cancelar pede confirmação no próprio item ("Cancelar a aula de Carla?"), com o aviso de prazo quando fora dele, e chama `cancelarReserva`.
- [ ] Os erros com código viram frase na região `role="status"` do rodapé ("A aula lotou enquanto a gaveta estava aberta.").
- [ ] Sem `agenda.marcar`, nenhum botão. Aula que já passou: só as listas, com "As aulas que passaram ganham a presença numa próxima versão.".
- [ ] Foco: abre no título; Esc e Fechar devolvem o foco ao bloco do quadro ou ao título, como a Grade.
- [ ] Testes: marcar grava a reserva; o aluno com 3 de 3 aparece sem botão; o aviso de prazo aparece depois do fechamento e o botão continua; "Toda quinta" chama o `porFixo`; cancelar fora do prazo grava `canceladaNoPrazo: false`.
- [ ] Commit: `feat: gaveta da aula na Agenda`.

### Tarefa 10: a aba Aulas da ficha

**Arquivos:** `src/views/profile/AulasTab.jsx`, `src/views/LeadProfileView.jsx`, `src/lib/__tests__/aulasTab.behavior.test.js`.

- [ ] A aba aparece só com o módulo, para cliente com algum contrato (vigente ou agendado) cuja regra tenha modalidade com aulas por semana. Senão o link `/ficha/<id>/aulas` abre a Linha do tempo, como a aba Presenças. A Tarefa 1 deixou no `activeProfileTab` a guarda provisória `|| tab === 'aulas'`, que vira `|| (tab === 'aulas' && !aulasOn)`, e os dois filtros `a !== 'aulas'` do `profileLinks.test.js` ("cada aba acende" e "toda aba desenhada") saem. As leituras (`useFixos`, `useAulasDoAluno`, `useGrades`) só rodam com a aba aberta.
- [ ] À esquerda, por modalidade: a regra ("Pilates · 2 aulas por semana"), os horários fixos com o Tirar e o "Pôr horário fixo", que abre a escolha de dia (chips) e de horário, com "3 vagas de fixo" ou "Sem vaga de fixo" (desligado) e o motivo do `situacaoParaFixo`. Contrato sem regra mostra "Este contrato não tem regra de agenda" com o link para Configurações → Contratos para quem as abre.
- [ ] À direita: "Esta semana" com "2 de 3" por modalidade, as próximas aulas (14 dias) com o Cancelar e o aviso de prazo, e o histórico das aulas gravadas que passaram, com o estado.
- [ ] Sem `agenda.fixo`, sem Pôr e sem Tirar. Sem `agenda.marcar`, sem Cancelar. O professor vê tudo sem botão.
- [ ] Testes: a aba some para lead e sem o módulo; mostra os fixos e "2 de 3"; pôr um fixo chama o `porFixo`; tirar chama o `tirarFixo`; o horário cheio aparece desligado.
- [ ] Commit: `feat: aba Aulas da ficha`.

### Tarefa 11: a Ocupação

**Arquivos:** `src/views/agenda/OcupacaoView.jsx`, mais casos no `agenda.behavior.test.js`.

- [ ] No desenho do mockup: cabeçalho com "Ocupação", a semana com setas e Hoje, e um cartão por modalidade com a porcentagem da semana, "N de M vagas", "X fixas e Y avulsas", Mais cheios, Com mais vaga e o quadro de dia por hora, com a cor de cada nível em `color-mix` sobre a cor da modalidade (`estiloDaModalidade`). Cada quadrinho é um link para a Agenda com `semana` e `aula`, e o nível vai no texto acessível, não só na cor.
- [ ] Testes: a porcentagem bate com a conta pura; o quadrinho leva à Agenda com a aula no endereço.
- [ ] Commit: `feat: tela Ocupação`.

### Tarefa 11b: a grade não baixa as vagas abaixo dos fixos

A revisão da gravação achou que o gestor pode baixar as vagas de um horário para menos do que os alunos fixos dele. Aí a aula fica acima das vagas, a regra recusa toda gravação nela e nem a fixa dá para cancelar. A spec (seção 2) já pede a recusa.

- [ ] A gaveta da grade (`GradeGaveta.jsx`, com a conta pura em `grades.js`) recebe os fixos (`useFixos`) e recusa salvar um horário com vagas menores que os alunos do documento de fixos dele, com a lista de quem está nele no aviso ("O horário de quinta às 18:00 tem 5 alunos fixos: Ana, Bruno… Tire algum antes de baixar as vagas."). Excluir grade e tirar horário com aluno fixo continuam para o PR 3.
- [ ] Teste de comportamento na `gradeHorarios.behavior.test.js`. Commit: `feat: a grade não baixa as vagas abaixo dos fixos`.

### Tarefa 12: o horário fixo na linha do tempo

**Arquivos:** `src/lib/leads.js`, `src/lib/timeline.js` e os testes de cada um.

- [ ] `AGENDA_FIXO_TYPE = 'agenda_fixo'` em `leads.js`, fora do "Já interagido hoje" (junto do `PRESENCE_RETURN_TYPE`) e do primeiro contato do Dashboard CRM.
- [ ] Na linha do tempo, classe `appointment` com o rótulo "Agenda", e fora do interruptor de Sistema.
- [ ] Testes: a linha aparece com o rótulo; não acende o "Já interagido hoje"; não conta como contato.
- [ ] Commit: `feat: horário fixo na linha do tempo`.

### Tarefa 13: documentação e conferência

- [ ] O comentário de `src/lib/tenantSlug.js` que chama `agenda` e `ocupacao` de "telas da próxima entrega" passa a dizer que são telas.
- [ ] A seção "Agendas" do `CLAUDE.md` ganha o PR 2: as telas, as permissões e o aviso do perfil salvo (decisão 10), a fonte do fixo (decisão 3), o prazo que só avisa, o limite que barra, a conta da semana, o contrato que vale do dia do início ao dia do fim inclusive em Brasília (a Meta trata "vence hoje" como vencido; a Agenda deixa o aluno treinar no último dia), o fixo de grade inativa fora do limite e as coleções com as regras.
- [ ] Rodar `npm run lint && npm test && npm run verificar:sentry && npm run build`.
- [ ] Abrir a Agenda, a gaveta, a aba Aulas e a Ocupação num ambiente local com dados inventados (nunca contra o Firebase de produção com conta real), no claro, no escuro e a 375 px.
- [ ] Commit: `docs: Agenda da semana no CLAUDE.md`.

---

## Antes do merge

1. Publicar as regras de `stronix_agenda_fixos` e `stronix_agenda_aulas` com o OK do Johnny, depois de conferir que a regra no ar é a da `main`. Guardar o id do ruleset novo e o anterior para voltar.
2. Conferir quem na STRONIX tem perfil salvo (`acesso.permissoes`), consultores e professores, e avisar o Johnny para ligar a Agenda no perfil (decisão 10). Desde o PR 2 dos perfis, o professor criado ou trocado de papel grava a cópia `['tela.clientes']` e fica sem a Agenda. Conferir também se algum perfil de `stronix_perfis` tem `agenda.grade` sem `tela.agenda`: a área Agenda ganhou telas, e a tela de Perfis passaria a mostrar esse perfil como "Não entra" e tiraria a grade num "Só vê".
3. Lembrar que, até a virada (spec, seção 16), a Agenda não vale para os alunos: serve para conferir as regras com cadastros de teste.

## Fora deste PR

Reposição e crédito, fila de espera, aula cancelada pela academia, trancamento, contrato encerrado tirando o aluno da conta de vaga, exceção do gestor (PR 3). Presença, Concluir aula, tarefa na Meta do professor e as aulas da grade na Agenda de hoje (PR 4). A grade barrando a retirada de horário com aluno fixo (decisão 8 do PR 1) entra no PR 3, junto com o cancelamento pela academia.

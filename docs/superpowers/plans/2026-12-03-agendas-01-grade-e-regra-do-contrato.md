# Agendas, PR 1: grade de horários e regra de agenda no contrato

> **Para quem executa:** OBRIGATÓRIO usar superpowers:subagent-driven-development (recomendado) ou superpowers:executing-plans. Os passos usam checkbox (`- [ ]`).

**Objetivo:** com o Stronix 2.0, o gestor abre o menu Grade de horários e monta as grades da academia (modalidade, unidade, professor, horários, vagas e prazos). Na gaveta do contrato, cada modalidade ganha o bloco Agenda (aulas por semana, se aparece no app e reposições), e a venda e a renovação copiam essa regra para o contrato em `agendaRegra`. Nenhum aluno é marcado ainda: isso é o PR 2.

**Arquitetura:**
- **Regra do contrato:** pura, em `src/lib/agenda/regra.js`. Lê a regra do plano, monta o rascunho da gaveta, valida, diz o que se grava e resolve a regra de um contrato vendido (a cópia ou, sem ela, o plano de hoje).
- **Conta da grade:** pura, em `src/lib/agenda/grades.js`. Rascunho, validação, o "Adicionar vários", o que se grava e o resumo de vagas.
- **Gravação:** `src/lib/agenda/gradesWrites.js`, o documento inteiro a cada gravação, com as chaves que a regra do Firestore confere.
- **Leitura:** o hook `useGrades`, que assina `stronix_grades`, preso ao portão de ociosidade.
- **Tela:** `src/views/agenda/GradeHorariosView.jsx` (a lista) e `GradeGaveta.jsx` (o editor), no desenho do mockup aprovado na tarefa 0.
- **Acesso:** uma permissão nova, `agenda.grade`, só do gestor de fábrica, e a tela `gradeHorarios` em `/<academia>/grade-de-horarios`.

**Stack:** React 19, Vite, Tailwind v4, shadcn/ui, Firestore, Vitest. Sem função nova na `api/`.

**Spec:** `docs/superpowers/specs/2026-12-03-agendas-design.md`, seções 1 (só o item Grade de horários), 2, 3, 12 (`stronix_grades`) e 13 (`stronix_grades`). A Agenda, a Ocupação, o horário fixo e o resto ficam para os PRs 2 a 4.

---

## Decisões deste plano

1. **Permissão nova, `agenda.grade`.** Desde os perfis de acesso, "só o gestor" é uma permissão do catálogo. A grade ganha a própria (`ACTIONS.AGENDA_GRADE`), numa área nova "Agenda", e entra em `SO_DO_GESTOR`. O valor `agenda.grade` não muda depois de publicado. O PR 2 acrescenta as permissões de tela da Agenda e da Ocupação na mesma área.
2. **O item do menu fica em Administração**, acima de Rotinas, com o nome "Grade de horários". A Agenda e a Ocupação entram no PR 2, e o mockup dele decide se os três viram um grupo.
3. **A regra de agenda do plano é um mapa por modalidade**, no campo `agenda` de `stronix_planos`:

   ```
   agenda: {
     <modalidadeId>: {
       aulasSemana: 2,            // inteiro de 1 a 14, ou null (livre e sem agenda)
       noApp: true,
       reposicoes: { quantidade: 2, periodo: 'mes' }   // 'semana' | 'mes' | 'contrato'
     }
   }
   ```

   A gaveta grava uma entrada para **cada** modalidade do plano, com `aulasSemana: null` na que ficou em branco. O plano é gravado com `merge`, e o merge junta mapas: sem a entrada explícita, apagar o número na tela não apagaria o valor antigo. A chave de uma modalidade que saiu do plano fica no documento e é ignorada na leitura.
4. **A cópia no contrato (`agendaRegra`) leva só as modalidades com agenda.** Plano sem nenhuma grava `agendaRegra: {}`, que é diferente de não ter a chave: contrato **sem a chave** segue o plano de hoje (spec, seção 3), e contrato com `{}` não tem agenda.
5. **Dia da semana de 1 a 7**, com 1 na segunda e 7 no domingo, porque a semana da agenda vai de segunda a domingo. Hora em texto `HH:MM`.
6. **O id do horário é gerado uma vez e nunca muda** (`h_` mais 8 caracteres aleatórios). O horário fixo do aluno, no PR 2, aponta para ele.
7. **O professor da grade é guardado por id, com o nome copiado.** A tela mostra o nome do cadastro de professores e cai na cópia quando o professor não está mais na lista. Assim renomear professor não pede cascata.
8. **Excluir grade é permitido neste PR**, porque ainda não existe aluno em grade. O PR 2 passa a barrar a exclusão e a retirada de horário com aluno fixo ou aula marcada, com a confirmação da seção 2 da spec.
9. **A vaga experimental é gravada e não tem efeito**, como na spec. A tela a mostra com a nota "Vale quando a aula experimental passar a usar a grade.".
10. **Sem filtro no endereço.** As grades são poucas, e a lista vem agrupada por modalidade. A gaveta aberta é estado da tela, como na tela Contratos.
11. **Sem a chave "O aluno agenda pelo app" valendo.** O campo é gravado e copiado, e a tela diz "Vale quando o app do aluno tiver a aba Aulas.".

---

## Mapa dos arquivos

| Arquivo | O que muda |
|---|---|
| `docs/superpowers/specs/mockups/2026-12-03-grade-de-horarios-*.html` (novos) | os mockups da tarefa 0 |
| `src/lib/agenda/regra.js` (novo) | `AULAS_SEMANA_MAX`, `REPOSICOES_MAX`, `PERIODOS_REPOSICAO`, `regraDaModalidade`, `regraDeAgenda`, `agendaDoContrato`, `rascunhoDaAgenda`, `problemaDaAgenda`, `agendaDoRascunho`, `agendaTexto` |
| `src/lib/contratosRegras.js` | `rascunhoDoPlano`, `problemaDoContrato` e `planoDoRascunho` passam a levar a agenda |
| `src/modals/ContractModal.jsx`, `src/modals/LancarContratoGaveta.jsx` | a venda e a renovação copiam `agendaRegra` |
| `src/lib/agenda/grades.js` (novo) | `PRAZOS_PADRAO`, `DIAS_DA_SEMANA`, limites, `novoIdDeHorario`, `rascunhoDaGrade`, `gerarHorarios`, `ordenarHorarios`, `problemaDaGrade`, `gradeDoRascunho`, `resumoDaGrade`, `gradesPorModalidade` |
| `src/lib/agenda/gradesWrites.js` (novo) | `salvarGrade` e `excluirGrade` |
| `src/lib/firebase.js` | `GRADES_PATH = 'stronix_grades'` |
| `src/hooks/useGrades.js` (novo) | as grades da academia, ao vivo |
| `firestore.rules` | o bloco de `stronix_grades` |
| `src/lib/acesso.js`, `src/lib/perfis.js` | a permissão `agenda.grade`, a área Agenda e o nome dela na tela de perfis |
| `src/lib/routes.js`, `src/lib/tenantSlug.js`, `src/lib/sidebarNav.js` | a tela `gradeHorarios`, o segmento reservado e o item do menu |
| `src/views/agenda/GradeHorariosView.jsx`, `src/views/agenda/GradeGaveta.jsx` (novos) | a lista e o editor |
| `src/views/settings/contratos/ContratoGaveta.jsx` | o bloco Agenda, um por modalidade do plano |
| `src/views/settings/contratos/ContratosSection.jsx` | a coluna ou a linha de apoio com o texto da agenda, se o mockup pedir |
| `src/App.jsx` | o item do menu, o título do topo e a montagem da tela |
| testes | `agendaRegra.test.js`, `grades.test.js`, `gradesRules.test.js`, `gradeHorarios.behavior.test.js` (novos) e os que já existem: `contratosRegras.test.js`, `contratosSection.behavior.test.js`, `contratosVenda.behavior.test.js`, `lancarContratoGravar.behavior.test.js`, `acesso.test.js`, `perfisSection.behavior.test.js`, `routes.permissoes.test.js`, `tenantSlug.test.js`, `sidebarNav.test.js`, `professorShell.test.js` |
| `CLAUDE.md` | a seção "Agendas" |

O código completo fica no commit do PR. Abaixo vão o contrato de cada parte e os casos de teste.

---

### Tarefa 0: mockups, antes de qualquer tela

As tarefas 1 a 5 não dependem do mockup e podem andar enquanto o Johnny escolhe. As tarefas 6 e 7 só começam com o desenho aprovado.

- [ ] Invocar a skill `frontend-design` e ler `docs/design.md`.
- [ ] Fazer 2 ou 3 mockups em HTML, em `docs/superpowers/specs/mockups/2026-12-03-grade-de-horarios-<letra>.html`, cada um com: o menu com o item novo, a lista de grades agrupada por modalidade (com grades de exemplo do pilates e do funcional da STRONIX), o estado vazio, a gaveta da grade com a lista de horários e o "Adicionar vários", e o bloco Agenda na gaveta do contrato com duas modalidades (pilates com 2 aulas e musculação em branco). Claro e escuro. Nomes de exemplo inventados.
- [ ] Mostrar ao Johnny e esperar a escolha. Registrar a letra escolhida no topo deste plano.

---

### Tarefa 1: a regra de agenda do contrato (`regra.js`)

**Arquivos:** criar `src/lib/agenda/regra.js` e `src/lib/__tests__/agendaRegra.test.js`. Modificar `src/lib/contratosRegras.js` e `src/lib/__tests__/contratosRegras.test.js`.

O arquivo não importa nada. `contratosRegras.js` passa a importá-lo, e o comentário do topo dele ("só importa format.js, planos.js e dates.js") ganha o arquivo novo.

Contrato:

```js
export const AULAS_SEMANA_MAX = 14;
export const REPOSICOES_MAX = 99;
export const PERIODOS_REPOSICAO = Object.freeze({ SEMANA: 'semana', MES: 'mes', CONTRATO: 'contrato' });

// A regra de uma modalidade, normalizada, ou null quando ela não tem agenda.
// { aulasSemana, noApp, reposicoes: { quantidade, periodo } }
export function regraDaModalidade(bruta)

// O mapa das modalidades COM agenda do plano. Só olha as de modalityIds.
export function regraDeAgenda(plano, modalityIds = plano?.modalityIds)

// A regra do contrato vendido: a cópia, quando a chave existe (mesmo vazia), ou
// a do plano de hoje. Sem as duas, {}.
export function agendaDoContrato(contrato, plano)

// O que a gaveta mostra: uma entrada por modalidade do plano, com texto.
// { [modalidadeId]: { aulasSemana: '2', noApp: true, reposicoes: '2', periodo: 'mes' } }
export function rascunhoDaAgenda(plano, modalityIds)

// O primeiro problema, ou null: { field: 'agenda', modalidadeId, message }.
export function problemaDaAgenda(agenda, modalityIds)

// O que vai para o plano: uma entrada por modalidade, null onde ficou em branco.
export function agendaDoRascunho(agenda, modalityIds)

// "2 aulas por semana, 2 reposições por mês", "1 aula por semana, sem reposição".
export function agendaTexto(regra)
```

Regras de leitura: `aulasSemana` fora de 1 a 14, ou que não é inteiro, é sem agenda. `noApp` ausente é `true`. `quantidade` fora de 0 a 99 vira 0, e `periodo` desconhecido vira `'mes'`. Em `agendaDoContrato`, o teste da cópia é `contrato?.agendaRegra && typeof contrato.agendaRegra === 'object'`, e a cópia passa pela mesma normalização.

Mensagens de `problemaDaAgenda`: "As aulas por semana vão de 1 a 14. Em branco é livre, sem agenda." e "As reposições vão de 0 a 99.". Com `aulasSemana` em branco, as reposições da modalidade não são conferidas.

- [ ] **Passo 1: escrever `agendaRegra.test.js`, falhando.** Casos:
  - plano sem `agenda` dá `{}`, e o rascunho traz uma entrada em branco por modalidade, com `noApp: true`, `reposicoes: '0'` e `periodo: 'mes'`;
  - lê a regra gravada, e número fora da faixa ou quebrado (`0`, `15`, `2.5`, `'x'`) vira sem agenda;
  - a chave de uma modalidade que não está em `modalityIds` é ignorada;
  - `agendaDoRascunho` grava `aulasSemana: null` na modalidade em branco e leva as outras;
  - `problemaDaAgenda` diz o primeiro problema na ordem de `modalityIds`, com o `modalidadeId`;
  - `agendaDoContrato`: com a cópia, vale a cópia mesmo que o plano tenha mudado; com a cópia `{}`, sem agenda mesmo que o plano tenha; sem a chave, vale o plano de hoje; sem plano, `{}`;
  - `agendaTexto` no singular, no plural, sem reposição e nos três períodos ("por semana", "por mês", "no contrato").
- [ ] **Passo 2:** `npx vitest run src/lib/__tests__/agendaRegra.test.js`. Esperado: falha, o módulo não existe.
- [ ] **Passo 3: escrever `regra.js`.**
- [ ] **Passo 4:** rodar de novo. Esperado: passa.
- [ ] **Passo 5: ligar em `contratosRegras.js`**, com os casos novos em `contratosRegras.test.js` antes:
  - `rascunhoDoPlano(plano)` ganha `agenda: rascunhoDaAgenda(plano, modalityIds)`;
  - `problemaDoContrato` chama `problemaDaAgenda(d.agenda, d.modalityIds)` depois do percentual da meta;
  - `planoDoRascunho` ganha `agenda: agendaDoRascunho(d.agenda, d.modalityIds)`.

  Casos: o contrato novo rascunha a agenda vazia; marcar uma modalidade nova no rascunho e gravar sem entrada dela grava `aulasSemana: null` para ela; o problema da agenda vem por último.
- [ ] **Passo 6:** `npx vitest run src/lib/__tests__/contratosRegras.test.js src/lib/__tests__/agendaRegra.test.js`. Esperado: passa.
- [ ] **Passo 7: commit.** `feat: regra de agenda do contrato, por modalidade`

---

### Tarefa 2: a venda e a renovação copiam `agendaRegra`

**Arquivos:** `src/modals/ContractModal.jsx` (o `contractExtra`, perto da linha 450), `src/modals/LancarContratoGaveta.jsx` (o `contractExtra`, perto da linha 275), `src/lib/__tests__/contratosVenda.behavior.test.js` e `src/lib/__tests__/lancarContratoGravar.behavior.test.js`.

Nos dois lugares, ao lado de `trancamentoRegra`, `parcelasRegra` e `comissaoRegra`:

```js
agendaRegra: regraDeAgenda(plano),
```

No `ContractModal`, dentro do mesmo `...(stronix2 && plan ? { ... } : {})`, com `regraDeAgenda(plan)`. Sem o módulo, o contrato continua sem a chave. As regras do Firestore de `stronix_contratos` não conferem as chaves, então nada muda lá.

- [ ] **Passo 1: acrescentar os casos, falhando.** Em cada um dos dois testes de comportamento: a venda de um plano com agenda grava `agendaRegra` com as modalidades com agenda; a venda de um plano sem agenda grava `agendaRegra: {}`; a renovação copia a regra do plano de hoje, e não a do contrato anterior; no `ContractModal` sem o módulo, a chave não vai.
- [ ] **Passo 2:** rodar os dois arquivos. Esperado: os casos novos falham.
- [ ] **Passo 3: acrescentar a linha nos dois modais.**
- [ ] **Passo 4:** rodar de novo. Esperado: passa.
- [ ] **Passo 5: commit.** `feat: contrato vendido copia a regra de agenda do plano`

---

### Tarefa 3: a conta da grade (`grades.js`)

**Arquivos:** criar `src/lib/agenda/grades.js` e `src/lib/__tests__/grades.test.js`. O arquivo não importa nada.

Contrato:

```js
export const PRAZOS_PADRAO = Object.freeze({ checkinAbreDias: 3, checkinFechaMin: 5, cancelaAteMin: 10, filaFechaMin: 30 });
export const DIAS_DA_SEMANA = Object.freeze([
  { id: 1, curto: 'Seg', nome: 'Segunda' }, { id: 2, curto: 'Ter', nome: 'Terça' },
  { id: 3, curto: 'Qua', nome: 'Quarta' }, { id: 4, curto: 'Qui', nome: 'Quinta' },
  { id: 5, curto: 'Sex', nome: 'Sexta' }, { id: 6, curto: 'Sáb', nome: 'Sábado' },
  { id: 7, curto: 'Dom', nome: 'Domingo' },
]);
export const VAGAS_MAX = 50;
export const DURACAO_MIN = 10;
export const DURACAO_MAX = 240;
export const HORARIOS_MAX = 200;
export const ABRE_DIAS_MAX = 60;
export const MINUTOS_MAX = 1440;

export const novoIdDeHorario = () => `h_${Math.random().toString(36).slice(2, 10)}`;

// O que a gaveta mostra. Grade nova: nome vazio, ativa, os prazos padrão e sem
// horário. Os números vão como texto.
export function rascunhoDaGrade(grade)

// As linhas do "Adicionar vários": um horário por dia e por hora, de `de` até
// antes de `ate`, a cada `intervaloMin`. Não repete dia e hora que já existem
// em `existentes`. Cada linha nasce com id novo.
export function gerarHorarios({ dias, de, ate, intervaloMin, duracaoMin, vagas, vagasExperimental = 0 }, existentes = [])

// Por dia e por hora de início.
export function ordenarHorarios(horarios)

// O primeiro problema, ou null: { field, message, horarioId? }.
export function problemaDaGrade(d, { grades = [], modalities = [], professores = [] } = {})

// O que vai para stronix_grades, sem tenantId e sem os campos de quem gravou.
// Só chamar depois do problemaDaGrade.
export function gradeDoRascunho(d, { professores = [] } = {})

// { horarios, vagas } por semana, para a lista.
export function resumoDaGrade(grade)

// [{ modalidadeId, grades }], na ordem de `modalities`, cada grupo com as
// ativas antes das inativas e, dentro disso, por `order` e nome.
export function gradesPorModalidade(grades, modalities)
```

O que `problemaDaGrade` confere, nesta ordem, com a mensagem de cada um:

| Campo | Regra | Mensagem |
|---|---|---|
| `name` | não vazio | "Dê um nome à grade." |
| `name` | não repete outra grade (sem caixa e sem espaço nas pontas) | "Já existe uma grade com esse nome." |
| `modalidadeId` | está em `modalities` | "Escolha a modalidade." |
| `professorId` | está em `professores`, ativo, e tem a modalidade em `modalidadeIds` | "Escolha um professor dessa modalidade." |
| `horarios` | ao menos um | "Adicione ao menos um horário." |
| `horarios` | no máximo 200 | "A grade aceita até 200 horários." |
| horário | `diaSemana` de 1 a 7 e `inicio` em `HH:MM` válido | "Confira o dia e a hora do horário." |
| horário | `duracaoMin` de 10 a 240 | "A duração vai de 10 a 240 minutos." |
| horário | `vagas` de 1 a 50 | "As vagas vão de 1 a 50." |
| horário | `vagasExperimental` de 0 até as vagas | "As vagas de aula experimental não passam das vagas do horário." |
| `horarios` | dia e hora não se repetem na grade | "Há dois horários no mesmo dia e hora." |
| prazos | `checkinAbreDias` de 0 a 60; os três em minutos de 0 a 1440 | "Confira os prazos da grade." |

A unidade é opcional: `unitId` vazio grava `null`. O professor que a grade já tinha continua aceito mesmo inativo, quando o `professorId` não mudou em relação a `d.professorIdOriginal`, para a grade antiga poder ser editada.

`gradeDoRascunho` devolve `{ name, modalidadeId, unitId, professorId, professorName, ativo, order, prazos, horarios }`, com os horários ordenados, os números como número e o `id` de cada horário mantido.

- [ ] **Passo 1: escrever `grades.test.js`, falhando.** Casos:
  - a grade nova rascunha os prazos padrão e nenhum horário;
  - o rascunho de uma grade gravada traz os números como texto e guarda o `professorIdOriginal`;
  - `gerarHorarios` com segunda a sexta, das 06:00 às 12:00, de hora em hora, dá 30 linhas, e a última começa às 11:00;
  - `gerarHorarios` não repete dia e hora que já existem e não gera nada com `de` depois de `ate` ou com intervalo zero;
  - cada linha gerada tem id diferente, no formato `h_` mais 8 caracteres;
  - `problemaDaGrade` diz cada problema da tabela, na ordem, e o do horário leva o `horarioId`;
  - professor de outra modalidade é recusado, e o professor inativo que a grade já tinha passa;
  - `gradeDoRascunho` mantém os ids, ordena por dia e hora, grava `unitId: null` sem unidade e copia o nome do professor;
  - `resumoDaGrade` soma os horários e as vagas: 55 horários de 4 vagas dão `{ horarios: 55, vagas: 220 }`;
  - `gradesPorModalidade` segue a ordem das modalidades, põe as inativas por último e deixa de fora a modalidade sem grade.
- [ ] **Passo 2:** `npx vitest run src/lib/__tests__/grades.test.js`. Esperado: falha, o módulo não existe.
- [ ] **Passo 3: escrever `grades.js`.**
- [ ] **Passo 4:** rodar de novo. Esperado: passa.
- [ ] **Passo 5: commit.** `feat: conta da grade de horários`

---

### Tarefa 4: permissão, endereço e menu

**Arquivos:** `src/lib/acesso.js`, `src/lib/perfis.js`, `src/lib/routes.js`, `src/lib/tenantSlug.js`, `src/lib/sidebarNav.js` e os testes `acesso.test.js`, `perfisSection.behavior.test.js`, `routes.permissoes.test.js`, `tenantSlug.test.js`, `sidebarNav.test.js`.

Em `acesso.js`:

```js
// em ACTIONS, depois de FALTOSOS_IMPORTAR
AGENDA_GRADE: 'agenda.grade',

// em AREAS, depois de 'carreira'
area('agenda', 'Agenda', [], [A.AGENDA_GRADE]),

// em SO_DO_GESTOR
A.AGENDA_GRADE,
```

Em `perfis.js`, o nome em `NOMES_DAS_PERMISSOES`: `'agenda.grade': 'Montar a grade de horários'`. Conferir no arquivo se a área precisa de mais algum texto, porque o `perfisSection.behavior.test.js` cobra nome para toda permissão do catálogo.

Em `routes.js`, em `SCREENS`, depois de `rotinas`:

```js
// A grade de horários (spec 2026-12-03-agendas), só com o Stronix 2.0.
gradeHorarios: tela(['grade-de-horarios'], 'Grade de horários', { modulo: MODULES.FALTOSOS, perm: ACTIONS.AGENDA_GRADE }),
```

Em `tenantSlug.js`, `'grade-de-horarios'` em `RESERVED_TENANT_SLUGS`. Já entram também `'agenda'` e `'ocupacao'`, que são os endereços do PR 2: reservar agora evita que uma academia nova pegue um deles antes.

Em `sidebarNav.js`: `gradeHorarios: tela('gradeHorarios'),`.

O professor não abre a tela, porque ela não está em `PROFESSOR_SCREENS`. O perfil personalizado que já existe numa academia não ganha a permissão sozinho: o gestor marca na tela de perfis.

- [ ] **Passo 1: ajustar os testes, falhando.**
  - `acesso.test.js`: `'agenda.grade'` na lista `SO_DO_GESTOR` do teste; o gestor pode, o consultor de fábrica e o professor não.
  - `perfisSection.behavior.test.js`: continua exigindo nome para toda permissão (quebra até o passo 3).
  - `routes.permissoes.test.js`: sem o módulo, ninguém abre `gradeHorarios`; com o módulo, o gestor abre, o consultor de fábrica recebe o aviso "Essa tela não está liberada para o seu acesso." e o consultor com `agenda.grade` na cópia do perfil abre; `hrefFor('acad', 'gradeHorarios')` dá `/acad/grade-de-horarios` e o `parseAppPath` lê de volta.
  - `tenantSlug.test.js`: já cobra o primeiro segmento de toda tela; acrescentar `agenda` e `ocupacao` como reservados.
  - `sidebarNav.test.js`: `gradeHorarios: false` nos três mapas base e `true` para o gestor com o módulo.
- [ ] **Passo 2:** `npx vitest run src/lib/__tests__/acesso.test.js src/lib/__tests__/perfisSection.behavior.test.js src/lib/__tests__/routes.permissoes.test.js src/lib/__tests__/tenantSlug.test.js src/lib/__tests__/sidebarNav.test.js`. Esperado: falham os casos novos.
- [ ] **Passo 3: fazer as cinco mudanças.**
- [ ] **Passo 4:** rodar de novo, mais `npx vitest run src/lib/__tests__/routes` e `src/lib/__tests__/perfis`. Esperado: passa. Se outro teste de rotas enumerar as telas, acrescentar a nova.
- [ ] **Passo 5: commit.** `feat: permissão e endereço da grade de horários`

---

### Tarefa 5: gravação, leitura e regra do Firestore

**Arquivos:** `src/lib/firebase.js`, criar `src/lib/agenda/gradesWrites.js`, `src/hooks/useGrades.js` e `src/lib/__tests__/gradesRules.test.js`, e modificar `firestore.rules`.

Em `firebase.js`: `export const GRADES_PATH = 'stronix_grades';`, com um comentário de uma linha apontando a spec.

`gradesWrites.js`:

```js
// O documento inteiro a cada gravação (setDoc sem merge), com exatamente as
// chaves que a regra de stronix_grades aceita (gradesRules.test.js).
export async function salvarGrade({ db, id = null, payload, grades = [], appUser })
// id null cria: doc(colecao) com id automático, e order = maior order + 1.
// Devolve o id.
export const excluirGrade = (db, id) => deleteDoc(...)
```

O documento gravado:

```js
{
  tenantId: appId,
  name, modalidadeId, unitId, professorId, professorName, ativo, order,
  prazos: { checkinAbreDias, checkinFechaMin, cancelaAteMin, filaFechaMin },
  horarios: [{ id, diaSemana, inicio, duracaoMin, vagas, vagasExperimental }],
  atualizadoPorId: appUser?.id ?? null,
  atualizadoEm: serverTimestamp(),
}
```

Na edição, o `order` é o que a grade já tinha.

`useGrades({ db, active })`, no molde do `useMetasDoMes`: assina a coleção, devolve `{ grades, erro }`, com `grades` null enquanto carrega, e guarda a academia na chave do estado, porque o "Acessar como" troca de academia sem desmontar.

O bloco das regras, depois do de `stronix_planos`:

```
// Grades de horários (spec 2026-12-03-agendas), só com o Stronix 2.0. Quem lê
// é da academia, o professor também, porque a Agenda é de todos. Só quem tem
// a grade grava, sempre o documento inteiro (src/lib/agenda/gradesWrites.js),
// com exatamente as chaves que o gradesRules.test.js compara.
match /artifacts/{appId}/public/data/stronix_grades/{id} {
  allow read: if inTenant(appId) && tenantActive(appId)
    && hasModule(appId, 'faltosos');
  allow create, update: if pode(appId, ['agenda.grade']) && inTenant(appId) && tenantActive(appId)
    && hasModule(appId, 'faltosos')
    && request.resource.data.keys().hasOnly(['tenantId', 'name', 'modalidadeId', 'unitId', 'professorId', 'professorName', 'ativo', 'order', 'prazos', 'horarios', 'atualizadoPorId', 'atualizadoEm'])
    && request.resource.data.keys().hasAll(['tenantId', 'name', 'modalidadeId', 'unitId', 'professorId', 'professorName', 'ativo', 'order', 'prazos', 'horarios', 'atualizadoPorId', 'atualizadoEm'])
    && request.resource.data.tenantId == appId
    && request.resource.data.name is string
    && request.resource.data.name.size() > 0 && request.resource.data.name.size() <= 80
    && request.resource.data.ativo is bool
    && request.resource.data.prazos is map
    && request.resource.data.horarios is list
    && request.resource.data.horarios.size() <= 200
    && request.resource.data.atualizadoEm == request.time;
  allow delete: if pode(appId, ['agenda.grade']) && inTenant(appId) && tenantActive(appId)
    && hasModule(appId, 'faltosos');
}
```

A regra não confere o conteúdo de cada horário, porque as regras não percorrem lista. Quem confere é o `problemaDaGrade`, e quem grava é o gestor.

- [ ] **Passo 1: escrever `gradesRules.test.js`, falhando**, no molde do `metasRules.test.js` (Firestore falso com `vi.mock`, e o `firestore.rules` lido como texto). Casos:
  - as chaves que o `salvarGrade` grava são as do `hasOnly` e as do `hasAll` da regra;
  - o documento leva a academia e a hora do servidor;
  - criar dá `order` igual ao maior mais um, e editar mantém o `order` e o id;
  - o bloco cita `pode(appId, ['agenda.grade'])` na gravação e na exclusão, e `hasModule(appId, 'faltosos')` nas três permissões;
  - a leitura não tem `isProfessor`.
- [ ] **Passo 2:** `npx vitest run src/lib/__tests__/gradesRules.test.js`. Esperado: falha.
- [ ] **Passo 3: escrever o `GRADES_PATH`, o `gradesWrites.js`, o `useGrades.js` e o bloco das regras.**
- [ ] **Passo 4:** rodar o teste, mais `npx vitest run src/lib/__tests__/modules.test.js src/lib/__tests__/perfisRegrasAcoes.test.js` (os dois leem o `firestore.rules`). Esperado: passa.
- [ ] **Passo 5: commit.** `feat: gravação, leitura e regra da grade de horários`

**A regra só é publicada no console com o OK do Johnny, antes do merge** (tarefa 8).

---

### Tarefa 6: o bloco Agenda na gaveta do contrato

Só começa com o mockup aprovado.

**Arquivos:** `src/views/settings/contratos/ContratoGaveta.jsx`, `src/views/settings/contratos/ContratosSection.jsx` (só se o mockup mostrar a agenda na tabela) e `src/lib/__tests__/contratosSection.behavior.test.js`.

Em `CamposContrato`, um `Bloco titulo="Agenda"` depois de "Modalidades", com uma linha por modalidade marcada, na ordem de `modalities`:

- **Aulas por semana:** campo numérico (`Numero`, que já existe no arquivo), de 1 a 14. Em branco mostra a dica "Em branco é livre, sem agenda.".
- Com número: a chave **O aluno agenda pelo app** (`Chave`), com a dica "Vale quando o app do aluno tiver a aba Aulas.", o campo **Reposições** (0 a 99) e o **período**, um grupo de rádio sobre o `RadioGroup` do shadcn com "Por semana", "Por mês" e "No contrato inteiro".
- Sem modalidade marcada, o bloco diz "Marque uma modalidade para definir a agenda.".

O estado é o `d.agenda` do rascunho. Marcar uma modalidade em "Modalidades" cria a entrada em branco dela (`rascunhoDaAgenda` de um plano vazio dá o formato), e desmarcar não apaga a entrada, para o número voltar se a pessoa marcar de novo sem salvar. O problema da agenda (`problema.field === 'agenda'`) aparece embaixo da linha da modalidade `problema.modalidadeId`, com o campo em `aria-invalid`.

Cada campo tem rótulo próprio com o nome da modalidade, para o leitor de tela e para os testes: "Aulas por semana de Pilates", "Reposições de Pilates", "Período das reposições de Pilates", "O aluno agenda Pilates pelo app".

- [ ] **Passo 1: acrescentar os casos em `contratosSection.behavior.test.js`, falhando:**
  - abrir um contrato com pilates e musculação mostra duas linhas no bloco Agenda;
  - digitar 2 em "Aulas por semana de Pilates" mostra as reposições e o período, e salvar grava `agenda` com pilates em 2 e musculação com `aulasSemana: null`;
  - 15 aulas mostra a mensagem do problema na linha do pilates e não grava;
  - marcar uma modalidade nova cria a linha dela;
  - o contrato já gravado com agenda abre com os valores.
- [ ] **Passo 2:** rodar o arquivo. Esperado: os casos novos falham.
- [ ] **Passo 3: escrever o bloco, no desenho do mockup.**
- [ ] **Passo 4:** rodar de novo. Esperado: passa.
- [ ] **Passo 5: commit.** `feat: bloco Agenda na gaveta do contrato`

---

### Tarefa 7: a tela Grade de horários

Só começa com o mockup aprovado.

**Arquivos:** criar `src/views/agenda/GradeHorariosView.jsx`, `src/views/agenda/GradeGaveta.jsx` e `src/lib/__tests__/gradeHorarios.behavior.test.js`. Modificar `src/App.jsx`.

**`GradeHorariosView`** recebe `{ db, appUser, modalities, units, professores, listenersActive }`.
- Lê as grades com `useGrades({ db, active: listenersActive })`.
- Carregando, mostra o esqueleto do app. Com erro, "Não deu para carregar as grades." e o botão Tentar de novo (que remonta o hook por uma chave de estado).
- Vazio: "Nenhuma grade ainda. Monte a primeira para definir os horários das aulas." e o botão Nova grade.
- Sem modalidade cadastrada: "Cadastre uma modalidade antes de montar a grade.", com o link para `/configuracoes/modalidades` (`AppLink`), e sem o botão Nova grade.
- A lista vem de `gradesPorModalidade`: um grupo por modalidade, e em cada grade o nome, o professor (o do cadastro ou a cópia), a unidade quando há mais de uma, o resumo ("55 horários, 220 vagas por semana") e a etiqueta "Inativa". A linha inteira é um botão que abre a gaveta.

**`GradeGaveta`**, sobre o `Sheet`, como a `ContratoGaveta` (reaproveitar `Bloco`, `Campo` e `SettingsBtn`, que ela já exporta ou importa):
- Nome, modalidade (chips), professor (só os de `professorsForModality` para a modalidade escolhida; trocar de modalidade limpa o professor que não a tem), unidade (só aparece com mais de uma unidade; com uma só, ela é gravada sem perguntar).
- **Horários:** a lista agrupada por dia, cada linha com hora, duração, vagas, vagas de aula experimental e o botão de tirar. "Adicionar horário" põe uma linha em branco no dia escolhido. **"Adicionar vários"** abre os campos dias da semana, das, até, a cada (minutos), duração, vagas e vagas experimentais, e o botão "Gerar" acrescenta o que `gerarHorarios` devolve, com a frase "30 horários gerados." numa região `role="status"`.
- A nota da vaga experimental: "Vale quando a aula experimental passar a usar a grade.".
- **Prazos:** os quatro campos, com os padrões, e uma frase de exemplo embaixo ("O aluno marca a partir de 3 dias antes e até 5 minutos antes da aula.").
- **Ativa** (chave).
- Rodapé: o problema do `problemaDaGrade` numa região `role="status"`, Salvar e, na grade que já existe, Excluir, com a confirmação do navegador (`window.confirm('Excluir a grade "Pilates manhã"?')`), como a `ContratoGaveta` faz. O app não tem o primitivo `AlertDialog`, e este PR não o acrescenta.
- Salvar: `problemaDaGrade` e, sem problema, `salvarGrade` com o `gradeDoRascunho`. Sucesso fecha e mostra o toast "Grade salva.". Falha deixa a gaveta aberta e mostra "Não deu para salvar. Tente de novo.". O Salvar fica desligado durante a gravação.
- Fechar com alteração pede confirmação, no molde do Novo lead ("Descartar as alterações?").
- A gaveta e o fundo usam o mesmo `z-` da `ContratoGaveta`.

**`App.jsx`:**
- o item no bloco Administração, acima de Rotinas: `{nav.gradeHorarios && <SidebarItem icon={<CalendarClock className="w-[18px] h-[18px]" />} label="Grade de horários" href={menuHref('gradeHorarios')} onNavigate={closeDrawer} active={activeTab === 'gradeHorarios'} />}`;
- a condição que mostra o bloco Administração ganha `nav.gradeHorarios`;
- o título do topo: `{activeTab === 'gradeHorarios' && 'Grade de horários'}`;
- a montagem: `{activeTab === 'gradeHorarios' && <GradeHorariosView db={db} appUser={appUser} modalities={modalities} units={units} professores={professores} listenersActive={listenersActive} key={sessionTenant} />}`, com a `key` numa linha própria, como a do Financeiro, por causa da varredura do `filtrosNoEndereco`.

- [ ] **Passo 1: escrever `gradeHorarios.behavior.test.js`, falhando**, em jsdom, com o `firebase/firestore` falso no molde do `contratosSection.behavior.test.js` e dentro de um `MemoryRouter`. Casos:
  - sem grade, mostra o vazio e o Nova grade; sem modalidade, mostra o aviso com o link e esconde o botão;
  - a lista agrupa por modalidade e mostra o resumo e a etiqueta Inativa;
  - Nova grade abre a gaveta com os prazos padrão;
  - o professor oferecido é só o da modalidade escolhida, e trocar de modalidade limpa o professor que não a tem;
  - "Adicionar vários" com segunda a sexta, 06:00 às 12:00, a cada 60 minutos, gera 30 linhas e anuncia "30 horários gerados.";
  - salvar sem nome mostra "Dê um nome à grade." e não grava;
  - salvar a grade válida chama a gravação com as doze chaves e fecha;
  - abrir uma grade gravada, mudar as vagas de um horário e salvar mantém o id do horário;
  - Excluir pede confirmação e apaga;
  - fechar com alteração pergunta antes.
- [ ] **Passo 2:** rodar o arquivo. Esperado: falha, os componentes não existem.
- [ ] **Passo 3: escrever a view e a gaveta, no desenho do mockup, e ligar no `App.jsx`.**
- [ ] **Passo 4:** rodar o arquivo, mais `npx vitest run src/lib/__tests__/professorShell.test.js src/lib/__tests__/filtrosNoEndereco.sweep.test.js src/lib/__tests__/anelDeFoco.test.js src/lib/__tests__/fundoDaPagina.test.js`. Esperado: passa. Se o `professorShell.test.js` enumerar os itens do menu, acrescentar o novo.
- [ ] **Passo 5: commit.** `feat: tela Grade de horários`

---

### Tarefa 8: conferir na tela, documentação, verificação e regra

- [ ] **Conferir na tela**, no ambiente local com Firestore falso que os outros PRs usaram (ver `docs/setup.md`), no claro e no escuro, a 1280 e a 375 px: a lista, a gaveta com 55 horários, o "Adicionar vários", o bloco Agenda com três modalidades e o menu recolhido. Nunca com conta real: sem `.env.local` o front aponta para o Firebase de produção.
- [ ] **`CLAUDE.md` do Stronilead:** a seção "Agendas", com o que este PR entrega e as regras que não podem ser quebradas: o id do horário não muda; o plano grava uma entrada de agenda para cada modalidade; contrato sem a chave `agendaRegra` segue o plano de hoje e contrato com `{}` não tem agenda; o documento da grade é gravado inteiro, com as chaves do `gradesRules.test.js`; a permissão `agenda.grade`.
- [ ] **Verificação completa:** `npm run lint && npm test && npm run verificar:sentry && npm run build`. Esperado: tudo verde.
- [ ] **Commit** da documentação: `docs: Agendas, PR 1, no CLAUDE.md`.
- [ ] **Abrir o PR** só quando o Johnny pedir. No corpo: o que entra, o que fica para os PRs 2 a 4, e o aviso de que a regra de `stronix_grades` precisa ser publicada antes do merge.
- [ ] **Publicar a regra do Firestore, com o OK do Johnny, antes do merge**, anotando o ruleset novo e o anterior, para a volta.
- [ ] **Sugerir de 3 a 8 ciclos de code review**, com o motivo e um prompt pronto para cada um, como pede o `AGENTS.md`.

---

## Autorrevisão

**Cobertura da spec.**

| Spec | Onde |
|---|---|
| Seção 1, item Grade de horários, só o gestor | tarefas 4 e 7 |
| Seção 1, Agenda e Ocupação | PR 2 (os dois endereços já ficam reservados) |
| Seção 2, a grade e os campos | tarefas 3 e 7 |
| Seção 2, "Adicionar vários" | tarefas 3 e 7 |
| Seção 2, tirar horário com aluno, diminuir vagas, trocar professor nas aulas | PR 2, porque dependem do horário fixo e da aula gravada (decisão 8) |
| Seção 3, o bloco Agenda e a cópia em `agendaRegra` | tarefas 1, 2 e 6 |
| Seção 3, contrato sem a cópia segue o plano | tarefa 1 (`agendaDoContrato`); a tela que diz "Este contrato não tem regra de agenda" é do PR 2, com a aba Aulas |
| Seção 12, `stronix_grades` | tarefas 3 e 5 |
| Seção 13, regra de `stronix_grades` | tarefa 5 |
| Seção 14, testes das contas, das gravações, das regras e da academia sem o módulo | tarefas 1 a 7 |

**Diferenças em relação à spec, todas pequenas:**
- o documento da grade leva `tenantId`, `atualizadoPorId` e `atualizadoEm`, que a spec não lista, no molde das Metas;
- a spec diz "grava só o gestor", e aqui é quem tem a permissão `agenda.grade`, que de fábrica é só o gestor.

**Nomes.** `regraDeAgenda`, `agendaDoContrato`, `rascunhoDaAgenda`, `problemaDaAgenda`, `agendaDoRascunho` e `agendaTexto` na regra; `rascunhoDaGrade`, `gerarHorarios`, `problemaDaGrade`, `gradeDoRascunho`, `resumoDaGrade` e `gradesPorModalidade` na grade; `salvarGrade` e `excluirGrade` na gravação; `useGrades` na leitura; `gradeHorarios` como id da tela, do menu e do `activeTab`. Os mesmos nomes valem em todas as tarefas.

**O que este plano não confere.** O ambiente local com Firestore falso foi usado nos outros PRs, mas o caminho exato dele não foi relido aqui. Também não foi lido se a tela de perfis precisa de mais que o nome da permissão para mostrar a área nova, nem se algum teste de rotas fora dos citados enumera as telas: os passos 4 das tarefas 4 e 7 mandam rodar a pasta inteira por isso.

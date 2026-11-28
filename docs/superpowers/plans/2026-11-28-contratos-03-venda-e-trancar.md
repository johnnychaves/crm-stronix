# Contratos, PR 3: a venda copia a regra e o Trancar a respeita

> **Para quem executa:** OBRIGATÓRIO usar superpowers:subagent-driven-development (recomendado) ou superpowers:executing-plans. Os passos usam checkbox (`- [ ]`).

**Objetivo:** com o Stronix 2.0, o contrato vendido leva a regra de trancamento do plano (`trancamentoRegra`), a venda mostra se o plano parcela no cartão, e o Trancar da ficha respeita a regra: mostra o que resta, barra no limite (o gestor passa com motivo), some quando o contrato não tranca, avisa no card e registra no Reativar quando passou do limite. O contrato sem regra tranca sem limite, como hoje.

**Arquitetura:** a conta mora em `src/lib/contratosRegras.js` (`regraDoContrato`, `trancamentoDisponivel` e os textos), pura. A venda põe a regra no `contractExtra` do `commitMatricula`, o gancho que o `ContractModal` já usa para o desconto. O `ContractOutcomeModal` lê a conta no Trancar e no Reativar. O card (`ContractsTab` e `ContractHeroCard`) tira o Trancar pelo `heroActionsOf` e mostra o aviso embaixo da contagem.

**Stack:** React 19, Vitest (jsdom nos testes dos modais).

**Spec:** `docs/superpowers/specs/2026-11-28-contratos-e-configuracoes-design.md`, seções 4 e 5.

**Regras do Firestore:** não mudam. `stronix_contratos` aceita qualquer campo no create e no update (a regra confere o tenant, o professor e o `consultantAuthUid`), então gravar `trancamentoRegra` não pede publicação.

**Decisões deste plano** (a spec não fixa; o Johnny pode mudar):
- **Dias usados:** a conta que o Reativar já grava, `pausedDaysTotal` mais `daysBetween(pausedAt, início do dia de hoje)` da pausa aberta, a mesma da contagem "Trancado há" do card. O trancado alcançado pela renovação, que o Operacional fecha no início dela, continua contando até hoje, como o Reativar conta.
- **Vezes usadas:** o tamanho do `pauseHistory`, mais 1 com o contrato trancado. A pausa antiga refeita (`reconstructedPauseOf`) não entra, porque só os contratos vendidos depois deste PR têm a regra.
- **O limite barra o trancar quando não sobra dia ou não sobra vez.** Com dia sobrando, a pausa pode passar dele, e o card e o Reativar avisam.
- **A regra só é copiada com o módulo.** Sem ele, o contrato vendido não leva `trancamentoRegra`, e o aviso do parcelamento não aparece.
- **O aviso do parcelamento** fica na frase de apoio da seção "Valor e desconto", no lugar de "Dê um desconto se foi combinado.", para a linha não ganhar altura no modal.
- **O motivo do gestor** vai para a linha do tempo como "Acima do limite de trancamento: <motivo>.", depois do texto de sempre. O `contractEventOf` lê o plano até o " — " e não muda.

---

## Mapa dos arquivos

| Arquivo | O que muda |
|---|---|
| `src/lib/contratosRegras.js` | `regraDoContrato`, `trancamentoDisponivel`, `restaTrancamentoTexto`, `avisoDoTrancado`, `passouDoLimiteNaReativacao` e `parcelasAvisoTexto` |
| `src/lib/__tests__/contratosRegras.test.js` | os casos das contas novas |
| `src/lib/contractsTab.js` | `heroActionsOf` recebe `podeTrancar` |
| `src/components/profile/contracts/ContractsTab.jsx` e `ContractHeroCard.jsx` | o Trancar some com `permite: false`, e o aviso do trancado aparece embaixo da contagem |
| `src/modals/ContractModal.jsx` | `trancamentoRegra` no `contractExtra` e o aviso do parcelamento, com o módulo |
| `src/modals/ContractOutcomeModal.jsx` | o que resta, o limite com o gestor passando com motivo, o "não tranca", e o Reativar que passou do limite |
| `src/lib/__tests__/contratosVenda.behavior.test.js` (novo) | o `ContractModal` com e sem o módulo |
| `src/lib/__tests__/contratosTrancar.behavior.test.js` (novo) | o `ContractOutcomeModal`: consultor barrado, gestor com motivo, "não tranca", o que resta e o Reativar |
| `src/lib/__tests__/contractsTab.test.js` ou o teste do `heroActionsOf` | o Trancar some com `permite: false` |
| `src/lib/__tests__/timeline.test.js` | os textos novos passam pelo `contractEventOf` sem mudar o tipo |
| `CLAUDE.md` | a seção "Aba Contratos da ficha" e a tela Contratos |

O código completo fica no commit deste PR. Abaixo vai o contrato de cada parte e os casos de teste.

---

### Tarefa 1: as contas

**Arquivos:** `src/lib/contratosRegras.js` e o teste.

- [ ] **Passo 1: testes que falham.**
  - **`regraDoContrato(contrato)`:** lê o `trancamentoRegra` do contrato pela mesma regra do `regraDeTrancamento`. Ausente dá `{ permite: true, maxDias: null, maxVezes: null }`.
  - **`trancamentoDisponivel(contrato, agora)`** devolve `{ regra, diasUsados, vezesUsadas, diasRestantes, vezesRestantes, passouDias, pode, motivo }`:
    - sem regra, pode sempre, e os restantes são `null`;
    - os dias usados somam o `pausedDaysTotal` e os dias da pausa aberta, contados até o início do dia de hoje;
    - as vezes usadas são o `pauseHistory` mais 1 com o contrato trancado;
    - `permite: false` dá `pode: false` com "Este contrato não permite trancamento.";
    - sem dia sobrando, "Este contrato já usou os 90 dias de trancamento.";
    - sem vez sobrando, "Este contrato já usou as 2 vezes de trancamento." (com 1, "Este contrato já usou a vez de trancamento.");
    - `passouDias` é quanto os dias usados passam do limite.
  - **`restaTrancamentoTexto(disponivel)`:**
    - "Restam 60 dias e 1 vez de trancamento.", "Resta 1 dia de trancamento." e "Restam 2 vezes de trancamento.";
    - sem limite, `null`.
  - **`avisoDoTrancado(disponivel)`:**
    - com dia sobrando: `{ texto: 'Restam N dias de trancamento', alerta: false }`;
    - no dia do limite: "Chega ao limite de trancamento hoje";
    - depois do limite: `{ texto: 'Passou do limite de trancamento há N dias', alerta: true }`;
    - sem limite de dias, `null`.
  - **`passouDoLimiteNaReativacao(contrato, diasParados)`:** quanto o total depois de reativar passa do limite (0 sem regra ou sem passar). O texto é "Passou N dias do limite de trancamento." (com 1, "1 dia").
  - **`parcelasAvisoTexto(plano)`:** "Pode parcelar em até 12x no cartão" ou "Só à vista".
- [ ] **Passo 2:** rodar e conferir que falha.
- [ ] **Passo 3:** implementar. O arquivo passa a importar também `./dates.js` (`daysBetween`, `getSafeDateOrNull`, `startOfLocalDay`), que não importa nada.
- [ ] **Passo 4:** o teste passa.

### Tarefa 2: a venda copia a regra

**Arquivos:** `src/modals/ContractModal.jsx` e `src/lib/__tests__/contratosVenda.behavior.test.js` (novo, no molde do `contractModal.test.js`, com o `commitMatricula` trocado por um dublê).

- [ ] **Passo 1: teste que falha.**
  - **Com o módulo:**
    - a matrícula de um plano com `trancamento: { permite: true, maxDias: 90, maxVezes: 2 }` grava `contractExtra.trancamentoRegra` igual a ele;
    - a renovação grava a regra do plano escolhido nela;
    - o plano sem o campo grava `{ permite: true, maxDias: null, maxVezes: null }`;
    - a seção diz "Pode parcelar em até 12x no cartão" ou "Só à vista".
  - **Sem o módulo:** o `contractExtra` não tem `trancamentoRegra`, e a frase é a de hoje.
- [ ] **Passo 2:** implementar. `const stronix2 = hasModule(appUser?.tenantModules, MODULES.FALTOSOS)`. No `contractExtra`, `...(stronix2 && plan ? { trancamentoRegra: regraDeTrancamento(plan) } : {})`. Na frase de apoio do "Valor e desconto", com o módulo, `Tabela de R$ X. <parcelasAvisoTexto(plan)>.`
- [ ] **Passo 3:** o teste novo e o `contractModal.test.js` passam.

### Tarefa 3: o Trancar e o Reativar

**Arquivos:** `src/modals/ContractOutcomeModal.jsx` e `src/lib/__tests__/contratosTrancar.behavior.test.js` (novo, no molde do `contractOutcomeModal.test.js`).

- [ ] **Passo 1: teste que falha.**
  - **O que resta:** o contrato com a regra de 90 dias e 2 vezes, uma pausa de 30 dias no histórico, mostra "Restam 60 dias e 1 vez de trancamento.".
  - **Consultor barrado no limite:**
    - vê "Este contrato já usou as 2 vezes de trancamento." e o botão fica desligado;
    - não aparece o campo de motivo;
    - nada é gravado.
  - **Gestor no limite:**
    - vê o mesmo aviso e o campo "Motivo para passar do limite";
    - sem motivo, o botão fica desligado;
    - com motivo, grava, e o texto da linha do tempo termina com "Acima do limite de trancamento: <motivo>.".
  - **`permite: false`:** recusa para todos, gestor incluído, com "Este contrato não permite trancamento.", sem campo de motivo e com o botão desligado.
  - **Sem regra:** o trancar é o de hoje, sem aviso.
  - **Reativar:** nunca bloqueia. Quando o total passa do limite, a prévia e o texto gravado terminam com "Passou N dias do limite de trancamento.". O `contractEventOf` do texto dá `reativacao`.
- [ ] **Passo 2:** implementar no modal:
  - `const disp = action === 'trancar' ? trancamentoDisponivel(contract, new Date()) : null`;
  - o aviso fica numa linha âmbar acima da prévia, e o "o que resta" fica numa linha neutra;
  - o gestor (`isGestor(appUser)`) vê o campo de motivo só quando `permite` é verdadeiro;
  - o confirmar fica desligado quando barrado sem motivo, e o `handleConfirm` confere de novo;
  - no Reativar, `passouDoLimiteNaReativacao(contract, built.pausedDays)` acrescenta a frase ao `interactionText`.
- [ ] **Passo 3:** o teste novo e o `contractOutcomeModal.test.js` passam.

### Tarefa 4: o card

**Arquivos:** `src/lib/contractsTab.js`, `ContractsTab.jsx`, `ContractHeroCard.jsx` e o teste do `heroActionsOf`.

- [ ] **Passo 1:** teste do `heroActionsOf({ status, hasNext, podeTrancar: false })`: sem 'trancar' nas ações, com e sem próximo.
- [ ] **Passo 2:** implementar.
  - `heroActionsOf` filtra o 'trancar' quando `podeTrancar` é falso.
  - O `ContractsTab` passa `podeTrancar: regraDoContrato(hero).permite` e o `aviso` (`avisoDoTrancado(trancamentoDisponivel(hero, now))`, só com o hero trancado).
  - O `ContractHeroCard` desenha o aviso embaixo da linha "desde DD/MM", em âmbar (`text-amber-700 dark:text-amber-300`) quando `alerta`.
- [ ] **Passo 3:** os testes da aba Contratos passam.

### Tarefa 5: linha do tempo, tela, documentação e commit

- [ ] **Passo 1:** no `timeline.test.js`, o texto do trancamento com o motivo do gestor e o da reativação que passou do limite dão `trancamento` e `reativacao`, com o plano de sempre.
- [ ] **Passo 2:** conferir no harness local, montando o `ContractOutcomeModal` com um contrato de regra, como consultor e como gestor, no claro e no escuro.
- [ ] **Passo 3:** no `CLAUDE.md`, na seção "Aba Contratos da ficha", um item sobre a regra de trancamento:
  - a cópia na venda, com o módulo;
  - a conta de dias e vezes;
  - o barrado e o gestor com motivo;
  - o "não tranca";
  - o aviso do card e a frase do Reativar.

  Na tela Contratos, tirar o "O PR 3 faz…".
- [ ] **Passo 4:** `npm run lint && npm test && npm run verificar:sentry && npm run build`, tudo verde.
- [ ] **Passo 5:** commit na branch `claude/contratos-pr3-venda-trancar`, com os arquivos pelo nome e a mensagem `feat: venda copia a regra de trancamento e o Trancar a respeita (Stronix 2.0)`.

## Autorrevisão

- **Seção 4 da spec:**
  - a cópia de `trancamentoRegra` na venda e na renovação (Tarefa 2);
  - o aviso do parcelamento, sem gravar pagamento (Tarefa 2);
  - o contrato sem regra tranca sem limite (Tarefas 1 e 3).
- **Seção 5 da spec:**
  - a conta (Tarefa 1);
  - a prévia do que resta, o consultor barrado e o gestor com motivo na linha do tempo (Tarefa 3);
  - `permite: false` sem o Trancar no card e recusado para todos (Tarefas 3 e 4);
  - o aviso do card enquanto trancado, em âmbar depois do limite (Tarefa 4);
  - o Reativar que nunca bloqueia e registra quanto passou, lido pelo `contractEventOf` sem mudar o tipo (Tarefas 3 e 5);
  - o professor não muda.
- **Testes da seção 6:** os do `ContractOutcomeModal` (Tarefa 3) e o do `ContractModal` (Tarefa 2).
- **Nomes que se repetem entre as tarefas:** `regraDoContrato`, `trancamentoDisponivel`, `restaTrancamentoTexto`, `avisoDoTrancado`, `passouDoLimiteNaReativacao`, `parcelasAvisoTexto` e `podeTrancar`.

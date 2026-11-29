# Financeiro do cliente, PR 1: dados, venda e aba só de leitura

> **Para quem executa:** OBRIGATÓRIO usar superpowers:subagent-driven-development (recomendado) ou superpowers:executing-plans. Os passos usam checkbox (`- [ ]`).

**Objetivo:** com o Stronix 2.0, a venda gera os títulos do contrato no mesmo lote do contrato, com a parte Pagamento (parcelar ou não), o contrato guarda `parcelasRegra`, e a ficha ganha a aba Financeiro, só para leitura.

**Arquitetura:**
- **Conta:** é pura, em `src/lib/financeiro/titulos.js`, que só importa `api/_horarioDeBrasilia.js`.
- **Venda:** a parte Pagamento é o componente `src/components/financeiro/PagamentoVenda.jsx`. O `ContractModal` guarda o estado e manda os títulos ao `commitMatricula`, que os grava no lote.
- **Aba:** `src/components/profile/financeiro/FinanceiroTab.jsx` lê os títulos do lead pelo hook `useLeadTitulos`, no molde do `useLeadFreepasses`.
- **Regra do Firestore:** a coleção nova tem regra de leitura e criação, com o teste no molde do `rotinaRules.test.js`.

**Spec:** `docs/superpowers/specs/2026-11-29-financeiro-do-cliente-design.md`, seções 1, 2 e 4 (a parte só de leitura). Visão geral e decisões em `2026-11-29-financeiro-00-visao-geral.md`.

---

## Mapa dos arquivos

| Arquivo | O que muda |
|---|---|
| `src/lib/financeiro/titulos.js` (novo) | `FORMAS`, `STATUS_TITULO`, `hojeEmBrasilia`, `somarMeses`, `gerarParcelas`, `comEntrada`, `rotulosDasParcelas`, `conferirSoma`, `problemaDasParcelas`, `titulosDaVenda`, `situacaoDoTitulo` e `totaisDoCliente` |
| `src/lib/firebase.js` | `TITULOS_PATH = 'stronix_titulos'` |
| `src/lib/contractsWrites.js` | o `commitMatricula` recebe `titulos` e os grava no lote |
| `firestore.rules` | o bloco de `stronix_titulos` |
| `src/components/financeiro/PagamentoVenda.jsx` (novo) | a parte Pagamento da venda |
| `src/modals/ContractModal.jsx` | o estado do pagamento, `parcelasRegra` no `contractExtra`, os títulos no `commitMatricula` e o rodapé que pede a soma certa |
| `src/lib/contractModalView.js` | o `confirmBlockOf` recebe o problema das parcelas |
| `src/hooks/useLeadTitulos.js` (novo) | os títulos do lead, ao vivo |
| `src/components/profile/financeiro/FinanceiroTab.jsx` (novo) | os totais e uma tabela por contrato |
| `src/lib/routes.js` | `financeiro` em `FICHA_TABS` |
| `src/views/LeadProfileView.jsx` | a quinta aba, só com o módulo e para quem vende |
| testes | `titulos.test.js`, `titulosRules.test.js`, `pagamentoVenda.behavior.test.js`, `financeiroTab.behavior.test.js` e o `profileLinks.test.js` |
| `CLAUDE.md` | a seção nova "Financeiro do cliente" |

O código completo fica no commit do PR. Abaixo vão o contrato de cada parte e os casos de teste.

---

### Tarefa 1: a conta (`titulos.js`)

- [ ] **Passo 1: testes que falham** (`src/lib/__tests__/titulos.test.js`):
  - **`gerarParcelas({ totalCentavos: 298800, vezes: 11, primeiroVencimento: '2026-09-05' })`:**
    - 11 parcelas que somam 298800;
    - a primeira leva o resto dos centavos (27170 e as outras 27163);
    - vencimentos todo mês no mesmo dia.
  - **`somarMeses`:**
    - '2026-01-31' com 1 mês dá '2026-02-28';
    - com 2 meses dá '2026-03-31' (o dia original volta);
    - fevereiro de ano bissexto dá dia 29.
  - **`comEntrada(parcelas, totalCentavos, entradaCentavos)`:** a primeira passa a ser a entrada, e as outras dividem o resto em partes iguais, com o resto dos centavos na primeira delas. 298800 com entrada de 24900 em 11 dá 24900 mais 10 de 27390.
  - **`rotulosDasParcelas(n, entrada)`:**
    - sem entrada: "1 de 3", "2 de 3" e "3 de 3";
    - com entrada: "Entrada", "1 de 2" e "2 de 2";
    - com uma parcela só: "Parcela única".
  - **`conferirSoma(parcelas, total)`:** devolve `{ soma, diferenca, bate }`.
  - **`problemaDasParcelas(parcelas, total)`:**
    - parcela com valor zero ou sem data;
    - soma que não bate ("A soma das parcelas não bate com o valor do contrato.");
    - tudo certo dá `null`.
  - **`titulosDaVenda({ parcelar, parcelas, entrada, totalCentavos, inicio })`:**
    - sem parcelar: um título com o valor inteiro, vencendo no início, com rótulo "Parcela única";
    - parcelando: as parcelas com rótulo e `ordem`.
  - **`situacaoDoTitulo(titulo, hojeIso)`:** 'pago', 'cancelado', 'vencido' (aberto com vencimento antes de hoje) e 'aberto'.
  - **`hojeEmBrasilia(agora)`:** às 22h de Brasília (01h UTC do dia seguinte), ainda é o dia de Brasília.
  - **`totaisDoCliente(titulos, hojeIso)`:**
    - `aberto`: soma e quantidade, com os vencidos;
    - `vencido`: soma, quantidade e o vencimento mais antigo;
    - `pago`: soma e quantidade;
    - o cancelado não entra.
- [ ] **Passo 2:** rodar e conferir que falha.
- [ ] **Passo 3:** implementar.
- [ ] **Passo 4:** o teste passa.

### Tarefa 2: a gravação e a regra

- [ ] **Passo 1: o título gravado.** `commitMatricula({ …, titulos })` grava, no mesmo lote do contrato, um documento por título em `stronix_titulos`, com:
  - `tenantId` (o `appId`), `leadId` e `contratoId` (o id do contrato do lote);
  - `rotulo`, `ordem`, `valorCentavos` e `vencimento`;
  - `status: 'aberto'`;
  - `criadoPorId` e `criadoPorNome` (de quem vende) e `criadoEm` (o `serverTimestamp()`).

  Sem `titulos`, o lote é o de hoje.
- [ ] **Passo 2: a regra.**

```
match /artifacts/{appId}/public/data/stronix_titulos/{id} {
  allow read: if inTenant(appId) && tenantActive(appId) && hasModule(appId, 'faltosos') && !isProfessor(appId);
  allow create: if inTenant(appId) && tenantActive(appId) && hasModule(appId, 'faltosos') && !isProfessor(appId)
    && request.resource.data.keys().hasOnly([...as chaves do passo 1])
    && request.resource.data.keys().hasAll([...as mesmas])
    && request.resource.data.tenantId == appId
    && request.resource.data.status == 'aberto'
    && request.resource.data.valorCentavos is int && request.resource.data.valorCentavos > 0
    && request.resource.data.ordem is int
    && request.resource.data.vencimento is string && request.resource.data.vencimento.matches('[0-9]{4}-[0-9]{2}-[0-9]{2}')
    && request.resource.data.criadoEm == request.time;
  allow update, delete: if false;
}
```

- [ ] **Passo 3: o teste da regra** (`titulosRules.test.js`, no molde do `rotinaRules.test.js`). Ele chama o `commitMatricula` com o Firestore falso e confere quatro coisas:
  - o `hasOnly` e o `hasAll` da regra são as chaves que o app grava, sem repetir;
  - o status gravado é 'aberto';
  - o valor gravado é inteiro;
  - o `criadoEm` é o `serverTimestamp()`.

  Confere também que o update e o delete estão recusados.
- [ ] **Passo 4:** os testes do `commitMatricula` que já existem passam.

### Tarefa 3: a parte Pagamento da venda

- [ ] **Passo 1: teste de comportamento** (`pagamentoVenda.behavior.test.js`, jsdom, com o `commitMatricula` trocado por um dublê, no molde do `contratosVenda.behavior.test.js`).
  - **Com o módulo, sem parcelar:**
    - o plano que parcela mostra a chave Parcelar, e o "à vista" não mostra;
    - sem parcelar, a venda manda um título com o valor inteiro, vencendo no início, com `parcelasRegra` no `contractExtra`.
  - **Com o módulo, parcelando:**
    - a chave abre "Em quantas vezes" (de 2 até o limite) e o "Primeiro vencimento";
    - a tabela das parcelas tem a "Soma das parcelas" e "bate com o contrato";
    - trocar o valor da primeira parcela vira "Entrada" e redistribui as outras;
    - trocar outra parcela desfaz a soma, e o rodapé diz "A soma das parcelas não bate com o valor do contrato." com o Confirmar desligado;
    - confirmar manda as parcelas com rótulo, valor e vencimento.
  - **Sem o módulo:** a parte Pagamento não aparece, e o `commitMatricula` não recebe títulos.
- [ ] **Passo 2:** o `PagamentoVenda` recebe `{ totalCentavos, inicio, limite, estado, onEstado }`. O estado (`{ parcelar, vezes, primeiro, edicoes, entrada, chave }`) mora no `ContractModal`. As edições valem só enquanto o total, as vezes e o primeiro vencimento não mudam (a `chave`), e assim nada é acertado num efeito. Cada valor de parcela é um campo de texto que grava no blur ou no Enter.
- [ ] **Passo 3:** no `ContractModal`, com o módulo:
  - `parcelasRegra: parcelasNoCartao(plan)` no `contractExtra`;
  - `titulos` no `commitMatricula`;
  - `confirmBlockOf` com o `problemaDasParcelas`.

  Sem o módulo, nada muda, e o `contractModal.test.js` continua passando.

### Tarefa 4: a aba Financeiro, só para leitura

- [ ] **Passo 1: teste de comportamento** (`financeiroTab.behavior.test.js`):
  - **Totais:** Em aberto, Vencido (com "desde DD/MM") e Pago, com a quantidade de cada.
  - **Tabelas:** uma tabela por contrato, do mais novo para o mais antigo, com "Plano · R$ X em N parcelas".
  - **Situação de cada parcela:** em aberto (amarelo), paga (verde, "Paga em DD/MM · Pix"), vencida (vermelho, "Venceu há N dias") e cancelada (cinza).
  - **Sem título:** "Nenhuma parcela lançada. As vendas feitas antes do Financeiro não aparecem aqui."
- [ ] **Passo 2:** `useLeadTitulos({ db, leadId, active })`, no molde do `useLeadFreepasses`. Na ficha, `active` é o portão de ociosidade, o módulo, quem vende e a aba aberta.
- [ ] **Passo 3:** `financeiro: 'financeiro'` em `FICHA_TABS`. A aba fica depois de Contratos, só com o módulo e para quem vende (`isSeller`), e o `activeProfileTab` cai na Linha do tempo para os outros. O `profileLinks.test.js` monta a ficha com o módulo.

### Tarefa 5: tela, documentação e commit

- [ ] **Passo 1:** conferir no harness, com e sem o módulo, no claro e no escuro:
  - a venda com e sem parcelar;
  - a aba com títulos em aberto, pagos, vencidos e cancelados.
- [ ] **Passo 2:** no `CLAUDE.md`, a seção "Financeiro do cliente", e `financeiro` na lista das abas da ficha.
- [ ] **Passo 3:** `npm run lint && npm test && npm run verificar:sentry && npm run build`, tudo verde.
- [ ] **Passo 4:** commit na branch `claude/financeiro-pr1`, com os arquivos pelo nome e a mensagem `feat: títulos na venda e aba Financeiro só de leitura (Stronix 2.0)`. **A regra não é publicada:** quem publica é o Johnny, no console, antes do merge.

## Autorrevisão

- **Seção 1 da spec:**
  - a coleção e os campos de criação (Tarefa 2);
  - o vencido calculado (Tarefa 1);
  - a cópia de `parcelasRegra` (Tarefa 3);
  - a regra de leitura e criação (Tarefa 2).

  `FORMAS` entra já na Tarefa 1. `planoDoRecebimento` e os updates da regra ficam para o PR 2.
- **Seção 2 da spec:**
  - a chave Parcelar, as vezes até o limite, o primeiro vencimento, a divisão em centavos e o fim do mês (Tarefas 1 e 3);
  - a troca de valor e de data, a soma conferida, os rótulos e o "à vista" sem a chave (Tarefas 1 e 3);
  - o lote único (Tarefa 2).

  Os dois botões ficam para o PR 2.
- **Seção 4 da spec, só a leitura:**
  - a aba, os totais, uma tabela por contrato, as colunas, as cores e o vazio (Tarefa 4);
  - o hook preso ao portão e à aba aberta (Tarefa 4).

  As ações e o aviso do cabeçalho ficam para o PR 2.
- **Nomes que se repetem entre as tarefas:** `gerarParcelas`, `comEntrada`, `rotulosDasParcelas`, `conferirSoma`, `problemaDasParcelas`, `titulosDaVenda`, `situacaoDoTitulo`, `totaisDoCliente`, `hojeEmBrasilia`, `TITULOS_PATH` e `useLeadTitulos`.

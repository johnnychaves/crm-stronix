# Financeiro do cliente, PR 2: receber e o resto

> **Para quem executa:** OBRIGATÓRIO usar superpowers:subagent-driven-development (recomendado) ou superpowers:executing-plans. Os passos usam checkbox (`- [ ]`).

**Objetivo:** com o Stronix 2.0, cada título é recebido num passo à parte (com o pagamento parcial gerando o restante), o gestor vê e desfaz o recebimento e cancela parcela, o cancelamento do contrato cancela as parcelas em aberto, a ficha avisa a parcela vencida no cabeçalho e cada recebimento entra na linha do tempo.

**Arquitetura:**
- **Conta:** continua pura em `src/lib/financeiro/titulos.js`: `planoDoRecebimento`, `limiteDoCartao` e os textos da linha do tempo. Ela passa a importar também `src/lib/format.js`, que não importa nada.
- **Gravação:** `src/lib/financeiro/titulosWrites.js` (novo), com uma transação por ação: receber, desfazer o recebimento e cancelar a parcela. O cancelamento das parcelas junto com o contrato entra no lote do `commitContractPatch`.
- **Telas:** três pop-ups na casca da Meta (`PopupShell`): `ReceberTituloModal`, `VerRecebimentoModal` (com o Desfazer do gestor) e `CancelarTituloModal`. A aba Financeiro guarda qual está aberto. O `ContractModal` abre o Receber depois de gravar a venda, sem mexer nos três lugares que o chamam.
- **Regra do Firestore:** o update de `stronix_titulos` aceita três caminhos, cada um só com as suas chaves, e a criação aceita o restante. O teste compara cada gravação com a regra, no molde do `titulosRules.test.js` do PR 1.

**Spec:** `docs/superpowers/specs/2026-11-29-financeiro-do-cliente-design.md`, seções 1, 2 (os botões), 3, 4 (ações e cabeçalho), 5 e 6. Mockup: `docs/superpowers/specs/mockups/2026-11-28-financeiro.html`, telas 2 e 3, lista A.

---

## Decisões deste plano

1. **O título de origem aponta para o restante** (`recebimento.restanteId`, com `null` quando o recebimento é inteiro). A spec guarda só o `restanteDe` no restante, mas o Desfazer precisa ler o restante dentro da transação, e transação no navegador só lê documento pelo id, sem consulta. A regra confere os dois lados: o restante só nasce se o título de origem aponta para ele, e o recebimento parcial só passa se o restante existir depois do lote.
2. **O título de origem guarda o valor dele.** No recebimento parcial, `valorCentavos` continua o da parcela, e o `recebimento.valorCentavos` é o que entrou. O restante nasce com a mesma `ordem` da origem e aparece logo depois dela na aba.
3. **O Desfazer também entra na linha do tempo** ("Recebimento desfeito: Entrada, R$ 249,00. Motivo: …"). A spec pede a linha só no recebimento, mas sem ela a ficha mostraria como pago o que foi desfeito.
4. **A ficha lê os títulos com a ficha aberta, e não só com a aba aberta.** O aviso "Parcela vencida" do cabeçalho precisa deles. É uma leitura por ficha, só com o módulo e para quem vende.
5. **Os botões da venda:** com a parte Pagamento e algum título a gravar, o botão azul ou laranja passa a ser "Confirmar e receber agora", e o de hoje ("Confirmar matrícula" ou "Confirmar renovação", que é o "Confirmar venda" da spec) fica ao lado, contornado, como no mockup. Sem título (desconto de 100% ou sem o módulo), fica só o de hoje.
6. **O consultor cancela parcela só pelo cancelamento do contrato.** A regra confere, pelo `getAfter`, que o contrato do título termina o lote cancelado e que o motivo é "Contrato cancelado". O gestor cancela qualquer parcela em aberto, com motivo.
7. **O restante em aberto cancelado pelo Desfazer** leva o motivo "Recebimento desfeito".
8. **A linha do tempo:** tipo novo `financeiro` (`FINANCEIRO_TYPE`, em `src/lib/leads.js`), no balde Contrato (filtro Marcos), com o rótulo "Financeiro". Não é contato: fica fora do "Já interagido hoje", do primeiro contato do Dashboard CRM, do último registro do compositor e do `clientTouchCount`. Não mexe no lead.

---

## Mapa dos arquivos

| Arquivo | O que muda |
|---|---|
| `src/lib/financeiro/titulos.js` | `limiteDoCartao`, `planoDoRecebimento`, `textoDoRecebimento`, `textoDoEstorno` e `restanteDe` |
| `src/lib/financeiro/titulosWrites.js` (novo) | `receberTitulo`, `desfazerRecebimento`, `cancelarTitulo` e `cancelamentoDoTitulo` |
| `src/lib/contractsWrites.js` | o `commitMatricula` devolve os títulos com o id; o `commitContractPatch` recebe `titulosCancelados` |
| `src/lib/leads.js`, `src/lib/timeline.js`, `src/lib/crm/contact.js`, `src/lib/lastRecord.js`, `src/lib/dailyGoal.js` | o tipo `financeiro` e as exclusões |
| `firestore.rules` | o update e a criação do restante em `stronix_titulos` |
| `src/modals/ReceberTituloModal.jsx` (novo) | o Receber |
| `src/modals/VerRecebimentoModal.jsx` (novo) | os detalhes e o Desfazer do gestor |
| `src/modals/CancelarTituloModal.jsx` (novo) | o Cancelar parcela do gestor |
| `src/components/profile/financeiro/FinanceiroTab.jsx` | a coluna de ação, o menu do gestor e os três pop-ups |
| `src/modals/ContractModal.jsx` | o "Confirmar e receber agora" |
| `src/modals/ContractOutcomeModal.jsx` | as parcelas em aberto no cancelamento |
| `src/views/LeadProfileView.jsx` | a leitura com a ficha aberta, o aviso no cabeçalho e as props novas |
| testes | `titulos.test.js`, `titulosRules.test.js`, `titulosWrites.test.js`, `receberTitulo.behavior.test.js`, `financeiroTab.test.js`, `financeiroAcoes.behavior.test.js`, `contractOutcomeModal.test.js`, `pagamentoVenda.behavior.test.js` e `timeline.test.js` |
| `CLAUDE.md` | a seção "Financeiro do cliente" passa a descrever o PR 2 |

O código completo fica no commit do PR. Abaixo vão o contrato de cada parte e os casos de teste.

---

### Tarefa 1: a conta do recebimento (`titulos.js`)

- [ ] **Passo 1: testes que falham** (`src/lib/__tests__/titulos.test.js`):
  - **`limiteDoCartao(contrato)`:** o `parcelasRegra` do contrato quando é inteiro de 1 a 24, e 12 sem regra.
  - **`planoDoRecebimento({ titulo, recebidoCentavos, forma, vezesCartao, data, hoje, vencimentoRestante, limiteCartao })`** devolve `{ problema, restanteCentavos, vezesCartao }`, com os problemas nesta ordem:
    - valor vazio, zero ou negativo: "Informe o valor recebido.";
    - maior que o título: "O valor recebido passa do valor da parcela.";
    - sem forma: "Escolha a forma de pagamento.";
    - cartão de crédito fora de 1 até o limite: "Escolha em quantas vezes no cartão.";
    - data inválida: "Informe a data do recebimento.";
    - data depois de hoje: "A data do recebimento não pode ser futura.";
    - restante sem vencimento válido: "Informe o vencimento do restante.".
    - O `vezesCartao` só sai no cartão de crédito (fora dele, `null`), e o `restanteCentavos` é o valor menos o recebido.
  - **`textoDoRecebimento`:**
    - "Parcela 2 de 10 recebida: R$ 273,90 no Pix.";
    - "Entrada recebida: R$ 249,00 no cartão de crédito em 3x.";
    - "Parcela única recebida: R$ 199,00 em dinheiro.";
    - "Restante recebido: R$ 99,00 por transferência.";
    - no parcial, acrescenta "Ficou um restante de R$ 99,00, vencendo em 05/09/2026.".
  - **`textoDoEstorno`:** "Recebimento desfeito: Entrada, R$ 249,00. Motivo: lançado no aluno errado."
  - **`restanteDe(titulo, titulos)`:** o título apontado por `recebimento.restanteId`, ou `null`.
- [ ] **Passo 2:** rodar `npx vitest run src/lib/__tests__/titulos.test.js` e ver falhar.
- [ ] **Passo 3:** implementar em `titulos.js`.
- [ ] **Passo 4:** rodar de novo e ver passar.

### Tarefa 2: as gravações (`titulosWrites.js` e `contractsWrites.js`)

- [ ] **Passo 1: testes que falham** (`src/lib/__tests__/titulosWrites.test.js`, com `runTransaction` falso sobre um banco em memória):
  - **`receberTitulo({ db, lead, appUser, titulo, recebimento: { valorCentavos, forma, vezesCartao, data, vencimentoRestante } })`:**
    - relê o título e recusa (`Error` com `code: 'nao-aberto'`) se ele não está mais em aberto;
    - grava `status: 'pago'` e o `recebimento` com as oito chaves (`registradoEm` do servidor, `restanteId` null);
    - no parcial, cria o restante (rótulo "Restante", `restanteDe`, a mesma `ordem`, o vencimento escolhido) e aponta para ele no `recebimento.restanteId`;
    - grava a interação `financeiro` com o texto do recebimento e o `tituloId`.
  - **`desfazerRecebimento({ db, lead, appUser, titulo, motivo })`:**
    - recusa (`code: 'nao-pago'`) o título que não está pago e (`code: 'restante-pago'`) quando o restante já foi pago;
    - volta o título a `aberto`, apaga o `recebimento` e acrescenta ao `estornos` `{ motivo, porId, porNome, em, recebimento }`;
    - cancela o restante em aberto com o motivo "Recebimento desfeito";
    - grava a interação com o `textoDoEstorno`.
  - **`cancelarTitulo({ db, appUser, titulo, motivo })`:** recusa o que não está em aberto e grava `status: 'cancelado'` com o `cancelamento` (`em` do servidor).
  - **`commitContractPatch` com `titulosCancelados: ['t2', 't3']`:** os dois títulos entram no mesmo lote, cancelados com o motivo "Contrato cancelado". Sem a lista, o lote é o de antes.
  - **`commitMatricula`:** devolve `titulos` com o id de cada título gravado.
- [ ] **Passo 2:** ver falhar. **Passo 3:** implementar. **Passo 4:** ver passar.

### Tarefa 3: a regra do Firestore

- [ ] **Passo 1: testes que falham** (`titulosRules.test.js`, lendo o texto do bloco e chamando as gravações da Tarefa 2):
  - o `hasOnly` da criação é o `hasAll` mais `restanteDe`, a venda grava as chaves do `hasAll` e o restante, as do `hasOnly`;
  - a criação com `restanteDe` exige o rótulo "Restante" e o `getAfter` do título de origem apontando para o id;
  - as chaves do `recebimento`, do `cancelamento` e de cada estorno na regra são as que as gravações escrevem;
  - o recebimento compara o valor com o do título, confere a forma na lista `FORMAS`, o `registradoEm == request.time` e o `existsAfter` do restante;
  - o estorno e o cancelamento comum pedem o `isAdmin`; o cancelamento do consultor pede o motivo "Contrato cancelado" e o `getAfter` do contrato cancelado;
  - ninguém apaga título (`allow delete: if false`).
- [ ] **Passo 2:** ver falhar. **Passo 3:** escrever as funções dentro do bloco de `stronix_titulos` (`tituloRecebido`, `tituloEstornado`, `tituloCancelado`, `contratoCancelado`, `restanteDoRecebimento`) e o `allow update`. **Passo 4:** ver passar. **A regra não é publicada aqui.**

### Tarefa 4: a linha do tempo

- [ ] **Passo 1: testes que falham** (`timeline.test.js` e `leads` ou `contact`): a interação `financeiro` cai no balde `contract`, tem o rótulo "Financeiro", e não conta para o `hasActiveInteractionToday`, o `isContactInteraction`, o `lastRecordOf` nem o `clientTouchCount`.
- [ ] **Passo 2:** ver falhar. **Passo 3:** implementar. **Passo 4:** ver passar.

### Tarefa 5: o Receber (`ReceberTituloModal`)

Casca `PopupShell`: título "Receber parcela"; na faixa, o nome e "Clube+ Flow · Entrada, vence 05/09/2026".
- **Valores:** "Valor da parcela", só leitura, ao lado de "Valor recebido", que vem com o valor do título.
- **Parcial:** recebendo menos, a nota âmbar diz "Faltam R$ X. Será gerado um novo título de R$ X com o restante, vencendo em DD/MM/AAAA." e tem o "Trocar" do vencimento.
- **Forma:** obrigatória, nas pílulas (`ChoiceChips`). No cartão de crédito aparece "Em quantas vezes no cartão", de 1 ao `limiteDoCartao`, com "Este contrato parcela no cartão em até Nx.".
- **Data:** "Data do recebimento", hoje no dia de Brasília, com `max` em hoje.
- **Rodapé:** o problema do `planoDoRecebimento` no `role="status"` e o botão "Receber R$ X".
- **Gravação:** `receberTitulo`, e a recusa `nao-aberto` vira "Essa parcela não está mais em aberto.".

- [ ] **Passo 1: teste que falha** (`receberTitulo.behavior.test.js`, jsdom, com `receberTitulo` dublê):
  - o parcial mostra o aviso e grava o restante;
  - o valor maior desliga o botão com o motivo;
  - o cartão mostra as vezes até o limite;
  - a data futura é recusada;
  - sem forma, o rodapé pede a forma.
- [ ] **Passo 2:** ver falhar. **Passo 3:** implementar. **Passo 4:** ver passar.

### Tarefa 6: a aba com as ações

- **Coluna Ação:**
  - "Receber" na parcela em aberto, contornado, e na vencida, cheio;
  - "Ver recebimento" na paga;
  - para o gestor (`isGestor`), o menu "Mais" da linha em aberto, com "Cancelar parcela".
- **Ver recebimento:**
  - mostra o valor recebido (com "de R$ X" no parcial), a forma, as vezes, a data e quem recebeu;
  - para o gestor, o "Desfazer recebimento" abre o campo de motivo;
  - com o restante pago, o botão fica desligado com "Desfaça antes o recebimento do restante.".
- **Cancelar parcela:** pede o motivo, obrigatório, e grava pelo `cancelarTitulo`.
- **Nota da paga em parte:** "Paga em 05/09 · Pix · R$ 150,00 de R$ 249,00".
- **Ordem:** o restante fica logo depois da origem.
- **Contagem:** o número de parcelas do cabeçalho do contrato continua sem o restante.

- [ ] **Passo 1: testes que falham:**
  - `financeiroTab.test.js` (renderToString):
    - o Receber cheio na vencida e contornado na aberta;
    - o "Ver recebimento" na paga;
    - o menu só para o gestor;
    - a nota do parcial.
  - `financeiroAcoes.behavior.test.js` (jsdom):
    - o Receber abre o pop-up;
    - o Desfazer pede o motivo e chama `desfazerRecebimento`;
    - o Desfazer fica desligado com o restante pago;
    - o Cancelar parcela pede o motivo.
- [ ] **Passo 2:** ver falhar. **Passo 3:** implementar. **Passo 4:** ver passar.

### Tarefa 7: a venda, o cancelamento do contrato e o cabeçalho

- **`ContractModal`:**
  - "Confirmar e receber agora" grava a venda e, com o modal ainda na tela, troca o conteúdo pelo Receber da primeira parcela (ordem 0), montado com o que foi gravado.
  - O `onDone` do chamador só roda quando o Receber fecha ou termina, e ninguém precisa mudar nos três lugares que chamam.
  - Com o modal já fora da tela (`stale`), segue como hoje.
- **`ContractOutcomeModal`:**
  - recebe `titulos` (null sem o módulo);
  - no cancelamento, com parcelas em aberto do contrato, mostra "8 parcelas em aberto, R$ 2.191,20." e o "Cancelar essas parcelas", já marcado;
  - marcado, passa `titulosCancelados` ao `commitContractPatch`. Vale também no Cancelar renovação.
- **`LeadProfileView`:**
  - `useLeadTitulos` com `active: listenersActive && financeiroOn`;
  - o botão vermelho "Parcela vencida" ao lado do nome, quando algum título está vencido, levando à aba Financeiro;
  - `db`, `lead` e `appUser` para a aba e `titulos` para o `ContractOutcomeModal`.

- [ ] **Passo 1: testes que falham:**
  - `pagamentoVenda.behavior.test.js`:
    - o "Confirmar e receber agora" existe só com título;
    - depois da venda abre o "Receber parcela" da primeira, e o `onDone` espera.
  - `contractOutcomeModal.test.js`:
    - as parcelas em aberto aparecem marcadas e vão para o `titulosCancelados`;
    - desmarcar não cancela nenhuma;
    - sem `titulos`, nada muda.
  - `profileLinks.test.js` ou teste da ficha: o aviso "Parcela vencida" com um título vencido.
- [ ] **Passo 2:** ver falhar. **Passo 3:** implementar. **Passo 4:** ver passar.

### Tarefa 8: verificação, harness, CLAUDE.md e commit

- [ ] `npm run lint && npm test && npm run verificar:sentry && npm run build`.
- [ ] **Harness local, no claro e no escuro:**
  - o Receber (inteiro, parcial, cartão);
  - a aba com as ações do consultor e do gestor;
  - o Ver recebimento com o Desfazer;
  - o cancelamento do contrato com as parcelas;
  - a venda com o "Confirmar e receber agora";
  - o aviso do cabeçalho.
- [ ] **`CLAUDE.md`:** a seção "Financeiro do cliente" com o que este PR traz e as decisões acima. O índice de últimas atualizações é da sessão que publica.
- [ ] **Commit:** em português (`feat: receber título, desfazer e cancelar parcela (Stronix 2.0)`), sem push. A regra nova de `stronix_titulos` precisa ser publicada no console antes do merge.

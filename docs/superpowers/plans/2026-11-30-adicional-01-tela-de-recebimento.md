# Adicional de modalidade, PR 1: a tela de recebimento

> **Para quem executa:** OBRIGATÓRIO usar superpowers:subagent-driven-development (recomendado) ou superpowers:executing-plans. Os passos usam checkbox (`- [ ]`).

**Objetivo:** com o Stronix 2.0, receber um título abre um pop-up grande, por assunto: forma de pagamento, bandeira, dados do cartão, data, valor e observação. O consultor pode marcar vários títulos do contrato e pagar todos de uma vez, receber em nome de um cartão de terceiro e ver o aviso de atraso. O pop-up novo substitui o `ReceberTituloModal` de hoje na aba Financeiro e, depois, é o destino do "Receber agora" da gaveta de lançamento (PR 3).

**Arquitetura:**
- **Conta:** puras em `src/lib/financeiro/` (`recebimento.js`, novo): distribuição do dinheiro pelos títulos marcados, validação do CPF e máscaras. `titulos.js` continua dono de `planoDoRecebimento`, `limiteDoCartao` e dos textos.
- **Gravação:** `receberTitulo` ganha irmão, `receberTitulos`, uma transação só para N títulos. `receberTitulo` (um título) passa a ser o caso de N igual a 1, para existir um caminho só.
- **Tela:** `ReceberTitulosModal` (novo), num `Dialog` grande do shadcn com cartões por assunto. Ele não usa o `PopupShell` da Meta, porque tem rodapé e cabeçalho próprios. `ReceberTituloModal` e seu teste saem quando o novo estiver ligado à aba.
- **Regra do Firestore:** `tituloRecebido()` aceita as chaves novas do `recebimento`. **Publicar no console antes do merge.**

**Spec:** `docs/superpowers/specs/2026-11-30-adicional-de-modalidade-design.md`, itens "Tela de recebimento" e "O que a tela de recebimento muda nos dados". **Mockup:** `docs/superpowers/specs/mockups/2026-11-30-adicional-receber.html`, estados `#e1` a `#e6`.

---

## Decisões deste plano

1. **Um recebimento por título, no mesmo lote.** Receber vários títulos grava um `recebimento` em cada um, com os mesmos dados do cartão (`bandeira`, `autorizacao`, `nsu`, `vezesCartao`, `titularNome`, `titularCpf`) e `valorCentavos` diferente em cada. A transação lê todos antes de gravar e recusa se algum deixou de estar em aberto.
2. **Só o último título pode ficar em parte**, e só ele gera o restante. Os anteriores são pagos inteiros. O valor recebido não passa da soma dos marcados (recusado, como hoje no título único).
3. **A ordem do pagamento é a ordem da lista** (`ordem` do título, depois o vencimento). O restante nasce com a mesma `ordem` do título que ficou em parte, como hoje.
4. **Chaves novas do `recebimento`:** `bandeira`, `autorizacao`, `nsu`, `detalhe`, `obs`, `titularNome`, `titularCpf`. Todas obrigatórias no `hasAll` (com `null` quando não se aplicam), para o formato do documento ser sempre o mesmo. Texto até 40 caracteres (`obs`, até 300; `titularNome`, até 80). A regra confere que `bandeira` só vem com cartão e que `titularCpf` só vem com `titularNome`.
5. **O CPF do titular é gravado só com os dígitos** e nunca vai para URL, título da aba, `console` ou Sentry. O "Ver recebimento" mostra só o final (`***.***.***-12`).
6. **A forma continua uma das seis da lista `FORMAS`.** O mockup chama "Pix ou depósito"; a forma gravada segue `Pix`, o texto do botão é só rótulo.
7. **Débito é sempre à vista** (`vezesCartao` 1). Crédito vai de 1 até `limiteDoCartao(contrato)`, como hoje.
8. **Atraso só avisa.** Título vencido mostra "vencido há N dias" (`diasDeAtraso`) e a seleção com vencido ganha o aviso de que o sistema recebe o valor do título, sem juros nem multa. Nenhum valor muda por atraso.
9. **O "Ver recebimento" e o Desfazer passam a mostrar os dados novos.** O Desfazer continua um título por vez (`desfazerRecebimento`), e o estorno guarda o `recebimento` inteiro, as chaves novas incluídas, como já faz.
10. **A linha do tempo** ganha uma interação por título pago, como hoje. O texto de cartão passa a dizer a bandeira: "Parcela 2 de 10 recebida: R$ 273,90 no cartão de crédito Visa, 3x." (`textoDoRecebimento` aceita `bandeira`).

---

## Mapa dos arquivos

| Arquivo | O que muda |
|---|---|
| `src/lib/financeiro/recebimento.js` (novo) | `distribuirRecebimento`, `cpfValido`, `maskCpf`, `cpfFinal`, `BANDEIRAS`, `maskReais`, `lerReais` |
| `src/lib/financeiro/titulos.js` | `textoDoRecebimento` com bandeira; `diasDeAtraso` já existe e é reaproveitado |
| `src/lib/financeiro/titulosWrites.js` | `receberTitulos` (novo) e `receberTitulo` como caso de um título; as chaves novas |
| `firestore.rules` | `tituloRecebido()` com as chaves novas |
| `src/modals/ReceberTitulosModal.jsx` (novo) | o pop-up grande |
| `src/modals/ReceberTituloModal.jsx` | sai, junto com `receberTitulo.behavior.test.js` (reescrito para o novo) |
| `src/modals/VerRecebimentoModal.jsx` | mostra bandeira, autorização, NSU, detalhe, observação e o titular |
| `src/components/profile/financeiro/FinanceiroTab.jsx` | abre o `ReceberTitulosModal` com os títulos em aberto do contrato |
| `src/index.css` e `movimentoReduzido.test.js` | os efeitos novos entram no bloco de movimento reduzido |
| testes | `recebimento.test.js`, `titulos.test.js`, `titulosWrites.test.js`, `titulosRules.test.js`, `receberTitulos.behavior.test.js`, `financeiroAcoes.behavior.test.js`, `movimentoReduzido.test.js` |
| `CLAUDE.md` | a seção "Financeiro do cliente" passa a descrever a tela nova |

O código completo fica no commit do PR. Abaixo vão o contrato de cada parte e os casos de teste.

---

### Tarefa 1: as contas do recebimento (`recebimento.js`)

- [ ] **Passo 1: testes que falham** (`src/lib/__tests__/recebimento.test.js`):
  - **`distribuirRecebimento(titulos, recebidoCentavos)`**, com `titulos` na ordem de pagamento, devolve `{ linhas, restanteCentavos, problema }`. Cada linha é `{ id, valorCentavos, pagoCentavos, ficaCentavos }`.
    - Dois títulos de R$ 249,00 e R$ 273,90 com R$ 522,90 recebidos: os dois pagos inteiros, restante 0.
    - Os mesmos com R$ 400,00: o primeiro pago inteiro, o segundo paga R$ 151,00 e fica R$ 122,90.
    - Os mesmos com R$ 100,00: o primeiro paga R$ 100,00 e fica R$ 149,00, o segundo fica em aberto sem pagar (`pagoCentavos` 0).
    - Valor maior que a soma: `problema` "O valor recebido passa do total dos títulos marcados.".
    - Valor zero, vazio ou negativo: "Informe o valor recebido.".
    - Lista vazia: "Marque ao menos um título.".
    - Só o último título que recebe algo pode ficar em parte, e nunca há dois: o `restanteCentavos` é o do único título em parte, ou 0.
  - **`cpfValido(texto)`:** aceita com ou sem máscara; recusa 11 dígitos iguais, dígito verificador errado e tamanho errado.
  - **`maskCpf(texto)`:** `12345678909` vira `123.456.789-09`, corta em 11 dígitos e ignora o que não é dígito. **`cpfFinal(cpf)`** devolve `***.***.***-09`.
  - **`maskReais(texto)`:** só dígitos entram, `27600` vira `276,00`, `5` vira `0,05`, vazio vira vazio. **`lerReais(texto)`** devolve centavos inteiros (`'276,00'` dá `27600`), e `null` com texto vazio. Esta é a máscara que o PR 3 reaproveita nos campos de desconto e de preço do adicional, então ela mora aqui e é exportada.
- [ ] **Passo 2:** implementar. As funções são puras e não importam pacote, porque a `api/` pode vir a ler.
- [ ] **Passo 3:** adicionar `recebimento.js` à lista de arquivos puros do teste de importações que já cobre `titulos.js` (conferir qual teste é e repetir a linha).
- [ ] **Passo 4:** rodar os testes, commit `feat: contas do recebimento (distribuição, CPF e máscara de reais)`.

### Tarefa 2: a gravação (`titulosWrites.js`) e a regra do Firestore

- [ ] **Passo 1: testes que falham** (`titulosWrites.test.js`, com o Firestore falso do arquivo):
  - **`receberTitulos({ db, lead, appUser, titulos, recebimento })`**, com `recebimento = { valorCentavos, forma, vezesCartao, bandeira, autorizacao, nsu, detalhe, obs, titularNome, titularCpf, data, vencimentoRestante }`:
    - dois títulos pagos inteiros: os dois ficam `pago`, cada um com o próprio `recebimento.valorCentavos`, os mesmos dados do cartão e `restanteId` `null`; duas interações `financeiro`;
    - o último em parte: ele fica `pago` com `restanteId`, nasce o restante com `rotulo: 'Restante'`, a mesma `ordem`, `restanteDe` e o vencimento escolhido;
    - título que deixou de estar `aberto`: recusa com `code: 'nao-aberto'` e **nada** é gravado (transação);
    - valor maior que a soma dos títulos lidos: recusa `code: 'valor'`;
    - o `recebimento` de cada título tem exatamente as 15 chaves da regra (as oito de hoje mais as sete novas), `null` onde não se aplica.
  - **`receberTitulo`** (um título) segue passando nos testes que já existem, agora via `receberTitulos`.
- [ ] **Passo 2:** implementar `receberTitulos` numa `runTransaction`: lê todos os títulos, confere, grava cada um com `tx.update` e o restante com `tx.set`, e uma interação por título. `receberTitulo` chama `receberTitulos` com uma lista de um. O texto da interação vem de `textoDoRecebimento`.
- [ ] **Passo 3: a regra.** Em `tituloRecebido()` (`firestore.rules`), trocar os dois `hasOnly` e `hasAll` do `recebimento` pela lista de quinze chaves e acrescentar:
  - `bandeira` é `null` ou uma das seis bandeiras, e só não é `null` quando a forma é cartão (`Cartão de crédito` ou `Cartão de débito`);
  - `autorizacao`, `nsu` e `detalhe` são `null` ou texto de até 40 caracteres, `obs` até 300, `titularNome` até 80;
  - `titularCpf` é `null` ou texto de 11 dígitos (`matches('[0-9]{11}')`) e só vem quando `titularNome` vem;
  - débito exige `vezesCartao == 1`.
- [ ] **Passo 4: teste da regra** (`titulosRules.test.js`): o teste chama as gravações de verdade e compara as chaves com as da regra, como hoje. Mudou o formato, ele quebra até a regra acompanhar. Acrescentar o caso do CPF sem nome e o da bandeira sem cartão, que a regra recusa.
- [ ] **Passo 5:** rodar `npm test`, commit `feat: receber vários títulos numa transação, com os dados do cartão`.
- [ ] **Passo 6 (antes do merge):** publicar o `firestore.rules` no console do Firebase, com o OK do Johnny, e anotar o ruleset novo e o anterior para voltar.

### Tarefa 3: o pop-up (`ReceberTitulosModal`)

- [ ] **Passo 1: testes que falham** (`receberTitulos.behavior.test.js`, jsdom, no molde do `receberTitulo.behavior.test.js` de hoje):
  - abre com o título clicado marcado e os outros em aberto do contrato listados, desmarcados; "Selecionar todos" marca todos e mostra o total marcado;
  - o valor a receber começa na soma dos marcados e acompanha a seleção até a pessoa digitar nele; digitado, passa a valer o digitado;
  - sem forma, o "Receber agora" fica desligado e o rodapé diz "Escolha a forma de pagamento.";
  - **Cartão de crédito** abre o cartão de bandeira e os campos autorização, NSU e "Nº de cobranças" (1x a limite, cada opção com o valor da parcela); **débito** só aceita à vista; **Pix**, **boleto** e **transferência** mostram o campo opcional deles; **dinheiro** não mostra nenhum;
  - cartão sem bandeira: desligado, com o motivo;
  - a chave "O cartão é de outra pessoa" pede nome e CPF; CPF inválido mostra o aviso e desliga; o CPF aparece mascarado enquanto digita;
  - a data começa hoje, o atalho "Ontem" funciona e uma data futura é recusada;
  - valor menor que o marcado mostra a lista de destino de cada título e pede o vencimento do restante; valor maior é recusado com a frase do plano;
  - título vencido mostra "vencido há N dias" e, selecionado, o aviso de que não há juros nem multa;
  - confirmar chama `receberTitulos` com os dados certos, mostra o resumo de sucesso e só então chama `onDone`; "Receber depois" fecha sem gravar;
  - a falha de gravação aparece no rodapé, em `role="alert"`, e o botão volta a ligar;
  - o foco abre no valor, volta ao botão de origem ao fechar, e o CPF **não** aparece em nenhum atributo, título nem log (o teste confere `document.body.innerHTML` depois de digitar e o espião do `console`).
- [ ] **Passo 2:** implementar o modal no `Dialog` do shadcn, largo (`sm:max-w-[…]` próprio, porque o `DialogContent` traz `sm:max-w-lg`), com `border-border`, rótulos em frase normal, `anel-foco` nos controles e o rodapé que diz o que falta numa região `role="status"`. O cabeçalho mostra o cliente, o plano (`contrato.planName`) e o título a receber.
- [ ] **Passo 3: movimento.** As entradas do cartão de bandeira, dos campos do cartão e do resumo usam classes novas no `index.css`, listadas no bloco de movimento reduzido, e o `movimentoReduzido.test.js` as cobra. Só o que acabou de aparecer anima: digitar o valor não pisca nada.
- [ ] **Passo 4:** rodar os testes, commit `feat: pop-up de recebimento por assunto`.

### Tarefa 4: ligar na aba e tirar o pop-up antigo

- [ ] **Passo 1: testes que falham** (`financeiroAcoes.behavior.test.js`): o "Receber" da linha abre o pop-up novo com o título marcado; o "Ver recebimento" mostra bandeira, autorização, NSU, detalhe, observação e o titular com o CPF só pelo final; o Desfazer continua igual.
- [ ] **Passo 2:** o `FinanceiroTab` passa ao modal os títulos em aberto do mesmo contrato (os `aberto`, na ordem de pagamento). O `VerRecebimentoModal` lê as chaves novas e ignora as que faltam em recebimentos antigos (`null` ou ausente).
- [ ] **Passo 3:** apagar `ReceberTituloModal.jsx` e trocar o teste dele. O `ContractModal` (que hoje abre o Receber depois de gravar a venda) só precisa trocar o import, porque o contrato das props (`db`, `lead`, `appUser`, `titulo`, `contrato`, `onClose`, `onDone`) se mantém e ganha `titulos` opcional. A gaveta de lançamento (PR 3) usa o mesmo componente.
- [ ] **Passo 4:** atualizar o `CLAUDE.md` (seção "Financeiro do cliente": as chaves novas do `recebimento`, a regra, o CPF do titular e o aviso de atraso) e a linha em "Últimas atualizações" do `CLAUDE.md` da raiz, na hora de fechar o PR.
- [ ] **Passo 5:** `npm run lint && npm test && npm run verificar:sentry && npm run build`. O `verificar:sentry` planta segredos nos pedidos e nos erros: conferir que o `titularCpf` entra na lista que ele procura.
- [ ] **Passo 6:** commit `feat: aba Financeiro usa o pop-up de recebimento novo` e abrir o PR.

---

## Pontos em aberto

- **Sentry e CPF.** O mascaramento de CPF do `sentryScrub.js` e o teste do `verificar:sentry` precisam cobrir `titularCpf` em corpo e em contexto de erro. Conferir antes de dar o PR por pronto.
- **Operadora e caixa** ficaram fora (spec, "Fora do escopo"). Se o Johnny quiser conferência por operadora, é um cadastro novo à parte.
- **Recibo para o cliente e troco no dinheiro** ficaram fora.
- **Receber título de outro contrato junto:** o pop-up só lista os títulos do contrato aberto. Misturar contratos fica para quando houver pedido.
- **Teste logado:** nada disto foi visto com dado real. Vale testar Pix, crédito 3x, vários títulos e o terceiro no preview, e **desfazer** um recebimento de vários títulos (o estorno é título a título).

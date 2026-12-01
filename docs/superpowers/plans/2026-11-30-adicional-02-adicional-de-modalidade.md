# Adicional de modalidade, PR 2: o adicional no contrato

> **Para quem executa:** OBRIGATÓRIO usar superpowers:subagent-driven-development (recomendado) ou superpowers:executing-plans. Os passos usam checkbox (`- [ ]`).

**Objetivo:** com o Stronix 2.0, a academia cadastra adicionais de modalidade (a musculação a R$ 9,90 por mês, por exemplo) em Configurações → Contratos, marca em cada plano quais aceita, e o contrato passa a carregar o adicional com preço próprio, somado ao valor. Neste PR o adicional entra num contrato pelo **Corrigir** e pelo **`ContractModal` de hoje** (matrícula e renovação, que passam a mostrar o bloco). A gaveta de lançamento é o PR 3 e usa as mesmas funções.

**Arquitetura:**
- **Conta pura:** `src/lib/adicionais.js` (novo, sem import de pacote, porque a `api/` pode vir a ler): normalizador do catálogo, conta de totais por duração, quais adicionais um plano oferece, texto da linha do tempo. Todo o resto só chama isto.
- **Contrato:** `buildMatriculaWrites` e `buildContractEdit` recebem `adicionais` e gravam a cópia. O valor do contrato é plano mais adicionais, e a tabela idem.
- **Catálogo e tela:** `stronix_config/general.adicionais` (lista inteira), tipo Adicional na tela Contratos, "Adicionais aceitos" na gaveta do plano.
- **Carteira do professor:** a regra de 25/11 passa a olhar as modalidades do contrato.
- **Regras do Firestore:** nenhuma muda. `stronix_config/general` é do gestor, `stronix_planos` e `stronix_contratos` não limitam campos.

**Spec:** `docs/superpowers/specs/2026-11-30-adicional-de-modalidade-design.md`, seções "Os dados", "Configurações → Contratos", "A venda e a renovação", "O Corrigir", "O que o adicional acompanha", "Carteira do professor" e "A ficha". **Mockups:** `2026-11-30-adicional-venda.html` (proposta C) e `2026-11-30-adicional-contratos.html` (proposta A).

**Ordem das tarefas:** 1 (conta) → 2 (gravação do contrato) → 3 (catálogo e tela Contratos) → 4 (bloco no modal e no Corrigir) → 5 (carteira) → 6 (ficha e linha do tempo). A 2 e a 3 não dependem uma da outra depois da 1.

---

## Decisões deste plano

1. **O total do adicional é `valorMensal × meses`, arredondado a centavos.** `meses` é a duração do plano no momento da venda. A conta é em reais, como o `value` do plano, e arredondada com `Math.round(x * 100) / 100`, para não deixar fração de centavo no contrato.
2. **O desconto vale só para a parte do plano.** `buildMatriculaWrites` recebe o `value` que o modal calcula **para o plano** e soma os adicionais por dentro. Quem chama passa `value` (plano com desconto) e `adicionais` (a lista já com `valorMensal` e `valorMensalTabela`); o contrato grava `value = plano + soma(total)` e `listValue = tabela do plano + soma(totalTabela)`. Quem não passa `adicionais` recebe o comportamento de hoje, byte a byte.
3. **`contractDiscountOf` não muda.** Tabela menos valor, então a negociação do adicional aparece como desconto, e valor acima da tabela dá desconto zero, como já acontece.
4. **O adicional não tem data, trancamento nem regra própria.** Vigência, trancamento, cancelamento, parcelamento, comissão e percentual da meta são os do plano, e a comissão e a meta contam sobre o total.
5. **A linha do tempo termina com uma frase por adicional** ("Inclui o adicional Musculação (R$ 9,90 por mês)."). A frase vem **depois** da vigência, porque o `contractEventOf` lê o plano até o primeiro " (R$". Dizer "Plano Flow + Musculação" quebraria a leitura. O `buildMatriculaInteractionText` ganha o parâmetro `adicionais`.
6. **O Corrigir recalcula `meses` e `total` pela duração do plano de agora.** Mudou o plano, mudam os meses. O adicional que o plano novo não aceita **não é removido sozinho**: o modal o mostra marcado, com aviso, e quem tira é o consultor. O motivo: o Corrigir é conserto de digitação, e remover em silêncio mudaria o valor do contrato sem ninguém ver.
7. **`editListValueOf` soma a tabela gravada dos adicionais mantidos** e a de hoje (a do catálogo) só para os novos. O catálogo reajustado depois não muda o desconto de um contrato antigo.
8. **`correctionNeedsReason` também exige motivo quando o preço de um adicional muda** (ou entra um adicional com preço fora da tabela). Contrato sem adicional mantém a regra de hoje.
9. **Carteira do professor.** O adicional entra nas modalidades do contrato (`modalidadesDoContrato`). A regra de 25/11 deixa de morar só em `planosDoProfessor` (que reescreve o plano) e vira uma função de duas listas, `modalidadesParaProfessor(ids, musculacaoIds)`, que o catálogo e o contrato dividem. Plano de três modalidades (Experience) não muda.
10. **Plano que já tem a modalidade não oferece o adicional dela.** `adicionaisOferecidos({ plano, catalogo })` tira o que o plano já traz, para o Flow não oferecer pilates.
11. **Adicional só se tira da venda.** Como o freepass, ele não se exclui: contrato antigo guarda a cópia, mas o catálogo e os planos apontam o id. A gaveta deixa o gestor desligar "Disponível para venda".
12. **Sem o módulo, nada muda.** A tela, o modal, o Corrigir e a carteira só mudam atrás de `hasModule(appUser?.tenantModules, MODULES.FALTOSOS)`. Sem o módulo, `adicionais` chega vazio e as contas devolvem o valor de antes.

---

## Mapa dos arquivos

| Arquivo | O que muda |
|---|---|
| `src/lib/adicionais.js` (novo) | `normalizeAdicionais`, `adicionalLinha`, `somaAdicionais`, `adicionaisOferecidos`, `adicionaisDoContrato`, `adicionalTexto`, `adicionaisFrase`, `adicionalProblem`, `saveAdicional` |
| `src/lib/contracts.js` | `buildMatriculaWrites`, `buildMatriculaInteractionText`, `buildContractEdit`, `editListValueOf`, `correctionNeedsReason` |
| `src/lib/contractsWrites.js` | `commitMatricula` leva o campo `adicionais` no contrato |
| `src/lib/contratosWrites.js` | `gravarAdicional` e o `adicionaisAceitos` no payload do plano |
| `src/lib/contratosRegras.js` | `adicionaisAceitos` na leitura, no rascunho, na validação e no que se grava do plano |
| `src/lib/screenParams.js` | `tipoContrato` ganha `adicionais` |
| `src/lib/planos.js` | `modalidadesDoContrato` |
| `src/lib/professor/carteira.js` | `modalidadesParaProfessor`; `planosDoProfessor`, `contratosDaModalidade` e `carteiraAt` leem as modalidades do contrato |
| `src/App.jsx`, `src/contexts/GeneralConfigContext.jsx` | lê `adicionais` de `stronix_config/general` e entrega no contexto |
| `src/views/settings/contratos/ContratoGaveta.jsx` | tipo Adicional, "Adicionais aceitos" no plano |
| `src/views/settings/contratos/ContratosSection.jsx` | bloco e pílula "Adicionais" |
| `src/modals/AdicionalBloco.jsx` (novo) | o bloco "oferta sob o plano" (botão, pílula, valor por mês, motivo) |
| `src/modals/ContractModal.jsx`, `src/modals/ContractEditModal.jsx` | usam o bloco; `confirmBlockOf` conhece o adicional |
| `src/lib/timeline.js` | `contractEventOf` segue lendo o plano; teste dos textos novos |
| `src/components/profile/contracts/` | "Adicional: Musculação, R$ 9,90 por mês" no card e no Histórico |
| testes | `adicionais.test.js`, `contracts.test.js`, `timeline.test.js`, `carteira.test.js`, `contratosRegras.test.js`, `screenParams.contratos.test.js`, `adicionalBloco.behavior.test.js`, `adicionalGaveta.behavior.test.js`, `contractEditAdicional.behavior.test.js`, `profileContractsTab.test.js` |
| `CLAUDE.md` | seções "Aba Contratos da ficha" e "Configurações" descrevem o adicional |

O código completo fica no commit do PR. Abaixo vão o contrato de cada parte e os casos de teste.

---

### Tarefa 1: a conta pura (`adicionais.js`)

- [ ] **Passo 1: testes que falham** (`src/lib/__tests__/adicionais.test.js`):
  - **`normalizeAdicionais(raw)`:** descarta item sem `id`, sem `name`, sem `modalidadeId` e com `valorMensal` negativo ou que não é número; mantém `ativo` (ausente vale `true`); não repete id; item válido sai com `valorMensal` número. Entrada que não é lista dá `[]`.
  - **`adicionalLinha({ adicional, meses, valorMensal })`** devolve a cópia que o contrato guarda: `{ id, nome, modalidadeId, valorMensalTabela, valorMensal, meses, totalTabela, total }`. `valorMensal` ausente vale a tabela. Com R$ 9,90 por mês e 12 meses: `total` 118,80. Com R$ 8,33 e 3 meses: 24,99 (arredonda a centavos, sem fração).
  - **`somaAdicionais(linhas)`** devolve `{ total, totalTabela }`; lista vazia ou ausente dá zeros.
  - **`adicionaisOferecidos({ plano, catalogo })`** devolve só os ativos cujo id está em `plano.adicionaisAceitos` e cuja modalidade o plano ainda **não** tem (`planModalityIds`). Plano sem `adicionaisAceitos` não oferece nada.
  - **`adicionaisDoContrato(contrato)`** devolve a lista do contrato ou `[]` (campo ausente, não lista ou item sem `total` numérico saem).
  - **`adicionalTexto(linha)`** devolve "Musculação, R$ 9,90 por mês" (a mesma frase da ficha). **`adicionaisFrase(linhas)`** devolve "Inclui o adicional Musculação (R$ 9,90 por mês)." para um, uma frase por adicional separadas por espaço para vários, e `''` para nenhum.
  - **`adicionalProblem(draft, lista)`:** nome obrigatório e único (sem acento nem caixa), modalidade obrigatória, valor de 0,01 a 99.999. **`saveAdicional(lista, draft)`:** acrescenta (id novo `adicional-` mais 6 caracteres) ou troca pelo id, mantendo a ordem. O molde é o `saveFreepassType`.
- [ ] **Passo 2:** implementar. Sem import de pacote; `planModalityIds` vem de `./planos.js`, que também não importa nada.
- [ ] **Passo 3:** acrescentar `adicionais.js` à varredura de importações (o teste que já cobre `contratosRegras.js` e `visitante.js`).
- [ ] **Passo 4:** rodar, commit `feat: conta do adicional de modalidade`.

### Tarefa 2: o contrato grava o adicional (`contracts.js`)

- [ ] **Passo 1: testes que falham** (`contracts.test.js`):
  - **`buildMatriculaWrites` sem `adicionais`:** o resultado é idêntico ao de hoje (rodar os casos que já existem, sem mexer neles).
  - **Com um adicional** (Flow de R$ 2.484,00 por 12 meses, tabela R$ 2.760,00, adicional de R$ 9,90 por mês, na tabela): `contract.value` 2.602,80, `contract.listValue` 2.878,80, `contract.adicionais` com uma linha de `total` 118,80 e `totalTabela` 118,80, e `leadPatch.currentContractValue` 2.602,80.
  - **Adicional com preço trocado** (R$ 5,00 por mês): `value` soma 60,00, `listValue` soma 118,80, `contractDiscountOf` dá o desconto do plano mais 58,80.
  - **Adicional acima da tabela** (R$ 12,00): `valorMensalTabela` 9,90, desconto do adicional zero (não negativo), `value` soma 144,00.
  - **Texto:** `interactionText` termina com " Inclui o adicional Musculação (R$ 9,90 por mês)." depois da vigência, e o nome do plano e o valor entre parênteses continuam onde estavam.
  - **Renovação** com adicional grava o mesmo; matrícula marcada para depois, a mesma coisa.
  - **`buildContractEdit`:** sem `adicionais` mantém os do contrato (valor e tabela não mudam); com a lista nova recalcula `meses` e `total` pela duração do plano; plano que muda de duração muda os meses; `listValue` soma a tabela gravada dos mantidos e a de hoje (`valorMensalTabela` do catálogo) para o novo; o texto da correção ganha as frases; contrato sem adicional e sem lista nova fica byte a byte como hoje.
  - **`editListValueOf(contract, plan)`** com adicionais mantidos soma `totalTabela`.
  - **`correctionNeedsReason`:** com `hasDiscount` falso e preço de adicional trocado, devolve verdadeiro; sem adicional, a regra de hoje.
- [ ] **Passo 2:** implementar. O `buildMatriculaWrites` e o `buildContractEdit` aceitam `adicionais` (lista de `adicionalLinha` já montada; ausente é `[]`). `value` e `listValue` recebidos continuam sendo **o do plano**: o contrato grava a soma por dentro. `commitMatricula` (`contractsWrites.js`) leva `contract.adicionais` quando a lista não é vazia, e não grava a chave quando é.
- [ ] **Passo 3:** conferir que nenhum outro chamador passa `adicionais` (renovação pela Meta, Vencidos, funil, importação): a busca por `buildMatriculaWrites(` deve mostrar só o `ContractModal` mexido neste PR.
- [ ] **Passo 4:** rodar, commit `feat: o contrato grava os adicionais de modalidade`.

### Tarefa 3: o catálogo e a tela Contratos

- [ ] **Passo 1: testes que falham:**
  - `contratosRegras.test.js`: o plano lê, rascunha, valida e grava `adicionaisAceitos` (lista de ids; ausente é `[]`); id que não está no catálogo ativo é descartado na gravação; o rascunho do plano devolve a lista.
  - `screenParams.contratos.test.js`: `tipo=adicionais` é aceito, e valor desconhecido cai no padrão.
  - `adicionalGaveta.behavior.test.js` (jsdom): o tipo **Adicional** é escolhido só na criação; a gaveta tem nome, modalidade (lista das modalidades da academia), valor de tabela por mês com máscara de reais (ver "Pontos em aberto") e "Disponível para venda"; o rodapé diz o que falta; "Aceito por" aparece só em leitura, com os planos que o marcam; salvar chama `gravarAdicional` com a lista inteira; o adicional não tem Excluir.
  - O mesmo arquivo, no plano: "Adicionais aceitos" lista uma chave por adicional ativo cuja modalidade o plano ainda não tem; trocar a modalidade do plano troca a lista; desmarcar e salvar grava `adicionaisAceitos` sem o id.
  - A tabela: os adicionais aparecem num bloco no fim (depois dos freepass), com a pílula "Adicionais" no filtro e a contagem; o adicional fora da venda aparece apagado com "Fora da venda".
- [ ] **Passo 2:** implementar `gravarAdicional(db, lista, draft)` em `contratosWrites.js` (um `setDoc` com `merge` em `stronix_config/general`, `{ adicionais: saveAdicional(...), updatedAt }`, no molde do `gravarFreepass`).
- [ ] **Passo 3:** `App.jsx` lê `data?.adicionais` com `normalizeAdicionais` no mesmo `onSnapshot` que já lê `freepassTypes`, guarda em estado e entrega pelo `GeneralConfigContext` (`adicionais`, padrão `[]`). A `SettingsView` recebe a lista como recebe `freepassTypes`.
- [ ] **Passo 4:** implementar a gaveta e o bloco da tela. O desenho segue `2026-11-30-adicional-contratos.html`, proposta A. Gaveta no `Sheet`, `z-[130]`, fundo opaco, como o resto da tela.
- [ ] **Passo 5:** rodar, commit `feat: adicionais em Configurações, Contratos`.

### Tarefa 4: o bloco do adicional no modal e no Corrigir

- [ ] **Passo 1: testes que falham:**
  - `adicionalBloco.behavior.test.js` (jsdom): o bloco só aparece com o módulo ligado e com o plano aceitando algum adicional ativo; mostra o botão tracejado "+ Incluir Musculação, R$ 9,90 por mês"; plano que já traz a modalidade diz que ela já está incluída e não oferece nada; incluir vira a pílula com "Valor por mês" na tabela e "R$ 9,90 × 12 meses = R$ 118,80"; trocar o valor atualiza a conta na hora e pede motivo (o motivo é o do desconto: o `confirmBlockOf` diz qual dos dois o pede); o X tira; **trocar de plano desliga os adicionais que o novo plano não aceita**; a renovação abre com os adicionais do contrato anterior ligados e com o preço que tinham, **só** se o plano escolhido ainda os aceita e eles estão à venda.
  - O resumo mostra Plano, Adicional e Total, e o Total é o valor de tudo que hoje lê `finalValue`: a prévia, a comparação com o contrato anterior (`newMonthly`) e o Pagamento (`totalCentavos`).
  - O desconto (percentual, reais ou valor final) incide só no plano, inclusive o modo "Valor final".
  - `contractEditAdicional.behavior.test.js` (jsdom): o Corrigir mostra os adicionais do contrato e os que o plano aceita; o adicional que o plano não aceita mais continua marcado com aviso; tirar um e salvar grava o contrato sem ele; o texto da correção ganha a frase.
  - Sem o módulo: o `ContractModal` e o `ContractEditModal` ficam como estão (os testes de hoje passam sem mexer).
- [ ] **Passo 2:** implementar `AdicionalBloco` (estado e render) e ligá-lo nos dois modais. O estado do adicional mora no modal pai, porque a prévia, o rodapé e a gravação o leem. O `confirmBlockOf` (`src/lib/contractModalView.js`) ganha o motivo pedido pelo adicional fora da tabela.
- [ ] **Passo 3:** o `onDone` dos chamadores e os três lugares que abrem o modal não mudam. Rodar `contractModalChamadores.sweep.test.js`.
- [ ] **Passo 4:** rodar, commit `feat: incluir adicional na venda, na renovação e no Corrigir`.

### Tarefa 5: a carteira do professor

- [ ] **Passo 1: testes que falham** (o arquivo que cobre `planosDoProfessor` hoje):
  - **`modalidadesParaProfessor(ids, musculacaoIds)`:** com duas modalidades e a musculação entre elas devolve só a outra; com outras combinações devolve as mesmas; o Experience (três) não muda.
  - **`modalidadesDoContrato(contrato, plano)`** (`planos.js`) junta `planModalityIds(plano)` com as `modalidadeId` dos `adicionais` do contrato, sem repetir.
  - **Flow de pilates com adicional de musculação** conta só para o professor de pilates (como o Flow de hoje, que já tem as duas modalidades no plano).
  - **Plano de musculação com adicional de pilates** conta só para o pilates (limite conhecido da spec).
  - **Experience com adicional** não muda.
  - `contratosDaModalidade` e `carteiraAt` leem as modalidades do contrato, não só as do plano. Os casos que já existem seguem passando.
- [ ] **Passo 2:** implementar. `planosDoProfessor` passa a usar `modalidadesParaProfessor` (o resultado para o catálogo é o mesmo de hoje). `contratosDaModalidade` calcula as modalidades do contrato, passa pela mesma função e compara com as do professor.
- [ ] **Passo 3:** conferir `renovacao.js` e `aderencia.js`, que também chamam `contratosDaModalidade`: os testes de carteira, renovação e aderência seguem verdes.
- [ ] **Passo 4:** rodar, commit `feat: o adicional entra na carteira do professor`.

### Tarefa 6: a ficha e a linha do tempo

- [ ] **Passo 1: testes que falham:**
  - `timeline.test.js`: os textos novos (matrícula, renovação e correção) passam pelo `contractEventOf` e **não mudam** o plano nem o valor lidos; um teste passa todo texto dos construtores pelo classificador, como já faz.
  - `profileContractsTab.test.js`: o card do contrato em uso e a linha do Histórico mostram "Adicional: Musculação, R$ 9,90 por mês" embaixo do plano; o valor e a média por mês saem do total; contrato sem adicional não mostra a linha.
  - O aviso do Corrigir: com contrato que tem título gerado, o modal diz que as parcelas continuam com o valor de antes (a pendência que o Financeiro já tem no Corrigir).
- [ ] **Passo 2:** implementar. As colunas de Clientes continuam mostrando o plano.
- [ ] **Passo 3:** atualizar o `CLAUDE.md` do Stronilead (as seções "Aba Contratos da ficha", "Configurações" e "Responsável pela venda", no ponto em que fala do valor do contrato) e a linha em "Últimas atualizações" do `CLAUDE.md` da raiz.
- [ ] **Passo 4:** `npm run lint && npm test && npm run verificar:sentry && npm run build`.
- [ ] **Passo 5:** commit `feat: adicional na ficha e na linha do tempo`, abrir o PR. Nenhuma regra do Firestore muda, então não há o que publicar.

---

## Pontos em aberto

- **Máscara de reais.** O PR 1 cria `maskReais` e `lerReais` em `src/lib/financeiro/recebimento.js`. Se este PR sair antes, a gaveta do adicional usa o `parseValorBRL` de hoje e a máscara entra quando o PR 1 chegar. O plano do PR 3 assume que ela existe.
- **Parcelas do Corrigir.** O Corrigir não regera os títulos. A ficha só avisa. É a mesma pendência do Financeiro, aberta para o Johnny.
- **Adicional que o plano deixou de aceitar** continua no contrato até alguém tirar pelo Corrigir (decisão 6). Se o Johnny preferir que o Corrigir tire sozinho, é uma linha, mas muda valor sem aviso.
- **Plano de musculação com adicional de pilates** conta só para o pilates. Se incomodar, a regra vira "só quando o plano já traz as duas".
- **Relatórios por plano** levam o total, adicional incluído. O contrato guarda a linha, então separar depois é leitura, não migração.
- **Nada disto foi visto logado com dado real.** Vale testar a venda de um Flow com musculação, a renovação com o adicional pré-marcado e o Corrigir no preview.

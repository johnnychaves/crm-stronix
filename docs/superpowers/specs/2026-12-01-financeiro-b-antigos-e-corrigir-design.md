---
status: revisão
---

# Financeiro, projeto B: parcelas em aberto da Next Fit e o Corrigir refazendo as parcelas

Projeto B do Financeiro do Stronilead, depois do projeto A (contas a receber, spec `2026-12-01-financeiro-contas-a-receber-design.md`, PRs #382 e #384). Tudo fica atrás do Stronix 2.0 (módulo `faltosos`). Decisões do Johnny em 01/12/2026.

São duas partes, que entram em PRs separados e não dependem uma da outra:

1. O Corrigir do contrato passa a refazer as parcelas em aberto quando o total muda.
2. Um script, só da STRONIX, importa da Next Fit as parcelas que estão em aberto.

## Fora deste projeto

- **Cancelamento.** O acerto do cancelamento continua fora do Stronilead.
- **Trancamento.** Trancar e reativar não mexem nas parcelas (decisão do Johnny). O aluno paga nas datas de sempre, e quem quiser adiar usa o Trocar vencimento.
- **Adicional no meio do contrato.** Continua como hoje: o adicional cobra a duração inteira do contrato, e o valor por mês é editável no Corrigir. O Johnny ainda não sabe se o preço muda quando o adicional entra no meio. Quando decidir, isso vira outro ajuste.
- **Contratos antigos já pagos.** Contrato pago no cartão na Next Fit não ganha parcela. Só entra o que ainda tem dinheiro a receber.
- **Recorrência.** O No Limit segue cobrado pela Next Fit Pay até o projeto E.

## Parte 1: o Corrigir refaz as parcelas em aberto

### Quando vale

Com o Stronix 2.0, quando o contrato tem parcela que não foi cancelada e o total do contrato muda no Corrigir (valor do plano, troca de plano ou adicional). Correção só de data não mexe nas parcelas. Contrato sem parcela nenhuma (os antigos) também não.

### A conta

A conta mora numa função pura em `src/lib/financeiro/correcao.js`, `parcelasDaCorrecao({ titulos, contratoId, totalAntigoCentavos, totalNovoCentavos })`.

- **Diferença:** `totalNovo − totalAntigo`, em centavos. A conta usa a diferença, e não "total menos o que foi pago", porque uma renegociação pode ter dado desconto. Com "total menos pago", a correção apagaria esse desconto.
- **Em aberto:** os títulos do contrato com status `aberto`, inclusive o restante de um recebimento parcial, na ordem de `ordem` e vencimento.
- **Novo total em aberto:** soma das em aberto mais a diferença.
- **Casos:**
  - **Há parcelas em aberto e o novo total em aberto é maior que zero.** Ele é dividido igual entre elas, com o resto dos centavos na primeira (a regra do `gerarParcelas`). Os vencimentos, os rótulos e as ordens não mudam. Parcela cujo valor não muda não é gravada.
  - **Não há parcela em aberto e a diferença é positiva.** Nasce um título "Diferença do contrato" no mesmo contrato, com o vencimento escolhido no Corrigir (padrão: hoje em Brasília), a `ordem` depois da maior do contrato e a descrição "Correção do contrato".
  - **O novo total em aberto fica em zero ou abaixo.** As parcelas em aberto são canceladas com o motivo "Contrato corrigido". Abaixo de zero, o Corrigir avisa: "O cliente já pagou R$ X a mais que o novo total. A devolução é feita por fora." Nada é gravado sobre esse valor.
  - **Não há parcela em aberto e a diferença é zero ou negativa.** Nada muda nas parcelas. Com diferença negativa aparece o mesmo aviso de valor pago a mais.
- A função devolve `{ atualizar: [{ id, de, para }], cancelar: [ids], criar: null | { valorCentavos }, pagoAMaisCentavos }`.

### Na tela

O `ContractEditModal` troca o aviso âmbar de hoje ("As parcelas já geradas continuam com o valor de antes") por um bloco "Parcelas em aberto". Ele tem uma linha por parcela: o rótulo, o vencimento, o valor de antes riscado e o valor novo. A parcela cancelada diz "Cancelada", e a nova diz "Nova". No caso da parcela nova, o bloco traz o campo do vencimento. O aviso de valor pago a mais aparece no mesmo bloco. O bloco só aparece quando a conta muda alguma coisa.

O "Salvar correção" continua sendo um botão só.

### A gravação

As parcelas entram no mesmo lote do `commitContractPatch` que o Corrigir já usa, junto com o contrato, o lead e a interação da correção. O lote ganha três parâmetros: `titulosCorrigidos`, `titulosCanceladosPorCorrecao` e `tituloNovo`.

- **Parcela que mudou com o Corrigir aberto:** quem recusa é a regra. O item novo de `correcoesValor` leva o `de` lido pela tela, e a lista inteira é a lida mais um item. Se a parcela foi paga, cancelada ou corrigida em outra aba, o `de` ou a lista não batem com o documento, a regra recusa e o lote inteiro falha. A tela diz "As parcelas mudaram. Feche e abra de novo.". Uma parcela nova lançada em outra aba nesse meio-tempo fica de fora da conta, e esse risco é aceito.
- **Parcela que muda de valor:** grava `valorCentavos` e a lista `correcoesValor`, com um item a mais no fim: `{ de, para, porId, porNome, em }`. O `em` vai em texto ISO, porque o Firestore não aceita a hora do servidor dentro de lista.
- **Parcela cancelada:** `status: 'cancelado'` e `cancelamento` com o motivo "Contrato corrigido", como o `cancelamentoDoTitulo`.
- **Parcela nova:** as chaves de sempre do título, com `rotulo: 'Diferença do contrato'` e `descricao: 'Correção do contrato'`.
- **O contrato:** recebe o `updatedAt: serverTimestamp()` de sempre. A regra usa esse campo para saber que contrato e parcela foram gravados no mesmo lote.
- **Linha do tempo:** o texto da correção de hoje ganha uma frase no fim, por exemplo "As 8 parcelas em aberto passaram de R$ 249,00 para R$ 258,90.", "Nova parcela de R$ 89,10 para 10/12/2026." ou "As parcelas em aberto foram canceladas.". O leitor do evento de contrato lê o plano até o " — ", então a frase do fim não muda o tipo nem o plano. O `timeline.test.js` cobra isso.

### Regras do Firestore (`stronix_titulos`)

Duas condições novas no `allow update`, para quem vende (o professor não corrige contrato):

1. **`valorCorrigido()`:** de `aberto` para `aberto`. Só `valorCentavos` e `correcoesValor` mudam. O valor novo é inteiro e maior que zero. A lista cresce exatamente um item, com as cinco chaves, o `de` igual ao valor antigo e o `para` igual ao novo. E o contrato do título é gravado no mesmo lote (`getAfter(contrato).data.updatedAt == request.time`).
2. **Cancelamento por correção:** o `tituloCancelado()` com o motivo "Contrato corrigido" e a mesma conferência do contrato gravado no lote.

A criação da parcela "Diferença do contrato" já passa pela regra de criação de hoje, com a descrição.

O `titulosRules.test.js` ganha os dois casos, com as gravações de verdade. A regra é publicada no console antes do merge, com o OK do Johnny, depois de trazer a `main` para o branch.

### Em volta

- **Comissão e metas:** não mudam. Quem lê os títulos lê o valor novo.
- **Aba Financeiro:** a parcela corrigida não ganha marca nova. O histórico fica no documento.
- **Testes:** `correcao.test.js` (a conta, com renegociação com desconto, restante, sem parcela e pago a mais), `titulosRules.test.js` e um teste de comportamento do Corrigir em jsdom (o bloco antes e depois, o campo da parcela nova e o aviso).

## Parte 2: importar as parcelas em aberto da Next Fit (só STRONIX)

### O script

`scripts/import-titulos-next-fit.js <academia> --arquivo=<contas-receber.xlsx> --planos=<plano-next-fit.json> [--apply]`, no molde do `scripts/sync-clientes-next-fit.js`. As credenciais vêm do `.env.local` do checkout principal, pelo `node --env-file`. Sem `--apply` ele só monta o relatório. As regras puras moram em `src/lib/nextFitTitulos.js`, com teste.

O arquivo é o export "Contas a receber" da Next Fit, com uma aba e estas colunas: Cliente, Descrição, Data de emissão, Data de vencimento, Data de recebimento, DDD, Telefone, Valor, Valor recebido, Situação, Consultor e as outras. O cabeçalho é conferido pelo nome das colunas, e o arquivo com outras colunas é recusado. As datas chegam como texto `dd/mm/aaaa`.

### O que entra

- Só as linhas com Situação "Aberto".
- Ficam de fora, listadas no relatório com o motivo:
  - "Em andamento", que é a recorrência tentando cobrar o cartão;
  - toda linha cuja descrição tem "No Limit", porque a Next Fit Pay continua cobrando e o aluno pagaria duas vezes;
  - "Recebido", "Cancelado" e "Renegociado".
- No arquivo de 16/11 isso dá umas 50 linhas, de cerca de 30 clientes.

### Casamento com o cliente

O export não traz CPF. O casamento usa o índice e o `matchOne` do `src/lib/nextFitSync.js`: telefone (DDD mais número, pela chave do Stronizap) com o mesmo primeiro nome, e depois nome completo único. Homônimo e cliente não achado não entram, e o relatório os lista.

### Onde cada parcela cai

- **No contrato:** quando a descrição da linha está na tabela de planos do acerto de 11/11 (`--planos=<plano-next-fit.json>`, que liga a descrição da Next Fit ao id do plano no Stronilead) e o cliente tem um único contrato, não cancelado, com esse plano e com a data de emissão dentro da vigência. A vigência é exigida sempre, mesmo com um contrato só: a parcela de 2025 não cai no contrato de 2026, vira avulsa. Sem esse contrato único, a linha vira avulsa. Rótulo: "Next Fit, venc. MM/AAAA". A `ordem` vem depois da maior do contrato, na ordem dos vencimentos.
- **Avulsa:** o resto, que é taxa de matrícula, produtos, "Conta a receber originada de renegociação" e o plano sem contrato único. Fica com `contratoId: null`, `rotulo: 'Avulsa'` e a descrição da Next Fit, cortada em 80 caracteres.

### O título gravado

São as chaves de sempre, mais:

- `origem: 'nextfit'`;
- `criadoPorId: null` e `criadoPorNome: 'Importação Next Fit'`;
- `vencimento` no formato AAAA-MM-DD;
- `valorCentavos` com o "Valor" da linha, em centavos inteiros.

O id é `nf-` seguido dos 20 primeiros caracteres do SHA-1 de cliente, descrição, emissão e vencimento, mais o número da ocorrência dessa combinação no arquivo (`#1`, `#2`). O valor fica de fora, porque a Next Fit pode reexportar a parcela com juros; duas parcelas iguais no mesmo arquivo viram dois títulos. Rodar de novo não duplica: título que já existe é pulado, mesmo que tenha sido pago ou cancelado no Stronilead depois.

A gravação é pelo Admin SDK, em lotes de até 400, e cria só documento que não existe (`create`).

### Em volta

- **Comissão:** o título com `origem: 'nextfit'` fica fora da comissão por recebimento (`linhasPorVenda`, em `src/lib/comissoes/calcular.js`), porque foi vendido e comissionado na Next Fit. É uma linha de código com teste.
- **Meta de Receita:** conta, porque é dinheiro que entra no caixa.
- **Avisos e fila Cobrar:** a parcela importada vencida aparece na fila e no aviso de parcela vencida como qualquer outra. Avulsa sem `criadoPorId` avisa só o gestor.
- **Relatório:** um `.txt` em `~/Backups/next-fit-sync/`, fora do repositório, porque tem nome e telefone. Ele traz o total por grupo (no contrato, avulsa, fora com o motivo, sem casamento) e cada linha que não entrou. Nunca vai para o repositório nem para o log.

### Como roda na STRONIX

1. O Johnny escolhe o dia da virada. Daquele dia em diante, a baixa das parcelas importadas é só no Stronilead.
2. No dia, ele baixa um export novo de Contas a receber da Next Fit, com o período inteiro.
3. Eu rodo o script sem `--apply`, mostro o relatório, e só com o OK dele rodo com `--apply`.
4. Na Next Fit, o que foi importado fica parado. O No Limit segue lá.

### Testes

`nextFitTitulos.test.js` cobre a leitura do cabeçalho e das datas, os filtros (Aberto, No Limit, Em andamento), a escolha entre contrato e avulsa, o id determinístico e o valor em centavos. O `comissoesCalcular.test.js` cobre o título importado fora da comissão.

## Ordem

1. PR 1: o Corrigir refazendo as parcelas, com a regra publicada antes do merge.
2. PR 2: o script e a linha da comissão. Ele pode ser feito antes ou depois do PR 1.

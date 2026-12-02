---
status: revisão
---

# Financeiro, projeto C: multa e juros, comprovante e taxa da maquininha

Projeto C do Financeiro do Stronilead, depois dos projetos A (contas a receber) e B (parcelas antigas e o Corrigir). Tudo fica atrás do Stronix 2.0 (módulo `faltosos`) e é configurado por cada academia, porque o Stronilead é produto e não cópia do jeito da STRONIX. Decisões do Johnny em 01/12/2026. Mockup em `docs/superpowers/specs/mockups/2026-12-01-financeiro-c-comprovante.html`.

São três partes, em três PRs, nesta ordem, porque as três mexem nas chaves do recebimento e na mesma regra:

1. Multa e juros na parcela vencida.
2. O comprovante do recebimento.
3. A taxa da maquininha e o valor líquido.

## Fora deste projeto

- O prazo para o dinheiro do cartão cair na conta e a antecipação.
- A taxa por bandeira (a taxa é por forma e, no crédito, por número de vezes).
- O desconto por pagamento antes do vencimento.
- A cobrança ativa (projeto D) e a recorrência (projeto E).
- Enviar o comprovante como arquivo. Pelo navegador, o WhatsApp e o `/chamar` do Stronizap só levam texto, então o aluno recebe um link.

## A configuração do Financeiro

Um documento novo, `stronix_config/financeiro`, segue a regra geral de `stronix_config`: todo membro da academia lê, e só o gestor grava. Ele aparece em Configurações → Administrativo → Financeiro, um item novo do trilho do Stronix 2.0. As partes 1 e 3 acrescentam campos a ele:

```js
{
  multaPercent: 2,          // parte 1; null ou ausente: não cobra multa
  jurosMesPercent: 1,       // parte 1; null ou ausente: não cobra juros
  toleranciaDias: 0,        // parte 1; 0 a 30
  taxas: {                  // parte 3
    'Pix': 0, 'Dinheiro': 0, 'Cartão de débito': 1.2, 'Boleto': 0, 'Transferência': 0,
    credito: { 1: 3.2, 2: 4.1, /* ... */ 12: 9.9 }   // vezes sem taxa: vale a da vez anterior
  },
  atualizadoPorId, atualizadoEm
}
```

As porcentagens aceitam até duas casas e ficam entre 0 e 20 (multa), 0 e 10 (juros ao mês) e 0 e 30 (taxa). O que fica fora disso é recusado na tela. Cada campo grava sozinho, com `merge`, como a configuração das Comissões. A leitura, a validação e o que se grava moram em `src/lib/financeiro/config.js`, puro.

## Parte 1: multa e juros na parcela vencida

### A conta

A conta é pura, `acrescimoDe({ valorCentavos, vencimento, hoje, config })`, em `src/lib/financeiro/acrescimo.js`. Ela devolve `{ dias, multaCentavos, jurosCentavos }`.

- **Atraso:** os dias entre o vencimento e hoje, no calendário de Brasília (`hojeEmBrasilia`).
- **Tolerância:** com o atraso igual ou menor que a tolerância, não há acréscimo. Passou da tolerância, o acréscimo conta desde o vencimento.
- **Multa:** `round(valor × multa% / 100)`, uma vez só.
- **Juros:** `round(valor × juros% / 100 × dias / 30)`, juros simples, por dia, sem juros sobre juros.
- **Base:** o valor da parcela em aberto, que no restante de um recebimento parcial é o valor do restante.
- **Configuração vazia:** sem multa e sem juros configurados, o acréscimo é zero, e o Receber fica como hoje.

### No Receber

Desenho 1 do mockup, "Uma chave para o acréscimo".

- **O bloco:** com alguma parcela marcada vencida e acréscimo maior que zero, aparece embaixo dos títulos. Ele mostra a multa (com a %) e os juros (com a % e os dias), somados entre as parcelas marcadas, e a chave "Cobrar multa e juros", que começa ligada. O total a receber e o botão Receber já trazem o acréscimo.
- **Desligar a chave:** pede o motivo ("Por que não cobrar?"), com atalhos: "Atraso foi do banco", "Primeira vez" e "Combinado com o gestor". Sem motivo, o rodapé diz o que falta e o Receber fica desligado. Quem vende pode desligar, o consultor e o gestor.
- **O aviso de hoje:** sai o aviso "O sistema recebe o valor do título, sem juros nem multa por atraso". Ele só continua quando a academia não configurou acréscimo.
- **O valor digitado:** inclui o acréscimo. O acréscimo é pago primeiro e por inteiro, e só o que sobra vai para as parcelas, pela distribuição de hoje (`distribuirRecebimento`).
  - Pagar menos que o acréscimo é recusado: "O valor não cobre a multa e os juros."
  - No pagamento parcial, o restante nasce sem acréscimo, com o vencimento escolhido.
- **Cada parcela recebida** guarda o próprio acréscimo, a parte da multa e a dos juros. Quando a chave está desligada, guarda o motivo e o que foi dispensado.

### O que se grava

O `recebimento` de cada título ganha três chaves, gravadas sempre:

- `multaCentavos` (inteiro, 0 ou mais);
- `jurosCentavos` (inteiro, 0 ou mais);
- `acrescimoDispensado`: `null`, ou `{ motivo, multaCentavos, jurosCentavos }` com o que seria cobrado. Com ele, as duas chaves de cima são 0.

O `valorCentavos` do recebimento continua sendo só a parte da parcela, então a regra "o recebido não passa do valor do título" não muda. O dinheiro que entrou é `valorCentavos + multaCentavos + jurosCentavos`. A função `totalRecebidoCentavos(recebimento)`, em `titulos.js`, é a única que soma isso, e as telas e contas a usam.

### Regra do Firestore

O `tituloRecebido()` acrescenta as três chaves ao `hasOnly` e ao `hasAll` do recebimento e confere:

- as duas são inteiros de 0 ou mais;
- o `acrescimoDispensado` é `null` ou um mapa com exatamente as três chaves e um motivo de 1 a 200 caracteres;
- com ele preenchido, a multa e os juros são 0.

A regra não confere a conta do acréscimo, porque ela depende da configuração e do dia. Quem confere é a gravação.

### Em volta

- **Meta de Receita:** soma o total recebido, com o acréscimo. Muda em `src/lib/metas/medir.js`.
- **Comissão por recebimento:** fica só com o `valorCentavos`, sem o acréscimo. A conta de hoje já usa só esse campo, e um teste passa a cobrar isso.
- **Caixa do dia e Ver recebimento:** mostram o total com o acréscimo, e o Ver recebimento mostra a multa, os juros ou o motivo da dispensa.
- **Linha do tempo:** o texto do recebimento ganha "com multa e juros de R$ 3,10" ou "multa e juros dispensados: Atraso foi do banco".
- **O Desfazer:** leva o recebimento inteiro para `estornos`, como hoje, e não precisa de mudança.

## Parte 2: o comprovante

### O documento

Cada recebimento cria um documento em `stronix_comprovantes/{id}`, na mesma transação do `receberTitulos`. O id é o automático do Firestore, com 20 caracteres, impossível de adivinhar. O comprovante guarda uma cópia que não muda:

```js
{
  tenantId, leadId, contratoId,            // contratoId null na avulsa
  codigo: 'REC-20261201-X7K2',             // data do recebimento + 4 primeiros caracteres do id, em maiúsculas
  status: 'valido',                        // ou 'cancelado'
  aluno: 'Mariana Teste',                  // nome do lead na hora
  plano: 'Clube+ Start',                   // planName do contrato, ou null na avulsa
  itens: [{ tituloId, rotulo, descricao, vencimento, valorCentavos, multaCentavos, jurosCentavos }],
  acrescimoDispensado: null,               // ou { motivo }
  totalCentavos,                           // a soma do que entrou
  forma, vezesCartao, bandeira, data,      // do recebimento
  recebidoPorId, recebidoPorNome,
  tituloIds: ['t1', 't2'],                 // para achar o comprovante a partir do título
  criadoEm,                                // hora do servidor
  cancelamento: null                       // { motivo, porId, porNome, em }
}
```

Não leva CPF, telefone nem endereço do aluno.

### No app

- **Depois do Receber:** o `ReceberTitulosModal` não fecha sozinho. Ele mostra "Recebido" com o código e três botões:
  - **Enviar:** o `ConversarMenu`, com WhatsApp e Stronizap e a mensagem pronta, nunca enviada sozinha. Texto: "Olá, Mariana! Recebemos R$ 133,90 da Parcela 2 de 10 do Clube+ Start. Seu comprovante: https://stronilead.com.br/c/<academia>/<id>".
  - **Imprimir:** abre a página do comprovante em outra aba.
  - **Fechar.**

  O "Receber agora" da venda e da fila Cobrar passam pelo mesmo fim.
- **No Ver recebimento:** os mesmos botões. O comprovante é achado por `where('tituloIds', 'array-contains', tituloId)`, sem índice composto. Recebimento feito antes desta mudança mostra "Gerar comprovante", que cria o comprovante com os dados do recebimento gravado.
- **No Desfazer recebimento:** o comprovante do título vira `cancelado`, no mesmo lote. A página dele passa a dizer "Este comprovante foi cancelado em 02/12/2026.".

### A página pública

- **Endereço:** `/c/<academia>/<id>`, decidido no `App()`, fora do roteador, como `/avaliar` e `/i`. `c` vira palavra reservada de academia (`RESERVED_TENANT_SLUGS`).
- **A leitura:** é a ação nova `comprovante-info` do `api/tenant-resolve.js`, pelo Admin SDK, sem função nova (continuam 11 de 12).
  - Ela devolve a cópia do comprovante, o nome e a logo de fundo claro da academia (`settings.logoUrl`), o endereço da academia quando houver, e o status.
  - Academia inexistente, suspensa ou sem o módulo, id fora do formato e comprovante de outra academia dão a mesma resposta, "não encontrado".
  - O limite é de 60 pedidos por IP a cada 5 minutos.
  - O erro que vai ao Sentry não leva o id nem o nome.
- **O desenho:** é o A do mockup, o recibo claro, como está: folha branca, a logo da academia, o código, as linhas, o total, a forma, a data e quem recebeu.
  - O botão "Imprimir ou salvar PDF" chama a impressão do navegador, em A4.
  - O botão "Cupom 80 mm" troca a página para o desenho C, o cupom térmico, e imprime com `@page { size: 80mm auto }`.
  - Na impressão, os botões somem.
- **No título da aba:** só "Comprovante · <academia>", sem o nome do aluno.

### Regra do Firestore

`stronix_comprovantes`:

- **Leitura:** quem é da academia, com o módulo, menos o professor.
- **Criação:** quem vende, com exatamente as chaves acima, `status == 'valido'`, `cancelamento == null`, o `tenantId` da academia e o `criadoEm` igual à hora do pedido. O primeiro título da lista termina o lote pago e do mesmo lead (`getAfter`). Isso vale para o comprovante criado no Receber e para o "Gerar comprovante" de um recebimento antigo.
- **Atualização:** só de `valido` para `cancelado`, só o `status` e o `cancelamento`, pelo gestor. Desfazer o recebimento já é só do gestor.
- **Exclusão:** ninguém apaga.
- **Risco aceito:** a regra não refaz a soma do comprovante. Quem vende poderia, pelo SDK do navegador, criar um comprovante com valor errado para uma parcela paga. O comprovante guarda quem o criou (`recebidoPorId`), e a regra não deixa apagá-lo.

## Parte 3: taxa da maquininha e valor líquido

- **A taxa do recebimento:** é a da forma e, no crédito, a do número de vezes. Sem taxa para aquela vez, vale a da vez anterior que tenha taxa. A conta é `taxaDoRecebimento({ forma, vezesCartao, config })`, que devolve a %.
- **O que se grava:** o recebimento ganha a chave `taxaCentavos`, igual a `round(total recebido × taxa% / 100)`, calculada na hora do Receber e guardada. Mudar a configuração depois não muda o que já foi recebido. A regra acrescenta a chave, inteira de 0 ou mais, ao `hasOnly` e ao `hasAll` do recebimento.
- **No Caixa do dia:** a tela mostra o bruto, a taxa e o líquido, no total e por forma. O recebimento antigo, sem a chave, conta taxa 0 e aparece marcado "sem taxa registrada".
- **No Receber:** uma linha discreta mostra "Taxa da maquininha: R$ 4,28 (3,2%)" quando a forma tem taxa. Não muda o valor cobrado do aluno.
- **Onde não entra:** a taxa não entra na meta de Receita nem na comissão. As duas seguem com o bruto.

## Ordem e testes

1. **PR 1, multa e juros:**
   - a tela Configurações → Financeiro, com multa, juros e tolerância;
   - a conta (`acrescimo.test.js`);
   - o Receber (teste em jsdom);
   - a regra (`titulosRules.test.js`);
   - a Receita (`medir.test.js`);
   - a comissão (`comissoesCalcular.test.js`).
2. **PR 2, comprovante:**
   - o documento e a transação;
   - a regra (`comprovantesRules.test.js`);
   - a ação pública (`api/__tests__`);
   - a página em jsdom, com A4 e cupom;
   - o fim do Receber e o Ver recebimento.
3. **PR 3, taxa:**
   - as taxas na tela Financeiro;
   - a conta;
   - a chave no recebimento e a regra;
   - o Caixa do dia.

Cada PR publica a regra no console antes do merge, com o OK do Johnny, depois de trazer a `main` para o branch.

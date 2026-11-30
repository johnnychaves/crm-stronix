---
status: revisão
data: 2026-11-29
---

# Financeiro do cliente

Pedido do Johnny em 28/11/2026, decidido em conversa em 28 e 29/11/2026. A venda passa a gerar os **títulos** do cliente, e cada título é recebido num passo à parte. A ficha ganha a aba **Financeiro**. É o segundo projeto do Stronilead como sistema completo da STRONIX, depois do menu Contratos (PRs #340 a #342).

Mockup aprovado: `docs/superpowers/specs/mockups/2026-11-28-financeiro.html`, com as telas 1 (venda que parcela) e 2 (Receber) e a tela 3 na lista **A · Tabela de parcelas**.

## Para quem vale

Tudo fica atrás do Stronix 2.0 (módulo `faltosos`). Sem o módulo, a venda, a ficha e o cancelamento ficam como hoje, e nada é lido nem gravado em `stronix_titulos`.

## Fora do escopo

- **Taxa de matrícula.** Decisão do Johnny: fica fora.
- **Tela geral da academia** (contas a receber, vencidos de todos, o que entrou no dia ou no mês). É o projeto seguinte.
- **Juros e multa** por atraso.
- **Contratos vendidos antes do Financeiro.** Não ganham parcelas, e a aba não os mostra.
- **Recibo em PDF.** O "Ver recebimento" mostra os detalhes do pagamento na tela.
- **Multa e devolução** do cancelamento: seguem pela calculadora de cancelamento, fora do sistema.

## Os dois momentos

1. **A venda parcela.** Ao escolher o contrato, o consultor pode parcelar o valor. Sem parcelar, a venda gera **um título** com o valor inteiro, vencendo no dia do início da venda.
2. **O recebimento é o pagamento definitivo.** Num passo à parte, alguém recebe o título e escolhe a forma. Quem paga na hora tem a venda e, logo depois, o recebimento.

## 1. Os dados

Coleção nova `stronix_titulos`, no mesmo lugar das outras (`artifacts/{app}/public/data/`), com um documento por título:

```js
{
  tenantId, leadId, contratoId,
  rotulo: 'Entrada' | '2 de 10' | 'Restante',
  ordem: 0,                      // a posição na lista do contrato
  valorCentavos: 27390,          // inteiro, nunca número com vírgula
  vencimento: '2026-11-10',      // texto AAAA-MM-DD, dia do calendário
  status: 'aberto' | 'pago' | 'cancelado',
  recebimento: {                 // só no pago
    valorCentavos, forma, vezesCartao, data: 'AAAA-MM-DD',
    porId, porNome, registradoEm,  // registradoEm = hora do servidor
  },
  restanteDe: '<id do título>',  // só no título do restante
  cancelamento: { motivo, porId, porNome, em },   // só no cancelado
  estornos: [{ motivo, porId, porNome, em, recebimento }],  // histórico dos recebimentos desfeitos
  criadoPorId, criadoPorNome, criadoEm,
}
```

- **Vencida não é gravada.** É o título `aberto` cujo `vencimento` é anterior a hoje, no dia de Brasília. A conta mora num arquivo puro, `src/lib/financeiro/titulos.js`, sem import de pacote: `situacaoDoTitulo`, `totaisDoCliente`, `gerarParcelas`, `conferirSoma` e `planoDoRecebimento`.
- **As formas de pagamento** são uma lista fixa nesse arquivo (`FORMAS`): Pix, Dinheiro, Cartão de débito, Cartão de crédito, Boleto e Transferência.
- **O contrato vendido** guarda uma cópia do limite de parcelas do plano (`parcelasRegra`, o `parcelasNoCartao` do PR 2 de Contratos), como já faz com o `trancamentoRegra`.
- **Regras do Firestore**, novas e publicadas no console antes do merge:
  - lê quem é membro da academia com o módulo, exceto o professor;
  - cria quem vende (consultor e gestor);
  - o recebimento (de `aberto` para `pago`, só os campos do recebimento) pode ser gravado pelo consultor e pelo gestor;
  - o estorno, de `pago` para `aberto`, e o cancelamento, de `aberto` para `cancelado`, só pelo gestor;
  - ninguém apaga título;
  - o teste das regras compara as gravações do app com as regras, no molde do `professorRules.test.js`.

## 2. A venda

- **Onde:** o `ContractModal` (matrícula e renovação) ganha a parte **Pagamento**, depois do contrato, com a chave **Parcelar**.
- **Chave desligada:** a venda grava um título com o valor inteiro.
- **Chave ligada:**
  - O consultor escolhe **em quantas vezes**, de 2 até o limite do contrato, e o **primeiro vencimento**, que por padrão é a data de início.
  - O sistema divide em partes iguais, em centavos, com o resto dos centavos na primeira parcela.
  - As parcelas seguintes vencem todo mês no mesmo dia. Num mês curto, vencem no último dia do mês.
  - Cada parcela pode ter o valor e a data trocados.
  - A linha "Soma das parcelas" confere a soma com o valor do contrato, e o Confirmar só liga quando as duas batem.
  - Os rótulos são "1 de N" e seguintes. Se a primeira parcela tiver valor diferente das outras, ela passa a se chamar "Entrada", e as demais, "1 de N−1" e seguintes.
- **Limite:** o limite de parcelas do contrato vale sem exceção. O plano "à vista" não mostra a chave.
- **Gravação:** os títulos são gravados no mesmo lote do contrato (`commitMatricula`). Se o lote falhar, nada fica pela metade.
- **Botões:** **Confirmar venda** e **Confirmar e receber agora**. O segundo, depois de gravar, abre o Receber da primeira parcela.
- **Sem o módulo:** a parte Pagamento não aparece, e a venda grava como hoje.

## 3. Receber

Modal `ReceberTituloModal`, aberto pela aba Financeiro ou pela venda.

- **Valor recebido:** vem com o valor do título.
  - **Maior que o título:** é recusado ("O valor recebido passa do valor da parcela.").
  - **Menor que o título:** aparece o aviso "Faltam R$ X. Será gerado um novo título de R$ X com o restante, vencendo em DD/MM/AAAA". O vencimento do restante é, por padrão, o do título, e pode ser trocado.
- **Forma de pagamento:** obrigatória. No cartão de crédito, aparece "Em quantas vezes no cartão", de 1 até o limite do contrato (`parcelasRegra`). Contrato sem regra vai até 12.
- **Data do recebimento:** por padrão é hoje. Pode ser uma data passada, nunca futura.
- **Gravação:** numa transação. Ela relê o título, recusa se ele não estiver mais `aberto`, grava o recebimento com o valor recebido e, quando sobra restante, cria o título do restante (rótulo "Restante", `restanteDe` apontando para o título de origem).
- **Linha do tempo:** cada recebimento grava uma interação na ficha ("Parcela 2 de 10 recebida: R$ 273,90 no Pix."), no grupo Contrato.

## 4. A aba Financeiro

- **Onde:** é a quinta aba da ficha, `/<academia>/ficha/<id>/financeiro`, depois de Contratos. Só existe com o módulo e só para quem vende. A chave `financeiro` entra em `FICHA_TABS`.
- **Totais no alto:** Em aberto (soma dos `aberto`, contando os vencidos), Vencido e Pago, cada um com a quantidade de parcelas.
- **Uma tabela por contrato que tem títulos,** do mais novo para o mais antigo. O cabeçalho da tabela mostra o contrato, o valor e o número de parcelas.
- **Colunas:** parcela, vencimento, valor, situação e ação.
- **Cores:** em aberto em amarelo, paga em verde, vencida em vermelho e cancelada em cinza.
- **Ações:**
  - **Receber**, na parcela em aberto ou vencida;
  - **Ver recebimento**, na paga, abre os detalhes (valor, forma, vezes, data e quem recebeu) e, para o gestor, o **Desfazer recebimento**, com motivo. O título volta a `aberto` com o valor de antes, e o recebimento desfeito vai para `estornos`. Se o recebimento tinha gerado um título de restante ainda em aberto, esse restante é cancelado junto, para o cliente não dever duas vezes. Se o restante já foi pago, o desfazer é recusado até o recebimento do restante ser desfeito primeiro;
  - **Cancelar parcela**, para o gestor, com motivo, num menu da linha.
- **Leitura:** a aba assina os títulos do lead (`where('leadId', '==', id)`), presa ao portão de ociosidade, e só com a aba aberta. Sem título nenhum, ela diz "Nenhuma parcela lançada. As vendas feitas antes do Financeiro não aparecem aqui."
- **Cabeçalho da ficha:** com uma parcela vencida, aparece o aviso **"Parcela vencida"** em vermelho. O clique leva à aba Financeiro. A ficha só lê os títulos com o módulo ligado.

## 5. Cancelar contrato

Com o módulo, o `ContractOutcomeModal` no cancelamento lista as parcelas em aberto do contrato, por exemplo "8 parcelas em aberto, R$ 2.191,20". Ele oferece **"Cancelar essas parcelas"**, já marcado, e as parcelas canceladas recebem o motivo "Contrato cancelado". A marcação vale para o consultor e para o gestor, porque o cancelamento do contrato já é permitido aos dois. As parcelas pagas não mudam.

## 6. Testes

- **`titulos.test.js`:**
  - a divisão em centavos e o resto dos centavos;
  - o vencimento no fim do mês;
  - a soma conferida;
  - os rótulos com a entrada;
  - a situação vencida no dia de Brasília;
  - os totais;
  - o plano do recebimento parcial.
- **Regras:** a gravação de cada caminho comparada com as regras.
- **Comportamento (jsdom):**
  - a parte Pagamento da venda (o limite, a soma e o "à vista" sem a chave);
  - o Receber (parcial, valor maior, cartão, data futura);
  - a aba (cores, totais, ações por papel);
  - o cancelamento do contrato com as parcelas.
- **Sem o módulo:** nada muda. Um teste cobre a venda e a ficha sem o módulo.

## Divisão em PRs

1. **Dados, regras, venda e aba só de leitura:** `titulos.js`, as regras, a parte Pagamento da venda, a cópia de `parcelasRegra` e a aba Financeiro mostrando os títulos.
2. **Receber e o resto:**
   - o Receber, com o pagamento parcial e o restante;
   - o Ver recebimento e o Desfazer recebimento;
   - o Cancelar parcela;
   - as parcelas no cancelamento do contrato;
   - o aviso "Parcela vencida" no cabeçalho;
   - a linha do tempo.

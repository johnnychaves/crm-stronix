---
status: revisão
data: 2026-11-29
---

# Comissão no contrato e Metas da academia

Pedido do Johnny em 29/11/2026. É o terceiro projeto do Stronilead como sistema completo da STRONIX, depois do menu Contratos e do Financeiro. Ele tem duas partes:

1. **Comissão no contrato:** três campos novos em cada contrato.
2. **Metas da academia:** o gestor monta as metas do mês e acompanha o andamento, e o consultor vê a parte dele.

Mockup aprovado: `docs/superpowers/specs/mockups/2026-11-29-metas-da-academia-v2.html`, proposta **B · Uma meta por vez**, com os efeitos visuais e o editor em passos. A primeira versão (`2026-11-29-metas-da-academia.html`) foi recusada e fica só como histórico.

## Para quem vale

Tudo fica atrás do Stronix 2.0 (módulo `faltosos`). Sem o módulo, nada muda.

## Fora do escopo

- **Comissão.** A conta final da comissão (faixas, metas batidas e o valor a pagar) é o projeto seguinte. Aqui só ficam os campos do contrato e as metas.
- **Meta por unidade.** O contrato não guarda a unidade da venda. As metas valem para a academia inteira até a venda registrar a unidade, num projeto à parte.
- **Início.** O menu Início, com os alunos ativos, os novos clientes, as metas e as notificações, vem depois deste projeto.
- **Metas & ritmo**, do Dia a dia, não muda. É a meta diária e a prospecção dos consultores, outra coisa.

## Parte 1. Comissão no contrato

- **Três campos novos** na gaveta do contrato (tela Contratos), só no tipo Sem recorrência:
  - **Gera comissão:** chave, ligada por padrão. Desligada, a venda desse contrato não conta para comissão.
  - **Comissão por venda:** valor fixo em reais, opcional, pago a quem vendeu.
  - **Percentual que entra para a meta:** de 0 a 100%, com 100% por padrão. É quanto do valor da venda conta para a meta de faturamento. Por exemplo, com 50%, um Clube+ Flow de R$ 2.988 soma R$ 1.494 para a meta.
- **No plano** (`stronix_planos`), os campos são `geraComissao` (ausente = true), `comissaoPorVendaCentavos` (ausente = 0) e `percentualMeta` (ausente = 100). A leitura fica no `src/lib/contratosRegras.js`, com teste.
- **Na venda,** o contrato copia os três valores do plano em `comissaoRegra` (`{ geraComissao, comissaoPorVendaCentavos, percentualMeta }`), como já copia o trancamento e o limite de parcelas. Mudar o plano depois não muda as vendas antigas. O contrato sem `comissaoRegra` (os de antes, os importados e os das academias sem o módulo) conta 100% para a meta.
- **Na tabela de Contratos,** a coluna Comissão mostra "R$ 30 + 50% na meta", "100% na meta" ou "Não gera".

## Parte 2. Metas da academia

### Onde fica

- **Trilho:** o item **Metas da academia** entra no grupo Administrativo, depois de Modalidades e unidades. O endereço é `/configuracoes/metas`, e só o gestor abre.
- **Consultor:** vê a parte dele num cartão **"Suas metas do mês"**, na lateral da Meta diária, logo abaixo do Ritmo do mês. O cartão não aparece quando o consultor não tem meta no mês.

### Os tipos de meta

| Tipo | Como se mede no mês | Por pessoa |
|---|---|---|
| Faturamento | soma do valor vendido no mês, pela data da venda, como no Gerencial, cada venda multiplicada pelo `percentualMeta` do contrato. A venda que nunca valeu e a importada não contam | quem vendeu |
| Receita | soma do que foi recebido no mês, pela data do recebimento dos títulos do Financeiro | quem vendeu o contrato do título |
| Alunos ativos | clientes ativos no último dia do mês (no mês em andamento, hoje), pela mesma conta da carteira de Clientes | o dono de cada cliente |
| Vendas de um contrato | quantas vendas daquele contrato no mês, sem contar as que nunca valeram nem as importadas | quem vendeu |

As contas moram num arquivo puro, `src/lib/metas/medir.js`, que recebe os contratos, os títulos e os clientes que o app já tem. Ele não faz leitura nova, a não ser os títulos do mês para a Receita (ver "Leitura").

### Os dados

- **Coleção nova** `stronix_metas`, com um documento por mês e id `AAAA-MM`:

```js
{
  tenantId, mes: '2026-11',
  metas: [
    { id, tipo: 'faturamento' | 'receita' | 'alunos' | 'vendas_contrato',
      planoId,                // só em vendas_contrato
      alvo,                   // centavos (faturamento e receita) ou quantidade
      divisao: [{ userId, alvo }],   // opcional; a soma não passa do alvo
    },
  ],
  atualizadoPorId, atualizadoEm,
}
```

- **Regras do Firestore,** novas e publicadas antes do merge:
  - o gestor lê e grava;
  - o consultor lê, porque o cartão dele lê o documento do mês;
  - o professor não lê;
  - ninguém apaga.

  O teste das regras compara as chaves que o app grava com as que a regra aceita.

### O acompanhamento (proposta B)

- **Lista à esquerda:** as metas do mês, cada uma com um anel de percentual e "Faltam X" ou "Batida".
- **Painel à direita, só da meta escolhida:**
  - o anel grande;
  - o número feito, sobre o alvo;
  - a pílula do ritmo: "No ritmo, fecha em R$ 56.833" em âmbar quando não chega ao alvo, e em verde quando chega;
  - na meta de faturamento e na de receita, a **curva do mês dia a dia**, com o feito até hoje, o caminho para bater e o tracejado para onde o ritmo de hoje leva;
  - o **ranking dos consultores**, quando a meta foi dividida.
- **O ritmo:** é o feito até hoje dividido pelos dias que passaram, vezes os dias do mês. Não vale para Alunos ativos, que é uma foto do dia.
- **O mês:** fica no endereço (`mes=AAAA-MM`), com as setas, como nas outras telas. O mês fechado mostra o resultado final, sem o ritmo.
- **A meta escolhida** também fica no endereço (`meta=<id>`), para o F5 manter a seleção.

### Os efeitos visuais

- O painel da meta tem fundo escuro, do azul da marca ao azul-marinho, com um brilho laranja no canto.
- Ao abrir ou trocar de meta:
  - a curva se desenha;
  - o anel enche até o percentual;
  - o número sobe contando;
  - o ponto de hoje pulsa;
  - o tracejado do ritmo aparece por último.
- A meta batida ganha o anel verde e um reflexo que passa pelo cartão.
- Tudo isso para com o `prefers-reduced-motion`, pelo bloco de movimento reduzido do `index.css`.

### Configurar as metas

- **"Configurar metas"** abre a lista das metas do mês. Cada uma tem o anel, o nome, o alvo e o botão Editar. Embaixo ficam **"+ Nova meta"** e **"Copiar de outubro"**, que copia as metas do mês anterior para o mês aberto. Esse botão só aparece quando o mês aberto está vazio.
- **Nova meta, em três passos,** uma pergunta por tela:
  1. **"O que você quer medir?"** Quatro cartões: Faturamento, Receita, Alunos ativos e Vendas de um contrato. Com Vendas de um contrato, o passo pede também o contrato.
  2. **"Qual a meta?"** Um campo grande e os atalhos para comparar: o resultado do mês anterior, a média de 3 meses e +10% do mês anterior.
  3. **"Quer dividir entre os consultores?"** Os botões "Dividir igual" e "Não dividir", um campo por consultor e a soma conferida com o alvo. A soma não pode passar do alvo.
- **Editar** abre os mesmos três passos, já preenchidos.
- **Os consultores** da divisão são os que vendem e estão ativos (`isSeller`).

### Leitura

- O documento do mês é assinado pela tela e pelo cartão do consultor, preso ao portão de ociosidade.
- A Receita lê os títulos pagos do mês (`where('recebimento.data', ...)` no intervalo do mês). Isso pede um índice novo, que entra no `firestore.indexes.json` e é publicado junto com as regras.
- Faturamento, Vendas de um contrato e Alunos ativos usam os contratos e os clientes que o app já carrega.

## Testes

- `contratosRegras.test.js`: a leitura dos três campos de comissão e a cópia na venda.
- `metas/medir.test.js`, para cada tipo de meta:
  - a conta do mês;
  - o percentual de cada contrato;
  - a venda que nunca valeu;
  - a divisão por pessoa;
  - o ritmo;
  - o mês fechado.
- Regras de `stronix_metas`.
- Comportamento (jsdom):
  - os três passos da Nova meta, com a soma da divisão e o tipo Vendas de um contrato;
  - a troca de meta na lista;
  - o cartão do consultor só com a parte dele;
  - nada aparece sem o módulo.

## Divisão em PRs

1. **Comissão no contrato:** os três campos na gaveta, a coluna na tabela e a cópia `comissaoRegra` na venda. Entra depois do PR 2 do Financeiro, porque mexe na venda.
2. **Metas, dados e configuração:** `stronix_metas`, as regras, o item no trilho, a lista do mês e a Nova meta em passos.
3. **Metas, acompanhamento:** o `medir.js`, a lista com os anéis, o painel com a curva e o ranking, os efeitos, o índice da Receita e o cartão do consultor na Meta diária.

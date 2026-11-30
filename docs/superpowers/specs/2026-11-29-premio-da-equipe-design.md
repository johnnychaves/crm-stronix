---
status: revisão
data: 2026-11-29
---

# Prêmio da equipe

Pedido do Johnny em 29/11/2026: quando **a academia** bate uma meta ou um nível dela, um prêmio é dividido entre os consultores **de forma meritocrática**, com uma parte maior para quem fez mais.

**É produto, não a cópia de uma academia.** O valor do prêmio, o jeito de dividir e quem participa são escolhas de cada academia.

Mockup aprovado: `docs/superpowers/specs/mockups/2026-11-29-premio-da-equipe.html`, com as telas A regra, Prévia do consultor e Painel da meta e mês da equipe.

Este projeto parte de duas specs:
- `2026-11-29-comissoes-design.md`, que deixou o prêmio de equipe fora da primeira entrega;
- `2026-11-29-niveis-de-meta-design.md`, de onde vêm os níveis e a escolha entre "só o mais alto" e "soma".

## Para quem vale

Tudo fica atrás do Stronix 2.0 (módulo `faltosos`), como as Comissões. Sem o módulo, nada muda.

## Fora do escopo

- **Prêmio em percentual do que a academia fez.** O prêmio é um valor fixo por regra (decisão do Johnny).
- **Comissão OTE,** que é outro projeto.

## 1. A regra "Prêmio da equipe"

É um terceiro tipo de regra em Comissões, ao lado de "Por venda" e "Por meta batida". A gaveta pede:

- **Nome.**
- **Qual meta da academia e qual nível.** É a mesma escolha da regra por meta batida: o tipo de meta (e o contrato, em vendas de um contrato) e um dos níveis da lista da academia.
- **Valor do prêmio,** em reais, obrigatório e maior que zero. É o valor inteiro que vai ser dividido.
- **Como dividir:**
  - **"Proporcional ao que cada um fez"** (o padrão);
  - **"Igual entre todos".**
- **Para quem vale:** todos os consultores ou uma lista, como na regra por venda.
- **Simulação:** com as vendas do mês de agora, mostra quanto cada um levaria.

Na lista de regras, a regra do prêmio aparece com as etiquetas da meta, do nível e do jeito de dividir, e com o valor do prêmio.

## 2. Quando paga

- **Quando a academia bate:** o prêmio é dividido quando o total da academia naquela meta chega ao valor daquele nível no mês. Vale o total da academia, e não a parte de cada um, então funciona também com a meta sem divisão.
- **Sem meta ou sem nível:** se o mês não tem aquela meta, ou a meta não usa aquele nível, o prêmio não paga. A tela avisa, como já avisa na regra por meta batida.
- **Vários níveis:** a escolha da academia "Quem bate mais de um nível da mesma meta" (`niveisMeta`) vale também aqui.
  - **Só o mais alto** (o padrão): das regras de prêmio da mesma meta, só pagam as do nível mais alto que a academia bateu.
  - **Soma:** pagam todas as regras dos níveis batidos.
  - Nos dois casos, duas regras de prêmio do mesmo nível somam.
- **Junto com as outras regras:** o prêmio da equipe e a regra individual por meta batida são tipos diferentes, então os dois pagam e se somam.

## 3. Como divide

**"O que cada um fez"** é a mesma medida da meta, contada para cada pessoa:
- **Faturamento:** o que a pessoa vendeu.
- **Receita:** o que entrou dos contratos dela.
- **Alunos ativos:** a carteira dela.
- **Vendas de um contrato:** quantas vendas ela fez.

A pessoa é o responsável pelo contrato (`consultantId`), como em toda a comissão.

**Quem entra na divisão:** as pessoas de "Para quem vale" que fizeram alguma coisa naquela meta. Quem não fez nada não recebe.

**Proporcional:** cada pessoa recebe o prêmio vezes o que ela fez, dividido pelo que fez o grupo inteiro que entra na divisão.
- O prêmio sai inteiro.
- Se o gestor tirou alguém do rateio, a parte dessa pessoa se espalha entre os outros.
- O que foi feito por quem está fora do grupo, como um gestor que vendeu sem estar na lista, conta para a academia bater a meta, mas não entra na divisão.

**Igual:** cada um do grupo recebe a mesma parte.

**Centavos:** a conta é em centavos, arredondada para baixo. O centavo que sobra vai para quem fez mais e, no empate, pela ordem do nome.

## 4. Onde aparece

- **Prévia do consultor no Início:**
  - O painel ganha a parte "Prêmio da equipe", com a parte da pessoa e o valor do prêmio inteiro.
  - O "De onde vem" ganha a linha do prêmio, com a meta, o nível e quanto do que a equipe fez veio da pessoa ("40% do que a equipe vendeu").
- **Comissões do mês (gestor):** a tabela ganha a coluna "Prêmio da equipe".
- **Extrato em PDF:** traz as linhas de prêmio.
- **Metas da academia:**
  - O painel da meta mostra, por nível, o prêmio em jogo: batido, "vale este, o mais alto" ou quanto falta.
  - Quando algum prêmio está valendo, mostra como ele se divide agora, pessoa por pessoa, com o percentual.
- **Fechamento:** congela as linhas de prêmio de cada pessoa, como as outras.

O prêmio não vem de uma venda, então a venda cancelada depois do fechamento não gera desconto no prêmio. No modo "no recebimento", o prêmio segue a meta, que já mede o recebido na meta de receita.

## 5. Dados e regras do Firestore

- **A regra** (`stronix_comissao_regras`):
  - `tipo` ganha o valor `'equipe'`.
  - O valor do prêmio usa o `fixoCentavos` que já existe, obrigatório nesse tipo. O `percentual` fica `null`.
  - A meta e o nível usam `metaTipo`, `metaPlanoId` e `metaNivelId`, como na regra por meta batida.
  - "Para quem vale" usa `pessoas`.
  - Entra a chave nova `rateio`: `'proporcional'` ou `'igual'` no prêmio, e `null` nos outros tipos.
  - **A regra do Firestore muda:**
    - `'equipe'` passa a ser aceito no `tipo`;
    - `rateio` entra no `hasOnly` e no `hasAll`, com o valor conferido pelo tipo;
    - o `metaNivelId` passa a valer também no `'equipe'`.
- **O fechamento** (`stronix_comissao_fechamentos/{mes}/pessoas/{userId}`):
  - Ganha `premios`, a lista das linhas de prêmio, e `porPremio`, a soma.
  - O `total` passa a somar o prêmio.
  - **A regra do Firestore muda:** as duas chaves entram no `hasOnly` e no `hasAll`, `premios` como lista.
- **Compatibilidade:** os documentos de fechamento gravados antes, sem as chaves, são lidos com prêmio zero.

As mudanças de regra são publicadas logo antes do merge. A versão do app de antes não grava regra nem fechamento com as chaves novas, então o merge vem logo depois da publicação. O teste de regras compara as chaves que o app grava com as que a regra aceita.

## Exemplo na gaveta

Pedido do Johnny em 29/11/2026, no mesmo PR: "conforme o gestor vai registrando as comissões, mostrar o exemplo do que vai sair de comissão mediante a configuração". Vale para os três tipos de regra.

- **Onde:** o bloco "Como fica", no fim da gaveta. Ele muda a cada campo que o gestor mexe, antes de salvar, e diz que é uma simulação e que o valor final sai no fechamento do mês.
- **1. Uma frase de exemplo:**
  - **Por venda:** o primeiro contrato à venda do catálogo que gera comissão e passa nos filtros (tipo de venda e contratos), com o valor da venda e quanto a regra paga: "Uma matrícula nova do Clube+ Start, de R$ 1.308,00, paga R$ 95,40 (5% + R$ 30,00)." O tipo de venda é o primeiro marcado, ou a matrícula nova quando a regra vale para todos. No recebimento, a frase termina com "conforme as parcelas forem pagas". Sem contrato que passe: "Nenhum contrato à venda passa nesses filtros."
  - **Por meta batida:** "Quem bater a parte dele na Supermeta de faturamento recebe R$ 300,00." No percentual, "recebe 2% do que fez", e, quando a meta do mês tem divisão, o exemplo de quem fez mais nela: "Ana Souza, com R$ 18.900,00, receberia R$ 378,00." Sem artigo antes do nome, porque o sistema não sabe o gênero de ninguém.
  - **Prêmio da equipe:** a simulação do mockup, que divide o prêmio pelo que cada um fez no mês de agora, como se o nível tivesse sido batido.
- **2. "Neste mês, com o que já foi feito até agora":**
  - quanto esta regra sozinha pagaria a cada consultor e o total;
  - pela mesma conta do `calcular.js` (o `calcularComissoes` só com a regra do rascunho), com os contratos, os títulos e as metas do mês aberto;
  - no recebimento, pelo recebido.
  - Quem não recebe nada não aparece. Sem ninguém: "Até agora, esta regra não pagaria nada em novembro." O desconto de cancelamento fica de fora, porque ele não é de uma regra.
- **Antes de ter o que mostrar** (sem valor, ou sem a meta), o bloco diz o que falta.
- **Acessibilidade:** o bloco não é região viva, para não repetir a cada tecla. Quem usa leitor de tela chega a ele pela navegação, logo depois dos campos.
- **Dados:** só lê. Não há regra nova no Firestore.

## 6. Testes

- **`comissoesCalcular.test.js`:**
  - **Quando paga:** a academia bate e não bate; a meta sem divisão; o mês sem a meta ou sem o nível.
  - **Divisão:** a proporcional, a igual e o centavo que sobra, com o empate.
  - **Quem entra:** quem fez zero; quem está fora de "Para quem vale", com a parte se espalhando entre os outros.
  - **Níveis:** "só o mais alto" e "soma"; duas regras de prêmio do mesmo nível.
  - **Com as outras regras:** o prêmio junto com a regra individual por meta.
  - **Fechamento:** com o prêmio congelado, e o fechamento antigo sem as chaves.
- **Regras:**
  - a validação na gaveta: o valor obrigatório, o `rateio` e o nível;
  - o que se grava;
  - o texto e as etiquetas da linha.
- **Regras do Firestore:** as chaves novas da regra e do fechamento.
- **Comportamento (jsdom):**
  - a gaveta com o tipo novo e a simulação;
  - a prévia com o prêmio;
  - a coluna na tabela do mês;
  - o painel da meta com os prêmios por nível;
  - o bloco "Como fica" da gaveta, nos três tipos de regra.

## Divisão em PRs

Um PR só: a regra, a conta, a prévia, a tabela do mês, o fechamento, o extrato, o painel da meta e as duas mudanças de regra do Firestore, publicadas logo antes do merge.

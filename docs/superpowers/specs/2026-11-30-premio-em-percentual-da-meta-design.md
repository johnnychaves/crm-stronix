---
status: revisão
data: 2026-11-30
---

# Prêmio da equipe em percentual da meta

Pedido do Johnny em 30/11/2026. Hoje o prêmio da equipe é um valor fixo na regra. Como a meta muda todo mês, o prêmio deveria mudar junto, sem o gestor editar a regra a cada mês. No caso da STRONIX:
- bateu a Meta, o prêmio é 1% da Meta 1;
- bateu a Supermeta, 1,5% da Meta 1;
- bateu a Hipermeta, 2% da Meta 1.

**É produto, não a cópia de uma academia** (regra do Johnny): o jeito da STRONIX entra como uma configuração possível, e o valor fixo de hoje continua valendo para quem quiser.

Esta spec parte de `2026-11-29-premio-da-equipe-design.md` e de `2026-11-29-niveis-de-meta-design.md`. Não tem mockup próprio: a gaveta só ganha uma escolha e um campo, no mesmo desenho dos que já existem.

## Para quem vale

Tudo fica atrás do Stronix 2.0 (módulo `faltosos`). Sem o módulo, nada muda.

## 1. O valor do prêmio na gaveta

"Valor do prêmio" vira uma escolha com duas opções:

- **Valor fixo** (o padrão, como hoje): o prêmio é o mesmo todo mês, por exemplo R$ 1.500.
- **Percentual da meta da academia:** o prêmio é um percentual do valor da meta do mês. O gestor escolhe a base:
  - **"Da Meta 1"** (o primeiro nível da lista da academia, com o nome que ela tiver): o percentual incide sobre o valor do primeiro nível, qualquer que seja o nível da regra. É o caso da STRONIX: a regra da Supermeta paga 1,5% da Meta 1.
  - **"Do próprio nível"**: o percentual incide sobre o valor do nível da regra. A regra da Supermeta paga 1,5% do valor da Supermeta.

Quando o gestor escolhe a base, a gaveta mostra o nome do primeiro nível da lista da academia no lugar de "Meta 1". O percentual só vale nas metas em dinheiro, faturamento e receita, como no resto das Comissões. Nas outras metas, só o valor fixo aparece.

## 2. A conta

- **O prêmio do mês:** é o percentual vezes o valor da base no mês, arredondado para baixo no centavo. Depois ele é dividido como hoje, proporcional ou igual, entre quem está em "Para quem vale" e fez alguma coisa.
- **Quando paga:** a regra só paga quando a academia bate o nível da regra, como hoje. A base só diz o tamanho do prêmio.
- **Níveis:** o "só o mais alto / soma" continua valendo. Com o padrão, a academia que bate a Hipermeta recebe só o prêmio da Hipermeta (no caso da STRONIX, 2% da Meta 1).
- **Mês sem a base:** se o mês não tem a meta, ou a meta não usa o nível da regra, a regra não paga e a tela avisa, como hoje. A base "Da Meta 1" sempre existe quando a meta existe, porque o primeiro nível é obrigatório.
- **Fechamento:** congela o valor do prêmio daquele mês, como já acontece com as outras linhas.

## 3. Onde aparece

- **Lista de regras:** o valor diz a forma, por exemplo "1,5% da Meta" ou "1,5% da Supermeta", e o valor fixo continua "R$ 1.500,00".
- **"Como fica" da gaveta:** a frase usa o mês aberto, por exemplo: "1,5% da Meta de dezembro (R$ 45.000,00): prêmio de R$ 675,00". Depois vem a simulação da divisão, como hoje. Sem meta no mês, a frase diz que o prêmio sai quando a meta do mês for montada.
- **Painel da meta:** em Metas da academia, os prêmios por nível mostram o valor do mês já calculado.
- **Prévia, tabela do mês, extrato e fechamento:** mostram o valor do mês. A linha do prêmio traz a forma no texto da regra.

## 4. Dados e regras do Firestore

Muda a regra de comissão do tipo `'equipe'` (`stronix_comissao_regras`):

- **O valor do prêmio:** a regra de prêmio pode ter
  - `fixoCentavos`, com `percentual` e `percentualBase` `null` (como hoje); ou
  - `percentual`, com `percentualBase` e `fixoCentavos` `null`.
- **A base:** a chave `percentualBase`, que já existe (meta individual), ganha no prêmio dois valores:
  - `'alvoBase'`: o primeiro nível;
  - `'alvo'`: o próprio nível.
- **A regra por meta batida não muda:** continua com `'feito'`, `'excedente'` e `'alvo'`, e não aceita `'alvoBase'`.
- **A regra do Firestore muda:** a condição do tipo `'equipe'` passa a aceitar as duas formas do valor, e a da `percentualBase` passa a aceitar `'alvoBase'` e `'alvo'` no prêmio com percentual. Nenhuma chave nova entra no `hasOnly`.
- **Regras antigas:** as regras de prêmio gravadas antes, com valor fixo, continuam iguais.

A mudança de regra é publicada logo antes do merge, com o OK do Johnny, e o merge vem em seguida.

## 5. Testes

- **`comissoesCalcular.test.js`:**
  - **A conta do prêmio:** o prêmio em percentual com as duas bases, nos três níveis, e o arredondamento.
  - **Quando não paga:** o mês sem a meta ou sem o nível.
  - **Níveis:** "só o mais alto" e "soma".
  - **Compatibilidade:** a regra de valor fixo continua igual.
  - **O caso da STRONIX:** 1%, 1,5% e 2% da Meta 1.
- **Regras:**
  - a validação: valor fixo ou percentual, a base, a meta em dinheiro;
  - o que se grava;
  - o texto do valor.
- **Regras do Firestore:** as duas formas do prêmio, e a `'alvoBase'` recusada na regra por meta batida.
- **Comportamento (jsdom):**
  - a gaveta com a escolha do valor e da base;
  - o "Como fica" com o prêmio do mês;
  - o painel da meta com o valor calculado.

## Divisão em PRs

Um PR só, com a mudança de regra do Firestore publicada logo antes do merge.

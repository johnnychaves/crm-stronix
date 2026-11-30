---
status: revisão
data: 2026-11-30
---

# Meta individual na comissão

Pedido do Johnny em 29/11/2026. Ele quer que o consultor que bate a meta pessoal ganhe um percentual a mais, por exemplo 1%, além da comissão dos planos vendidos e do prêmio da equipe. Ele também quer que o gestor dê percentuais diferentes para consultores diferentes.

Este ajuste faz duas coisas na regra "Por meta batida" das Comissões:
- ela ganha o "Para quem vale", que as outras regras já têm;
- quando paga em percentual, o gestor escolhe a **base** sobre a qual o percentual incide.

**É produto, não a cópia de uma academia.** A base fica como escolha de cada regra.

Este ajuste parte de três specs:
- `2026-11-29-comissoes-design.md`;
- `2026-11-29-niveis-de-meta-design.md`;
- `2026-11-29-premio-da-equipe-design.md`.

Não tem mockup próprio: a gaveta só ganha dois campos, no mesmo desenho dos que já existem.

## Para quem vale

Tudo fica atrás do Stronix 2.0 (módulo `faltosos`). Sem o módulo, nada muda.

## 1. "Para quem vale" na regra por meta batida

- **O campo:** é o mesmo das outras regras, com "Todos os consultores" (o padrão) ou "Escolher pessoas".
- **Quem recebe:** só as pessoas da lista que batem a própria parte daquele nível da meta.
- **Valores diferentes por pessoa:** o gestor faz uma regra para cada pessoa ou grupo, cada uma com o seu valor. Por exemplo, "Meta individual da Ana: 1%" e "Meta individual do Bruno: 1,5%".
- **Mais de uma regra para a mesma pessoa:** as regras que valem para ela no mesmo nível se somam, como hoje.
- **Níveis:** o "só o mais alto / soma" continua valendo como hoje.

## 2. A base do percentual

Quando a regra por meta batida paga em percentual ("% do que a pessoa fez"), a gaveta pergunta **"Sobre o quê"**. São três opções:

| Base | Como conta | Exemplo: parte de R$ 45 mil, 1%, a pessoa fez R$ 50 mil |
|---|---|---|
| **Tudo o que a pessoa fez** (o padrão, como hoje) | o percentual sobre o que a pessoa fez no mês, naquela meta | 1% de R$ 50 mil = R$ 500 |
| **Só o que passou da meta** | o percentual sobre o que a pessoa fez acima da parte dela naquele nível | 1% de R$ 5 mil = R$ 50 |
| **O valor da meta** | o percentual sobre a parte da pessoa naquele nível, que não muda com o quanto ela passou | 1% de R$ 45 mil = R$ 450 |

Regras da conta:

- **O nível que vale:** é sempre o da regra. Na Supermeta de R$ 52 mil, "o valor da meta" paga 1% de R$ 52 mil, e "só o que passou" paga 1% do que passou dos R$ 52 mil.
- **Antes de bater:** a pessoa que não bateu a parte dela naquele nível não recebe nada daquela regra, em nenhuma base.
- **Mais de um nível batido:** a regra de cada nível usa a parte daquele nível. Com "só o mais alto", paga só a regra do nível mais alto. Com "soma", pagam todas.
- **Metas em dinheiro:** a base só existe no percentual, e o percentual só existe nas metas em dinheiro (faturamento e receita), como hoje.
- **Arredondamento:** é o mesmo do percentual de hoje, o centavo.
- **Valor fixo:** com "R$ fixo", não há base e nada muda.

## 3. Onde aparece

- **Lista de regras:**
  - O valor diz a base: "1% do que fez", "1% do que passou da meta" e "1% do valor da meta".
  - As etiquetas mostram as pessoas quando a regra escolhe pessoas, como nas outras regras.
- **"Como fica" da gaveta:**
  - A frase usa a base, por exemplo: "1% do que passou da meta: a Ana, com R$ 50.000,00 e parte de R$ 45.000,00, receberia R$ 50,00".
  - A simulação do mês considera só as pessoas da lista.
- **Prévia, tabela do mês, extrato e fechamento:** a linha da meta mostra a base no texto da regra, e o fechamento congela a base com a regra.

## 4. Dados e regras do Firestore

A regra de comissão (`stronix_comissao_regras`) muda assim:

- **`pessoas`:** a regra por meta batida passa a gravar a lista, que hoje vai sempre vazia nesse tipo. A regra do Firestore já aceita a lista.
- **`percentualBase`, chave nova:**
  - Vale `'feito'`, `'excedente'` ou `'alvo'` na regra por meta batida com percentual.
  - Vale `null` em todo o resto: regra por venda, prêmio da equipe e regra por meta batida com valor fixo.
  - Ausente vale `'feito'`, então as regras de antes continuam pagando como hoje.
- **A regra do Firestore muda:**
  - `percentualBase` entra no `hasOnly` e no `hasAll`;
  - o valor é conferido pelo tipo e pelo percentual.

Todo lugar que grava regra de comissão manda a chave nova, inclusive a migração da comissão do contrato.

A mudança de regra é publicada logo antes do merge, com o OK do Johnny, e o merge vem em seguida. A versão do app de antes não manda a chave nova.

## 5. Testes

- **`comissoesCalcular.test.js`:**
  - as três bases, na Meta e na Supermeta;
  - quem não bateu não recebe;
  - "só o mais alto" e "soma" com bases;
  - a regra antiga sem `percentualBase` pagando como hoje;
  - "Para quem vale" na regra por meta batida;
  - duas regras de pessoas diferentes com valores diferentes.
- **Regras:**
  - a validação;
  - o que se grava, nos três tipos;
  - o texto do valor;
  - as etiquetas.
- **Regras do Firestore:** a chave nova.
- **Comportamento (jsdom):** a gaveta com "Sobre o quê" e "Para quem vale" na regra por meta batida, e o "Como fica" com cada base.

## Divisão em PRs

Um PR só, com a mudança de regra do Firestore publicada logo antes do merge.

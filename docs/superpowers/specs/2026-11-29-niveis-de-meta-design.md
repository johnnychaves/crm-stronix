---
status: revisão
data: 2026-11-29
---

# Níveis de meta

Pedido do Johnny em 29/11/2026. O gestor cria **níveis de meta** (Meta, Supermeta, Hipermeta e os que quiser). Na comissão por meta batida, ele escolhe a meta e o nível numa lista, sem digitar nada.

**É produto, não a cópia de uma academia.** Os nomes, a quantidade de níveis e o jeito de pagar são escolhas de cada academia.

Mockup aprovado: `docs/superpowers/specs/mockups/2026-11-29-niveis-de-meta.html`, com as telas Níveis da academia, Valor e divisão por nível, Acompanhamento e Regra de comissão.

## Para quem vale

Tudo fica atrás do Stronix 2.0 (módulo `faltosos`), como as Metas da academia e as Comissões. Sem o módulo, nada muda.

## Fora do escopo

- **Comissão OTE** (variável alvo pago em rampa, com gatilho, acelerador e teto). É o projeto seguinte, com spec própria, e vai usar a mesma medida de quanto cada um fez da própria meta.
- **Nível diferente por tipo de meta.** A lista de níveis é uma só para a academia. Cada meta usa os níveis que quiser.

## 1. Os níveis da academia

- **Onde fica:** em Configurações → Administrativo → Metas da academia, o botão **Níveis**, ao lado de "Configurar metas", abre a lista. Só o gestor mexe.
- **A lista:** em ordem, do menor para o maior.
  - Os nomes valem para todo mês. Os valores são de cada meta, mês a mês.
  - O primeiro nível, com o nome padrão "Meta", é obrigatório. Ele é a meta de sempre e não sai da lista, mas pode ser renomeado.
  - A lista tem no máximo 5 níveis. O nome vai até 30 caracteres, e dois níveis não podem ter o mesmo nome (sem contar acento e caixa).
- **O que dá para mudar:**
  - Renomear sempre pode.
  - O nível novo entra no fim da lista.
  - Um nível usado em alguma meta, de qualquer mês, ou em alguma regra de comissão não sai da lista e não muda de lugar. Mudar a ordem trocaria o que é "o mais alto" nos meses já montados. Os botões de subir, descer e excluir aparecem desligados, com o motivo.
- **Sem lista gravada,** a academia tem só o nível "Meta". É o caso de toda academia hoje.

## 2. A meta do mês

- **Valor por nível:** o passo 2 do editor ("Qual a meta de faturamento em dezembro?") ganha um campo por nível da academia, com quanto cada um fica acima da Meta ("+16% da Meta").
  - A Meta é obrigatória. O nível deixado em branco não vale para aquela meta. Alunos ativos, por exemplo, pode ter só a Meta.
  - Cada nível usado precisa ser maior que o nível usado logo abaixo dele.
- **Divisão por nível:** o passo 3 vira uma grade, com uma linha por consultor e uma coluna por nível usado.
  - **"Proporcional à Meta"** preenche os níveis acima da Meta na mesma proporção da Meta: a parte da pessoa vezes o valor do nível dividido pelo valor da Meta, arredondada para o centavo, ou para a unidade nas metas em quantidade.
  - **"Dividir igual"** divide cada nível em partes iguais. **"Não dividir"** limpa a grade.
  - Qualquer valor pode ser trocado à mão depois, e a célula trocada fica marcada.
  - Embaixo de cada nível aparecem a soma e "igual à meta" ou "faltam R$ X". A soma pode ficar abaixo do nível, nunca acima.
  - A parte de uma pessoa num nível não pode ser menor que a parte dela no nível de baixo.
  - Se a pessoa não tem parte num nível, ela não bate aquele nível.
- **"Copiar do mês anterior"** leva os níveis, os valores e a divisão, como já leva a meta. Ficam de fora quem não vende mais e o nível que saiu da lista.

## 3. O acompanhamento

A medida (`src/lib/metas/medir.js`) passa a dizer, por meta e por pessoa da divisão:
- **o nível mais alto já batido;**
- **o próximo nível e quanto falta para ele.**

A conta do quanto foi feito não muda.

- **Metas da academia:**
  - A lista diz "Meta batida · faltam R$ 6.700 para a Supermeta".
  - No painel, o anel mede o caminho até o próximo nível, ou o último nível quando todos foram batidos. A pílula diz o nível batido e o que falta.
  - Embaixo do anel fica a trilha com os níveis marcados e um ✓ nos batidos. Ela começa em 60% da Meta, para os níveis não ficarem colados.
  - A curva do mês ganha uma linha tracejada por nível.
  - No ranking, cada pessoa tem a barra com os níveis da própria parte e a etiqueta do nível que bateu.
- **"Suas metas do mês" (Meta diária) e as metas do Início:** mostram a parte da pessoa com o mesmo texto, "Meta batida · faltam R$ 900 para a Supermeta".
- **Aviso "Meta batida" no Início e no sino:**
  - O aviso sai a cada nível alcançado, com o nome do nível no texto ("Supermeta de faturamento batida").
  - O id da Meta continua o de hoje, `meta:<mes>:<metaId>`, para ninguém receber de novo um aviso já lido.
  - Os outros níveis ganham `meta:<mes>:<metaId>:<nivelId>`, e a parte da pessoa, `:parte` no fim.

## 4. A comissão

- **A regra por meta batida escolhe a meta e o nível:**
  - Na gaveta da regra, "Qual meta" é uma lista com os tipos de meta (e o contrato, em vendas de um contrato). Abaixo do tipo escolhido aparecem os níveis da academia, para escolher um.
  - A lista mostra só os níveis cadastrados, então não dá para escolher um nível que não existe.
  - A regra vale para todo mês em que aquela meta tem aquele nível.
- **A escolha da academia** em `stronix_config/comissoes.niveisMeta`, na tela de Comissões, num cartão "Quem bate mais de um nível da mesma meta":
  - **Recebe só o nível mais alto** (o padrão). Das regras que a pessoa bateu numa mesma meta, só pagam as do nível mais alto que ela bateu.
  - **Soma os níveis.** Pagam todas as regras dos níveis que ela bateu.
  - Um exemplo embaixo muda com a escolha.
  - Duas regras do mesmo nível sempre somam, nos dois modos.
- **A conta** (`src/lib/comissoes/calcular.js`):
  - A pessoa bate o nível quando o que fez chega à parte dela naquele nível.
  - A regra em percentual continua pagando o percentual do que a pessoa fez.
  - A linha por meta passa a guardar o nível (id e nome), e a prévia e o extrato mostram "Faturamento · Supermeta".
- **O fechamento** congela o nível de cada linha e a escolha `niveisMeta` junto com as regras e a configuração do momento.

## 5. Dados e regras do Firestore

- **A lista de níveis:**
  - Fica em `stronix_config/metas.niveis`, uma lista `{ id, nome }` em ordem, com `atualizadoPorId` e `atualizadoEm`.
  - O primeiro nível tem o id fixo `meta`. Os outros têm `nivel-` mais 6 caracteres sorteados.
  - A regra geral de `stronix_config` já deixa o gestor gravar, então este documento não pede regra nova.
- **A meta do mês** (`stronix_metas/{AAAA-MM}`):
  - `alvo` e `divisao` continuam sendo o nível Meta.
  - Os outros níveis entram em `niveis`, um mapa `{ [nivelId]: { alvo, divisao } }`.
  - A regra de `stronix_metas` não olha dentro da lista de metas, então não muda.
- **A regra de comissão** (`stronix_comissao_regras`):
  - Ganha `metaNivelId`, que é `null` ou ausente no nível Meta.
  - **A regra do Firestore muda:** a chave entra no `hasOnly` e no `hasAll`, como texto ou `null`.
- **A configuração das Comissões** (`stronix_config/comissoes`):
  - Ganha `niveisMeta`, que é `'alto'` (o padrão, quando ausente) ou `'soma'`.
  - **A regra do Firestore muda:** a chave entra no `hasOnly`, com o valor conferido.

As duas mudanças de regra são publicadas antes do merge do PR que as usa. O teste de regras compara as chaves que o app grava com as que a regra aceita.

## 6. O que já existe continua valendo

- As metas montadas antes viram o nível Meta, sem script, porque `alvo` e `divisao` não mudam de lugar.
- As regras de comissão por meta de antes, sem `metaNivelId`, apontam para o nível Meta.
- Os meses já fechados continuam com as linhas congeladas. Linha sem nível é lida como nível Meta.
- Os avisos já lidos de meta batida continuam lidos.

## 7. Testes

- **`metas.test.js`:**
  - a validação dos níveis: a Meta obrigatória, a ordem crescente, o nível em branco;
  - a divisão por nível: a soma nunca acima do nível, a parte nunca menor que a do nível de baixo;
  - o "Proporcional à Meta" e o "Copiar do mês anterior" com níveis.
- **`medir.test.js`:**
  - o nível batido e o próximo, na meta e por pessoa;
  - a pessoa sem parte num nível;
  - a meta antiga, sem `niveis`, com o resultado de hoje.
- **`niveis` (a lista da academia):**
  - o nome repetido;
  - o limite de 5;
  - o nível em uso não sai nem muda de lugar.
- **`comissoesCalcular.test.js`:**
  - a regra por nível;
  - "só o mais alto" e "soma";
  - duas regras do mesmo nível somando;
  - a regra antiga apontando para a Meta;
  - o fechamento com o nível.
- **`avisosNovos.test.js`:** um aviso por nível, com o id da Meta igual ao de hoje.
- **Regras do Firestore:** as chaves novas da regra de comissão e da configuração.
- **Comportamento (jsdom):**
  - a lista de níveis;
  - a grade da divisão, com o "Proporcional à Meta" e a célula à mão;
  - o painel com a trilha;
  - a gaveta da regra com o nível;
  - o cartão "Quem bate mais de um nível".

## Divisão em PRs

1. **Os níveis nas metas:** a lista de níveis, o editor com o valor e a divisão por nível, a medida, o acompanhamento (Metas, Início e Meta diária) e os avisos por nível. Sem regra nova do Firestore.
2. **Os níveis na comissão:** a regra com o nível, a escolha "só o mais alto" ou "soma", a conta, a prévia, o fechamento e o extrato. Traz as duas mudanças de regra, publicadas antes do merge.

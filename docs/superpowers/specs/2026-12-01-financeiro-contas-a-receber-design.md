---
status: revisão
---

# Financeiro da academia: cobrança, contas a receber e caixa do dia

Projeto A do Financeiro, depois do Financeiro do cliente (PRs #343 e #344) e do lançamento de contrato (PRs #369, #370 e #375). Decidido com o Johnny em 01/12/2026. Mockup aprovado: opção C de `mockups/2026-12-01-financeiro-contas-a-receber.html` (fila de cobrança), com as janelas da aba "Ações".

Os projetos seguintes ficam fora desta spec, cada um com a sua:

| Projeto | O que é |
|---|---|
| B | Títulos dos contratos antigos (Next Fit) e o Corrigir refazendo as parcelas, com o adicional no meio do contrato. O trancamento empurrar as parcelas entra aqui, como pergunta. |
| C | Comprovante para o cliente, valor líquido com a taxa da maquininha, juros e multa por atraso. |
| D | Cobrança ativa: lembrete pelo Stronizap, link de Pix ou boleto por aluno. |
| E | Recorrência (No Limit com cobrança mensal no cartão). |
| Fora | O acerto do cancelamento (multa, matrícula e devolução), por decisão do Johnny. |
| Futuro | Os menus Serviços (em Contratos) e Estoque, de onde a cobrança avulsa vai escolher o item. |

## O problema

Os títulos só aparecem dentro da ficha de cada cliente. Ninguém consegue responder "quem está devendo agora", "o que vence esta semana" ou "o que entrou hoje", e não há como trocar o vencimento de uma parcela, renegociar uma dívida ou lançar uma cobrança que não veio de uma venda (reavaliação, camiseta, diária).

## Decisões

1. **Quem entra:** gestor e consultor, e os dois veem a academia inteira. O professor não entra (a regra de leitura de `stronix_titulos` já o barra).
2. **Trocar vencimento:** gestor e consultor, sempre com motivo.
3. **Renegociar:** gestor e consultor, com qualquer valor (inclusive desconto), sempre com motivo. Só parcelas em aberto de um mesmo contrato, e as novas nascem nesse contrato.
4. **Nova cobrança:** dentro de um contrato do cliente ou avulsa, sem contrato. A avulsa é texto livre (descrição e valor) até existirem os menus Serviços e Estoque.
5. **A avulsa recebida** entra no caixa e na meta de Receita da academia, sem dono: não entra na parte de nenhum consultor nem na comissão.
6. **Caixa do dia:** só relatório. Não há fechamento, conferência nem trava do dia.
7. **Menu:** item novo, Financeiro, com a tela em fila (opção C).
8. **Mensagem do Conversar:** "Oi, Carla! Tudo bem? Passando para lembrar da parcela de R$ 273,90 do seu Clube+ Flow, que venceu em 10/11. Posso te ajudar a acertar?" Com mais de uma parcela: "…das 3 parcelas do seu Clube+ Flow, que somam R$ 821,70. A mais antiga venceu em 10/11. Posso te ajudar a acertar?". Na avulsa, a descrição no lugar do plano. Ela entra pronta na caixa e nunca é enviada sozinha.
9. **Leitura:** consultas por janela e totais pela soma do próprio Firestore (`getAggregateFromServer` com `sum` e `count`). Sem resumo gravado e sem função nova na Vercel.

## A tela

Rota `financeiro` em `SCREENS` (`/<academia>/financeiro`), com a trava `modulo: 'faltosos'` e sem a trava de gestor. `financeiro` entra em `RESERVED_TENANT_SLUGS`. O item fica no menu de trabalho, depois de Clientes, pelo `sidebarNav` (o `canAccess` esconde do professor, que não tem a tela em `PROFESSOR_SCREENS`). O título da aba é "Financeiro · <Academia> · STRONILEAD".

Sub-telas no caminho (`subs`): `cobrar` (padrão), `a-receber` e `caixa`. Trocar de aba é replace (`goToSub`). Parâmetros no endereço (`screenParams.js`, tabela `financeiro`): `resp` (consultor; ausente é a equipe toda, para todos os papéis), `periodo` e `de`/`ate` na aba A receber (padrão: esta semana), `dia` no Caixa (padrão: hoje). Nada de nome nem valor no endereço.

### Cabeçalho

O `FilterBar` dos painéis, com o título "Financeiro", a linha "Quem deve, o que vence e o que entrou." e, à direita, a pílula Consultor (`ConsultoresControl`) e o botão **Nova cobrança** (abre a janela sem cliente; o primeiro campo busca o cliente pela busca dos leads, `useLeadSearch`).

Abaixo, a faixa de três números, igual nas três abas:

| Número | Conta |
|---|---|
| A receber | soma e contagem dos títulos `aberto` |
| Vencido | soma dos `aberto` com vencimento antes de hoje, e quantos clientes |
| Entrou hoje | soma dos `pago` com `recebimento.data` igual a hoje |

Com a pílula Consultor escolhida, as listas são só dos títulos dos contratos daquela pessoa (o `consultantId` do contrato), e a avulsa conta para quem a criou (`criadoPorId`). Os três números somam essas listas no navegador, porque a soma do Firestore não sabe o dono do contrato. Por isso, com Consultor escolhido, "A receber" soma só a janela do período mostrado (na aba A receber, o período escolhido; nas outras abas, esta semana), e a linha de baixo diz qual ("12 parcelas, esta semana").

### Aba Cobrar (a fila)

Cada item da fila é um cliente com um contrato, com todas as parcelas vencidas daquele contrato somadas. As avulsas vencidas do cliente formam um item à parte. A ordem é o vencimento mais antigo primeiro e, no empate, o maior valor.

- **Agora:** o primeiro item. Mostra o nome (link para a aba Financeiro da ficha), a frase "A parcela venceu há 21 dias, R$ 273,90." (ou "3 parcelas vencidas, a mais antiga há 21 dias, R$ 821,70."), o contrato ou a descrição, o vencimento e quem vendeu. Ações: **Conversar** (o `ConversarMenu`, com a mensagem pronta), **Receber** (o `ReceberTitulosModal`, com as vencidas do item marcadas e as outras em aberto do contrato na lista), **Trocar vencimento**, **Renegociar** e **Pular**.
- **O Agora fica parado**, como na Meta: a tela guarda a chave do item (lead mais contrato, ou lead mais "avulsa") e só troca quando a pessoa escolhe outro na fila, pula ou quando o item sai (nada dele está mais vencido).
- **Pular** manda o item para o fim, só nesta aba e só hoje, sem gravar nada.
- **Depois:** uma linha por item com o nome, há quantos dias e o valor. A linha é botão e traz o item para o Agora.
- **Vazia:** "Ninguém em atraso." com o total que vence esta semana.
- **Lateral:** o cartão do Caixa do dia de hoje (o mesmo da aba Caixa, compacto).

### Aba A receber

A lista dos títulos `aberto` no período, agrupada por dia de vencimento ("Hoje, 01/12", "Amanhã, 02/12" e depois a data), com o total de cada dia. Atalhos de período: Hoje, Esta semana (padrão), Este mês e Período (de/até, no máximo 92 dias). Cada linha: cliente, contrato ou descrição, quem vendeu, valor, Receber e o menu ⋯ (Receber, Trocar vencimento, Renegociar, Abrir ficha e, só para o gestor, Cancelar parcela).

### Aba Caixa do dia

O dia escolhido pelas setas (até hoje, nunca o futuro). Mostra a barra e as linhas por forma de pagamento, o total, quanto cada pessoa recebeu (`recebimento.porNome`) e a lista dos recebimentos (hora do registro, cliente, parcela, forma, valor e quem recebeu). O recebimento desfeito sai da lista, porque o título volta a `aberto`. Exportar e imprimir ficam para depois.

## Dados

Todos os campos novos são opcionais: o título de hoje continua valendo sem eles.

### Título avulso

Mesmo documento de `stronix_titulos`, com `contratoId: null`, o campo novo `descricao` (texto de 1 a 80 caracteres, obrigatório sem contrato), `rotulo: 'Avulsa'` e `ordem: 1`. Ele é recebido, desfeito e cancelado pelos mesmos caminhos de hoje.

### Título de contrato lançado à mão

`contratoId` do contrato, `rotulo` digitado ("Diferença", "Parcela 10 de 10", até 40 caracteres), `ordem` igual à maior ordem do contrato mais um, e `descricao` opcional.

### Troca de vencimento

O título `aberto` ganha o `vencimento` novo, que é hoje ou depois, e a lista `trocasVencimento` cresce um item `{ de, para, motivo, porId, porNome, em }` (`em` em texto ISO, porque o Firestore não aceita a hora do servidor dentro de lista).

### Renegociação

Um `renegociacaoId` (texto aleatório) liga os dois lados:

- As parcelas escolhidas vão para `status: 'cancelado'` com o `cancelamento` de sempre (`motivo` "Renegociada: <motivo digitado>") e os campos novos `renegociacaoId` e `renegociadoPara` (o id da primeira parcela nova).
- As parcelas novas nascem `aberto` no mesmo contrato, com `rotulo` "Renegociação 1 de 3", `ordem` a partir da maior ordem do contrato mais um, `renegociacaoId` e `renegociadoDe` (a lista dos ids cancelados, de 1 a 24).
- O total novo é dividido como na venda (`gerarParcelas`: partes iguais, o resto dos centavos na primeira, um mês entre elas a partir do primeiro vencimento, que é hoje ou depois). De 1 a 24 parcelas.
- Tudo numa transação, que relê as parcelas escolhidas e recusa se alguma não está mais `aberto` (`code: 'nao-aberto'`).

### Leitura

| O quê | Consulta | Índice |
|---|---|---|
| Vencidas (fila) | `status == 'aberto'` e `vencimento < hoje`, ao vivo | o que já existe (status, vencimento) |
| A receber do período | `status == 'aberto'` e `vencimento` entre de e até, ao vivo | o mesmo |
| Caixa do dia | `recebimento.data == dia`, ao vivo | automático, campo único |
| Totais da academia | `getAggregateFromServer` com `sum('valorCentavos')` e `count()` sobre `status == 'aberto'` (A receber) e sobre a consulta das vencidas (Vencido), relida a cada gravação feita na tela e a cada volta do portão | o mesmo |

As leituras ficam presas ao portão de ociosidade e só existem com o módulo. Os leads dos títulos (nome e telefone) são lidos por id em lotes de 30, com memória por sessão, como o `useGerencialLeads`. Os contratos vêm do `useGeneralConfig()`, que o App já assina.

## As janelas

Todas sobre o `PopupShell` da família dos pop-ups da Meta, com o rodapé que diz o que falta, e abertas tanto pela tela Financeiro quanto pelo menu ⋯ da aba Financeiro da ficha. A aba Financeiro da ficha também ganha o botão **Nova cobrança**, já com o cliente.

- **Trocar vencimento:** o vencimento de hoje, o novo (hoje ou depois) e o motivo (obrigatório, até 200 caracteres). Linha do tempo: "Vencimento da parcela 3 de 10 trocado de 10/11 para 10/12. Motivo: …".
- **Renegociar:** as parcelas em aberto do contrato (vencidas primeiro), com caixas de marcar; as vencidas do item já vêm marcadas. Novo total (começa na soma das marcadas), em quantas (1 a 24, com o valor de cada uma), primeiro vencimento (hoje ou depois) e motivo. Com o total menor que a soma, o rodapé mostra "Desconto de R$ X na renegociação.". Linha do tempo: "Renegociação de 2 parcelas (R$ 241,76) em 3x de R$ 80,59, a primeira em 05/12. Motivo: …".
- **Nova cobrança:** o cliente (quando aberta pela tela), "É de qual contrato?" (os contratos do cliente que não estão cancelados, ou Avulsa), descrição (obrigatória na avulsa), rótulo (no contrato), valor e vencimento. Botões **Lançar** e **Lançar e receber** (que abre o `ReceberTitulosModal` com o título novo, como o "Receber agora" da gaveta). Linha do tempo: "Cobrança lançada: Reavaliação física, R$ 69,00, vence 01/12.".

As três linhas da linha do tempo usam o tipo `financeiro` (`FINANCEIRO_TYPE`), que já não é contato e cai no filtro Marcos.

## Regras do Firestore

`stronix_titulos` ganha, sempre com o módulo e sem o professor:

1. **Criar:** `descricao`, `renegociacaoId` e `renegociadoDe` entram no `hasOnly`. `contratoId` é texto ou `null`; com `null`, `descricao` é texto de 1 a 80. Com `renegociacaoId`, `renegociadoDe` é lista de 1 a 24 ids e o primeiro termina o lote cancelado com o mesmo `renegociacaoId` (`getAfter`). A regra não percorre listas, então só o primeiro é conferido; a gravação garante os outros.
2. **Trocar vencimento:** de `aberto` para `aberto`, só `vencimento` e `trocasVencimento` mudam, a lista cresce exatamente um item com as seis chaves, `de` igual ao vencimento antigo, `para` igual ao novo e o motivo não vazio.
3. **Cancelar por renegociação:** o `tituloCancelado()` de hoje mais as chaves `renegociacaoId` e `renegociadoPara`, e o título `renegociadoPara` existe no fim do lote com o mesmo `renegociacaoId` (`getAfter`). Quem vende pode, não só o gestor.

O `titulosRules.test.js` ganha as três gravações novas, comparando as chaves com a regra. A regra é publicada antes do merge, com o ok do Johnny, como no #369.

## O que muda em volta

- **Meta de Receita** (`medir.js`): o título pago sem `contratoId` entra no total da academia e em nenhuma pessoa.
- **Comissões** (`calcular.js`, no modo recebimento): o título sem `contratoId` não vira linha.
- **Aviso "Parcela vencida"** (`avisosNovos.js`): a avulsa vencida avisa o gestor, e o consultor só quando foi ele quem a criou.
- **Aba Financeiro da ficha:** as avulsas aparecem num bloco "Avulsas" depois dos contratos.
- **Linha do tempo:** o tipo `financeiro` ganha os três textos novos, e o leitor de recebimento e estorno não muda.

## Erros

- Título que mudou com a janela aberta: a transação recusa e a janela diz "Essa parcela mudou. Feche e abra de novo.", sem fechar.
- Falha de rede: o rodapé mostra a falha em `role="alert"` e a janela continua com o que foi digitado.
- Soma do Firestore que falhar: os números mostram "—", e a fila e as listas seguem funcionando.

## Testes

- **Contas puras** (`src/lib/financeiro/cobranca.js`, novo): itens da fila a partir dos títulos, ordem, frase do Agora, mensagem do Conversar, agrupamento por dia, caixa por forma e por pessoa, divisão da renegociação e validação das três janelas.
- **Gravações** (`titulosWrites.js`): `trocarVencimento`, `renegociar` e `lancarCobranca`, com o banco falso e a recusa do título que mudou.
- **Regras:** `titulosRules.test.js` com as três gravações.
- **Tela** (jsdom): a fila (Agora parado, Pular, sair da fila depois do Receber), as três abas no endereço, as três janelas e o professor sem acesso.
- **Endereço:** `routes`, `screenParams`, `sidebarNav` e `tenantSlug` com a tela nova.

## Divisão em PRs

1. **Dados e janelas:** regra, gravações, as três janelas, a aba Financeiro da ficha com o menu ⋯ e o Nova cobrança, e as mudanças em Meta, Comissões e avisos.
2. **Tela Financeiro:** rota, menu, cabeçalho e as três abas, usando as janelas do PR 1.

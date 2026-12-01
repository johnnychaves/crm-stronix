---
status: revisão
data: 2026-11-29
---

# Comissões

Pedido do Johnny em 29/11/2026. A academia monta as **próprias regras de comissão**, e o Stronilead calcula a comissão de cada consultor a partir das vendas, dos recebimentos e das metas batidas.

**É produto, não a cópia de uma academia.** As regras são configuráveis para servir a qualquer cliente. O jeito como a STRONIX paga comissão hoje não é o modelo: ela é só mais uma configuração.

Mockup aprovado: `docs/superpowers/specs/mockups/2026-11-29-comissoes.html`, com as telas Regras, Prévia do consultor e Fechamento do gestor, e os ícones de traço sem cor.

## Para quem vale

Tudo fica atrás do Stronix 2.0 (módulo `faltosos`). Sem o módulo, nada muda.

## Fora do escopo desta entrega

- **Regras por faixa:** a escada de percentuais pela porcentagem da meta.
- **Prêmio de equipe:** o rateio quando a academia bate uma meta.
- **Comissão de professor e de outros cargos:** a primeira entrega vale para quem vende.

## 1. A configuração (Administrativo → Comissões)

- **Onde fica:** item **Comissões** no grupo Administrativo, depois de Metas da academia, em `/configuracoes/comissoes`. Só o gestor abre.
- **Quando a venda conta,** uma escolha da academia em `stronix_config/comissoes.quando`:
  - **Na venda** (o padrão). A comissão nasce no mês da venda, pela data da venda, como no Gerencial. Junto vem a escolha **"Cancelada depois do fechamento"**: **Descontar no mês seguinte** (o padrão) ou **Manter**.
  - **No recebimento.** A comissão nasce a cada parcela recebida, no mês do recebimento, proporcional ao valor recebido sobre o valor do contrato. O que não foi recebido não paga, e o cancelamento não gera desconto.
- **Regras** (`stronix_comissao_regras`), de dois tipos:
  - **Por venda:** nome, valor fixo (em centavos) e percentual do valor vendido, os dois opcionais e pelo menos um preenchido. Filtros:
    - tipo de venda: matrícula nova, renovação, retorno, upgrade ou todos, pela mesma classificação do Gerencial (`saleTypeOf`);
    - contratos: todos ou uma lista;
    - pessoas: todos os consultores ou uma lista.
  - **Por meta batida:** nome, a meta do mês pelo tipo (faturamento, receita, alunos ativos ou vendas de um contrato) e o valor, que é fixo ou um percentual do que a pessoa fez naquela meta (o percentual só vale nas metas em dinheiro). Ela paga quando a pessoa bate a parte dela na divisão da meta (`metas/medir.js`). Meta não dividida não paga ninguém, e a tela avisa.
- **Soma:** as regras que se aplicam à mesma venda somam. A tela avisa quando duas regras "por venda" pegam a mesma venda, com um exemplo.
- **Contrato com "Gera comissão" desligado** (`comissaoRegra.geraComissao`) não entra em regra nenhuma.
- **A "Comissão por venda" do contrato:**
  - Ela vira uma regra "Venda de <contrato>: R$ X", criada na primeira vez que o gestor abre Comissões. Essa migração é feita uma vez só, com marca em `stronix_config/comissoes.migrado`.
  - O campo sai da gaveta do contrato.
  - O contrato continua com "Gera comissão" e "Percentual que entra para a meta".

## 2. A conta

- **Onde mora:** a conta é pura e fica em `src/lib/comissoes/calcular.js`, com teste. Ela recebe as regras, a configuração, os contratos do mês (ou os títulos pagos, no recebimento), as metas medidas e o fechamento anterior, e devolve por pessoa: as linhas por venda (cliente, venda, regras aplicadas e valor), as linhas por meta, os descontos e o total.
- **Quem recebe:** a venda é do responsável pelo contrato (`consultantId`), na regra do PR #351.
- **O desconto:** é a comissão que a venda tinha gerado no mês fechado em que entrou, lida do fechamento congelado daquele mês, e nunca recalculada.

## 3. A prévia

- **O consultor** vê no Início o painel escuro **"Sua comissão de <mês>"**, com o total até agora, as três partes (por venda, por meta e descontos) e a lista "De onde vem".
- **O gestor** vê a mesma conta da equipe em Comissões, na aba do mês.

## 4. O fechamento

- **Fechar:** o gestor abre o mês em Comissões e vê a tabela da equipe, com por venda, por meta, descontos e total. O **"Fechar <mês>"** grava `stronix_comissao_fechamentos/AAAA-MM` com as linhas de cada pessoa congeladas, mais as regras e a configuração do momento. Mudar uma regra depois não muda o mês fechado.
- **Reabrir:** um mês fechado pode ser reaberto só pelo gestor, com motivo, e o motivo fica registrado.
- **Extrato em PDF por consultor:** sai das linhas congeladas pelo mesmo caminho de impressão dos Relatórios.

## 5. Dados e regras do Firestore

- **Coleções e configuração:** `stronix_comissao_regras` e `stronix_comissao_fechamentos`, mais a configuração em `stronix_config/comissoes`.
- **Quem grava:** só o gestor, nas três. Ninguém apaga fechamento.
- **Quem lê:**
  - o gestor lê tudo;
  - o consultor lê as regras e só o próprio pedaço do fechamento. Para isso, o fechamento guarda um documento por pessoa (`stronix_comissao_fechamentos/AAAA-MM/pessoas/{userId}`), e a regra confere o `userId`;
  - o professor não lê.

As regras novas são publicadas antes do merge, e o teste delas compara as chaves que o app grava com as que a regra aceita.

## 6. Testes

- **`comissoes/calcular.test.js`:**
  - os filtros por tipo de venda, por contrato e por pessoa;
  - a soma de regras;
  - o "Gera comissão" desligado;
  - o recebimento proporcional;
  - a meta batida pela divisão;
  - o desconto do cancelamento depois do fechamento;
  - o mês fechado congelado.
- **Migração:** o campo do contrato vira regra uma vez só.
- **Regras do Firestore,** como na seção 5.
- **Comportamento (jsdom):**
  - a gaveta de regra;
  - o aviso de regras sobrepostas;
  - a prévia do consultor;
  - fechar e reabrir o mês.

## Divisão em PRs

1. **Regras e configuração:** a tela de Comissões, a gaveta, a migração do campo do contrato, o "quando conta" e as regras do Firestore.
2. **A conta e a prévia:** o `calcular.js`, a prévia no Início do consultor e a visão do mês da equipe para o gestor.
3. **O fechamento:** fechar, reabrir, os descontos do mês seguinte e o extrato em PDF.

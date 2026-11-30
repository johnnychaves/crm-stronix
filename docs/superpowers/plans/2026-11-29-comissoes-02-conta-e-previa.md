# Comissões, PR 2: a conta e a prévia

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** o Stronilead calcula a comissão do mês de cada consultor pelas regras da academia. O consultor vê a prévia no Início, e o gestor vê a tabela da equipe em Comissões. O fechamento e os descontos são o PR 3.

**Architecture:**
- A conta é pura e mora em `src/lib/comissoes/calcular.js`. Ela recebe as regras, a configuração, os contratos normalizados (`normalizeContracts`), os títulos pagos do mês e as metas medidas (`medirMetas`), e devolve, por pessoa, as linhas por venda, as linhas por meta e o total.
- A prévia do consultor é um bloco do Início (`InicioComissao`, em `InicioPartes.jsx`), montado pela `InicioView` com as leituras que ela já tem, mais o `useComissoes`.
- A visão do gestor é a aba do mês em Comissões (`ComissoesMes`), ao lado da aba Regras. A aba e o mês moram no endereço.

**Tech Stack:** React 19, Tailwind v4, shadcn (Tabs), Firebase (Firestore), Vitest com jsdom.

Spec: `docs/superpowers/specs/2026-11-29-comissoes-design.md`, seções 2 e 3. Visão geral: `2026-11-29-comissoes-00-visao-geral.md`. Mockup: telas 2 (Prévia do consultor) e 3 (Fechamento do gestor, sem o botão Fechar).

---

## A conta

`calcularComissoes({ regras, config, contratos, titulos, medidas, mes, agora })` devolve `{ pessoas }`, da maior comissão para a menor. Cada pessoa é `{ userId, vendas, metas, porVenda, porMeta, total }`, em centavos. `comissaoDaPessoa(resultado, userId)` devolve a pessoa, ou uma vazia.

- **Na venda** (`config.quando === 'venda'`):
  - Contam as vendas do mês pela data da venda (`saleMoment`), como no Gerencial e nas Metas: sem a importada, sem a que nunca valeu (`neverTookEffect`) e, no mês em andamento, até agora.
  - Contrato com status `cancelado` não entra: "cancelada antes do fechamento, sai sozinha". O desconto da cancelada depois do fechamento é do PR 3.
  - A base é o valor do contrato.
- **No recebimento** (`config.quando === 'recebimento'`):
  - Cada título pago no mês (no mês em andamento, até hoje) é uma linha, pela data do recebimento.
  - Cada regra paga proporcional ao que entrou: o fixo vezes o recebido sobre o valor do contrato, mais o percentual sobre o recebido.
  - O contrato cancelado não tira o que já foi recebido.
- **Os filtros de cada regra por venda:**
  - o tipo de venda pelo `saleTypeOf` do Gerencial, sobre os contratos da pessoa (`indexContracts`);
  - o contrato pelo `planId`;
  - a pessoa pelo `consultantId` do contrato.
- **Quem não entra:** o contrato com "Gera comissão" desligado (`comissaoDoContrato`) e o contrato sem `consultantId`.
- **Uma linha por venda,** com as regras que se aplicam somadas. A venda sem regra que se aplique não vira linha.
- **A regra por meta batida** acha a meta medida do mês pelo tipo (e pelo contrato, na de vendas de um contrato). Ela paga cada pessoa da divisão que bateu a parte dela (alvo maior que zero e feito pelo menos igual ao alvo): o fixo, ou o percentual do que a pessoa fez, nas metas em dinheiro. Meta sem divisão não paga ninguém.
- **Arredondamento:** cada regra arredonda o próprio valor para o centavo.

## Mapa de arquivos

| Arquivo | O quê |
|---|---|
| `src/lib/comissoes/calcular.js` (novo) | `calcularComissoes` e `comissaoDaPessoa`. |
| `src/lib/comissoes/regras.js` | `reais` exportado, para os textos da tela. |
| `src/lib/screenParams.js` | `aba` (`abaComissoes`, só `mes`) na tabela `settings`. O mês reaproveita o `mes` das Metas. |
| `src/views/settings/comissoes/ComissoesSection.jsx` | As abas Regras e o mês. |
| `src/views/settings/comissoes/ComissoesMes.jsx` (novo) | A tabela da equipe no mês, com as setas. |
| `src/views/inicio/InicioPartes.jsx` | `InicioComissao`: o painel escuro e a lista "De onde vem". |
| `src/views/inicio/InicioView.jsx` | A conta do consultor e o bloco. |

## Tarefa 1: a conta

- [ ] Teste (`src/lib/__tests__/comissoesCalcular.test.js`):
  - os filtros por tipo de venda (nova, renovação, retorno), por contrato e por pessoa;
  - a soma das regras que se aplicam à mesma venda;
  - o "Gera comissão" desligado e a venda cancelada, importada, de outro mês ou depois de agora;
  - o recebimento proporcional, com o fixo e o percentual;
  - a meta batida pela divisão, com o fixo e o percentual, e a meta sem divisão;
  - o total por pessoa e a ordem.
- [ ] Implementar `calcular.js`. O teste passa, também com `TZ=UTC`.

## Tarefa 2: a aba do mês do gestor

- [ ] Teste (`comissoesMes.behavior.test.js`, jsdom): a aba mostra a tabela da equipe com por venda, por meta e total, a pessoa sem comissão com traço e a linha da equipe. As setas trocam o mês, até o mês atual.
- [ ] Implementar `ComissoesMes`, as abas e o parâmetro `aba`.

## Tarefa 3: a prévia do consultor

- [ ] Teste (`inicioComissao.behavior.test.js`, jsdom): o consultor vê "Sua comissão de <mês>", o total, as duas partes e "De onde vem". O gestor e o professor não veem, e a academia sem regra não mostra o bloco.
- [ ] Implementar `InicioComissao` e a conta na `InicioView`.

## Tarefa 4: verificação, CLAUDE.md, commit e PR

- [ ] `npm run lint && npm test && npm run verificar:sentry && npm run build`, também com `TZ=UTC`.
- [ ] `CLAUDE.md`: a conta, a prévia e a aba do mês na seção Comissões.
- [ ] Commit, push e PR para a `main`, dizendo que as regras do Firestore não mudaram.

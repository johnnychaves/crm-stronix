# Metas da academia, PR 3: acompanhamento

> **Para quem executa:** OBRIGATÓRIO usar superpowers:subagent-driven-development (recomendado) ou superpowers:executing-plans. Os passos usam checkbox (`- [ ]`).

**Objetivo:** com o Stronix 2.0, a tela Metas da academia mostra quanto cada meta do mês já andou. Ela segue a proposta B do mockup: à esquerda a lista com os anéis, à direita o painel escuro da meta escolhida, com o anel grande, a pílula do ritmo, a curva do mês e o ranking. O consultor vê a parte dele num cartão da Meta diária.

**Arquitetura:**
- **A conta** é pura, em `src/lib/metas/medir.js`. Recebe os contratos já normalizados (`normalizeContracts`), os títulos pagos do mês e o instante, e devolve, por meta: o feito, o percentual, se bateu, o ritmo, o acumulado por dia e as pessoas da divisão.
- **A leitura** dos títulos pagos do mês é o hook `useTitulosPagosDoMes`, só quando o mês tem meta de Receita. Os contratos são os que o App já assina (`useGeneralConfig().contratos`).
- **A tela:** a `MetasSection` troca o corpo provisório do PR 2 pela lista com anéis (`MetasLista`) e pelo painel (`MetaPainel`, com a `CurvaDoMes`). O cartão "Suas metas do mês" (`SuasMetasCard`) fica na lateral da Meta diária, abaixo do Ritmo do mês.
- **Os efeitos** são classes novas no `index.css` (`metas-desenha`, `metas-enche`, `metas-pulsa`, `metas-aparece` e `metas-brilho`), todas no bloco do movimento reduzido. A contagem do número é JS e não anima com o movimento reduzido.

**Spec:** `docs/superpowers/specs/2026-11-29-comissao-no-contrato-e-metas-design.md`, seções "Os tipos de meta", "O acompanhamento (proposta B)", "Os efeitos visuais" e "Leitura". Visão geral em `2026-11-29-metas-00-visao-geral.md`.

---

## Decisões deste plano

1. **Faturamento:** a soma, em centavos, do valor de cada venda do mês vezes o `percentualMeta` da `comissaoRegra` (`comissaoDoContrato`, 100% sem ela). O mês conta pela data da venda (`saleMoment`, como no Gerencial), sem a importada e sem a que nunca valeu (`neverTookEffect`). Por pessoa, conta o `consultantId` do contrato, que é quem vendeu, como no Gerencial.
2. **Receita:** a soma do `recebimento.valorCentavos` dos títulos pagos com o `recebimento.data` no mês. Por pessoa, conta o `consultantId` do contrato do título. O estorno tira o título da soma, porque ele volta a aberto.
3. **Alunos ativos:** quem tem contrato vigente no instante, pela base do Operacional (`contractStateAt`). O instante é agora no mês em andamento e o último instante do mês nos fechados. O mês futuro dá zero.
   - A conta é a mesma pessoa a mesma, e não a lista da tela Clientes, porque a lista só sabe o contrato de hoje e erraria os meses fechados.
   - Por pessoa, conta o `consultantId` do contrato vigente mais recente da pessoa.
   - Trancado não conta como ativo.
4. **Vendas de um contrato:** as vendas do mês com o `planId` da meta, com o mesmo recorte do faturamento.
5. **O ritmo:**
   - vale só no mês em andamento e fora de Alunos ativos: o feito, dividido pelos dias que passaram (com hoje), vezes os dias do mês;
   - o mês fechado mostra o resultado final, sem ritmo;
   - o mês futuro diz que o mês ainda não começou.
6. **A curva:** só no faturamento e na receita. Ela mostra o acumulado até hoje, a reta do caminho para bater e o tracejado do ritmo até o fim do mês.
7. **Sem índice novo.** A spec pede um índice da Receita no `firestore.indexes.json`, mas a consulta é um intervalo num campo só (`recebimento.data`), que o Firestore cobre com o índice automático de campo único. O console recusa índice composto de um campo só, então nada entra no arquivo. As regras do Firestore também não mudam: quem vende já lê `stronix_titulos`.
8. **A meta escolhida** vai no endereço (`meta=<id>`, campo `metaEscolhida` da tabela `settings`). Só vale um id das metas do mês, e sem ela fica a primeira meta.
9. **O cartão do consultor:**
   - só aparece com o módulo, na Meta de quem está logado (não na de um consultor que o gestor está olhando) e quando a pessoa está na divisão de alguma meta do mês;
   - mostra a parte dela: o feito sobre o alvo, com a barra;
   - lê os títulos só se uma dessas metas for de Receita.

---

## Mapa dos arquivos

| Arquivo | O que muda |
|---|---|
| `src/lib/metas/medir.js` (novo) | `janelaDoMes`, `medirMetas` e `metasDaPessoa` |
| `src/hooks/useTitulosPagosDoMes.js` (novo) | os títulos pagos do mês |
| `src/lib/screenParams.js` | `meta` na tabela `settings` |
| `src/views/settings/metas/MetaPainel.jsx`, `MetasLista.jsx` e `metasGraficos.jsx` (novos) | o painel, a lista, o anel, a curva e a contagem |
| `src/views/settings/metas/MetasSection.jsx` | o corpo da proposta B |
| `src/components/dailygoal/SuasMetasCard.jsx` (novo) e `src/views/DailyGoalView.jsx` | o cartão do consultor |
| `src/index.css` | as cinco animações, no bloco do movimento reduzido |
| testes | `medir.test.js`, `metasAcompanhamento.behavior.test.js`, `suasMetasCard.behavior.test.js` e `screenParams.test.js` (o `movimentoReduzido.test.js` cobra as classes novas sozinho) |
| `CLAUDE.md` | a seção Metas da academia |

---

### Tarefa 1: `medir.js`

- [ ] **Passo 1: testes que falham** (`medir.test.js`, com contratos normalizados e o relógio fixo):
  - o faturamento soma o valor vezes o percentual, sem a importada nem a que nunca valeu, e divide por quem vendeu;
  - a receita soma os títulos pagos do mês, sem os abertos nem os de outro mês, e divide pelo vendedor do contrato do título;
  - alunos ativos conta os vigentes no instante, sem os trancados, no mês em andamento e no fechado;
  - vendas de um contrato conta só aquele plano;
  - o ritmo projeta o fim do mês, e não existe no mês fechado nem em Alunos ativos;
  - o acumulado por dia vai até hoje, e até o fim no mês fechado;
  - as pessoas saem em ordem de percentual;
  - o `metasDaPessoa` devolve só as metas em que a pessoa está, com a parte dela.
- [ ] **Passo 2:** falha. **Passo 3:** implementar. **Passo 4:** passa.

### Tarefa 2: leitura e endereço

- [ ] **Passo 1:** escrever o `useTitulosPagosDoMes`, com a consulta por intervalo de `recebimento.data`, presa ao portão de ociosidade.
- [ ] **Passo 2:** acrescentar `meta` à tabela `settings`, validado contra `ctx.metaIds`, com teste no `screenParams.test.js`.

### Tarefa 3: a tela B e os efeitos

- **A lista:** cada meta é um botão (`aria-pressed`) com o anel de 44 px, o nome e "Faltam X" ou "Batida".
- **O painel:**
  - o anel de 110 px, que enche;
  - o número, que sobe contando, com o valor final para o leitor de tela;
  - o "de X";
  - a pílula: "No ritmo, fecha em R$ 56.833" em âmbar, "No ritmo de bater: R$ X" em verde, "Meta batida", "Faltam X" em Alunos ativos, e o resultado no mês fechado;
  - a curva (faturamento e receita) e o ranking dos consultores quando há divisão.
- **A troca:** trocar de meta remonta o painel (`key`) e refaz os efeitos.
- **A meta batida** tem o anel verde e o reflexo.

- [ ] **Passo 1: teste que falha** (`metasAcompanhamento.behavior.test.js`, jsdom):
  - a lista com os percentuais;
  - a troca de meta pelo clique, indo para o endereço;
  - o painel com a pílula e o ranking;
  - a curva só no faturamento e na receita.
- [ ] **Passo 2:** falha. **Passo 3:** implementar. **Passo 4:** passa.

### Tarefa 4: o cartão do consultor

- [ ] **Passo 1: teste que falha** (`suasMetasCard.behavior.test.js`, jsdom): o cartão com a parte da pessoa, nada sem meta para ela e nada sem o módulo.
- [ ] **Passo 2:** falha. **Passo 3:** implementar e montar na `DailyGoalView`, abaixo do `RitmoCard`. **Passo 4:** passa.

### Tarefa 5: verificação, harness, CLAUDE.md e commit

- [ ] `npm run lint && npm test && npm run verificar:sentry && npm run build`.
- [ ] Harness, no claro e no escuro e com e sem o módulo:
  - a tela B com as metas e a troca;
  - o mês fechado;
  - o cartão do consultor.
- [ ] `CLAUDE.md`.
- [ ] Commit, sem push.
